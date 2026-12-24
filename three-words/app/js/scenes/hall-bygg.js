// Former och texturer till salen: kolvar, cylindrar, ånga, landskap, turbinen, skyltarna, mätarna, notorna.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON, HASH } from '../engine/glsl.js';
import { rng, clamp, lerp, TAU } from '../engine/math.js';
import { drawTexture, RoundedBoxGeometry } from '../lib/studio.js';
import { F, GRID, ROOM_GLSL } from './hall-glas.js';

// ---------- brus som textur (sömlöst) ----------
export const noiseTex = (ctx) => ctx.shared('hall:brus', () => {
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(21);
  [[4, 6], [8, 5], [32, 3], [64, 1]].forEach(([f0, oct], ch) => {
    const a = new Float32Array(N * N); let amp = 1, sum = 0, fr = f0;
    for (let o = 0; o < oct && fr <= 128; o++, fr *= 2, amp *= 0.55) { const L = Float32Array.from({ length: fr * fr }, () => r()); sum += amp;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x / N) * fr, v = (y / N) * fr, i = u | 0, j = v | 0, fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), i1 = (i + 1) % fr, j1 = (j + 1) % fr; a[y * N + x] += amp * lerp(lerp(L[j * fr + i], L[j * fr + i1], sx), lerp(L[j1 * fr + i], L[j1 * fr + i1], sx), sy); } }
    let lo = 1e9, hi = -1e9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < a.length; i++) d[i * 4 + ch] = Math.round(((a[i] - lo) / (hi - lo)) * 255);
  });
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
});
export const noise3 = (ctx) => ctx.shared('hall:brus3', () => {
  const N = 40, d = new Uint8Array(N * N * N), a = new Float32Array(N * N * N), r = rng(5); let amp = 1;
  for (const fr of [5, 10, 20]) { const L = Float32Array.from({ length: fr ** 3 }, () => r()), S = (f) => f * f * (3 - 2 * f);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x / N) * fr, v = (y / N) * fr, w = (z / N) * fr, i = u | 0, j = v | 0, k = w | 0, a1 = S(u - i), b1 = S(v - j), c1 = S(w - k), I = (i + 1) % fr, J = (j + 1) % fr, K = (k + 1) % fr, q = (p, s, t) => L[t * fr * fr + s * fr + p];
      a[(z * N + y) * N + x] += amp * lerp(lerp(lerp(q(i, j, k), q(I, j, k), a1), lerp(q(i, J, k), q(I, J, k), a1), b1), lerp(lerp(q(i, j, K), q(I, j, K), a1), lerp(q(i, J, K), q(I, J, K), a1), b1), c1); } amp *= 0.5; }
  let lo = 1e9, hi = -1e9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < a.length; i++) d[i] = ((a[i] - lo) / (hi - lo)) * 255;
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
});

// ---------- rotationskroppar ----------
// prof: [[r, y, nr, ny], …] nedifrån och upp
function lathe(prof, seg) {
  const n = prof.length, P = new Float32Array(n * (seg + 1) * 3), N = new Float32Array(n * (seg + 1) * 3), I = [];
  for (let i = 0; i < n; i++) for (let j = 0; j <= seg; j++) { const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a), q = (i * (seg + 1) + j) * 3, [r, y, nr, ny] = prof[i], l = Math.hypot(nr, ny) || 1; P.set([r * c, y, r * s], q); N.set([(nr / l) * c, ny / l, (nr / l) * s], q); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; if (prof[i][0] > 1e-6) I.push(a, c, b); if (prof[i + 1][0] > 1e-6) I.push(b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(I); return g;
}
// mjuk profil genom några få punkter [r, y], med rätt normaler
const spun = (pts, n) => { const c = new THREE.CatmullRomCurve3(pts.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal'); return Array.from({ length: n + 1 }, (_, i) => { const p = c.getPoint(i / n), d = c.getTangent(i / n); return [i === n ? 0 : Math.max(p.x, 1e-4), p.y, d.y, -d.x]; }); };
// kolvens ytterprofil ur samma mjuka union av kula och hals som i shadern
const sdf = (r, y) => { const s = Math.hypot(r, y - F.C) - F.R, n = Math.max(r - F.N, F.C - y), h = Math.max(F.K - Math.abs(s - n), 0) / F.K; return Math.min(s, n) - h * h * F.K * 0.25; };
export function flaskGeo(seg, na, nb) {
  const e = 1e-4, nrm = (r, y) => [sdf(r + e, y) - sdf(r - e, y), sdf(r, y + e) - sdf(r, y - e)], P = [], rb = Math.sqrt(F.R ** 2 - F.C ** 2);
  P.push([0, 0, 0, -1], [rb - 0.006, 0, 0, -1], [rb - 0.0012, 0.0008, 0.6, -0.8], [rb + 0.0022, 0.0035, 0.85, -0.5]);
  const a0 = Math.asin((0.0075 - F.C) / F.R), yj = 0.4, a1 = 1.12;
  for (let i = 0; i <= na; i++) { const a = lerp(a0, a1, i / na), r = Math.cos(a) * F.R, y = F.C + Math.sin(a) * F.R; let lo = 0, hi = F.R; const Y = y; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (sdf(m, Y) > 0) hi = m; else lo = m; } P.push([lo, Y, ...nrm(lo, Y)]); void r; }
  const yS = P[P.length - 1][1]; for (let i = 1; i <= nb; i++) { const y = lerp(yS, yj, Math.pow(i / nb, 0.9)); let lo = 0, hi = F.R; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (sdf(m, y) > 0) hi = m; else lo = m; } P.push([lo, y, ...nrm(lo, y)]); }
  const N = F.N, T = F.T; P.push([N, T - 0.02, 1, 0], [N + 0.001, T - 0.014, 1, -0.6], [N + 0.006, T - 0.0095, 0.8, -0.5], [N + 0.0075, T - 0.006, 1, 0], [N + 0.006, T - 0.002, 0.7, 0.7], [N + 0.002, T, 0, 1], [N - F.W, T - 0.001, -0.3, 1], [N - F.W, T - 0.0015, 0, 1], [0, T - 0.0015, 0, 1]);
  return lathe(P, seg);
}
// hög cylinder: y 0..0.5 är foten (skalas inte), y 1 är överkanten. Se cylMat
export function cylGeo(seg) { return lathe([[0, 0, 0, -1], [0.94, 0, 0, -1], [0.985, 0.03, 0.7, -0.7], [1, 0.1, 1, 0], [1, 0.45, 1, 0], [1, 0.8, 1, 0], [1, 0.95, 1, 0], [0.995, 1, 0.8, 0.6], [0.98, 1.02, 0, 1], [0.95, 1.02, 0, 1], [0.945, 1, 0, 1], [0, 1, 0, 1]], seg); }

export function instanced(geo, attrs, n) { // attrs: { namn: [storlek, Float32Array] }
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  for (const k in attrs) { const a = new THREE.InstancedBufferAttribute(attrs[k][1], attrs[k][0]); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = n; return g;
}
const SM = (o) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...o });
const HEAD = `precision highp float; precision highp int; precision highp sampler2D; ${COMMON}${HASH}`;
const PREM = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

