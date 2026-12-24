// Startar en liten lokal filserver och en huvudlös Chrome med riktigt grafikkort.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { hamta } from './paket.mjs';
const puppeteer = hamta('puppeteer');
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
// byt: { '/data/year.json': '/en/annan/fil.json' } lägger en annan fil på samma adress (klippet använder det)
export function serve(root = path.join(ROOT, process.env.APP || 'app'), port = 0, byt = {}) {
  return new Promise((res) => { const s = http.createServer((q, a) => { const pn = decodeURIComponent(new URL(q.url, 'http://x').pathname); let f = byt[pn] || path.join(root, pn); if (!byt[pn] && !f.startsWith(root)) { a.writeHead(403); return a.end(); } if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    const st = fs.statSync(f), h = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' }, rg = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''); if (rg) { const b = +rg[1], e = rg[2] ? +rg[2] : st.size - 1; a.writeHead(206, { ...h, 'content-range': `bytes ${b}-${e}/${st.size}`, 'content-length': e - b + 1 }); return fs.createReadStream(f, { start: b, end: e }).pipe(a); }
    a.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(f).pipe(a); }); s.listen(port, '127.0.0.1', () => res({ s, url: `http://127.0.0.1:${s.address().port}/` })); });
}
// GPU-lås: högst två program ritar på en gång (filmen och ett prov), de andra väntar på sin tur. Fler samtidigt kan låsa grafikkortet.
const LAS = path.join(ROOT, 'work/gpu-las'), PLATS = Number(process.env.GPU_PLATSER || 2); let plats = -1, sidor = 0;
const lever = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, slapp = () => { if (plats >= 0) { try { const f = path.join(LAS, String(plats)); if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch { /* redan borta */ } plats = -1; } };
async function tag() { if (plats >= 0) return; fs.mkdirSync(LAS, { recursive: true }); for (let n = 0; ; n++) { for (let i = 0; i < PLATS && plats < 0; i++) { const f = path.join(LAS, String(i)); try { const pid = Number(fs.readFileSync(f, 'utf8')); if (!pid || !lever(pid)) fs.unlinkSync(f); } catch { /* ledig */ } try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); plats = i; } catch { /* upptagen */ } } if (plats >= 0) return; if (n === 0) console.error('väntar på grafikkortet'); await new Promise((r) => setTimeout(r, 400)); } }
process.on('exit', slapp); for (const g of ['SIGINT', 'SIGTERM']) process.on(g, () => { slapp(); process.exit(1); });

// öppnar sidan i verktygsläge. query: t.ex. { solo: 'sea', q: 'high', lang: 'sv' }
export async function open({ w = 1280, h = 720, page: file = 'index.html', query = {}, timeout = 90000, byt = {} } = {}) {
  await tag(); sidor++; const { s, url } = await serve(undefined, 0, byt); const errors = [];
  const browser = await puppeteer.launch({ headless: 'shell', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb', '--js-flags=--max-old-space-size=4096'], defaultViewport: { width: w, height: h, deviceScaleFactor: 1 }, protocolTimeout: 240000 });
  const page = await browser.newPage(); page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /THREE|warn|shader|ERROR/i.test(t)) errors.push(`[${m.type()}] ${t.slice(0, 1800)}`); }); page.on('pageerror', (e) => errors.push('[pageerror] ' + (e.stack || e.message).slice(0, 1800)));
  page.on('requestfailed', (r) => errors.push('[nät] ' + r.url().slice(0, 200) + ' ' + (r.failure()?.errorText || '')));
  const qs = new URLSearchParams({ tool: '1', ...query }).toString(); await page.goto(`${url}${file}?${qs}`, { waitUntil: 'domcontentloaded', timeout });
  const close = async () => { await browser.close().catch(() => {}); s.close(); if (--sidor <= 0) slapp(); };
  try { await page.waitForFunction('window.FILM && window.FILM.ready', { timeout }); } catch (e) { console.error('Sidan blev aldrig klar.\n' + errors.join('\n')); await close(); process.exit(1); }
  return { page, browser, errors, close, url };
}

// filnamnen på det färdiga: engelskan är huvudversion
export const NAMN = { en: 'three-words', sv: 'tre-ord' };
