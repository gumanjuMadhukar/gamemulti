// Empire Rule (by madhukargumanju) — Resource caching Service Worker
// Fingerprinted build files come from the cache; pictures, models and maps come from the cache and are refreshed behind it; network-first for navigation HTML, skip APIs & WS.
const CACHE_NAME = 'empire-rule-cache-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['/']).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('empire-rule-cache-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const p = url.pathname;
  // Never cache live API, WebSocket, admin panel, or Vite dev internals
  if (p.startsWith('/api/') || p.startsWith('/ws') || p.startsWith('/admin') || p.startsWith('/@') || p.startsWith('/src/') || p.startsWith('/node_modules/')) {
    return;
  }

  // Heavy static resources & map tiles: Cache-first (instant reload, minimal bandwidth)
  if (p.startsWith('/assets/') || p.startsWith('/maps/') || p.startsWith('/draco/') || p.startsWith('/basis/') || /\.(glb|tile|hdr|wasm|ktx2|jpg|jpeg|png|webp|woff2?)$/i.test(p)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const hit = await cache.match(req);
        // The build puts a fingerprint in these names, so they never change
        if (hit && /-[\w-]{8}\.(js|css|wasm)$/.test(p)) return hit;
        const fresh = fetch(req).then((res) => {
          // A missing file is answered with the page itself, which must not be kept as a picture or map
          if (res.status === 200 && res.type === 'basic' && !(res.headers.get('content-type') || '').includes('text/html')) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        });
        if (!hit) return fresh;
        // Show what is here at once; next time the newer file is used
        event.waitUntil(fresh.catch(() => {}));
        return hit;
      })
    );
    return;
  }

  // Page navigation: Network-first with cached shell fallback so deploys refresh cleanly
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('/', copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
  }
});
