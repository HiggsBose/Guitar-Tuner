(function (root) {
  'use strict';
  const KEY = 'xianzhun.metronome.v1';
  function normalize(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('节拍设置格式无效');
    const value = { bpm: 90, beats: 4, unit: 4, subdivision: 1, volume: 65, sound: 'click', ...input };
    for (const [key, min, max] of [['bpm', 30, 240], ['beats', 1, 12], ['volume', 0, 100]]) {
      if (!Number.isInteger(value[key]) || value[key] < min || value[key] > max) throw new Error(`${key} 超出有效范围`);
    }
    if (![2, 4, 8, 16].includes(value.unit) || ![1, 2, 3, 4].includes(value.subdivision)) throw new Error('拍号或细分无效');
    if (!['click', 'soft'].includes(value.sound)) throw new Error('音色无效');
    const accents = input.accents ?? Array.from({ length: value.beats }, (_, i) => i === 0 || (value.unit === 8 && [6, 9, 12].includes(value.beats) && i % 3 === 0) ? 2 : 1);
    if (!Array.isArray(accents) || accents.length !== value.beats || accents.some(a => ![0, 1, 2].includes(a))) throw new Error('重音设置无效');
    return { bpm: value.bpm, beats: value.beats, unit: value.unit, subdivision: value.subdivision, volume: value.volume, sound: value.sound, accents: [...accents] };
  }
  const beatSeconds = config => 60 / config.bpm;
  function tapTempo(times, now) {
    if (!times.length || now - times.at(-1) > 2000 || now < times.at(-1)) return { times: [now], bpm: null };
    if (now - times.at(-1) < 250) return { times, bpm: null };
    const next = [...times, now].slice(-7);
    const average = (next.at(-1) - next[0]) / (next.length - 1);
    return { times: next, bpm: Math.max(30, Math.min(240, Math.round(60000 / average))) };
  }
  class Timeline {
    constructor(config) { this.config = normalize(config); this.reset(0); }
    reset(now) { this.next = now; this.step = 0; }
    take(now, horizon = .1) {
      const events = [], c = this.config, interval = beatSeconds(c) / c.subdivision;
      // A blocked page resumes on a fresh downbeat; never replay missed clicks.
      if (this.next < now) this.reset(now + .02);
      while (this.next < now + horizon) {
        const beat = Math.floor(this.step / c.subdivision) % c.beats;
        const part = this.step % c.subdivision;
        const accent = c.accents[beat];
        events.push({ time: this.next, beat, part, bar: Math.floor(this.step / (c.beats * c.subdivision)) + 1, level: accent === 0 ? 0 : part === 0 ? accent : .5 });
        this.next += interval; this.step++;
      }
      return events;
    }
  }
  const api = { KEY, normalize, beatSeconds, tapTempo, Timeline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MetronomeCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