// ---------- lampan under varje kolv ----------
export function pucks(u, n, attrs) {
  const g = instanced(lathe([[0.092, 0, 1, 0], [0.092, 0.013, 1, 0], [0.0895, 0.0165, 0.7, 0.7], [0.086, 0.0175, 0, 1], [0.081, 0.0175, 0, 1], [0.0805, 0.0185, 0, 1], [0, 0.0185, 0, 1]], 40), attrs, n);
  const m = new THREE.Mesh(g, SM({ uniforms: u, defines: { KOLVAR: 1 }, vertexShader: 'in vec3 iPos; in float iId; uniform sampler2D uSt; out vec3 vP, vN, vW; flat out vec4 sA, sC; void main(){ vP = position; vN = normal; vW = position + vec3(iPos.x, 0., iPos.z); sA = texelFetch(uSt, ivec2(int(iId+.5),0),0); sC = texelFetch(uSt, ivec2(int(iId+.5),2),0); gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }',
    fragmentShader: `${HEAD}${ROOM_GLSL} in vec3 vP, vN, vW; flat in vec4 sA, sC; out vec4 o; void main(){ vec3 d = normalize(vW - cameraPosition), n = normalize(vN); float r = length(vP.xz), Fr = .05 + .95*pow(1. - max(-dot(d, n), 0.), 5.); vec3 c = vec3(.006) + room(vW, reflect(d, n), .3)*Fr*.8 + room(vW, n, 3.)*.03; float l = smoothstep(.0815, .0800, r)*step(.5, n.y); c += l*sC.rgb*sA.a*(.55 + .6*smoothstep(.081, .073, r)); c = mix(uHaze, c, exp(-length(vW - cameraPosition)*uFog)); o = vec4(c, 1.); }` }));
  m.frustumCulled = false; return m;
}
// ---------- ånga ur halsarna ----------
export function steam(u, n, attrs, { w = 0.34, h = 0.95 } = {}) {
  const q = new THREE.PlaneGeometry(1, 1, 1, 6); q.translate(0, 0.5, 0); const g = instanced(q, attrs, n), U = { ...u, uDim: { value: new THREE.Vector2(w, h) }, uAmt: { value: 1 } };
  const m = new THREE.Mesh(g, SM({ uniforms: U, ...PREM, defines: { KOLVAR: 1 }, vertexShader: 'in vec3 iPos; in float iId; uniform sampler2D uSt; uniform vec2 uDim; uniform float uAmt; out vec2 vU; out float vDist; flat out vec4 sA, sB, sC, sD; void main(){ int i = int(iId+.5); sA = texelFetch(uSt, ivec2(i,0),0); sB = texelFetch(uSt, ivec2(i,1),0); sC = texelFetch(uSt, ivec2(i,2),0); sD = texelFetch(uSt, ivec2(i,3),0); if(sC.a*uAmt < .01){ gl_Position = vec4(2., 2., 2., 1.); return; } vU = vec2(position.x*2., position.y); vec3 r = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]) + 1e-6); vec3 W = iPos + vec3(0., .455, 0.) + r*position.x*uDim.x + vec3(0., position.y*uDim.y, 0.); vDist = length(W - cameraPosition); gl_Position = projectionMatrix*viewMatrix*vec4(W, 1.); }',
    fragmentShader: `${HEAD}${ROOM_GLSL} in vec2 vU; in float vDist; flat in vec4 sA, sB, sC, sD; uniform float uAmt; out vec4 o; void main(){ float y = clamp(vU.y, 0., 1.), sp = uW*(.13 + .05*sC.a), s = sD.x*7.; vec2 q = vec2(vU.x*.42, y*.62 - sp);
      vec2 wa = (texture(uN, q*.55 + s).rg - .5)*(.10 + .55*y); float x = vU.x + wa.x*1.7 + .10*y*sin(s*3. + uW*.5); float wd = .13 + .62*pow(y, .8); float a = exp(-sq(x/wd)*2.6)*smoothstep(0., .05, y)*pow(1. - y, 1.6);
      float n = texture(uN, vec2(x*.34, q.y) + wa*.35 + s).r, m = texture(uN, vec2(x*.8, q.y*1.9 - uW*.05) + wa + s*1.7).g; a *= smoothstep(.30, .92, n*.72 + m*.42 + .10*(1. - y)); a *= sC.a*uAmt; a = sat(a*.95); vec3 c = (sB.rgb*(.85*exp(-y*3.2) + .10) + vec3(.030, .036, .044))*sA.a + vec3(.004, .006, .009)*uWin; a *= smoothstep(.15, .9, vDist); o = vec4(c*a*1.5, a*.62); }` }));
  m.frustumCulled = false; m.renderOrder = 30; m.U = U; return m;
}
// mjukt sken i diset kring varje tänd kolv
export function halos(u, n, attrs) {
  const g = instanced(new THREE.PlaneGeometry(1, 1), attrs, n), U = { ...u, uAmt: { value: 1 } };
  const m = new THREE.Mesh(g, SM({ uniforms: U, ...ADD, depthTest: false, defines: { KOLVAR: 1 }, vertexShader: 'in vec3 iPos; in float iId; uniform sampler2D uSt; out vec2 vU; flat out vec3 vC; void main(){ int i = int(iId+.5); vec4 a = texelFetch(uSt, ivec2(i,0),0), b = texelFetch(uSt, ivec2(i,1),0); vC = b.rgb*a.a; if(a.a < .01){ gl_Position = vec4(2., 2., 2., 1.); return; } vU = position.xy*2.; vec4 v = viewMatrix*vec4(iPos + vec3(0., .16, 0.), 1.); v.xy += position.xy*1.25; v.z += .2; gl_Position = projectionMatrix*v; }',
    fragmentShader: `${HEAD} in vec2 vU; flat in vec3 vC; uniform float uAmt; out vec4 o; void main(){ float r = length(vU); if(r > 1.) discard; float a = pow(1. - r, 2.6); o = vec4(vC*a*.024*uAmt, 0.); }` }));
  m.frustumCulled = false; m.renderOrder = 31; m.U = U; return m;
}

