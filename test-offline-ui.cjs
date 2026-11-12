const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('dist/offline.js', 'utf8');
function run(mode) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, { hidden: false, textContent: '', handlers: {}, classList: { toggle() {} }, addEventListener(n, fn) { this.handlers[n] = fn; }, setAttribute() {} });
    return elements.get(id);
  }
  const state = { mode };
  class Channel {
    constructor() {
      this.port1 = { close() {} };
      this.port2 = { close() {}, postMessage: data => queueMicrotask(() => this.port1.onmessage?.({ data })) };
    }
  }
  const worker = { state: 'activated', postMessage(data, ports) {
    if (state.mode !== 'message-timeout') ports?.[0].postMessage({ ready: true, version: 'test', protocol: 2, assets: 10 });
  } };
  const sw = { controller: mode === 'ready' || mode === 'message-timeout' ? worker : null, addEventListener() {}, removeEventListener() {}, async register() {
    if (state.mode === 'register-timeout') return new Promise(() => {});
    if (state.mode === 'registration-failure') throw new Error('Download failed');
    if (state.mode !== 'activation-timeout') sw.controller = worker;
    return { active: worker };
  } };
  vm.runInNewContext(source, {
    document: { getElementById: element, querySelector: () => ({ content: 'test' }), addEventListener() {} },
    navigator: { serviceWorker: sw, onLine: true }, window: { isSecureContext: true, addEventListener() {} },
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 15)), clearTimeout,
    setInterval: fn => setInterval(fn, 2), clearInterval, MessageChannel: Channel, AbortController, Date, location: { reload() {} },
    fetch: async (url, options) => {
      if (state.mode === 'probe-timeout') return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('Probe timeout'))));
      if (state.mode === 'fake-probe') return new Response('{}');
      return new Response(JSON.stringify({ version: 'test', protocol: 2, assets: 10 }), { headers: { 'X-Tuner-Offline': 'test' } });
    }
  });
  return { state, elements, retry: () => element('retryOffline').handlers.click() };
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  const good = run('ready'); await wait(60);
  assert.match(good.elements.get('offlineStatus').textContent, /离线已就绪/);
  for (const mode of ['register-timeout', 'registration-failure', 'activation-timeout', 'message-timeout', 'probe-timeout', 'fake-probe']) {
    const app = run(mode); await wait(120);
    assert.match(app.elements.get('offlineStatus').textContent, /未完成/, mode);
    assert.equal(app.elements.get('retryOffline').disabled, false, mode);
    app.state.mode = 'ready'; await app.retry();
    assert.match(app.elements.get('offlineStatus').textContent, /离线已就绪/, mode + ' retry');
  }
  console.log('Passed offline UI: ready, registration/download/activation/message/probe timeouts, false probe rejection and recovery by retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
