// Basalt. Ett fält av pelare, en per cell i ett rutnät (i åt höger, j inåt i bilden). Varje pelare är en egen månghörning
// (Voronoi-cell), som i riktig pelarbasalt, men mitten sitter där datan säger.
//
// Kedjan per bildruta: cellpass (höjd, glöd, guld, väta per pelare) -> höjdkarta -> skuggkarta -> stenen ritas.
// Skuggkartan S(x,z) säger hur högt skuggan når på varje plats. En enda uppslagning ger skuggor på sten, vatten och i dimman.
import * as THREE from 'three';
import { Pass } from '../../engine/core.js';
import { COMMON, HASH, NOISE } from '../../engine/glsl.js';
import { SKY_GLSL } from '../../lib/sky.js';
import { rng, clamp } from '../../engine/math.js';

const V = (value) => ({ value });
export const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: o.type || THREE.HalfFloatType, format: o.format || THREE.RGBAFormat, minFilter: o.min || THREE.LinearFilter, magFilter: o.mag || THREE.LinearFilter, wrapS: o.wrap || THREE.ClampToEdgeWrapping, wrapT: o.wrap || THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false, generateMipmaps: !!o.mips, anisotropy: o.aniso || 1 });
export const floatTex = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };

// ---------- månghörningarna ----------
// Klipper en ruta mot mittlinjen till varje granne. gap = springan mellan pelarna i meter.
export function cells({ W, H, px, pz, x0, z0, jit, gap, seed, skip }) {
  const r = rng(seed), P = new Float32Array(W * H * 2), G = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 2, a = r() * Math.PI * 2, d = Math.sqrt(r()) * jit; P[k] = x0 + (i + 0.5) * px + Math.cos(a) * d * px; P[k + 1] = z0 - (j + 0.5 * (i & 1)) * pz + Math.sin(a) * d * pz; G[k / 2] = gap * (0.45 + 1.5 * r() * r()); }
  const at = (i, j) => (i >= 0 && j >= 0 && i < W && j < H ? [P[(j * W + i) * 2], P[(j * W + i) * 2 + 1]] : [x0 + (i + 0.5) * px, z0 - (j + 0.5 * (i & 1)) * pz]);
  const near = []; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (di || dj) near.push([di, dj]);
  const ids = [], K = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (skip && skip(i, j, P[(j * W + i) * 2], P[(j * W + i) * 2 + 1])) continue;
    const [cx, cz] = at(i, j), g = G[j * W + i]; let poly = [[-1.4 * px, -1.4 * pz], [1.4 * px, -1.4 * pz], [1.4 * px, 1.4 * pz], [-1.4 * px, 1.4 * pz]];
    for (const [di, dj] of near) {
      const q = at(i + di, j + dj), dx = q[0] - cx, dz = q[1] - cz, L = Math.hypot(dx, dz); if (L > 2.6 * pz) continue;
      const nx = dx / L, nz = dz / L, lim = L / 2 - g / 2, out = [];
      for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], da = a[0] * nx + a[1] * nz - lim, db = b[0] * nx + b[1] * nz - lim; if (da <= 0) out.push(a); if ((da < 0) !== (db < 0) && da !== db) { const u = da / (da - db); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } }
      poly = out;
    }
    while (poly.length > 8) { let m = 0, best = 1e9; poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < best) { best = d; m = k; } }); poly.splice(m, 1); }
    for (let k = 0; k < 8; k++) { const c = poly[Math.min(k, poly.length - 1)] || [0, 0]; K.push(c[0], c[1]); }
    ids.push(i, j);
  }
  return { P, ids, K };
}

// En pelares grundform: 8 sidor. x = sida, y = ände 0/1, z = ring (0 mitt, 1 toppkant, 2 fas, 3 sida upptill, 4 sida nedtill)
function column(bevel) {
  const v = [], ix = []; const push = (s, e, r) => v.push(s, e, r) / 3 - 1;
  for (let s = 0; s < 8; s++) {
    const o = push(s, 0, 0), a1 = push(s, 0, 1), b1 = push(s, 1, 1); ix.push(o, b1, a1);
    if (bevel) { const a2 = push(s, 0, 2), b2 = push(s, 1, 2); ix.push(a1, b1, b2, a1, b2, a2); }
    const a3 = push(s, 0, 3), b3 = push(s, 1, 3), a4 = push(s, 0, 4), b4 = push(s, 1, 4); ix.push(a3, b3, b4, a3, b4, a4);
  }
  return { pos: new THREE.BufferAttribute(new Float32Array(v), 3), ix: new THREE.BufferAttribute(new Uint16Array(ix), 1) };
}