// ---------- året under golvet: en pelare per kvart, 96 per dygn ----------
export function landMesh(u, rows = 150) {
  const b = new THREE.CylinderGeometry(0.021, 0.021, 1, 10, 1); b.translate(0, -0.5, 0); const P = b.attributes.position, keep = Array.from(b.index.array).reduce((o, _, i, a) => { if (i % 3 === 0 && ![a[i], a[i + 1], a[i + 2]].every((k) => P.getY(k) < -0.5)) o.push(a[i], a[i + 1], a[i + 2]); return o; }, []); b.setIndex(keep); // utan botten
  const g = new THREE.InstancedBufferGeometry(); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.instanceCount = 96 * rows;
  const m = new THREE.Mesh(g, SM({ uniforms: u, defines: { KOLVAR: 1 }, vertexShader: `precision highp float; precision highp int; precision highp sampler2D; ${COMMON}${HASH}${ROOM_GLSL} out vec3 vW, vN; out float vV, vH, vR, vO; void main(){ int q = gl_InstanceID % 96, j = gl_InstanceID/96; float row = floor(uScroll) - 24. + float(j); float v = speed(vec2(float(q), row)); vV = v; float top = -2.50 + v*.092 + .05*hash12(vec2(float(q), row)); vH = position.y*3.; vR = length(position.xz)/.021; vec3 W = vec3((float(q) - 47.5)*LX, top + position.y*3., -(row - uScroll)*LZ); vO = still(W.z, hash12(vec2(float(q), row) + 3.)); W += vec3(position.x, 0., position.z); vW = W; vN = normal; gl_Position = projectionMatrix*viewMatrix*vec4(W, 1.); }`,
    fragmentShader: `${HEAD}${ROOM_GLSL} uniform vec4 uShade, uEmber; uniform vec3 uRes; in vec3 vW, vN; in float vV, vH, vR, vO; out vec4 o; void main(){ float v0 = max(vV, 0.), k = pow(v0/21., 1.7); vec3 c; vec3 V = vW - cameraPosition; float D = length(V); if(uPick.w > .5) k = mix(k*.035, 1.7, smoothstep(.75, .45, abs(v0 - uPick.x))*step(.5, v0 + uPick.y));
      // staven leder ljuset: starkast i toppen, sjunker undan nedåt. Tänd bara så mycket som farten räcker
      if(vN.y > .5) c = LAMP*(.006 + 6.5*k)*(.55 + .75*max(1. - vR*vR, 0.)); else { float ed = pow(max(1. - abs(dot(normalize(V), normalize(vN))), 0.), 1.5), hh = min(vH, 0.); c = LAMP*k*(1.15*exp(hh/.05) + .28*exp(hh/.34))*(.55 + .9*ed) + vec3(.0035, .0045, .0065)*exp(hh/.6)*(.3 + ed); }
      vec2 sp = gl_FragCoord.xy/uRes.xy; vec2 e = (sp - uShade.xy)/uShade.zw; c *= 1. - uRes.z*.90*exp(-pow(max(dot(e, e), 1e-6), 1.8)); c *= mix(1., uEmber.w, uEmber.x*max(smoothstep(uEmber.y, uEmber.z, sp.x), .62*smoothstep(.20, .02, sp.y))); float pt = step(uRes.x, uRes.y); c *= mix(1., smoothstep(-.02 + .06*pt, .24 + .07*pt, sp.y), min(uRes.z*6., 1.)*(.75 + .19*pt)); /* mörkare bakom repliken, högre upp på stående skärm där den tar fyra rader */ c *= exp(-max(D - 1.6, 0.)*.075)*smoothstep(3.4, 2.2, vW.z)*(.012 + .988*vO); o = vec4(max(c, 0.), 1.); }` }));
  m.frustumCulled = false; return m;
}

// Publikens vridning i utforskarläget, mjukt begränsad så att kameran stannar inne i salen och utanför glaset
export function safeOrbit(k, o, y0 = 9, y1 = 9) {
  if (!o) return null; const soft = (x, a) => a * Math.tanh(x / a), yaw = o.yaw < 0 ? soft(o.yaw, y0) : soft(o.yaw, y1), v = new THREE.Vector3(k.p[0] - k.l[0], k.p[1] - k.l[1], k.p[2] - k.l[2]), sp = new THREE.Spherical().setFromVector3(v), R0 = sp.radius; sp.theta += yaw; sp.phi = clamp(sp.phi + o.pitch, 0.06, 1.62); const pitch = sp.phi - new THREE.Spherical().setFromVector3(v).phi; sp.radius = 1; v.setFromSpherical(sp);
  let m = 1e3; for (const [d, l, a, b] of [[v.x, k.l[0], -8.0, 8.0], [v.y, k.l[1], 0.07, 6.5], [v.z, k.l[2], -26, 14.5]]) if (Math.abs(d) > 1e-4) m = Math.min(m, ((d > 0 ? b : a) - l) / d); return { yaw, pitch, dolly: Math.min(o.dolly || 0, Math.log(Math.max(m, 0.2) / R0)) };
}

// Ljusytorna finns bara för speglingarnas skull. Vänder publiken kameran mot dem ska de inte synas rakt igenom glaset
const _d = new THREE.Vector3();
export function hideBars(u, cam) { cam.getWorldDirection(_d); const f = (x, a) => { x = clamp((x - a) / 0.4); return 1 - 0.92 * x * x * (3 - 2 * x); }; u.uBars.value.x *= f(Math.abs(_d.x), 0.40); u.uBars.value.y *= f(_d.z, 0.0); }

