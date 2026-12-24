// Text i bild. Omedelbart läge: scenen säger varje bildruta vad som ska synas, resten göms.
// Lägen anges i andel av bilden (0..1). Storlekar sköts av CSS i enheten --u, så film och webb ser lika ut.
import { clamp, outCubic } from './math.js';
import * as THREE from 'three';
const _v = new THREE.Vector3();

export class Overlay {
  constructor(root) { this.root = root; this.map = new Map(); this.live = new Set(); this.w = 1; this.h = 1; }
  size(w, h) { this.w = w; this.h = h; }
  begin() { this.live.clear(); }
  end() { for (const [k, e] of this.map) if (!this.live.has(k) && e.on) { e.el.style.display = 'none'; e.on = false; } }

  // put('namn', { html | text, cls, x, y, a, ax, ay, words:{t, step, dur}, scale, blur, w, style })
  put(key, o) {
    const a = clamp(o.a ?? 1); this.live.add(key);
    let e = this.map.get(key);
    if (!e) { const el = document.createElement('div'); this.root.appendChild(el); e = { el, on: true, s: {} }; this.map.set(key, e); }
    const { el, s } = e;
    if (a <= 0.003) { if (e.on) { el.style.display = 'none'; e.on = false; } return el; }
    if (!e.on) { el.style.display = ''; e.on = true; }
    const cls = 'ov ' + (o.cls || ''); if (s.cls !== cls) { el.className = cls; s.cls = cls; }
    const html = o.html ?? esc(o.text ?? '');
    const src = (o.words ? 'w|' : '') + html;
    if (s.html !== src) { s.html = src; if (o.words) { el.innerHTML = html.split('<br>').map((l) => l.split(' ').map((x) => `<span class="w">${x}</span>`).join(' ')).join('<br>'); e.ws = [...el.querySelectorAll('.w')]; } else { el.innerHTML = html; e.ws = null; } }
    const x = ((o.x ?? 0.5) * this.w).toFixed(2), y = ((o.y ?? 0.5) * this.h).toFixed(2), ax = o.ax ?? '-50%', ay = o.ay ?? '-50%';
    const tr = `translate3d(${x}px, ${y}px, 0) translate(${ax}, ${ay})${o.scale && o.scale !== 1 ? ` scale(${o.scale.toFixed(4)})` : ''}${o.rot ? ` rotate(${o.rot}rad)` : ''}`;
    if (s.tr !== tr) { el.style.transform = tr; s.tr = tr; }
    const op = a.toFixed(3); if (s.op !== op) { el.style.opacity = op; s.op = op; }
    const fl = o.blur > 0.05 ? `blur(${o.blur.toFixed(2)}px)` : ''; if (s.fl !== fl) { el.style.filter = fl; s.fl = fl; }
    if (o.w !== undefined) { const wv = typeof o.w === 'number' ? `calc(var(--u) * ${o.w})` : o.w; if (s.w !== wv) { el.style.width = wv; s.w = wv; } }
    if (o.style && s.st !== o.style) { el.style.cssText += ';' + o.style; s.st = o.style; s.tr = s.op = s.fl = null; }
    if (o.words && e.ws) { const { t, step = 0.07, dur = 0.55, times = null } = o.words; e.ws.forEach((sp, i) => { const at = times ? times[i] ?? times[times.length - 1] ?? 0 : i * step; const u = outCubic((t - at) / dur); const k = u.toFixed(3); if (sp._k !== k) { sp._k = k; sp.style.opacity = k; sp.style.transform = u < 1 ? `translateY(${((1 - u) * 0.28).toFixed(3)}em)` : ''; sp.style.filter = u < 0.98 ? `blur(${((1 - u) * 5).toFixed(2)}px)` : ''; } }); }
    return el;
  }

  // läge i bild för en punkt i världen: { x, y (0..1), z (avstånd framåt), vis }
  project(p, cam) { _v.set(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]).applyMatrix4(cam.matrixWorldInverse); const z = -_v.z; _v.applyMatrix4(cam.projectionMatrix); return { x: _v.x * 0.5 + 0.5, y: 0.5 - _v.y * 0.5, z, vis: z > 0 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1 }; }
}
export const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// 1234567.8 -> "1 234 567,8" på svenska, "1,234,567.8" på engelska. Minustecken är ett riktigt minus.
export function num(x, d = 0, lang = 'sv') { const s = Math.abs(x).toFixed(d); let [i, f] = s.split('.'); i = i.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'sv' ? '\u202f' : ','); return (x < 0 && Number(s) !== 0 ? '\u2212' : '') + i + (f ? (lang === 'sv' ? ',' : '.') + f : ''); }
