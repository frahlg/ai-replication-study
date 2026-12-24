// Former. Allt som står stilla samlas i en enda geometri (ett ritanrop). Plus svarv, rör, bräda och ett litet
// SDF-verktyg (surface nets) för organiska former som lejontassar.
import * as THREE from 'three';

export class Heap {
  constructor() { this.parts = []; this.nv = 0; this.ni = 0; }
  // g: { p, n, i } eller BufferGeometry. mat: material-nummer. M: matris
  add(g, mat, M = null) {
    let p = g.p, n = g.n, i = g.i;
    if (g.attributes) { p = Float32Array.from(g.attributes.position.array); n = Float32Array.from(g.attributes.normal.array); i = g.index ? Array.from(g.index.array) : Array.from({ length: p.length / 3 }, (_, k) => k); }
    else { p = Float32Array.from(p); n = Float32Array.from(n); }
    if (M) { const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(M), flip = M.determinant() < 0; for (let k = 0; k < p.length; k += 3) { v.set(p[k], p[k + 1], p[k + 2]).applyMatrix4(M).toArray(p, k); v.set(n[k], n[k + 1], n[k + 2]).applyMatrix3(nm).normalize().toArray(n, k); } if (flip) { i = Array.from(i); for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; } }
    const at = this.nv; this.parts.push({ p, n, i, mat, at }); this.nv += p.length / 3; this.ni += i.length; return at;
  }
  build() {
    const P = new Float32Array(this.nv * 3), N = new Float32Array(this.nv * 3), M = new Float32Array(this.nv), I = new Uint32Array(this.ni); let q = 0;
    for (const s of this.parts) { P.set(s.p, s.at * 3); N.set(s.n, s.at * 3); M.fill(s.mat, s.at, s.at + s.p.length / 3); for (let k = 0; k < s.i.length; k++) I[q++] = s.i[k] + s.at; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('mat', new THREE.BufferAttribute(M, 1)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
  }
}

// Svarvad form kring y. secs: lista av mjuka avsnitt, varje avsnitt [[r, y], …] nedifrån och upp (då pekar ytan utåt). Skarp kant mellan avsnitten. down vänder ett avsnitt som är skrivet uppifrån.
export const down = (secs) => secs.map((s) => [...s].reverse()).reverse();
export function lathe(secs, segs = 32) {
  const p = [], n = [], i = [], uv = []; let at = 0;
  for (const S of secs) {
    const m = S.length, nr = S.map((_, k) => { const a = S[Math.max(0, k - 1)], b = S[Math.min(m - 1, k + 1)]; let x = b[1] - a[1], y = -(b[0] - a[0]); const l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    let len = 0; for (let k = 0; k < m; k++) { if (k) len += Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1]); for (let j = 0; j <= segs; j++) { const a = (j / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); p.push(S[k][0] * c, S[k][1], S[k][0] * s); n.push(nr[k][0] * c, nr[k][1], nr[k][0] * s); uv.push(j / segs, S[k][1]); } }
    for (let k = 0; k < m - 1; k++) for (let j = 0; j < segs; j++) { const a = at + k * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1; i.push(a, c, b, b, c, d); }
    at += m * (segs + 1);
  }
  return { p, n, i, uv };
}

// Rör längs en kurva (punkter), med radie som tal eller funktion av 0..1
export function tube(pts, rad, segs = 14, caps = true) {
  const p = [], n = [], i = [], V = pts.map((q) => (q.isVector3 ? q.clone() : new THREE.Vector3(...q))), m = V.length, R = typeof rad === 'function' ? rad : () => rad;
  const T = V.map((_, k) => V[Math.min(m - 1, k + 1)].clone().sub(V[Math.max(0, k - 1)]).normalize()); let u = new THREE.Vector3(Math.abs(T[0].y) > 0.9 ? 1 : 0, Math.abs(T[0].y) > 0.9 ? 0 : 1, 0); u.sub(T[0].clone().multiplyScalar(u.dot(T[0]))).normalize();
  for (let k = 0; k < m; k++) { u.sub(T[k].clone().multiplyScalar(u.dot(T[k]))).normalize(); const v = T[k].clone().cross(u), r = R(k / (m - 1)); for (let j = 0; j <= segs; j++) { const a = (j / segs) * Math.PI * 2, x = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); p.push(V[k].x + x.x * r, V[k].y + x.y * r, V[k].z + x.z * r); n.push(x.x, x.y, x.z); } }
  for (let k = 0; k < m - 1; k++) for (let j = 0; j < segs; j++) { const a = k * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1; i.push(a, b, c, b, d, c); }
  if (caps) for (const e of [0, m - 1]) { const o = p.length / 3, s = e ? 1 : -1; p.push(V[e].x, V[e].y, V[e].z); n.push(T[e].x * s, T[e].y * s, T[e].z * s); for (let j = 0; j <= segs; j++) { const q = (e * (segs + 1) + j) * 3; p.push(p[q], p[q + 1], p[q + 2]); n.push(T[e].x * s, T[e].y * s, T[e].z * s); } for (let j = 0; j < segs; j++) e ? i.push(o, o + 1 + j, o + 2 + j) : i.push(o, o + 2 + j, o + 1 + j); }
  return { p, n, i };
}
// mjuk kurva genom punkter
export const curve = (pts, k = 48) => new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), false, 'centripetal').getSpacedPoints(k);

