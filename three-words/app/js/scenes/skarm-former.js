// Former till arbetsrummet: en byggsats som samlar ytor och delar ut plats i ljuskartan, och mjuka saker ur avståndsfält.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../engine/math.js';

const hy = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);   // Math.hypot är många gånger långsammare
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => hy(a[0], a[1], a[2]), norm = (a) => mul(a, 1 / (len(a) || 1));
export const mat = (p = [0, 0, 0], r = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(s, s, s));

export class Kit {
  constructor() { this.parts = new Map(); this.charts = []; this.nets = []; this.grp = 'rum'; }
  part(vert) { const k = this.grp + (vert ? ':v' : ':c'); if (!this.parts.has(k)) this.parts.set(k, { grp: this.grp, vert, pos: [], nrm: [], uv: [], luv: [], col: [], mid: [], idx: [] }); return this.parts.get(k); }
  // Plan yta med egen ruta i ljuskartan. Hörn o, kanter a och b, normal a × b. d = texelstorlek i meter.
  quad(mid, o, a, b, { d = 0.03, alb = [0.5, 0.5, 0.5], occ = true, uv = [0, 0], col = [1, 1, 1, 1], m = null, two = false } = {}) {
    if (m) { const p = new THREE.Vector3(...o).applyMatrix4(m), q = new THREE.Vector3(...a).transformDirection(m).multiplyScalar(len(a)), s = new THREE.Vector3(...b).transformDirection(m).multiplyScalar(len(b)); o = p.toArray(); a = q.toArray(); b = s.toArray(); }
    const P = this.part(false), base = P.pos.length / 3, n = norm(cross(a, b)), la = len(a), lb = len(b);
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.pos.push(...add(add(o, a, x), b, y)); P.nrm.push(...n); P.uv.push(uv[0] + x * la, uv[1] + y * lb); P.col.push(...col); P.mid.push(mid); P.luv.push(0, 0); }
    P.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    const c = { P, base, o, a, b, n, la, lb, w: Math.max(2, Math.min(1000, Math.ceil(la / d) + 1)), h: Math.max(2, Math.ceil(lb / d) + 1), alb, occ, two, x: 0, y: 0 }; this.charts.push(c); return c;
  }
  // Låda av sex plana ytor. skip: ytor som aldrig syns, t.ex. 'zx'
  box(mid, c, s, o = {}) { const [x, y, z] = s.map((v) => v / 2), F = { X: [[x, -y, z], [0, 0, -2 * z], [0, 2 * y, 0]], x: [[-x, -y, -z], [0, 0, 2 * z], [0, 2 * y, 0]], Y: [[-x, y, z], [2 * x, 0, 0], [0, 0, -2 * z]], y: [[-x, -y, -z], [2 * x, 0, 0], [0, 0, 2 * z]], Z: [[-x, -y, z], [2 * x, 0, 0], [0, 2 * y, 0]], z: [[x, -y, -z], [-2 * x, 0, 0], [0, 2 * y, 0]] }, out = {}; for (const k in F) if (!(o.skip || '').includes(k)) out[k] = this.quad(mid, add(c, F[k][0]), F[k][1], F[k][2], o); return out; }
  // Låda med rundade kanter: plana ytor med ljuskarta, kanter och hörn med ljus per hörn
  rbox(mid, c, s, r, o = {}) {
    const h = s.map((v) => v / 2 - r), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], m = o.m || null;
    for (let k = 0; k < 3; k++) for (const sg of [1, -1]) { if ((o.skip || '').includes(sg > 0 ? 'XYZ'[k] : 'xyz'[k])) continue; const i = (k + 1) % 3, j = (k + 2) % 3, a = mul(e[i], 2 * h[i]), b = mul(e[j], 2 * h[j]); let q = add(c, e[k], sg * (h[k] + r)); q = add(add(q, e[i], -h[i]), e[j], -h[j]); if (sg > 0) this.quad(mid, q, a, b, o); else this.quad(mid, q, b, a, o); }
    const pos = [], nrm = [], idx = [], A = 3;
    for (let k = 0; k < 3; k++) { const i = (k + 1) % 3, j = (k + 2) % 3, L = Math.max(1, Math.ceil((2 * h[k]) / 0.06)); for (const si of [1, -1]) for (const sj of [1, -1]) { const b0 = pos.length / 3; for (let u = 0; u <= L; u++) for (let v = 0; v <= A; v++) { const t = (v / A) * Math.PI / 2, n = add(mul(e[i], si * Math.cos(t)), e[j], sj * Math.sin(t)); let p = add(add(add(c, e[k], -h[k] + (2 * h[k] * u) / L), e[i], si * h[i]), e[j], sj * h[j]); p = add(p, n, r); pos.push(...p); nrm.push(...n); } for (let u = 0; u < L; u++) for (let v = 0; v < A; v++) { const q = b0 + u * (A + 1) + v; if (si * sj > 0) idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); else idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); } } }
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) { const b0 = pos.length / 3; for (let u = 0; u <= A; u++) for (let v = 0; v <= A; v++) { const t = (u / A) * Math.PI / 2, f = (v / A) * Math.PI / 2, n = [sx * Math.cos(t) * Math.cos(f), sy * Math.sin(f), sz * Math.sin(t) * Math.cos(f)]; pos.push(...add([c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]], n, r)); nrm.push(...n); } for (let u = 0; u < A; u++) for (let v = 0; v < A; v++) { const q = b0 + u * (A + 1) + v; if (sx * sy * sz > 0) idx.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1); else idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); } }
    this.net(mid, { pos, nrm, idx }, { ...o, m });
  }
  // Nät med ljus per hörn. g: { pos, nrm, uv?, col?, idx }
  net(mid, g, { m = null, alb = [0.5, 0.5, 0.5], occ = true, two = false, col = [1, 1, 1, 1] } = {}) {
    const P = this.part(true), base = P.pos.length / 3, n = g.pos.length / 3; if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < n; i++) { _v.fromArray(g.pos, i * 3); _n.fromArray(g.nrm, i * 3); if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_nm).normalize(); } P.pos.push(_v.x, _v.y, _v.z); P.nrm.push(_n.x, _n.y, _n.z); P.uv.push(g.uv ? g.uv[i * 2] : g.pos[i * 3], g.uv ? g.uv[i * 2 + 1] : g.pos[i * 3 + 1]); if (g.col) P.col.push(g.col[i * 4], g.col[i * 4 + 1], g.col[i * 4 + 2], g.col[i * 4 + 3]); else P.col.push(...col); P.mid.push(g.mid ? g.mid[i] : mid); P.luv.push(0, 0); }
    const i0 = P.idx.length; for (let i = 0; i < g.idx.length; i++) P.idx.push(base + g.idx[i]); this.nets.push({ P, base, n, i0, i1: P.idx.length, alb: g.alb || alb, occ, two });
  }
  // Färdig three-geometri in i satsen
  geo(mid, G, o = {}) { const p = G.attributes.position.array, idx = G.index ? G.index.array : Array.from({ length: p.length / 3 }, (_, i) => i); this.net(mid, { pos: p, nrm: G.attributes.normal.array, uv: G.attributes.uv?.array, idx }, o); }
  // List med profil: profile = [[u, v], …] i planet U, V, dragen från A till B
  strip(mid, prof, A, B, U, V, o = {}) {
    const L = len(add(B, A, -1)), S = Math.max(1, Math.ceil(L / (o.seg || 0.05))), D = norm(add(B, A, -1)), pos = [], nrm = [], uv = [], idx = [], flip = cross(U, V).reduce((s, x, i) => s + x * D[i], 0) > 0;
    for (let k = 0; k + 1 < prof.length; k++) { const p = prof[k], q = prof[k + 1], sm = (i) => { const a = prof[i - 1], b = prof[i], c = prof[i + 1], t = (x, y) => { const l = hy(y[0] - x[0], y[1] - x[1]) || 1; return [-(y[1] - x[1]) / l, (y[0] - x[0]) / l]; }; const cur = t(p, q); if (!a || !c) return cur; const n1 = t(a, b), n2 = t(b, c); return n1[0] * n2[0] + n1[1] * n2[1] > 0.72 ? [(n1[0] + n2[0]) / 2, (n1[1] + n2[1]) / 2] : cur; };
      const na = sm(k), nb = sm(k + 1), b0 = pos.length / 3; for (let s = 0; s <= S; s++) for (const [pt, nn] of [[p, na], [q, nb]]) { pos.push(...add(add(add(A, D, (L * s) / S), U, pt[0]), V, pt[1])); nrm.push(...norm(add(mul(U, nn[0]), V, nn[1]))); uv.push(pt[0] + pt[1], (L * s) / S); }
      for (let s = 0; s < S; s++) { const a = b0 + s * 2; if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    this.net(mid, { pos, nrm, uv, idx }, o);
  }
  // Dela ut platser i kartan och gör klart
  finish(W = 1024) {
    const cs = [...this.charts].sort((a, b) => b.h - a.h); let x = 0, y = 0, row = 0; for (const c of cs) { if (x + c.w > W) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.w; row = Math.max(row, c.h); }
    y += row; const nv = this.nets.reduce((s, m) => s + m.n, 0), v0 = y * W, H = y + Math.ceil(nv / W) + 1, pos = new Float32Array(W * H * 4), nrm = new Float32Array(W * H * 4), alb = new Float32Array(W * H * 4);
    for (const c of cs) { const { P, base, o, a, b, n, w, h } = c, ea = Math.min(0.2, 0.004 / c.la), eb = Math.min(0.2, 0.004 / c.lb);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = clamp(i / (w - 1), ea, 1 - ea), v = clamp(j / (h - 1), eb, 1 - eb), k = ((c.y + j) * W + c.x + i) * 4; for (let d = 0; d < 3; d++) { pos[k + d] = o[d] + a[d] * u + b[d] * v; nrm[k + d] = n[d]; alb[k + d] = c.alb[d]; } pos[k + 3] = 1; }
      const L = [[0.5, 0.5], [w - 0.5, 0.5], [w - 0.5, h - 0.5], [0.5, h - 0.5]]; for (let q = 0; q < 4; q++) { P.luv[(base + q) * 2] = c.x + L[q][0]; P.luv[(base + q) * 2 + 1] = c.y + L[q][1]; } }
    let vi = v0; for (const m of this.nets) { const { P } = m; for (let i = 0; i < m.n; i++, vi++) { const s = (m.base + i) * 3, k = vi * 4; for (let d = 0; d < 3; d++) { pos[k + d] = P.pos[s + d]; nrm[k + d] = P.nrm[s + d]; alb[k + d] = m.alb[d]; } pos[k + 3] = 1; P.luv[(m.base + i) * 2] = (vi % W) + 0.5; P.luv[(m.base + i) * 2 + 1] = Math.floor(vi / W) + 0.5; } }
    let nt = 0; for (const c of cs) if (c.occ) nt += 2; for (const m of this.nets) if (m.occ) nt += (m.i1 - m.i0) / 3;
    const T = { n: nt, P: new Float32Array(nt * 9), uv: new Float32Array(nt * 6), alb: new Float32Array(nt * 3), mode: new Uint8Array(nt) }; let t = 0;
    const put = (P, i, a, mode) => { for (let q = 0; q < 3; q++) { const s = P.idx[i + q]; for (let d = 0; d < 3; d++) T.P[t * 9 + q * 3 + d] = P.pos[s * 3 + d]; T.uv[t * 6 + q * 2] = P.luv[s * 2]; T.uv[t * 6 + q * 2 + 1] = P.luv[s * 2 + 1]; } T.alb.set(a, t * 3); T.mode[t] = mode; t++; };
    for (const c of cs) if (c.occ) { const i0 = (c.base / 4) * 6; put(c.P, i0, c.alb, c.two ? 2 : 0); put(c.P, i0 + 3, c.alb, c.two ? 2 : 0); }
    for (const m of this.nets) if (m.occ) for (let i = m.i0; i < m.i1; i += 3) put(m.P, i, m.alb, m.two ? 3 : 1);
    this.atlas = { w: W, h: H, pos, nrm, alb }; this.tris = T; return this;
  }
  // Klistra en tunn sak (teckning) på en plan yta: låna ytans ljus
  decal(mid, g, chart, col) { const P = this.part(false), base = P.pos.length / 3, n = g.pos.length / 3; (this.late ??= []).push(() => { for (let i = 0; i < n; i++) { const d = [P.pos[(base + i) * 3] - chart.o[0], P.pos[(base + i) * 3 + 1] - chart.o[1], P.pos[(base + i) * 3 + 2] - chart.o[2]], u = (d[0] * chart.a[0] + d[1] * chart.a[1] + d[2] * chart.a[2]) / (chart.la * chart.la), v = (d[0] * chart.b[0] + d[1] * chart.b[1] + d[2] * chart.b[2]) / (chart.lb * chart.lb); P.luv[(base + i) * 2] = chart.x + 0.5 + u * (chart.w - 1); P.luv[(base + i) * 2 + 1] = chart.y + 0.5 + v * (chart.h - 1); } });
    P.pos.push(...g.pos); P.nrm.push(...g.nrm); P.uv.push(...g.uv); for (let i = 0; i < n; i++) { P.col.push(...col); P.mid.push(mid); P.luv.push(0, 0); } for (const i of g.idx) P.idx.push(base + i); }
  geometries() { (this.late || []).forEach((f) => f()); return [...this.parts.values()].map((P) => { const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); F('position', P.pos, 3); F('normal', P.nrm, 3); F('uv', P.uv, 2); F('luv', P.luv, 2); F('col', P.col, 4); F('mid', P.mid, 1); g.setIndex(new THREE.BufferAttribute(new Uint32Array(P.idx), 1)); return { grp: P.grp, vert: P.vert, g }; }); }
}

