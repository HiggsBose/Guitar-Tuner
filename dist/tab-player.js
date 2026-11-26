(() => {
  'use strict';
  class TabPlayer {
    constructor(onState, onEvent) { this.onState=onState;this.onEvent=onEvent;this.generation=0;this.voices=new Set(); }
    stop(message='试听已停止。') {
      this.generation++;this.pending=false;this.running=false;
      clearInterval(this.timer);cancelAnimationFrame(this.frame);
      for(const voice of this.voices){try{voice.osc.stop();}catch(_){}voice.osc.disconnect();voice.gain.disconnect();}
      this.voices.clear();const ctx=this.context;this.context=null;
      if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
      AudioRoute.end(this);
      this.onState(false,false,message);
    }
    async play(score) {
      const sequence=TabScore.timeline(score);
      this.stop('正在启动试听…');const token=this.generation;
      this.pending=true;this.onState(false,true,'正在启动试听…');
      let ctx;
      try {
        AudioRoute.begin(this, 'playback');
        const Audio=window.AudioContext||window.webkitAudioContext;
        ctx=new Audio();this.context=ctx;await ctx.resume();
        if(token!==this.generation){if(ctx.state!=='closed')ctx.close().catch(()=>{});return;}
        if(ctx.state!=='running')throw new Error('音频无法启动。');
        this.pending=false;this.running=true;this.onState(true,false,'按校对后的时值试听 · 合成拨弦音');
        const start=ctx.currentTime+.05;let scheduled=0,displayed=0;
        const pump=()=>{
          try {
          if(token!==this.generation)return;
          if(ctx.state!=='running'){this.stop('音频中断，请重新试听。');return;}
          const now=ctx.currentTime;
          if(scheduled<sequence.events.length&&start+sequence.events[scheduled].time<now-.1){this.stop('页面运行中断，请重新试听。');return;}
          while(scheduled<sequence.events.length&&start+sequence.events[scheduled].time<now+.15){
            const event=sequence.events[scheduled++],when=start+event.time;
            for(const note of event.notes){
              const osc=ctx.createOscillator(),gain=ctx.createGain();
              osc.type='triangle';osc.frequency.value=note.frequency;
              const length=Math.min(event.duration*.9,2),peak=.16/Math.sqrt(Math.max(1,event.notes.length));
              gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(peak,when+.008);gain.gain.exponentialRampToValueAtTime(.001,when+Math.max(.04,length));
              osc.connect(gain);gain.connect(ctx.destination);const voice={osc,gain};this.voices.add(voice);
              osc.onended=()=>{osc.disconnect();gain.disconnect();this.voices.delete(voice);};osc.start(when);osc.stop(when+Math.max(.06,length)+.02);
            }
          }
          }catch(_){this.stop('音频设备出现异常，请重新试听。');}
        };
        const draw=()=>{
          if(token!==this.generation)return;
          while(displayed<sequence.events.length&&start+sequence.events[displayed].time<=ctx.currentTime)this.onEvent(sequence.events[displayed++].index);
          if(ctx.currentTime>=start+sequence.duration+.08){this.stop('试听结束，可调整速度后再练一次。');return;}
          this.frame=requestAnimationFrame(draw);
        };
        pump();if(token!==this.generation)return;
        this.timer=setInterval(pump,25);this.frame=requestAnimationFrame(draw);
      }catch(_){if(token===this.generation)this.stop('无法播放，请检查浏览器声音权限后重试。');}
    }
  }
  window.TabPlayer=TabPlayer;
})();
