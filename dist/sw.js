// db1c1540e8a5 is replaced by build.mjs with a hash of the build.
const CACHE = 'cube-studio-db1c1540e8a5', FONTS = 'cube-studio-fonts';
const CORE = ['./', './index.html', './tower.html', './three.min.js', './fonts/rubik.woff2', './fonts/martian-wght.woff2', './fonts/martian-wdth.woff2', './manifest.webmanifest', './logo.svg', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cube-studio-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(FONTS).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { c.put(req, res.clone()); return res; })));
  } else if (url.origin === self.location.origin) {
    // Pages come from the network first so updates arrive; the cache is the offline copy.
    e.respondWith(req.mode === 'navigate'
      ? fetch(req, { cache: 'no-store' }).catch(() => caches.match(url.pathname.endsWith('/tower.html') ? './tower.html' : './index.html', { cacheName: CACHE }))
      : caches.match(req, { cacheName: CACHE }).then((hit) => hit || fetch(req)));
  }
});