// ---------- stenens yta: bakas en gång på grafikkortet, sömlös, med mipmaps så att inget flimrar på håll ----------
const BAKE = /* glsl */`${HASH} uniform int kind; uniform float N;
  float ph(vec2 i, vec2 P){ i = mod(i, P); return hash12(i*1.37 + 7.1); }
  float pn(vec2 p, vec2 P){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(ph(i,P), ph(i+vec2(1,0),P), f.x), mix(ph(i+vec2(0,1),P), ph(i+vec2(1,1),P), f.x), f.y); }
  float pf(vec2 p, vec2 P, int n){ float a = .5, s = 0.; for(int i=0;i<n;i++){ s += a*pn(p, P); p *= 2.; P *= 2.; a *= .5; } return s; }
  vec3 pw(vec2 p, vec2 P){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; float id = 0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y), c = mod(i+g, P), d = g + hash22(c + 3.7) - f; float q = dot(d,d); if(q < a){ b = a; a = q; id = hash12(c+9.1); } else if(q < b) b = q; } return vec3(sqrt(a), sqrt(b), id); }
  float joint(vec2 u, out float blk){ float v = u.y*4. + (pn(u*vec2(4.,2.), vec2(4.,2.))-.5)*.75 + (pn(u*vec2(22.,7.), vec2(22.,7.))-.5)*.10; float i = floor(v), f = fract(v), best = 9.; blk = 0.;
    for(int k=-1;k<=1;k++){ float n = mod(i + float(k), 4.), y = float(k) + .5 + (hash11(n*7.3 + 1.) - .5)*.95; if(abs(f-y) < best) best = abs(f-y); if(f > y) blk = n; } return best; }          // avstånd i meter till närmaste tvärspricka
  float keep(vec2 u){ return smoothstep(.36,.60, pn(u*vec2(7.,4.) + 3.3, vec2(7.,4.))); }                                        // sprickorna är avbrutna, aldrig ritade streck
  float side(vec2 u){ float b; float j = joint(u, b); float h = pf(u*vec2(5.,2.), vec2(5.,2.), 4)*.060 + pf(u*vec2(16.,9.), vec2(16.,9.), 4)*.030 + pf(u*36., vec2(36.), 4)*.018 + hash11(b*3.1+2.)*.012;
    float k = keep(u); h -= exp(-j/.013)*.030*k + smoothstep(.14,.0,j)*.020*pn(u*26., vec2(26.))*(.3+.7*k); h += (pn(vec2(u.x*3., u.y*44. + 1.6*pn(u*vec2(6.,3.), vec2(6.,3.))), vec2(3.,44.)) - .5)*.0085*smoothstep(.30,.62,pn(u*vec2(5.,6.) + 7.7, vec2(5.,6.)));
    vec3 w = pw(u*52., vec2(52.)); h -= smoothstep(.36,.10,w.x)*step(.62,w.z)*.006; w = pw(u*vec2(17.,13.), vec2(17.,13.)); h -= smoothstep(.30,.12,w.x)*step(.80,w.z)*.012; return h; }
  float top(vec2 u){ float h = pf(u*5., vec2(5.), 4)*.050 + pf(u*36., vec2(36.), 5)*.016; vec3 w = pw(u*34., vec2(34.)); h -= smoothstep(.40,.08,w.x)*step(.55,w.z)*.010; w = pw(u*88., vec2(88.)); h -= smoothstep(.40,.08,w.x)*step(.45,w.z)*.005; return h; }
  void main(){ vec2 u = vUv, e = vec2(1./N, 0.); float m = 4./N;                                                             // rutan är 4 x 4 meter
    float h = kind==0 ? side(u) : top(u), hx = kind==0 ? side(u+e) : top(u+e), hy = kind==0 ? side(u+e.yx) : top(u+e.yx); vec2 s = vec2(hx-h, hy-h)/m;
    float b, tone, a; if(kind==0){ float j = joint(u, b); tone = .10 + .74*pf(u*vec2(7.,5.), vec2(7.,5.), 6) + .16*(hash11(b*5.7)-.5) + .26*(pf(u*vec2(30.,24.), vec2(30.,24.), 4)-.45) + .13*(pf(u*vec2(40.,3.), vec2(40.,3.), 3)-.45); a = exp(-j/.014)*keep(u) + smoothstep(.66,.84,pf(u*vec2(15.,1.), vec2(15.,1.), 4))*.22; }
    else { tone = .28 + .62*pf(u*7., vec2(7.), 6); float l = pf(u*4.+.3, vec2(4.), 5)*.75 + pf(u*30., vec2(30.), 3)*.42; vec3 w = pw(u*11., vec2(11.)); a = smoothstep(.56,.66,l)*(.6+.4*step(.5,w.z)); }
    o = vec4(sat(s*.5+.5), sat(tone), sat(a)); }`;
export const rock = (ctx) => ctx.shared('sten:yta', () => {
  const N = ctx.q.tex < 1 ? 512 : 1024, out = [[0, 8], [1, 8], [1, 1]].map(([kind, aniso]) => { const rt = target(N, N, { type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping, min: THREE.LinearMipmapLinearFilter, mips: true, aniso }), p = new Pass(BAKE, { kind: V(kind), N: V(N) }); p.render(ctx.r, rt); p.dispose(); return rt; });
  return { side: out[0].texture, top: out[1].texture, soft: out[2].texture };                                                   // soft: samma yta utan anisotropi, för mönster som läses många gånger
});
// brus i 3D för dimma och vatten: sömlöst, 64 x 64 x 64
export const noise3 = (ctx) => ctx.shared('sten:brus3', () => {
  const N = 64, d = new Uint8Array(N * N * N), r = rng(77), oct = [[8, 0.55], [16, 0.3], [32, 0.15]].map(([n, a]) => { const l = new Float32Array(n * n * n); for (let i = 0; i < l.length; i++) l[i] = r(); return { n, a, l }; }), sm = (f) => f * f * (3 - 2 * f);
  for (let z = 0, k = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, k++) { let s = 0; for (const { n, a, l } of oct) { const q = n / N, X = x * q, Y = y * q, Z = z * q, i = X | 0, j = Y | 0, m = Z | 0, u = sm(X - i), v = sm(Y - j), w = sm(Z - m), i1 = (i + 1) % n, j1 = ((j + 1) % n) * n, m1 = ((m + 1) % n) * n * n, j0 = j * n, m0 = m * n * n, L = (A, B, t) => A + (B - A) * t; s += a * L(L(L(l[i + j0 + m0], l[i1 + j0 + m0], u), L(l[i + j1 + m0], l[i1 + j1 + m0], u), v), L(L(l[i + j0 + m1], l[i1 + j0 + m1], u), L(l[i + j1 + m1], l[i1 + j1 + m1], u), v), w); } d[k] = s * 255; }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
});

