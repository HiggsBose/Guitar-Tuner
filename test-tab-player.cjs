const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const TabScore=require('./dist/tab-score.js');
const contexts=[],intervals=new Map(),frames=new Map(),states=[],shown=[];
const audioSession = { type: 'auto' };
let id=0,hold=false;
class AudioContext {
  constructor(){this.sessionType=audioSession.type;this.state='suspended';this.currentTime=0;this.destination={};this.notes=[];contexts.push(this);}
  resume(){if(hold)return new Promise(resolve=>{this.release=()=>{this.state='running';resolve();};});this.state='running';return Promise.resolve();}
  close(){this.state='closed';return Promise.resolve();}
  createOscillator(){const note={frequency:{},connect(){},disconnect(){},start(time){this.time=time;},stop(){this.stopped=true;}};this.notes.push(note);return note;}
  createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
}
const sandbox={window:{AudioContext},navigator:{audioSession},TabScore,setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:i=>intervals.delete(i),requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:i=>frames.delete(i)};
vm.runInNewContext(fs.readFileSync('dist/audio-session.js','utf8'),sandbox);
vm.runInNewContext(fs.readFileSync('dist/tab-player.js','utf8'),sandbox);
const player=new sandbox.window.TabPlayer((...args)=>states.push(args),index=>shown.push(index));
const score=TabScore.normalize({version:1,bpm:120,beats:4,unit:4,capo:0,measureCount:1,confirmed:true,events:[{measure:1,duration:1,frets:['0','','','','','0'],reviewed:true},{measure:1,duration:.5,frets:['12','','','','',''],reviewed:true}]});
(async()=>{
  await player.play(score);const ctx=contexts.at(-1);
  assert.equal(ctx.sessionType,'playback');
  assert.equal(player.running,true);assert.equal(ctx.notes.length,2);
  assert.ok(Math.abs(ctx.notes[0].frequency.value-329.6276)<.01);assert.equal(ctx.notes[0].time,.05);
  ctx.currentTime=.45;for(const fn of [...intervals.values()])fn();assert.equal(ctx.notes.length,3);assert.equal(ctx.notes[2].time,.55);
  ctx.currentTime=.6;const f=[...frames.values()][0];frames.clear();f();assert.deepEqual(shown,[0,1]);
  player.stop();assert.equal(ctx.state,'closed');assert.equal(intervals.size,0);assert.equal(frames.size,0);assert.ok(ctx.notes.every(n=>n.stopped));
  assert.equal(audioSession.type,'auto');
  hold=true;const pending=player.play(score);const stale=contexts.at(-1);player.stop();hold=false;await player.play(score);const current=contexts.at(-1);stale.release();await pending;
  assert.equal(stale.state,'closed');assert.equal(stale.notes.length,0);assert.equal(player.context,current);assert.equal(player.running,true);
  current.state='suspended';for(const fn of [...intervals.values()])fn();assert.equal(player.running,false);assert.equal(intervals.size,0);
  await player.play(score);contexts.at(-1).currentTime=3;for(const fn of [...intervals.values()])fn();assert.equal(player.running,false,'must not replay stale events after a stall');
  await player.play(score);const broken=contexts.at(-1);broken.createOscillator=()=>{throw new Error('device lost');};broken.currentTime=.45;for(const fn of [...intervals.values()])fn();assert.equal(player.running,false);assert.equal(broken.state,'closed');assert.equal(intervals.size,0);
  await assert.rejects(()=>player.play({...score,confirmed:false}),/校对/);
  console.log('Passed tab playback: chord frequencies, tempo scheduling, display cursor, stop cleanup, cancelled resume, rapid restart, interrupted context and stalled timeline.');
})().catch(error=>{console.error(error);process.exitCode=1;});
