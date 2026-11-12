const assert = require('node:assert/strict');
const { standardTuning, normalizeTuning, targetFrequency, nearestString, frequency, detectPitch, cents } = require('./dist/pitch.js');
const { decode, encode, saveSet } = require('./dist/tuning-store.js');
const dropD = standardTuning(); dropD.strings[0].midi = 38;
const custom = normalizeTuning(dropD);
assert.equal(custom.strings[0].note, 'D');
assert.equal(nearestString(frequency(38), 440, custom.strings).number, 6);
assert.ok(Math.abs(targetFrequency(custom.strings[0]) - 73.41619) < 0.001);
custom.strings[1] = { mode: 'hz', hz: 108.25 };
const mixed = normalizeTuning(custom);
const shifted = normalizeTuning({ ...mixed, a4: 432 });
assert.equal(targetFrequency(shifted.strings[1], 432), 108.25);
assert.notEqual(targetFrequency(mixed.strings[0], 440), targetFrequency(shifted.strings[0], 432));
let sets = saveSet([], 'Drop D', mixed);
mixed.strings[0].midi = 40;
assert.equal(sets[0].tuning.strings[0].midi, 38, 'Saved configurations must be independent snapshots');
sets = saveSet(sets, '固定音高', shifted);
const restored = decode(encode(shifted, sets));
assert.equal(restored.sets.length, 2);
assert.equal(restored.current.a4, 432);
assert.equal(restored.current.strings[1].hz, 108.25);
assert.equal(restored.sets[0].tuning.strings[0].midi, 38);
sets = saveSet(sets, 'Drop D', standardTuning());
assert.equal(sets.length, 2);
assert.equal(sets[0].tuning.strings[0].midi, 40);
assert.throws(() => saveSet(sets, ' ', mixed));
assert.throws(() => decode('{bad json'));
assert.throws(() => normalizeTuning({ a4: 440, strings: [] }));
for (const hz of [NaN, Infinity, 0, 59.99, 450.01]) {
  const invalid = standardTuning(); invalid.strings[0] = { mode: 'hz', hz };
  assert.throws(() => normalizeTuning(invalid));
}
let cases = 0;
for (const rate of [44100, 48000, 96000]) for (const hz of [60, 61.735, 65.406, 73.416, 108.25, 311.127, 440, 450]) for (const offset of [-40, 0, 40]) {
  const actual = hz * 2 ** (offset / 1200);
  const wave = Float32Array.from({ length: 4096 }, (_, i) => { const p = 2 * Math.PI * actual * i / rate; return .15 * Math.sin(p) + .3 * Math.sin(2 * p) + .1 * Math.sin(3 * p); });
  const result = detectPitch(wave, rate);
  assert.ok(result.frequency && Math.abs(cents(result.frequency, actual)) < 3, `${rate} ${hz} ${offset}: ${result.frequency}`); cases++;
}
console.log(`Passed tuning sets, persistence, named updates, calibration, invalid inputs, and ${cases} custom-pitch cases.`);
