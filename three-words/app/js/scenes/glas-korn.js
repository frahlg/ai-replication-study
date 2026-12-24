// 109 000 korn, ett per MWh. Varje korn följer en bana: tank, rör, motor och sedan en av grenarna. Banorna ligger i en datatextur och läget räknas
// i vertexshadern som en ren funktion av världens tid, så att inget korn har minne. Alla korn tar lika lång tid på sig: därför är mängderna på grenarna exakt som i flows.json.
import * as THREE from 'three';
import { rng, lerp } from '../engine/math.js';
import { GLAS } from './glas-ljus.js';
import { MOTOR } from './glas-skepp.js';
import { TANK, ROR, RORY } from './glas-detalj.js';

export const PER = 13, U = { ror: .14, motor: .235, ut: .31, prop: .52, topp: .50, skrov: .40 }; // sekunder för hela banan, och var på den varje del börjar
export const SORT = { fart: 0, el: 1, varme: 2, skorsten: 3, hav: 4, annat: 5 };
const W = 112, HB = 3;

// stationer [{u, p:[x,y,z], r, b:[x,y,z], g}] -> W prov med mjuk Hermite, jämn fart i skarvarna, och en ram som inte vrider sig
function prova(S) {
  const n = S.length, vec = S.map((s) => [...s.p, s.r ?? .3, ...(s.b || [0, 0, 0]), s.g ?? 1]), D = 8, T = vec.map((v, i) => (i === 0 || i === n - 1 ? new Array(D).fill(0) : v.map((x, d) => { const h0 = S[i].u - S[i - 1].u, h1 = S[i + 1].u - S[i].u, a = (x - vec[i - 1][d]) / h0, b = (vec[i + 1][d] - x) / h1; return d > 2 ? (a * b > 0 ? (2 * a * b) / (a + b) : 0) : (a * h1 + b * h0) / (h0 + h1); })));
  T[0] = vec[0].map((x, d) => (vec[1][d] - x) / (S[1].u - S[0].u) * .6); T[n - 1] = vec[n - 1].map((x, d) => (x - vec[n - 2][d]) / (S[n - 1].u - S[n - 2].u));
  const o = []; let i = 0; for (let k = 0; k < W; k++) { const u = k / (W - 1); while (i < n - 2 && u > S[i + 1].u) i++; const h = S[i + 1].u - S[i].u, x = Math.min(1, Math.max(0, (u - S[i].u) / h)), x2 = x * x, x3 = x2 * x; o.push(vec[i].map((a, d) => (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * T[i][d] + (3 * x2 - 2 * x3) * vec[i + 1][d] + (x3 - x2) * h * T[i + 1][d])); }
  let N = [0, 1, 0]; const ram = []; for (let k = 0; k < W; k++) { const a = o[Math.max(0, k - 1)], b = o[Math.min(W - 1, k + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...t) || 1, d = (N[0] * t[0] + N[1] * t[1] + N[2] * t[2]) / l; let m = N.map((x, j) => x - (d * t[j]) / l); let q = Math.hypot(...m); if (q < .05) { m = [t[2] / l, 0, -t[0] / l]; q = Math.hypot(...m) || 1; } N = m.map((x) => x / q); ram.push(N); }
  return { o, ram };
}

function banor(flows) {
  const E = flows.energy, B = [], R = rng(12), me = MOTOR.filter((m) => m.k === 'me'), ae = MOTOR.filter((m) => m.k === 'ae'), pa = MOTOR.filter((m) => m.k === 'pa');
  // så delas flödena mellan motorsorterna. Summorna är de publicerade, delningen inom dem syns aldrig som tal
  const del = { fart: [[me, E.prop]], el: [[ae, E.el]], varme: [[me, 3], [ae, 8], [pa, 4]], skorsten: [[me, 19], [ae, 9], [pa, 1]], hav: [[me, 12], [ae, 7]], annat: [[me, 3], [ae, 2]] }; let tk = 0;
  const in_ = (m, sid) => { const T = TANK[tk++ % TANK.length], s = Math.sign(T.z), f = m.k === 'pa' ? 0 : m.L / 2 + .7, ro = 1.5 + .7 * R(); return [
    { u: 0, p: [T.x + 1.2, T.y, T.z], r: 0, b: [T.bx, T.by, T.bz], g: .55 }, { u: .085, p: [T.x - .6, T.y - .1, T.z], r: 0, b: [T.bx * .9, T.by, T.bz], g: .55 }, { u: U.ror, p: [T.x - T.bx * .75, T.y - .55, T.z * .55], r: .6, b: [1.9, .5, 1.3], g: .6 },
    { u: lerp(U.ror, U.motor, .34), p: [Math.min(T.x - T.bx - 3, 4) * .62 - 3, -5.75, s * ro], r: .55, g: .55 }, { u: lerp(U.ror, U.motor, .72), p: [m.x + f + 5.5, lerp(-5.7, m.y, .28), lerp(s * ro, m.z, .55)], r: .44, g: .6 }, { u: U.motor, p: [m.x + f, m.y + .35, m.z], r: .6, g: .8 },
    { u: lerp(U.motor, U.ut, .5), p: [m.x, m.y + .75, m.z], r: m.B * .46, g: 1 }, ...(sid ? [{ u: U.ut, p: sid, r: m.B * .36, g: .9 }] : [])]; };
  const ny = (kind, m, w, st) => B.push({ kind: SORT[kind], w, i: MOTOR.indexOf(m), st });
  // fart: växel, axel, propeller, två virvlar av ljus i vattnet
  for (const m of me) for (let v = 0; v < 6; v++) { const s = Math.sign(m.z); ny('fart', m, 1, [...in_(m, [m.x - m.L / 2 - .3, m.y - .1, m.z]), { u: .355, p: [-46.5, -4.65, 5.15 * s], r: .7, g: .7 }, { u: .40, p: [-53, -4.57, 5.22 * s], r: .40, g: .6 }, { u: U.prop - .02, p: [-74.8, -4.15, 5.55 * s], r: .40, g: .6 }, { u: U.prop, p: [-77.8, -4.1, 5.6 * s], r: 1.95, g: 1.1 }, { u: .60, p: [-90, -4.0, 5.8 * s], r: 2.5, g: .95 }, { u: .80, p: [-120, -3.6, 6.8 * s], r: 3.5, b: [1, .3, .8], g: .6 }, { u: 1, p: [-152, -3.2, 8.2 * s], r: 4.8, b: [2, .5, 2], g: 0 }]); }
  // el: ställverk, stigare, längs däcken, ut till hytterna
  let k = 0; for (const [y, xs] of [[7.05, [-56, -40, -24, -8, 8, 24, 38]], [10.1, [-58, -46, -36]], [13.8, [-57, -52, 8, 18, 38, 46]], [17.4, [-56, -42, -28, -14, 0, 14, 28, 43]], [19.9, [-56, -42, -28, -14, 0, 14, 28, 43]], [23.35, [-56, -42, -28, -14, 0, 14, 28, 43]], [26, [-16, -4, 8, 20, 32, 44]]]) for (const x of xs) for (const s of [1, -1]) {
    const m = ae[k++ % 4], xr = -8 + (k % 3) * 1.1, L = Math.abs(x - xr), h = lerp(.52, .60, Math.min(1, y / 26)), bx = y < 15 && y > 9 ? 4.5 : 7; ny('el', m, 1, [...in_(m, [m.x + m.L / 2 - .2, m.y + 1.2, m.z]), { u: .365, p: [-11.5, 1.1, m.z * .45], r: .42 }, { u: .41, p: [xr, 3.6, s * 2.2], r: .26 }, { u: h - .02, p: [xr, y - 1.2, s * 2.4], r: .24 }, { u: h + .03, p: [xr + Math.sign(x - xr) * Math.min(3, L * .5), y - .15, s * 4.2], r: .22 }, { u: lerp(h, .9, .62), p: [lerp(xr, x, .72), y, s * 6.2], r: .22, b: [bx * .35, 0, 0] }, { u: .90, p: [x, y, s * 9.5], r: .3, b: [bx, .1, .4], g: 1 }, { u: .97, p: [x, y, s * (y > 25 ? 13 : 13.6)], r: .32, b: [bx, .2, .1], g: 1 }, { u: 1, p: [x, y, s * (y > 25 ? 13.1 : 13.8)], r: .32, b: [bx, .2, .1], g: 0 }]); }
  // värme: avgaspanna, varmvatten, upp som mjuka slöjor till kök, duschar och bad
  const DUSCH = [[-52, 10, 4], [-44, 13.6, -4], [-34, 10.2, 5], [-55, 18.6, 3], [-40, 20.4, -4], [-24, 17.8, 4], [-10, 20.8, -4], [8, 18.4, 4], [24, 21, -3], [38, 18.8, 4], [-20, 26.4, 5], [2, 27, -3]];
  for (const m of [...me, ...ae, ...pa]) { const w = (m.k === 'me' ? 3 / 4 : m.k === 'ae' ? 2 : 2) / DUSCH.length; DUSCH.forEach(([x, y, z], j) => ny('varme', m, w, [...in_(m, [m.x, m.y + m.H * .55, m.z]), { u: .38, p: [-29 + j % 3, 5.4, m.z * .5], r: .75 }, { u: .47, p: [-25.5 + (j % 4) * .8, 8.4, 2.5 * Math.sign(m.z)], r: .85 }, { u: .60, p: [lerp(-25, x, .55), lerp(8.4, y, .42), z * .7], r: 1.3 }, { u: .76, p: [lerp(-25, x, .92), y - 1.4, z], r: 2.1, b: [2.5, .3, 2], g: 1 }, { u: .90, p: [x, y, z], r: 2.7, b: [5, .7, 4], g: .9 }, { u: 1, p: [x + 1.5, y + 1.6, z], r: 3.1, b: [6, .9, 4.6], g: 0 }])); }
  // skorsten: åtta motorer, åtta rör, en plym som vrider sig. Huvudmotorerna går i de bakre rören, hjälpmotorerna i de främre
  for (const m of [...me, ...ae, ...pa]) for (let v = 0; v < 6; v++) { const j = m.k === 'me' ? m.i : m.k === 'ae' ? 4 + m.i : 2 + m.i * 3, [x, z, r] = ROR[j], w = (m.k === 'me' ? 19 / 4 : m.k === 'ae' ? 9 / 4 : .5) / 6, a = m.k === 'me' ? -1 : 1, lut = (y) => x + (RORY.topp - y) * RORY.k, bak = j < 4 ? -1 : 1;
    ny('skorsten', m, w, [...in_(m, [m.x + a * m.L * .42, m.y + m.H * .62, m.z]), { u: .345, p: [lerp(m.x + a * m.L * .4, -35, .45), 3.2, m.z * .72], r: .7, g: .8 }, { u: .385, p: [-35.2 + bak * 1.7, 12, z * 3.6], r: .72, g: .75 }, { u: .425, p: [-34.4 + bak * 1.5, 24, z * 2.7], r: .62, g: .75 }, { u: .462, p: [lut(34.6), 34.6, z * 1.35], r: r * .9, g: .8 }, { u: .480, p: [lut(RORY.fot), RORY.fot, z], r: r * .74, g: .85 }, { u: U.topp, p: [x, RORY.topp, z], r: r * .74, g: 1.1 }, { u: .530, p: [x - 4.4, 49.0, z * 2.0 + .5], r: 1.6, g: 1.2 }, { u: .59, p: [-51, 54.6, 3 + z], r: 4.4, g: 1.05 }, { u: .69, p: [-70, 59.7, 10], r: 8.6, g: 1 }, { u: .84, p: [-102, 64, 25], r: 13.5, g: .9 }, { u: 1, p: [-140, 68, 48], r: 19, g: 0 }]); }
  // hav: ut genom skrovets sida om styrbord, som ett moln under ytan
  for (const m of [...me, ...ae]) for (let v = 0; v < 6; v++) { const w = (m.k === 'me' ? 3 : 7 / 4) / 6, q = (m.i - 1.5) * 1.25 + (m.k === 'me' ? -1 : 3.4); ny('hav', m, w, [...in_(m, [m.x, m.y - .6, m.z + 1.1]), { u: .35, p: [-29 + q * .6, -4.3, lerp(m.z, 12, .55)], r: .42 }, { u: U.skrov, p: [-27 + q, -3.8, 13.9], r: .42, g: 1.2 }, { u: .45, p: [-28.8 + q, -4.6, 18.4], r: 1.4, g: 1.15 }, { u: .54, p: [-35 + q * 1.3, -6.2, 23], r: 2.8, b: [2.5, 0, 1.6], g: 1.05 }, { u: .70, p: [-49 + q * 1.8, -8.2, 27], r: 4.3, b: [7, 1.2, 2.6], g: .95 }, { u: .85, p: [-65 + q * 2.2, -9.2, 29], r: 5.4, b: [12, 2, 3.6], g: .75 }, { u: 1, p: [-84 + q * 2.6, -9.5, 30.5], r: 6.2, b: [16, 2.5, 4.6], g: 0 }]); }
  // resten: värme som stannar i maskinrummet
  for (const m of [...me, ...ae]) for (let v = 0; v < 3; v++) ny('annat', m, (m.k === 'me' ? .75 : .5) / 3, [...in_(m, [m.x + (v - 1) * 1.6, m.y + 1.4, m.z]), { u: .42, p: [m.x + (v - 1) * 2.2, m.y + 2.4, m.z], r: .9, b: [m.L * .3, .3, .6], g: .55 }, { u: .7, p: [m.x + (v - 1) * 2.4, m.y + 3.6, m.z], r: 1.2, b: [m.L * .4, .5, .9], g: .26 }, { u: 1, p: [m.x + (v - 1) * 2.6, m.y + 5.2, m.z], r: 1.4, b: [m.L * .45, .6, 1], g: 0 }]);
  return B;
}

export class Korn {
  constructor(ctx, U0, flows) { // i grenarna som läcker ut är kornen numrerade i slumpad ordning, så att utforskaren kan tända exakt så många som kan bli arbete
    this.ctx = ctx; const B = (this.banor = banor(flows)), tot = {}; for (const b of B) tot[b.kind] = (tot[b.kind] || 0) + b.w; const E = flows.energy, GWh = [E.prop, E.el, E.reused, E.exhaust, E.cooling, E.other], sk = ctx.q.particles;
    const tex = new Float32Array(W * B.length * HB * 4); B.forEach((b, i) => { const { o, ram } = prova(b.st); b.o = o; for (let k = 0; k < W; k++) { const v = o[k], n = ram[k], a = (i * HB * W + k) * 4; tex.set([v[0], v[1], v[2], Math.max(0, v[3])], a); tex.set([n[0], n[1], n[2], Math.max(0, v[7])], a + W * 4); tex.set([Math.max(0, v[4]), Math.max(0, v[5]), Math.max(0, v[6]), b.i], a + W * 8); } });
    this.tex = new THREE.DataTexture(tex, W, B.length * HB, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    // antalet per bana: största resten, så att varje gren får exakt sina korn
    const ant = new Int32Array(B.length); this.antal = [0, 0, 0, 0, 0, 0]; for (let q = 0; q < 6; q++) { const I = B.map((b, i) => i).filter((i) => B[i].kind === q), N = Math.round(GWh[q] * 1000 * sk), x = I.map((i) => (N * B[i].w) / tot[q]); let s = 0; I.forEach((i, j) => { ant[i] = Math.floor(x[j]); s += ant[i]; }); I.map((i, j) => [x[j] % 1, i]).sort((a, b) => b[0] - a[0]).slice(0, N - s).forEach(([, i]) => ant[i]++); this.antal[q] = N; }
    const n = (this.n = this.antal.reduce((a, b) => a + b, 0)), G = new Float32Array(n * 4), S = new Float32Array(n * 4), R = rng(2014), blanda = (N) => { const p = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p; }, nr = { 3: blanda(this.antal[3]), 4: blanda(this.antal[4]) }, X = flows.exergy; this.arbete = [X.exhaust, X.cooling].map((x) => Math.round(x * 1000 * sk)); const kn = [0, 0, 0, 0, 0, 0]; let q = 0; B.forEach((b, i) => { for (let j = 0; j < ant[i]; j++, q++) { const N = this.antal[b.kind], fro = nr[b.kind] ? (nr[b.kind][kn[b.kind]++] + .5) / N : R(); G.set([i, (j + R()) / ant[i], R(), R()], q * 4); S.set([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1, b.kind + fro * .98], q * 4); } });
    const g = (this.geo = new THREE.BufferGeometry()); const aG = new THREE.BufferAttribute(G, 4); g.setAttribute('position', aG); g.setAttribute('aG', aG); g.setAttribute('aS', new THREE.BufferAttribute(S, 4)); g.setDrawRange(0, n); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const V = (value) => ({ value }); this.U = { ...U0, uBan: V(this.tex), uF: V([0, 0, 0, 0, 0, 0]), uIn: V(0), uTank: V(1), uBoke: V(0), uFokus: V(200), uLysa: V([1, 1, 1, 1, 1, 1]), uArb: V(0), uSpar: V(new THREE.Vector2(...this.arbete.map((x, i) => (.98 * x) / this.antal[3 + i]))), uVind: V(new THREE.Vector4(0, 0, 0, 0)), uProp: V(0), uVarv: V(3.2), uStor: V(.072), uSlut: V(.008), uKorn: V(1 / Math.sqrt(sk)) };
    const mat = (del) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, defines: { UNDER: del }, vertexShader: VS, fragmentShader: FS });
    this.under = new THREE.Points(g, mat(1)); this.over = new THREE.Points(g, mat(0)); this.under.renderOrder = 130; this.over.renderOrder = 350; this.mesh = [this.under, this.over]; this.mesh.forEach((m) => { m.frustumCulled = false; });
  }
  // medelkurvan för en gren, från det att den lämnar fartyget: [{ s, p, r, b }]
  medel(kind) { const B = this.banor.filter((b) => b.kind === kind), u0 = kind === 3 ? U.topp : U.skrov, k0 = Math.ceil(u0 * (W - 1)), o = []; let sw = 0; for (const b of B) sw += b.w; for (let k = k0; k < W; k++) { const m = new Array(8).fill(0); for (const b of B) for (let d = 0; d < 8; d++) m[d] += (b.o[k][d] * b.w) / sw; o.push({ s: (k / (W - 1) - u0) / (1 - u0), p: m.slice(0, 3), r: m[3], b: m[4] }); } return o; }
  dispose() { this.geo.dispose(); this.tex.dispose(); this.mesh.forEach((m) => m.material.dispose()); }
}

const f = (x) => x.toFixed(4);
export const BANA_GLSL = /* glsl */`uniform sampler2D uBan; uniform float uF[6], uLysa[6], uIn, uTank, uArb, uProp, uVarv, uStor, uSlut, uKorn, uBoke, uFokus; uniform vec2 uSpar; uniform vec4 uVind;
const float PER = ${f(PER)}, U_ROR = ${f(U.ror)}, U_MOT = ${f(U.motor)}, U_UT = ${f(U.ut)}, U_PROP = ${f(U.prop)}, U_TOPP = ${f(U.topp)}, U_SKROV = ${f(U.skrov)};
float rad0(float a, float b, float y){ return max(a, b)*1.75 + y + .3; }
// läget på banan. rg: slumpvis plats i tvärsnittet
vec3 lage(int b, float u, vec2 rg, vec3 rb, float kind, float fro, out float g, out float rad, out vec3 fart){
  float x = clamp(u, 0., .99999)*${W - 1}.; int i = int(x); float m = x - float(i); int r = b*${HB};
  vec4 a0 = texelFetch(uBan, ivec2(i, r), 0), a1 = texelFetch(uBan, ivec2(i + 1, r), 0), n0 = texelFetch(uBan, ivec2(i, r + 1), 0), n1 = texelFetch(uBan, ivec2(i + 1, r + 1), 0); vec3 bx = mix(texelFetch(uBan, ivec2(i, r + 2), 0).xyz, texelFetch(uBan, ivec2(i + 1, r + 2), 0).xyz, m);
  vec3 c = mix(a0.xyz, a1.xyz, m); fart = (a1.xyz - a0.xyz)*(${W - 1}./PER);
  #if UNDER == 1
  if(c.y - rad0(a0.w, a1.w, bx.y) > .0) return vec3(0., 1., 0.);
  #else
  if(c.y + rad0(a0.w, a1.w, bx.y) < .0 && uT > 2.2) return vec3(0., -1., 0.);
  #endif
  vec3 T = normalize(a1.xyz - a0.xyz + vec3(1e-5, 0., 0.)), N = normalize(mix(n0.xyz, n1.xyz, m)), Bn = cross(T, N); rad = mix(a0.w, a1.w, m); g = mix(n0.w, n1.w, m);
  float an = rg.y*TAU, ro = sqrt(rg.x);
  if(kind < .5 && u > U_PROP - .012){ float s = max(u - U_PROP, 0.); N = vec3(0., 1., 0.); Bn = vec3(0., 0., 1.); float bl = floor(rg.y*4.)*1.5708, le = fract(rg.y*4.) - .5; float sk = c.z < 0. ? 1. : -1.; float los = smoothstep(.06, .55, s); an = (uProp - uVarv*s*PER)*sk + bl + le*mix(.30, 3.4, los); ro = mix(.88 + .14*rg.x, sqrt(rg.x), los); ro = mix(ro, sqrt(rg.x)*.35, step(.72, rb.x*.5 + .5)*(1. - los)); }                       // bladspetsarna drar fyra trådar av ljus
  else if(kind > 2.5 && kind < 3.5 && u > U_TOPP){ float s = (u - U_TOPP)/(1. - U_TOPP); float arm = floor(rg.y*3.)/3.*TAU + pow(fract(rg.y*3.), 1.8)*2.0; ro = pow(rg.x, .62); an = arm + (2.2 + 5.4/(.35 + ro))*s*1.25; }                                                                                  // plymen vrider sig som en galax: fortast i mitten
  else an += u*(kind < 1.5 ? 26. : 17.) + (u > U_MOT && u < U_UT ? (u - U_MOT)*150. : 0.);
  float tz = 1. - smoothstep(.075, U_ROR - .012, u); rb.y = mix(rb.y, (rb.y + 1.)*uTank - 1., tz);                                                            // i tanken: under oljans yta, som sjunker
  vec3 p = c + (N*cos(an) + Bn*sin(an))*rad*ro + rb*bx; p.y += tz*uTank*(rb.y*.5 + .5)*.16*sin(p.x*.42 + p.z*.3 + uW*1.1);
  float vg = smoothstep(U_UT, .8, u)*step(1.5, kind)*step(kind, 4.5); if(vg > 0.){ float t = uW*.21; p += vg*min(rad, 9.)*.30*vec3(sin(p.y*.31 + p.z*.17 + t*2.1) + .5*sin(p.z*.53 - t*3.1), sin(p.x*.27 + p.z*.23 - t*1.7)*.8 + .4*sin(p.x*.61 + t*2.3), sin(p.x*.23 - p.y*.29 + t*1.9) + .5*sin(p.y*.57 + t*2.7)); }
  if(kind < .5 && u > U_PROP){ float s = (u - U_PROP)/(1. - U_PROP), t = uW*.55; p += smoothstep(.05, .6, s)*vec3(.7*sin(p.y*1.3 + t), .95*sin(p.x*.23 + p.z*.31 + t*1.3) + .45*sin(p.x*.61 - t*1.9 + p.z), .9*sin(p.x*.19 - t + p.y*.5)); p.y = -.4 - log(1. + exp((-p.y - .4)*1.6))/1.6; }                                     // längre bort löser virvlarna upp sig
  if(kind > 2.5 && kind < 3.5 && u > U_TOPP){ float s = (u - U_TOPP)/(1. - U_TOPP); p += uVind.xyz*pow(s, 1.35)*uVind.w; fart += uVind.xyz*(1.35*pow(s, .35)*uVind.w/((1. - U_TOPP)*PER)); }
  if(kind > 3.5 && kind < 4.5 && u > U_SKROV) p.y = -.5 - log(1. + exp((-p.y - .5)*1.2))/1.2;                                                              // molnet stannar under ytan
  return p; }
// hur långt berättelsen har kommit: kornet syns när fronten har passerat
float syns(float u, float kind, float mot){ if(u < U_UT) return smoothstep(u - .001, u + .02, uIn - (u > U_ROR ? mot*.0035 : 0.)); int k = int(kind + .5); float s = (u - U_UT)/(1. - U_UT); return smoothstep(s - .001, s + .045, uF[k]); }
`;
const VS = /* glsl */`in vec4 aG, aS; out vec3 vC; out vec4 vR; flat out vec2 vPx; ${GLAS}${BANA_GLSL}
// i början hänger elden från cylindern kvar i luften som gnistor. De faller samman mot tankarna
vec3 samla(vec3 p, float t, vec4 r, out float k){ k = sat((t + .25 - r.x*.85)/(1.25 + .45*r.w)); if(k >= 1.) return p; float q = 1. - k*k*(3. - 2.*k); q *= q; float a = r.y*TAU, z = r.z*2. - 1.; vec3 o = vec3(sqrt(1. - z*z)*vec2(cos(a), sin(a)), z)*(14. + 120.*pow(r.w, .7))*vec3(1.35, .62, .9)*q; o.yz = rot2(q*2.6)*o.yz; return p + o; }
void main(){ gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; vC = vec3(0.); vR = vec4(0.); vPx = vec2(1., 0.);
  float kind = floor(aS.w), fro = fract(aS.w), u = fract(aG.y + uW/PER); int b = int(aG.x + .5); float mot = texelFetch(uBan, ivec2(0, b*${HB} + 2), 0).w; float sy = syns(u, kind, mot);
  // det som ännu inte har runnit ut ligger kvar i tanken: summan är alltid 109 000 korn
  bool vila = sy < .5; float vis = sq(sy*2. - 1.), ks = 1., k9; if(vila){ if(uTank < .001) return; u = fract(aG.y*13.7)*.074; } if(vis < .003) return;
  float dra = 1.; if(uSpegel > .5){ if(gl_VertexID % 3 != 0) return; dra = 2.4; }                                                                  // i vattnets spegel räcker vart tredje korn
  float g, rad, ald0 = sat((u - U_PROP)/(1. - U_PROP)); vec3 fv, p = lage(b, u, aG.zw, aS.xyz, kind, fro, g, rad, fv); if(g < .004) return; vec4 rs = vec4(fract(fro*37.1), aG.z, aG.w, fract(fro*7.77)); bool sam = uT < 2.2 && u < U_ROR; vec3 pp = p - fv*uSlut; if(sam){ p = samla(p, uT, rs, ks); pp = samla(pp, uT - uSlut*1.6, rs, k9); } if(vila) vis *= mix(1., .085, ks*ks); if(kind < .5 && u > U_PROP) vis *= mix(1., 1.5, smoothstep(.02, .30, ald0));
  #if UNDER == 1
  if(p.y > .0) return;
  #else
  if(p.y <= .0) return;
  #endif
  vec4 c = projectionMatrix*viewMatrix*vec4(p, 1.); if(c.w < .8) return; vec4 c2 = projectionMatrix*viewMatrix*vec4(pp, 1.); vec2 d = (c.xy/c.w - c2.xy/max(c2.w, .3))*uRes*.5; float L = min(length(d), 30.);
  // storlek: ett korn är knappt en decimeter. Mindre än en och en halv bildpunkt ritas det inte: då dämpas ljuset i stället
  float hs = uRes.y/1080., px = uPix/c.w, sta = pow(fract(fro*91.7), 14.), st = uStor*(.70 + 1.15*sta)*uKorn*(kind < .5 && u > U_PROP ? 1.12 : 1.), w0 = st*px, mi = .70*max(hs, .72), tak = 1.55*max(hs, .72), w = clamp(w0, mi, tak); float I = sq(min(w0, tak)/w); I = mix(I, sqrt(I), .35)*(.40 + 3.4*sta);
  float ck = min(max(uBoke*hs*abs(1./c.w - 1./uFokus), (w0 - tak)*2.6), 30.*hs), bo = smoothstep(1.2, 3., ck/w); if(bo > 0.) I *= mix(1., 1.6*sq(w)/(1.35*sq(ck)), bo);                       // nära linsen blir gnistorna mjuka skivor
  float tind = .74 + .26*sin(uW*(2.1 + 5.*fro) + fro*61.); I *= tind*g*vis*dra*uLysa[int(kind + .5)]; I /= 1. + L/(w*3.2);
  // färgen är värmen: vitglödande i motorn, guld på vägen ut, glöd när den har svalnat
  float ald = kind < .5 ? (u - U_PROP)/(1. - U_PROP) : kind > 2.5 && kind < 3.5 ? (u - U_TOPP)/(1. - U_TOPP) : kind > 3.5 && kind < 4.5 ? (u - U_SKROV)/(1. - U_SKROV) : 0.; ald = sat(ald);
  vec3 col = mix(vec3(1., .40, .105), vec3(1., .56, .21), fract(fro*17.3)); float het = u < U_UT ? smoothstep(U_MOT - .02, U_MOT + .03, u) : exp(-(u - U_UT)*13.); col = mix(col, vec3(1., .72, .42), max(het*.8, sta*.5)); col = mix(col, vec3(1., .30, .085), (kind < .5 ? .10 : .60)*smoothstep(.10, .85, ald)*(1. - .6*sta)); if(kind > .5 && kind < 1.5) col = mix(col, vec3(1., .68, .36), .6); if(kind > 1.5 && kind < 2.5) col *= vec3(1., .82, .68);
  // arbete i stället för energi: bara den del som kan bli arbete fortsätter glöda, resten slocknar till grått
  if(kind > 2.5 && kind < 4.5 && uArb > .001){ float kvar = step(fro, kind < 3.5 ? uSpar.x : uSpar.y), v = smoothstep(U_UT - .02, U_UT + .10, u)*uArb; col = mix(col, mix(vec3(.20, .25, .33)*.13, col*1.5, kvar), v); }
  #if UNDER == 1
  if(p.y < 0. && (abs(p.z) > 13.9 || p.x < -77.)){ float dj = -p.y; col *= mix(vec3(1.), vec3(.86, .80, .66), sat(dj*.06)); I *= exp(-dj*.028); } if(uLens.z > .5){ I *= .92; if(kind < .5 && u > U_PROP) I *= mix(smoothstep(-9., 2., under((c.xy/c.w*.5 + .5)*uRes)), 1., smoothstep(.0, .02, uLens.x)); }  // kölvattnet göms bakom vattenlinjen så länge linsen är delad
  #endif
  vC = col*I*5.2; vec2 e = L > .4 ? d/max(length(d), 1e-4) : vec2(1., 0.); float R = mix(w*2.1 + L*.5, ck + 1., bo) + 1.; vR = vec4(e, w, L*.5); vPx = vec2(R, bo > .5 ? ck : 0.); gl_PointSize = R*2.; gl_Position = c; }`;
const FS = /* glsl */`precision highp float; in vec3 vC; in vec4 vR; flat in vec2 vPx; out vec4 o; ${GLAS}
void main(){
  #if UNDER == 0
  if(under(gl_FragCoord.xy) > .5) discard;
  #endif
  vec2 q = (gl_PointCoord*2. - 1.)*vPx.x; if(vPx.y > 0.){ float r = length(q); o = vec4(vC*smoothstep(vPx.y + .9, vPx.y - 1.1, r)*(.72 + .42*smoothstep(.35, .95, r/vPx.y)), 0.); return; } q.y = -q.y; vec2 l = vec2(dot(q, vR.xy), dot(q, vec2(-vR.y, vR.x))); l.x = max(abs(l.x) - vR.w, 0.); float r2 = dot(l, l)/(vR.z*vR.z); float m = exp(-r2*1.35) + .045*exp(-r2*.30); o = vec4(vC*m, 0.); }`;
