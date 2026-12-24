// Verkstaden: all geometri svetsas ihop till ett enda nät. Färg och materialvärden ligger i hörnen, så att ett
// helt maskinrum ritas med ett par anrop. Kanterna är fasade: det är de som fångar ljuset.
import * as THREE from 'three';
import { rng } from '../engine/math.js';

// k (sort): 0 lack, 1 blankt stål, 2 plåtklädsel, 3 durk, 4 gummi och plast, 5 lampa, 6 mätartavla, 7 galvat, 8 dekal, 9 isolerfilt, 10 skrovplåt, 11 mineralull, 12 hålplåt, 13 och 14 locket och fodret i snitt, 15 målade skott
export const MAT = {
  lack: { c: 0x93a08f, r: .38, k: 0 }, lackM: { c: 0x6b796c, r: .44, k: 0 }, lackL: { c: 0xb2bdad, r: .34, k: 0 },
  stål: { c: 0xd2d0cc, r: .24, m: 1, k: 1 }, stålM: { c: 0x8d8984, r: .40, m: 1, k: 1 }, gjut: { c: 0x5c5a57, r: .58, m: .6, k: 0 },
  plåt: { c: 0xd6d7d6, r: .30, m: 1, k: 2 }, galv: { c: 0xa9aeb1, r: .46, m: 1, k: 7 }, filt: { c: 0xb9b7ae, r: .8, k: 9 },
  gummi: { c: 0x1b1b1c, r: .78, k: 4 }, svart: { c: 0x26282a, r: .45, k: 0 }, vit: { c: 0xdadcd4, r: .42, k: 0 }, kräm: { c: 0xc9c5b2, r: .55, k: 15 },
  röd: { c: 0x9c2018, r: .36, k: 0 }, grön: { c: 0x2c6b50, r: .38, k: 0 }, blå: { c: 0x2a5788, r: .38, k: 0 }, brun: { c: 0x74452c, r: .40, k: 0 }, grå: { c: 0x8b9193, r: .42, k: 0 },
  durk: { c: 0xa5a6a4, r: .38, m: 1, k: 3 }, mässing: { c: 0xc9a45c, r: .26, m: 1, k: 1 }, trä: { c: 0x8a6238, r: .55, k: 0 },
};
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

// mall för en fasad låda: 24 hörn, 44 trianglar, varje hörn har sidans normal så att fasen skuggas rund
const CB = (() => {
  const V = [], id = (a, s) => { const k = V.findIndex((v) => v[0] === a && v[1] === s[0] && v[2] === s[1] && v[3] === s[2]); return k; }, T = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let a = 0; a < 3; a++) V.push([a, x, y, z]);
  const P = (i) => [0, 1, 2].map((k) => V[i][k + 1] * (k === V[i][0] ? 1 : .8));
  const tri = (a, b, c) => { const A = P(a), B = P(b), C = P(c), u = B.map((v, i) => v - A[i]), v = C.map((q, i) => q - A[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const d = n[0] * (A[0] + B[0] + C[0]) + n[1] * (A[1] + B[1] + C[1]) + n[2] * (A[2] + B[2] + C[2]); T.push(a, ...(d > 0 ? [b, c] : [c, b])); };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const s of [-1, 1]) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, r]) => { const S = [0, 0, 0]; S[a] = s; S[u] = p; S[v] = r; return id(a, S); }); quad(...q); } }
  for (let k = 0; k < 3; k++) { const i = (k + 1) % 3, j = (k + 2) % 3; for (const si of [-1, 1]) for (const sj of [-1, 1]) { const S = (sk) => { const s = [0, 0, 0]; s[k] = sk; s[i] = si; s[j] = sj; return s; }; quad(id(i, S(-1)), id(i, S(1)), id(j, S(1)), id(j, S(-1))); } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(id(0, [x, y, z]), id(1, [x, y, z]), id(2, [x, y, z]));
  return { V: V.flat(), T };
})();