// stående skärm: backa kameran längs blicken så att motivet får plats på bredden
export const pull = (k, m) => { for (let i = 0; i < 3; i++) k.p[i] = k.l[i] + (k.p[i] - k.l[i]) * m; };

// Utforskarens reglagepanel ligger ovanpå bilden: till höger på bred skärm, längst ned på smal. Ger den fria ytans högra och nedre kant, andelar av bilden.
// high = panelens ungefärliga höjd i bildpunkter, när sidan inte har någon panel att mäta (labbet)
export function freeArea(ctx, high) {
  const W = ctx.overlay.w, H = ctx.overlay.h, el = document.getElementById('panel'), r = el && !el.hidden ? el.getBoundingClientRect() : null, ok = r && r.width > 0;
  return W > 720 ? { x: (ok ? r.left : W - 330 - Math.max(W * 0.024, 12)) / W, y: 1 - 62 / H } : { x: 1, y: (ok ? r.top : H - 112 - high) / H };
}
// Förskjuten lins, som på en bälgkamera: det kameran ser på hamnar i (x, y) i stället för mitt i bilden. Perspektivet ändras inte. Anropas före aim
export function lens(cam, x = 0.5, y = 0.5) {
  if (x === 0.5 && y === 0.5) { if (cam.view && cam.view.enabled) cam.clearViewOffset(); return; }
  const W = 1000 * cam.aspect; cam.setViewOffset(W, 1000, (0.5 - x) * W, (0.5 - y) * 1000, W, 1000);
}

