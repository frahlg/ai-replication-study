// Undertexter som filer: ut/three-words.srt och ut/tre-ord.srt. Samma texter som i spelaren, gjorda av tools/undertexter.py.
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, NAMN } from './page.mjs';
const tl = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/timeline.json')));
const f = (t) => { const m = Math.max(0, Math.round(t * 1000)), z = (x, n = 2) => String(x).padStart(n, '0'); return `${z(Math.floor(m / 3600000))}:${z(Math.floor(m / 60000) % 60)}:${z(Math.floor(m / 1000) % 60)},${z(m % 1000, 3)}`; };
fs.mkdirSync(path.join(ROOT, 'ut'), { recursive: true });
for (const l of ['en', 'sv']) { const c = tl.cc[l].map(([a, b, text]) => ({ a, b, text })); c.forEach((x, i) => { if (c[i + 1]) x.b = Math.min(x.b, c[i + 1].a - .02); });
  const wrap = (s) => { if (s.length <= 42) return s; const m = s.length / 2; let k = -1; for (let i = 0; i < s.length; i++) if (s[i] === ' ' && Math.abs(i - m) < Math.abs(k - m)) k = i; return s.slice(0, k) + '\n' + s.slice(k + 1); };
  fs.writeFileSync(path.join(ROOT, `ut/${NAMN[l]}.srt`), c.map((x, i) => `${i + 1}\n${f(x.a)} --> ${f(x.b)}\n${wrap(x.text)}\n`).join('\n')); const long = c.filter((x) => x.text.length > 84), fast = c.filter((x) => x.text.length / (x.b - x.a) > 21); console.log(l, c.length, 'texter, längre än två rader:', long.map((x) => x.text), 'snabba:', fast.map((x) => x.text.slice(0, 40) + ' ' + (x.text.length / (x.b - x.a)).toFixed(0))); }