// runda hörnen i en bruten linje (rörböjar)
export function bend(pts, R, n = 5) {
  const out = [pts[0]]; const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(...a), mul = (a, k) => a.map((v) => v * k), add = (a, b) => a.map((v, i) => v + b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 1; i < pts.length - 1; i++) {
    const b = pts[i], u = sub(pts[i - 1], b), v = sub(pts[i + 1], b), lu = len(u), lv = len(v), d1 = mul(u, 1 / lu), d2 = mul(v, 1 / lv), c = Math.max(-1, Math.min(1, dot(d1, d2))), an = Math.acos(c);
    if (an > 3.08) { out.push(b); continue; }
    const h = Math.tan(an / 2), t = Math.min(R / h, lu * .48, lv * .48), r = t * h, bis = add(d1, d2), C = add(b, mul(bis, r / Math.sin(an / 2) / len(bis))), a0 = sub(add(b, mul(d1, t)), C), a1 = sub(add(b, mul(d2, t)), C), om = Math.PI - an, so = Math.sin(om);
    for (let k = 0; k <= n; k++) { const q = k / n; out.push(add(C, add(mul(a0, Math.sin((1 - q) * om) / so), mul(a1, Math.sin(q * om) / so)))); }
  }
  out.push(pts[pts.length - 1]); return out;
}

