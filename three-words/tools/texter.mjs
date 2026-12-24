// Alla texter som syns i bild, engelska och svenska sida vid sida, ur koden. node tools/texter.mjs > work/granska/texter.txt
import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './page.mjs';
const J = path.join(ROOT, 'app/js'), walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const S = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|\`((?:[^\`\\]|\\.)*)\`)`, fn = String.raw`(?:\([^)]*\)|\w+)\s*=>\s*`;
const re = new RegExp(String.raw`(?:\bsv\s*:\s*(?:${fn})?${S}\s*,\s*en\s*:\s*(?:${fn})?${S})|(?:\ben\s*:\s*(?:${fn})?${S}\s*,\s*sv\s*:\s*(?:${fn})?${S})`, 'g'); let n = 0;
for (const f of walk(J).filter((f) => !/\/lab\//.test(f)).sort()) { const t = fs.readFileSync(f, 'utf8'), rows = []; for (const m of t.matchAll(re)) { const g = m.slice(1), p = (i) => g[i] ?? g[i + 1] ?? g[i + 2]; const sv = p(0) ?? p(9), en = p(3) ?? p(6); rows.push(`  ${String(t.slice(0, m.index).split('\n').length).padStart(4)}  EN ${en}\n        SV ${sv}`); n++; }
  if (rows.length) console.log(`\n${path.relative(ROOT, f)}\n${rows.join('\n')}`); }
console.log(`\n${n} textpar`);
