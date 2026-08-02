import { useCallback, useEffect, useRef, useState } from 'react';
import Compose from './components/Compose';
import Home from './components/Home';
import { getUserAccount, listBoards, PinterestError } from './lib/pinterest';
import * as store from './lib/storage';
import type { AuthState, Board, Draft, Settings } from './lib/types';
import { MAX_IMAGES } from './lib/types';

interface Toast {
  text: string;
  error: boolean;
}

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(store.getSettings);
  const [auth, setAuthState] = useState<AuthState | null>(store.getAuth);
  const [boards, setBoards] = useState<Board[]>(() => store.getCachedBoards() ?? []);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const booted = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const addImages = useCallback(
    async (files: Blob[]) => {
      const imgs = files.slice(0, MAX_IMAGES);
      if (!imgs.length) return;
      const now = Date.now();
      const draft: Draft = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        images: imgs.map((blob) => ({ id: crypto.randomUUID(), blob })),
        title: '',
        description: '',
        altText: '',
        link: '',
        boardId: null,
        boardName: '',
        isNewBoard: false,
      };
      try {
        await store.saveDraft(draft);
      } catch {
        showToast('Không lưu được nháp vào IndexedDB', true);
      }
      setDrafts((ds) => [draft, ...ds]);
      setOpenId(draft.id);
    },
    [showToast],
  );

  // Khởi động: đọc nháp, bắt token từ OAuth callback, nhặt ảnh share_target.
  useEffect(() => {
    if (booted.current) return; // StrictMode mount đôi — chạy một lần là đủ
    booted.current = true;

    void store.listDrafts().then(setDrafts);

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

    if (new URLSearchParams(window.location.search).has('shared')) {
      history.replaceState(null, '', window.location.pathname);
      void store.takeInbox().then((files) => {
        if (files.length) void addImages(files);
      });
    }
  }, [addImages, showToast]);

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

  // Có phiên đăng nhập → lấy username + board list (cache 24h).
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

  const updateDraft = useCallback((next: Draft) => {
    const stamped = { ...next, updatedAt: Date.now() };
    setDrafts((ds) => ds.map((d) => (d.id === stamped.id ? stamped : d)));
    // Autosave nợ 400ms để gõ phím không đập IndexedDB liên tục
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void store.saveDraft(stamped);
    }, 400);
  }, []);

  // Lưu ngay, không debounce — cho hành động rõ ràng (nút Lưu nháp, sau khi đăng)
  const saveDraftNow = useCallback(
    async (next: Draft) => {
      const stamped = { ...next, updatedAt: Date.now() };
      setDrafts((ds) => ds.map((d) => (d.id === stamped.id ? stamped : d)));
      window.clearTimeout(saveTimer.current);
      try {
        await store.saveDraft(stamped);
      } catch {
        showToast('Không lưu được nháp vào IndexedDB', true);
      }
    },
    [showToast],
  );

  const removeDraft = useCallback(async (id: string) => {
    await store.deleteDraft(id);
    setDrafts((ds) => ds.filter((d) => d.id !== id));
    setOpenId((cur) => (cur === id ? null : cur));
  }, []);

  const saveSettings = useCallback(
    (s: Settings) => {
      store.setSettings(s);
      setSettingsState(s);
      showToast('Đã lưu cài đặt');
    },
    [showToast],
  );

  const connect = useCallback(() => {
    const base = settings.workerUrl.trim().replace(/\/$/, '');
    if (!base) {
      showToast('Nhập Worker URL trong Cài đặt trước khi kết nối', true);
      return;
    }
    window.location.href = `${base}/oauth/start`;
  }, [settings.workerUrl, showToast]);

  const disconnect = useCallback(() => {
    store.setAuth(null);
    setAuthState(null);
    showToast('Đã ngắt kết nối Pinterest');
  }, [showToast]);

  const open = openId ? (drafts.find((d) => d.id === openId) ?? null) : null;

  return (
    <>
      {open ? (
        <Compose
          draft={open}
          boards={boards}
          connected={!!auth}
          onBack={() => setOpenId(null)}
          onChange={updateDraft}
          onSaveNow={saveDraftNow}
          onRefreshBoards={refreshBoards}
          onToast={showToast}
        />
      ) : (
        <Home
          settings={settings}
          onSaveSettings={saveSettings}
          auth={auth}
          onConnect={connect}
          onDisconnect={disconnect}
          drafts={drafts}
          onAddImages={(files) => void addImages(files)}
          onOpenDraft={setOpenId}
          onDeleteDraft={(id) => void removeDraft(id)}
          onToast={showToast}
        />
      )}
      {toast && (
        <div className={`toast${toast.error ? ' toast-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </>
  );
}
