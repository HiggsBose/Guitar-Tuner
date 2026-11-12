'use strict';
// Generated with an asset-content hash. Change application files then run build-offline.cjs.
const VERSION = '2005909dd1f5bd3f';
const ASSETS = ["index.html","styles.css","pitch.js","tuning-store.js","app.js","offline.js","manifest.webmanifest","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png"];
const PREFIX = 'string-tuner:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const urlFor = name => new URL(name, self.registration.scope).href;
const urls = ASSETS.map(urlFor);
const htmlURL = urlFor('index.html');
async function progress(done, failed = false) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  for (const client of clients) client.postMessage({ type: 'OFFLINE_PROGRESS', done, total: ASSETS.length, failed });
}

async function download(name) {
  const response = await fetch(new Request(urlFor(name), { cache: 'reload', credentials: 'same-origin', redirect: 'error' }));
  if (!response.ok || response.type === 'opaque') throw new Error('Asset unavailable');
  const type = response.headers.get('content-type') || '';
  if (name.endsWith('.js') && !/(javascript|ecmascript)/i.test(type)) throw new Error('Invalid script');
  if (name.endsWith('.css') && !type.includes('text/css')) throw new Error('Invalid stylesheet');
  if (name.endsWith('.png') && !type.includes('image/png')) throw new Error('Invalid icon');
  // Never save an authentication redirect or an error page as the offline app.
  if (name === 'index.html' && !(await response.clone().text()).includes('data-tuner-app="offline-v1"')) throw new Error('Not the application');
  if (name.endsWith('.webmanifest')) await response.clone().json();
  return response;
}
async function complete() {
  const cache = await caches.open(CACHE);
  return (await Promise.all(urls.map(url => cache.match(url)))).every(Boolean);
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Download and validate all files before committing this cache version.
    let done = 0;
    try {
      await progress(done);
      const responses = await Promise.all(ASSETS.map(async name => { const response = await download(name); await progress(++done); return response; }));
      const cache = await caches.open(CACHE);
      await Promise.all(responses.map((response, i) => cache.put(urls[i], response)));
    } catch (error) { await progress(done, true); throw error; }
    // Wait for older tabs to close before activating an update.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const home = new URL(self.registration.scope);
  if (url.origin !== home.origin) return;
  let key;
  if (request.mode === 'navigate' && (url.pathname === home.pathname || url.pathname === new URL(htmlURL).pathname)) key = htmlURL;
  else { url.search = ''; if (urls.includes(url.href)) key = url.href; }
  if (!key) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (saved) return saved;
    // Do not mix a newly deployed asset into a running old cache version.
    try { return await fetch(request); }
    catch (_) { return new Response('离线文件缺失，请联网重新打开。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
  })());
});
self.addEventListener('message', event => {
  if (!['CHECK_OFFLINE', 'REPAIR_OFFLINE'].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    try {
      if (event.data.type === 'REPAIR_OFFLINE' && !(await complete())) {
        // Repair requires the same version on the server, avoiding mixed releases.
        const latest = await fetch(new Request(urlFor('sw.js'), { cache: 'no-store', redirect: 'error' }));
        if (!latest.ok || !(await latest.text()).includes("const VERSION = '" + VERSION + "';")) throw new Error('New version available');
        const responses = await Promise.all(ASSETS.map(download));
        const cache = await caches.open(CACHE);
        await Promise.all(responses.map((response, i) => cache.put(urls[i], response)));
      }
      event.ports[0]?.postMessage({ ready: await complete(), version: VERSION });
    } catch (_) { event.ports[0]?.postMessage({ ready: false, version: VERSION }); }
  })());
});
