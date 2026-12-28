// sw.js: opens TIKIT with no signal, and shows notifications.
const CACHE = 'tikit-1';
const SHELL = ['./', 'app.css', 'app.js', 'core.js', 'store.js', 'scan.js', 'people.js', 'icons.js', 'vendor/qrcode.js', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
const READER = ['vendor/tesseract.min.js', 'vendor/reader.js', 'vendor/worker.min.js', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/eng.txt', 'vendor/jsqr.js'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// The receipt reader is about 7 MB, so it's fetched once the app is up rather than holding up the first open.
self.addEventListener('message', e => {
  if (e.data === 'reader') e.waitUntil(caches.open(CACHE).then(async c => { for (const f of READER) if (!await c.match(f)) await c.add(f).catch(() => { }); }));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/vendor/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
    return;
  }
  // Newest version when there's signal, last saved version when there isn't.
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return fresh;
    fresh.catch(() => { });
    return Promise.race([fresh, new Promise(r => setTimeout(r, 1200, saved))]).catch(() => saved);
  })());
});

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json().notification; } catch { }
  e.waitUntil(self.registration.showNotification(n.title || 'TIKIT', { body: n.body || '', icon: 'icon-192.png', data: n.navigate }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const to = e.notification.data || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async list => {
    if (!list.length) return self.clients.openWindow(to);
    await list[0].focus();
    list[0].postMessage({ go: new URL(to).hash.slice(1) });
  }));
});
