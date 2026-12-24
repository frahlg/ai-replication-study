// Badkaret och vattnet. Karets insida är en formel, så att vattenshadern kan följa den brutna strålen till exakt rätt punkt på emaljen.
// Vattennivån är uträknad: innanför den ryms 400,0 liter.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../../engine/core.js';
import { rng } from '../../engine/math.js';
import { LJUS, D_SPOT } from './ljus.js';
import { LYKT_GLSL } from './lyktor.js';

export const TUB = { yB: 0.145, H: 0.55, n: 2.6, q: 2.6, aL: 0.95, aR: 0.93, b: 0.44, yW: 0.5992 };
const T = TUB, S = (u) => Math.pow(Math.max(0, 1 - Math.pow(1 - u, T.q)), 1 / T.q);
export const semi = (u) => { const s = S(u); return [T.aL * s * (0.78 + 0.22 * u), T.aR * s * (0.9 + 0.1 * u), T.b * s * (0.9 + 0.1 * u)]; };
const uW = (T.yW - T.yB) / T.H, sg = Math.sign, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const slip = (x) => 0.135 * Math.pow(Math.min(1, Math.max(0, (-x - 0.08) / 0.86)), 1.9);      // ryggstödet reser sig åt vänster
export function inner(th, u) { const c = Math.cos(th), s = Math.sin(th), e = 2 / T.n, X = sg(c) * Math.pow(Math.abs(c), e), Z = sg(s) * Math.pow(Math.abs(s), e), [a, a2, b] = semi(u); let x = (X < 0 ? a : a2) * X, z = b * Z, y = T.yB + T.H * u; const w = ss(uW + 0.02, 1.02, u), d = slip(x); y += d * w; x -= 0.32 * d * w; return [x, y, z]; }
export const TUB_GLSL = /* glsl */`
#define YB_ ${T.yB.toFixed(4)}
#define TH_ ${T.H.toFixed(4)}
float tubF(vec3 p){ float u = clamp((p.y - YB_)/TH_, 1e-4, 1.); float s = pow(max(1. - pow(1. - u, ${T.q.toFixed(3)}), 1e-6), ${(1 / T.q).toFixed(6)}); float a = p.x < 0. ? ${T.aL.toFixed(4)}*s*(.78 + .22*u) : ${T.aR.toFixed(4)}*s*(.9 + .1*u), b = ${T.b.toFixed(4)}*s*(.9 + .1*u); return pow(abs(p.x)/a, ${T.n.toFixed(3)}) + pow(abs(p.z)/b, ${T.n.toFixed(3)}) - 1.; }
vec3 tubN(vec3 p){ const float e = .003; p.y = max(p.y, YB_ + .004); vec3 d = vec3(1., -1., -1.)*tubF(p + e*vec3(1., -1., -1.)) + vec3(-1., -1., 1.)*tubF(p + e*vec3(-1., -1., 1.)) + vec3(-1., 1., -1.)*tubF(p + e*vec3(-1., 1., -1.)) + tubF(p + e); d.y -= .012*exp(-dot(p.xz*vec2(1., 2.2), p.xz*vec2(1., 2.2))*620.); return -normalize(d); } /* mitt på botten är lutningen noll åt alla håll: där pekas normalen uppåt, annars blir det en mörk fläck */`;