// ---------- ljuset: samma uppslagningar för sten, vatten, glas och dimma ----------
export const LIGHT = /* glsl */`
uniform highp sampler2D tH, tS, tSky; uniform vec4 uMap; uniform vec3 uSun, uSunC, uEye; uniform float uSoft, uLod, uTop, uAmb; uniform vec3 uGlow; uniform vec4 uShaft, uBeam; uniform float uRow;
vec2 muv(vec2 p){ return (p - uMap.xy)*uMap.zw; }
vec2 skuv(vec3 d){ d.y = abs(d.y); d /= dot(abs(d), vec3(1.)); return vec2(d.x + d.z, d.x - d.z)*.5 + .5; }
vec3 skyAt(vec3 d, float lod){ return textureLod(tSky, skuv(d), lod).rgb; }
// 1 i sol, 0 i skugga, för vilken punkt som helst i rummet
float sunAt(vec3 p){ if(uSun.y < .002) return 0.; float beam = 1.; if(uShaft.x > 0. && p.y < uShaft.y){ float rb = mix(uBeam.z, uShaft.x + 2.5, sat((p.y + 34.)/58.)); beam = 1. - smoothstep(rb*(1. - uBeam.w), rb*(1. + uBeam.w), distance(p.xz, uBeam.xy + uSun.xz/uSun.y*p.y)); if(beam <= 0.) return 0.; } if(p.y > uTop) return beam; /* ingenting når dit upp */ float l = length(uSun.xz); vec2 d = uSun.xz/max(l, 1e-4); d += step(abs(d), vec2(1e-4))*1e-4; vec2 lo = uMap.xy + .3, hi = uMap.xy + 1./uMap.zw - .3, a = (lo - p.xz)/d, b = (hi - p.xz)/d;
  float ti = max(max(min(a.x,b.x), min(a.y,b.y)), 0.), to = min(max(a.x,b.x), max(a.y,b.y)); if(to < ti) return beam; vec2 s = textureLod(tS, muv(p.xz + d*ti), 0.).rg; float w = .025 + (s.g + ti)*uSoft; return beam*smoothstep(-w, w, p.y - s.r + ti*uSun.y/max(l, 1e-4)); }
// i ett runt schakt (radie, kantens höjd, av/på) kommer allt ljus uppifrån och avtar med djupet
float nere(vec3 p){ return uShaft.x > 0. ? 1. - smoothstep(2., 22., p.y) : 0.; }          // så djupt att bara schaktet finns, även i väggens nischer
float shaftIn(vec3 p){ return uShaft.x <= 0. ? 0. : step(.01, uShaft.y - p.y)*max(1. - smoothstep(uShaft.x + .9, uShaft.x + 2.6, length(p.xz)), nere(p)); }
float shaftLit(vec3 p){ float d = max(uShaft.y - p.y, 0.)/(uShaft.x*uShaft.z); return 1./(1. + d*d) + uShaft.w; }
// hur mycket himmel som syns: medelhöjden i allt större ringar runt punkten
float skyVis(vec3 p, vec3 n){ vec2 q = p.xz + n.xz*.5; float a = 1.;
  float h1 = textureLod(tH, muv(q), uLod + .7).r - p.y, h2 = textureLod(tH, muv(q + n.xz*1.2), uLod + 2.2).r - p.y, h3 = textureLod(tH, muv(q + n.xz*4.), uLod + 3.8).r - p.y;
  a *= 1. - .42*sat(h1/1.0); a *= 1. - .50*sat(h2/3.2); a *= 1. - .48*sat(h3/10.); float si = shaftIn(p); return si > 0. ? mix(a, shaftLit(p), si) : a; }
// mjukt sken från det som glöder i närheten (kanal G i höjdkartan, med mipmaps som avstånd)
float glowAt(vec3 p){ vec2 u = muv(p.xz); return textureLod(tH, u, uLod + .6).g*.55 + textureLod(tH, u, uLod + 1.8).g*.9 + textureLod(tH, u, uLod + 3.1).g*1.1; }
// strålgång mot höjdkartan: pölar, vatten och glas speglar pelarna. rgb = färg, a = 1 vid träff
vec4 trace(vec3 o, vec3 d, float tmax, int n, float jit){ vec2 dd = d.xz + step(abs(d.xz), vec2(1e-5))*1e-5, la = (uMap.xy - o.xz)/dd, lb = (uMap.xy + 1./uMap.zw - o.xz)/dd; float t0 = max(max(min(la.x,lb.x), min(la.y,lb.y)), 0.), t1 = min(min(max(la.x,lb.x), max(la.y,lb.y)), d.y > 1e-5 ? (uTop - o.y)/d.y : tmax); if(t1 <= t0 || t0 > tmax) return vec4(0.); float tr = (uRow - o.z)/dd.y; bool rh = false; if(tr > t0 && tr < min(t1, tmax)){ vec3 q0 = o + d*tr; rh = q0.y < textureLod(tH, muv(q0.xz), 0.).r; if(rh) t1 = tr - .7; }          // en ensam rad är tunnare än stegen: den prövas för sig
  float t = t0 + .10 + .2*jit, pt = t0, g = pow(tmax/.35, 1./float(n)), lod = 0.; vec3 p; float h = 0.; bool hit = false;
  for(int i=0;i<n;i++){ p = o + d*t; if(t > t1) break; h = textureLod(tH, muv(p.xz), lod).r; if(p.y < h && p.y > h - 30.){ hit = true; break; } pt = t; float st = t*(g - 1.); st = max(st*mix(.30, 1.25, sat((p.y - h)/(st*abs(d.y) + 1.4))), .16); lod = max(log2(st) + uLod - 2.1, 0.); t += st; if(t > tmax) break; }          // korta steg nära stenen, långa i luften, och kartan suddas i takt med steget
  if(!hit){ if(!rh) return vec4(0.); pt = tr - .7; t = tr; } float a = pt, b = t; for(int i=0;i<5;i++){ float m = .5*(a+b); p = o + d*m; h = textureLod(tH, muv(p.xz), rh && !hit ? 0. : lod).r; if(p.y < h) b = m; else a = m; }
  p = o + d*a; vec3 q = o + d*b; bool top = textureLod(tH, muv(q.xz), 0.).r - q.y < .12 && d.y < 0.; vec3 N = top ? vec3(0,1,0) : vec3(-normalize(d.xz), 0.).xzy;
  float s = sunAt(p + N*.1), vis = skyVis(p, N); vec3 c = vec3(.135,.125,.118)*(uSunC*s*sat(dot(N, uSun) + (top ? 0. : .10)) + skyAt(normalize(N + vec3(0,.6,0)), 5.)*uAmb*vis); c += uGlow*(1. - nere(p))*glowAt(p)*(top ? .10 : mix(.010, .085, exp(-max(p.y - .3, 0.)*.34))); return vec4(c, 1.); }
`;

