/* Sparkle Kingdom service worker. The whole game is saved on the device the first time it loads, so it opens fast
   and still works on a weak or missing connection. Pages and files open from the saved copy at once and refresh
   quietly in the background, so a new release shows up on the next visit. Calls to other sites (saving, plans) are untouched.
   Bump CACHE with each release that changes files, so old copies are dropped. */
const CACHE = 'sparkle-v4';
const FILES = [
  './', 'index.html', 'terms.html', 'privacy.html', 'legal.css', 'legal.js', 'art-extra.js', 'legacy.js', 'manifest.webmanifest',
  'fonts/fonts.css',
  'fonts/andika-latin-400-normal.woff2', 'fonts/andika-latin-700-normal.woff2',
  'fonts/fredoka-latin-400-normal.woff2', 'fonts/fredoka-latin-500-normal.woff2',
  'fonts/fredoka-latin-600-normal.woff2', 'fonts/fredoka-latin-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  const nav = r.mode === 'navigate';
  const key = nav && new URL(r.url).pathname.endsWith('/') ? './' : r;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(key, { ignoreSearch: nav });
    const net = fetch(r).then(res => { if (res && res.ok) c.put(nav ? key : r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (nav ? c.match('./') : Response.error());
  }));
});
