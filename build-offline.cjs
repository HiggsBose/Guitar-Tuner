const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assets = ['index.html', 'styles.css', 'audio-session.js', 'pitch.js', 'tuning-store.js', 'app.js', 'metronome-core.js', 'metronome.js', 'tab-scan.css', 'tab-score.js', 'tab-image.js', 'tab-player.js', 'tab-scan.js', 'navigation.js', 'offline.js', 'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
    'audio/E2.wav', 'audio/A2.wav', 'audio/D3.wav', 'audio/G3.wav', 'audio/B3.wav', 'audio/E4.wav'];
const root = path.join(__dirname, 'dist');
const normalizedHTML = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/(<meta name="tuner-build" content=")[^"]*(">)/, '$1__BUILD__$2');
if (!normalizedHTML.includes('content="__BUILD__"')) throw new Error('Missing build metadata');
const hash = crypto.createHash('sha256');
for (const file of assets) hash.update(file).update(file === 'index.html' ? normalizedHTML : fs.readFileSync(path.join(root, file)));
const template = fs.readFileSync(path.join(__dirname, 'sw-template.js'), 'utf8');
const version = hash.update(template).digest('hex').slice(0, 16);
fs.writeFileSync(path.join(root, 'index.html'), normalizedHTML.replace('__BUILD__', version));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.wav': 'audio/wav' };
const bundle = Object.fromEntries(assets.map(file => [file, { type: mime[path.extname(file)], body: fs.readFileSync(path.join(root, file)).toString('base64') }]));
const worker = template.replace('__ASSET_VERSION__', version).replace('__ASSET_BUNDLE__', JSON.stringify(bundle)).replace('__ASSET_COUNT__', String(assets.length));
fs.writeFileSync(path.join(root, 'sw.js'), worker);
console.log(`Offline bundle ${version}: ${assets.length} assets, ${Buffer.byteLength(worker)} bytes; no installation fetches.`);