export class Verkstad {
  constructor(n = 1 << 16, seed = 7) { this.P = new Float32Array(n * 3); this.N = new Int16Array(n * 4); this.C = new Uint8Array(n * 4); this.S = new Uint8Array(n * 4); this.I = new Uint32Array(n * 5); this.nv = 0; this.ni = 0; this.M = new THREE.Matrix4(); this.st = []; this.r = rng(seed); this.aux = 0; this.m('lack'); }
  // material: namn och eventuella ändringar { c, r, m }. Små skillnader mellan delarna gör att det inte ser gjutet ut i ett stycke.
  m(name, o = {}) { const a = { m: 0, ...MAT[name], ...o }, v = o.v ?? .035, j = 1 + (this.r() - .5) * 2 * v; this.c = rgb(a.c).map((x) => Math.max(0, Math.min(255, x * j))); this.s = [a.r * 255, a.m * 255, a.k]; return this; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { this.st.push(this.M); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')); this.M = this.M.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s))); return this; }
  pop() { this.M = this.st.pop(); return this; }
  // lägg lokala +y längs en axel: 'x', '-z' och så vidare
  to(x, y, z, ax = 'y', spin = 0) { const e = { y: [0, 0, 0], '-y': [Math.PI, 0, 0], x: [0, 0, -Math.PI / 2], '-x': [0, 0, Math.PI / 2], z: [Math.PI / 2, 0, 0], '-z': [-Math.PI / 2, 0, 0] }[ax]; this.push(x, y, z, ...e); if (spin) this.push(0, 0, 0, 0, spin, 0), this.st.splice(-1, 1); return this; }
  grow(v, i) { const g = (A, n) => { if (A.length >= n) return A; const B = new A.constructor(Math.max(n, A.length * 2)); B.set(A); return B; }; this.P = g(this.P, (this.nv + v) * 3); this.N = g(this.N, (this.nv + v) * 4); this.C = g(this.C, (this.nv + v) * 4); this.S = g(this.S, (this.nv + v) * 4); this.I = g(this.I, this.ni + i); }
  v(x, y, z, a, b, c) {
    const e = this.M.elements, i = this.nv++, p = i * 3, q = i * 4, P = this.P, N = this.N;
    P[p] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[p + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[p + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const nx = e[0] * a + e[4] * b + e[8] * c, ny = e[1] * a + e[5] * b + e[9] * c, nz = e[2] * a + e[6] * b + e[10] * c, k = 32767 / (Math.hypot(nx, ny, nz) || 1);
    N[q] = nx * k; N[q + 1] = ny * k; N[q + 2] = nz * k; this.C.set(this.c, q); this.C[q + 3] = 255; this.S.set(this.s, q); this.S[q + 3] = this.aux; return i;
  }
  t(a, b, c) { this.I[this.ni++] = a; this.I[this.ni++] = b; this.I[this.ni++] = c; }
  q(a, b, c, d) { this.t(a, b, c); this.t(a, c, d); }

  // fasad låda med mitten i (x,y,z)
  box(x, y, z, w, h, d, b = .008) {
    this.grow(24, 132); const H = [w / 2, h / 2, d / 2], B = Math.min(b, H[0] * .9, H[1] * .9, H[2] * .9), o = this.nv, V = CB.V;
    for (let i = 0; i < 24; i++) { const a = V[i * 4], s = [V[i * 4 + 1], V[i * 4 + 2], V[i * 4 + 3]], n = [0, 0, 0]; n[a] = s[a]; this.v(x + s[0] * (a === 0 ? H[0] : H[0] - B), y + s[1] * (a === 1 ? H[1] : H[1] - B), z + s[2] * (a === 2 ? H[2] : H[2] - B), ...n); }
    for (const t of CB.T) this.I[this.ni++] = o + t; return this;
  }
  // kropp svarvad runt lokala y. prof: [[r, y], …] nedifrån och upp på utsidan
  lathe(prof, seg = 24, { lim = .75, a0 = 0, a1 = Math.PI * 2, closed = false } = {}) {
    const n = prof.length - 1, sn = []; for (let j = 0; j < n; j++) { const dr = prof[j + 1][0] - prof[j][0], dy = prof[j + 1][1] - prof[j][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    const mix = (a, b) => (a && b && a[0] * b[0] + a[1] * b[1] > lim ? [a[0] + b[0], a[1] + b[1]] : null); this.grow(n * 2 * (seg + 1), n * seg * 6);
    for (let j = 0; j < n; j++) {
      const A = prof[j], B = prof[j + 1], na = mix(sn[j - 1] || (closed && sn[n - 1]), sn[j]) || sn[j], nb = mix(sn[j], sn[j + 1] || (closed && sn[0])) || sn[j], o = this.nv;
      for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a); this.v(A[0] * c, A[1], A[0] * s, na[0] * c, na[1], na[0] * s); this.v(B[0] * c, B[1], B[0] * s, nb[0] * c, nb[1], nb[0] * s); }
      for (let i = 0; i < seg; i++) { const k = o + i * 2; if (A[0] > 1e-5) this.t(k, k + 1, k + 2); if (B[0] > 1e-5) this.t(k + 1, k + 3, k + 2); }
    }
    return this;
  }
  // cylinder längs en axel, börjar i (x,y,z)
  cyl(x, y, z, r, h, ax = 'y', seg = 20, b = Math.min(.006, r * .2, h * .3)) { this.to(x, y, z, ax); this.lathe([[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]], seg); return this.pop(); }
  ring(x, y, z, R, r, ax = 'y', seg = 32, s2 = 10) { const p = []; for (let i = 0; i <= s2; i++) { const a = -Math.PI / 2 + (i / s2) * Math.PI * 2; p.push([R + Math.cos(a) * r, Math.sin(a) * r]); } this.to(x, y, z, ax); this.lathe(p, seg, { lim: .2, closed: true }); return this.pop(); }
  // sexkantsskalle
  bolt(x, y, z, ax = 'y', r = .014, h = r * 1.1) {
    this.to(x, y, z, ax); this.grow(48, 90); const a0 = this.r() * 1.05, R = r * .9;
    for (let i = 0; i < 6; i++) { const a = a0 + (i / 6) * Math.PI * 2, b = a + Math.PI / 3, m = a + Math.PI / 6, c = Math.cos(m), s = Math.sin(m), xa = Math.cos(a), za = Math.sin(a), xb = Math.cos(b), zb = Math.sin(b); const k = this.v(xa * r, 0, za * r, c, 0, s); this.v(xb * r, 0, zb * r, c, 0, s); this.v(xb * r, h * .82, zb * r, c, 0, s); this.v(xa * r, h * .82, za * r, c, 0, s); this.v(xa * R, h, za * R, 0, 1, 0); this.v(xb * R, h, zb * R, 0, 1, 0); this.v(0, h, 0, 0, 1, 0); this.q(k, k + 3, k + 2, k + 1); this.q(k + 3, k + 4, k + 5, k + 2); this.t(k + 4, k + 6, k + 5); }
    return this.pop();
  }
  // rör genom punkterna, med böjar av radien R
  tube(pts, r, { R = r * 3, seg = 14, n = 6, cap = true, rf = null } = {}) {
    const P = pts.length > 2 && R > 0 ? bend(pts, R, n) : pts, m = P.length, T = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return d.map((v) => v / l); };
    let t = T(0), u = Math.abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0]; this.grow(m * (seg + 1) + 2 * (seg + 2), m * seg * 6 + seg * 6); const o = this.nv;
    const fr = (t, u) => { const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2], w = [u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d], l = Math.hypot(...w) || 1; return w.map((v) => v / l); };
    const ends = []; for (let i = 0; i < m; i++) { t = T(i); u = fr(t, u); const b = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], q = rf ? r * rf(i / (m - 1)) : r; if (i === 0 || i === m - 1) ends.push([t, u, b, q]); for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = u[0] * c + b[0] * s, ny = u[1] * c + b[1] * s, nz = u[2] * c + b[2] * s; this.v(P[i][0] + nx * q, P[i][1] + ny * q, P[i][2] + nz * q, nx, ny, nz); } }
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) { const a = o + i * (seg + 1) + j, b = a + seg + 1; this.t(a, a + 1, b); this.t(a + 1, b + 1, b); }
    if (cap) for (const e of [0, 1]) { const [t, u, b, q] = ends[e], p = P[e ? m - 1 : 0], s = e ? 1 : -1, c = this.v(...p, t[0] * s, t[1] * s, t[2] * s); for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; this.v(...[0, 1, 2].map((k) => p[k] + (u[k] * Math.cos(a) + b[k] * Math.sin(a)) * q), t[0] * s, t[1] * s, t[2] * s); } for (let j = 0; j < seg; j++) e ? this.t(c, c + 1 + j, c + 2 + j) : this.t(c, c + 2 + j, c + 1 + j); }
    return this;
  }
  // platta med runda hörn i lokala xy, tjocklek längs +z
  plate(x, y, z, w, h, t, rad = .04, b = .006, ax = 'z', seg = 5) {
    const R = { z: [0, 0, 0], '-z': [0, Math.PI, 0], x: [0, Math.PI / 2, 0], '-x': [0, -Math.PI / 2, 0], y: [-Math.PI / 2, 0, 0], '-y': [Math.PI / 2, 0, 0] }[ax]; this.push(x, y, z, ...R); rad = Math.min(rad, w * .49, h * .49); const n = 4 * (seg + 1), p = [];
    for (let c = 0; c < 4; c++) { const sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1; for (let i = 0; i <= seg; i++) { const a = (c + i / seg) * Math.PI / 2, u = Math.cos(a), v = Math.sin(a); p.push([sx * (w / 2 - rad), sy * (h / 2 - rad), u, v]); } }
    this.grow(n * 4 + 1, n * 15); const o = this.nv; for (const [cx, cy, u, v] of p) { this.v(cx + u * rad, cy + v * rad, 0, u, v, 0); this.v(cx + u * rad, cy + v * rad, t - b, u, v, 0); this.v(cx + u * (rad - b), cy + v * (rad - b), t, 0, 0, 1); } const m = this.v(0, 0, t, 0, 0, 1);
    for (let i = 0; i < n; i++) { const a = o + i * 3, c = o + ((i + 1) % n) * 3; this.q(a, c, c + 1, a + 1); this.q(a + 1, c + 1, c + 2, a + 2); this.t(a + 2, c + 2, m); } return this.pop();
  }
  // bult runt om på en platta (samma läge och axel)
  bolts(x, y, z, w, h, nx, ny, r, ax = 'z') { const R = { z: [0, 0, 0], '-z': [0, Math.PI, 0], x: [0, Math.PI / 2, 0], '-x': [0, -Math.PI / 2, 0], y: [-Math.PI / 2, 0, 0], '-y': [Math.PI / 2, 0, 0] }[ax]; this.push(x, y, z, ...R); for (let i = 0; i < nx; i++) for (const s of [-1, 1]) this.bolt(-w / 2 + (w * i) / (nx - 1), (s * h) / 2, 0, 'z', r); for (let j = 1; j < ny - 1; j++) for (const s of [-1, 1]) this.bolt((s * w) / 2, -h / 2 + (h * j) / (ny - 1), 0, 'z', r); return this.pop(); }
  circle(x, y, z, R, n, r, ax = 'y', h) { this.to(x, y, z, ax); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.bolt(Math.cos(a) * R, 0, Math.sin(a) * R, 'y', r, h); } return this.pop(); }
  // plan yta med uv i färgen, för dekaler och mätartavlor. uv i 240-delar.
  decal(x, y, z, w, h, ax, [u0, v0, u1, v1], blue = 0, k = 8, rough = .45) { const R = { z: [0, 0, 0], '-z': [0, Math.PI, 0], x: [0, Math.PI / 2, 0], '-x': [0, -Math.PI / 2, 0], y: [-Math.PI / 2, 0, 0], '-y': [Math.PI / 2, 0, 0] }[ax]; const c = this.c, s = this.s; this.push(x, y, z, ...R); this.grow(4, 6); this.s = [rough * 255, 0, k]; const o = this.nv; [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]].forEach(([a, b, u, v]) => { this.c = [u, v, blue]; this.v((a * w) / 2, (b * h) / 2, 0, 0, 0, 1); }); this.q(o, o + 1, o + 2, o + 3); this.c = c; this.s = s; return this.pop(); }

  // ---- maskindelar ----
  flange(x, y, z, r, ax = 'y', t = r * .22, mat = 'stålM') { this.m(mat); const R = r * 1.55; this.cyl(x, y, z, R, t, ax, 24, .004); this.m('stål'); const n = r > .12 ? 12 : r > .06 ? 8 : 6; for (const s of [1, -1]) { this.to(x, y, z, ax); this.push(0, s > 0 ? t : 0, 0, s > 0 ? 0 : Math.PI); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.bolt(Math.cos(a) * r * 1.3, 0, Math.sin(a) * r * 1.3, 'y', Math.max(.007, r * .11), Math.max(.008, r * .12)); } this.pop(); this.pop(); } return this; }
  // rörledning med flänsar: material, radie, punkter, avstånd mellan flänsar
  pipe(mat, r, pts, { fl = 2.6, o = {}, seg = r > .15 ? 24 : r > .06 ? 16 : 10, R = r * 3, clamp = false } = {}) {
    this.m(mat, o); this.tube(pts, r, { seg, R }); if (!fl) return this;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), k = d.findIndex((v) => Math.abs(v) > l * .98); if (k < 0 || l < r * 9) continue; const ax = (d[k] < 0 ? '-' : '') + 'xyz'[k], m0 = i > 0 ? R + r * .6 : fl * .4, m1 = i < pts.length - 2 ? R + r * .6 : fl * .4; const n = Math.max(1, Math.round((l - m0 - m1) / fl)); for (let j = 0; j <= n; j++) { const u = (m0 + ((l - m0 - m1) * j) / n) / l; const p = a.map((v, q) => v + d[q] * u); if (clamp) { this.m('galv'); this.cyl(...p, r * 1.12, r * .5, ax, seg, .003); } else this.flange(...p, r, ax, Math.max(.014, r * .2), mat === 'stål' ? 'stålM' : mat); } }
    return this;
  }
  wheel(x, y, z, R = .11, ax = 'y', mat = 'röd') { this.m(mat); this.ring(x, y, z, R, R * .09, ax, 24, 8); this.to(x, y, z, ax); this.lathe([[0, -R * .16], [R * .2, -R * .16], [R * .2, R * .16], [0, R * .16]], 12); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; this.tube([[Math.cos(a) * R * .1, 0, Math.sin(a) * R * .1], [Math.cos(a) * R, 0, Math.sin(a) * R]], R * .06, { seg: 6, cap: false }); } return this.pop(); }
  // ventil på ett rör längs axeln ax, ratten pekar längs up
  valve(x, y, z, r, ax = 'x', up = 'y', wheel = 'röd', body = 'gjut') { this.flange(x, y, z, r, ax, r * .24, body); this.m(body); this.to(x, y, z, ax); this.push(0, -r * 1.9, 0); this.lathe([[r * 1.05, 0], [r * 1.5, r * .9], [r * 1.72, r * 1.9], [r * 1.5, r * 2.9], [r * 1.05, r * 3.8]], 20, { lim: .5 }); this.pop(); this.pop(); this.to(x, y, z, ax); this.flange(0, -r * 2.1, 0, r, 'y', r * .24, body); this.flange(0, r * 1.9, 0, r, 'y', r * .24, body); this.pop(); this.to(x, y, z, up); this.m(body); this.lathe([[r * .95, r * .8], [r * .8, r * 2], [r * 1.25, r * 2], [r * 1.25, r * 2.35], [r * .55, r * 2.5], [r * .4, r * 3.4]], 18); this.m('stål'); this.cyl(0, r * 3, 0, r * .14, r * 1.9, 'y', 10); this.wheel(0, r * 4.4, 0, Math.max(r * 1.45, .055), 'y', wheel); return this.pop(); }
  gauge(x, y, z, r, ax = 'x', id = 1) { this.m('stål'); this.to(x, y, z, ax); this.lathe([[0, 0], [r * 1.02, 0], [r * 1.05, .012], [r * 1.05, .034], [r * .93, .036], [r * .93, .026]], 28); this.pop(); const o = { x: [.028, 0, 0], '-x': [-.028, 0, 0], y: [0, .028, 0], z: [0, 0, .028], '-z': [0, 0, -.028] }[ax]; return this.decal(x + o[0], y + o[1], z + o[2], r * 1.9, r * 1.9, ax, [0, 0, 240, 240], id, 6, .2); }
  // räcke längs en bruten linje i höjd y
  rail(pts, mat = 'vit', H = 1.05, step = 1.25) { this.m(mat); for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / step)); for (let j = i ? 1 : 0; j <= n; j++) { const u = j / n, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u; this.tube([[x, y, z], [x, y + H, z]], .019, { seg: 8, cap: false }); this.box(x, y + .008, z, .09, .016, .09, .003); } } for (const [k, r] of [[1, .021], [.66, .013], [.34, .013]]) this.tube(pts.map((p) => [p[0], p[1] + H * k, p[2]]), r, { seg: 8, R: .06, n: 3 }); this.m(mat); for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz); this.push((a[0] + b[0]) / 2, a[1] + .06, (a[2] + b[2]) / 2, 0, -Math.atan2(dz, dx), 0); this.box(0, 0, 0, l, .10, .005, .001); this.pop(); } return this; }
  // gallerdurk: riktiga stavar. Ljuset faller igenom.
  grating(x0, z0, x1, z1, y, { along = 'x', gap = .045, h = .03 } = {}) { this.m('galv', { r: .5 }); const w = x1 - x0, d = z1 - z0; if (along === 'x') { const n = Math.round(d / gap); for (let i = 0; i <= n; i++) this.bar(x0, x1, y - h / 2, z0 + (d * i) / n, .005, h, 'x'); const m = Math.round(w / .12); for (let i = 0; i <= m; i++) this.bar(z0, z1, y - .006, x0 + (w * i) / m, .006, .008, 'z'); } else { const n = Math.round(w / gap); for (let i = 0; i <= n; i++) this.bar(z0, z1, y - h / 2, x0 + (w * i) / n, .005, h, 'z'); const m = Math.round(d / .12); for (let i = 0; i <= m; i++) this.bar(x0, x1, y - .006, z0 + (d * i) / m, .006, .008, 'x'); } this.m('galv'); this.box((x0 + x1) / 2, y - h, z0, w, .06, .008, .002); this.box((x0 + x1) / 2, y - h, z1, w, .06, .008, .002); this.box(x0, y - h, (z0 + z1) / 2, .008, .06, d, .002); return this.box(x1, y - h, (z0 + z1) / 2, .008, .06, d, .002); }
  bar(a, b, y, c, t, h, ax) { this.grow(8, 24); const o = this.nv, H = h / 2, T = t / 2; if (ax === 'x') { for (const [q, dy, nz, ny] of [[-T, -H, -1, 0], [-T, H, -1, .5], [T, H, 1, .5], [T, -H, 1, 0]]) { this.v(a, y + dy, c + q, 0, ny, nz); this.v(b, y + dy, c + q, 0, ny, nz); } this.q(o, o + 2, o + 3, o + 1); this.q(o + 2, o + 4, o + 5, o + 3); this.q(o + 4, o + 6, o + 7, o + 5); } else { for (const [q, dy, nx, ny] of [[-T, -H, -1, 0], [-T, H, -1, .5], [T, H, 1, .5], [T, -H, 1, 0]]) { this.v(c + q, y + dy, a, nx, ny, 0); this.v(c + q, y + dy, b, nx, ny, 0); } this.q(o, o + 1, o + 3, o + 2); this.q(o + 2, o + 3, o + 5, o + 4); this.q(o + 4, o + 5, o + 7, o + 6); } return this; }
  // balk: I-profil mellan två punkter längs en axel
  ibeam(x, y, z, L, h, w, ax = 'x', mat = 'kräm', t = .014) { this.m(mat); const b = (dx, dy, dz, a, c, d) => (ax === 'x' ? this.box(x + dx, y + dy, z + dz, a, c, d, .003) : ax === 'z' ? this.box(x + dz, y + dy, z + dx, d, c, a, .003) : this.box(x + dz, y + dx, z + dy, d, a, c, .003)); b(0, h / 2 - t / 2, 0, L, t, w); b(0, -h / 2 + t / 2, 0, L, t, w); b(0, 0, 0, L, h - t * 2, t * .8); return this; }
  // kabelstege med kablar
  tray(pts, w = .4, n = 12) { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), ax = d.findIndex((v) => Math.abs(v) > l * .9), sx = ax === 2 ? 0 : 2; this.m('galv'); const c = a.map((v, k) => (v + b[k]) / 2); for (const s of [-1, 1]) { const p = [...c]; p[sx] += (s * w) / 2; const e = [.012, .06, .012]; e[ax] = l; if (ax === 1) e[0] = .06; this.box(...p, ...e, .002); } const m = Math.max(2, Math.round(l / .35)); for (let j = 0; j <= m; j++) { const p = a.map((v, k) => v + (d[k] * j) / m), e = [.03, .012, .03]; e[sx] = w; p[1] -= ax === 1 ? 0 : .02; this.box(...p, ...e, .002); }
      for (let j = 0; j < n; j++) { const off = ((j + .5) / n - .5) * w * .9 + (this.r() - .5) * .02, r = .007 + this.r() * .013, up = r + .002 + (this.r() < .3 ? .025 : 0), q = []; const sg = Math.max(3, Math.round(l / .8)); for (let k = 0; k <= sg; k++) { const p = a.map((v, e) => v + (d[e] * k) / sg); p[sx] += off + (this.r() - .5) * .015; if (ax === 1) p[0] += up; else p[1] += up + (this.r() - .5) * .006; q.push(p); } this.m('gummi', { c: this.r() < .8 ? 0x1a1b1d : this.r() < .5 ? 0x5b6064 : 0x3a2c28, r: .55 }); this.tube(q, r, { seg: 6, R: 0, cap: false }); } } return this; }
  // trappstege
  ladder(x, z, y0, y1, ax = 'x', w = .55, tilt = 0) { this.m('vit'); const run = (y1 - y0) * tilt, dx = ax === 'x' ? [0, 0, w / 2] : [w / 2, 0, 0], f = ax === 'x' ? [1, 0] : [0, 1]; for (const s of [-1, 1]) this.tube([[x + dx[0] * s, y0, z + dx[2] * s], [x + dx[0] * s + f[0] * run, y1, z + dx[2] * s + f[1] * run]], .022, { seg: 8 }); const n = Math.round((y1 - y0) / .29); for (let i = 1; i < n; i++) { const u = i / n, cx = x + f[0] * run * u, cz = z + f[1] * run * u, y = y0 + (y1 - y0) * u; if (tilt > .3) { this.m('galv'); ax === 'x' ? this.box(cx, y, cz, .2, .02, w, .003) : this.box(cx, y, cz, w, .02, .2, .003); } else { this.tube([[cx - dx[0], y, cz - dx[2]], [cx + dx[0], y, cz + dx[2]]], .013, { seg: 6, cap: false }); } } return this; }

  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, this.nv * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, this.nv * 4), 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(this.C.slice(0, this.nv * 4), 4, true)); g.setAttribute('aSrf', new THREE.BufferAttribute(this.S.slice(0, this.nv * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.ni), 1)); return g; }
}