const CELL_HEAD = /* glsl */`${HASH}\n`;
// Höjdkartan: vilken pelare äger platsen? (räknas en gång) och hur hög är den just nu? (varje bildruta)
const ID_FS = /* glsl */`uniform sampler2D tP; uniform vec4 uMap; uniform vec4 uLat; uniform vec2 uWH;                         // uLat: x0, z0, px, pz
  void main(){ vec2 p = uMap.xy + vUv/uMap.zw; float gi = (p.x - uLat.x)/uLat.z - .5; float best = 1e9, sec = 1e9; vec2 id = vec2(255.);
    for(int a=-1;a<=1;a++){ float i = floor(gi + .5) + float(a); if(i < 0. || i >= uWH.x) continue; float gj = (uLat.y - p.y)/uLat.w - .5*mod(i, 2.);
      for(int b=-1;b<=1;b++){ float j = floor(gj + .5) + float(b); if(j < 0. || j >= uWH.y) continue; vec4 s = texelFetch(tP, ivec2(i, j), 0); vec2 d = s.xy - p; float q = dot(d, d); if(q < best){ sec = best; best = q; id = s.z < .5 ? vec2(-1.) : vec2(i, j); } else if(q < sec) sec = q; } }
    float e = best < 1.4 ? sat((sqrt(sec) - sqrt(best))*.8) : 0.; o = best < 1.4 && id.x >= 0. ? vec4(id.x, mod(id.y, 256.), floor(id.y/256.), 0.)/255. + vec4(0.,0.,0.,e) : vec4(1.,1.,1.,0.); }`;
const RELIEF_FS = /* glsl */`uniform sampler2D tId, tCell; uniform float uFloor; void main(){ vec4 a = texelFetch(tId, ivec2(gl_FragCoord.xy), 0); vec3 q = floor(a.xyz*255. + .5); if(q.z > 200.){ o = vec4(uFloor, 0., 0., 1.); return; }
  vec4 c = texelFetch(tCell, ivec2(int(q.x), int(q.y + q.z*256.)), 0); o = vec4(c.r, (abs(c.g)*exp(-a.a*5.)*2.2 + c.b)*step(-900., c.r), 0., 1.); }`;
const SH0_FS = /* glsl */`uniform sampler2D tH; uniform vec2 d; uniform float dl, k; void main(){ o = vec4(textureLod(tH, vUv + d, 0.).r - dl*k, dl, 0., 1.); }`;
const SHN_FS = /* glsl */`uniform sampler2D t; uniform vec2 d; uniform float dl, k; void main(){ vec2 a = textureLod(t, vUv, 0.).rg; for(int i=1;i<4;i++){ float m = float(i); vec2 u = vUv + d*m; if(u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; vec2 b = textureLod(t, u, 0.).rg; b = vec2(b.r - dl*k*m, b.g + dl*m); if(b.r > a.r) a = b; } o = vec4(a, 0., 1.); }`;
const SKY_FS = /* glsl */`${HASH}${NOISE}${SKY_GLSL} void main(){ vec2 p = vUv*2. - 1.; vec2 q = vec2(p.x + p.y, p.x - p.y)*.5; float y = 1. - abs(q.x) - abs(q.y); vec3 d = normalize(vec3(q.x, max(y, 0.), q.y)); o = vec4(min(sky(d, .28), vec3(30.)), 1.); }`;

