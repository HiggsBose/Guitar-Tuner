const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, 'dist/sw.js'), 'utf8');
const scope = 'https://test.example/tuner/';
function environment() {
  const handlers = {};
  let claimed = false, skipped = false;
  const context = {
    self: { registration: { scope }, clients: { async claim() { claimed = true; } }, async skipWaiting() { skipped = true; }, addEventListener(name, fn) { handlers[name] = fn; } },
    URL, Response, atob, Uint8Array,
    fetch() { throw new Error('Network unavailable, including redirected index.html'); },
    caches: new Proxy({}, { get() { throw new Error('CacheStorage unavailable'); } })
  };
  vm.runInNewContext(source, context);
  function event(type, data = {}) { let promise; handlers[type]({ ...data, waitUntil(p) { promise = p; } }); return promise; }
  function request(url, mode = 'cors', method = 'GET') { let response; handlers.fetch({ request: { url, method, mode }, respondWith(p) { response = p; } }); return response; }
  function status(type = 'CHECK_OFFLINE') { let message; event('message', { data: { type }, ports: [{ postMessage(value) { message = value; } }] }); return message; }
  return { event, request, status, lifecycle: () => ({ claimed, skipped }) };
}
(async () => {
  const env = environment();
  await env.event('install'); await env.event('activate');
  assert.deepEqual(env.lifecycle(), { claimed: true, skipped: true });
  assert.equal(env.status().ready, true); assert.equal(env.status('REPAIR_OFFLINE').protocol, 2);
  const files = ['index.html', 'styles.css', 'audio-session.js', 'pitch.js', 'tuning-store.js', 'app.js', 'metronome-core.js', 'metronome.js', 'tab-scan.css', 'tab-score.js', 'tab-image.js', 'tab-player.js', 'tab-scan.js', 'navigation.js', 'offline.js', 'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
    'audio/E2.wav', 'audio/A2.wav', 'audio/D3.wav', 'audio/G3.wav', 'audio/B3.wav', 'audio/E4.wav'];
  for (const runtime of [env, environment()]) { // Browser terminating and restarting the worker must not lose assets.
    for (const name of files) {
      const response = runtime.request(scope + name + '?v=4');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('X-Tuner-Offline'), env.status().version);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(__dirname, 'dist', name)));
    }
    const home = await runtime.request(scope + '?share=1&v=4', 'navigate').text();
    assert.equal(home, fs.readFileSync(path.join(__dirname, 'dist/index.html'), 'utf8'));
    const probe = await runtime.request(scope + '__tuner_offline_check__?check=1').json();
    assert.equal(probe.assets, files.length); assert.equal(probe.version, env.status().version);
    assert.equal(runtime.request('https://elsewhere.example/tuner/index.html'), undefined);
    assert.equal(runtime.request(scope + 'account', 'navigate'), undefined);
    assert.equal(runtime.request(scope + 'api/tab/status'), undefined);
    assert.equal(runtime.request(scope + 'api/tab/recognize', 'cors', 'POST'), undefined);
    assert.equal(runtime.request(scope + 'index.html', 'cors', 'POST'), undefined);
    assert.equal(runtime.request('https://test.example/index.html'), undefined);
  }
  console.log(`Passed: installation without network/CacheStorage, old-worker activation, exact ${files.length} asset bytes, worker restart, offline navigation with query, probe and route/method isolation.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
