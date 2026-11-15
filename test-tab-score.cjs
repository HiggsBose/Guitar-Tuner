const assert = require('node:assert/strict');
const fs = require('node:fs');
assert.ok(fs.existsSync('dist/tab-score.js'), 'Tab score module must exist');
const S = require('./dist/tab-score.js');
const I = require('./dist/tab-image.js');
const candidates = [
  { id: 0, string: 1, x: 100, y: 20, width: 12, height: 20, measure: 1 },
  { id: 1, string: 6, x: 101, y: 120, width: 12, height: 20, measure: 1 },
  { id: 2, string: 2, x: 180, y: 40, width: 22, height: 20, measure: 2 },
  { id: 3, string: 3, x: 240, y: 60, width: 12, height: 20, measure: 2 }
];
const score = S.fromRecognition(candidates, [{id:0,text:'0',confidence:95},{id:1,text:'3',confidence:90},{id:2,text:'12',confidence:80},{id:3,text:'',confidence:0}], 20, 2);
assert.equal(score.events.length, 3);
assert.deepEqual(score.events[0].frets, ['0','','','','','3']);
assert.equal(score.events[1].frets[1], '12');
assert.equal(score.events[2].frets[2], '?');
assert.ok(S.issues(score).some(x=>x.includes('未知')));
assert.throws(()=>S.timeline(score), /未知|校对/);
score.events[2].frets[2]='7';
score.events.forEach(e=>e.reviewed=true); score.confirmed=true;
score.events[0].duration=1; score.events[1].duration=.5; score.events[2].duration=.5;
score.bpm=120;
const times=S.timeline(score);
assert.deepEqual(times.events.map(e=>e.time), [0,.5,.75]);
assert.equal(times.duration, 1);
assert.ok(Math.abs(times.events[0].notes[0].frequency-329.6276)<.01);
assert.ok(Math.abs(times.events[0].notes[1].frequency-97.9989)<.01);
assert.equal(S.measureBeats({beats:6,unit:8}),3);
assert.equal(S.measureBeats({beats:3,unit:4}),3);
assert.throws(()=>S.normalize({...score, bpm:0}));
assert.throws(()=>S.normalize({...score, events:[{...score.events[0], frets:['25','','','','','']}]}));
assert.throws(()=>S.normalize({...score, events:[{...score.events[0], duration:0}]}));
assert.throws(()=>S.decode('{bad'));
assert.throws(()=>S.normalize({...score,events:[score.events[1],score.events[0]]}),/顺序/);
const restored=S.decode(S.encode(score)); assert.equal(restored.confirmed,false); assert.equal(restored.events[1].frets[1],'12');
assert.ok(!S.encode(score).includes('data:image'));

function raster(lines=6) {
  const width=800,height=220, data=new Uint8ClampedArray(width*height*4).fill(255);
  function rect(x,y,w,h){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const k=(j*width+i)*4;data[k]=data[k+1]=data[k+2]=0;}}
  for(let l=0;l<lines;l++)rect(20,50+l*24,760,1);
  for(const x of [20,400,779])rect(x,50,1,121);
  // Synthetic digit-shaped strokes with real line interruptions, used only for geometry.
  for(const [x,y] of [[100,50],[250,170],[500,74]]) { rect(x,y-9,3,18);rect(x,y-9,10,3);rect(x,y+6,10,3); }
  return {width,height,data};
}
const found=I.analyze(raster());
assert.equal(found.lines.length,6); assert.equal(found.spacing,24); assert.equal(found.measureCount,2);
assert.ok(found.candidates.some(c=>c.string===1)); assert.ok(found.candidates.some(c=>c.string===6));
assert.ok(found.candidates.some(c=>c.measure===2));
assert.throws(()=>I.analyze(raster(5)), /六条|六线/);
assert.throws(()=>I.analyze({width:50,height:50,data:new Uint8ClampedArray(10000).fill(255)}), /六条|六线|选区/);
const printed=I.analyze({width:1200,height:320,data:require('node:zlib').gunzipSync(fs.readFileSync('tests/fixtures/tab-staff.rgba.gz'))});
assert.equal(printed.candidates.length,16,'dense neighboring notes must not absorb short staff fragments');
assert.equal(printed.measureCount,2);
assert.equal(printed.candidates.filter(c=>c.string===1&&c.measure===2).length,3,'two-digit fret remains one candidate');
console.log('Passed tablature core: geometry, string direction, measures, chords, unknowns, validation, draft roundtrip and playback timing.');
