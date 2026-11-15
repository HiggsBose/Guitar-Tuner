(function (root) {
  'use strict';
  const DURATIONS = [.25, .5, .75, 1, 1.5, 2, 3, 4];
  const OPEN_MIDI = [64, 59, 55, 50, 45, 40]; // Visual top to bottom: string 1 → 6.
  function normalize(input) {
    if (!input || input.version !== 1 || !Array.isArray(input.events) || input.events.length > 96) throw new Error('校对稿格式无效（最多 96 个发音位置）。');
    const result = { version: 1, bpm: input.bpm, beats: input.beats, unit: input.unit, capo: input.capo, measureCount: input.measureCount, confirmed: input.confirmed === true, events: [] };
    for (const [key, lo, hi] of [['bpm',30,240],['beats',1,12],['capo',0,12],['measureCount',1,4]]) {
      if (!Number.isInteger(result[key]) || result[key] < lo || result[key] > hi) throw new Error('速度、拍号、变调夹或小节数无效。');
    }
    if (![2,4,8,16].includes(result.unit)) throw new Error('拍号分母无效。');
    result.events = input.events.map((event, index) => {
      if (!event || !Number.isInteger(event.measure) || event.measure < 1 || event.measure > result.measureCount || !DURATIONS.includes(event.duration)) throw new Error('小节编号或时值无效。');
      if (!Array.isArray(event.frets) || event.frets.length !== 6 || event.frets.some(f => typeof f !== 'string' || !(f === '' || f === '?' || /^(?:[0-9]|1[0-9]|2[0-4])$/.test(f)))) throw new Error('每根弦请输入 0–24 品，空白表示不弹，? 表示未知。');
      return { id: index, measure: event.measure, duration: event.duration, frets: [...event.frets], reviewed: event.reviewed === true,
        confidence: Number.isFinite(event.confidence) ? Math.max(0,Math.min(100,event.confidence)) : 0,
        source: Array.isArray(event.source) ? event.source.slice(0,6).filter(b => b && ['x','y','width','height'].every(k=>Number.isFinite(b[k]) && b[k]>=0)).map(b=>({x:b.x,y:b.y,width:b.width,height:b.height})) : [] };
    });
    if(result.events.some((e,i)=>i && e.measure<result.events[i-1].measure))throw new Error('校对稿中的小节必须按先后顺序排列。');
    return result;
  }
  function fromRecognition(candidates, results, spacing, measureCount) {
    const byId = new Map(results.map(r=>[r.id,r]));
    const events = [];
    for (const candidate of [...candidates].sort((a,b)=>a.measure-b.measure || a.x-b.x || a.string-b.string)) {
      const center = candidate.x + candidate.width / 2;
      let event = events.at(-1);
      if (!event || event.measure !== candidate.measure || Math.abs(center-event.center)>spacing*.55 || event.frets[candidate.string-1] !== '') {
        event = { measure:candidate.measure, center, duration:.5, frets:['','','','','',''], reviewed:false, confidence:100, source:[] }; events.push(event);
      }
      const result = byId.get(candidate.id), text = String(result?.text ?? '').trim();
      event.frets[candidate.string-1] = /^(?:[0-9]|1[0-9]|2[0-4])$/.test(text) ? text : '?';
      event.confidence = Math.min(event.confidence, result?.confidence || 0);
      event.source.push(candidate);
    }
    return normalize({ version:1,bpm:80,beats:4,unit:4,capo:0,measureCount,confirmed:false,events });
  }
  const measureBeats = score => score.beats * 4 / score.unit;
  function issues(value) {
    const score = normalize(value), messages = [];
    if (!score.events.length) messages.push('还没有音符，请识别照片或添加发音位置。');
    if (score.events.some(e=>e.frets.includes('?'))) messages.push('存在未知品位，请补齐或删除对应音符。');
    if (score.events.some(e=>!e.reviewed)) messages.push('品位与时值待校对：逐项确认，或对照原图后确认整段。');
    for(let bar=1;bar<=score.measureCount;bar++) {
      const total=score.events.filter(e=>e.measure===bar).reduce((s,e)=>s+e.duration,0);
      if(Math.abs(total-measureBeats(score))>.001) messages.push(`第 ${bar} 小节：当前 ${total} / ${measureBeats(score)} 个四分拍（试听不会自动补齐）。`);
    }
    if(score.events.some((e,i)=>i && e.measure<score.events[i-1].measure)) messages.push('小节顺序不正确，请调整事件顺序。');
    return messages;
  }
  function timeline(value) {
    const score=normalize(value);
    if(!score.confirmed || !score.events.length || score.events.some(e=>!e.reviewed || e.frets.includes('?'))) throw new Error('请先校对未知品位和时值，并确认试听。');
    let time=0;
    const events=score.events.map((e,index)=>{
      const duration=e.duration*60/score.bpm;
      const notes=e.frets.flatMap((f,i)=>f==='' ? [] : [{string:i+1,fret:Number(f),frequency:440*2**((OPEN_MIDI[i]+Number(f)+score.capo-69)/12)}]);
      const result={index,measure:e.measure,time,duration,notes};time+=duration;return result;
    });
    return {events,duration:time};
  }
  function encode(score) { const value=normalize(score); return JSON.stringify({...value,confirmed:false,events:value.events.map(e=>({...e,source:[]}))},null,2); }
  function decode(text) { if(typeof text!=='string'||text.length>200000)throw new Error('校对稿过大。');return {...normalize(JSON.parse(text)),confirmed:false}; }
  const api={DURATIONS,normalize,fromRecognition,measureBeats,issues,timeline,encode,decode};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TabScore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