// Parametrisk yta: fn(u, v) -> [x, y, z], normaler ur grannarna
export function sheet(nu, nv, fn, { flip = false, uv = null } = {}) {
  const pos = [], nrm = [], U = [], idx = [], e = 1e-3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = fn(u, v), a = add(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v), -1), b = add(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)), -1); let n = norm(cross(a, b)); if (flip) n = mul(n, -1); pos.push(...p); nrm.push(...n); U.push(...(uv ? uv(u, v) : [u, v])); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  return { pos, nrm, uv: U, idx };
}
// Rör längs en kurva av punkter
export function tube(pts, r, { seg = 24, ring = 8, closed = false, cap = true } = {}) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal'), G = new THREE.TubeGeometry(c, seg, 1, ring, closed), p = G.attributes.position.array, n = G.attributes.normal.array, rf = typeof r === 'function' ? r : () => r; for (let i = 0; i <= seg; i++) { const q = rf(i / seg); for (let j = 0; j <= ring; j++) { const k = (i * (ring + 1) + j) * 3; for (let d = 0; d < 3; d++) p[k + d] += n[k + d] * (q - 1); } } return { pos: p, nrm: n, uv: G.attributes.uv.array, idx: G.index.array }; }
export const lathe = (pts, seg = 32) => { const G = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg); return { pos: G.attributes.position.array, nrm: G.attributes.normal.array, uv: G.attributes.uv.array, idx: G.index.array }; };

