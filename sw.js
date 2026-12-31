// Keeps the whole site working without signal. Fresh copies are fetched in the background when online.
// Raise this number with every release.
const C = 'xj-4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'lock.js', 'lock.json', 'data/locked.txt', 'ili/', 'fresh.js', 'data/locked-ili.txt', 'data/roads-ili.js', 'data/climate.js', 'data/roads.js', 'data/relief.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'assets/relief.webp', 'assets/overpass-latin-wght-normal.woff2', 'assets/icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(async c => {
    // The lock and the locked trip must match each other, so try for the newest ones first, but do not hang on a weak signal
    if (/\/(lock\.json|locked[\w-]*\.txt)$/.test(new URL(e.request.url).pathname)) {
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }), hit = await c.match(e.request);
      if (!hit) return net; net.catch(() => {});
      return Promise.race([net.then(r => r.ok ? r : hit, () => hit), new Promise(f => setTimeout(f, 4000, hit))]);
    }
    const hit = await c.match(e.request, {ignoreSearch:true}), net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
