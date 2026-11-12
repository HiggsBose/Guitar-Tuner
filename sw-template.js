'use strict';
// The browser persists this entire worker, including its self-contained app bundle.
const VERSION = '__ASSET_VERSION__';
const BUNDLE = __ASSET_BUNDLE__;
const scopeURL = new URL(self.registration.scope);
const probePath = new URL('__tuner_offline_check__', scopeURL).pathname;
const assets = new Map(Object.entries(BUNDLE).map(([name, asset]) => {
  const bytes = Uint8Array.from(atob(asset.body), ch => ch.charCodeAt(0));
  return [new URL(name, scopeURL).pathname, { type: asset.type, bytes }];
}));
const html = assets.get(new URL('index.html', scopeURL).pathname);
if (!html || assets.size !== __ASSET_COUNT__) throw new Error('Incomplete offline bundle');
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
function offlineResponse(asset) {
  return new Response(asset.bytes.slice(), { headers: {
    'Content-Type': asset.type, 'Cache-Control': 'no-store',
    'X-Tuner-Offline': VERSION, 'Permissions-Policy': 'microphone=(self)'
  } });
}
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== scopeURL.origin) return;
  if (url.pathname === probePath) {
    event.respondWith(new Response(JSON.stringify({ ready: true, version: VERSION, assets: assets.size, protocol: 2 }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Tuner-Offline': VERSION }
    }));
    return;
  }
  const asset = url.pathname === scopeURL.pathname && event.request.mode === 'navigate' ? html : assets.get(url.pathname);
  if (asset) event.respondWith(offlineResponse(asset));
});
self.addEventListener('message', event => {
  if (['CHECK_OFFLINE', 'REPAIR_OFFLINE'].includes(event.data?.type)) {
    event.ports[0]?.postMessage({ ready: true, version: VERSION, assets: assets.size, protocol: 2 });
  }
  if (event.data?.type === 'ACTIVATE_OFFLINE') event.waitUntil(self.skipWaiting());
});