// ---- avståndsfält till nät (surface nets), med normaler ur fältets lutning ----
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
export function nets(f, lo, hi, h, paint = null) {
  const N = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 1), [nx, ny, nz] = N, F = new Float32Array(nx * ny * nz), B = 6, at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const c = f(lo[0] + (i + (B - 1) / 2) * h, lo[1] + (j + (B - 1) / 2) * h, lo[2] + (k + (B - 1) / 2) * h), far = Math.abs(c) > B * h * 1.25; for (let z = k; z < Math.min(nz, k + B); z++) for (let y = j; y < Math.min(ny, j + B); y++) for (let x = i; x < Math.min(nx, i + B); x++) F[at(x, y, z)] = far ? c : f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h); }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let m = 0; for (let q = 0; q < 8; q++) { v[q] = F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; } if (m === 0 || m === 255) continue; let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of E) { if (v[a] < 0 === v[b] < 0) continue; const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; } id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h); }
  const idx = [], Q = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const s = F[at(i, j, k)] < 0; if (j && k && s !== F[at(i + 1, j, k)] < 0) Q(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s); if (i && k && s !== F[at(i, j + 1, k)] < 0) Q(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s); if (i && j && s !== F[at(i, j, k + 1)] < 0) Q(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s); }
  const nrm = new Array(pos.length), e = h * 0.35, col = paint ? [] : null, mid = paint ? [] : null;
  for (let q = 0; q < pos.length; q += 3) { let gx = 0, gy = 0, gz = 0; for (let it = 0; it < 2; it++) { const x = pos[q], y = pos[q + 1], z = pos[q + 2]; gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e); const g2 = gx * gx + gy * gy + gz * gz || 1; if (it === 0) { const s = clamp((f(x, y, z) * 2 * e) / g2, -h / Math.sqrt(g2), h / Math.sqrt(g2)); pos[q] -= gx * s; pos[q + 1] -= gy * s; pos[q + 2] -= gz * s; } } const l = hy(gx, gy, gz) || 1; nrm[q] = gx / l; nrm[q + 1] = gy / l; nrm[q + 2] = gz / l; if (paint) { const c = paint(pos[q], pos[q + 1], pos[q + 2], nrm[q], nrm[q + 1], nrm[q + 2]); col.push(c[0], c[1], c[2], c[3] ?? 1); mid.push(c[4]); } }
  return { pos, nrm, idx, col, mid };
}
const sdBox = (x, y, z, a, b, c, r) => { const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r; return hy(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; };
const sdCap = (x, y, z, a, b, r) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)); return hy(px - dx * t, py - dy * t, pz - dz * t) - r; };
const G2 = (x, s) => Math.exp(-(x * x) / (s * s));

