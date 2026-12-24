// npm start: visar app/ på http://localhost:8000 (PORT=… för en annan port). Svarar på Range: annars kan webbläsaren inte spola i ljudet, och filmen följer ljudet.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { pipeline } from 'node:stream'; import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app'), PORT = Number(process.env.PORT || 8000);
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

const server = http.createServer((q, a) => {
  const nej = (n, h) => { a.writeHead(n, h); a.end(); };
  let f; try { f = path.join(APP, decodeURIComponent(new URL(q.url, 'http://x').pathname)); } catch { return nej(400); }
  if (f !== APP && !f.startsWith(APP + path.sep)) return nej(403);
  let st = fs.statSync(f, { throwIfNoEntry: false }); if (st?.isDirectory()) { f = path.join(f, 'index.html'); st = fs.statSync(f, { throwIfNoEntry: false }); } if (!st) return nej(404);
  const n = st.size, r = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), b = r ? +r[1] : 0, e = r && r[2] ? Math.min(+r[2], n - 1) : n - 1;
  if (r && b > e) return nej(416, { 'content-range': `bytes */${n}` });
  a.writeHead(r ? 206 : 200, { 'content-type': TYP[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes', 'content-length': e - b + 1, ...(r ? { 'content-range': `bytes ${b}-${e}/${n}` } : {}) });
  if (q.method === 'HEAD' || !n) return a.end(); pipeline(fs.createReadStream(f, { start: b, end: e }), a, () => {});
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Try: PORT=8001 npm start` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Three Words: http://localhost:${PORT}   (Ctrl+C stops it)`));
