// NoBorder Talk service worker: after the first visit the app opens and works
// without a connection, in the languages used on this device.
// - App files with a version (?v=…): from the cache of this version.
// - Pages and language packs: from the network when online, and kept in
//   "nbt-data", which survives new versions (the app adds the languages it
//   uses there too, see keepOffline() in app.js).
const VERSION = '__BUILD__';
const CACHE = `nbt-${VERSION}`;
const DATA = 'nbt-data';
const SHELL = __SHELL__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nbt-') && k !== CACHE && k !== DATA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function keep(key, res) {
  if (res && res.ok) { const c = await caches.open(DATA); await c.put(key, res.clone()); }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/downloads/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => keep(url.pathname, res))
      .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/')) || Response.error()));
    return;
  }
  const isData = url.pathname === '/phrases.json' || url.pathname.startsWith('/lang/');
  if (isData) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(url.pathname, res))
      .catch(async () => (await caches.match(url.pathname)) || Response.error())));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && url.searchParams.has('v')) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