// ---- stolen. Lokalt: +z är ryggens baksida, sätet pekar mot −z. M = { skinn, plast, metall }: materialnummer ----
export function chairBack(M) {
  const bend = (x, y) => 0.62 * x * x * -1 + 0.035 * Math.cos((y - 0.62) * 7) - 0.10 * (y - 0.56) * (y - 0.56) + 0.10 * (y - 0.56);        // kröker runt den som sitter, svank och lutning bakåt
  const wid = (y) => 0.253 - 0.035 * smooth((y - 1.02) / 0.3) - 0.03 * smooth((0.72 - y) / 0.2);
  const f = (x, y, z) => {
    const Z = z - bend(x, y) - 0.02, w = wid(y), Y = y - 0.93, puff = 0.010 * G2(x, 0.16);
    const ch = y > 0.64 && y < 1.13 ? 0.0085 * Math.pow(Math.abs(Math.cos(((y - 0.64) / 0.098) * Math.PI)), 10) * smooth((w - 0.045 - Math.abs(x)) / 0.02) : 0;     // sömmar tvärs över dynan på framsidan
    const head = 0.018 * smooth((y - 1.12) / 0.05) * smooth((1.29 - y) / 0.05);
    let d = sdBox(x, Y, Z, w, 0.375, 0.046, 0.042) * 0.9; d -= lerp(puff * 0.45, puff + head - ch, smooth((0.018 - Z) / 0.036));
    return d; };
  const g = nets(f, [-0.30, 0.50, -0.20], [0.30, 1.36, 0.16], 0.0118, () => [1, 1, 1, 1, M.skinn]);
  // kederband: ett rör längs ryggens kant, på baksidan
  const pts = [], R = 0.05, hh = 0.372; for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 7; let y = 0.93 + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n); const w = wid(y) - 0.003, x = w * Math.sign(c) * Math.pow(Math.abs(c), 2 / n); pts.push([x, y, bend(x, y) + 0.02 + 0.0335]); }
  g.pipe = tube(pts, 0.0052, { seg: 260, ring: 8, closed: true }); return g;
}
export function chairSeat(M) {
  const f = (x, y, z) => { const Y = y - 0.475 + 0.02 * smooth((-z - 0.36) / 0.12) - 0.012 * G2(Math.abs(x) - 0.2, 0.09), d = sdBox(x, Y, z + 0.22, 0.255 - 0.02 * smooth((-z - 0.3) / 0.2), 0.052, 0.245, 0.046) - 0.008 * G2(x, 0.16) * (Y > 0 ? 1 : 0), e = sdBox(x, 0, z + 0.22, 0.255, 9, 0.245, 0.046); return smin(d, hy(e + 0.002, Y - 0.012) - 0.0055, 0.006); };
  return nets(f, [-0.29, 0.39, -0.50], [0.29, 0.56, 0.06], 0.0125, () => [1, 1, 1, 1, M.skinn]);
}
export function chairArms(M) {
  const f = (x, y, z) => { const X = Math.abs(x), pad = sdBox(X - 0.305, y - 0.695 - 0.12 * (z + 0.2) * (z + 0.2), z + 0.185, 0.034, 0.017, 0.145, 0.016), p = Math.min(sdCap(X, y, z, [0.305, 0.68, -0.13], [0.318, 0.56, -0.16], 0.017), sdCap(X, y, z, [0.318, 0.56, -0.16], [0.285, 0.43, -0.18], 0.016), sdCap(X, y, z, [0.285, 0.43, -0.18], [0.10, 0.405, -0.19], 0.018)); return smin(pad, p, 0.02); };
  return nets(f, [-0.36, 0.37, -0.36], [0.36, 0.74, 0.0], 0.0125, (x, y) => (y > 0.672 ? [0.3, 0.3, 0.3, 1, M.skinn] : [0.5, 0.5, 0.52, 1, M.plast]));
}
export function chairBase(M) {
  const hub = [0, 0, -0.19], legs = Array.from({ length: 5 }, (_, i) => { const a = 0.35 + (i * Math.PI * 2) / 5; return [Math.cos(a), Math.sin(a)]; });
  const f = (x, y, z0) => { const z = z0 - hub[2]; let d = 9; for (const [c, s] of legs) { const u = x * c + z * s, v = -x * s + z * c, t = clamp(u / 0.31), h = lerp(0.115, 0.082, t); d = Math.min(d, sdBox(u - 0.155, y - h, v, 0.16, lerp(0.022, 0.011, t), lerp(0.024, 0.015, t), 0.008)); const cx = u - 0.305; d = Math.min(d, Math.max(hy(cx, y - 0.029) - 0.029, Math.abs(Math.abs(v) - 0.017) - 0.011) + 0.0005, sdBox(cx, y - 0.058, v, 0.014, 0.018, 0.024, 0.008)); } d = smin(d, Math.max(hy(x, z) - 0.036, Math.abs(y - 0.115) - 0.035), 0.014); d = Math.min(d, Math.max(hy(x, z) - 0.024, Math.abs(y - 0.24) - 0.12), Math.max(hy(x, z) - 0.015, Math.abs(y - 0.37) - 0.06), sdBox(x, y - 0.405, z, 0.11, 0.014, 0.12, 0.012)); return d; };
  return nets(f, [-0.36, 0, -0.55], [0.36, 0.425, 0.17], 0.0105, (x, y) => (y < 0.075 ? [0.35, 0.35, 0.36, 1, M.plast] : y > 0.30 && y < 0.39 ? [1, 1, 1, 1, M.metall] : [0.8, 0.8, 0.82, 1, M.plast]));
}

