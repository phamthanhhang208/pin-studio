import type { AuthState, Board, Draft, Settings } from './types';

// ---------------------------------------------------------------------------
// IndexedDB — bản nháp mang ảnh Blob nên bắt buộc nằm đây, localStorage sẽ vỡ
// quota. Upgrade phải khớp với public/sw.js (cùng DB 'pin-studio' v1).
// ---------------------------------------------------------------------------

const DB_NAME = 'pin-studio';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('inbox')) db.createObjectStore('inbox', { autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const req = run(t.objectStore(storeName));
    t.oncomplete = () => resolve(req.result as T);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const saveDraft = (d: Draft) => withStore<void>('drafts', 'readwrite', (s) => s.put(d));

export const deleteDraft = (id: string) => withStore<void>('drafts', 'readwrite', (s) => s.delete(id));

// Nháp lưu từ bản cũ có thể thiếu field mới — điền mặc định khi đọc lên.
function normalizeDraft(d: Partial<Draft>): Draft {
  const full = d as Draft;
  return {
    ...full,
    note: full.note ?? '',
    keywords: full.keywords ?? [],
    newBoardDesc: full.newBoardDesc ?? '',
    boardReason: full.boardReason ?? '',
  };
}

export async function listDrafts(): Promise<Draft[]> {
  const all = await withStore<Partial<Draft>[]>('drafts', 'readonly', (s) => s.getAll());
  return all.map(normalizeDraft).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Lấy hết ảnh share_target đang chờ (do sw.js cất vào) và dọn sạch inbox. */
export async function takeInbox(): Promise<Blob[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction('inbox', 'readwrite');
    const store = t.objectStore('inbox');
    const req = store.getAll();
    req.onsuccess = () => store.clear();
    t.oncomplete = () => resolve((req.result as Blob[]) ?? []);
    t.onerror = () => reject(t.error);
  });
}

// ---------------------------------------------------------------------------
// localStorage — key Gemini, cấu hình, phiên OAuth, cache board list.
// Lưu ý: Safari xoá localStorage sau ~7 ngày nếu app chưa Add to Home Screen.
// ---------------------------------------------------------------------------

const LS_SETTINGS = 'pinstudio.settings';
const LS_AUTH = 'pinstudio.auth';
const LS_BOARDS = 'pinstudio.boards';

// Guideline Pinterest không cho trữ dữ liệu API lâu dài → cache board có TTL ngắn.
const BOARDS_TTL_MS = 24 * 60 * 60 * 1000;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getSettings(): Settings {
  return {
    workerUrl: '',
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash',
    ...readJson<Partial<Settings>>(LS_SETTINGS),
  };
}

export function setSettings(s: Settings): void {
  localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
}

export function getAuth(): AuthState | null {
  return readJson<AuthState>(LS_AUTH);
}

export function setAuth(a: AuthState | null): void {
  if (a) localStorage.setItem(LS_AUTH, JSON.stringify(a));
  else localStorage.removeItem(LS_AUTH);
}

export function getCachedBoards(): Board[] | null {
  const cached = readJson<{ boards: Board[]; fetchedAt: number }>(LS_BOARDS);
  if (!cached || Date.now() - cached.fetchedAt > BOARDS_TTL_MS) return null;
  return cached.boards;
}

export function setCachedBoards(boards: Board[]): void {
  localStorage.setItem(LS_BOARDS, JSON.stringify({ boards, fetchedAt: Date.now() }));
}

// Cờ UI nhỏ (đã ẩn banner, dùng không kết nối…)
const LS_FLAGS = 'pinstudio.flags';

export function getFlag(name: string): boolean {
  return readJson<Record<string, boolean>>(LS_FLAGS)?.[name] ?? false;
}

export function setFlag(name: string, value: boolean): void {
  const flags = readJson<Record<string, boolean>>(LS_FLAGS) ?? {};
  flags[name] = value;
  localStorage.setItem(LS_FLAGS, JSON.stringify(flags));
}
