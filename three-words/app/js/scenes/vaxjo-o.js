// Ön, flaggorna, lyktorna och Birkas lampor i "vaxjo". Allt på ön är byggt i millimeter och står i en grupp som skalas till meter.
import * as THREE from 'three';
import { clamp, lerp, rng, TAU } from '../engine/math.js';
import { drawTexture } from '../lib/studio.js';
import { HUVUD, RUM, OLET, SOL, V } from './vaxjo-ljus.js';
import { LJUSA } from './vaxjo-skum.js';
import { SM } from './vaxjo-glas.js';

// ---------- liten byggsats: ytor med färg och sort ----------
class Bygg {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  v(p, n, c, k = 0) { this.p.push(...p); this.n.push(...n); this.c.push(...c); this.k.push(k); return this.p.length / 3 - 1; }
  fyr(a, b, c, d, f, k = 0) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, m = n.map((x) => x / l), i = [a, b, c, d].map((p) => this.v(p, m, f, k)); this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); }
  // låda: mitt, halva mått, vridning kring y
  lada(m, h, a, f, k = 0) { const c = Math.cos(a), s = Math.sin(a), P = (x, y, z) => [m[0] + x * h[0] * c + z * h[2] * s, m[1] + y * h[1], m[2] - x * h[0] * s + z * h[2] * c]; for (const [q] of [[[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]], [[[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]], [[[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]]) this.fyr(...q.map((x) => P(...x)), f, k); }
  ror(a, b, r0, r1, f, k = 0, seg = 8) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = d.clone().cross(u), s0 = this.p.length / 3; for (let j = 0; j < 2; j++) for (let i = 0; i <= seg; i++) { const t = (i / seg) * TAU, n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)), c = j ? b : a, r = j ? r1 : r0; this.v([c[0] + n.x * r, c[1] + n.y * r, c[2] + n.z * r], [n.x, n.y, n.z], f, k); } for (let i = 0; i < seg; i++) { const q = s0 + i, z = q + seg + 1; this.i.push(q, q + 1, z, q + 1, z + 1, z); } }
  geo() { const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('aC', F(this.c, 3)); g.setAttribute('aK', F(this.k, 1)); g.setIndex(this.i); return g; }
}
// sort: 0 slätt, 1 häll, 2 rödfärgad panel, 3 papptak, 4 bryggplank, 5 barr, 6 fönster, 7 bark, 8 vitmålat
export function sakMat(U, extra = {}) {
  return SM({ uniforms: { ...U, uVag: V(new THREE.Vector4()), uTand: V(1), ...extra }, side: THREE.DoubleSide, vertexShader: /* glsl */`in vec3 aC; in float aK; out vec3 vW, vN, vL, vC; flat out int vK; uniform vec4 uVag; void main(){ vec3 p = position, n = normal;
      #ifdef USE_INSTANCING
        p = (instanceMatrix*vec4(p, 1.)).xyz; n = mat3(instanceMatrix)*n;
      #endif
      vK = int(aK + .5); if(vK == 5 || vK == 7){ float h = max(p.y - 2., 0.); p.x += h*h*uVag.x; p.z += h*h*uVag.y; }
      vL = p; vC = aC; vN = normalize(mat3(modelMatrix)*n); vec4 w = modelMatrix*vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`${HUVUD}${RUM}${OLET}${LJUSA} in vec3 vW, vN, vL, vC; flat in int vK; out vec4 o; uniform float uTand;
    void main(){ vec3 V = normalize(vW - cameraPosition), n = normalize(vN); if(dot(n, V) > 0.) n = -n; vec3 a = vC, e = vec3(0.); float ru = 30., sp = .02, wr = .08; vec3 b = texture(uBr, vL.xz*.09).rgb, b2 = texture(uBr, vL.zx*.37 + vL.y*.2).rgb; float blot = 0.;
      if(vK == 1){ float k = texture(uBr, vL.xz*.031 + .2).r; a = mix(vec3(.150, .112, .098), vec3(.255, .188, .162), b.g)*(.70 + .60*b2.r); a = mix(a, vec3(.36, .32, .29), smoothstep(.62, .78, b2.b)*.40); a *= mix(1., .42, smoothstep(.70, .82, b2.g*.6 + b.b*.5)); float mo = smoothstep(.95, 1.55, vL.y)*smoothstep(.36, .60, k + .25*b2.g)*smoothstep(.55, .85, n.y); a = mix(a, vec3(.085, .105, .030)*(.6 + .9*b2.b), mo); blot = smoothstep(.75, .15, vL.y); a *= mix(1., .38, blot); sp = mix(.02, .05, blot); ru = mix(18., 90., blot); n = normalize(n + (vec3(b2.r, 0., b2.g) - vec3(.5, 0., .5))*.55*(1. - blot*.6)); }
      else if(vK == 2){ float s = dot(vL, vec3(.9, 0., .9)*2.35), l = abs(fract(s) - .5); a *= (.76 + .30*b2.b)*mix(.45, 1., smoothstep(.05, .13, l)); wr = .02; }
      else if(vK == 3){ a *= .7 + .6*b2.g; sp = .05; ru = 22.; }
      else if(vK == 4){ a *= .65 + .6*texture(uBr, vec2(vL.x*.21 + floor(vL.z*2.6)*.37, vL.z*.02)).b; }
      else if(vK == 5){ wr = .55; a *= .7 + .55*b2.r; }
      else if(vK == 7){ a = mix(vec3(.14, .10, .075), vec3(.44, .20, .085), smoothstep(3.5, 6.5, vL.y))*(.65 + .6*b2.g); }
      else if(vK == 6){ e = vec3(1., .50, .15)*2.6*uTand*(.75 + .4*b2.r); }
      vec3 c = a*(belyst(vW, n, wr) + uE*uSp*vec3(.30, .235, .15)*(.55 - .45*n.y)*exp(-max(vL.y, 0.)*.11)); vec3 r = reflect(V, n); float F = sp + (1. - sp)*.5*pow(1. - sat(-dot(V, n)), 5.); c += uE*uSp*skugg(vW, n)*pow(sat(dot(r, L)), ru)*(ru + 8.)*.04*F*3. + omgiv(r)*F*1.4; if(vK == 5) c += a*uE*uSp*pow(sat(dot(V, L)), 5.)*.9*skugg(vW, n); o = vec4(dimpa(c + e, 1./gl_FragCoord.w), 1.); }` });
}

// ---------- hällarna ----------
const HALL = [[0, 0, 7.6, 5.0, 2.05, 0.1], [-4.4, 0.9, 4.3, 3.3, 1.55, -0.3], [4.3, 0.6, 3.9, 2.9, 1.35, 0.35], [-0.8, -2.8, 5.2, 2.9, 2.35, -0.1], [1.6, 3.1, 3.0, 2.2, 0.95, 0.2], [-7.4, 3.0, 1.7, 1.2, 0.55, 0.5]];
const vb = (x, z) => Math.sin(x * 1.3 + 2 * Math.sin(z * 0.7)) * 0.10 + Math.sin(z * 1.9 + 1.4 * Math.sin(x * 0.9)) * 0.08;
export function hallH(x, z) { let h = -1.6; for (const [cx, cz, a, b, H, v] of HALL) { const dx = x - cx, dz = z - cz, c = Math.cos(v), s = Math.sin(v), d = Math.hypot((dx * c + dz * s) / a, (-dx * s + dz * c) / b), y = H * (d < 1 ? Math.pow(1 - d * d, 0.62) : -(d - 1) * 2.4); const k = 0.28, m = clamp(0.5 + 0.5 * (y - h) / k); h = lerp(h, y, m) + k * m * (1 - m); } const sp = Math.abs(((x * 0.32 + z * 0.13 + 40.3) % 1) - 0.5), sq = Math.abs(((x * -0.11 + z * 0.36 + 40.1) % 1) - 0.5); return h + vb(x, z) - 0.26 * Math.exp(-((sp / 0.035) ** 2)) - 0.20 * Math.exp(-((sq / 0.03) ** 2)); }
export const TALL = [[-4.7, -1.5, 8.2, 1], [-2.5, -2.9, 9.8, 2], [0.4, -3.3, 7.9, 3], [3.3, -1.9, 9.0, 4], [5.5, -0.5, 6.2, 5], [-6.4, 0.6, 5.6, 6]];
export const BRYGGA = { a: [1.35, 4.0], b: [2.42, 9.15], y: 1.05, w: 0.70 };

export class Oe {
  constructor(ctx, U, q) {
    const low = q === 'low', R = rng(12), B = new Bygg(), g = (this.group = new THREE.Group()); g.scale.setScalar(0.001); this.U = U;
    // häll
    const A = low ? 90 : 170, D = low ? 28 : 52, s0 = 0; for (let j = 0; j <= D; j++) for (let i = 0; i < A; i++) { const t = (i / A) * TAU, r = Math.pow(j / D, 0.85) * 9.6, x = Math.cos(t) * r, z = Math.sin(t) * r * 0.76, e = 0.06, h = hallH(x, z), dx = (hallH(x + e, z) - hallH(x - e, z)) / (2 * e), dz = (hallH(x, z + e) - hallH(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); B.v([x, h, z], [-dx / l, 1 / l, -dz / l], [0.45, 0.38, 0.34], 1); } for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) { const a = s0 + j * A + i, b = s0 + j * A + ((i + 1) % A), c = a + A, d = b + A; B.i.push(a, b, c, b, d, c); }
    // boden: röd panel, vita knutar, papptak, tända fönster
    const bx = 1.15, bz = 0.75, va = -0.20, by = hallH(bx, bz) - 0.05, ca = Math.cos(va), sa = Math.sin(va), W = 1.75, Dp = 1.2, H = 1.75, P = (x, y, z) => [bx + x * ca + z * sa, by + y, bz - x * sa + z * ca], ROD = [0.30, 0.040, 0.022], VIT = [0.78, 0.74, 0.66], TAK = [0.055, 0.050, 0.050], T = 0.95;
    B.lada([bx, by - 0.12, bz], [W + 0.05, 0.22, Dp + 0.05], va, [0.30, 0.27, 0.25], 0);
    B.fyr(P(-W, 0, Dp), P(W, 0, Dp), P(W, H, Dp), P(-W, H, Dp), ROD, 2); B.fyr(P(W, 0, -Dp), P(-W, 0, -Dp), P(-W, H, -Dp), P(W, H, -Dp), ROD, 2);
    for (const s of [1, -1]) { B.fyr(P(s * W, 0, s * Dp), P(s * W, 0, -s * Dp), P(s * W, H, -s * Dp), P(s * W, H, s * Dp), ROD, 2); const i = [P(s * W, H, Dp), P(s * W, H, -Dp), P(s * W, H + T, 0)].map((p) => B.v(p, [s * ca, 0, -s * sa], ROD, 2)); B.i.push(...i); }
    for (const s of [1, -1]) { const o = 0.24, a = P(-W - 0.22, H - 0.13, s * (Dp + o)), b = P(W + 0.22, H - 0.13, s * (Dp + o)), c = P(W + 0.22, H + T + 0.06, 0), d = P(-W - 0.22, H + T + 0.06, 0); B.fyr(a, b, c, d, TAK, 3); B.fyr([a[0], a[1] - 0.09, a[2]], [b[0], b[1] - 0.09, b[2]], b, a, VIT, 8); for (const [u, v] of [[a, d], [b, c]]) B.ror(u, v, 0.055, 0.055, VIT, 8, 4); }
    for (const [x, z] of [[-W, Dp], [W, Dp], [-W, -Dp], [W, -Dp]]) B.lada([...P(x, H / 2, z)], [0.10, H / 2, 0.10], va, VIT, 8);
    const ruta = (x, y, w, h) => { B.lada(P(x, y, Dp + 0.01), [w + 0.09, h + 0.09, 0.03], va, VIT, 8); B.fyr(P(x - w, y - h, Dp + 0.05), P(x + w, y - h, Dp + 0.05), P(x + w, y + h, Dp + 0.05), P(x - w, y + h, Dp + 0.05), [1, 0.5, 0.15], 6); B.lada(P(x, y, Dp + 0.055), [0.025, h, 0.012], va, VIT, 8); B.lada(P(x, y, Dp + 0.055), [w, 0.022, 0.012], va, VIT, 8); }; ruta(-0.95, 1.0, 0.30, 0.33); ruta(1.02, 1.0, 0.26, 0.33); B.lada(P(0.10, 0.70, Dp + 0.01), [0.36, 0.72, 0.03], va, [0.10, 0.13, 0.09], 0); B.lada(P(0.10, 1.45, Dp + 0.012), [0.42, 0.05, 0.035], va, VIT, 8);
    // bryggan
    const { a, b, y, w } = BRYGGA, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, vr = Math.atan2(dx, dz), nP = Math.round(L / 0.27); for (let i = 0; i < nP; i++) { const u = (i + 0.5) / nP * L, k = 0.36 + 0.22 * R(); B.lada([a[0] + dx * u, y + 0.02 * (R() - 0.5), a[1] + dz * u], [w + 0.05 * R(), 0.045, 0.115], vr + (R() - 0.5) * 0.03, [k * 0.92, k * 0.72, k * 0.50], 4); }
    for (const s of [-1, 1]) { B.lada([(a[0] + b[0]) / 2 + dz * s * w * 0.8, y - 0.11, (a[1] + b[1]) / 2 - dx * s * w * 0.8], [0.06, 0.07, L / 2], vr, [0.20, 0.14, 0.09], 4); for (const u of [0.35, 0.68, 0.99]) { const X = lerp(a[0], b[0], u) + dz * s * (w + 0.02), Z = lerp(a[1], b[1], u) - dx * s * (w + 0.02), hi = u > 0.9 ? 2.9 : y + 0.28; B.ror([X, -1.2, Z], [X, hi, Z], 0.085, 0.075, [0.22, 0.155, 0.10], 4); } }
    // tallar: krokiga stammar, kronor av barrtofsar
    const tofs = []; for (const [x, z, h, f] of TALL) { const Rt = rng(f * 31), y0 = hallH(x, z) - 0.2; let p = [x, y0, z]; const lx = (Rt() - 0.5) * 0.9, lz = (Rt() - 0.5) * 0.6, topp = [], N = 9; for (let i = 1; i <= N; i++) { const u = i / N, q = [x + lx * u * u + 0.12 * Math.sin(u * 5 + f), y0 + (h - y0) * u, z + lz * u * u + 0.10 * Math.cos(u * 4 + f)]; B.ror(p, q, 0.17 * (1 - 0.72 * (i - 1) / N) * (h / 9), 0.17 * (1 - 0.72 * i / N) * (h / 9), [0.3, 0.17, 0.09], 7, 6); p = q; topp.push(q); }
      const kl = low ? 6 : 9; for (let c = 0; c < kl; c++) { const u = c === 0 ? 1 : 0.58 + 0.40 * Rt(), q = topp[Math.min(N - 1, Math.round(u * N) - 1)], an = c * 2.4 + Rt(), rr = c === 0 ? 0 : (0.55 + 0.95 * Rt()) * (1.25 - 0.55 * u) * h / 9, m = [q[0] + Math.cos(an) * rr, q[1] + 0.10 + 0.25 * Rt(), q[2] + Math.sin(an) * rr * 0.9]; if (c) B.ror([q[0], q[1] - 0.25, q[2]], m, 0.05, 0.02, [0.3, 0.17, 0.09], 7, 4); const s = (0.62 + 0.40 * Rt()) * h / 9 * (c === 0 ? 0.95 : 1); for (let i = 0; i < (low ? 26 : 70); i++) { const t = Rt() * TAU, v = Rt() * 2 - 1, k = Math.pow(Rt(), 0.45), r = Math.sqrt(1 - v * v) * k; tofs.push([m[0] + Math.cos(t) * r * s * 1.25, m[1] + v * k * s * 0.56, m[2] + Math.sin(t) * r * s * 1.15, 0.26 + 0.20 * Rt(), Rt(), Math.cos(t) * r, v * k * 0.6 + 0.35, Math.sin(t) * r]); } } }
    this.kropp = new THREE.Mesh(B.geo(), (this.mat = sakMat(U))); g.add(this.kropp);
    // en tofs: sju spetsiga barrknippen
    const t = new Bygg(); for (let i = 0; i < 7; i++) { const a = i * 2.4, v = 0.15 + 0.75 * (i / 6), c = Math.cos(a) * Math.sqrt(1 - v * v * 0.8), s = Math.sin(a) * Math.sqrt(1 - v * v * 0.8), w = 0.20, d = [c, v, s], n = [c * 0.6, 0.8, s * 0.6], i0 = [t.v([-s * w * 0.4, 0, c * w * 0.4], n, [1, 1, 1], 5), t.v([d[0] * 0.55 - s * w, d[1] * 0.55, d[2] * 0.55 + c * w], n, [1, 1, 1], 5), t.v(d, n, [1, 1, 1], 5), t.v([d[0] * 0.55 + s * w, d[1] * 0.55, d[2] * 0.55 - c * w], n, [1, 1, 1], 5)]; t.i.push(i0[0], i0[1], i0[2], i0[0], i0[2], i0[3]); }
    const tg = t.geo(), ic = tg.attributes.aC; for (let i = 0; i < ic.count; i++) ic.setXYZ(i, 0.075, 0.115, 0.042); this.barr = new THREE.InstancedMesh(tg, this.mat, tofs.length); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), O = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(); tofs.forEach((o, i) => { N.set(o[5], o[6], o[7]).normalize(); Q.setFromUnitVectors(UP, N).multiply(new THREE.Quaternion().setFromAxisAngle(UP, o[4] * 6.3)); M.compose(O.set(o[0], o[1], o[2]), Q, S.setScalar(o[3])); this.barr.setMatrixAt(i, M); }); g.add(this.barr);
    // slingan: från tall till tall och ut till bryggans stolpar
    const topp = (i, k = 0.80) => [TALL[i][0], TALL[i][2] * k, TALL[i][1]], st = (s) => { const X = b[0] + dz * s * w, Z = b[1] - dx * s * w; return [X, 2.8, Z]; }, SL = [[topp(0, 0.70), [bx - W, by + H + 0.75, bz + 0.6], 3], [topp(3, 0.72), st(-1), 6], [[bx - W + 0.4, by + H + 0.7, bz + 0.9], st(1), 5]]; this.lykt = []; const kab = new Bygg();
    for (const [p, q, n] of SL) { const sag = 0.55 + 0.10 * Math.hypot(q[0] - p[0], q[2] - p[2]), pt = (u) => [lerp(p[0], q[0], u), lerp(p[1], q[1], u) - sag * 4 * u * (1 - u) * 0.62, lerp(p[2], q[2], u)]; for (let i = 0; i < 18; i++) kab.ror(pt(i / 18), pt((i + 1) / 18), 0.022, 0.022, [0.03, 0.028, 0.026], 0, 4); for (let i = 0; i < n; i++) this.lykt.push([...pt((i + 0.6) / (n + 0.2)), R()]); } this.kabel = new THREE.Mesh(kab.geo(), this.mat); g.add(this.kabel);
    for (const m of [this.kropp, this.barr, this.kabel]) { m.frustumCulled = false; m.layers.enable(1); m.layers.enable(2); }
  }
}

// ---------- ljuspunkter: lyktor på ön och Birkas lampor. Skarpa i fokus, stora mjuka cirklar utanför ----------
const PUNKT = /* glsl */`uniform float uFok, uAp, uAsp, uHoj; out vec2 q; out vec3 c; out float k;
  void punkt(vec3 w, float r, vec3 f, float e, float golv){ vec4 v = viewMatrix*vec4(w, 1.); float z = max(-v.z, 1e-4), r0 = max(r*projectionMatrix[1][1]/z, 1.3/uHoj), g0 = min(1., sq0(r*projectionMatrix[1][1]/z*uHoj/1.3)), co = abs(1./uFok - 1./z)*uAp, R = r0 + co; k = clamp((co/r0 - .35)*.7, 0., 1.); float g = mix(4.6, 1.16, k); q = position.xy*g; vec4 p = projectionMatrix*v; p.xy += position.xy*g*R*vec2(1./uAsp, 1.)*p.w; { vec4 f = projectionMatrix*(v + vec4(0., 0., 2.4*r, 0.)); p.z = f.z/f.w*p.w; } gl_Position = p; c = f*mix(e*g0, max(e*g0*r0*r0/(R*R)*1.6, golv*min(e, 1.)), k); }`.replace('void punkt', 'float sq0(float x){ return x*x; }\n  void punkt');
const PFRAG = /* glsl */`${HUVUD} in vec2 q; in vec3 c; in float k; out vec4 o; void main(){ float r = length(q); float s = smoothstep(1.06, .80, r)*(.72 + .28*sqrt(max(0., 1. - r*r)))*(.86 + .14*abs(sin(q.y*9.))) + .050*exp(-r*1.25)*smoothstep(4.6, 1.6, r), d = smoothstep(1.03, .92, r)*(.78 + .32*smoothstep(.5, .97, r)); o = vec4(c*mix(s, d, k), 0.); }`;
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const kvad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; return g; };
export function lyktor(oe) {
  const n = oe.lykt.length, g = kvad(n); g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(oe.lykt.flat()), 4)); g.setAttribute('iE', new THREE.InstancedBufferAttribute((oe.sken = new Float32Array(n * 4)), 4)); const u = { uFok: V(1), uAp: V(0), uAsp: V(1.78), uHoj: V(1080) };
  const m = new THREE.Mesh(g, SM({ uniforms: u, ...ADD, vertexShader: `in vec4 iP, iE; ${PUNKT} void main(){ vec3 w = (modelMatrix*vec4(iP.xyz + vec3(iE.x, -.36, iE.y), 1.)).xyz; vec3 f = iP.w < .3 ? vec3(1., .40, .12) : iP.w < .62 ? vec3(1., .55, .20) : vec3(1., .66, .32); punkt(w, .00027, f, iE.z, .10); if(iE.z < .001) gl_Position = vec4(2., 2., 2., 1.); }`, fragmentShader: PFRAG })); m.frustumCulled = false; m.renderOrder = 7; m.userData.u = u; oe.group.add(m); return m;
}
export function skeppslampor(ship) {
  const src = ship.lampor.geometry, g = kvad(src.instanceCount); g.setAttribute('iP', src.attributes.iP); g.setAttribute('iC', src.attributes.iC); const u = { uFok: V(1), uAp: V(0), uAsp: V(1.78), uHoj: V(1080), uK: V(1) };
  const m = new THREE.Mesh(g, SM({ uniforms: u, ...ADD, vertexShader: `in vec4 iP, iC; uniform float uK; ${PUNKT} void main(){ vec3 w = (modelMatrix*vec4(iP.xyz, 1.)).xyz; punkt(w, iP.w*length(modelMatrix[0].xyz)*1.4, iC.rgb*vec3(1., .74, .42), min(abs(iC.a), 9.)*uK, 0.); }`, fragmentShader: PFRAG })); m.frustumCulled = false; m.renderOrder = 7; m.layers.enable(1); m.userData.u = u; ship.group.add(m); return m;
}

// Birka som enkla lådor, i meter: räcker för hennes skugga och är fyrtio gånger lättare att rita
export function skuggSkepp() {
  const B = new Bygg(), c = [0, 0, 0], P = [[-88, 13], [58, 14], [76, 9], [88, 1]]; B.lada([-8, 21, 0], [70, 8.5, 14.2], 0, c); B.lada([-40, 34, 0], [9, 8, 6], 0, c); B.lada([-88, 6, 0], [0.5, 8, 13], 0, c);
  for (let i = 0; i < 3; i++) { const [a, w] = P[i], [b, v] = P[i + 1]; B.fyr([a, -2, w], [b, -2, v], [b, 14, v], [a, 14, w], c); B.fyr([b, -2, -v], [a, -2, -w], [a, 14, -w], [b, 14, -v], c); B.fyr([a, 14, w], [b, 14, v], [b, 14, -v], [a, 14, -w], c); }
  const m = new THREE.Mesh(B.geo(), new THREE.MeshBasicMaterial()); m.layers.set(2); m.frustumCulled = false; return m;
}

// ---------- flaggorna: kräm papper på en tandpetare ----------
export function flagga(ctx, U, text, at = 1) {
  const g = new THREE.Group(), B = new Bygg(), H = 0.0225, W = 0.0145, F = 0.0088; B.ror([0, -0.006, 0], [0, H, 0], 0.00050, 0.00048, [0.72, 0.55, 0.34], 0, 12); B.ror([0, H, 0], [0, H + 0.0022, 0], 0.00048, 0.00008, [0.72, 0.55, 0.34], 0, 12);
  const tex = drawTexture(1024, 622, (c, w, h) => { c.fillStyle = '#f3e8cf'; c.fillRect(0, 0, w, h); let s = 5; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; for (let i = 0; i < 900; i++) { c.strokeStyle = `rgba(${R() < 0.5 ? '120,90,50' : '255,252,240'},${0.05 + 0.08 * R()})`; c.lineWidth = 0.6 + R() * 1.4; const x = R() * w, y = R() * h, a = R() * 6.3, l = 8 + 30 * R(); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.7) * l * 1.6, y + Math.sin(a + 0.7) * l * 1.6); c.stroke(); } c.fillStyle = '#1d1a17'; c.textAlign = 'center'; c.textBaseline = 'middle'; let z = 260; do { c.font = `600 ${z}px Barlow`; z -= 6; } while (c.measureText(text).width > w * 0.82); c.fillText(text, w * (0.5 + 0.025 * at), h * 0.525); });
  const N = 26, M = 10, P = [], uv = [], I = []; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const u = i / N; P.push((at > 0 ? u : u - 1) * W * 0.985, H - 0.0006 - (1 - j / M) * F + 0.0002 * Math.sin(u * 3 + 1), 0.0009 * Math.sin((at > 0 ? u : 1 - u) * 4.4 + 0.3) * (at > 0 ? u : 1 - u) + 0.0010 * (at > 0 ? u * u : (1 - u) * (1 - u))); uv.push(u, j / M); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; I.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); fg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); fg.setIndex(I); fg.computeVertexNormals();
  const m = new THREE.Mesh(fg, SM({ uniforms: { ...U, m: V(tex), uLag: V(0) }, side: THREE.DoubleSide, vertexShader: `out vec3 vW, vN; out vec2 vU; void main(){ vec3 p = position; vU = uv; vN = mat3(modelMatrix)*normal; vec4 w = modelMatrix*vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`, fragmentShader: /* glsl */`${HUVUD}${RUM}${OLET}${LJUSA} uniform sampler2D m; uniform float uLag; in vec3 vW, vN; in vec2 vU; out vec4 o; void main(){ vec3 V = normalize(vW - cameraPosition), n = normalize(vN); vec2 u = vU; if(dot(n, V) > 0.){ n = -n; } vec3 t = texture(m, u).rgb; float su = log2(1. + osk(1./gl_FragCoord.w)*uLag); if(su > .2){ t = vec3(0.); for(int i = 0; i < 9; i++) t += texture(m, u + (vec2(i%3, i/3) - 1.)*vec2(1., 1.65)*.0034*exp2(su), su - .4).rgb/9.; }   // uLag: suddar texten när bilden saknar oskärpa (låg kvalitet)
    float s = skugg(vW, L*4.); vec3 l = belyst(vW, n, .10) + uE*uSp*s*(.12 + sat(-dot(n, L)))*vec3(.60, .52, .36); float kant = min(min(vU.x, 1. - vU.x)*1.65, min(vU.y, 1. - vU.y)); o = vec4(t*l*mix(.86, 1., smoothstep(0., .03, kant)), 1.); }` })); m.frustumCulled = false; const st = new THREE.Mesh(B.geo(), sakMat(U)); st.frustumCulled = false; g.add(st, m); st.layers.enable(1); st.layers.enable(2); g.userData.duk = m; return g;
}

// ---------- strålkastarens skugga på det lilla i glaset: en djupkarta över ölets yta ----------
export class Skuggkarta {
  constructor(N) { this.rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true }); const d = (this.rt.depthTexture = new THREE.DepthTexture(N, N, THREE.UnsignedIntType)); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; const c = (this.cam = new THREE.OrthographicCamera(-0.046, 0.046, 0.046, -0.046, 0.1, 0.4)); c.position.copy(SOL).multiplyScalar(0.25); c.lookAt(0, 0.002, 0); c.layers.set(2); c.updateMatrixWorld(true); c.updateProjectionMatrix(); this.M = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); this.mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 }); }
  render(r, scene) { const p = r.getRenderTarget(), o = scene.overrideMaterial; scene.overrideMaterial = this.mat; r.setRenderTarget(this.rt); r.clear(); r.render(scene, this.cam); scene.overrideMaterial = o; r.setRenderTarget(p); }
  dispose() { this.rt.dispose(); this.mat.dispose(); }
}