// ---- barncykeln: tolv tum och stödhjul. x framåt, y upp, z åt höger, bakaxeln i x = 0. st = hur mycket styret är vridet ----
export function bike(k, M, m, { red = [0.46, 0.028, 0.020], cream = [0.62, 0.56, 0.44], st = 0.42 } = {}) {
  const R = 0.165, WB = 0.60, chrome = { m, alb: [0.5, 0.5, 0.5], col: [1, 1, 1, 1] }, paint = { m, alb: red, col: [...red, 1] }, rub = (c, a = 0.6) => ({ m, alb: c, col: [...c, a] });
  // framhjul, gaffel och styre vrids kring styraxeln
  const A = new THREE.Vector3(0.485, 0.52, 0), ax = new THREE.Vector3(-0.243, 0.970, 0).normalize(), turn = new THREE.Matrix4().makeTranslation(A.x, A.y, 0).multiply(new THREE.Matrix4().makeRotationAxis(ax, st)).multiply(new THREE.Matrix4().makeTranslation(-A.x, -A.y, 0)), mf = m.clone().multiply(turn), F = (o) => ({ ...o, m: mf });
  const svarv = (p, n) => lathe(p.reverse(), n), both = (f) => { f(1); f(-1); }, T = (pts, r, seg = 6, ring = 7) => tube(pts, r, { seg, ring });
  const wheel = (x, o) => { const at = (p) => [p[0] + x, p[1] + R, p[2]], tor = (a, b, n1, n2) => { const G = new THREE.TorusGeometry(a, b, n1, n2); G.translate(x, R, 0); return G; };
    k.geo(M.GUMMI, tor(0.1475, 0.0175, 8, 36), o(rub(cream, 0.55))); k.geo(M.METALL, tor(0.1295, 0.0052, 5, 36), o(chrome));
    { const H = svarv([[0, 0.034], [0.007, 0.034], [0.0075, 0.026], [0.019, 0.025], [0.019, 0.020], [0.0105, 0.018], [0.0105, -0.018], [0.019, -0.020], [0.019, -0.025], [0.0075, -0.026], [0.007, -0.034], [0, -0.034]], 9); k.net(M.METALL, H, { ...o(chrome), m: o(chrome).m.clone().multiply(mat([x, R, 0], [Math.PI / 2, 0, 0])) }); }
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2 + 0.1, s = i % 2 ? 1 : -1, b = a + (i % 4 < 2 ? 0.85 : -0.85); k.net(M.METALL, tube([at([Math.cos(b) * 0.018, Math.sin(b) * 0.018, s * 0.022]), at([Math.cos(a) * 0.128, Math.sin(a) * 0.128, 0])], 0.00115, { seg: 1, ring: 3 }), { ...o(chrome), occ: false }); } };
  wheel(0, (o) => o); wheel(WB, F);
  const fender = (x, a0, a1, w) => sheet(18, 4, (u, v) => { const a = lerp(a0, a1, u), q = 2 * v - 1, r = R + 0.0165 - 0.010 * q * q, wd = w * (1 - 0.35 * Math.pow(Math.max(0, (Math.abs(2 * u - 1) - 0.82) / 0.18), 2)); return [x + Math.cos(a) * r, R + Math.sin(a) * r, q * wd]; });
  k.net(M.EMALJ, fender(0, 0.62, 3.35, 0.026), { m, alb: cream, col: [...cream, 1], two: true }); k.net(M.EMALJ, fender(WB, 0.15, 2.45, 0.026), { m: mf, alb: cream, col: [...cream, 1], two: true });
  // ramen: låg insteg, två rör som svänger ner
  k.net(M.EMALJ, T([[0.483, 0.528, 0], [0.4975, 0.47, 0], [0.512, 0.412, 0]], 0.0165, 2, 9), paint); k.net(M.EMALJ, T([[0.500, 0.442, 0], [0.425, 0.335, 0], [0.32, 0.232, 0], [0.212, 0.176, 0]], 0.0155, 10, 8), paint); k.net(M.EMALJ, T([[0.492, 0.485, 0], [0.405, 0.388, 0], [0.285, 0.305, 0], [0.165, 0.292, 0]], 0.0110, 10, 7), paint); k.net(M.EMALJ, T([[0.216, 0.170, 0], [0.172, 0.30, 0], [0.128, 0.445, 0]], 0.0145, 3, 8), paint);
  k.net(M.EMALJ, { ...svarv([[0, 0.036], [0.021, 0.036], [0.023, 0.032], [0.023, -0.032], [0.021, -0.036], [0, -0.036]], 10) }, { ...paint, m: m.clone().multiply(mat([0.214, 0.174, 0], [Math.PI / 2, 0, 0])) });
  both((s) => { k.net(M.EMALJ, T([[0.205, 0.174, s * 0.018], [0.10, 0.169, s * 0.036], [0, 0.165, s * 0.042]], 0.0082, 5, 6), paint); k.net(M.EMALJ, T([[0.146, 0.392, s * 0.014], [0.08, 0.288, s * 0.036], [0, 0.165, s * 0.042]], 0.0070, 5, 6), paint); k.net(M.EMALJ, T([[0.514, 0.402, s * 0.012], [0.519, 0.388, s * 0.036], [0.545, 0.285, s * 0.041], [WB, R, s * 0.042]], (u) => 0.0100 - 0.003 * u, 9, 6), F(paint));
    k.net(M.METALL, T([[0, R, s * 0.045], [0, R, s * 0.055], [-0.004, 0.128, s * 0.100], [-0.006, 0.060, s * 0.142], [-0.006, 0.058, s * 0.168]], 0.0058, 9, 6), chrome); { const mw = m.clone().multiply(mat([-0.006, 0.0585, s * 0.168], [Math.PI / 2, 0, 0])); k.net(M.GUMMI, svarv([[0.039, 0.0085], [0.047, 0.0105], [0.055, 0.0095], [0.0585, 0.005], [0.0585, -0.005], [0.055, -0.0095], [0.047, -0.0105], [0.039, -0.0085]], 20), { ...rub([0.05, 0.05, 0.05], 0.55), m: mw }); k.net(M.EMALJ, svarv([[0, 0.0135], [0.010, 0.0135], [0.0115, 0.0105], [0.016, 0.0065], [0.032, 0.0055], [0.0365, 0.0090], [0.0395, 0.0088], [0.0395, -0.0088], [0.0365, -0.0090], [0.032, -0.0055], [0.016, -0.0065], [0.0115, -0.0105], [0.010, -0.0135], [0, -0.0135]], 14), { m: mw, alb: cream, col: [...cream, 1] }); }
    // vevar och pedaler, en upp och en ner
    const c = [0.214 + s * 0.062, 0.174 + s * 0.058, s * 0.052]; k.net(M.METALL, T([[0.214, 0.174, s * 0.040], [0.214 + s * 0.012, 0.174 + s * 0.011, s * 0.050], c], 0.0072, 3, 6), chrome); k.rbox(M.GUMMI, [c[0], c[1], s * 0.094], [0.066, 0.020, 0.070], 0.006, { ...rub([0.05, 0.05, 0.05], 0.6), occ: true }); });
  // styrstam, styre, handtag och ringklocka
  k.net(M.METALL, T([[0.486, 0.515, 0], [0.474, 0.562, 0], [0.468, 0.590, 0]], 0.0115, 2, 8), F(chrome)); const hb = (s) => [[0.466, 0.594, 0], [0.466, 0.596, s * 0.030], [0.452, 0.650, s * 0.078], [0.440, 0.678, s * 0.120], [0.418, 0.682, s * 0.170], [0.396, 0.681, s * 0.212]];
  both((s) => { k.net(M.METALL, T(hb(s), 0.0088, 16, 7), F(chrome)); k.net(M.GUMMI, T([[0.424, 0.6817, s * 0.156], [0.412, 0.6816, s * 0.182], [0.3945, 0.681, s * 0.215]], (u) => 0.0142 + (u < 0.06 ? 0.005 : 0), 12, 8), F(rub(cream, 0.6))); });
  k.net(M.METALL, svarv([[0, 0.022], [0.008, 0.0213], [0.0155, 0.018], [0.0205, 0.012], [0.0228, 0.004], [0.0228, 0], [0, 0]], 14), { ...chrome, m: mf.clone().multiply(mat([0.448, 0.668, -0.092], [0, 0, 0.35])) });
  // sadel på sin stolpe
  k.net(M.METALL, T([[0.130, 0.44, 0], [0.121, 0.47, 0], [0.112, 0.502, 0]], 0.0112, 2, 8), chrome);
  k.net(M.GUMMI, nets((x, y, z) => { const X = x - 0.10, w = lerp(0.066, 0.019, smooth((X + 0.075) / 0.15)), Y = y - 0.520 - 0.018 * smooth((-X - 0.03) / 0.07) - 0.006 * smooth((X - 0.06) / 0.04); return sdBox(X, Y, z, 0.112, 0.018, w, 0.0175) - 0.004 * G2(X + 0.06, 0.05) * (Y > 0 ? 1 : 0); }, [-0.05, 0.48, -0.09], [0.24, 0.575, 0.09], 0.0140), rub([0.045, 0.034, 0.030], 0.42));
  // liten röd reflex bak
  k.net(M.EMALJ, svarv([[0, 0.006], [0.014, 0.0055], [0.017, 0.003], [0.017, 0], [0, 0]], 10), { m: m.clone().multiply(mat([-0.176, 0.225, 0], [0, 0, Math.PI / 2 + 0.3])), alb: [0.5, 0.03, 0.02], col: [0.62, 0.02, 0.012, 1], occ: false });
}

