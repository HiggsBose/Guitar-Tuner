(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const { KEY, normalize, tapTempo, Timeline } = MetronomeCore;
  let settings;
  try { const raw = localStorage.getItem(KEY); settings = normalize(raw === null ? {} : JSON.parse(raw)); }
  catch (_) { settings = normalize(); storageMessage('无法读取节拍设置，已恢复默认。你可以继续练习。'); }
  let audio, master, timeline, timer, frame, running = false, pending = false, generation = 0;
  let queue = [], voices = new Set(), taps = [], activeTool = 'tuner', pulseUntil = 0;
  const units = { 2: '二分', 4: '四分', 8: '八分', 16: '十六分' };
  function storageMessage(message) { $('metroStorage').hidden = false; $('metroStorage').textContent = message; }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); $('metroStorage').hidden = true; }
    catch (_) { storageMessage('浏览器无法保存设置，本次练习仍可使用；关闭页面后可能丢失。'); }
  }
  function message(text) { $('metroMessage').textContent = text; }
  function renderBeats() {
    $('beatGrid').style.setProperty('--beat-columns', Math.min(settings.beats, 6));
    $('beatGrid').style.setProperty('--beat-columns-mobile', settings.beats % 3 === 0 ? 3 : Math.min(settings.beats, 4));
    $('beatGrid').replaceChildren(...settings.accents.map((level, index) => {
      const button = document.createElement('button');
      button.className = 'beat-button'; button.dataset.level = level;
      button.setAttribute('aria-label', `第 ${index + 1} 拍：${['静音', '普通', '重音'][level]}，点击切换`);
      button.innerHTML = `<span>${index + 1}</span><small aria-hidden="true">${['−', '●', '◆'][level]}</small>`;
      button.addEventListener('click', () => {
        const accents = [...settings.accents]; accents[index] = (accents[index] + 2) % 3;
        change({ accents });
        $('beatGrid').children[index].focus({ preventScroll: true });
      });
      return button;
    }));
  }
  function render() {
    $('bpmInput').value = settings.bpm; $('bpmRange').value = settings.bpm;
    $('bpmDown').disabled = settings.bpm <= 30; $('bpmUp').disabled = settings.bpm >= 240;
    $('meterBadge').textContent = `${settings.beats}/${settings.unit}`;
    $('beatsPerBar').value = settings.beats; $('beatUnit').value = settings.unit;
    $('metroVolume').value = settings.volume; $('volumeValue').textContent = settings.volume + '%';
    $('metroSound').value = settings.sound;
    $('tempoName').textContent = settings.bpm < 60 ? 'Largo · 广板' : settings.bpm < 76 ? 'Adagio · 柔板' : settings.bpm < 108 ? 'Andante · 行板' : settings.bpm < 120 ? 'Moderato · 中板' : settings.bpm < 168 ? 'Allegro · 快板' : 'Presto · 急板';
    $('beatUnitHint').textContent = `每个${units[settings.unit]}音符算一拍 · ${settings.bpm} 拍/分钟${settings.unit === 8 && [6, 9, 12].includes(settings.beats) ? '（非附点四分音符 BPM）' : ''}`;
    document.querySelectorAll('[data-bpm]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.bpm) === settings.bpm)));
    document.querySelectorAll('[data-meter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.meter === `${settings.beats}/${settings.unit}`)));
    document.querySelectorAll('[data-subdivision]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.subdivision) === settings.subdivision)));
    renderBeats();
  }
  function clearVoices() {
    for (const voice of voices) { try { voice.osc.stop(); } catch (_) {} voice.osc.disconnect(); voice.gain.disconnect(); }
    voices.clear(); queue = [];
  }
  function resetVisuals() {
    $('tempoDial').classList.remove('pulse');
    [...$('beatGrid').children].forEach(button => { button.classList.remove('current'); button.removeAttribute('aria-current'); });
    $('beatPosition').textContent = '等待开始'; $('barCount').textContent = '从第一拍开始';
  }
  function updateTransport() {
    $('metroToggle').setAttribute('aria-pressed', String(running));
    $('metroToggle').classList.toggle('recording', running || pending);
    $('metroToggleLabel').textContent = pending ? '取消启动' : running ? '停止节拍' : '开始节拍';
    $('metroToggle').querySelector('.transport-icon').textContent = running || pending ? '■' : '▶';
    $('metroStatusDot').classList.toggle('live', running);
    $('metroState').textContent = pending ? '正在启动音频' : running ? '节拍进行中' : '准备开始';
    $('tempoDial').classList.toggle('playing', running);
  }
  function stop(reason) {
    generation++; running = false; pending = false;
    clearInterval(timer); cancelAnimationFrame(frame); clearVoices(); resetVisuals(); updateTransport();
    if (audio?.state === 'running') audio.suspend().catch(() => {});
    AudioRoute.end('metronome');
    if (reason) message(reason);
  }
  function schedule(event) {
    queue.push(event);
    if (!event.level) return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    const soft = settings.sound === 'soft';
    osc.type = soft ? 'sine' : 'triangle';
    const hz = event.level === 2 ? 1320 : event.level === 1 ? 880 : 620;
    osc.frequency.setValueAtTime(hz * (soft ? .65 : 1), event.time);
    const peak = event.level === 2 ? .55 : event.level === 1 ? .32 : .13;
    gain.gain.setValueAtTime(0, event.time);
    gain.gain.linearRampToValueAtTime(peak, event.time + .002);
    gain.gain.exponentialRampToValueAtTime(.001, event.time + .045);
    osc.connect(gain); gain.connect(master);
    const voice = { osc, gain }; voices.add(voice);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); voices.delete(voice); };
    osc.start(event.time); osc.stop(event.time + .05);
  }
  function pump() {
    if (!running) return;
    if (audio.state !== 'running') { stop('音频已中断，请点击开始节拍重新开启。'); return; }
    const now = audio.currentTime;
    if (timeline.next < now) { queue = []; message('节拍已重新同步，从第一拍继续。'); }
    timeline.take(now, .1).forEach(schedule);
  }
  function animate() {
    if (!running) return;
    const now = audio.currentTime;
    while (queue.length && queue[0].time <= now) {
      const event = queue.shift();
      if (event.part === 0) {
        [...$('beatGrid').children].forEach((button, index) => {
          button.classList.toggle('current', index === event.beat);
          if (index === event.beat) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
        });
        $('beatPosition').textContent = `${event.beat + 1} / ${settings.beats} 拍`;
        $('barCount').textContent = `第 ${event.bar} 小节`;
        pulseUntil = event.time + .09;
      }
    }
    $('tempoDial').classList.toggle('pulse', now < pulseUntil);
    frame = requestAnimationFrame(animate);
  }
  async function start() {
    if (running || pending || activeTool !== 'metronome' || document.hidden) return;
    const token = ++generation; pending = true; updateTransport(); $('metroError').hidden = true;
    try {
      AudioRoute.begin('metronome', 'playback');
      if (!audio || audio.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error('unsupported');
        audio = new Audio(); master = audio.createGain(); master.connect(audio.destination);
        audio.addEventListener('statechange', () => { if (running && audio.state !== 'running') stop('音频已中断，请点击开始节拍重新开启。'); });
      }
      await audio.resume();
      if (token !== generation || activeTool !== 'metronome' || document.hidden) {
        if (!running && !pending && audio.state === 'running') audio.suspend().catch(() => {});
        return;
      }
      if (audio.state !== 'running') throw new Error('suspended');
      pending = false; running = true;
      master.gain.setValueAtTime(settings.volume / 100, audio.currentTime);
      timeline = new Timeline(settings); timeline.reset(audio.currentTime + .035);
      updateTransport(); message('跟着拍点，保持呼吸与节奏。');
      pump(); timer = setInterval(pump, 25); frame = requestAnimationFrame(animate);
    } catch (_) {
      if (token !== generation) return;
      stop(); $('metroError').hidden = false;
      $('metroError').textContent = '无法启动音频。请检查浏览器的声音权限，再点击「开始节拍」重试。';
    }
  }
  function change(patch) {
    try {
      settings = normalize({ ...settings, ...patch });
      render(); persist(); $('metroError').hidden = true;
      if (running) {
        clearVoices(); resetVisuals(); timeline = new Timeline(settings); timeline.reset(audio.currentTime + .035); pump();
        message('设置已更新，已从第一拍重新起拍。');
      } else message('设置已保存，点击开始节拍即可练习。');
    } catch (_) {
      $('bpmInput').value = settings.bpm;
      $('metroError').hidden = false; $('metroError').textContent = '请输入 30–240 之间的整数 BPM。';
    }
  }
  function changeMeter(beats, unit) { taps = []; change({ beats, unit, accents: undefined }); }
  $('metroToggle').addEventListener('click', () => running || pending ? stop('已停止。下一次，从第一拍开始。') : start());
  $('bpmInput').addEventListener('change', event => { taps = []; change({ bpm: event.target.value.trim() === '' ? NaN : Number(event.target.value) }); });
  $('bpmRange').addEventListener('input', event => { taps = []; change({ bpm: Number(event.target.value) }); });
  $('bpmDown').addEventListener('click', () => { taps = []; change({ bpm: Math.max(30, settings.bpm - 1) }); });
  $('bpmUp').addEventListener('click', () => { taps = []; change({ bpm: Math.min(240, settings.bpm + 1) }); });
  document.querySelectorAll('[data-bpm]').forEach(button => button.addEventListener('click', () => { taps = []; change({ bpm: Number(button.dataset.bpm) }); }));
  $('tapTempo').addEventListener('click', () => {
    const result = tapTempo(taps, performance.now()); taps = result.times;
    if (result.bpm) { change({ bpm: result.bpm }); message(`点按速度 ${result.bpm} BPM · 继续点按可微调`); }
    else message(taps.length === 1 ? '按你的节奏，再点一次。' : '点按过快，请保持均匀间隔。');
  });
  document.querySelectorAll('[data-meter]').forEach(button => button.addEventListener('click', () => changeMeter(...button.dataset.meter.split('/').map(Number))));
  $('beatsPerBar').addEventListener('change', event => changeMeter(Number(event.target.value), settings.unit));
  $('beatUnit').addEventListener('change', event => changeMeter(settings.beats, Number(event.target.value)));
  document.querySelectorAll('[data-subdivision]').forEach(button => button.addEventListener('click', () => change({ subdivision: Number(button.dataset.subdivision) })));
  $('metroSound').addEventListener('change', event => change({ sound: event.target.value }));
  $('metroVolume').addEventListener('input', event => {
    settings.volume = Number(event.target.value); $('volumeValue').textContent = settings.volume + '%';
    if (audio && master) master.gain.setTargetAtTime(settings.volume / 100, audio.currentTime, .01);
    persist();
  });
  document.addEventListener('toolchange', event => { activeTool = event.detail.tool; if (activeTool !== 'metronome') stop('切换工具后已停止节拍。'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop('页面进入后台后已停止，请点击开始节拍继续。'); });
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || activeTool !== 'metronome') return;
    if (event.target.closest('button, input, select, textarea, a, [contenteditable="true"], [role="tab"]')) return;
    event.preventDefault(); running || pending ? stop('已停止。下一次，从第一拍开始。') : start();
  });
  render(); updateTransport();
})();
