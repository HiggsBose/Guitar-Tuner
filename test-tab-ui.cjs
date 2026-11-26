// Exercise the real scan controller and player; fake only browser/device boundaries.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const TabScore = require('./dist/tab-score.js');

class Element {
  constructor(tag = '') {
    this.tag = tag; this.handlers = {}; this.children = []; this.options = [];
    this.attrs = {}; this.style = {}; this.hidden = false; this.disabled = false;
    this.checked = false; this._value = ''; this.textContent = '';
    const classes = new Set();
    this.classList = {
      remove: value => classes.delete(value),
      toggle: (value, yes) => yes ? classes.add(value) : classes.delete(value)
    };
  }
  set value(value) {
    value = String(value);
    this._value = this.tag === 'select' && !this.options.some(option => option.value === value) ? '' : value;
  }
  get value() { return this._value; }
  addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  async fire(type, extra = {}) {
    for (const fn of this.handlers[type] || []) await fn({ target: this, preventDefault() {}, ...extra });
  }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key]; }
  append(node) { this.children.push(node); }
  add(option) { this.options.push(option); }
  replaceChildren(...nodes) { this.children = nodes; this.options = nodes; }
}

function harness() {
  const html = fs.readFileSync('dist/index.html', 'utf8'), elements = new Map();
  for (const match of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g)) elements.set(match[2], new Element(match[1]));
  const get = id => { assert.ok(elements.has(id), `Missing DOM element: ${id}`); return elements.get(id); };
  for (const match of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    get(match[1]).options = [...match[2].matchAll(/<option\b[^>]*value="([^"]+)"/g)].map(option => ({ value: option[1] }));
  }
  const document = new Element(), window = new Element();
  document.getElementById = get;
  document.createElement = tag => new Element(tag);
  document.createElementNS = (_, tag) => new Element(tag);
  document.querySelectorAll = selector => selector === '#scanEvents button' ? get('scanEvents').children : [];
  const contexts = [], intervals = new Map(), frames = new Map(), timeouts = new Map();
  const config = { holdResume: false }; let nextId = 0;
  class AudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; this.notes = []; contexts.push(this); }
    resume() {
      return new Promise(resolve => {
        this.release = () => { this.state = 'running'; resolve(); };
        if (!config.holdResume) this.release();
      });
    }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createOscillator() {
      const note = { frequency: {}, connect() {}, disconnect() {}, start() {}, stop() { this.stopped = true; } };
      this.notes.push(note); return note;
    }
    createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  }
  window.AudioContext = AudioContext;
  const sandbox = {
    window, document, TabScore, structuredClone, AbortController,
    Option: function (text, value) { this.textContent = text; this.value = value; },
    fetch: async () => ({ ok: true, json: async () => ({ available: true, busy: false }) }),
    setInterval: fn => { intervals.set(++nextId, fn); return nextId; }, clearInterval: id => intervals.delete(id),
    requestAnimationFrame: fn => { frames.set(++nextId, fn); return nextId; }, cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => { timeouts.set(++nextId, fn); return nextId; }, clearTimeout: id => timeouts.delete(id)
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('dist/audio-session.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('dist/tab-player.js', 'utf8'), sandbox);
  sandbox.TabPlayer = window.TabPlayer;
  vm.runInContext(fs.readFileSync('dist/tab-scan.js', 'utf8'), sandbox);
  return { get, document, contexts, intervals, frames, config };
}

const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const draft = {
  version: 1, bpm: 120, beats: 5, unit: 4, capo: 0, measureCount: 1, confirmed: true,
  events: [
    { measure: 1, duration: .5, frets: ['0', '', '', '', '', ''], reviewed: true },
    { measure: 1, duration: .5, frets: ['3', '', '', '', '', ''], reviewed: true }
  ]
};
async function importDraft(app, value = draft) {
  const text = JSON.stringify(value);
  app.get('scanImport').files = [{ size: Buffer.byteLength(text), text: async () => text }];
  await app.get('scanImport').fire('change');
}
async function confirm(app) { app.get('scanConfirm').checked = true; await app.get('scanConfirm').fire('change'); }
async function play(app) { await app.get('scanPlay').fire('click'); await settle(); return app.contexts.at(-1); }

(async () => {
  const app = harness();
  await app.document.fire('toolchange', { detail: { tool: 'scan' } });
  await importDraft(app);
  assert.equal(app.get('scanResult').hidden, false);
  assert.equal(app.get('scanConfirm').checked, false, 'Import must require fresh playback confirmation');
  assert.equal(app.get('scanMeter').value, '5/4', 'Imported nonpreset meter must remain visible');
  assert.equal(app.get('scanPlay').disabled, true);
  await confirm(app);
  assert.equal(app.get('scanMeter').options.filter(option => option.value === '5/4').length, 1);

  // Without focus-time stopping, the next playback frame silently replaces typed frets.
  const audio = await play(app);
  assert.equal(audio.state, 'running');
  const [frameId, staleFrame] = [...app.frames.entries()][0];
  app.frames.delete(frameId); // requestAnimationFrame callbacks are consumed before invocation.
  audio.currentTime = .06; staleFrame();
  await app.get('scanEditor').fire('focusin', { target: app.get('scanFret1') });
  assert.equal(audio.state, 'closed', 'Entering editor must stop active playback before typing');
  assert.equal(app.intervals.size, 0);
  assert.equal(app.frames.size, 0);
  app.get('scanFret1').value = '12';
  await app.get('scanFret1').fire('input');
  audio.currentTime = .4; staleFrame();
  assert.equal(app.get('scanFret1').value, '12', 'A canceled frame must not overwrite pending input');
  await app.get('scanFret1').fire('change');
  assert.equal(app.get('scanConfirm').checked, false, 'Editing must revoke playback confirmation');
  assert.equal(app.get('scanPlay').disabled, true);
  await app.get('scanEvents').children[1].fire('click');
  await app.get('scanEvents').children[0].fire('click');
  assert.equal(app.get('scanFret1').value, '12', 'Edited fret must be stored on the originally selected event');

  // Manual selection must not be immediately moved back by the playback cursor.
  await confirm(app);
  const manualAudio = await play(app), manualFrame = [...app.frames.values()][0];
  await app.get('scanEvents').children[1].fire('click');
  assert.equal(manualAudio.state, 'closed');
  manualAudio.currentTime = .06; manualFrame();
  assert.equal(app.get('scanFret1').value, '3');
  assert.equal(app.get('scanEvents').children[1].getAttribute('aria-pressed'), 'true');

  // Editing while resume is pending must prevent a late device response from starting audio.
  app.config.holdResume = true;
  const pendingAudio = await play(app);
  assert.equal(pendingAudio.state, 'suspended');
  await app.get('scanEditor').fire('focusin', { target: app.get('scanFret1') });
  pendingAudio.release(); await settle();
  assert.equal(pendingAudio.state, 'closed');
  assert.equal(pendingAudio.notes.length, 0);
  assert.equal(app.intervals.size, 0);
  app.get('scanDuration').value = '1'; await app.get('scanDuration').fire('change');
  assert.equal(app.get('scanConfirm').checked, false);
  assert.equal(app.get('scanPlay').disabled, true);

  // A rejected import must retain the current draft rather than show a differently ordered score.
  await importDraft(app, { ...draft, measureCount: 2, events: [{ ...draft.events[0], measure: 2 }, draft.events[1]] });
  assert.equal(app.get('scanError').hidden, false);
  assert.match(app.get('scanError').textContent, /顺序/);
  assert.equal(app.get('scanFret1').value, '3');
  assert.equal(app.get('scanDuration').value, '1');
  console.log('Passed scan UI: imported meter, fresh confirmation, focus/manual-selection stop, preserved fret input, pending resume cancellation and invalid import recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; });
