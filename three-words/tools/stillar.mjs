// Granskningsbilder ur den riktiga spelaren: en skarp bild vid varje stopp i presentationen och vid varje händelse som står ensam.
//   node tools/stillar.mjs [--scener bad,mars] [--utom ai] [--size 1920x1080] [--q ultra] [--n 4] [--lang en] [--ut work/stillar] [--arb 1] [--bara stopp]
// Filnamn: <nr>-<scen>-<sekund i scenen>.jpg. Skriver ut fel från sidan och tid per bild.
import fs from 'node:fs'; import path from 'node:path'; import { open, ROOT } from './page.mjs';
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const tl = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/timeline.json'))), { buildHolds } = await import(path.join(ROOT, 'app/js/shots.js')); const lang = opt('lang', 'en');
const bara = opt('scener', '').split(',').filter(Boolean), utom = opt('utom', '').split(',').filter(Boolean), [w, h] = opt('size', '1920x1080').split('x').map(Number), n = Number(opt('n', 4)), arb = Number(opt('arb', 1)), ut = path.resolve(ROOT, opt('ut', 'work/stillar'));
const ok = (id) => (!bara.length || bara.includes(id)) && !utom.includes(id); const pts = [];
buildHolds(tl).forEach((x) => { if (ok(x.scene)) pts.push({ id: x.scene, t: x.t - .05 }); });
if (opt('bara') !== 'stopp') for (const s of tl.scenes) if (ok(s.id)) for (const [, e] of Object.entries(s.ev)) { const t = s.start + e + .9; if (t < s.end && !pts.some((p) => p.id === s.id && Math.abs(p.t - t) < 1.6)) pts.push({ id: s.id, t }); }
pts.sort((a, b) => a.t - b.t); fs.mkdirSync(ut, { recursive: true }); for (const f of fs.readdirSync(ut)) if (/^\d+-[a-z]+-[\d.]+\.jpg$/.test(f) && ok(f.split('-')[1])) fs.rmSync(path.join(ut, f));
const errs = new Set(), start = Object.fromEntries(tl.scenes.map((s) => [s.id, s.start])), per = Math.ceil(pts.length / arb), slow = [];
await Promise.all(Array.from({ length: arb }, async (_, k) => { const mine = pts.slice(k * per, (k + 1) * per); if (!mine.length) return; const P = await open({ w, h, query: { q: opt('q', 'ultra'), lang, cc: '1', from: String(mine[0].t) } });
  for (const p of mine) { const ms = await P.page.evaluate(async (t, n) => { const a = performance.now(); await window.FILM.render(t, { n }); window.FILM.core.r.getContext().finish(); return performance.now() - a; }, p.t, n); slow.push(ms / n); await P.page.screenshot({ path: path.join(ut, `${String(Math.round(p.t * 10)).padStart(4, '0')}-${p.id}-${(p.t - start[p.id]).toFixed(1)}.jpg`), type: 'jpeg', quality: 92 }); } P.errors.forEach((e) => errs.add(e)); await P.close(); }));
console.log(pts.length, 'bilder i', path.relative(ROOT, ut)); if (errs.size) console.log('FEL:\n' + [...errs].slice(0, 12).join('\n'));