// ---------- stenens shader ----------
const STONE_VS = /* glsl */`${COMMON}${HASH}
  in vec2 aC, aP; in vec4 aK0, aK1, aK2, aK3; uniform highp sampler2D tCell; uniform float uBase, uDx;
  out vec3 vW; out vec3 vN; out vec4 vP; flat out vec4 vR, vC; flat out vec4 vF;                                             // vP: läge på toppen (x,z) eller längs sidan (s), ring, höjd
  vec2 K(int i){ i = i & 7; vec4 k = i < 2 ? aK0 : i < 4 ? aK1 : i < 6 ? aK2 : aK3; return ((i & 1) == 0 ? k.xy : k.zw)*1.5; }
  void main(){ int s = int(position.x + .5); float e = position.y, ring = position.z; vec4 c = texelFetch(tCell, ivec2(aC + .5), 0); vec4 r = vec4(hash22(aC*1.31 + 3.3), hash22(aC*2.17 + 41.7));
    vec2 a = K(s), b = K(s+1), t = b - a; float L = length(t); vec2 n = L > 1e-4 ? vec2(t.y, -t.x)/L : vec2(1., 0.), q = mix(a, b, e); float ql = max(length(q), .05);
    vec2 tilt = (r.xy - .5)*.075; float dish = (r.z - .42)*.13, chip = hash12(floor(q*53.) + aC*3.1); chip = max(chip - .55, 0.)*.16;  // lutning, skål och kantstötta hörn: ingen topp är riktigt plan
    float bev = .016 + .030*r.w*r.w; vec2 p = ring < .5 ? vec2(0.) : ring < 1.5 ? q*(1. - (bev*1.3 + chip*.7)/ql) : q;
    float y = c.r + dot(p, tilt) + dish*(dot(p, p) - .16); if(ring > .5) y -= chip*(ring < 1.5 ? .25 : 1.); if(ring > 1.5) y -= bev; if(ring > 3.5) y = min(uBase, y - .01);
    vN = ring < 1.5 ? vec3(0,1,0) : ring < 2.5 ? normalize(vec3(n.x, .55, n.y)) : vec3(n.x, 0., n.y);
    vP = ring < 2.5 ? vec4(p, ring, y) : vec4(e*L, 0., ring, y); vR = r; vC = c; vF = vec4(n, L, ring < 2.5 ? 0. : 2.);
    vW = vec3(aP.x + p.x + uDx, y, aP.y + p.y); gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }`;

