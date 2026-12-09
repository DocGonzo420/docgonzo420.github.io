// Grid Guide offline cache. Pages and code: cache first, refreshed in the background.
// Season data: network first, so a schedule update shows up on the next load.
const CACHE = 'grid-guide-v1';
const SHELL = ['./', 'index.html', 'text.html', 'cards.html', 'stream.html', 'bot.html', 'overlay.html',
  'style.css', 'lib.js', 'ui.js', 'filters.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'data/seasons.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('grid-guide-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
    return hit ? (net.catch(() => {}), hit) : net;
  }));
});
