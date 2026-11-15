'use strict';
const $ = id => document.getElementById(id);
const { STRINGS: DEFAULT_STRINGS, NOTE_NAMES, frequency, cents, targetFrequency, normalizeTuning, standardTuning, nearestString, detectPitch } = Pitch;
let savedState, storageWarning = '';
try { savedState = TuningStore.decode(localStorage.getItem(TuningStore.KEY)); }
catch (_) { savedState = { current: standardTuning(), sets: [] }; storageWarning = '无法读取本机保存的配置，已使用标准调弦。'; }
let strings = savedState.current.strings, a4 = savedState.current.a4, sets = savedState.sets;
let mode = 'auto', selected = strings[0], active = false, starting = false;
let context, stream, source, analyser, frame, samples, generation = 0;
let history = [], lastSignal = 0, lastProcess = 0, toneUntil = 0, toneTimer, oscillator, toneGain, toneGeneration = 0;
let tunerVisible = true, toneStarting = false;
for (let i = 0; i <= 50; i++) { const tick = document.createElement('i'); if (i % 5 === 0) tick.className = 'major'; $('ticks').append(tick); }
function renderStrings() {
  $('strings').replaceChildren(...strings.map(s => {
    const button = document.createElement('button');
    button.className = 'string' + (s === selected ? ' active' : '');
    button.setAttribute('aria-pressed', String(s === selected));
    button.setAttribute('aria-label', `${s.number} 弦 ${s.note}${s.octave}，${targetFrequency(s, a4).toFixed(2)} 赫兹`);
    button.innerHTML = `<span class="string-number">${s.number} 弦${s.mode === 'hz' ? ' · Hz' : ''}</span><span class="string-note">${s.note}<small>${s.octave}</small></span><span class="string-frequency">${targetFrequency(s, a4).toFixed(2)} Hz</span>`;
    button.addEventListener('click', () => { stopTone(); selected = s; setMode('manual'); resetReading(); });
    return button;
  }));
  $('referenceButton').querySelector('span').textContent = referenceLabel();
  const isStandard = strings.every((s, i) => s.mode === 'note' && s.midi === DEFAULT_STRINGS[i].midi);
  const match = sets.find(item => sameTuning(item.tuning, currentTuning()));
  $('tuningName').textContent = match ? match.name : isStandard ? '标准调弦' : '自定义调弦';
  $('tuningSummary').textContent = strings.map(s => s.note + s.octave).join(' · ');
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
  $('targetLabel').textContent = mode === 'manual' ? `目标 ${selected.number} 弦 · ${targetFrequency(selected, a4).toFixed(2)} Hz` : active ? '轻拨一根空弦' : '准备好你的吉他';
  $('pitchStatus').textContent = message || (active ? '正在聆听，轻拨一根琴弦' : '开启麦克风，轻拨一根琴弦');
  $('direction').textContent = '音准偏差 · 音分（cent）';
}
function showPitch(hz) {
  if (mode === 'auto') { const next = nearestString(hz, a4, strings); if (selected !== next) { selected = next; renderStrings(); } }
  const delta = cents(hz, targetFrequency(selected, a4));
  const tuned = Math.abs(delta) <= 5;
  $('note').textContent = selected.note; $('octave').textContent = selected.octave;
  $('frequency').textContent = hz.toFixed(1);
  $('targetLabel').textContent = `${selected.number} 弦 · 目标 ${targetFrequency(selected, a4).toFixed(2)} Hz${selected.mode === 'hz' ? '（音名为近似值）' : ''}`;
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
function suspendIdleContext() {
  if (!active && !starting && !toneStarting && !oscillator && context?.state === 'running') context.suspend().catch(() => {});
}
async function start() {
  if (starting || active || !tunerVisible || document.hidden) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { showError('当前环境不能使用麦克风。请用 Chrome、Edge 或 Safari 直接打开 HTTPS 网页，或使用 localhost 本地地址。'); return; }
  starting = true; const request = ++generation;
  $('error').hidden = true; $('micButton').querySelector('span').textContent = '取消麦克风请求'; $('connectionStatus').textContent = '请允许麦克风权限';
  let pending;
  try {
    await getContext().resume();
    if (request !== generation) { suspendIdleContext(); return; }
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
  toneGeneration++;
  toneStarting = false;
  clearTimeout(toneTimer);
  if (oscillator) { try { oscillator.stop(); } catch (_) {} oscillator.disconnect(); oscillator = null; }
  toneGain?.disconnect(); toneGain = null; toneUntil = 0;
  $('referenceButton').setAttribute('aria-pressed', 'false');
  $('referenceButton').querySelector('span').textContent = referenceLabel();
}
async function playReference() {
  if (!tunerVisible || document.hidden) return;
  if (oscillator || toneStarting) { stopTone(); suspendIdleContext(); resetReading(); return; }
  stopTone();
  const request = toneGeneration; toneStarting = true;
  try {
    await getContext().resume();
    if (request !== toneGeneration || !tunerVisible || document.hidden) { suspendIdleContext(); return; }
    toneStarting = false;
    const now = context.currentTime;
    oscillator = context.createOscillator(); toneGain = context.createGain(); oscillator.type = 'sine'; oscillator.frequency.value = targetFrequency(selected, a4);
    toneGain.gain.setValueAtTime(0, now); toneGain.gain.linearRampToValueAtTime(0.15, now + 0.04); toneGain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    oscillator.connect(toneGain); toneGain.connect(context.destination); oscillator.start(now); oscillator.stop(now + 1.9);
    toneUntil = performance.now() + 2500; resetReading('正在播放参考音，检测暂时暂停');
    $('referenceButton').querySelector('span').textContent = '停止参考音'; $('referenceButton').setAttribute('aria-pressed', 'true');
    toneTimer = setTimeout(() => { stopTone(); suspendIdleContext(); resetReading(); }, 2500);
  } catch (_) {
    if (request !== toneGeneration) return;
    stopTone(); suspendIdleContext();
    if (tunerVisible) showError('无法播放参考音，请检查浏览器的音频播放权限。');
  }
}
$('micButton').addEventListener('click', () => active || starting ? stop() : start());
$('autoMode').addEventListener('click', () => { stopTone(); setMode('auto'); resetReading(); });
$('manualMode').addEventListener('click', () => { stopTone(); setMode('manual'); resetReading(); });
$('a4').addEventListener('change', event => {
  try { applyTuning(normalizeTuning({ a4: Number(event.target.value), strings })); persist('基准音已更新；固定 Hz 的目标音高保持不变。'); }
  catch (error) { $('a4').value = String(a4); tuningMessage(error.message, true); }
});
$('referenceButton').addEventListener('click', playReference);
$('helpButton').setAttribute('aria-expanded', 'false');
$('helpButton').addEventListener('click', () => { $('guide').hidden = !$('guide').hidden; $('helpButton').setAttribute('aria-expanded', String(!$('guide').hidden)); if (!$('guide').hidden) $('guide').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { const wasActive = active || starting; stop(); if (wasActive) $('pitchStatus').textContent = '页面切到后台后已暂停，请重新开启麦克风'; } });
window.addEventListener('pagehide', stop);
document.addEventListener('toolchange', event => { tunerVisible = event.detail.tool === 'tuner'; if (!tunerVisible) stop(); });

function currentTuning() { return { a4, strings }; }
function sameTuning(a, b) { return a.a4 === b.a4 && a.strings.every((s, i) => s.mode === b.strings[i].mode && (s.mode === 'hz' ? s.hz === b.strings[i].hz : s.midi === b.strings[i].midi)); }
function referenceLabel() { return `试听参考音 · ${selected.mode === 'hz' ? targetFrequency(selected, a4).toFixed(2) + ' Hz' : selected.note + selected.octave}`; }
function tuningMessage(text, error = false) { $('tuningMessage').textContent = text; $('tuningMessage').classList.toggle('invalid', error); }
function persist(message) {
  try { localStorage.setItem(TuningStore.KEY, TuningStore.encode(currentTuning(), sets)); tuningMessage(message); }
  catch (_) { tuningMessage('音高已生效，但浏览器无法保存；关闭页面后可能丢失。', true); }
}
function applyTuning(value) {
  const next = normalizeTuning(value), number = selected.number;
  stopTone(); a4 = next.a4; strings = next.strings; selected = strings.find(s => s.number === number);
  if (![...$('a4').options].some(option => Number(option.value) === a4)) $('a4').add(new Option(`${a4} Hz`, String(a4)));
  $('a4').value = String(a4);
  renderStrings(); renderEditor(); resetReading();
}
function renderEditor() {
  $('tuningRows').replaceChildren(...strings.map(s => {
    const row = document.createElement('div'); row.className = 'tuning-row'; row.dataset.number = s.number;
    const notes = NOTE_NAMES.map((note, i) => `<option value="${i}">${note}</option>`).join('');
    row.innerHTML = `<strong>${s.number} 弦</strong><label>设置方式<select class="target-mode" aria-label="${s.number} 弦设置方式"><option value="note">音名</option><option value="hz">频率 Hz</option></select></label><label>音名<select class="target-note" aria-label="${s.number} 弦音名">${notes}</select></label><label>八度<select class="target-octave" aria-label="${s.number} 弦八度"><option>1</option><option>2</option><option>3</option><option>4</option></select></label><label>频率 Hz<input class="target-hz" aria-label="${s.number} 弦频率 Hz" type="number" inputmode="decimal" min="60" max="450" step="any"></label><span class="row-preview"></span>`;
    row.querySelector('.target-mode').value = s.mode;
    row.querySelector('.target-note').value = (s.midi % 12 + 12) % 12;
    row.querySelector('.target-octave').value = s.octave;
    row.querySelector('.target-hz').value = s.mode === 'hz' ? s.hz : targetFrequency(s, a4).toFixed(2);
    row.addEventListener('input', () => previewRow(row)); row.addEventListener('change', () => previewRow(row));
    previewRow(row); return row;
  }));
}
function rowSpec(row) {
  return { mode: row.querySelector('.target-mode').value, midi: (Number(row.querySelector('.target-octave').value) + 1) * 12 + Number(row.querySelector('.target-note').value), hz: Number(row.querySelector('.target-hz').value) };
}
function previewRow(row) {
  const spec = rowSpec(row), fixed = spec.mode === 'hz';
  row.querySelector('.target-note').disabled = fixed; row.querySelector('.target-octave').disabled = fixed; row.querySelector('.target-hz').disabled = !fixed;
  const hz = targetFrequency(spec, a4), valid = Number.isFinite(hz) && hz >= 60 && hz <= 450;
  if (!fixed) row.querySelector('.target-hz').value = Number.isFinite(hz) ? hz.toFixed(2) : '';
  row.classList.toggle('invalid', !valid);
  row.querySelector('.row-preview').textContent = valid ? `${hz.toFixed(2)} Hz${fixed ? ' · 固定频率' : ''}` : '请输入 60–450 Hz 范围内的目标音';
}
function readDraft() { return normalizeTuning({ a4, strings: [...$('tuningRows').children].map(rowSpec) }); }
function renderPresets(index = '') {
  const options = [new Option('选择已保存的配置…', ''), new Option('标准调弦 · E A D G B E', 'standard')];
  sets.forEach((item, i) => options.push(new Option(item.name, String(i))));
  $('presetSelect').replaceChildren(...options); $('presetSelect').value = index;
  $('deletePreset').disabled = index === '' || index === 'standard';
  $('deleteConfirmation').hidden = true; updateSaveLabel();
}
function updateSaveLabel() { $('savePreset').textContent = sets.some(item => item.name === $('presetName').value.trim()) ? '更新同名配置集' : '保存为配置集'; }
$('customTuningButton').addEventListener('click', () => { $('tuningEditor').hidden = !$('tuningEditor').hidden; $('customTuningButton').setAttribute('aria-expanded', String(!$('tuningEditor').hidden)); });
$('tuningForm').addEventListener('submit', event => {
  event.preventDefault();
  try { applyTuning(readDraft()); persist('六根弦的目标音高已应用，并保存到本机。'); }
  catch (error) { tuningMessage(error.message, true); }
});
$('resetTuning').addEventListener('click', () => { applyTuning(standardTuning(a4)); persist('已恢复标准六弦音高，保留当前 A4 基准和已保存的配置集。'); });
$('presetName').addEventListener('input', updateSaveLabel);
$('savePreset').addEventListener('click', () => {
  try {
    const tuning = readDraft(), name = $('presetName').value.trim();
    sets = TuningStore.saveSet(sets, name, tuning);
    applyTuning(tuning); renderPresets(String(sets.findIndex(item => item.name === name)));
    persist(`配置「${name}」已保存并应用。`);
  } catch (error) { tuningMessage(error.message, true); }
});
$('presetSelect').addEventListener('change', () => {
  const value = $('presetSelect').value;
  $('deletePreset').disabled = value === '' || value === 'standard'; $('deleteConfirmation').hidden = true;
  if (value !== '' && value !== 'standard') $('presetName').value = sets[Number(value)].name;
  updateSaveLabel();
});
$('loadPreset').addEventListener('click', () => {
  const value = $('presetSelect').value;
  if (!value) { tuningMessage('请先选择一个调弦配置集。', true); return; }
  applyTuning(value === 'standard' ? standardTuning() : sets[Number(value)].tuning);
  persist(`已载入${value === 'standard' ? '标准调弦' : '「' + sets[Number(value)].name + '」'}，包含 A4 基准。`);
});
$('deletePreset').addEventListener('click', () => {
  const value = $('presetSelect').value; if (!value || value === 'standard') return;
  $('deletePrompt').textContent = `删除「${sets[Number(value)].name}」？当前使用的音高会保留。`;
  $('deleteConfirmation').hidden = false;
});
$('cancelDelete').addEventListener('click', () => { $('deleteConfirmation').hidden = true; });
$('confirmDelete').addEventListener('click', () => {
  const value = $('presetSelect').value; if (!value || value === 'standard') return;
  sets = sets.filter((_, i) => i !== Number(value)); renderPresets(); renderStrings(); persist('配置集已删除，当前音高保持不变。');
});
applyTuning(savedState.current); renderPresets();
if (storageWarning) tuningMessage(storageWarning, true);