// ---- skor. x framåt (häl 0, tå L), z i sidled, y upp. side = 1 höger, −1 vänster ----
// Varje färg är ett eget nät, så att kanten mellan sula, tyg och gummi blir skarp. Snören, kantband och öglor är rör.
export function shoe({ L = 0.16, kind = 'strap', side = 1, body = [0.5, 0.1, 0.08], sole = [0.7, 0.68, 0.62], trim = [0.75, 0.74, 0.7] }, MID, cell = 0.0205) {
  const out2 = (X, Z) => { const z = Z * side; let d = hy(X - 0.135, z) - 0.128; d = smin(d, hy(X - 0.30, z - 0.004) - 0.104, 0.12); d = smin(d, hy(X - 0.50, z - 0.012) - 0.118, 0.14); d = smin(d, hy(X - 0.69, z - 0.006) - 0.158, 0.14); return smin(d, hy(X - 0.825, z + 0.014) - 0.146, 0.12); };
  const boot = kind === 'boot', ty = 0.085, wz = boot ? 1.28 : 1.06, spring = (X) => 0.035 * smooth((X - 0.72) / 0.3) ** 2;
  const H = (X) => (boot ? lerp(0.46, 0.20, smooth((X - 0.26) / 0.5)) : lerp(0.41, 0.150, smooth((X - 0.22) / 0.56)) + 0.026 * G2(X - 0.85, 0.11));
  const top = (X, a) => { const w = 0.135, q = clamp(1 - a / w); return H(X) * Math.pow(Math.max(0, 1 - Math.pow(q, 2.6)), 1 / 2.4); };
  const upper = (X, Y, Z, off) => { const o = out2(X, Z) + 0.012 + off, a = -o, y = Y - ty; if (a <= 0) return hy(o, Math.max(0, y - 0.02)); return Math.max((y + off * 0.8 - top(X, a)) * 0.55, -y - 0.03); };
  const collar = (X) => 0.385 - 0.07 * G2(X - 0.19, 0.08) + 0.13 * smooth((X - 0.23) / 0.11), slant = (X, Y) => X + (Y - 0.3) * 0.55;
  const out = { pos: [], nrm: [], idx: [], col: [], mid: [] }, put = (g, c, rough, m) => { const b = out.pos.length / 3, n = g.pos.length / 3; for (let i = 0; i < g.pos.length; i++) { out.pos.push(g.pos[i]); out.nrm.push(g.nrm[i]); } for (let i = 0; i < n; i++) { if (g.col) out.col.push(g.col[i * 4], g.col[i * 4 + 1], g.col[i * 4 + 2], rough); else out.col.push(c[0], c[1], c[2], rough); out.mid.push(m); } for (let i = 0; i < g.idx.length; i++) out.idx.push(b + g.idx[i]); };
  const skin = (f, lo, hi, h, paint) => nets((x, y, z) => { const X = x / L; return f(X, y / L - spring(X), z / L / wz) * L; }, mul(lo, L), mul(hi, L), h * L, paint);
  const at = (X, Y, Z) => [X * L, (Y + spring(X)) * L, Z * wz * L], band = (pts, r, c, rough, m, o = {}) => put(tube(pts, r * L, { seg: pts.length * 2, ring: 7, ...o }), c, rough, m);
  // slutet varv kring en punkt: sök utåt efter var f byter tecken
  const ring = (f, cx, cz, n, y) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let lo = 0.01, hi = 0.62; for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (f(cx + c * m, cz + s * m) < 0) lo = m; else hi = m; } return at(cx + c * lo, y(cx + c * lo), cz + s * lo); });
  // ovandelens höjd vid X, Z, och punkten där snörningens snedlinje c möter läget Z
  const hgt = (X, Z, off) => ty + top(X, Math.max(0, -(out2(X, Z) + 0.012 - off))) + off * 0.8, eye = (c, Z, off) => { let X = c, Y = 0.3; for (let k = 0; k < 14; k++) { Y = hgt(X, Z, off); X = c - (Y - 0.3) * 0.55; } return [X, Y, Z]; };

  put(skin((X, Y, Z) => { let d = smax(out2(X, Z) - 0.004, Math.abs(Y - 0.044) - 0.044, 0.02); if (X > 0.28 && X < 0.46) d = Math.max(d, -(Y - 0.022 * Math.sin(((X - 0.28) / 0.18) * Math.PI))); return d; }, [-0.04, -0.012, -0.24], [1.03, 0.16, 0.24], cell), sole, boot ? 0.42 : 0.7, MID.gummi);   // sula med klackvalv
  band(ring((X, Z) => out2(X, Z) - 0.0035, 0.46, 0, 64, () => (boot ? 0.088 : 0.066)), boot ? 0.011 : 0.0062, boot ? mul(body, 0.8) : body, 0.5, MID.gummi, { closed: true, seg: 150, ring: 6 });
  if (boot) {
    const leg = (X, Y, Z) => { const lean = 0.215 - 0.02 * (Y - 0.4), ax = 0.205 + 0.035 * smooth((Y - 0.4) / 0.6); return (hy((X - lean) / ax, Z / (ax * 0.80)) - 1) * ax * 0.8; };
    put(skin((X, Y, Z) => { const e = leg(X, Y, Z); let d = smin(upper(X, Y, Z, 0), Math.max(e, Math.abs(Y - 0.55) - 0.41), 0.09); d = smax(d, -Math.max(e + 0.026, 0.30 - Y), 0.012); return d - 0.0035 * G2(Y - 0.30, 0.012) * (X < 0.42 ? 1 : 0) - 0.0025 * G2(Y - 0.42 - 0.35 * X, 0.02) * smooth((X - 0.2) / 0.1); }, [-0.05, 0.02, -0.24], [1.02, 1.03, 0.24], cell, (x, y, z) => { const Y = y / L, e = leg(x / L, Y, z / L / wz); return [...(e < -0.014 && Y > 0.32 ? mul(body, 0.55) : body), 1, 0]; }), body, 0.32, MID.gummi);
    const prof = [[0.004, 0.914], [0.013, 0.916], [0.0165, 0.922], [0.0165, 0.976], [0.013, 0.985], [0.002, 0.988], [-0.024, 0.985], [-0.0300, 0.976], [-0.0300, 0.90]], rad = (a, o, Y) => { let lo = 0.02, hi = 0.4; const c = Math.cos(a), q = Math.sin(a), cx = 0.215 - 0.02 * (Y - 0.4); for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (leg(cx + c * m, Y, q * m) < o) lo = m; else hi = m; } return at(cx + c * lo, Y, q * lo); };
    put(sheet(56, prof.length - 1, (u, v) => { const q = clamp(v) * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(q)), a = prof[i], b = prof[i + 1]; return rad(u * Math.PI * 2, lerp(a[0], b[0], q - i), lerp(a[1], b[1], q - i)); }), trim, 0.4, MID.gummi);
    for (const q of [1, -1]) band([[0.10, 0.93], [0.105, 1.00], [0.14, 1.055], [0.20, 1.075], [0.26, 1.055], [0.295, 1.00], [0.30, 0.93]].map(([X, Y]) => at(X, Y, q * (0.165 + 0.02 * (Y - 0.93)))), 0.011, trim, 0.4, MID.gummi, { seg: 22 });      // öglor att dra i
    return out;
  }
  const dark = (x, y, z) => { const X = x / L; return [...(X < 0.46 && y / L > 0.12 && upper(X, y / L - spring(X), z / L / wz, 0.02) < 0 ? mul(body, 0.35) : body), 1, 0]; };
  put(skin((X, Y, Z) => { let up = upper(X, Y, Z, 0); const inn = Math.max(upper(X, Y, Z, 0.030), ty + 0.035 - Y, X - 0.50); up = smax(up, -inn, 0.014); up = smax(up, Y - collar(X), 0.012); return up; }, [-0.03, 0.03, -0.22], [1.0, 0.56, 0.22], cell, dark), body, 0.8, MID.tyg);       // tyg med öppning och plös
  band(ring((X, Z) => upper(X, collar(X) - 0.008, Z, 0.013), 0.22, 0, 40, (X) => collar(X) - 0.004), 0.0165, mul(body, 0.82), 0.85, MID.tyg, { closed: true, seg: 96, ring: 8 });                                                                       // vadderad kant
  put(skin((X, Y, Z) => smax(upper(X, Y, Z, -0.009), 0.812 - X + 1.5 * Z * Z, 0.008), [0.74, 0.03, -0.22], [1.03, 0.34, 0.22], cell * 0.85), trim, 0.5, MID.gummi);                                                                                  // tåhätta
  put(sheet(20, 12, (u, v) => { const a = u * Math.PI * 2, e = Math.pow(Math.max(0, 1 - Math.pow(clamp(v), 5)), 0.5), Y = lerp(0.33, 0.505, clamp(v)), X = 0.405 - (Y - 0.36) * 0.66 - 0.05 * clamp(v) ** 3 + 0.35 * (Math.cos(a) * 0.082 * e) ** 2 * -1; return at(X + Math.sin(a) * 0.017 * (0.25 + 0.75 * e) * (v < 0.999 ? 1 : 0), Y, Math.cos(a) * 0.082 * e); }), mul(body, 1.12), 0.85, MID.tyg);   // plös
  if (kind === 'strap') {
    const end = (c, sg) => { let lo = 0.03, hi = 0.26; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (eye(c, m * sg, 0.013)[1] > ty + 0.02) lo = m; else hi = m; } return lo * sg; };
    for (const c of [0.450, 0.545]) put(sheet(34, 8, (u, v) => { const k = 2 * clamp(v) - 1, cc = c + k * 0.037 * (1 - 0.1 * (2 * u - 1) ** 2), f = (u - 0.5) * Math.PI, p = eye(cc, end(cc, f < 0 ? -1 : 1) * Math.abs(Math.sin(f)), 0.014 * (1 - Math.abs(k) ** 7) + 0.0045); return at(...p); }, { flip: true }), trim, 0.7, MID.tyg);
    return out;
  }
  // snören i kors, en knut och en rosett som hänger
  const R = 0.0088, rows = 4, cr = (i) => 0.446 + i * 0.042, lace = (a, b, lift) => band(Array.from({ length: 9 }, (_, k) => { const u = k / 8, Z = lerp(a[1], b[1], u), p = eye(lerp(a[0], b[0], u), Z, 0.010 + lift * Math.sin(u * Math.PI)); return at(...p); }), R, trim, 0.85, MID.tyg, { ring: 6 });
  lace([cr(rows - 1), -0.082], [cr(rows - 1), 0.082], 0.002); for (let i = 0; i < rows - 1; i++) { lace([cr(i + 1), -0.080], [cr(i), 0.086], 0.002); lace([cr(i + 1), 0.080], [cr(i), -0.086], 0.016); }
  const K = eye(cr(0) - 0.012, 0, 0.022), rel = (p, lift = 0.012) => { const X = K[0] + p[0], Z = p[2]; return at(X, Math.max(K[1] + p[1], X > 0.40 && Math.abs(Z) < 0.16 ? hgt(X, Z, lift) : 0), Z); };
  band([[-0.012, 0.004, -0.018], [0, 0.010, 0], [-0.008, 0.004, 0.018]].map((p) => rel(p)), 0.0155, trim, 0.85, MID.tyg, { seg: 8, ring: 8 });
  for (const q of [1, -1]) { band([[0, 0.004, 0.006], [-0.020, 0.030, 0.045], [-0.022, 0.018, 0.092], [0.004, -0.030, 0.128], [0.030, -0.062, 0.134], [0.040, -0.040, 0.104], [0.024, 0.004, 0.052], [0.004, 0.004, 0.006]].map(([x, y, z]) => rel([x + (q > 0 ? 0 : 0.008), y * (q > 0 ? 1 : 0.8), z * q])), R, trim, 0.85, MID.tyg, { seg: 40, ring: 6 }); band([[0.004, 0.004, 0.004], [0.040, 0.004, 0.034], [0.085, -0.03, 0.082], [0.115, -0.09, 0.124], [0.125, -0.15, 0.140]].map(([x, y, z]) => rel([x, y, z * q])), R, trim, 0.85, MID.tyg, { seg: 22, ring: 6 }); }
  return out;
}
export { sdBox, sdCap, G2 };
