// sw.js: opens TIKIT straight away, with or without signal, keeps it up to date, and shows notifications.
const SHELL = ['./', 'app.css', 'app.js', 'core.js', 'store.js', 'scan.js', 'people.js', 'guide.js', 'icons.js', 'vendor/qrcode.js', 'config.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
// The receipt reader is about 7 MB, so it's fetched once the app is up, and kept apart so that updates don't fetch it again.
const READER = ['vendor/tesseract.min.js', 'vendor/reader.js', 'vendor/worker.min.js', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/eng.txt', 'vendor/jsqr.js'], BIG = 'tikit-reader';

// The app lives in one of two boxes, a or b. An update goes into the spare one and takes over only once every file has
// arrived, so a phone never runs half of one version and half of another.
const WHICH = 'tikit-which';
const box = async () => (await (await caches.open(WHICH)).match('box'))?.text();
const same = async (a, b) => {
  const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map(v => new Uint8Array(v));
  return x.length === y.length && x.every((v, i) => v === y[i]);
};
let busy = null;
const update = () => busy ||= (async () => { // says whether anything was new
  const now = await box(), have = now && await caches.open('tikit-' + now);
  const got = await Promise.all(SHELL.map(async f => [f, await fetch(f, { cache: 'no-cache' })]));
  if (got.some(([, r]) => !r.ok)) return false;
  if (have && !(await Promise.all(got.map(async ([f, r]) => { const old = await have.match(f); return old && same(old, r.clone()); }))).includes(false)) return false;
  const next = now === 'a' ? 'b' : 'a';
  await caches.delete('tikit-' + next);
  const c = await caches.open('tikit-' + next);
  await Promise.all(got.map(([f, r]) => c.put(f, r)));
  await (await caches.open(WHICH)).put('box', new Response(next));
  return true;
})().catch(() => false).finally(() => { busy = null; });
const tell = async fresh => { if (fresh) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ fresh }); };

let renewed = false;
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const had = await box();
    renewed = await update() && !!had;
    if (!await box()) throw new Error('no signal'); // try again next time
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  if (await caches.has('tikit-1')) { // how earlier versions kept things: carry the receipt reader over
    const old = await caches.open('tikit-1'), big = await caches.open(BIG);
    for (const f of READER) { const r = await old.match(f); if (r) await big.put(f, r); }
    await caches.delete('tikit-1');
  }
  await self.clients.claim();
  await tell(renewed);
})()));
self.addEventListener('message', e => {
  if (e.data === 'reader') e.waitUntil(caches.open(BIG).then(async c => { for (const f of READER) if (!await c.match(f)) await c.add(f).catch(() => { }); }));
  if (e.data === 'update') e.waitUntil(update().then(tell));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const now = await box();
    return now && await (await caches.open('tikit-' + now)).match(e.request, { ignoreSearch: true }) || await (await caches.open(BIG)).match(e.request) || fetch(e.request);
  })());
  if (e.request.mode === 'navigate') e.waitUntil(update().then(tell)); // opens from the phone first, then looks for a newer one
});

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json().notification; } catch { }
  e.waitUntil(Promise.all([self.registration.showNotification(n.title || 'TIKIT', { body: n.body || '', icon: 'icon-192.png', data: n.navigate }),
    self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage({ sync: true })))])); // and if TIKIT's open, it goes and gets it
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
