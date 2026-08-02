// Service worker: cache app shell + nhận ảnh share từ Android (share_target).
// iOS Safari không có share_target — bên đó dùng file picker như thường.

const CACHE = 'pin-studio-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Android share sheet POST ảnh vào đây; cất vào IndexedDB rồi mở app.
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(handleShare(event.request));
    return;
  }

  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Điều hướng: network-first, offline thì trả shell đã cache.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Asset build có hash: cache-first.
  event.respondWith(
    caches.match(event.request).then(
      (hit) =>
        hit ||
        fetch(event.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
          }
          return res;
        }),
    ),
  );
});

async function handleShare(request) {
  try {
    const form = await request.formData();
    const files = form.getAll('images').filter((f) => typeof f === 'object' && 'arrayBuffer' in f);
    if (files.length) await stashInbox(files.slice(0, 5));
  } catch (err) {
    // Nuốt lỗi để share sheet không kẹt — app sẽ thấy inbox rỗng.
    console.error('share-target:', err);
  }
  return Response.redirect(new URL('/?shared=1', self.location.origin).href, 303);
}

// Cùng DB 'pin-studio' v1 với app — upgrade phải tạo đúng bộ store như src/lib/storage.ts.
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pin-studio', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('inbox')) db.createObjectStore('inbox', { autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function stashInbox(files) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const t = db.transaction('inbox', 'readwrite');
    const store = t.objectStore('inbox');
    for (const f of files) store.add(f);
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}
