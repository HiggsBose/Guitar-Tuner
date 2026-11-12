(function (root) {
  'use strict';
  const STRINGS = [
    { number: 6, note: 'E', octave: 2, midi: 40 },
    { number: 5, note: 'A', octave: 2, midi: 45 },
    { number: 4, note: 'D', octave: 3, midi: 50 },
    { number: 3, note: 'G', octave: 3, midi: 55 },
    { number: 2, note: 'B', octave: 3, midi: 59 },
    { number: 1, note: 'E', octave: 4, midi: 64 }
  ];
  const frequency = (midi, a4 = 440) => a4 * Math.pow(2, (midi - 69) / 12);
  const cents = (actual, target) => 1200 * Math.log2(actual / target);
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const targetFrequency = (s, a4 = 440) => s.mode === 'hz' ? s.hz : frequency(s.midi, a4);
  function nearestString(hz, a4 = 440, strings = STRINGS) {
    return strings.reduce((best, s) => Math.abs(cents(hz, targetFrequency(s, a4))) < Math.abs(cents(hz, targetFrequency(best, a4))) ? s : best);
  }
  function normalizeTuning(value) {
    if (!value || !Number.isFinite(value.a4) || value.a4 < 400 || value.a4 > 480 || !Array.isArray(value.strings) || value.strings.length !== 6) throw new Error('调弦配置格式无效');
    const strings = value.strings.map((s, i) => {
      if (!s || !['note', 'hz'].includes(s.mode)) throw new Error(`${6 - i} 弦的设置方式无效`);
      if (s.mode === 'note' && !Number.isInteger(s.midi)) throw new Error(`${6 - i} 弦请选择音名和八度`);
      const hz = targetFrequency(s, value.a4);
      if (!Number.isFinite(hz) || hz < 60 || hz > 450) throw new Error(`${6 - i} 弦的目标频率需要在 60–450 Hz 之间`);
      const midi = s.mode === 'note' ? s.midi : Math.round(69 + 12 * Math.log2(hz / value.a4));
      return { number: 6 - i, mode: s.mode, midi, hz: s.mode === 'hz' ? hz : null, note: NOTE_NAMES[(midi % 12 + 12) % 12], octave: Math.floor(midi / 12) - 1 };
    });
    return { a4: value.a4, strings };
  }
  function standardTuning(a4 = 440) {
    return normalizeTuning({ a4, strings: STRINGS.map(s => ({ mode: 'note', midi: s.midi })) });
  }
  // YIN cumulative mean normalized difference, then parabolic interpolation.
  // Pair averaging before downsampling reduces high-frequency interference.
  function detectPitch(input, sampleRate) {
    let energy = 0;
    for (let i = 0; i < input.length; i++) energy += input[i] * input[i];
    const rms = Math.sqrt(energy / input.length);
    if (rms < 0.003) return { frequency: null, rms, confidence: 0 };
    const step = sampleRate >= 40000 ? 2 : 1;
    const rate = sampleRate / step;
    const samples = new Float32Array(Math.floor(input.length / step));
    for (let i = 0; i < samples.length; i++) samples[i] = step === 2 ? (input[2 * i] + input[2 * i + 1]) / 2 : input[i];
    const maxLag = Math.min(Math.ceil(rate / 50), Math.floor(samples.length / 2));
    const minLag = Math.floor(rate / 550);
    const count = samples.length - maxLag;
    const diff = new Float32Array(maxLag + 1);
    let sum = 0;
    diff[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      let d = 0;
      for (let i = 0; i < count; i++) { const delta = samples[i] - samples[i + lag]; d += delta * delta; }
      sum += d;
      diff[lag] = sum ? d * lag / sum : 1;
    }
    let lag = minLag;
    for (; lag < maxLag; lag++) {
      if (diff[lag] < 0.12) {
        while (lag + 1 <= maxLag && diff[lag + 1] < diff[lag]) lag++;
        break;
      }
    }
    if (lag >= maxLag || diff[lag] > 0.15) return { frequency: null, rms, confidence: 0 };
    const a = diff[lag - 1], b = diff[lag], c = diff[lag + 1];
    const denominator = 2 * (2 * b - a - c);
    const offset = denominator ? (c - a) / denominator : 0;
    const hz = rate / (lag + offset);
    return { frequency: hz >= 50 && hz <= 550 ? hz : null, rms, confidence: 1 - b };
  }
  const api = { STRINGS, NOTE_NAMES, frequency, cents, targetFrequency, nearestString, normalizeTuning, standardTuning, detectPitch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pitch = api;
})(typeof window === 'undefined' ? globalThis : window);
