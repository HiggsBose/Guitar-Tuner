(() => {
  'use strict';
  const status = document.getElementById('offlineStatus');
  const detail = document.getElementById('offlineDetail');
  const help = document.getElementById('installHelp');
  const helpButton = document.getElementById('installHelpButton');
  const retry = document.getElementById('retryOffline');
  const refresh = document.getElementById('refreshOffline');
  const pageVersion = document.querySelector('meta[name="tuner-build"]')?.content;
  const sw = navigator.serviceWorker;
  let busy = false;
  function show(message, ready = false, explanation = '') {
    status.textContent = message;
    status.classList.toggle('ready', ready);
    detail.textContent = explanation;
    detail.hidden = !explanation;
    if (!ready) refresh.hidden = true;
  }
  function timed(promise, ms, message) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]).finally(() => clearTimeout(timer));
  }
  function ask(worker) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const finish = (error, result) => {
        clearTimeout(timer); channel.port1.close(); channel.port2.close();
        if (error) reject(error); else resolve(result);
      };
      const timer = setTimeout(() => finish(new Error('离线程序未响应，请重试。')), 5000);
      channel.port1.onmessage = event => finish(null, event.data);
      channel.port1.onmessageerror = () => finish(new Error('无法读取离线状态，请重试。'));
      try { worker.postMessage({ type: 'CHECK_OFFLINE' }, [channel.port2]); }
      catch (error) { finish(error); }
    });
  }
  async function verify() {
    const worker = sw?.controller;
    if (!worker) throw new Error('当前页面尚未连接离线程序。');
    const result = await ask(worker);
    if (!result.ready || result.protocol !== 2) throw new Error('需要更新旧版离线程序。');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch('./__tuner_offline_check__?check=' + Date.now(), {
        cache: 'no-store', redirect: 'error', signal: controller.signal
      });
      if (!response.ok || response.headers.get('X-Tuner-Offline') !== result.version) throw new Error('离线路由尚未生效。');
      const probe = await response.json();
      if (probe.version !== result.version || probe.protocol !== 2 || probe.assets !== result.assets) throw new Error('离线版本正在切换，请重试。');
      return result;
    } finally { clearTimeout(timer); }
  }
  function ready(result, extra = '') {
    const updated = result.version !== pageVersion;
    show(navigator.onLine ? '离线已就绪 · 可断网使用' : '离线模式 · 调音与节拍均可使用', true,
      extra || (updated ? '新版已准备好，点击「更新页面」即可使用；已保存的配置集会保留。' : '调音、节拍与校对稿试听可离线使用。照片识别需本机服务运行。'));
    refresh.hidden = !updated;
  }
  function waitForControl(registration) {
    return new Promise((resolve, reject) => {
      let finished = false;
      const finish = error => {
        if (finished) return;
        finished = true; clearTimeout(timer); clearInterval(interval);
        sw.removeEventListener('controllerchange', check);
        if (error) reject(error); else resolve();
      };
      const check = () => {
        registration.waiting?.postMessage({ type: 'ACTIVATE_OFFLINE' });
        if (!registration.installing && !registration.waiting && registration.active?.state === 'activated' && sw.controller === registration.active) finish();
      };
      const timer = setTimeout(() => finish(new Error('离线程序启动超时。请保持联网，点击重新准备。')), 12000);
      const interval = setInterval(check, 250);
      sw.addEventListener('controllerchange', check);
      check();
    });
  }
  async function prepare() {
    if (busy) return;
    if (!window.isSecureContext || !sw) { show('此环境暂不支持离线安装', false, '请在 Safari 中使用 HTTPS 链接打开。'); return; }
    busy = true; retry.disabled = true; retry.textContent = '正在准备…';
    let working;
    try {
      if (sw.controller) {
        try { working = await verify(); ready(working); } catch (_) { /* Upgrade old or failed workers. */ }
      }
      if (working && !navigator.onLine) return;
      if (!working) show('正在准备离线使用…', false, '正在下载完整离线包，完成后将自动验证。');
      const registration = await timed(sw.register('./sw.js', { scope: './', updateViaCache: 'none' }), 15000, '离线包下载超时，请检查网络后重试。');
      await waitForControl(registration);
      ready(await verify());
    } catch (error) {
      // Re-verify after a possible controller change instead of trusting an earlier result.
      let fallback;
      try { if (sw?.controller) fallback = await verify(); } catch (_) {}
      if (fallback) ready(fallback, '现有离线版本可用；本次更新检查未完成，可以稍后重试。');
      else show('离线准备未完成 · 可以重试', false, error.message || '请检查网络后重试。');
    } finally { busy = false; retry.disabled = false; retry.textContent = '重新准备离线'; }
  }
  async function recheck() {
    if (busy || !sw?.controller) return;
    busy = true;
    try { ready(await verify()); }
    catch (error) { show('离线状态待确认 · 请重新准备', false, error.message); }
    finally { busy = false; }
  }
  helpButton.addEventListener('click', () => { help.hidden = !help.hidden; helpButton.setAttribute('aria-expanded', String(!help.hidden)); });
  retry.addEventListener('click', prepare);
  refresh.addEventListener('click', () => location.reload());
  sw?.addEventListener('controllerchange', recheck);
  window.addEventListener('online', prepare);
  window.addEventListener('offline', recheck);
  window.addEventListener('pageshow', recheck);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
  prepare();
})();
