// Service worker: installable app, offline start, and never a stale bundle.
//
// The build id is stamped into this file when the site is built, so every deploy
// gets a new cache name and a new worker. Rules:
//  - anything belonging to Supabase (or any cross-origin request) is never
//    touched: the database and the auth API must always hit the network
//  - a page navigation always asks the network first, bypassing the browser's
//    own HTTP cache; the cached shell is used only when the network fails, so a
//    phone holding an old build gets the new one on its next open
//  - built assets carry a content hash in their filename, so caching them by
//    URL can never mix two builds
//  - the new worker takes over at once (skipWaiting + clients.claim) and the
//    page reloads itself once, so the first open after a deploy shows the new
//    build rather than the one before it
const BUILD = 'a7ce66b-202701021133';
const VERSION = `hasr-shamel-${BUILD}`;
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const SHELL_URL = './index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      // the shell is fetched fresh; a failed fetch must not block the install
      try {
        await cache.add(new Request(SHELL_URL, { cache: 'reload' }));
      } catch {
        /* offline install: the shell lands on the first successful open */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // every cache of an older build goes: its name carries the old build id
      await Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'VERSION' && event.source) {
    event.source.postMessage({ type: 'VERSION', build: BUILD });
  }
});

function isSupabase(url) {
  return /supabase\.(co|in)$/.test(url.hostname) || url.pathname.startsWith('/auth/v1') || url.pathname.startsWith('/rest/v1');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isSupabase(url)) return; // straight to the network, untouched

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL);
        // network first, and no-store so neither this worker nor the browser's
        // HTTP cache can hand back yesterday's index.html while online
        try {
          const response = await fetch(request, { cache: 'no-store' });
          if (response && response.ok) {
            cache.put(SHELL_URL, response.clone()).catch(() => {});
            return response;
          }
        } catch {
          /* offline: fall back to the shell we kept */
        }
        const cached = await cache.match(SHELL_URL);
        if (cached) return cached;
        return fetch(request, { cache: 'reload' });
      })(),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // hashed build assets: serve from cache, refresh in the background
  event.respondWith(
    caches.open(ASSETS).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