// ---------- tunna lysande linjer ----------
// Varje led ritas som en kapsel i bildplanet och blandas med max: hörnen blir runda, även där kurvan vänder tvärt.
// n punkter per tråd, seg trådar. color: linjär färg, width: bredd i meter
export class Line {
  constructor(n, { color = [0.62, 0.8, 1], width = 0.006, seg = 1, soft = 1, depth = false } = {}) {
    this.n = n; this.seg = seg; const N = n * seg, g = new THREE.InstancedBufferGeometry(); this.p = new Float32Array(N * 3); this.a = new Float32Array(N).fill(1); this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 4), 4, 1); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.b, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.b, 4, 4)); g.instanceCount = N - 1;
    this.u = { uC: { value: new THREE.Color(...color) }, uWd: { value: width }, uA: { value: 1 }, uPx: { value: 1 / 720 }, uSoft: { value: soft } };
    this.mesh = new THREE.Mesh(g, SM({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      // w: ljusstyrka. Negativ i trådens sista punkt (då börjar ingen led där)
      vertexShader: 'in vec4 iA, iB; uniform float uWd, uPx; out vec2 vQ; flat out vec2 vA, vB; flat out vec4 vW; void main(){ vec4 a = projectionMatrix*viewMatrix*vec4(iA.xyz, 1.), b = projectionMatrix*viewMatrix*vec4(iB.xyz, 1.); float as = projectionMatrix[1][1]/projectionMatrix[0][0], ab = iB.w < 0. ? -iB.w - 1. : iB.w; if(iA.w < 0. || a.w < .02 || b.w < .02 || iA.w + ab < .001){ gl_Position = vec4(2., 2., 2., 1.); return; } vec2 q = vec2(as, 1.), sa = a.xy/a.w*q, sb = b.xy/b.w*q, t = sb - sa; float l = length(t); t = l > 1e-6 ? t/l : vec2(1., 0.); float mn = uPx*1.15; vec2 w = uWd*projectionMatrix[1][1]*.5/vec2(a.w, b.w), W = max(w, vec2(mn)); vW = vec4(W, vec2(iA.w, ab)*min(w/mn, vec2(1.))); vA = sa; vB = sb; float e = position.x, r = mix(W.x, W.y, e)*3.; vQ = mix(sa - t*r, sb + t*r, e) + vec2(-t.y, t.x)*position.y*max(W.x, W.y)*3.; gl_Position = vec4(vQ/q, mix(a.z/a.w, b.z/b.w, e), 1.); }',
      fragmentShader: 'precision highp float; in vec2 vQ; flat in vec2 vA, vB; flat in vec4 vW; uniform vec3 uC; uniform float uA, uSoft; out vec4 o; void main(){ vec2 d = vB - vA, q = vQ - vA; float h = clamp(dot(q, d)/max(dot(d, d), 1e-12), 0., 1.), x = length(q - d*h)/mix(vW.x, vW.y, h); if(x > 3.) discard; float a = smoothstep(1.35, .55, x) + uSoft*.10*pow(1. - x/3., 2.); o = vec4(uC*a*uA*mix(vW.z, vW.w, h), 0.); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 40;
    // skärpedjupet läser djupbilden. Utan eget djup får tråden bakgrundens oskärpa, så kärnan skrivs även dit
    if (depth) { const m = this.mesh.material, d = new THREE.Mesh(g, SM({ uniforms: this.u, transparent: true, blending: THREE.NoBlending, colorWrite: false, depthWrite: true, side: THREE.DoubleSide, vertexShader: m.vertexShader, fragmentShader: 'precision highp float; in vec2 vQ; flat in vec2 vA, vB; flat in vec4 vW; uniform float uA; out vec4 o; void main(){ vec2 d = vB - vA, q = vQ - vA; float h = clamp(dot(q, d)/max(dot(d, d), 1e-12), 0., 1.); if(length(q - d*h)/mix(vW.x, vW.y, h) > 1.25 || uA*mix(vW.z, vW.w, h) < .15) discard; o = vec4(0.); }' })); d.frustumCulled = false; d.renderOrder = 41; this.mesh.add(d); }
  }
  set(i, x, y, z, a = 1) { const q = i * 3; this.p[q] = x; this.p[q + 1] = y; this.p[q + 2] = z; this.a[i] = a; }
  flush() { const { n, p, a } = this, B = this.b.array; for (let i = 0, N = a.length; i < N; i++) { const q = i * 3, o = i * 4, v = a[i] > 0 ? a[i] : 0; B[o] = p[q]; B[o + 1] = p[q + 1]; B[o + 2] = p[q + 2]; B[o + 3] = (i + 1) % n === 0 ? -1 - v : v; } this.b.needsUpdate = true; }
}
// frågetecken som streck: bågen, halsen och pricken
export function question(n) { const P = [], B = [[0.177, 0.483], [0.085, 0.391], [0, 0.35], [0, 0.205]], nA = Math.round(n * 0.72); for (let i = 0; i < n; i++) { if (i < nA) { const a = lerp(Math.PI * 0.97, -Math.PI * 0.25, i / (nA - 1)); P.push([Math.cos(a) * 0.25, 0.66 + Math.sin(a) * 0.25, 1]); } else { const v = (i - nA + 1) / (n - nA), w = 1 - v, c = [w * w * w, 3 * w * w * v, 3 * w * v * v, v * v * v]; P.push([0, 1].map((k) => B.reduce((o, p, j) => o + p[k] * c[j], 0)).concat(1)); } } return P; }

// ---------- varm rök kring kolvens botten: liten volym, gången stråle för stråle ----------
export function smokeMesh(u, n3, base) { // base: kolvens läge
  const g = new THREE.BoxGeometry(0.72, 0.94, 0.66); g.translate(0, 0.47, 0); const U = { ...u, u3: { value: n3 }, uB: { value: base }, uAmt: { value: 1 }, uJit: { value: 0 }, uHot: { value: 1 }, uKey: { value: 1 } };
  const m = new THREE.Mesh(g, SM({ uniforms: U, ...PREM, side: THREE.BackSide, depthTest: false, defines: { KOLVAR: 1 }, vertexShader: 'uniform vec3 uB; out vec3 vL; void main(){ vL = position; vec3 W = position + vec3(uB.x, 0.02, uB.z); gl_Position = projectionMatrix*viewMatrix*vec4(W, 1.); }',
    fragmentShader: `${HEAD} precision highp sampler3D; uniform sampler3D u3; uniform vec3 uB; uniform float uAmt, uJit, uW, uHot, uKey; in vec3 vL; out vec4 o; ${ROOM_GLSL.match(/const float FR[^;]+;/)[0]}
      float dens(vec3 p, vec3 c){ float s = length(p - c) - FR; float up = p.y - c.y; float r = length(p.xz); float sh = smoothstep(-.004, .012, s)*exp(-max(s, 0.)/(.020 + .055*smoothstep(-.12, .16, up)))*smoothstep(.34, .02, up)*smoothstep(-.20, -.10, up); float cl = exp(-sq(r/(.052 + .10*sat((p.y - .10)/.14)*.6)))*smoothstep(.09, .115, p.y)*smoothstep(c.y - .08, c.y - .20, p.y);
        sh *= mix(1., .30, smoothstep(.02, .15, p.z - c.z)); float d0 = max(sh, cl*1.25)*smoothstep(.36, .20, abs(p.x))*smoothstep(.33, .18, abs(p.z))*smoothstep(.94, .62, p.y); if(d0 < .01) return 0.; vec3 q = p*vec3(3.1, 2.0, 3.1) + vec3(0., -uW*.34, 0.); float a = texture(u3, q*.55 + vec3(.1, -uW*.05, .3)).r; float n = texture(u3, q + a*.55).r, k = texture(u3, q*2.3 - vec3(0., uW*.22, 0.) + a).r; return d0*mix(smoothstep(.34, .86, n*.72 + k*.36 + .05), .60, .80*exp(-sq(r/.075))*smoothstep(.27, .13, p.y)); }
      void main(){ vec3 ro = cameraPosition - vec3(uB.x, .02, uB.z), rd = normalize(vL - ro); vec3 h0 = vec3(-.36, 0., -.33), h1 = vec3(.36, .94, .33), a = (h0 - ro)/rd, b = (h1 - ro)/rd; float t0 = max(max(min(a.x,b.x), min(a.y,b.y)), max(min(a.z,b.z), 0.)), t1 = min(min(max(a.x,b.x), max(a.y,b.y)), max(a.z,b.z)); vec3 c = vec3(0., uB.y - .02 + FC, 0.);
        vec3 q = ro - c; float bq = dot(q, rd), D = bq*bq - dot(q, q) + FR*FR; if(D > 0.) t1 = min(t1, -bq - sqrt(D)); if(t1 <= t0) discard; const int N = 30; float dt = (t1 - t0)/float(N), j = hash12(gl_FragCoord.xy + uJit*173.); vec3 col = vec3(0.); float T = 1.;
        for(int i = 0; i < N; i++){ vec3 p = ro + rd*(t0 + (float(i) + j)*dt); float d = dens(p, c)*uAmt; if(d > .002){ float l = length(p - vec3(0., .10, 0.)); vec3 L = vec3(1., .42, .11)*uHot*(2.9*exp(-l/.070) + .42*exp(-l/.13)) + vec3(.050, .067, .090)*uKey*(.4 + 1.2*sat((p.y - .1)*1.6)); float x = 1. - exp(-d*dt*17.); col += T*x*L; T *= 1. - x; if(T < .03) break; } }
        o = vec4(col, 1. - T); }` }));
  m.frustumCulled = false; m.renderOrder = 20; m.U = U; return m;
}

// ---------- tunt glas (rör, lampglob): bara spegling i ytan, och ånga inuti ----------
export const thinGlass = (u, kind, { steam: st = 0, amber = 0 } = {}) => { const U = { ...u, uFill: { value: 0 }, uFlow: { value: 0 }, uTint: { value: new THREE.Color(0, 0, 0) } }; const m = SM({ uniforms: U, ...PREM, depthWrite: true, defines: { [kind]: 1, ...(st ? { ANGA: 1 } : {}), ...(amber ? { OLJA: 1 } : {}) }, vertexShader: 'out vec3 vW, vN; out vec2 vU; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix)*normal; vU = uv; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: `${HEAD}${ROOM_GLSL} uniform float uFill, uFlow; uniform vec3 uTint; in vec3 vW, vN; in vec2 vU; out vec4 o; void main(){ vec3 d = normalize(vW - cameraPosition), n = normalize(vN); float c = max(-dot(d, n), 0.), Fr = .04 + .96*pow(1. - c, 5.), Rw = 2.*Fr/(1. + Fr); vec3 r = reflect(d, n); vec3 col = env(vW, r, .08, -1)*Rw; float a = Rw*.85; float ed = pow(1. - c, 2.2); col += uTint*(.05 + ed*.5) + vec3(.080, .105, .140)*(uBars.x*.55 + uWin*.25)*ed*ed; a += ed*.16;
    #ifdef ANGA
    float s = vU.x; float v = texture(uN, vec2(s*3.2 - uFlow*.55, vU.y*.5)).r*.7 + texture(uN, vec2(s*7. - uFlow*1.1, vU.y + .3)).g*.5; float f = smoothstep(uFill, uFill - .12, s)*mix(.46, 1., smoothstep(.32, .88, v))*pow(c, .8); col += f*vec3(.20, .23, .27)*(1. - a); a = a + f*.60*(1. - a); col += vec3(.80, .88, 1.)*(.10 + .55*uBars.x)*(pow(max(dot(r, normalize(vec3(-.42, .72, .55))), 0.), 90.) + .5*pow(max(dot(r, normalize(vec3(.80, .22, .55))), 0.), 60.));
    #endif
    o = vec4(col, sat(a)); }` }); m.U = U; return m; };

// ---------- skyltarna: GHS02 (låga) och GHS08 (hälsofara) ----------
export function signTex(kind) {
  return drawTexture(512, 512, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4); const a = 340; g.fillStyle = '#c8102e'; rr(g, -a / 2, -a / 2, a, a, 14); g.fill(); g.fillStyle = '#f7f5ef'; rr(g, -a / 2 + 27, -a / 2 + 27, a - 54, a - 54, 4); g.fill(); g.restore(); g.fillStyle = '#0b0b0c'; g.translate(w / 2, w / 2);
    if (kind === 0) { // låga över ett streck
      g.beginPath(); g.moveTo(-8, 66); g.bezierCurveTo(-62, 60, -78, 10, -52, -28); g.bezierCurveTo(-46, -14, -38, -8, -32, -8); g.bezierCurveTo(-44, -52, -18, -88, 14, -112); g.bezierCurveTo(8, -84, 18, -66, 34, -46); g.bezierCurveTo(38, -58, 38, -66, 36, -76); g.bezierCurveTo(66, -46, 76, -4, 58, 32); g.bezierCurveTo(50, 50, 32, 64, 12, 66); g.bezierCurveTo(30, 50, 34, 30, 20, 8); g.bezierCurveTo(18, 18, 14, 22, 8, 24); g.bezierCurveTo(12, 0, 4, -14, -10, -28); g.bezierCurveTo(-8, -2, -34, 14, -30, 40); g.bezierCurveTo(-28, 54, -20, 62, -8, 66); g.fill(); g.fillRect(-58, 78, 116, 13); }
    else { // byst med en stjärna som slår ut i bröstet
      g.beginPath(); g.arc(0, -84, 27, 0, TAU); g.fill(); g.beginPath(); g.moveTo(-16, -62); g.lineTo(16, -62); g.bezierCurveTo(16, -48, 30, -44, 46, -38); g.bezierCurveTo(66, -30, 70, -8, 72, 16); g.lineTo(76, 62); g.lineTo(44, 92); g.lineTo(-44, 92); g.lineTo(-76, 62); g.lineTo(-72, 16); g.bezierCurveTo(-70, -8, -66, -30, -46, -38); g.bezierCurveTo(-30, -44, -16, -48, -16, -62); g.fill();
      g.fillStyle = '#f7f5ef'; g.save(); g.translate(2, 24); g.beginPath(); for (let i = 0; i < 12; i++) { const r = i % 2 ? 15 : [58, 40, 50, 60, 42, 50][i / 2], an = (i / 12) * TAU - Math.PI / 2; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.closePath(); g.fill(); g.restore(); } });
}
export const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

// ---------- försöksuppställningen: rör, stativ, kolv, ångrör, turbinhjul, generator, lampa ----------
export function buildRig(ctx, u, envMap) {
  const G = new THREE.Group(), M = (o) => new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1, ...o }), add = (g, m, x = 0, y = 0, z = 0, p = G) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
  const steel = M({ color: 0x9aa0a6, metalness: 1, roughness: 0.26 }), dark = M({ color: 0x14161a, metalness: 0.85, roughness: 0.42 }), brass = M({ color: 0xc79a4a, metalness: 1, roughness: 0.28 }), copper = M({ color: 0xb8653a, metalness: 1, roughness: 0.32 }), black = M({ color: 0x0a0a0b, metalness: 0, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.35 }), blade = M({ color: 0xc9ced4, metalness: 1, roughness: 0.24, side: THREE.DoubleSide, envMapIntensity: 2.6 });
  const cyl = (r, h, s = 40, r2 = r) => new THREE.CylinderGeometry(r, r2, h, s), X = -0.32;
  // avgasröret ur golvet: brunblått av värmen i kanten
  const pipe = add(lathe([[0.078, 0, 1, 0], [0.078, 0.012, 1, 0.3], [0.064, 0.014, 0.3, 1], [0.062, 0.02, 1, 0], [0.062, 0.092, 1, 0], [0.0665, 0.096, 0.8, -0.4], [0.0675, 0.1, 1, 0], [0.0665, 0.104, 0.7, 0.7], [0.062, 0.105, 0, 1], [0.057, 0.103, -0.7, 0.7], [0.056, 0.09, -1, 0], [0.056, 0.0, -1, 0]], 64), M({ color: 0x8d8580, metalness: 1, roughness: 0.34 }), X); pipe.material.side = THREE.DoubleSide;
  // stativ
  add(new RoundedBoxGeometry(0.30, 0.016, 0.20, 4, 0.006), dark, X - 0.20, 0.008, -0.05); add(cyl(0.0065, 0.84, 24), steel, X - 0.262, 0.43, -0.05); const ring = new THREE.TorusGeometry(0.1475, 0.0052, 14, 80); ring.rotateX(Math.PI / 2); add(ring, steel, X, 0.262, 0); { const o = add(cyl(0.0048, 0.125, 16), steel, X - 0.203, 0.262, -0.025); o.rotation.z = Math.PI / 2; o.rotation.y = 0.4; } add(new RoundedBoxGeometry(0.03, 0.034, 0.026, 3, 0.004), dark, X - 0.262, 0.262, -0.05); add(cyl(0.009, 0.03, 20), brass, X - 0.262, 0.262, -0.022).rotation.x = Math.PI / 2; for (const y of [0.848]) add(new THREE.SphereGeometry(0.0085, 20, 14), steel, X - 0.262, y, -0.05);
  // kork och glasrör till munstycket
  add(cyl(0.0395, 0.034, 48, 0.0345), M({ color: 0x1c1a18, metalness: 0, roughness: 0.7 }), X, 0.705, 0);
  const path = new THREE.CatmullRomCurve3([[X, 0.66, 0], [X, 0.74, 0], [X, 0.80, 0], [X + 0.03, 0.846, 0], [X + 0.09, 0.86, 0], [0.02, 0.86, 0], [0.105, 0.852, 0], [0.145, 0.815, 0], [0.155, 0.75, 0], [0.156, 0.66, 0], [0.156, 0.585, 0]].map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const tube = add(new THREE.TubeGeometry(path, 160, 0.0112, 24), thinGlass(u, 'KOLVAR', { steam: 1 })); tube.renderOrder = 22;
  add(lathe([[0.0135, 0, 1, 0], [0.0135, 0.02, 1, 0], [0.0135, 0.021, 0, 1], [0, 0.021, 0, 1]], 28), brass, 0.156, 0.578, 0); add(lathe([[0.0045, 0, 1, -0.3], [0.006, 0.012, 1, -0.4], [0.0125, 0.04, 1, -0.2], [0.0135, 0.044, 1, 0]], 28), brass, 0.156, 0.536, 0);
  // hjulet
  const WX = 0.285, WY = 0.40, wheel = new THREE.Group(); wheel.position.set(WX, WY, 0); G.add(wheel); const bl = [], NB = 18;
  for (let k = 0; k < NB; k++) { const g = new THREE.PlaneGeometry(1, 1, 8, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = p.getX(i) + 0.5, z = p.getY(i) * 0.040, r = lerp(0.052, 0.128, s), a = (k / NB) * TAU + 0.34 * s * s - (0.10 * (z / 0.02) ** 2) * s; p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, z); } g.computeVertexNormals(); bl.push(g); }
  add(mergeGeometries(bl), blade, 0, 0, 0, wheel); const sh = new THREE.Shape(); sh.absarc(0, 0, 0.056, 0, TAU); for (let i = 0; i < 5; i++) { const h = new THREE.Path(); h.absarc(Math.cos((i / 5) * TAU) * 0.034, Math.sin((i / 5) * TAU) * 0.034, 0.0095, 0, TAU, true); sh.holes.push(h); } const disc = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 48 }); disc.translate(0, 0, -0.006); add(disc, brass, 0, 0, 0, wheel);
  for (const z of [-0.021, 0.021]) add(new THREE.TorusGeometry(0.1285, 0.0022, 10, 110), steel, 0, 0, z, wheel); const ax = cyl(0.0062, 0.20, 24); ax.rotateX(Math.PI / 2); add(ax, steel, 0, 0, -0.085, wheel); const nut = cyl(0.0125, 0.010, 6); nut.rotateX(Math.PI / 2); add(nut, steel, 0, 0, 0.012, wheel); add(new THREE.SphereGeometry(0.0062, 20, 12), steel, 0, 0, 0.018, wheel);
  // lagerbockar, bottenplatta, generator med kopparlindning
  add(new RoundedBoxGeometry(0.34, 0.018, 0.36, 4, 0.006), dark, WX, 0.009, -0.08); for (const z of [-0.052]) { add(new RoundedBoxGeometry(0.022, 0.40, 0.010, 3, 0.003), dark, WX, 0.21, z); const b = cyl(0.019, 0.016, 32); b.rotateX(Math.PI / 2); add(b, brass, WX, WY, z); }
  const gen = new THREE.Group(); gen.position.set(WX, WY, -0.165); G.add(gen); const gb = cyl(0.058, 0.10, 56); gb.rotateX(Math.PI / 2); add(gb, dark, 0, 0, 0, gen); for (let i = 0; i < 9; i++) add(new THREE.TorusGeometry(0.0592, 0.0036, 10, 72), copper, 0, 0, -0.034 + i * 0.0085, gen); add(new RoundedBoxGeometry(0.05, 0.36, 0.07, 3, 0.004), dark, WX, 0.19, -0.165);
  // lampan
  const LX = 0.66, LZ = 0.03, LS = 1.5, LG = new THREE.Group(); LG.position.set(LX, 0, LZ); LG.scale.setScalar(LS); G.add(LG); add(lathe([[0.062, 0, 1, 0], [0.062, 0.012, 1, 0], [0.058, 0.018, 0.7, 0.7], [0.022, 0.024, 0.2, 1], [0.020, 0.03, 1, 0.2], [0.0195, 0.20, 1, 0], [0.026, 0.205, 0.5, -0.8], [0.026, 0.236, 1, 0], [0.022, 0.24, 0.3, 1], [0, 0.24, 0, 1]], 48), black, 0, 0, 0, LG); add(lathe([[0.0185, 0, 1, 0], [0.0195, 0.004, 1, 0.3], [0.0180, 0.008, 1, 0], [0.0195, 0.012, 1, 0], [0.0180, 0.016, 1, 0], [0.0195, 0.020, 1, 0], [0.0175, 0.027, 0.8, 0.6]], 40), brass, 0, 0.236, 0, LG);
  const bulb = add(lathe(spun([[0.0165, 0.262], [0.0185, 0.273], [0.0265, 0.293], [0.0345, 0.315], [0.0375, 0.337], [0.0355, 0.3575], [0.0285, 0.3745], [0.0170, 0.3853], [0.007, 0.3893], [0, 0.390]], 56), 80), thinGlass(u, 'KOLVAR'), 0, 0, 0, LG); bulb.renderOrder = 23;
  add(cyl(0.0045, 0.045, 12, 0.007), M({ color: 0xaab4bb, roughness: 0.2, metalness: 0 }), 0, 0.282, 0, LG); const fp = []; for (let i = 0; i <= 120; i++) { const v = i / 120, a = v * TAU * 11; fp.push(new THREE.Vector3((v - 0.5) * 0.036 + Math.cos(a) * 0.0016, 0.335 + 0.010 * Math.sin(v * Math.PI) + Math.sin(a) * 0.0016, Math.sin(a) * 0.0016)); }
  const fil = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fp), 260, 0.0007, 6), new THREE.MeshBasicMaterial({ color: 0x000000 }), 0, 0, 0, LG); for (const s of [-1, 1]) { const w = cyl(0.0006, 0.034, 6); const o = add(w, steel, s * 0.012, 0.319, 0, LG); o.rotation.z = -s * 0.36; }
  const cab = new THREE.CatmullRomCurve3([[WX + 0.055, 0.30, -0.165], [WX + 0.10, 0.20, -0.17], [WX + 0.12, 0.05, -0.15], [WX + 0.16, 0.008, -0.10], [WX + 0.23, 0.007, -0.02], [LX - 0.06, 0.010, LZ + 0.01], [LX - 0.03, 0.02, LZ]].map((p) => new THREE.Vector3(...p))); add(new THREE.TubeGeometry(cab, 90, 0.0042, 10), M({ color: 0x100f0e, roughness: 0.85, metalness: 0 }));
  return { group: G, wheel, tube, bulb, fil, X, lamp: new THREE.Vector3(LX, 0.336 * LS, LZ), jet: new THREE.Vector3(0.156, 0.53, 0), wheelC: new THREE.Vector3(WX, WY, 0) };
}
export function jetMesh(u) {
  const g = new THREE.PlaneGeometry(1.2, 1.2, 1, 1), U = { ...u, uAmt: { value: 0 } }; const m = new THREE.Mesh(g, SM({ uniforms: U, ...PREM, defines: { KOLVAR: 1 }, vertexShader: 'out vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    // mitten av planet är munstyckets spets, y pekar nedåt längs strålen
    fragmentShader: `${HEAD} uniform sampler2D uN; uniform float uW, uAmt; in vec2 vU; out vec4 o; void main(){ vec2 p = vec2(vU.x, -vU.y + .02); float a = 0.; if(p.y > 0.){ float w = .0042 + p.y*.115 + p.y*p.y*.75; vec2 q = vec2(p.x/w, p.y); float n = texture(uN, vec2(q.x*.10 + .2, p.y*1.7 - uW*1.35)).r, k = texture(uN, vec2(q.x*.24 + n*.10, p.y*3.6 - uW*2.1)).g; float core = exp(-q.x*q.x*1.15); a = core*(smoothstep(.0, .012, p.y))*mix(1., smoothstep(.36, .86, n*.62 + k*.52), smoothstep(.0, .09, p.y))*exp(-p.y*p.y/.028); 
      // efter hjulet: långsamt moln som driver åt höger
      vec2 r = p - vec2(.07 + (p.y - .16)*.25, .20); float c = texture(uN, r*1.5 + vec2(-uW*.10, -uW*.20)).r*.65 + texture(uN, r*3.9 + vec2(-uW*.19, -uW*.31)).g*.45; a += .42*exp(-dot(r*vec2(1., .82), r*vec2(1., .82))/.0085)*smoothstep(.40, .92, c); }
      a = clamp(a*uAmt*smoothstep(.58, .30, max(abs(vU.x), abs(vU.y))), 0., 1.); o = vec4(vec3(.26, .30, .36)*a, a*.62); }` })); m.renderOrder = 24; m.frustumCulled = false; m.U = U; return m;
}
// kameraräls med monotona tangenter (Fritsch–Carlson): samma nycklar som rail() i motorn, men utan översläng när farten ändras mycket
export function rail(keys) {
  const K = keys.map((k) => [...k.p, ...k.l, k.f ?? 40, k.r ?? 0]), T = keys.map((k) => k.t), n = K.length, D = 8, M = K.map(() => new Array(D).fill(0));
  for (let d = 0; d < D; d++) { const s = []; for (let i = 0; i < n - 1; i++) s.push((K[i + 1][d] - K[i][d]) / (T[i + 1] - T[i])); for (let i = 1; i < n - 1; i++) { if (s[i - 1] * s[i] <= 0) continue; const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i], a = (2 * h1 + h0) / (3 * (h0 + h1)), b = (h1 + 2 * h0) / (3 * (h0 + h1)); M[i][d] = 1 / (a / s[i - 1] + b / s[i]); } M[0][d] = s[0] * 0.9; M[n - 1][d] = s[n - 2] * 0.9; }
  return (t) => { t = clamp(t, T[0], T[n - 1]); let i = 0; while (i < n - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], x = (t - T[i]) / h, x2 = x * x, x3 = x2 * x, v = K[i].map((a, d) => (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * h * M[i][d] + (3 * x2 - 2 * x3) * K[i + 1][d] + (x3 - x2) * h * M[i + 1][d]); return { p: v.slice(0, 3), l: v.slice(3, 6), f: v[6], r: v[7] }; };
}
// tunn linje mellan två punkter i bild (andel av bilden). Ligger i textlagret, alltid skarp
export function wire(O, key, x0, y0, x1, y1, a) { const dx = (x1 - x0) * O.w, dy = (y1 - y0) * O.h, L = Math.hypot(dx, dy); O.put(key, { html: '', cls: 'hall-wire', x: x0, y: y0, ax: '0%', ay: '-50%', a, rot: +Math.atan2(dy, dx).toFixed(4), w: `${L.toFixed(1)}px`, style: 'height:calc(var(--u)*0.09);min-height:1px;background:rgb(178,206,240);transform-origin:0 50%;padding:0' }); }
// mjukt runt sken kring en lampa
export function glowCard() { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { k: { value: 0 } }, vertexShader: 'out vec2 u; void main(){ u = position.xy/.75; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'precision highp float; in vec2 u; uniform float k; out vec4 o; void main(){ float r = length(u); if(r > 1.) discard; float a = .16*pow(1. - r, 3.) + .55*exp(-r*r*260.); o = vec4(vec3(1., .56, .22)*a*k, 0.); }' })); m.renderOrder = 45; return m; }
export { lathe, SM, HEAD, PREM, ADD };
