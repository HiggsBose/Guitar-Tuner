const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createTabAPI } = require('./tab-api.cjs');
const tabAPI = createTabAPI();
const root = path.join(__dirname, 'dist');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.wav': 'audio/wav' };
const port = Number(process.env.PORT || 4173);
http.createServer(async (req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  if (await tabAPI(req, res, pathname)) return;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => { if (error) { res.writeHead(404).end('Not found'); return; } res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Permissions-Policy': 'microphone=(self)' }); res.end(data); });
}).listen(port, '127.0.0.1', () => console.log(`Local: http://localhost:${port}`));
