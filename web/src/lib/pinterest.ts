// Client Pinterest API v5 — thay cho mockPinterest, mỗi hàm map 1-1 với một
// endpoint. Request đi qua worker (/api/v5/*) vì api.pinterest.com không mở
// CORS cho browser; worker chỉ chuyển tiếp nguyên văn, path/body giữ nguyên.
//
// Code ở Trial và Standard giống hệt nhau — pin sandbox hay public là do tier
// của app quyết định, không phải do code.

import { getAuth, getSettings, setAuth } from './storage';
import type { Board } from './types';

export class PinterestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'PinterestError';
  }
}

function workerBase(): string {
  const { workerUrl } = getSettings();
  if (!workerUrl.trim()) throw new PinterestError(0, 'Chưa cấu hình Worker URL trong Cài đặt');
  return workerUrl.trim().replace(/\/$/, '');
}

function requireAuth() {
  const auth = getAuth();
  if (!auth) throw new PinterestError(401, 'Chưa kết nối Pinterest');
  return auth;
}

/** Đổi refresh_token (nằm trong KV phía worker) lấy access_token mới. */
export async function refreshAccessToken(): Promise<void> {
  const auth = requireAuth();
  const res = await fetch(`${workerBase()}/token/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session: auth.session }),
  });
  if (!res.ok) {
    // Phiên phía worker đã chết → chỉ còn cách kết nối lại từ đầu.
    if (res.status === 401) setAuth(null);
    throw new PinterestError(res.status, 'Làm mới token thất bại — hãy kết nối lại Pinterest');
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  setAuth({ ...auth, accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 });
}

// 401 → refresh → retry đúng 1 lần, không hơn.
async function api<T>(path: string, init: RequestInit = {}, retried = false): Promise<{ data: T; status: number }> {
  const auth = requireAuth();
  const res = await fetch(`${workerBase()}/api/v5${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  if (res.status === 401 && !retried) {
    await refreshAccessToken();
    return api<T>(path, init, true);
  }
  if (!res.ok) {
    let message = `Pinterest trả về ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = `${res.status}: ${body.message}`;
    } catch {
      // body không phải JSON thì thôi
    }
    throw new PinterestError(res.status, message);
  }
  return { data: (await res.json()) as T, status: res.status };
}

// GET /v5/user_account
export async function getUserAccount(): Promise<{ username: string; profile_image?: string }> {
  const { data } = await api<{ username: string; profile_image?: string }>('/user_account');
  return data;
}

// GET /v5/boards — gom hết các trang (phân trang bằng bookmark)
export async function listBoards(): Promise<Board[]> {
  const boards: Board[] = [];
  let bookmark: string | null = null;
  do {
    const qs = new URLSearchParams({ page_size: '100' });
    if (bookmark) qs.set('bookmark', bookmark);
    const { data } = await api<{ items: Board[]; bookmark: string | null }>(`/boards?${qs}`);
    boards.push(...data.items);
    bookmark = data.bookmark;
  } while (bookmark);
  return boards;
}

// POST /v5/boards
export async function createBoard(name: string, description?: string): Promise<Board> {
  const body: Record<string, unknown> = { name };
  if (description?.trim()) body.description = description.trim();
  const { data } = await api<Board>('/boards', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return data;
}

export interface CreatePinInput {
  boardId: string;
  title: string;
  description: string;
  altText: string;
  link: string;
  /** base64 thuần (không prefix), JPEG, 1–5 ảnh */
  imagesBase64: string[];
}

export interface CreatePinResult {
  id: string;
  status: number;
}

// POST /v5/pins
export async function createPin(input: CreatePinInput): Promise<CreatePinResult> {
  const body: Record<string, unknown> = {
    board_id: input.boardId,
    title: input.title,
    description: input.description,
    alt_text: input.altText,
    media_source:
      input.imagesBase64.length === 1
        ? { source_type: 'image_base64', content_type: 'image/jpeg', data: input.imagesBase64[0] }
        : {
            source_type: 'multiple_image_base64',
            items: input.imagesBase64.map((data) => ({ content_type: 'image/jpeg', data })),
          },
  };
  // link rỗng thì bỏ hẳn key khỏi body — gửi link:"" là dễ ăn 400.
  const link = input.link.trim();
  if (link) body.link = link;

  const { data, status } = await api<{ id: string }>('/pins', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return { id: data.id, status };
}