// Bräda med rundade kanter och fint rutnät (ljuset bakas per hörn, så ytan behöver många). Rundningen får n steg på var sida om hörnets mitt, så att den inte blir en fas
export function board(w, h, d, r, step = 0.012, n = 3) {
  const ax = (L) => { const m = Math.max(1, Math.ceil((L - 2 * r) / step)), a = []; for (let k = 0; k <= n; k++) a.push(-L / 2 + r - r * Math.tan((Math.PI / 4) * (1 - k / n))); for (let k = 1; k < m; k++) a.push(-L / 2 + r + ((L - 2 * r) * k) / m); for (let k = 0; k <= n; k++) a.push(L / 2 - r + r * Math.tan(((Math.PI / 4) * k) / n)); return a; }, X = ax(w), Y = ax(h), Z = ax(d), at = (A, L, q) => A[Math.round((q / L + 0.5) * (A.length - 1))];
  const g = new THREE.BoxGeometry(w, h, d, X.length - 1, Y.length - 1, Z.length - 1), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let k = 0; k < P.count; k++) { v.set(at(X, w, P.getX(k)), at(Y, h, P.getY(k)), at(Z, d, P.getZ(k))); c.set(THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r), THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r), THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r)); const q = v.clone().sub(c); if (q.lengthSq() > 1e-12) { q.normalize(); v.copy(c).addScaledVector(q, r); N.setXYZ(k, q.x, q.y, q.z); } P.setXYZ(k, v.x, v.y, v.z); }
  return g;
}

export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const cone = (x, y, z, a, b, ra, rb) => { const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]; const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h); };
export const ell = (x, y, z, r) => { const a = Math.hypot(x / r[0], y / r[1], z / r[2]), b = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2])); return (a * (a - 1)) / (b || 1e-9); };

// Ytan f = 0 som trianglar (naiva surface nets, hörnen dras in till ytan med Newton)
export function meshSDF(f, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, v = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), p = [], n = [], I = [];
  const at = (i, j, k) => (k * ny + j) * nx + i; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], e = h * 0.35;
  const grad = (x, y, z) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let s = 0, c = 0, X = 0, Y = 0, Z = 0; const q = C.map((o) => v[at(i + o[0], j + o[1], k + o[2])]); for (let m = 0; m < 8; m++) if (q[m] < 0) s |= 1 << m; if (s === 0 || s === 255) continue;
    for (const [a, b] of E) { if (q[a] < 0 === q[b] < 0) continue; const u = q[a] / (q[a] - q[b]); X += C[a][0] + (C[b][0] - C[a][0]) * u; Y += C[a][1] + (C[b][1] - C[a][1]) * u; Z += C[a][2] + (C[b][2] - C[a][2]) * u; c++; }
    let x = lo[0] + (i + X / c) * h, y = lo[1] + (j + Y / c) * h, z = lo[2] + (k + Z / c) * h, g = grad(x, y, z); for (let m = 0; m < 2; m++) { const d = Math.max(-h, Math.min(h, f(x, y, z))) * 0.9; x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } g = grad(x, y, z); id[at(i, j, k)] = p.length / 3; p.push(x, y, z); n.push(...g);
  }
  const quad = (a, b, c, d, s) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; s ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const a = v[at(i, j, k)] < 0;
    if (a !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], a);
    if (a !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], a);
    if (a !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], a); }
  return { p, n, i: I };
}
