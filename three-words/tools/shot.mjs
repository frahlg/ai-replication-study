// Stillbilder ur filmen.
//   Labb (en scen för sig, lokala tider): node tools/shot.mjs --page lab.html --solo js/scenes/bad.js --as bad --t 2,8,20 [--explore] [--set '{"plan":14}'] --out work/bad/a.jpg
//   node tools/shot.mjs --t 12,14.5,20 [--solo sea] [--local] [--size 1280x720] [--q high] [--n 1] [--lang sv] [--out work/x.jpg] [--cols 2] [--page index.html] [--set '{"a":1}']
// --solo <scen> laddar bara den scenen (snabbt). --local betyder att tiderna räknas från scenens början.
// --n 8 ger filmkvalitet (delbilder). Flera tider blir en kontaktkarta. Skriver också ut fel från sidan och tid per bildruta.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { open, ROOT } from './page.mjs';
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); if (i < 0) return d; const v = A[i + 1]; return v === undefined || v.startsWith('--') ? true : v; };
const [w, h] = String(opt('size', '1280x720')).split('x').map(Number), ts = String(opt('t', '0')).split(',').map(Number), out = path.resolve(ROOT, opt('out', 'work/shot.jpg')), n = Number(opt('n', 1)), cols = Number(opt('cols', Math.min(ts.length, ts.length > 4 ? 3 : 2)));
const query = { q: opt('q', 'high'), lang: opt('lang', 'en') }; if (opt('solo')) query.solo = opt('solo'); if (opt('set')) query.set = opt('set'); if (opt('as')) { query.as = opt('as'); query.cc = opt('nocc') ? '' : '1'; } if (opt('explore')) query.explore = '1'; else if (!opt('as')) { query.from = String(ts[0]); if (!opt('nocc')) query.cc = '1'; }
const { page, errors, close } = await open({ w, h, query, page: opt('page', 'index.html') });
fs.mkdirSync(path.dirname(out), { recursive: true }); const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.s-')); const files = []; const ms = [];
for (const [i, t] of ts.entries()) { const r = await page.evaluate(async (t, n, local, solo) => { const T = local && solo ? window.FILM.start(solo) + t : t; const a = performance.now(); await window.FILM.render(T, { n }); const gl = window.FILM.core.r.getContext(); gl.finish(); const b = performance.now(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; }, t, n, !!opt('local', false), opt('solo', '')); ms.push(r); const f = path.join(tmp, `${String(i).padStart(3, '0')}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 93 }); files.push(f); }
await close();
if (files.length === 1) fs.copyFileSync(files[0], out); else { const rows = Math.ceil(files.length / cols), tw = Math.min(w, Math.floor(1920 / cols)); execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'), '-vf', `scale=${tw}:-2,tile=${cols}x${rows}:padding=4:color=0x808080`, '-frames:v', '1', '-q:v', '2', out]); }
fs.rmSync(tmp, { recursive: true, force: true });
console.log(path.relative(ROOT, out), 'ms/bild:', ms.map((x) => x.toFixed(0)).join(' ')); if (errors.length) console.log('FEL PÅ SIDAN:\n' + [...new Set(errors)].slice(0, 12).join('\n'));