export function tubMesh(segs = 224) {
  const rows = [], TAU = Math.PI * 2, us = []; for (let j = 0; j <= 13; j++) { const s = (j / 13) * 0.9; us.push(1 - Math.pow(1 - Math.pow(s, T.q), 1 / T.q)); } const u0 = us[us.length - 1]; for (let j = 1; j <= 30; j++) us.push(u0 + (1 - u0) * (j / 30));
  const ring = (fn) => Array.from({ length: segs }, (_, j) => fn((j / segs) * TAU, j)); for (const u of us) rows.push(ring((t) => inner(t, u)));
  // normaler på insidan, för att kunna flytta ut den till en yttersida
  const nrm = rows.map((R, k) => R.map((p, j) => { if (k === 0) return [0, 1, 0]; const a = R[(j + 1) % segs], b = R[(j + segs - 1) % segs], c = rows[Math.min(us.length - 1, k + 1)][j], d = rows[k - 1][j]; const t = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]]; const n = [t[1] * v[2] - t[2] * v[1], t[2] * v[0] - t[0] * v[2], t[0] * v[1] - t[1] * v[0]], l = Math.hypot(...n) || 1; const s = n[0] * p[0] + (n[1]) * (p[1] - 0.6) + n[2] * p[2] > 0 ? -1 : 1; return n.map((x) => (x / l) * s); }));
  const top = rows[us.length - 1], hN = top.map((p, j) => { const a = top[(j + 1) % segs], b = top[(j + segs - 1) % segs]; let x = a[2] - b[2], z = -(a[0] - b[0]); const l = Math.hypot(x, z) || 1; x /= l; z /= l; if (x * p[0] + z * p[2] < 0) { x = -x; z = -z; } return [x, z]; });
  const R = 0.0225; for (let k = 1; k <= 16; k++) { const f = (k / 16) * (Math.PI * 1.17), c = Math.cos(f), s = Math.sin(f); rows.push(top.map((p, j) => [p[0] + hN[j][0] * R * (1 - c), p[1] + R * s, p[2] + hN[j][1] * R * (1 - c)])); }
  const shell = (k) => { const u = us[k]; return rows[k].map((p, j) => { const n = nrm[k][j], th = 0.0165 + 0.004 * (1 - u); return [p[0] - n[0] * th, p[1] - n[1] * th, p[2] - n[2] * th]; }); };
  const k1 = us.length - 7, lip = rows[rows.length - 1], S1 = shell(k1), S2 = shell(k1 - 1), fe = Math.PI * 1.17, nor = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }; for (let q = 1; q <= 9; q++) { const t = q / 10, h00 = 2 * t ** 3 - 3 * t * t + 1, h10 = t ** 3 - 2 * t * t + t, h01 = -2 * t ** 3 + 3 * t * t, h11 = t ** 3 - t * t; rows.push(lip.map((p, j) => { const e = S1[j], m = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]) * 1.15, a = nor([hN[j][0] * Math.sin(fe), Math.cos(fe), hN[j][1] * Math.sin(fe)]), b = nor([S2[j][0] - e[0], S2[j][1] - e[1], S2[j][2] - e[2]]); return [0, 1, 2].map((i) => h00 * p[i] + h10 * m * a[i] + h01 * e[i] + h11 * m * b[i]); })); }
  for (let k = k1; k >= 0; k--) rows.push(shell(k));
  const p = [], i = [], K = rows.length; for (const Q of rows) for (const q of Q) p.push(...q); for (let k = 0; k < K - 1; k++) for (let j = 0; j < segs; j++) { const a = k * segs + j, b = k * segs + ((j + 1) % segs), c = a + segs, d = b + segs; i.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); const N = g.attributes.normal; const m = 30 * segs, out = N.getX(m) * p[m * 3] + N.getZ(m) * p[m * 3 + 2] > 0; if (out) for (let k = 0; k < N.array.length; k++) N.array[k] *= -1; // insidans normaler ska peka in mot vattnet
  for (let j = 0; j < segs; j++) { N.setXYZ(j, 0, 1, 0); N.setXYZ((K - 1) * segs + j, 0, -1, 0); } g.userData = { segs, rows: K, rim: us.length - 1 }; return g;
}
// höjden på karets undersida vid (x, z): där ska tassarna ta vid
export function belly(x, z) { let lo = 0.001, hi = 1; for (let k = 0; k < 40; k++) { const u = (lo + hi) / 2, [a, a2, b] = semi(u); Math.pow(Math.abs(x) / (x < 0 ? a : a2), T.n) + Math.pow(Math.abs(z) / b, T.n) > 1 ? (lo = u) : (hi = u); } return T.yB + T.H * lo; }

