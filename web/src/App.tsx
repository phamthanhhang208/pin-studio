import { KeyRound, LogOut, Link2, Settings as SettingsIcon, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Compose from './components/Compose';
import Connect from './components/Connect';
import Home from './components/Home';
import Preview from './components/Preview';
import { copyDraft } from './lib/clipboard';
import { generateDraft } from './lib/gemini';
import { blobToResizedBase64, PIN_JPEG_QUALITY, PIN_MAX_DIM } from './lib/images';
import { createBoard, createPin, getUserAccount, listBoards, PinterestError } from './lib/pinterest';
import * as store from './lib/storage';
import type { AuthState, Draft, Settings } from './lib/types';
import { LIMITS, MAX_IMAGES } from './lib/types';
import a from './App.module.css';

type Screen = 'home' | 'compose' | 'preview';

interface Toast {
  text: string;
  error: boolean;
}

function newDraft(images: Blob[]): Draft {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    images: images.map((blob) => ({ id: crypto.randomUUID(), blob })),
    note: '',
    link: '',
    title: '',
    description: '',
    altText: '',
    keywords: [],
    boardId: null,
    boardName: '',
    isNewBoard: false,
    newBoardDesc: '',
    boardReason: '',
  };
}

function validate(d: Draft): string | null {
  if (d.images.length === 0 || d.images.length > MAX_IMAGES) return 'Cần 1–5 ảnh';
  if (!d.title.trim()) return 'Thiếu tiêu đề — bấm vào card để viết nội dung trước';
  if (d.title.length > LIMITS.title) return `Tiêu đề vượt ${LIMITS.title} ký tự`;
  if (d.description.length > LIMITS.description) return `Description vượt ${LIMITS.description} ký tự`;
  if (d.altText.length > LIMITS.altText) return `Alt text vượt ${LIMITS.altText} ký tự`;
  if (d.link.trim().length > LIMITS.link) return `Link vượt ${LIMITS.link} ký tự`;
  if (!d.boardId && !d.boardName.trim()) return 'Chọn board hoặc đặt tên board mới';
  return null;
}

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(store.getSettings);
  const [auth, setAuthState] = useState<AuthState | null>(store.getAuth);
  const [boards, setBoards] = useState(() => store.getCachedBoards() ?? []);
  const [posts, setPosts] = useState<Draft[]>([]);
  const [screen, setScreen] = useState<Screen>('home');
  const [working, setWorking] = useState<Draft | null>(null);
  const [sendingIds, setSendingIds] = useState<Set<string>>(new Set());
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState('');
  const [offline, setOffline] = useState(() => store.getFlag('offline'));
  const [bannerHidden, setBannerHidden] = useState(() => store.getFlag('bannerHidden'));
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const booted = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // ---- persist ----

  // Autosave nợ 400ms — chỉ áp cho draft ĐÃ có trong danh sách
  const updateDraft = useCallback((next: Draft) => {
    const stamped = { ...next, updatedAt: Date.now() };
    setPosts((ps) => ps.map((p) => (p.id === stamped.id ? stamped : p)));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void store.saveDraft(stamped);
    }, 400);
  }, []);

  // Ghi IndexedDB ngay (upsert) — cho hành động rõ ràng
  const saveDraftNow = useCallback(
    async (next: Draft) => {
      const stamped = { ...next, updatedAt: Date.now() };
      setPosts((ps) => (ps.some((p) => p.id === stamped.id) ? ps.map((p) => (p.id === stamped.id ? stamped : p)) : [stamped, ...ps]));
      window.clearTimeout(saveTimer.current);
      try {
        await store.saveDraft(stamped);
      } catch {
        showToast('Không lưu được vào IndexedDB', true);
      }
    },
    [showToast],
  );

  // Draft đang soạn: sửa trong state; nếu đã nằm trong danh sách thì autosave theo
  const changeWorking = useCallback(
    (next: Draft) => {
      setWorking(next);
      setPosts((ps) => {
        if (!ps.some((p) => p.id === next.id)) return ps;
        updateDraft(next);
        return ps;
      });
    },
    [updateDraft],
  );

  // ---- luồng soạn ----

  const startCompose = useCallback((images: Blob[] = []) => {
    setWorking(newDraft(images.slice(0, MAX_IMAGES)));
    setGenError('');
    setScreen('compose');
  }, []);

  const openPost = useCallback(
    (id: string) => {
      const post = posts.find((p) => p.id === id);
      if (!post) return;
      setWorking(post);
      setGenError('');
      setScreen(post.title || post.description ? 'preview' : 'compose');
    },
    [posts],
  );

  const generate = useCallback(async () => {
    if (!working) return;
    if (!working.images.length) {
      setGenError('Chọn ít nhất 1 ảnh.');
      return;
    }
    if (!settings.geminiKey.trim()) {
      setGenError('Chưa có Gemini API key — dán vào ô trên header.');
      return;
    }
    setGenBusy(true);
    setGenError('');
    try {
      const g = await generateDraft(
        working.images.map((i) => i.blob),
        boards,
        working.note,
      );
      const match = boards.find((b) => b.name.trim().toLowerCase() === g.board_name.trim().toLowerCase());
      const useExisting = !g.is_new_board && !!match;
      const next: Draft = {
        ...working,
        title: (g.title || '').slice(0, LIMITS.title),
        description: (g.description || '').slice(0, LIMITS.description),
        altText: (g.alt_text || '').slice(0, LIMITS.altText),
        keywords: g.keywords ?? [],
        boardId: useExisting ? match.id : null,
        boardName: useExisting ? match.name : g.board_name,
        isNewBoard: !useExisting,
        newBoardDesc: g.new_board_desc ?? '',
        boardReason: g.board_reason ?? '',
      };
      setWorking(next);
      await saveDraftNow(next);
      setScreen('preview');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Gemini lỗi không rõ');
    } finally {
      setGenBusy(false);
    }
  }, [working, boards, settings.geminiKey, saveDraftNow]);

  const saveWorking = useCallback(async () => {
    if (!working) return;
    await saveDraftNow(working);
    setWorking(null);
    setScreen('home');
    showToast('Đã lưu vào danh sách');
  }, [working, saveDraftNow, showToast]);

  // ---- đăng 1 post: tạo board nếu cần, rồi POST /v5/pins ----

  const submitOne = useCallback(
    async (post: Draft) => {
      if (!auth) {
        showToast('Kết nối Pinterest trước đã — hoặc copy nội dung để đăng tay', true);
        return;
      }
      const problem = validate(post);
      if (problem) {
        showToast(problem, true);
        return;
      }
      setSendingIds((s) => new Set(s).add(post.id));
      try {
        // Board mới chỉ tạo lúc submit: POST /boards → board_id → POST /pins
        let boardId = post.boardId;
        let boardName = post.boardName;
        if (!boardId) {
          const board = await createBoard(post.boardName.trim(), post.newBoardDesc);
          boardId = board.id;
          boardName = board.name;
          void refreshBoards(false);
        }
        const imagesBase64 = await Promise.all(
          post.images.map((i) => blobToResizedBase64(i.blob, PIN_MAX_DIM, PIN_JPEG_QUALITY)),
        );
        const res = await createPin({
          boardId,
          title: post.title.trim(),
          description: post.description.trim(),
          altText: post.altText.trim(),
          link: post.link,
          imagesBase64,
        });
        await saveDraftNow({
          ...post,
          boardId,
          boardName,
          isNewBoard: false,
          publishedPinId: res.id,
          publishedAt: Date.now(),
        });
        showToast(`POST /v5/pins → ${res.status} · pin ${res.id} — ở Trial chỉ mình bạn thấy`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Đăng pin thất bại', true);
      } finally {
        setSendingIds((s) => {
          const next = new Set(s);
          next.delete(post.id);
          return next;
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auth, saveDraftNow, showToast],
  );

  const deletePost = useCallback(
    async (post: Draft) => {
      const msg = post.publishedPinId
        ? 'Bỏ khỏi danh sách? (Pin trên Pinterest không bị xoá)'
        : 'Xoá bản nháp này?';
      if (!window.confirm(msg)) return;
      await store.deleteDraft(post.id);
      setPosts((ps) => ps.filter((p) => p.id !== post.id));
    },
    [],
  );

  const copyPost = useCallback(
    async (post: Draft) => {
      try {
        await copyDraft(post);
        showToast('Đã copy nội dung — dán vào Pinterest khi đăng tay');
      } catch {
        showToast('Không copy được vào clipboard', true);
      }
    },
    [showToast],
  );

  // ---- kết nối / cài đặt ----

  const saveSettings = useCallback((s: Settings, silent = false) => {
    store.setSettings(s);
    setSettingsState(s);
    if (!silent) setToast({ text: 'Đã lưu cài đặt', error: false });
  }, []);

  const refreshBoards = useCallback(
    async (manual = true) => {
      try {
        const items = await listBoards();
        setBoards(items);
        store.setCachedBoards(items);
        if (manual) showToast(`Đã tải ${items.length} board từ Pinterest`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không tải được board', true);
      }
    },
    [showToast],
  );

  const connect = useCallback(() => {
    const base = settings.workerUrl.trim().replace(/\/$/, '');
    if (!base) {
      showToast('Nhập Worker URL trước khi kết nối', true);
      return;
    }
    window.location.href = `${base}/oauth/start`;
  }, [settings.workerUrl, showToast]);

  const disconnect = useCallback(() => {
    store.setAuth(null);
    setAuthState(null);
    showToast('Đã ngắt kết nối Pinterest');
  }, [showToast]);

  const skipConnect = useCallback(() => {
    store.setFlag('offline', true);
    setOffline(true);
  }, []);

  // ---- khởi động ----

  useEffect(() => {
    if (booted.current) return; // StrictMode mount đôi
    booted.current = true;

    void store.listDrafts().then(setPosts);

    const hash = window.location.hash;
    if (hash.startsWith('#pinterest_auth=')) {
      try {
        const payload = JSON.parse(decodeURIComponent(hash.slice('#pinterest_auth='.length))) as {
          session: string;
          access_token: string;
          expires_in: number;
        };
        const next: AuthState = {
          session: payload.session,
          accessToken: payload.access_token,
          expiresAt: Date.now() + payload.expires_in * 1000,
        };
        store.setAuth(next);
        setAuthState(next);
        showToast('Đã kết nối Pinterest');
      } catch {
        showToast('Không đọc được token từ OAuth callback', true);
      }
      history.replaceState(null, '', window.location.pathname);
    } else if (hash.startsWith('#pinterest_error=')) {
      showToast(`Pinterest OAuth lỗi: ${decodeURIComponent(hash.slice('#pinterest_error='.length))}`, true);
      history.replaceState(null, '', window.location.pathname);
    }

    // Ảnh share từ Android (share_target) nằm chờ trong inbox
    if (new URLSearchParams(window.location.search).has('shared')) {
      history.replaceState(null, '', window.location.pathname);
      void store.takeInbox().then((files) => {
        if (files.length) startCompose(files);
      });
    }
  }, [showToast, startCompose]);

  // Có phiên đăng nhập → lấy username + board list (cache 24h)
  useEffect(() => {
    if (!auth) return;
    if (!auth.username) {
      getUserAccount()
        .then((u) => {
          const next = { ...auth, username: u.username };
          store.setAuth(next);
          setAuthState(next);
        })
        .catch((err) => {
          if (err instanceof PinterestError && err.status === 401) {
            store.setAuth(null);
            setAuthState(null);
          }
          showToast(err instanceof Error ? err.message : 'Không đọc được tài khoản', true);
        });
    }
    if (!store.getCachedBoards()) void refreshBoards(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth?.session, auth?.username]);

  // ---- render ----

  if (!auth && !offline) {
    return (
      <>
        <Connect
          workerUrl={settings.workerUrl}
          onWorkerUrl={(url) => saveSettings({ ...settings, workerUrl: url }, true)}
          onConnect={connect}
          onSkip={skipConnect}
        />
        {toast && (
          <div className={`toast${toast.error ? ' toast-error' : ''}`} role="status">
            {toast.text}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <header className={a.head}>
        <div className={a.brand}>
          <span className="mark" aria-hidden="true" />
          <div>
            <h1>Pin Studio</h1>
            <p className={a.sub}>{auth ? `@${auth.username ?? '…'}` : 'chưa kết nối'}</p>
          </div>
        </div>
        <div className={a.headright}>
          <label className={a.key}>
            <KeyRound size={13} />
            <input
              type="password"
              value={settings.geminiKey}
              onChange={(e) => saveSettings({ ...settings, geminiKey: e.target.value }, true)}
              placeholder="Gemini API key"
              aria-label="Gemini API key"
            />
          </label>
          <button
            type="button"
            className="btn-icon"
            aria-label="Cài đặt"
            aria-expanded={showSettings}
            onClick={() => setShowSettings((v) => !v)}
          >
            <SettingsIcon size={15} />
          </button>
          {auth ? (
            <button type="button" className="btn-icon" onClick={disconnect} aria-label="Ngắt kết nối Pinterest">
              <LogOut size={15} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={connect}>
              <Link2 size={14} /> Kết nối
            </button>
          )}
        </div>
      </header>

      <main className={a.main}>
        {showSettings && (
          <section className={a.settings} aria-label="Cài đặt">
            <label className="field">
              <span>Worker URL</span>
              <input
                type="url"
                value={settings.workerUrl}
                placeholder="https://pin-studio-worker.….workers.dev"
                onChange={(e) => saveSettings({ ...settings, workerUrl: e.target.value }, true)}
              />
            </label>
            <label className="field">
              <span>Gemini model</span>
              <input
                value={settings.geminiModel}
                onChange={(e) => saveSettings({ ...settings, geminiModel: e.target.value }, true)}
              />
            </label>
            <p className={a.hint}>
              Key Gemini nằm ở client nên phải khoá HTTP referrer trong Google AI Studio. Gemini báo 403 gần như chắc
              là do referrer chưa được cho phép, không phải key sai.
            </p>
          </section>
        )}

        {auth && !bannerHidden && (
          <p className={a.banner}>
            Ở Trial access, pin tạo qua API là sandbox — chỉ mình bạn thấy. Khi app được duyệt Standard, pin tự công
            khai, không phải sửa gì.
            <button
              type="button"
              className={a.bannerx}
              aria-label="Ẩn thông báo"
              onClick={() => {
                store.setFlag('bannerHidden', true);
                setBannerHidden(true);
              }}
            >
              <X size={13} />
            </button>
          </p>
        )}

        {screen === 'home' && (
          <Home
            posts={posts}
            sendingIds={sendingIds}
            onNew={() => startCompose()}
            onOpen={openPost}
            onSubmit={(p) => void submitOne(p)}
            onDelete={(p) => void deletePost(p)}
            onCopy={(p) => void copyPost(p)}
          />
        )}
        {screen === 'compose' && working && (
          <Compose
            draft={working}
            busy={genBusy}
            error={genError}
            onBack={() => {
              setWorking(null);
              setScreen('home');
            }}
            onChange={changeWorking}
            onGenerate={() => void generate()}
          />
        )}
        {screen === 'preview' && working && (
          <Preview
            draft={working}
            boards={boards}
            busy={genBusy}
            onBack={() => setScreen('compose')}
            onChange={changeWorking}
            onRegenerate={() => void generate()}
            onSave={() => void saveWorking()}
          />
        )}
      </main>

      {toast && (
        <div className={`toast${toast.error ? ' toast-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
