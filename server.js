/* Statische server voor de TravelEssentials-site (Railway).
   Geen dependencies: serveert de bestanden uit deze map.
   /shop en /shop.html werken allebei. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8'
};
const BLOCKED = /^\/(api|\.git|node_modules)(\/|$)|^\/(server\.js|package\.json|DESIGN\.md)$/;

const sendFile = (res, file, status = 200) => {
  const ext = path.extname(file).toLowerCase();
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400';
  res.writeHead(status, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache });
  fs.createReadStream(file).pipe(res);
};

const resolve = p => {
  const tries = [p, p + '.html', path.join(p, 'index.html')];
  for (const t of tries) {
    try { if (fs.statSync(t).isFile()) return t; } catch (e) {}
  }
  return null;
};

http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (BLOCKED.test(url)) { res.writeHead(404); return res.end('Niet gevonden'); }
  const full = path.normalize(path.join(ROOT, url));
  if (!full.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  const file = resolve(full);
  if (file) return sendFile(res, file);
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Pagina niet gevonden');
}).listen(PORT, () => console.log('site op poort ' + PORT));