function waterMesh(segs = 192, rings = 40) {
  const p = [], r = [], i = [], [a, a2, b] = semi(uW), e = 2 / T.n; for (let k = 0; k <= rings; k++) { const q = 1 - Math.pow(1 - k / rings, 1.9); for (let j = 0; j < segs; j++) { const t = (j / segs) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), X = sg(c) * Math.pow(Math.abs(c), e), Z = sg(s) * Math.pow(Math.abs(s), e); p.push((X < 0 ? a : a2) * X * q, 0, b * Z * q); r.push(q); } }
  for (let k = 0; k < rings; k++) for (let j = 0; j < segs; j++) { const A = k * segs + j, B = k * segs + ((j + 1) % segs), C = A + segs, D = B + segs; i.push(A, B, C, B, D, C); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('rad', new THREE.Float32BufferAttribute(r, 1)); g.setIndex(i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
}

// Ringarna från en droppe: den exakta lösningen för en grop i vattenytan (summa av Besselvågor med vattnets riktiga
// dispersion, tyngdkraft plus ytspänning), förberäknad som tabell över avstånd och tid.
const RT = { r: 400, t: 700, rm: 1.25, tm: 7 };
function ringTable() {
  const J0 = (x) => { if (x < 8) { const y = x * x; return (57568490574 + y * (-13362590354 + y * (651619640.7 + y * (-11214424.18 + y * (77392.33017 + y * -184.9052456))))) / (57568490411 + y * (1029532985 + y * (9494680.718 + y * (59272.64853 + y * (267.8532712 + y))))); } const z = 8 / x, y = z * z, q = x - 0.785398164; return Math.sqrt(0.636619772 / x) * (Math.cos(q) * (1 + y * (-0.1098628627e-2 + y * 0.2734510407e-4)) - z * Math.sin(q) * (-0.1562499995e-1 + y * 0.1430488765e-3)); };
  const J1 = (x) => { if (x < 8) { const y = x * x; return (x * (72362614232 + y * (-7895059235 + y * (242396853.1 + y * (-2972611.439 + y * (15704.4826 + y * -30.16036606)))))) / (144725228442 + y * (2300535178 + y * (18583304.74 + y * (99447.43394 + y * (376.9991397 + y))))); } const z = 8 / x, y = z * z, q = x - 2.356194491; return Math.sqrt(0.636619772 / x) * (Math.cos(q) * (1 + y * (0.183105e-2 + y * -0.3516396496e-4)) - z * Math.sin(q) * (0.04687499995 + y * -0.2002690873e-3)); };
  const NK = 90, k0 = 7, dk = 5, r0 = 0.0125, H = new Float32Array(RT.r * RT.t), D = new Float32Array(RT.r * RT.t), a = new Float32Array(RT.r), b = new Float32Array(RT.r);
  for (let m = 0; m < NK; m++) { const k = k0 + m * dk, w = Math.sqrt(9.81 * k + 7.28e-5 * k * k * k), A = ((r0 * r0) / 2) * Math.exp((-k * k * r0 * r0) / 4) * k * dk; for (let i = 0; i < RT.r; i++) { const r = (i / (RT.r - 1)) * RT.rm; a[i] = A * J0(k * r); b[i] = -A * k * J1(k * r); }
    for (let j = 0; j < RT.t; j++) { const t = (j / (RT.t - 1)) * RT.tm, c = Math.cos(w * t) * Math.exp(-(0.18 + 7e-6 * k * k) * t); const o = j * RT.r; for (let i = 0; i < RT.r; i++) { H[o + i] += a[i] * c; D[o + i] += b[i] * c; } } }
  const h = new Uint16Array(RT.r * RT.t * 4), F = THREE.DataUtils.toHalfFloat; for (let i = 0; i < H.length; i++) { h[i * 4] = F(H[i]); h[i * 4 + 1] = F(D[i]); } const t = new THREE.DataTexture(h, RT.r, RT.t, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const NB = 34, NS = 38, ND = 4;
export class Water {
  constructor(ctx, U) {
    this.ctx = ctx; const V = (value) => ({ value }), hi = ctx.q.name === 'ultra' || ctx.q.name === 'high', w = hi ? 1024 : 512, h = w / 2, r = rng(23);
    this.H = hdrTarget(w, h, { mips: true, min: THREE.LinearMipmapLinearFilter }); this.C = hdrTarget(hi ? 1536 : 512, hi ? 768 : 256, { mips: true, min: THREE.LinearMipmapLinearFilter }); this.ring = ringTable();
    // små egna vågor i karet: 34 stycken åt alla håll, våglängd 4 till 36 cm. Havet: 38 stycken med en vindriktning, 1 till 72 cm
    const K = [], A = [], K2 = [], A2 = []; for (let i = 0; i < NB; i++) { const l = 0.045 * Math.pow(8, (i + r()) / NB), k = (2 * Math.PI) / l, a = r() * Math.PI * 2, om = Math.sqrt(9.81 * k + 7.28e-5 * k * k * k); K.push(new THREE.Vector4(Math.cos(a) * k, Math.sin(a) * k, om, r() * 6.283)); A.push((0.0135 * Math.pow(l / 0.12, 0.25)) / k); }
    for (let i = 0; i < NS; i++) { const l = 0.0125 * Math.pow(58, (i + r()) / NS), k = (2 * Math.PI) / l, a = 0.45 + (r() + r() + r() - 1.5) * (1.7 - 0.8 * (i / NS)), om = Math.sqrt(9.81 * k + 7.28e-5 * k * k * k); K2.push(new THREE.Vector4(Math.cos(a) * k, Math.sin(a) * k, om, r() * 6.283)); A2.push((0.056 * Math.pow(l / 0.2, 0.12)) / k); }
    this.drops = Array.from({ length: ND }, () => new THREE.Vector4(0, 0, -1, 0));
    this.pH = new Pass(/* glsl */`uniform vec4 K[${NB}], K2[${NS}], D[${ND}]; uniform float A[${NB}], A2[${NS}], t, calm, sea; uniform sampler2D tR;
      void main(){ vec2 p = (vUv - .5)*vec2(2., 1.); float h = 0.; vec2 g = vec2(0.);
        for(int i = 0; i < ${NB}; i++){ float a = dot(K[i].xy, p) + K[i].w - K[i].z*t*.42, s = sin(a); h += A[i]*s*calm; g += K[i].xy*A[i]*cos(a)*calm; }
        if(sea > .001) for(int i = 0; i < ${NS}; i++){ float a = dot(K2[i].xy, p) + K2[i].w - K2[i].z*t*.40, e = exp(sin(a) - 1.); h += A2[i]*(e - .47)*sea; g += K2[i].xy*A2[i]*e*cos(a)*sea; }
        for(int j = 0; j < ${ND}; j++){ if(D[j].z < 0. || D[j].z > ${RT.tm.toFixed(1)}) continue; for(int m = 0; m < 5; m++){ vec2 c = D[j].xy; if(m == 1) c.y = .84 - c.y; if(m == 2) c.y = -.84 - c.y; if(m == 3) c.x = 1.78 - c.x; if(m == 4) c.x = -1.78 - c.x; vec2 d = p - c; float r = length(d); if(r > ${RT.rm.toFixed(2)}) continue; vec2 q = texture(tR, vec2(r/${RT.rm.toFixed(2)}, D[j].z/${RT.tm.toFixed(1)})).xy*D[j].w*(m == 0 ? 1. : .7); h += q.x; g += d/max(r, 1e-4)*q.y; } }
        o = vec4(h, g, 1.); }`, { K: V(K), K2: V(K2), A: V(A), A2: V(A2), D: V(this.drops), t: V(0), calm: V(1), sea: V(0), tR: V(this.ring) });
    // kaustik: rutnätet på ytan bryts ned till botten. Där trianglarna trycks ihop blir det ljusare.
    const nx = hi ? 760 : 240, nz = nx / 2, gp = new Float32Array((nx + 1) * (nz + 1) * 3), gi = new Uint32Array(nx * nz * 6); let q = 0; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { gp[q++] = (i / nx) * 2 - 1; gp[q++] = 0; gp[q++] = j / nz - 0.5; } q = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; gi[q++] = a; gi[q++] = c; gi[q++] = b; gi[q++] = b; gi[q++] = c; gi[q++] = d; }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); cg.setIndex(new THREE.BufferAttribute(gi, 1)); this.cu = { tH: V(this.H.texture), L: V(D_SPOT.clone()), dep: V(0.43), chan: V(new THREE.Vector4(1, 0, 0, 0)) };
    this.cm = new THREE.Mesh(cg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.cu, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `uniform sampler2D tH; uniform vec3 L; uniform float dep; out vec2 a, b; void main(){ vec2 s = position.xz; vec4 h = textureLod(tH, s*vec2(.5, 1.) + .5, 0.); vec3 N = normalize(vec3(-h.y, 1., -h.z)), T = refract(-L, N, .75), T0 = refract(-L, vec3(0., 1., 0.), .75); vec2 q = s + (T.xz/-T.y - T0.xz/-T0.y)*dep; a = s; b = q; gl_Position = vec4(q*vec2(1., 2.), 0., 1.); }`,
      fragmentShader: `precision highp float; in vec2 a, b; out vec4 o; uniform vec4 chan; void main(){ vec2 ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b); float I = abs(ax.x*ay.y - ax.y*ay.x)/max(abs(bx.x*by.y - bx.y*by.x), 1e-9); o = chan*min(I, 14.); }` })); this.cm.frustumCulled = false; this.cs = new THREE.Scene(); this.cs.add(this.cm); this.cam0 = new THREE.Camera();
    this.u = { ...U, tH: V(this.H.texture), tC: V(this.C.texture), uGlow: V(0), uSea: V(0), uDag: V(0), uSol: V(1), uTint: V(1), uBub: V(1), sSun: V(new THREE.Vector3(0.94, 0.15, -0.30).normalize()), uKr: V(Array.from({ length: 14 }, (_, i) => { const k = 6.2832 / (0.0032 * 1.168 ** i), a = 0.40 + 1.25 * (((i * 0.618 + 0.2) % 1) * 2 - 1); return new THREE.Vector4(Math.cos(a), Math.sin(a), k, 0.30 * Math.sqrt(9.81 * k + 7.28e-5 * k * k * k)); })) };
    this.mesh = new THREE.Mesh(waterMesh(hi ? 672 : 192, hi ? 48 : 28), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: /* glsl */`uniform sampler2D tH; in float rad; out vec3 vP; out float vR; void main(){ vec3 p = position + vec3(0., ${T.yW.toFixed(4)}, 0.); p.y += textureLod(tH, p.xz*vec2(.5, 1.) + .5, 0.).x*.8; vP = p; vR = rad; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`,
      fragmentShader: /* glsl */`in vec3 vP; in float vR; out vec4 o; ${LJUS}${TUB_GLSL}${LYKT_GLSL} uniform sampler2D tH, tC; uniform float uGlow, uSea, uDag, uSol, uTint, uBub; uniform vec3 sSun; uniform vec4 uKr[14];
        vec4 bic(sampler2D t, vec2 uv){ vec2 s = vec2(textureSize(t, 0)), p = uv*s - .5, f = fract(p); p -= f; vec4 xy = vec4(p.x - .5, p.x + 1.5, p.y - .5, p.y + 1.5); vec2 f2 = f*f, f3 = f2*f, w0 = f2 - .5*(f3 + f), w1 = 1.5*f3 - 2.5*f2 + 1., w3 = .5*(f3 - f2), w2 = 1. - w0 - w1 - w3; vec2 b0 = 1./6.*(1. - f)*(1. - f)*(1. - f), b1 = 1./6.*(4. - 6.*f2 + 3.*f3), b2 = 1./6.*(1. + 3.*f + 3.*f2 - 3.*f3), b3 = f3/6.; vec2 g0 = b0 + b1, g1 = b2 + b3, h0 = p - 1. + b1/g0 + .5, h1 = p + 1. + b3/g1 + .5; h0 /= s; h1 /= s;
          return (texture(t, vec2(h0.x, h0.y))*g0.x + texture(t, vec2(h1.x, h0.y))*g1.x)*g0.y + (texture(t, vec2(h0.x, h1.y))*g0.x + texture(t, vec2(h1.x, h1.y))*g1.x)*g1.y; }
        float frW(float c){ float g = sqrt(1.333*1.333 - 1. + c*c); float a = (g - c)/(g + c), b = (c*(g + c) - 1.)/(c*(g - c) + 1.); return .5*a*a*(1. + b*b); }
        vec2 cUV(vec3 Q){ vec3 T0 = refract(-D_SPOT, vec3(0., 1., 0.), .75); return (Q.xz - T0.xz/-T0.y*(YW_ - Q.y))*vec2(.5, 1.) + .5; }
        // havets finaste krusningar, 3 till 24 mm, räknas direkt i bildpunkten: de är finare än vågkartan och hackar upp solglittret. z = det som är för fint för att synas
        vec3 krus(vec2 p, float px){ p += (textureLod(tNoise, p*2.9 + uTime*.005, 3.2).rg + textureLod(tNoise, p*7.3 - uTime*.008, 3.2).gr*.4 - .7)*.024; /* böjda krusningar: raka bildar ett rutnät i glittret */ vec2 g = vec2(0.); float lost = 0.; for(int i = 0; i < 14; i++){ vec4 K = uKr[i]; float w = 1. - smoothstep(1.005, 2.639, px*K.z); g += K.xy*cos(dot(K.xy, p)*K.z + float(i*i)*1.7 - K.w*uTime)*w; lost += 1. - w*w; } return vec3(g, lost); }
        // emaljen under vattnet: kaustik med en aning regnbåge i kanten, ljus som studsar mellan vita väggar
        vec3 under(vec3 Q, vec3 n, float path, vec3 T){ float dep = YW_ - Q.y, k = sat(dep/.43); vec2 uv = cUV(Q); vec2 dr = vec2(.0006, .0009)*(1. - .85*uSea); vec2 ca = bic(tC, uv - dr).rg, cb = bic(tC, uv).rg, cc = bic(tC, uv + dr).rg; vec3 C = mix(vec3(ca.g, cb.g, cc.g), vec3(ca.r, cb.r, cc.r), smoothstep(.25, 1., k)); C = mix(vec3(1.), C, smoothstep(.02, .22, k));
          vec3 Ls = -refract(-D_SPOT, vec3(0., 1., 0.), .75); float nl = sat(dot(n, Ls)); float cav = .60 + .40*(1. - k) - .10*pow(sat(1. - n.y), 2.);
          vec4 nz = texture(tNoise, Q.xz*2.3 + Q.y); vec3 alb = vec3(.86,.855,.835)*(.97 + .05*nz.r);
          // proppen: ett välvt kromlock, en mörk springa och en kromad ring. Den sjunker undan när karet blir hav
          vec2 dq = Q.xz - vec2(.60, 0.); float rd = length(dq), kv = 1. - smoothstep(.05, .40, uSea), pw = clamp(fwidth(rd), .0003, .006)*.6, lock = smoothstep(.0293 + pw, .0293 - pw, rd), ring = smoothstep(.0357 + pw, .0357 - pw, rd)*smoothstep(.0308 - pw, .0308 + pw, rd); alb *= 1. - kv*(.45*smoothstep(.050, .0355, rd) + .5*smoothstep(.0360, .0350, rd)); alb = mix(alb, vec3(.02), smoothstep(.0309 + pw, .0309 - pw, rd)*kv);
          vec3 E = lSoft*.70*cav + lAmb*.62*cav + lWin*.17*cav*(.75 + .25*C) + lSpot*(nl*C*1.25 + .20*cav)*spotMask(Q) + lBulb*(C*1.05*sat(n.y + .15) + .28*cav); E += lBath*uGlow*(.52*cav + .62*(C - .25)*sat(n.y*.8 + .35));
          vec3 ab = exp(-(path + dep*1.15)*vec3(.62, .15, .13)*uTint), c = alb*E; float kr = max(lock, ring)*kv; if(kr > .001){ vec2 dr2 = dq/max(rd, 1e-4); vec3 nd = normalize(vec3(dr2*(lock > ring ? rd*8. + 1.6*pow(rd/.029, 14.) : (rd - .0332)*420./(1. + pw*1500.)), 1.).xzy), r = reflect(T, nd); float up = sat(r.y);
            vec3 cr = lSoft*mix(.10, 1.15, smoothstep(.45, .95, up)) + lAmb*.7 + lWin*(.07 + .42*smoothstep(.25, .6, up)*smoothstep(.93, .66, up)) + lSpot*(.10 + 5.*pow(sat(dot(r, Ls)), 70.))*spotMask(Q) + lBulb*(.12 + 4.*pow(sat(dot(r, Ls)), 40.)) + lBath*uGlow*mix(.72, .10, smoothstep(.62, .97, up)); c = mix(c, cr*vec3(.80,.81,.82), kr); /* i skenet speglar locket karets ljusa väggar vid kanten och det mörka rummet i mitten */ } return c*ab; }
        void main(){ vec2 uv = vP.xz*vec2(.5, 1.) + .5; vec4 h = bic(tH, uv); vec3 V = normalize(camP - vP); float dist = length(camP - vP); vec2 sl = h.yz;
          vec2 mi = (texture(tNoise, vP.xz*1.9 + uTime*vec2(.011, .007)).rg + texture(tNoise, vP.xz*2.7 - uTime*vec2(.009, .012)).gr - 1.)*.010; sl += mi*(1. - uSea); float fint = 0.;
          if(uSea > .001){ float px = max(length(dFdx(vP.xz)), length(dFdy(vP.xz))); float am = .080*(.35 + 1.2*texture(tNoise, vP.xz*.55 + uTime*.004).b); vec3 kr = krus(vP.xz + sl*.012, px); float kf = uSea*uSea; kf *= kf*uSea; sl += kr.xy*am*kf; fint = kr.z*am*am*.5*kf; } // de finaste kommer först när botten har slocknat, annars slits ljusnätet på botten sönder
          // menisken: vattnet kryper upp de sista millimetrarna mot emaljen
          vec2 rn = normalize(vP.xz/vec2(.83, .185) + 1e-5); float ed = (1. - vR)*.42; float me = exp(-ed/.0032); sl -= rn*me*.9*(1. - uSea);
          vec3 N = normalize(vec3(-sl.x, 1., -sl.y)); float nv = max(dot(N, V), .015); float F = frW(nv);
          vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 T = refract(-V, N, .7502);
          float lka = 0.; vec3 lp = vec3(0.); if(uLk[0].x < 9.){ vec3 lu = lSoft*.62 + lAmb*.6 + lSpot*spotMask(vP)*.35 + lWin*.15 + uSea*vec3(.30,.215,.300)*.8; lp = lykt(vP, R, lu, .10 + .10*uSea, lka); } // de två lyktorna i spegeln
          vec3 refl = vec3(0.), u = vec3(0.), col; if(uSea < .999){
          // spegling: först karets egen kant, annars studion
          float tr = (.70 + .10*smoothstep(-.1, -.9, vP.x) - vP.y)/max(R.y, .02); vec3 H = vP + R*tr; float hit = tubF(vec3(H.x, min(H.y, .69), H.z)); vec3 en = envR(vP, R, .03, 1.); 
          { float lo = 0., hi = tr; for(int i = 0; i < 7; i++){ float m = .5*(lo + hi); vec3 q = vP + R*m; q.y = min(q.y, .69); if(tubF(q) > 0.) hi = m; else lo = m; } vec3 q = vP + R*lo; float a = sat((q.y - YW_)/.1); vec3 rim = vec3(.86,.85,.82)*(lSoft*(.40 + .35*a) + lAmb*.55 + lSpot*.18 + lWin*.10 + lBath*(.62 - .25*a) + lBulb*.30); refl = mix(en, rim, smoothstep(-.02, .05, hit)); }
          refl += lSpot*spotMask(vP)*specL(N, V, D_SPOT, .06, vec3(1.))*.9*(1. - smoothstep(.05, .40, uSea)); { vec3 l = P_LAMP - vP; float d2 = dot(l, l); refl += lBulb*1.9/d2*specL(N, V, l/sqrt(d2), .05, vec3(1.))*.6; }
          // brytning: halvera fram punkten där strålen möter emaljen
          float lo = 0., hi = (vP.y - YB_)/max(-T.y, .04), fl = -1., fh = 1.; for(int i = 0; i < 9; i++){ float m = .5*(lo + hi), f = tubF(vP + T*m); if(f > 0.){ hi = m; fh = f; } else { lo = m; fl = f; } } lo = mix(lo, hi, fl/(fl - fh)); vec3 Q = vP + T*lo; vec3 nq = tubN(Q); // nio halveringar och en rät linje på slutet ger samma punkt som tretton
          u = under(Q, nq, lo, T); if(uLk[0].x < 9.){ vec3 T0 = refract(-D_SPOT, vec3(0., 1., 0.), .75); u *= lskugga(Q.xz - T0.xz/-T0.y*(YW_ - Q.y)); } u += lBath*uGlow*(1. - exp(-lo*1.4))*.10;                        // lite sken i själva vattnet
          } refl = refl*(1. - lka) + lp; col = mix(u, refl, F);
          // hav: samma yta, men djupet blir mörkt och morgonljuset kommer lågt från sidan
          if(uSea > .001){ vec2 hz = normalize(R.xz + 1e-5), sz = normalize(sSun.xz); float az = dot(hz, sz)*.5 + .5, y = sat(R.y); const vec3 zen = vec3(.050,.092,.200), mid = vec3(.41,.246,.326), hor = vec3(.871,.474,.352), hs = vec3(1.9,1.06,.48);
            vec3 sk = mix(mix(hor, hs, pow(az, 4.)), mid, smoothstep(.02, .34, y)); sk = mix(sk, zen, smoothstep(.20, .82, y)); sk *= mix(vec3(1.), vec3(.50,.66,.82), uDag); sk += vec3(2.2,1.05,.44)*(1. - .45*uDag)*pow(sat(dot(R, sSun)), 24.); sk = sk*(1. - lka) + lp;
            vec3 se = mid*.55 + hor*.45; vec3 body = vec3(.012,.034,.042)*se*1.4 + vec3(.022,.080,.082)*se*sat(.30 + h.x*22.); body = mix(body, vec3(.010,.040,.052)*(.75 + 14.*max(h.x, 0.)), uDag); if(uLk[0].x < 9.) body += lsken(vP.xz)*(.10 + .16*sat(.5 + h.x*30.)); float Fs = .02 + .98*pow(1. - nv, 5.); vec3 sc = mix(mix(u*exp(-vec3(3.7,1.75,1.6)*2.6*uSea*uSea), body, smoothstep(.04, .72, uSea)), mix(refl, sk, smoothstep(.0, .56, uSea)), mix(F, Fs, uSea)); // det blir djupt: vattnet släcker det röda först, sedan botten, sedan tar himlen över ytan
            vec3 Hh = normalize(sSun + V); float nh = sat(dot(N, Hh)); float fk = smoothstep(.04, .30, Fs), w0 = mix(.0031, .0015, fk), sw = sqrt(w0 + 2.5*fint); sc += (vec3(9.,5.,2.6)*55.*w0/(sw*sw)*smoothstep(.55, .98, uSea)*smoothstep(sw, sw*.72, length(R - sSun))*(.05 + min(Fs, .12)) + vec3(9.,4.,1.75)*ggx(nh, sqrt(.05*.05 + fint))*mix(.05, .012, fk)*(.05 + Fs))*uSea*uSol; /* solens skiva, liten och skarp: det är den som glittrar. Där krusningarna är finare än en bildpunkt blir skivan bredare och svagare */ col = sc; }
          o = vec4(enc(col), 1.); }` })); this.mesh.frustumCulled = false;
  }
  // tid (w), lugn 0..1, hav 0..1, och tiderna sedan de senaste dropparna
  update(t, { calm = 1, sea = 0, dag = 0, sol = 1, drops = [], L = null } = {}) {
    const r = this.ctx.r, u = this.pH.u; u.t.value = t; u.calm.value = calm; u.sea.value = sea; this.u.uSea.value = sea; this.u.uDag.value = dag; this.u.uSol.value = sol; /* dag: kväll 0, nästa scens blågröna hav 1. sol: solgatans styrka */ for (let i = 0; i < ND; i++) drops[i] ? this.drops[i].set(...drops[i]) : this.drops[i].set(0, 0, -1, 0);
    this.pH.render(r, this.H); this.mip(this.H); const p = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.C); r.setClearColor(0, 0); r.clear(); this.cu.dep.value = 0.43; this.cu.chan.value.set(1, 0, 0, 0); this.C.texture.generateMipmaps = false; r.render(this.cs, this.cam0); this.cu.dep.value = 0.19; this.cu.chan.value.set(0, 1, 0, 0); this.C.texture.generateMipmaps = true; r.render(this.cs, this.cam0); r.setRenderTarget(p); r.autoClear = ac;
  }
  mip() {}
  // ytans höjd och lutning i en punkt, samma summa av vågor som i pH. Korta vågor, mindre än en flotte, räknas nästan bort
  hojd(x, z, t, calm, sea) {
    const u = this.pH.u; let h = 0, gx = 0, gz = 0; const f = (k) => 1 / (1 + (k * 0.030) ** 2);
    u.K.value.forEach((K, i) => { const a = K.x * x + K.y * z + K.w - K.z * t * 0.42, A = u.A.value[i] * calm * f(Math.hypot(K.x, K.y)), c = A * Math.cos(a); h += A * Math.sin(a); gx += K.x * c; gz += K.y * c; });
    if (sea > 0.001) u.K2.value.forEach((K, i) => { const a = K.x * x + K.y * z + K.w - K.z * t * 0.40, e = Math.exp(Math.sin(a) - 1), A = u.A2.value[i] * sea * f(Math.hypot(K.x, K.y)), c = A * e * Math.cos(a); h += A * (e - 0.47); gx += K.x * c; gz += K.y * c; });
    return [h, gx, gz];
  }
  dispose() { this.H.dispose(); this.C.dispose(); this.ring.dispose(); this.pH.dispose(); this.cm.geometry.dispose(); this.cm.material.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
