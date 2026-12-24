/* Sparkle Kingdom service worker. The whole game is saved on the device the first time it loads, so it opens fast
   and still works on a weak or missing connection. With a connection, pages and files always come from the
   network, so a new release shows up on the next visit. With none, the saved copy opens. Calls to other sites (saving, plans) are untouched.
   Bump CACHE with each release that changes files, so old copies are dropped. */
const CACHE = 'sparkle-v27';
const FILES = [
  './', 'index.html', 'terms.html', 'privacy.html', 'legal.css', 'legal.js', 'art-extra.js', 'legacy.js', 'manifest.webmanifest',
  'fonts/fonts.css',
  'fonts/andika-latin-400-normal.woff2', 'fonts/andika-latin-700-normal.woff2',
  'fonts/fredoka-latin-400-normal.woff2', 'fonts/fredoka-latin-500-normal.woff2',
  'fonts/fredoka-latin-600-normal.woff2', 'fonts/fredoka-latin-700-normal.woff2',
  'snd/sfx.mp3', 'snd/voice-girl.mp3', 'snd/voice-boy.mp3',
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
  const u = new URL(r.url), key = nav ? (u.pathname.endsWith('/') ? './' : u.origin + u.pathname) : r;
  /* Network first: with a connection the newest copy is used and saved. With none, or when the network
     takes more than 4 seconds, the saved copy opens instead (the slow request still finishes and is saved). */
  e.respondWith(caches.open(CACHE).then(async c => {
    const net = fetch(r, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(nav ? key : r, res.clone()); return res; });
    const slow = new Promise((_, no) => setTimeout(no, 4000));
    try { return await Promise.race([net, slow]); }
    catch (err) {
      e.waitUntil(net.catch(() => {}));
      return (await c.match(key, { ignoreSearch: nav })) || (nav ? c.match('./') : Response.error());
    }
  }));
});
