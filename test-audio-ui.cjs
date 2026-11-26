// Exercise the actual controllers. Only browser DOM and audio-device boundaries are faked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const MetronomeCore = require('./dist/metronome-core.js');
const Pitch = require('./dist/pitch.js');
const TuningStore = require('./dist/tuning-store.js');
class Element {
  constructor() {
    this.value = ''; this.textContent = ''; this.hidden = false; this.disabled = false;
    this.children = []; this.options = []; this.dataset = {}; this.attrs = {}; this.handlers = {}; this.queries = new Map();
    this.style = { setProperty() {} }; const classes = new Set();
    this.classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle: (c, yes) => (yes ?? !classes.has(c)) ? classes.add(c) : classes.delete(c) };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(name, fn) { (this.handlers[name] ??= []).push(fn); }
  fire(name, extra = {}) { for (const fn of this.handlers[name] || []) fn({ target: this, preventDefault() {}, ...extra }); }
  dispatchEvent(event) { for (const fn of this.handlers[event.type] || []) fn(event); }
  append(node) { this.children.push(node); }
  replaceChildren(...nodes) { this.children = nodes; this.options = nodes; }
  add(node) { this.options.push(node); }
  querySelector(selector) { if (!this.queries.has(selector)) this.queries.set(selector, new Element()); return this.queries.get(selector); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() { this.focused = true; }
  scrollIntoView() {}
  closest() { return null; }
}
function harness({ delayed = false, raw = null, noStorage = false, tuner = false, oscillatorFailure = false, decode, audioSession } = {}) {
  const elements = new Map(), selectors = new Map(), contexts = [], intervals = new Map(), frames = new Map();
  let uid = 0, written = null, micResolve;
  const html = fs.readFileSync('dist/index.html', 'utf8');
  for (const match of html.matchAll(/id="([^"]+)"/g)) { assert.ok(!elements.has(match[1]), `Duplicate DOM id ${match[1]}`); elements.set(match[1], new Element()); }
  const get = id => { assert.ok(elements.has(id), `Missing page element ${id}`); return elements.get(id); };
  get('tunerTab').setAttribute('aria-selected', 'true'); get('metronomeTab').setAttribute('aria-selected', 'false');
  get('metronomePanel').hidden = true; get('error').hidden = true;
  if (tuner) { get('toneDuration').value = '5'; get('toneVolume').value = '60'; }
  get('a4').options = [432, 435, 440, 442, 444].map(v => ({ value: String(v) }));
  for (const [attr, key] of [['bpm', 'bpm'], ['meter', 'meter'], ['subdivision', 'subdivision']]) {
    selectors.set(`[data-${attr}]`, [...html.matchAll(new RegExp(`data-${attr}="([^"]+)"`, 'g'))].map(match => { const el = new Element(); el.dataset[key] = match[1]; return el; }));
  }
  const document = new Element(); document.hidden = false; document.getElementById = get;
  document.createElement = () => new Element(); document.querySelectorAll = q => selectors.get(q) || [];
  class Param {
    constructor() { this.value = 0; }
    setValueAtTime(v) { this.value = v; } linearRampToValueAtTime(v) { this.value = v; }
    exponentialRampToValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; }
  }
  class Audio {
    constructor() { this.currentTime = 0; this.state = 'suspended'; this.destination = {}; this.nodes = []; this.gains = []; this.resumes = []; this.listeners = {}; this.sessionType = audioSession?.type; contexts.push(this); }
    resume() { return new Promise(resolve => { const done = () => { this.state = 'running'; resolve(); }; if (delayed) this.resumes.push(done); else done(); }); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    createGain() { const node = { gain: new Param(), connect() {}, disconnect() { this.disconnected = true; } }; this.gains.push(node); return node; }
    createOscillator() {
      if (oscillatorFailure) throw new Error('Audio device failure');
      const node = { frequency: new Param(), connect() {}, disconnect() { this.disconnected = true; }, start(time) { this.startTime = time; }, stop(time) { this.stopTime = time ?? 0; } };
      this.nodes.push(node); return node;
    }
    async decodeAudioData(data) { return decode ? decode(data) : { sample: data }; }
    createBufferSource() {
      const node = this.createOscillator();
      node.playbackRate = new Param();
      return node;
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() { return { fftSize: 4096 }; }
  }
  const window = new Element(); window.AudioContext = Audio; window.isSecureContext = true;
  const sandbox = {
    document, window, MetronomeCore, Pitch, TuningStore, AbortController,
    fetch: async url => ({ ok: true, arrayBuffer: async () => url }),
    localStorage: { getItem: () => raw, setItem(k, v) { if (noStorage) throw new Error('Storage unavailable'); written = v; } },
    navigator: { audioSession, mediaDevices: { getUserMedia: () => new Promise(resolve => { micResolve = resolve; }) } },
    CustomEvent: class { constructor(type, data) { this.type = type; this.detail = data.detail; } },
    Option: function (text, value) { this.textContent = text; this.value = value; },
    performance: { now: () => 1000 }, matchMedia: () => ({ matches: true }),
    setInterval(fn) { intervals.set(++uid, fn); return uid; }, clearInterval: id => intervals.delete(id),
    setTimeout(fn) { return ++uid; }, clearTimeout() {},
    requestAnimationFrame(fn) { frames.set(++uid, fn); return uid; }, cancelAnimationFrame: id => frames.delete(id),
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('dist/audio-session.js', 'utf8'), sandbox);
  for (const name of tuner ? ['app.js', 'metronome.js', 'navigation.js'] : ['metronome.js', 'navigation.js']) vm.runInContext(fs.readFileSync('dist/' + name, 'utf8'), sandbox, { filename: name });
  return { get, contexts, intervals, frames, document, window, selectors, written: () => written, resolveMic: stream => micResolve(stream) };
}
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const open = async app => { await app.get('metronomeTab').fire('click'); };
(async () => {
  const app = harness(); await open(app); await app.get('metroToggle').fire('click'); await settle();
  assert.equal(app.get('metroToggle').getAttribute('aria-pressed'), 'true');
  assert.equal(app.intervals.size, 1);
  const audio = app.contexts[0];
  assert.equal(audio.nodes.length, 1); assert.equal(audio.nodes[0].startTime, .035); assert.equal(audio.nodes[0].frequency.value, 1320);
  audio.currentTime = .04; const draw = app.frames.values().next().value; app.frames.clear(); draw();
  assert.equal(app.get('beatPosition').textContent, '1 / 4 拍');
  await app.selectors.get('[data-meter]').find(e => e.dataset.meter === '6/8').fire('click');
  assert.equal(app.get('beatGrid').children.length, 6);
  assert.deepEqual(app.get('beatGrid').children.map(e => e.dataset.level), [2, 1, 1, 2, 1, 1]);
  assert.equal(audio.nodes[0].stopTime, 0, 'Changing meter cancels previously scheduled voice');
  await app.get('beatGrid').children[0].fire('click'); await app.get('beatGrid').children[0].fire('click');
  assert.equal(app.get('beatGrid').children[0].dataset.level, 0, 'Accent cycle includes mute');
  app.get('metroVolume').value = '0'; await app.get('metroVolume').fire('input');
  assert.equal(audio.gains[0].gain.value, 0); assert.equal(app.get('metroToggle').getAttribute('aria-pressed'), 'true');
  await app.get('tunerTab').fire('click');
  assert.equal(audio.state, 'suspended'); assert.equal(app.intervals.size, 0); assert.equal(app.frames.size, 0);
  assert.ok(audio.nodes.every(n => n.stopTime === 0 && n.disconnected), 'Stop cancels all scheduled voices');
  await open(app); assert.equal(app.get('metroToggle').getAttribute('aria-pressed'), 'false');
  const restored = harness({ raw: app.written() }); assert.equal(restored.get('beatGrid').children.length, 6); assert.equal(restored.get('metroVolume').value, 0);
  app.get('bpmInput').value = ''; await app.get('bpmInput').fire('change');
  assert.equal(app.get('bpmInput').value, 90); assert.equal(app.get('metroError').hidden, false);
  await app.get('metroToggle').fire('click'); await settle(); app.document.hidden = true; await app.document.fire('visibilitychange');
  assert.equal(app.intervals.size, 0); assert.equal(app.get('metroToggle').getAttribute('aria-pressed'), 'false');

  const pending = harness({ delayed: true }); await open(pending); await pending.get('metroToggle').fire('click');
  await pending.get('tunerTab').fire('click'); pending.contexts[0].resumes.shift()(); await settle();
  assert.equal(pending.contexts[0].nodes.length, 0); assert.equal(pending.contexts[0].state, 'suspended'); assert.equal(pending.intervals.size, 0);
  const rapid = harness({ delayed: true }); await open(rapid);
  await rapid.get('metroToggle').fire('click'); await rapid.get('metroToggle').fire('click'); await rapid.get('metroToggle').fire('click');
  rapid.contexts[0].resumes.forEach(resolve => resolve()); await settle();
  assert.equal(rapid.intervals.size, 1); assert.equal(rapid.contexts[0].nodes.length, 1);
  const broken = harness({ raw: '{bad', noStorage: true }); assert.equal(broken.get('metroStorage').hidden, false);
  await broken.get('bpmUp').fire('click'); assert.equal(broken.get('bpmInput').value, 91); assert.equal(broken.get('metroStorage').hidden, false);
  const key = harness(); await key.get('tunerTab').fire('keydown', { key: 'ArrowRight' });
  assert.equal(key.get('metronomePanel').hidden, false); assert.equal(key.get('metronomeTab').tabIndex, 0);
  await key.document.fire('keydown', { code: 'Space', target: key.document }); await settle();
  assert.equal(key.get('metroToggle').getAttribute('aria-pressed'), 'true');
  await key.get('metronomeTab').fire('keydown', { key: 'Home' }); assert.equal(key.get('tunerPanel').hidden, false); assert.equal(key.intervals.size, 0);
  await key.get('tunerTab').fire('keydown', { key: 'ArrowLeft' }); assert.equal(key.get('scanPanel').hidden, false);
  await key.get('scanTab').fire('keydown', { key: 'ArrowLeft' }); assert.equal(key.get('metronomePanel').hidden, false);
  await key.get('metronomeTab').fire('keydown', { key: 'End' }); assert.equal(key.get('scanPanel').hidden, false);

  const session = { type: 'auto' };
  const player = harness({ tuner: true, audioSession: session });
  const click = (app, id) => app.get(id).fire('click');
  click(player, 'micButton'); await settle();
  assert.equal(player.contexts[0].sessionType, 'play-and-record', 'Capture starts in the input session');
  let stopped = false;
  const track = { stop() { stopped = true; }, addEventListener() {} };
  player.resolveMic({ getTracks: () => [track], getAudioTracks: () => [track] }); await settle();
  click(player, 'referenceButton');
  assert.equal(stopped, true, 'Opening player must release microphone tracks before output');
  assert.equal(player.contexts[0].state, 'closed');
  assert.equal(player.get('referenceDialog').open, true);
  click(player, 'toneToggle'); await settle();
  const output = player.contexts[1];
  assert.equal(output.sessionType, 'playback', 'Request media output before creating the reference context');
  assert.equal(output.nodes.length, 1);
  assert.equal(output.nodes[0].loop, true, 'Repeat the recorded pick attack on the audio clock');
  assert.equal(output.nodes[0].buffer.sample, 'audio/E2.wav');
  assert.equal(output.nodes[0].playbackRate.value, 1);
  assert.equal(output.nodes[0].stopTime, undefined, 'Continuous tone has no scheduled end');
  output.currentTime = 2;
  click(player, 'toneToggle');
  assert.equal(output.state, 'closed');
  assert.equal(session.type, 'auto', 'Pausing releases the media session');
  player.get('toneMode').value = 'timed'; player.get('toneMode').fire('change');
  click(player, 'toneToggle'); await settle();
  const resumed = player.contexts[2];
  assert.equal(resumed.nodes[0].stopTime, 5, 'Each timed play starts a fresh duration');
  player.get('toneVolume').value = '0'; player.get('toneVolume').fire('input');
  assert.equal(resumed.gains[0].gain.value, 0);
  player.get('toneDuration').value = '8'; player.get('toneDuration').fire('input');
  assert.equal(resumed.nodes[0].stopTime, 8);
  click(player, 'toneBack');
  assert.equal(resumed.state, 'closed'); assert.equal(player.get('referenceDialog').open, false);
  click(player, 'micButton'); await settle();
  click(player, 'referenceButton'); click(player, 'toneToggle'); await settle();
  let lateStopped = false;
  session.type = 'play-and-record'; // Model an OS capture grant arriving after playback starts.
  player.resolveMic({ getTracks: () => [{ stop() { lateStopped = true; } }] }); await settle();
  assert.equal(lateStopped, true);
  assert.equal(session.type, 'playback', 'After disposing of a late input track restore current output');
  assert.equal(player.contexts.at(-1).state, 'running');
  await open(player); assert.equal(player.contexts.at(-1).state, 'closed');
  click(player, 'metroToggle'); await settle();
  assert.equal(player.contexts.at(-1).sessionType, 'playback');
  click(player, 'metroToggle'); assert.equal(session.type, 'auto');

  const pendingTone = harness({ tuner: true, delayed: true });
  click(pendingTone, 'referenceButton'); click(pendingTone, 'toneToggle');
  click(pendingTone, 'toneToggle'); click(pendingTone, 'toneToggle');
  pendingTone.contexts[0].resumes.shift()(); await settle();
  assert.equal(pendingTone.contexts[0].nodes.length, 0);
  pendingTone.contexts[1].resumes.shift()(); await settle();
  assert.equal(pendingTone.contexts[1].nodes.length, 1);
  pendingTone.document.hidden = true; pendingTone.document.fire('visibilitychange');
  assert.equal(pendingTone.contexts[1].state, 'closed');
  let resolveDecode;
  const loading = harness({ tuner: true, decode: () => new Promise(resolve => { resolveDecode = resolve; }) });
  click(loading, 'referenceButton'); click(loading, 'toneToggle'); await settle();
  click(loading, 'toneBack'); resolveDecode({}); await settle();
  assert.equal(loading.contexts[0].nodes.length, 0, 'Closing during decode must never start a late pluck');
  assert.equal(loading.contexts[0].state, 'closed');
  const failure = harness({ tuner: true, oscillatorFailure: true });
  click(failure, 'referenceButton'); click(failure, 'toneToggle'); await settle();
  assert.match(failure.get('toneStatus').textContent, /重试/);
  console.log('Passed audio/UI: schedule, meter restart, mute, volume, persistence, invalid input, background/tab stop, pending/rapid startup, keyboard, tuner cancellation and device failure.');
})().catch(error => { console.error(error); process.exitCode = 1; });
