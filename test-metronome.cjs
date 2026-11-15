const assert = require('node:assert/strict');
const fs = require('node:fs');
assert.ok(fs.existsSync('dist/metronome-core.js'), 'Metronome timing module must exist');
const { normalize, beatSeconds, tapTempo, Timeline } = require('./dist/metronome-core.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

const base = normalize({});
assert.equal(base.bpm, 90);
assert.deepEqual(base.accents, [2, 1, 1, 1]);
assert.deepEqual(normalize({ beats: 6, unit: 8 }).accents, [2, 1, 1, 2, 1, 1]);
assert.throws(() => normalize({ bpm: 0 }));
for (const bad of [NaN, Infinity, '', 29, 241, 90.5]) assert.throws(() => normalize({ bpm: bad }));
for (const bad of [0, 13, 2.5]) assert.throws(() => normalize({ beats: bad }));
assert.throws(() => normalize({ unit: 3 }));
assert.throws(() => normalize({ subdivision: 5 }));
assert.throws(() => normalize({ accents: [2] }));
assert.throws(() => normalize({ volume: 101 }));
assert.throws(() => normalize({ sound: 'unknown' }));
close(beatSeconds(normalize({ bpm: 120, unit: 4 })), .5);
close(beatSeconds(normalize({ bpm: 120, unit: 8 })), .5);

const timeline = new Timeline(normalize({ bpm: 120, beats: 3, subdivision: 2, accents: [2, 1, 0] }));
timeline.reset(10);
const events = timeline.take(10, 1.6);
assert.equal(events.length, 7);
assert.deepEqual(events.map(e => e.time), [10, 10.25, 10.5, 10.75, 11, 11.25, 11.5]);
assert.deepEqual(events.map(e => e.level), [2, .5, 1, .5, 0, 0, 2]);
assert.deepEqual(events.map(e => e.beat), [0, 0, 1, 1, 2, 2, 0]);
assert.equal(events[6].bar, 2);
assert.equal(timeline.take(10, 1.6).length, 0, 'Never schedule twice');
const late = timeline.take(30, .1);
assert.ok(late.length <= 1, 'No catch-up audio burst');
assert.ok(late.every(e => e.time >= 30));
timeline.reset(40);
assert.equal(timeline.take(40, .1)[0].beat, 0);
const fast = new Timeline(normalize({ bpm: 240, subdivision: 4 }));
fast.reset(0); fast.take(0, .1);
assert.ok(fast.take(.19, .1).every(e => e.time >= .19), 'Moderately delayed timer must not bunch past clicks');

for (const subdivision of [1, 2, 3, 4]) {
  const t = new Timeline(normalize({ bpm: 60, beats: 1, subdivision }));
  t.reset(0);
  const ev = t.take(0, .99);
  assert.equal(ev.length, subdivision);
  close(ev.at(-1).time, (subdivision - 1) / subdivision);
}
let taps = tapTempo([], 0); assert.equal(taps.bpm, null);
taps = tapTempo(taps.times, 500); assert.equal(taps.bpm, 120);
taps = tapTempo(taps.times, 1000); assert.equal(taps.bpm, 120);
const accidental = tapTempo(taps.times, 1100); assert.equal(accidental.bpm, null); assert.deepEqual(accidental.times, taps.times);
taps = tapTempo(taps.times, 4000); assert.equal(taps.bpm, null); assert.deepEqual(taps.times, [4000]);
taps = tapTempo(taps.times, 6000); assert.equal(taps.bpm, 30);
console.log('Passed metronome: input bounds, meter units, accents/mutes, subdivision timing, bar wrapping, resync and tap tempo.');
