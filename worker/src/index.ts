// Pin Studio Worker — giữ app_secret, làm 3 việc:
//   GET  /oauth/start     → sinh state, redirect sang màn consent của Pinterest
//   GET  /oauth/callback  → đổi code lấy token, giữ refresh_token trong KV,
//                           trả access_token về app qua URL fragment
//   POST /token/refresh   → đổi refresh_token (KV) lấy access_token mới
//   *    /api/v5/*        → proxy 1-1 sang https://api.pinterest.com/v5/*
//                           (api.pinterest.com không mở CORS cho browser)
//
// Code ở Trial và Standard giống hệt nhau — không có nhánh nào theo tier.

export interface Env {
  TOKENS: KVNamespace;
  PINTEREST_APP_ID: string;
  /** wrangler secret put PINTEREST_APP_SECRET */
  PINTEREST_APP_SECRET: string;
  /** Origin của web app, ví dụ https://pin-studio.pages.dev */
  APP_URL: string;
}

const AUTHORIZE_URL = 'https://www.pinterest.com/oauth/';
const TOKEN_URL = 'https://api.pinterest.com/v5/oauth/token';
const API_ORIGIN = 'https://api.pinterest.com';
const SCOPES = 'boards:read,boards:write,pins:read,pins:write,user_accounts:read';
const STATE_TTL_SECONDS = 600;
// Pinterest báo refresh token sống ~1 năm; nếu response không nói gì thì lấy mốc đó.
const REFRESH_TTL_FALLBACK_SECONDS = 60 * 60 * 24 * 365;

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  refresh_token_expires_in?: number;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/oauth/start' && request.method === 'GET') {
        return oauthStart(url, env);
      }
      if (url.pathname === '/oauth/callback' && request.method === 'GET') {
        return oauthCallback(url, env);
      }
      if (url.pathname === '/token/refresh') {
        if (request.method === 'OPTIONS') return preflight(env);
        if (request.method === 'POST') return tokenRefresh(request, env);
      }
      if (url.pathname.startsWith('/api/v5/')) {
        if (request.method === 'OPTIONS') return preflight(env);
        return apiProxy(request, url, env);
      }
      return new Response('Not found', { status: 404 });
    } catch (err) {
      console.error(err);
      return json(env, { error: err instanceof Error ? err.message : 'unknown error' }, 500);
    }
  },
};

async function oauthStart(url: URL, env: Env): Promise<Response> {
  const state = crypto.randomUUID();
  await env.TOKENS.put(`state:${state}`, '1', { expirationTtl: STATE_TTL_SECONDS });

  const authorize = new URL(AUTHORIZE_URL);
  authorize.searchParams.set('client_id', env.PINTEREST_APP_ID);
  authorize.searchParams.set('redirect_uri', `${url.origin}/oauth/callback`);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('scope', SCOPES);
  authorize.searchParams.set('state', state);
  return Response.redirect(authorize.toString(), 302);
}

async function oauthCallback(url: URL, env: Env): Promise<Response> {
  const error = url.searchParams.get('error');
  if (error) return appRedirect(env, `pinterest_error=${encodeURIComponent(error)}`);

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    return appRedirect(env, `pinterest_error=${encodeURIComponent('thiếu code hoặc state')}`);
  }
  const known = await env.TOKENS.get(`state:${state}`);
  if (!known) {
    return appRedirect(env, `pinterest_error=${encodeURIComponent('state không hợp lệ hoặc đã hết hạn')}`);
  }
  await env.TOKENS.delete(`state:${state}`);

  // POST /v5/oauth/token, grant_type=authorization_code
  const token = await exchangeToken(env, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: `${url.origin}/oauth/callback`,
  });
  console.log('oauth: đổi code lấy token OK'); // hiện trong `wrangler tail` — quay được cho video demo

  // refresh_token nằm lại KV phía server; client chỉ cầm access_token + session id.
  const session = crypto.randomUUID();
  if (token.refresh_token) {
    await env.TOKENS.put(`auth:${session}`, JSON.stringify({ refresh_token: token.refresh_token }), {
      expirationTtl: token.refresh_token_expires_in ?? REFRESH_TTL_FALLBACK_SECONDS,
    });
  }

  // Fragment (#) không đi lên server log — đừng đổi thành query string.
  const payload = { session, access_token: token.access_token, expires_in: token.expires_in };
  return appRedirect(env, `pinterest_auth=${encodeURIComponent(JSON.stringify(payload))}`);
}

async function tokenRefresh(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ session?: string }>().catch(() => ({}) as { session?: string });
  if (!body.session) return json(env, { error: 'thiếu session' }, 400);

  const stored = await env.TOKENS.get(`auth:${body.session}`);
  if (!stored) return json(env, { error: 'session không tồn tại — kết nối lại Pinterest' }, 401);
  const { refresh_token } = JSON.parse(stored) as { refresh_token: string };

  // POST /v5/oauth/token, grant_type=refresh_token
  const token = await exchangeToken(env, { grant_type: 'refresh_token', refresh_token });
  console.log('oauth: refresh token OK');

  if (token.refresh_token && token.refresh_token !== refresh_token) {
    await env.TOKENS.put(`auth:${body.session}`, JSON.stringify({ refresh_token: token.refresh_token }), {
      expirationTtl: token.refresh_token_expires_in ?? REFRESH_TTL_FALLBACK_SECONDS,
    });
  }
  return json(env, { access_token: token.access_token, expires_in: token.expires_in });
}

// Chuyển tiếp nguyên văn sang api.pinterest.com — client tự cầm Bearer token của nó.
async function apiProxy(request: Request, url: URL, env: Env): Promise<Response> {
  const auth = request.headers.get('Authorization');
  if (!auth) return json(env, { error: 'thiếu Authorization header' }, 401);

  const target = `${API_ORIGIN}${url.pathname.slice('/api'.length)}${url.search}`;
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const res = await fetch(target, {
    method: request.method,
    headers: {
      Authorization: auth,
      'Content-Type': request.headers.get('Content-Type') ?? 'application/json',
    },
    body: hasBody ? await request.arrayBuffer() : undefined,
  });
  console.log(`${request.method} ${target} → ${res.status}`); // POST /v5/pins → 201 hiện ở đây

  const headers = new Headers(corsHeaders(env));
  headers.set('Content-Type', res.headers.get('Content-Type') ?? 'application/json');
  return new Response(res.body, { status: res.status, headers });
}

async function exchangeToken(env: Env, params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(`${env.PINTEREST_APP_ID}:${env.PINTEREST_APP_SECRET}`),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) {
    throw new Error(`Pinterest token endpoint trả về ${res.status}: ${await res.text()}`);
  }
  return res.json<TokenResponse>();
}

function corsHeaders(env: Env): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': new URL(env.APP_URL).origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function preflight(env: Env): Response {
  return new Response(null, { status: 204, headers: corsHeaders(env) });
}

function json(env: Env, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(env) },
  });
}

function appRedirect(env: Env, fragment: string): Response {
  return Response.redirect(`${env.APP_URL.replace(/\/$/, '')}/#${fragment}`, 302);
}