// extra: { decl, albedo, light, final } är GLSL som scenen lägger in på fasta platser
const stoneFS = (extra = {}) => /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
  in vec3 vW; in vec3 vN; in vec4 vP; flat in vec4 vR, vC; flat in vec4 vF; out vec4 o; ${COMMON}${HASH}${NOISE}${LIGHT}
  uniform sampler2D tRS, tRT, tRF; uniform float uWet, uPud, uJit, uTime, uRefl; ${extra.decl || ''}
  float Dg(float nh, float a){ float a2 = a*a, d = nh*nh*(a2 - 1.) + 1.; return a2/(PI*d*d); }
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
  void main(){ vec3 Vv = uEye - vW; float dist = length(Vv); vec3 V = Vv/dist, up = vec3(0,1,0); bool side = vF.w > 1.5; float depth = max(vC.r - vW.y, 0.), near = 1. - smoothstep(35., 110., dist), ps = max(fwidth(vW.y), 1e-4), fs = fwidth(vP.x);
    vec3 gN = normalize(vN), N = gN; vec4 rk; float edge; vec2 s;                                                              // edge: avstånd till pelarens kant, i meter
    float n1 = vnoise(vW.xz*.11 + 3.), n2 = vnoise(vW.xz*.47 + vW.y*.17 + 11.), wet = sat(uWet*(.5 + .5*n2) + vC.a), damp = exp(-max(vW.y - .1, 0.)*.7); wet = max(wet, damp*.55*n2);
    if(side){ vec3 T = vec3(vF.y, 0., -vF.x); rk = texture(tRS, vec2(vP.x + vR.x*4. + floor(vF.x*5. + vF.y*9.)*.73, (vP.w - vC.r)*(.72 + .7*vR.z) + vR.y*4.)*.25); s = rk.xy*2. - 1.;                      // ytan hör till pelaren och följer med när den reser sig
      float e0 = vP.x, e1 = vF.z - vP.x; edge = max(min(e0, e1), 0.); float bend = sat(1. - edge/(.022 + .05*rk.b)); N = normalize(gN - T*s.x*.95 - up*s.y*.95 + T*(e0 < e1 ? -1. : 1.)*bend*bend*.55); }
    else { float ca = cos(vR.x*6.283), sa = sin(vR.x*6.283); mat2 R = mat2(ca, -sa, sa, ca); rk = texture(tRT, (R*vP.xy + vR.yz*4.)*.25); s = (rk.xy*2. - 1.)*R; vec2 tilt = (vR.xy - .5)*.075 + (vR.z - .42)*.26*vP.xy;
      N = normalize(gN + vec3(-tilt.x - s.x*mix(.95, .30, wet), 0., -tilt.y - s.y*mix(.95, .30, wet))); float rg = clamp(vP.z, 0., 2.); edge = rg < 1. ? mix(.52, .05, rg) : .05*(2. - rg); }
    // färg: mörk basalt, järnbruna rinningar, slitna kanter, lavar på topparna
    vec3 alb = mix(vec3(.040,.042,.048), vec3(.185,.176,.164), pow(rk.b, 1.25))*(.74 + .52*vR.z); alb = mix(alb, vec3(.135,.092,.060)*(.4 + 1.1*rk.b), sat(n1*1.8 - .72)*smoothstep(.34,.78,rk.b + .3*(vR.w - .5) + (side ? .25*rk.a : 0.))*.42);
    if(side){ alb *= 1. - .68*rk.a; alb *= mix(.55, 1., sat(.25 + vW.y*.35)); alb = mix(alb, alb*1.5 + .012, exp(-depth*1.6)*.55); }
    else { alb = alb*1.30 + .012; vec3 lic = mix(vec3(.30,.315,.255), vec3(.44,.235,.060), step(.86, vR.w)*.85); alb = mix(alb, lic, rk.a*smoothstep(.34,.66,n2 + vR.y*.22)*.60*(1. - .6*wet)); }
    float wear = sat(1. - edge/(.012 + .05*rk.b))*(.25 + .9*rk.b); alb = mix(alb, vec3(.25,.238,.222), wear*(side ? .28 : .42));
    float rough = mix(.92, .34, wet)*(1. - .12*rk.b); alb *= mix(1., .55, wet);
    // pölar i skålarna på topparna
    float pud = 0.; if(!side){ float d = (vR.z - .42)*.13, wob = vnoise(vW.xz*3.1) - .5; pud = max(smoothstep(-.05, .05, smoothstep(.0,.045, d)*(.60 + .5*vR.x) - length(vP.xy)*(1.15 + .6*wob) - (rk.b - .5)*.25), smoothstep(-.035, .035, uPud*(.20 + .34*vR.x) - .47 + min(edge, .26)*1.15 - (rk.b - .40)*1.0 + wob*.42)*step(.01, uPud))*sat(uWet*1.5 - .15)*near; }
    ${extra.albedo || ''}
    float nv = max(dot(N, V), .02); vec3 P = vW + gN*.09;
    float sh = sunAt(P), vis = skyVis(vW, gN), ndl = sat(dot(N, uSun))*smoothstep(-.12, .10, dot(gN, uSun)); if(side) sh *= mix(.35, 1., sat(vF.z*abs(dot(gN, V))/(ps*1.7)));                          // en sida smalare än en bildpunkt får inte gnistra
    ${extra.vis || ''}
    float hN = side ? textureLod(tH, muv(vW.xz + gN.xz*.55), 0.).r : vW.y; if(side) vis *= mix(.26, 1., smoothstep(.0, .5, 1. - sat((hN - vW.y)*.9)));       // springan mellan två lika höga pelare är mörk
    vec3 sky = skyAt(normalize(N + up*.35), 5.2)*mix(.50, 1., N.y*.5 + .5)*uAmb*vis;
    vec3 bounce = side ? uSunC*vec3(.060,.046,.036)*sunAt(vW + vec3(gN.x, .07, gN.z)*7.)*sat(.35 - dot(gN, uSun)*.5)*(.35 + .65*vis) : vec3(0.);
    vec3 col = alb*(uSunC*sh*ndl + sky + bounce); ${extra.light || ''}
    vec3 H = normalize(uSun + V); float a = max(rough*rough, .03), F = .04 + max(.96 - rough, 0.)*pow(1. - nv, 5.); col += uSunC*sh*ndl*min(Dg(max(dot(N,H),0.), a)*.25/max(nv,.3), 24.)*F*1.2;
    vec3 Rr = reflect(-V, N); col += skyAt(vec3(Rr.x, max(Rr.y, .02), Rr.z), 1.2 + rough*5.5)*sat(vis*1.15)*smoothstep(-.35, .15, Rr.y)*F*uAmb;
    col += alb*uGlow*glowAt(vW)*exp(-max(vW.y - textureLod(tH, muv(vW.xz), uLod + 2.3).r - .3, 0.)*.75)*(side ? .6 : .8)*(1. - shaftIn(vW - vec3(0.,1.5,0.)));              // skenet från marken når inte upp längs en hög pelare
    if(pud > .003){ vec3 pn = normalize(vec3((vnoise(vW.xz*7. + uTime*.35) - .5)*.010, 1., (vnoise(vW.xz*7. + 9. - uTime*.31) - .5)*.010)); float pnv = max(dot(pn, V), .01), Fp = .02 + .98*pow(1. - pnv, 5.); vec3 pr = reflect(-V, pn), rf = skyAt(pr, .6);
      if(dist < 80. && uRefl > .5){ vec4 q = trace(vW + up*.03, pr, 100., 28, ign(gl_FragCoord.xy + uJit*61.)); rf = mix(rf, q.rgb, q.a); } rf += uSunC*sh*min(Dg(max(dot(pn, H), 0.), .02)*.25, 50.); col = mix(col, alb*.30*(uSunC*sh*sat(uSun.y) + sky) + rf*Fp, pud); }
    // glöd ur springorna (långt bort: jämnt sken i stället för gnistrande streck) och guld på det som bryter igenom
    float g = vC.g; ${extra.glow || ''} if(g > .001){ float fl = 1./(1. + sq(dist/40.)), kf = side ? smoothstep(.016, .045, ps) : 0.; if(kf > 0.){ float sd = vP.x < vF.z*.5 ? 1. : -1., w = max(.022, .85*fs), hB = textureLod(tH, muv(vW.xz + vec2(vF.y, -vF.x)*sd*(edge + .16) - gN.xz*.14), 0.).r; col += uGlow*g*kf*.40*exp(-sq(edge/w))*min(1., .055/w)*exp(-max(vW.y - hB, 0.)*3.); } col += uGlow*g*(side ? vec3((1. - .8*kf*step(vW.y, hN))*(.30 + .7*smoothstep(.0,.35,depth))*mix(.45, 1., fl)*exp(-max(vW.y - hN, 0.)*${(extra.fall || .75).toFixed(2)})) : vec3(1.,.66,.38)*(exp(-edge/.010)*.40*fl + .045*(1. - fl)))*(.55 + .9*rk.b); }
    if(vC.b > .001) col += uGlow*vec3(1.,.80,.55)*vC.b*(side ? (.60*exp(-depth*1.8) + .26*exp(-depth*.15))*(.4 + 1.1*rk.b) : (.55 + .85*rk.b)*(1. + .5*sat(1. - edge/.06)));
    ${extra.final || ''}
    o = vec4(max(col, 0.), 1.); }`;

export class StoneField {
  // lat: { W, H, px, pz, x0, z0, jit, gap, seed, skip }. res = höjdkartans texlar per meter. rim = marginal i meter
  constructor(ctx, lat, { res = 8, rim = 8, base = -1.2, top = 27, chunk = 16, extra = {}, floor = -1, sky } = {}) {
    this.ctx = ctx; this.lat = lat; const { W, H, px, pz, x0, z0 } = lat, c = cells(lat), n = c.ids.length / 2; this.P = c.P; this.count = n;
    const X0 = x0 - rim, X1 = x0 + W * px + rim, Z1 = z0 + pz + rim, Z0 = z0 - (H + 0.5) * pz - rim, w = Math.ceil((X1 - X0) * res), h = Math.ceil((Z1 - Z0) * res); this.w = w; this.h = h; this.res = res;
    const map = new THREE.Vector4(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)); this.cell = target(W, H, { min: THREE.NearestFilter, mag: THREE.NearestFilter });
    const id = target(w, h, { type: THREE.UnsignedByteType, min: THREE.NearestFilter, mag: THREE.NearestFilter }); this.tId = id; this.relief = target(w, h, { format: THREE.RGFormat, min: THREE.LinearMipmapLinearFilter, mips: true }); const sk = this.sk = ctx.q.name === 'ultra' ? 1 : 2; this.sA = target(Math.ceil(w / sk), Math.ceil(h / sk), { format: THREE.RGFormat }); this.sB = target(Math.ceil(w / sk), Math.ceil(h / sk), { format: THREE.RGFormat });           // skuggkartan är grövre än höjdkartan, utom i filmkvalitet
    const has = new Uint8Array(W * H); for (let k = 0; k < n; k++) has[c.ids[k * 2 + 1] * W + c.ids[k * 2]] = 1;
    const pd = new Float32Array(W * H * 4); for (let k = 0; k < W * H; k++) { pd[k * 4] = c.P[k * 2]; pd[k * 4 + 1] = c.P[k * 2 + 1]; pd[k * 4 + 2] = has[k]; } this.tP = floatTex(pd, W, H);
    const pid = new Pass(ID_FS, { tP: V(this.tP), uMap: V(map), uLat: V(new THREE.Vector4(x0, z0, px, pz)), uWH: V(new THREE.Vector2(W, H)) }); pid.render(ctx.r, id); pid.dispose();
    this.pRel = new Pass(RELIEF_FS, { tId: V(id.texture), tCell: V(this.cell.texture), uFloor: V(floor) }); this.pS0 = new Pass(SH0_FS, { tH: V(this.relief.texture), d: V(new THREE.Vector2()), dl: V(0), k: V(0) }); this.pSn = new Pass(SHN_FS, { t: V(null), d: V(new THREE.Vector2()), dl: V(0), k: V(0) });
    // ljuset delas av allt i scenen: samma objekt, så räcker det att ändra på ett ställe
    this.L = { tH: V(this.relief.texture), tS: V(this.sA.texture), tSky: V(sky), uMap: V(map), uSun: V(new THREE.Vector3(0, 1, 0)), uSunC: V(new THREE.Color(1, 1, 1)), uEye: V(new THREE.Vector3()), uSoft: V(0.016), uLod: V(Math.log2(res)), uTop: V(30), uAmb: V(1.6), uShaft: V(new THREE.Vector4(0, 0, 1, 0)), uBeam: V(new THREE.Vector4(0, 0, 1, .5)), uGlow: V(new THREE.Color(1, 0.62, 0.28)), uRow: V(1e9) };
    const rk = rock(ctx); this.u = { ...this.L, tCell: V(this.cell.texture), tRS: V(rk.side), tRT: V(rk.top), tRF: V(rk.soft), uBase: V(base), uDx: V(0), uWet: V(0.4), uPud: V(0), uJit: V(0), uTime: V(0), uRefl: V(ctx.q.name === 'low' ? 0 : 1), ...(extra.uniforms || {}) };
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: STONE_VS, fragmentShader: stoneFS(extra) });
    // geometri i block om några rader (eller som scenen vill, lat.block): block utanför bild ritas inte, avlägsna block har enklare pelare
    const at = (k) => (c.ids[k * 2 + 1] * W + c.ids[k * 2]) * 2, bl = new Int16Array(n), ord = Array.from({ length: n }, (_, k) => k); for (let k = 0; k < n; k++) bl[k] = lat.block ? lat.block(c.ids[k * 2], c.ids[k * 2 + 1], c.P[at(k)], c.P[at(k) + 1]) : Math.floor(c.ids[k * 2 + 1] / chunk); if (lat.block) ord.sort((a, b) => bl[a] - bl[b] || a - b);
    const K = new Int16Array(n * 16), C = new Uint16Array(n * 2), P = new Float32Array(n * 2); ord.forEach((o, k) => { for (let q = 0; q < 16; q++) K[k * 16 + q] = Math.round(Math.max(-1, Math.min(1, c.K[o * 16 + q] / 1.5)) * 32767); C[k * 2] = c.ids[o * 2]; C[k * 2 + 1] = c.ids[o * 2 + 1]; P[k * 2] = c.P[at(o)]; P[k * 2 + 1] = c.P[at(o) + 1]; });
    const full = column(true), lite = column(false); this.group = new THREE.Group(); this.blocks = []; let a = 0;
    while (a < n) { const j0 = bl[ord[a]]; let b = a; while (b < n && bl[ord[b]] === j0) b++;
      const mk = (g0) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.pos); g.setIndex(g0.ix); g.instanceCount = b - a; g.setAttribute('aC', new THREE.InstancedBufferAttribute(C.subarray(a * 2, b * 2), 2)); g.setAttribute('aP', new THREE.InstancedBufferAttribute(P.subarray(a * 2, b * 2), 2)); const kb = new THREE.InstancedInterleavedBuffer(K.subarray(a * 16, b * 16), 16); for (let q = 0; q < 4; q++) g.setAttribute('aK' + q, new THREE.InterleavedBufferAttribute(kb, 4, q * 4, true)); return g; };
      let x1 = -1e9, x2 = 1e9, z1 = -1e9, z2 = 1e9; for (let k = a; k < b; k++) { x1 = Math.max(x1, P[k * 2]); x2 = Math.min(x2, P[k * 2]); z1 = Math.max(z1, P[k * 2 + 1]); z2 = Math.min(z2, P[k * 2 + 1]); }
      const m = [mk(full), mk(lite)].map((g) => { g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x1 + x2) / 2, (base + top) / 2, (z1 + z2) / 2), Math.hypot(x1 - x2, z1 - z2, top - base) / 2 + 1.5); const q = new THREE.Mesh(g, this.mat); q.matrixAutoUpdate = false; this.group.add(q); return q; }); this.blocks.push({ m, id: j0, z: (z1 + z2) / 2, z1, z2 }); a = b; }
  }
  static LIGHT = LIGHT;
  // flera scener delar fältet: byt cellpass när scenen byts
  setPass(who, make) { if (this.who === who) return; this.who = who; this.passes ||= new Map(); if (!this.passes.has(who)) { this.pCell = null; make(); this.passes.set(who, this.pCell); } this.pCell = this.passes.get(who); this.key = null; }
  // cellpasset skrivs av scenen: void main(){ ivec2 id = ivec2(gl_FragCoord.xy); ... o = vec4(höjd, springglöd, guld, väta); }
  setCells(frag, uniforms) { this.pCell = new Pass(CELL_HEAD + frag, uniforms); }
  // räkna om höjder och skuggor. key: allt som påverkar cellerna, som en sträng (utelämnad: räkna om). Skuggorna räknas om när cellerna eller solen ändrats
  prepare(r, key) {
    const s0 = this.L.uSun.value, same = key !== undefined && this.key === key, sk = `${s0.x.toFixed(5)},${s0.y.toFixed(5)},${s0.z.toFixed(5)}`; if (same && this.sunKey === sk) return; const ac = r.autoClear; r.autoClear = false; if (!same) { this.pCell.render(r, this.cell); this.pRel.render(r, this.relief); } this.key = key; this.sunKey = sk;
    if (this.L.uSun.value.y > 0.002) { const s = this.L.uSun.value, l = Math.hypot(s.x, s.z), k = s.y / l, dx = s.x / l, dz = s.z / l, m = this.L.uMap.value, d0 = this.sk / this.res, n = clamp(Math.ceil(Math.log2(this.L.uTop.value / k / d0) / 2), 2, 6); let A = this.sA, B = this.sB;
      let u = this.pS0.u; u.d.value.set(dx * d0 * m.z, dz * d0 * m.w); u.dl.value = d0; u.k.value = k; this.pS0.render(r, A); u = this.pSn.u; u.k.value = k;
      for (let i = 0; i < n; i++) { const d = d0 * 4 ** i; u.t.value = A.texture; u.d.value.set(dx * d * m.z, dz * d * m.w); u.dl.value = d; this.pSn.render(r, B); [A, B] = [B, A]; } this.L.tS.value = A.texture; }
    r.autoClear = ac;
  }
  // välj detaljnivå och ordning efter kameran
  aim(cam, near = 62) { const e = this.L.uEye.value.setFromMatrixPosition(cam.matrixWorld); for (const b of this.blocks) { const d = e.z > b.z1 ? e.z - b.z1 : e.z < b.z2 ? b.z2 - e.z : 0, n = Math.hypot(d, Math.max(0, e.y - 16)) < near && this.ctx.q.name !== 'low'; b.m[0].visible = n; b.m[1].visible = !n; b.m[0].renderOrder = b.m[1].renderOrder = 1 + d * 0.001; } }
  dispose() { for (const t of [this.cell, this.tId, this.relief, this.sA, this.sB]) t.dispose(); this.tP.dispose(); this.mat.dispose(); for (const b of this.blocks) for (const m of b.m) m.geometry.dispose(); this.passes?.forEach((p) => p.dispose()); this.pRel.dispose(); this.pS0.dispose(); this.pSn.dispose(); }
}

// Himlen som liten karta med mipmaps: reflexer (skarp nivå) och omgivningsljus (suddig nivå) ur samma bild
export class SkyMap {
  constructor(skyU, n = 192) { this.rt = target(n, n, { min: THREE.LinearMipmapLinearFilter, mips: true }); this.p = new Pass(SKY_FS, skyU); this.key = null; }
  render(r, key) { if (key !== undefined && key === this.key) return; this.key = key; this.p.render(r, this.rt); }
  dispose() { this.rt.dispose(); this.p.dispose(); }
}
