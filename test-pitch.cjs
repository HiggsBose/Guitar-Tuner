const assert = require('node:assert/strict');
const { STRINGS, frequency, cents, nearestString, detectPitch } = require('./dist/pitch.js');
let passed = 0;
for (const rate of [44100, 48000, 96000]) {
  for (const s of STRINGS) for (const offset of [-40, 0, 40]) for (const harmonic of [false, true]) {
    const hz = frequency(s.midi) * 2 ** (offset / 1200);
    const wave = Float32Array.from({ length: 4096 }, (_, i) => { const p = 2 * Math.PI * hz * i / rate; return harmonic ? 0.13 * Math.sin(p) + 0.3 * Math.sin(2 * p) + 0.12 * Math.sin(3 * p) : 0.3 * Math.sin(p); });
    const detected = detectPitch(wave, rate).frequency;
    assert.ok(detected && Math.abs(cents(detected, hz)) < 3, `${rate} ${s.note}${s.octave} ${offset} harmonic=${harmonic}: ${detected}`);
    assert.equal(nearestString(detected), s); passed++;
  }
}
assert.equal(detectPitch(new Float32Array(4096), 48000).frequency, null);
let seed = 123456;
const noise = Float32Array.from({ length: 4096 }, () => { seed = (1664525 * seed + 1013904223) >>> 0; return (seed / 4294967296 - 0.5) * 0.4; });
assert.equal(detectPitch(noise, 48000).frequency, null);
assert.equal(frequency(69, 432), 432);
console.log(`Passed ${passed} synthetic pitch cases (<3 cents), silence, noise, and calibration.`);
