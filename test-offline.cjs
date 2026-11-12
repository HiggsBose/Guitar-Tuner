const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, 'dist/sw.js'), 'utf8');
const scope = 'https://test.example/tuner/';
function environment() {
  const stores = new Map(), handlers = {};
  let offline = false, badHTML = false;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return { async put(key, value) { entries.set(String(key), value.clone()); }, async match(key) { return entries.get(String(key))?.clone(); } };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); }
  };
  const context = {
    self: { registration: { scope }, clients: { async claim() {}, async matchAll() { return []; } }, addEventListener(name, fn) { handlers[name] = fn; } },
    caches, URL, Request, Response,
    async fetch(request) {
      if (offline) throw new Error('Server is off');
      const name = new URL(request.url).pathname.slice('/tuner/'.length);
      const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : name.endsWith('.png') ? 'image/png' : name.endsWith('.webmanifest') ? 'application/manifest+json' : 'text/html';
      return new Response(badHTML && name === 'index.html' ? '<html>Sign in</html>' : fs.readFileSync(path.join(__dirname, 'dist', name)), { headers: { 'Content-Type': type } });
    }
  };
  vm.runInNewContext(source, context);
  function event(type, data = {}) { let promise; handlers[type]({ ...data, waitUntil(p) { promise = p; } }); return promise; }
  function request(url, mode) { let promise; handlers.fetch({ request: { url, method: 'GET', mode }, respondWith(p) { promise = p; } }); return promise; }
  async function status() { let message; await event('message', { data: { type: 'CHECK_OFFLINE' }, ports: [{ postMessage(value) { message = value; } }] }); return message; }
  return { stores, event, request, status, setOffline(value) { offline = value; }, setBadHTML(value) { badHTML = value; } };
}
(async () => {
  const env = environment();
  await env.event('install'); await env.event('activate'); assert.equal((await env.status()).ready, true);
  env.setOffline(true);
  const home = await env.request(scope + '?from=homescreen', 'navigate');
  assert.match(await home.text(), /data-tuner-app="offline-v1"/);
  for (const name of ['styles.css', 'pitch.js', 'tuning-store.js', 'app.js', 'offline.js', 'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png']) {
    const response = await env.request(scope + name, 'cors'); assert.equal(response.status, 200); assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
  assert.equal(env.request('https://elsewhere.example/account', 'navigate'), undefined);
  assert.equal(env.request(scope + 'account', 'navigate'), undefined);
  const cache = env.stores.values().next().value; cache.delete(scope + 'pitch.js');
  assert.equal((await env.status()).ready, false);
  assert.equal((await env.request(scope + 'pitch.js', 'cors')).status, 503);
  const bad = environment(); bad.setBadHTML(true);
  await assert.rejects(() => bad.event('install'), /Not the application/);
  assert.equal(bad.stores.size, 0);
  console.log('Passed offline navigation, all 10 assets, cache-loss detection, external-route isolation, and login-page rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });
