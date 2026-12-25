// 28f43107cb3f is replaced by build.mjs with a hash of the build. The same
// version is embedded in index.html, so a page can tell whether it is stale.
const VERSION = '28f43107cb3f';
const CACHE = 'cube-studio-' + VERSION, FONTS = 'cube-studio-fonts';
const CORE = ['./', './index.html', './tower.html', './three.min.js', './fonts/rubik.woff2', './fonts/martian-wght.woff2', './fonts/martian-wdth.woff2', './manifest.webmanifest', './logo.svg'];

// GitHub Pages' CDN can keep serving the previous index.html for minutes
// even to a no-store fetch (that is how a phone kept the removed 15s button
// after the update had deployed). A unique query on the internal fetch
// bypasses that edge cache; the response is stored under the clean URL.
const freshUrl = (url) => {
  const u = new URL(url, self.location.href);
  u.searchParams.set('__cube_fresh', Date.now().toString(36) + VERSION);
  return u.href;
};
const fetchFresh = (url) => fetch(freshUrl(url), { cache: 'no-store', credentials: 'same-origin' });

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE)
    .then((cache) => Promise.all(CORE.map(async (u) => {
      const res = await fetchFresh(u);
      if (!res.ok) throw new Error('precache failed: ' + u);
      await cache.put(u, res);
    })))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cube-studio-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
    .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .then((clients) => clients.forEach((client) => client.postMessage({ type: 'cube-studio-version', version: VERSION })))));

self.addEventListener('message', (e) => {
  if (e.data?.type === 'cube-studio-version-request') {
    e.ports?.[0]?.postMessage({ type: 'cube-studio-version', version: VERSION });
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(FONTS).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { c.put(req, res.clone()); return res; })));
  } else if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      // Pages come fresh from the network (cache-busted past the CDN) so a
      // returning visitor gets the new build on this visit, not the next.
      // The cache copy is refreshed too, and is only the offline fallback.
      const clean = url.pathname.endsWith('/tower.html') ? './tower.html' : './index.html';
      e.respondWith(fetchFresh(url.href)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put(clean, copy)));
          }
          return res;
        })
        .catch(() => caches.match(clean, { cacheName: CACHE })));
    } else {
      e.respondWith(caches.match(req, { cacheName: CACHE }).then((hit) => hit || fetch(req)));
    }
  }
});
