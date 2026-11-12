'use strict';
const $ = id => document.getElementById(id);
const { STRINGS, frequency, cents, nearestString, detectPitch } = Pitch;
let a4 = 440, mode = 'auto', selected = STRINGS[0], active = false, starting = false;
let context, stream, source, analyser, frame, samples, generation = 0;
let history = [], lastSignal = 0, lastProcess = 0, toneUntil = 0, toneTimer, oscillator, toneGain;
for (let i = 0; i <= 50; i++) { const tick = document.createElement('i'); if (i % 5 === 0) tick.className = 'major'; $('ticks').append(tick); }
function renderStrings() {
  $('strings').replaceChildren(...STRINGS.map(s => {
    const button = document.createElement('button');
    button.className = 'string' + (s === selected ? ' active' : '');
    button.setAttribute('aria-pressed', String(s === selected));
    button.setAttribute('aria-label', `${s.number} 弦 ${s.note}${s.octave}，${frequency(s.midi, a4).toFixed(2)} 赫兹`);
    button.innerHTML = `<span class="string-number">${s.number} 弦</span><span class="string-note">${s.note}<small>${s.octave}</small></span><span class="string-frequency">${frequency(s.midi, a4).toFixed(2)} Hz</span>`;
    button.addEventListener('click', () => { stopTone(); selected = s; setMode('manual'); resetReading(); });
    return button;
  }));
  $('referenceButton').querySelector('span').textContent = `试听参考音 · ${selected.note}${selected.octave}`;
}
function setMode(next) {
  mode = next; history = [];
  for (const name of ['auto', 'manual']) { $(name + 'Mode').classList.toggle('active', name === mode); $(name + 'Mode').setAttribute('aria-pressed', String(name === mode)); }
  $('stringHint').textContent = mode === 'auto' ? '点击琴弦，锁定目标音' : '已锁定目标音 · 点击切换琴弦';
  renderStrings();
}
function resetReading(message) {
  history = []; lastSignal = 0;
  $('note').textContent = mode === 'manual' ? selected.note : '—';
  $('octave').textContent = mode === 'manual' ? selected.octave : '';
  $('frequency').textContent = '—'; $('cents').textContent = '等待声音'; $('needle').style.opacity = '0';
  $('readout').className = 'readout';
  $('targetLabel').textContent = mode === 'manual' ? `目标 ${selected.number} 弦 · ${frequency(selected.midi, a4).toFixed(2)} Hz` : active ? '轻拨一根空弦' : '准备好你的吉他';
  $('pitchStatus').textContent = message || (active ? '正在聆听，轻拨一根琴弦' : '开启麦克风，轻拨一根琴弦');
  $('direction').textContent = '音准偏差 · 音分（cent）';
}
function showPitch(hz) {
  if (mode === 'auto') { const next = nearestString(hz, a4); if (selected !== next) { selected = next; renderStrings(); } }
  const delta = cents(hz, frequency(selected.midi, a4));
  const tuned = Math.abs(delta) <= 5;
  $('note').textContent = selected.note; $('octave').textContent = selected.octave;
  $('frequency').textContent = hz.toFixed(1);
  $('targetLabel').textContent = `${selected.number} 弦 · 目标 ${frequency(selected.midi, a4).toFixed(2)} Hz`;
  $('cents').textContent = `${delta > 0 ? '+' : ''}${Math.round(delta)} cent`;
  $('needle').style.opacity = '1'; $('needle').style.left = `${50 + Math.max(-50, Math.min(50, delta))}%`;
  $('readout').className = `readout ${tuned ? 'tuned' : 'off'}`;
  $('pitchStatus').textContent = tuned ? '音准正好，保持这个声音' : delta < 0 ? '音偏低 · 轻轻拧紧琴弦' : '音偏高 · 轻轻放松琴弦';
  $('direction').textContent = Math.abs(delta) > 100 ? '偏差较大，请确认琴弦选择，再缓慢调整' : tuned ? '✓ 已进入 ±5 音分的准确区间' : '向中间靠近，慢慢调整弦钮';
}
function processAudio(time) {
  if (!active) return;
  frame = requestAnimationFrame(processAudio);
  if (time - lastProcess < 75) return;
  lastProcess = time;
  analyser.getFloatTimeDomainData(samples);
  if (performance.now() < toneUntil) { $('level').style.width = '0%'; return; }
  const result = detectPitch(samples, context.sampleRate);
  $('level').style.width = `${Math.min(100, result.rms * 650)}%`;
  if (result.frequency) {
    if (history.length && Math.abs(cents(result.frequency, history[history.length - 1])) > 90) history = [];
    history.push(result.frequency); if (history.length > 5) history.shift();
    const sorted = [...history].sort((a, b) => a - b);
    if (history.length >= 3) { showPitch(sorted[Math.floor(sorted.length / 2)]); lastSignal = time; }
  } else { history = []; if (time - lastSignal > 1100) resetReading(result.rms > 0.01 ? '声音不够稳定，请只拨一根空弦' : '正在聆听，轻拨一根琴弦'); }
}
function showError(text) { $('error').textContent = text; $('error').hidden = false; }
function getContext() { if (!context || context.state === 'closed') context = new (window.AudioContext || window.webkitAudioContext)(); return context; }
async function start() {
  if (starting || active) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { showError('当前环境不能使用麦克风。请用 Chrome、Edge 或 Safari 直接打开 HTTPS 网页，或使用 localhost 本地地址。'); return; }
  starting = true; const request = ++generation;
  $('error').hidden = true; $('micButton').querySelector('span').textContent = '取消麦克风请求'; $('connectionStatus').textContent = '请允许麦克风权限';
  let pending;
  try {
    await getContext().resume();
    if (request !== generation) return;
    pending = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, video: false });
    if (request !== generation) { pending.getTracks().forEach(t => t.stop()); return; }
    stream = pending; source = context.createMediaStreamSource(stream); analyser = context.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0;
    source.connect(analyser); // Never connect microphone input to speakers.
    samples = new Float32Array(analyser.fftSize); active = true; starting = false;
    stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => { if (active) { stop(); showError('麦克风已断开，请检查设备后重新开启。'); } }));
    $('connectionStatus').textContent = '麦克风已连接'; $('statusDot').classList.add('live'); $('micButton').classList.add('recording'); $('micButton').querySelector('span').textContent = '停止调音';
    resetReading(); lastProcess = 0; frame = requestAnimationFrame(processAudio);
  } catch (error) {
    pending?.getTracks().forEach(t => t.stop());
    if (request !== generation) return;
    stop();
    const messages = { NotAllowedError: '麦克风权限未获允许。请在浏览器地址栏的网站设置中允许麦克风，然后重试；如果在内嵌预览中，请在独立浏览器打开。', NotFoundError: '没有检测到麦克风，请连接麦克风后重试。', NotReadableError: '无法读取麦克风，请检查系统权限或关闭正在独占麦克风的应用。', SecurityError: '浏览器阻止了麦克风，请在独立浏览器中打开此页面。' };
    showError(messages[error.name] || '麦克风启动失败，请检查浏览器和系统的麦克风设置后重试。');
  }
}
function stop() {
  generation++; active = false; starting = false; cancelAnimationFrame(frame);
  source?.disconnect(); stream?.getTracks().forEach(t => t.stop()); stream = null; source = null; analyser = null;
  $('statusDot').classList.remove('live'); $('connectionStatus').textContent = '麦克风未开启'; $('micButton').classList.remove('recording'); $('micButton').querySelector('span').textContent = '开启麦克风'; $('level').style.width = '0%';
  stopTone(); resetReading();
  if (context?.state === 'running') context.suspend().catch(() => {});
}
function stopTone() {
  clearTimeout(toneTimer);
  if (oscillator) { try { oscillator.stop(); } catch (_) {} oscillator.disconnect(); oscillator = null; }
  toneGain?.disconnect(); toneGain = null; toneUntil = 0;
  $('referenceButton').setAttribute('aria-pressed', 'false');
  $('referenceButton').querySelector('span').textContent = `试听参考音 · ${selected.note}${selected.octave}`;
}
async function playReference() {
  if (oscillator) { stopTone(); resetReading(); return; }
  try {
    await getContext().resume(); stopTone();
    const now = context.currentTime;
    oscillator = context.createOscillator(); toneGain = context.createGain(); oscillator.type = 'sine'; oscillator.frequency.value = frequency(selected.midi, a4);
    toneGain.gain.setValueAtTime(0, now); toneGain.gain.linearRampToValueAtTime(0.15, now + 0.04); toneGain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    oscillator.connect(toneGain); toneGain.connect(context.destination); oscillator.start(now); oscillator.stop(now + 1.9);
    toneUntil = performance.now() + 2500; resetReading('正在播放参考音，检测暂时暂停');
    $('referenceButton').querySelector('span').textContent = '停止参考音'; $('referenceButton').setAttribute('aria-pressed', 'true');
    toneTimer = setTimeout(() => { stopTone(); resetReading(); }, 2500);
  } catch (_) { showError('无法播放参考音，请检查浏览器的音频播放权限。'); }
}
$('micButton').addEventListener('click', () => active || starting ? stop() : start());
$('autoMode').addEventListener('click', () => { stopTone(); setMode('auto'); resetReading(); });
$('manualMode').addEventListener('click', () => { stopTone(); setMode('manual'); resetReading(); });
$('a4').addEventListener('change', event => { stopTone(); a4 = Number(event.target.value); renderStrings(); resetReading(); });
$('referenceButton').addEventListener('click', playReference);
$('helpButton').setAttribute('aria-expanded', 'false');
$('helpButton').addEventListener('click', () => { $('guide').hidden = !$('guide').hidden; $('helpButton').setAttribute('aria-expanded', String(!$('guide').hidden)); if (!$('guide').hidden) $('guide').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { const wasActive = active || starting; stop(); if (wasActive) $('pitchStatus').textContent = '页面切到后台后已暂停，请重新开启麦克风'; } });
window.addEventListener('pagehide', stop);
renderStrings();
