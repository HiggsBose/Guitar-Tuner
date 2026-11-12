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
  function nearestString(hz, a4 = 440) {
    return STRINGS.reduce((best, s) => Math.abs(cents(hz, frequency(s.midi, a4))) < Math.abs(cents(hz, frequency(best.midi, a4))) ? s : best);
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
    const maxLag = Math.min(Math.ceil(rate / 60), Math.floor(samples.length / 2));
    const minLag = Math.floor(rate / 450);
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
    return { frequency: hz >= 60 && hz <= 450 ? hz : null, rms, confidence: 1 - b };
  }
  const api = { STRINGS, frequency, cents, nearestString, detectPitch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pitch = api;
})(typeof window === 'undefined' ? globalThis : window);
