(() => {
  'use strict';
  const status = document.getElementById('offlineStatus');
  const help = document.getElementById('installHelp');
  const helpButton = document.getElementById('installHelpButton');
  let registration, checking = false;
  function show(message, ready = false) {
    status.textContent = message;
    status.classList.toggle('ready', ready);
  }
  helpButton.addEventListener('click', () => {
    help.hidden = !help.hidden;
    helpButton.setAttribute('aria-expanded', String(!help.hidden));
  });
  function askWorker(worker) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); reject(new Error('timeout')); }, 6000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data); };
      worker.postMessage({ type: 'CHECK_OFFLINE' }, [channel.port2]);
    });
  }
  async function check() {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return;
    try {
      const result = await askWorker(worker);
      if (!result.ready) { show('离线文件不完整 · 请联网后重新检查'); return; }
      if (registration?.waiting) { show('离线已就绪 · 关闭所有页面后可更新', true); return; }
      show(navigator.onLine ? '离线已就绪 · 可添加到主屏幕' : '离线模式 · 可以正常调音', true);
    } catch (_) { show('暂时无法确认离线状态 · 请重新检查'); }
  }
  function watch(worker) {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'installed') check();
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) show('离线准备失败 · 请联网后重试');
    });
  }
  async function prepare() {
    if (checking) return;
    if (!window.isSecureContext || !('serviceWorker' in navigator)) {
      show('离线安装需要 Safari 中的 HTTPS 网页'); return;
    }
    checking = true;
    const timeout = setTimeout(() => {
      if (!status.classList.contains('ready')) show('离线准备耗时较长 · 请用 Safari 打开并重试');
    }, 12000);
    if (navigator.serviceWorker.controller) await check();
    try {
      registration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      if (!navigator.serviceWorker.controller) show('正在下载离线文件…');
      watch(registration.installing);
      registration.addEventListener('updatefound', () => watch(registration.installing));
      await check();
    } catch (error) {
      console.warn('Offline preparation failed:', error.name, error.message);
      if (navigator.serviceWorker.controller) await check();
      else show('离线准备未完成 · 请保持联网并重试');
    } finally { checking = false; if (status.classList.contains('ready')) clearTimeout(timeout); }
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', check);
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type !== 'OFFLINE_PROGRESS' || status.classList.contains('ready')) return;
      show(event.data.failed ? '离线准备失败 · 请保持联网后重试' : `正在准备离线文件（${event.data.done}/${event.data.total}）…`);
    });
  }
  window.addEventListener('online', check);
  window.addEventListener('offline', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  document.getElementById('retryOffline').addEventListener('click', async () => {
    if (registration) {
      try {
        // Repair missing cache entries without replacing an active microphone page.
        const worker = navigator.serviceWorker.controller;
        if (worker) {
          show('正在检查并补全离线文件…');
          const channel = new MessageChannel();
          const timer = setTimeout(() => { channel.port1.close(); check(); }, 10000);
          channel.port1.onmessage = () => { clearTimeout(timer); channel.port1.close(); check(); };
          worker.postMessage({ type: 'REPAIR_OFFLINE' }, [channel.port2]);
        }
        await registration.update();
      } catch (_) { /* An installed application remains usable without a server. */ }
      await check();
    } else { show('正在准备离线使用…'); await prepare(); }
  });
  prepare();
})();
