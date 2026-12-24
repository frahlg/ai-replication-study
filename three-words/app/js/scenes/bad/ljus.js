// Ljuset i studion. Sex lampor, var och en inbakad för sig med riktiga mjuka skuggor när scenen laddas:
// himmel (allmänljus), softbox i taket, fönster, hård strålkastare bakifrån, vattnets eget sken, glödlampan.
// Under filmen är varje lampa bara ett reglage. Så kan strömmen gå med ett klick utan att något räknas om.
import * as THREE from 'three';
import { hdrTarget } from '../../engine/core.js';
import { COMMON, HASH } from '../../engine/glsl.js';
import { rng } from '../../engine/math.js';

// Rundhorisonten: golv från ZF till ZB, hålkäl med radien R, vägg upp till YT
export const CYC = { ZF: 6, ZB: -2.3, R: 1.2, YT: 5.2, X: 7 };
const LF = CYC.ZF - CYC.ZB, LC = (Math.PI / 2) * CYC.R, LW = CYC.YT - CYC.R, LT = LF + LC + LW;
export const LAMP = [0.5, 1.1, 0.66];                       // glödlampan
export const BOX = { c: [0, 3.2, -0.45], s: [3.4, 2.0] };     // softboxen
export const WIN = { x: -3.7, y: 1.98, z: 0.12, w: 1.86, h: 1.72 }; // fönstret, i bilden syns bara dess ljus
export const FIELD = { x: 0.10, z: 0.70, d: 0.019, cols: 55, rows: 76, tw: 144, th: 84 };  // batterifältet: 55 · 76 = 4 180. tw, th: kartans storlek (plats för 139 kolumner när badet är 90 grader)
export const D_WIN = new THREE.Vector3(-4.2, 1.95, -0.95).normalize(); // riktning mot ljuset utanför fönstret
export const D_SPOT = new THREE.Vector3(1.75, 2.75, -2.55).normalize();
export const D_KEY = new THREE.Vector3(-1.55, 2.05, 1.75).normalize(); // en smal strålkastare snett framifrån, bara för flaskan

// texturens koordinater är sträckta: fyra gånger tätare kring karet än ute vid kanterna
const G = (x, c) => x / (Math.abs(x) + c), WX = 2.3, WS = 2.4, S0 = 4.7, gx = G(CYC.X, WX), ga = G(-S0, WS), gb = G(LT - S0, WS);
const mapU = (x) => G(x, WX) / gx * 0.5 + 0.5, mapV = (q) => (G(q - S0, WS) - ga) / (gb - ga);
export function cycMesh(nx = 120, ns = 150) {
  const p = [], n = [], uv = [], i = []; const X = (u) => { const v = (u * 2 - 1) * gx; return u <= 0 ? -CYC.X : u >= 1 ? CYC.X : (v * WX) / (1 - Math.abs(v)); };
  for (let k = 0; k <= ns; k++) { const v = k / ns, gg = ga + (gb - ga) * v, s = k === 0 ? 0 : k === ns ? LT : S0 + (gg * WS) / (1 - Math.abs(gg)); let y, z, ny, nz; if (s < LF) { y = 0; z = CYC.ZF - s; ny = 1; nz = 0; } else if (s < LF + LC) { const a = (s - LF) / CYC.R; y = CYC.R - CYC.R * Math.cos(a); z = CYC.ZB - CYC.R * Math.sin(a); ny = Math.cos(a); nz = Math.sin(a); } else { y = CYC.R + s - LF - LC; z = CYC.ZB - CYC.R; ny = 0; nz = 1; }
    for (let j = 0; j <= nx; j++) { const x = X(j / nx); p.push(x, y, z); n.push(0, ny, nz); uv.push(mapU(x), mapV(s)); } }
  for (let k = 0; k < ns; k++) for (let j = 0; j < nx; j++) { const a = k * (nx + 1) + j, b = a + 1, c = a + nx + 1, d = c + 1; i.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
}
const f = (x) => Number(x).toFixed(5), v3 = (a) => `vec3(${a.map(f).join(',')})`;
// femton strålar genom flaskans vätska, en cylinderlins med brytningsindex 1,47. På avståndet s (i flaskradier) bakom flaskan hamnar strålen på x - s*y. z = hur mycket som släpps igenom
const LINS = Array.from({ length: 15 }, (_, j) => { const b = Math.max(-0.995, Math.min(0.995, ((j - 0.5) / 14) * 2 - 1)), d = 2 * (Math.asin(b) - Math.asin(b / 1.47)); return new THREE.Vector3(b / Math.cos(d), Math.tan(d), 1 - Math.abs(b) ** 7); });
export const CYC_GLSL = /* glsl */`
#define ZF ${f(CYC.ZF)}
#define ZB ${f(CYC.ZB)}
#define RC ${f(CYC.R)}
#define YT ${f(CYC.YT)}
#define LF_ ${f(LF)}
#define LC_ ${f(LC)}
#define LT_ ${f(LT)}
vec2 cycUV(vec3 p){ float s = p.z > ZB ? ZF - p.z : (p.y < RC ? LF_ + RC*atan(ZB - p.z, max(RC - p.y, 1e-4)) : LF_ + LC_ + p.y - RC); return vec2(p.x/(abs(p.x) + ${f(WX)})*${f(0.5 / gx)} + .5, ((s - ${f(S0)})/(abs(s - ${f(S0)}) + ${f(WS)}) - ${f(ga)})*${f(1 / (gb - ga))}); }`;

// Ljussättning i shader. Alla material i scenen delar den här biten.
export const LJUS = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
${COMMON}${HASH}${CYC_GLSL}
uniform sampler2D B0, B1, tNoise, tState; uniform vec3 lAmb, lSoft, lWin, lSpot, lBath, lBulb, lBatt, lRoom, lKey, lCyc, camP; uniform vec4 uMask, uKeyM, uBt[2]; uniform float uBtL; uniform vec3 uLins[15]; uniform float uField, uTime, uMir, uGn, uPxr;
const vec3 P_LAMP = ${v3(LAMP)}; const vec3 D_WIN = ${v3(D_WIN.toArray())}; const vec3 D_SPOT = ${v3(D_SPOT.toArray())}; const vec3 D_KEY = ${v3(D_KEY.toArray())}; const vec3 FLOOR = vec3(.46,.425,.385);
vec3 enc(vec3 c){ c = max(c, 0.); return c/(1. + max(c.r, max(c.g, c.b))); }          // pressar ihop ljuset så att kantutjämningen klarar glödtråden
vec3 dec(vec3 c){ return c/max(1. - max(c.r, max(c.g, c.b)), .004); }
// strålkastarens spjäll: uMask = mitt (x, z), radie, mjuk kant. radie 9 = helt öppet
float spotMask(vec3 P){ vec3 q = P + D_SPOT*((.5 - P.y)/D_SPOT.y); float d = length((q.xz - uMask.xy)*vec2(1., 1.)); return 1. - smoothstep(uMask.z, uMask.z + uMask.w, d); }
float keyMask(vec3 P){ vec3 q = P + D_KEY*((.5 - P.y)/D_KEY.y); return 1. - smoothstep(uKeyM.z, uKeyM.z + uKeyM.w, length(q.xz - uKeyM.xy)); }
vec3 bakedE(vec4 a, vec4 b, vec3 P){ return lAmb*a.r + lSoft*a.g + lWin*a.b + lSpot*a.a*spotMask(P) + lBath*b.r + lBulb*b.g + lKey*b.a*keyMask(P); }
// ljuset genom flaskan: vätskan är en cylinderlins, så skuggan blir bärnsten med en ljus strimma i mitten. Etiketten skymmer. Lamporna är stora: skarpt vid foten, sedan växer halvskuggan snabbt, så att ingen kant ligger kvar som en rak linje på bordet
vec3 botT(vec3 P, vec3 L){ vec3 T = vec3(1.); float hl = length(L.xz); vec2 dr = L.xz/hl; for(int i = 0; i < 2; i++){ if(uBt[i].w < .5) continue; vec2 d = uBt[i].xz - P.xz; float al = dot(d, dr), pe = (d.x*dr.y - d.y*dr.x)/.0435, x = abs(pe); float fram = al + .0435*sqrt(max(1. - pe*pe, 0.)); if(fram < -.0014 || al > .46 || x > 2.6) continue; // skuggan börjar vid den runda foten, inte vid en rak linje
    float s = max(al, 0.)/.0435, pn = .045 + .115*s, ph = pn*.052, h = P.y - uBt[i].y + max(al, 0.)*L.y/hl; if(h > .300 + ph || h < -.0005) continue;  // pn: halvskuggan i sidled, i flaskradier. ph: i höjdled, i meter
    float w = h < .176 ? 1. : h < .207 ? mix(1., .35, smoothstep(.176, .207, h)) : h < .230 ? .34 : h < .243 ? .5 : h < .25 ? .3 : .47*sqrt(max(1. - sq((h - .2715)/.0235), .04)); vec3 tl = vec3(1.), tg = vec3(1.); float fri = smoothstep(1. - pn, 1. + pn, x);
    if(h < uBtL + ph){ float I = 0., xp = uLins[0].x - s*uLins[0].y; for(int k = 1; k < 15; k++){ float xx = uLins[k].x - s*uLins[k].y, g = max(.085 + pn*.55, abs(xx - xp)*.85); I += exp(-sq((pe - xx)/g))*uLins[k].z/g; xp = xx; } I *= 2./14./1.7725; vec3 am = exp(-.0435*1.7*vec3(1.5, 4.7, 23.)); float lb = smoothstep(.056 - ph, .056 + ph, h)*smoothstep(.142 + ph, .142 - ph, h)*(1. - smoothstep(.935 - pn, .935 + pn, x)); tl = am*I*.86*smoothstep(2.6, 1.2, x)*(1. - .92*lb) + fri; }
    if(h > uBtL - ph){ float e = x/w, pw = pn/w; tg = mix(vec3(.80)*(1. - .72*smoothstep(.62 - pw*.5, .98 + pw*.2, e))*mix(1., .62, smoothstep(.205 - ph, .205 + ph, h)), vec3(1.), smoothstep(1. - pw, 1. + pw, e)); }
    vec3 t = mix(tl, tg, smoothstep(uBtL - ph, uBtL + ph, h)); T *= mix(t, vec3(1.), max(smoothstep(.291 - ph, .291 + ph, h), 1. - smoothstep(-.0014, .0014, fram))); } return T; }
vec3 bounce(vec4 b){ return (lSoft*.55 + lAmb*.6 + lWin*.10 + lBulb*.10 + lSpot*.18)*b.b*FLOOR; }   // golvets återsken
float gobo(vec3 P, vec3 L, float bl){ if(L.x > -.05) return 0.; float t = (${f(WIN.x)} - P.x)/L.x; vec2 q = (P + L*t).zy - vec2(${f(WIN.z)}, ${f(WIN.y)}); vec2 h = vec2(${f(WIN.w / 2)}, ${f(WIN.h / 2)});
  vec2 e = smoothstep(vec2(0.), vec2(.02) + bl, h - abs(q)); float m = e.x*e.y; float w = .022; m *= smoothstep(w - bl*.5, w + bl + .012, abs(q.x)); vec2 r = abs(fract((q.y/h.y*.5 + .5)*3. - .5) - .5)*2.*vec2(h.y/3.); m *= smoothstep(w - bl*.5, w + bl + .012, r.x + (abs(q.y) > h.y*.8 ? 1. : 0.)); return m*step(0., t); }
float ggx(float nh, float a){ float a2 = a*a, d = nh*nh*(a2 - 1.) + 1.; return a2/(PI*d*d); }
float fres(float c, float f0){ return f0 + (1. - f0)*pow(1. - sat(c), 5.); }
vec3 fresC(float c, vec3 f0){ return f0 + (1. - f0)*pow(1. - sat(c), 5.); }
vec3 specL(vec3 N, vec3 V, vec3 L, float ro, vec3 f0){ vec3 H = normalize(V + L); float a = max(ro*ro, .0016), nl = sat(dot(N, L)), nv = max(dot(N, V), .04), nh = sat(dot(N, H)); float k = a*.5; float g = 1./((nl*(1. - k) + k)*(nv*(1. - k) + k)*4.); return fresC(dot(V, H), f0)*ggx(nh, a)*g*nl; }
// horisontljuset: lampor längs hålkälen lyser upp väggen nedifrån
vec3 cycW(vec3 P){ float k = smoothstep(ZB + 2.6, ZB - RC*.7, P.z), y = max(P.y, 0.); return lCyc*k*(.30 + .70*exp(-sq((y - .7)/1.55)))*(1. - .66*smoothstep(1.7, 5.0, abs(P.x))); }
vec3 cycRad(vec2 uv, float lod, vec3 P){ vec4 a = textureLod(B0, uv, lod), b = textureLod(B1, uv, lod); return FLOOR*(bakedE(a, b, P) + cycW(P)); }
#define YW_ 0.59920
// batterifältet: tState r = står här, g = lyser, b = blixt. Fältets ruta i världen:
#define FX0 ${f(FIELD.x)}
#define FZ0 ${f(FIELD.z)}
#define PITCH ${f(FIELD.d)}
const vec2 FT_ = vec2(${f(FIELD.tw)}, ${f(FIELD.th)});
vec2 fieldUV(vec2 xz){ return ((xz - vec2(FX0, FZ0))/PITCH + 4.5)/FT_; }
// på långt håll, när ett batteri är mindre än ett par bildpunkter, glider fältet (och golvet mellan batterierna) över i sin medelfärg. Annars bildas falska mönster (moaré). pp: bildpunkter per batteri
float farK(float pp, float vy){ return .84*max(smoothstep(1.9, .8, pp*abs(vy)), smoothstep(2.6, 1.3, pp)); }
vec3 farC(vec3 Em, vec3 Lv, float dead, vec3 hot){ return Em*mix(vec3(.045,.030,.027), vec3(.093,.073,.045), dead) + Lv*mix(.2, 1.2, dead) + hot*vec3(.159,.097,.086); } // anpassat block för block mot fältets medelvärde efter bildens tonkurva: glödande ringar väger mindre i bild än i ljus
// Exakt skugga mellan stående batterier: stega mot ljuset genom rutnätet av cylindrar. own = egen ruta (hoppas över)
float batSh(vec3 P, vec3 L, vec2 own, float on){ if(on < .5 || uField < .5 || P.y > .0495 || L.y < .03) return 1.; vec2 p = (P.xz - vec2(FX0, FZ0))/PITCH; if(p.x < -9. || p.y < -9. || p.x > uGn*16. + 5. || p.y > ${f(FIELD.rows + 8)}) return 1.; float hl = length(L.xz); vec2 d = L.xz/hl, nr = vec2(-d.y, d.x); float T = (.0492 - P.y)/L.y*hl/PITCH, s = 1.; vec2 pv = own;
  for(int i = 0; i < 6; i++){ float a = .30 + float(i)*.62; if(a - .42 > T) break; vec2 c = floor(p + d*a + .5); if(c == own || c == pv) continue; pv = c; if(any(lessThan(c, vec2(0.))) || any(greaterThan(c, vec2(${f(FIELD.tw - 6)}, ${f(FIELD.rows - 1)})))) continue; if(texelFetch(tState, ivec2(c) + 4, 0).r < .5) continue; vec2 q = c - p; float al = dot(q, d), pe = abs(dot(q, nr)), w = .025 + .05*a; if(al < .05) continue; s = min(s, max(smoothstep(.382 - w, .382 + w, pe), smoothstep(T - .05, T + .10, al - .30))); }
  return s; }
// vad en stråle ser i studion: golv, hålkäl, vägg, softbox, fönster, vattnet, batterierna
vec3 envR(vec3 P, vec3 R, float ro, float up){
  vec3 c; float lod = 1. + ro*7., tf = R.y < -.001 ? P.y/-R.y : 1e4; vec3 h = P + R*tf;
  if(tf < 1e3 && h.z > ZB){ float ut = smoothstep(4.6, 7., max(abs(h.x), h.z + .6)); h.z = min(h.z, ZF - .1); c = mix(cycRad(cycUV(h), lod, h), lRoom*.6, ut); // golvet tar slut, sedan är det mörkt
    vec2 fu = fieldUV(h.xz); if(uField > .5 && all(greaterThan(fu, vec2(0.))) && all(lessThan(fu, vec2(1.)))){ vec4 s = textureLod(tState, fu, 1. + ro*3.); c = mix(c, c*.35 + lBatt*s.g*.16, min(s.r, 1.)*.9); } }
  else if(R.z < -.001){ float a = R.y*R.y + R.z*R.z, b = (P.y - RC)*R.y + (P.z - ZB)*R.z, q = sq(P.y - RC) + sq(P.z - ZB) - RC*RC; float t = (-b + sqrt(max(b*b - a*q, 0.)))/a; h = P + R*t; if(h.y > RC){ t = (ZB - RC - P.z)/R.z; h = P + R*t; } c = h.y > YT ? lRoom*.4 : cycRad(cycUV(h), lod, h); c = mix(c, lRoom*.6, max(smoothstep(YT - 1.6, YT, h.y), smoothstep(4.6, 7., abs(h.x)))); }
  else c = lRoom*(.45 + .55*sat(R.y*.8 + .3));
  float hw = .03 + ro*.85; if(R.z > 0. && abs(R.y) < hw){ vec3 q = P + R*(P.y/max(abs(R.y), hw*.5)); q = vec3(clamp(q.x, -6.9, 6.9), 0., min(q.z, ZF - .1)); c = mix(cycRad(cycUV(q), lod, q), lRoom*(.45 + .55*sat(R.y*.8 + .3)), smoothstep(-hw, hw, R.y)); } // horisonten åt kamerans håll är mjuk, annars blir kromets reflexer taggiga
  if(R.y > .001){ float t = (${f(BOX.c[1])} - P.y)/R.y; vec2 q = abs((P + R*t).xz - vec2(${f(BOX.c[0])}, ${f(BOX.c[2])})), h = vec2(${f(BOX.s[0] / 2)}, ${f(BOX.s[1] / 2)}); vec2 e = 1. - smoothstep(h - .05 - ro*t*.55, h + .03 + ro*t*.55, q); c += lSoft*3.4*e.x*e.y*(1. - .25*dot(q/h, q/h))*up; }
  if(R.x < -.02){ float t = (${f(WIN.x)} - P.x)/R.x; c += lWin*2.6*gobo(P, R, ro*t*.4)*up*(.7 + .3*sat(R.y*2.)); }
  if(P.y > YW_ && R.y < 0.){ float t = (P.y - YW_)/-R.y; vec2 q = (P + R*t).xz/vec2(.91, .43); float d = pow(abs(q.x), 2.6) + pow(abs(q.y), 2.6); float m = 1. - smoothstep(1. - ro*1.5 - .03, 1. + ro*1.5 + .03, d); c = mix(c, lBath*1.15 + (lSoft + lSpot*.6 + lAmb)*vec3(.62,.72,.70) + lWin*.10, m); }
  return c; }
`;

// Små uniforma behållare som alla material delar
export const ljusU = () => { const V = (value) => ({ value }), C = () => V(new THREE.Vector3()); return { B0: V(null), B1: V(null), tNoise: V(null), tState: V(null), lAmb: C(), lSoft: C(), lWin: C(), lSpot: C(), lBath: C(), lBulb: C(), lBatt: C(), lRoom: C(), lKey: C(), lCyc: C(), camP: C(), uKeyM: V(new THREE.Vector4(-0.7, 0.95, 0.3, 0.12)), uBt: V([new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)]), uBtL: V(0.17), uMask: V(new THREE.Vector4(0, 0, 9, 1)), uField: V(0), uGn: V(0), uTime: V(0), uMir: V(0), uPxr: V(1e3), uLins: V(LINS) }; };

// Bakar ljuset: många skuggkartor från punkter på varje lampa läggs ihop. stat: allt som står stilla. Ger en textur för rundhorisonten och ett värde per hörn för sakerna.
export function bake(ctx, stat, cyc, { size = 1024, res = 1024, k = 1 } = {}) {
  const r = ctx.r, W = 512, n = stat.attributes.position.count, Hh = Math.ceil(n / W), V = (value) => ({ value }), prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
  const dRT = hdrTarget(size, size, { depth: true, type: THREE.UnsignedByteType }), cR = hdrTarget(res, res, { count: 2, mips: true, min: THREE.LinearMipmapLinearFilter }), vR = hdrTarget(W, Hh, { count: 2, min: THREE.NearestFilter, mag: THREE.NearestFilter });
  cR.textures.forEach((t) => { t.anisotropy = 8; t.generateMipmaps = false; }); // mipkedjan görs en gång, på slutet
  const cast = new THREE.BufferGeometry(); cast.setAttribute('position', stat.attributes.position); cast.setIndex(stat.index); cast.boundingSphere = stat.boundingSphere; cast.setDrawRange(0, stat.userData.cast ?? Infinity); // telefonen kastar ingen inbakad skugga, den försvinner i ett klipp
  const dm = new THREE.Mesh(cast, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'out vec4 o; void main(){ o = vec4(1.); }' })); dm.frustumCulled = false; const dS = new THREE.Scene(); dS.add(dm);
  const u = { dT: V(dRT.depthTexture), dVP: V(new THREE.Matrix4()), LP: V(new THREE.Vector3()), LN: V(new THREE.Vector3()), kind: V(0), wgt: V(1), c0: V(new THREE.Vector4()), c1: V(new THREE.Vector4()), bnc: V(0), cF: V(null), sz: V(new THREE.Vector2(W, Hh)), jt: V(new THREE.Vector2()) };
  const frag = /* glsl */`precision highp float; precision highp sampler2D; in vec3 P, N; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; ${COMMON}${CYC_GLSL} uniform sampler2D dT, cF; uniform mat4 dVP; uniform vec3 LP, LN; uniform int kind; uniform float wgt, bnc; uniform vec4 c0, c1;
    float gob(vec3 P, vec3 L){ float t = (${f(WIN.x)} - P.x)/min(L.x, -.01); vec2 q = (P + L*t).zy - vec2(${f(WIN.z)}, ${f(WIN.y)}), h = vec2(${f(WIN.w / 2)}, ${f(WIN.h / 2)}); vec2 e = 1. - smoothstep(h - .014, h + .014, abs(q)); float m = e.x*e.y*smoothstep(.010, .038, abs(q.x)); float r = abs(fract((q.y/h.y*.5 + .5)*3. - .5) - .5)*2.*h.y/3.; if(abs(q.y) < h.y*.8) m *= smoothstep(.010, .038, r); return m; }
    void main(){ vec3 n = normalize(N); vec3 L = LP; float E = wgt; if(kind == 1){ vec3 d = LP - P; float d2 = dot(d, d); L = d/sqrt(d2); E *= max(dot(-L, LN), 0.)/d2; } if(kind == 2){ vec3 d = LP - P; float d2 = dot(d, d); L = d/sqrt(d2); E /= d2; }
      E *= max(dot(n, L), 0.); vec4 q = dVP*vec4(P + n*.006 + L*.005, 1.); q.xyz = q.xyz/q.w*.5 + .5; float v = 1.; if(all(greaterThan(q.xyz, vec3(0.))) && all(lessThan(q.xyz, vec3(1.)))) { vec2 sz = vec2(textureSize(dT, 0)), g = q.xy*sz - .5, fr = fract(g); ivec2 i = ivec2(floor(g)); float z = q.z - .00035; v = mix(mix(step(z, texelFetch(dT, i, 0).r), step(z, texelFetch(dT, i + ivec2(1,0), 0).r), fr.x), mix(step(z, texelFetch(dT, i + ivec2(0,1), 0).r), step(z, texelFetch(dT, i + ivec2(1,1), 0).r), fr.x), fr.y); }
      if(kind == 3) v *= gob(P, L); if(kind == 4){ vec3 g = P + L*((.5 - P.y)/L.y); v *= 1. - smoothstep(.95, 2.7, length((g.xz - vec2(-.05,.25))*vec2(.92,1.))); }
      if(bnc > .5){ vec3 h = P + L*(max(P.y, .001)/max(-L.y, .02)); vec4 f = textureLod(cF, cycUV(h), 2.); v *= f.g*.62 + f.r*.38; }
      o0 = c0*E*v; o1 = c1*E*v; }`;
  const mk = (vs) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, vertexShader: vs, fragmentShader: frag }); return m; };
  const cM = new THREE.Mesh(cyc, mk('uniform vec2 jt; out vec3 P, N; void main(){ P = position; N = normal; gl_Position = vec4(uv*2.-1. + jt, 0., 1.); }')); cM.frustumCulled = false; const cS = new THREE.Scene(); cS.add(cM);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', stat.attributes.position); pg.setAttribute('normal', stat.attributes.normal); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const vM = new THREE.Points(pg, mk('uniform vec2 sz; out vec3 P, N; void main(){ P = position; N = normal; int i = gl_VertexID, w = int(sz.x); vec2 q = vec2(float(i % w), float(i / w)) + .5; gl_Position = vec4(q/sz*2.-1., 0., 1.); gl_PointSize = 1.; }')); vM.frustumCulled = false; const vS = new THREE.Scene(); vS.add(vM);
  const { segs, rows } = stat.userData.tub, tP = [], tN = [], tU = [], tI = [], sp = stat.attributes.position.array, sn = stat.attributes.normal.array; for (let k = 0; k < rows; k++) for (let j = 0; j <= segs; j++) { const a = (k * segs + (j % segs)) * 3; tP.push(sp[a], sp[a + 1], sp[a + 2]); tN.push(sn[a], sn[a + 1], sn[a + 2]); tU.push(j / segs, k / (rows - 1)); if (k < rows - 1 && j < segs) { const q = k * (segs + 1) + j; tI.push(q, q + 1, q + segs + 1, q + 1, q + segs + 2, q + segs + 1); } }
  const tG = new THREE.BufferGeometry(); tG.setAttribute('position', new THREE.Float32BufferAttribute(tP, 3)); tG.setAttribute('normal', new THREE.Float32BufferAttribute(tN, 3)); tG.setAttribute('uv', new THREE.Float32BufferAttribute(tU, 2)); tG.setIndex(tI); tG.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const tR = hdrTarget(res, res / 2, { count: 2 }); tR.textures.forEach((t) => { t.wrapS = THREE.RepeatWrapping; }); const tM = new THREE.Mesh(tG, cM.material); tM.frustumCulled = false; const tS = new THREE.Scene(); tS.add(tM);
  for (const t of [cR, vR, tR]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); }
  const ortho = new THREE.OrthographicCamera(-1.75, 1.75, 1.75, -1.75, 0.1, 9), persp = new THREE.PerspectiveCamera(70, 1, 0.05, 9), C = new THREE.Vector3(0, 0.55, 0.12), R = rng(7), cam0 = new THREE.Camera();
  const shot = (cam) => { cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); u.dVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); r.setRenderTarget(dRT); r.setClearColor(0, 1); r.clear(); r.render(dS, cam); };
  let ns = 0; const splat = (onCyc = true, onV = true) => { ns++; const jx = ((ns * 0.754878) % 1) - 0.5, jy = ((ns * 0.56984) % 1) - 0.5; if (onCyc) { u.jt.value.set((jx * 4) / res, (jy * 4) / res); r.setRenderTarget(cR); r.render(cS, cam0); } if (onV) { r.setRenderTarget(vR); r.render(vS, cam0); u.jt.value.set((jx * 2) / res, (jy * 4) / res); r.setRenderTarget(tR); r.render(tS, cam0); } }; // jt: en bit av en texel åt varsitt håll per lampläge, så att skuggkanterna blir mjuka
  const dirShot = (d) => { ortho.position.copy(C).addScaledVector(d, 4.5); ortho.up.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).applyAxisAngle(d, ns * 0.71); ortho.lookAt(C); shot(ortho); u.LP.value.copy(d); };
  const ptShot = (p, fov = 70, near = 0.4, to = C, rot = 0) => { persp.fov = fov; persp.near = near; persp.position.copy(p); const d = to.clone().sub(p).normalize(); Math.abs(d.y) > 0.9 ? persp.up.set(Math.cos(rot), 0, Math.sin(rot)) : persp.up.set(0, 1, 0); persp.lookAt(to); shot(persp); u.LP.value.copy(p); };
  const ch = (a, b) => { u.c0.value.set(...a); u.c1.value.set(...b); }, O = [0, 0, 0, 0], GA = 2.399963;
  // himmel: riktningar jämnt över halvklotet. E = medel av cos · sikt, 1 för fri yta uppåt
  let N = Math.round(176 * k); u.kind.value = 0; ch([1, 0, 0, 0], O); for (let i = 0; i < N; i++) { const y = (i + 0.5) / N, q = Math.sqrt(1 - y * y), a = i * GA; u.wgt.value = 2 / N; dirShot(new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q)); splat(); }
  // softbox: punkter på rutan. Normerad så att golvet mitt under får cirka 1
  const nb = Math.max(4, Math.round(8 * Math.sqrt(k))); u.kind.value = 1; u.LN.value.set(0, -1, 0); ch([0, 1, 0, 0], O); u.wgt.value = 9.4 / (nb * nb); for (let i = 0; i < nb; i++) for (let j = 0; j < nb; j++) { ptShot(new THREE.Vector3(BOX.c[0] + ((i + R()) / nb - 0.5) * BOX.s[0], BOX.c[1], BOX.c[2] + ((j + R()) / nb - 0.5) * BOX.s[1]), 62); splat(); }
  // fönstret: nästan parallellt ljus, spröjsen ger mönstret
  const cone = (d, ang, n2, fn) => { const t = new THREE.Vector3(0, 1, 0).cross(d).normalize(), b = d.clone().cross(t); for (let i = 0; i < n2; i++) { const q = Math.sqrt((i + 0.5) / n2) * ang, a = i * GA; fn(d.clone().addScaledVector(t, Math.cos(a) * q).addScaledVector(b, Math.sin(a) * q).normalize()); } };
  N = Math.round(56 * k); u.kind.value = 3; ch([0, 0, 1, 0], O); u.wgt.value = 1 / N; cone(D_WIN, 0.021, N, (d) => { dirShot(d); splat(); });
  N = Math.round(64 * k); u.kind.value = 4; ch([0, 0, 0, 1], O); u.wgt.value = 1 / N; cone(D_SPOT, 0.021, N, (d) => { dirShot(d); splat(); });
  N = Math.round(44 * k); u.kind.value = 5; ch(O, [0, 0, 0, 1]); u.wgt.value = 1 / N; cone(D_KEY, 0.021, N, (d) => { dirShot(d); splat(); });
  // vattnets sken uppåt: punkter på ytan, karets kant skymmer
  N = Math.round(72 * k); u.kind.value = 1; u.LN.value.set(0, 1, 0); ch(O, [1, 0, 0, 0]); u.wgt.value = 1.2 / Math.PI / N * 1.0; for (let i = 0; i < N; i++) { const q = Math.sqrt((i + 0.5) / N) * 0.97, a = i * GA; ptShot(new THREE.Vector3(Math.cos(a) * q * 0.88, 0.602, Math.sin(a) * q * 0.41), 150, 0.02, new THREE.Vector3(Math.cos(a) * q * 0.88 + 0.001, 3, Math.sin(a) * q * 0.41)); splat(); }
  // glödlampan: en liten kula
  u.kind.value = 2; ch(O, [0, 1, 0, 0]); { const n2 = Math.max(8, Math.round(26 * k)), rl = 0.027; u.wgt.value = 1.9 / n2; for (let i = 0; i < n2; i++) { const a = i * GA, y = (2 * (i + 0.5)) / n2 - 1, q = Math.sqrt(1 - y * y), x = LAMP[0] + Math.cos(a) * q * rl, z = LAMP[2] + Math.sin(a) * q * rl; ptShot(new THREE.Vector3(x, LAMP[1] + y * rl, z), 142, 0.25, new THREE.Vector3(x + 0.001, 0, z), i * 0.37); splat(); } }
  // golvets återsken på sakerna: riktningar nedåt, golvets eget ljus hämtas ur den färdiga kartan
  cR.textures.forEach((t) => { t.generateMipmaps = true; }); mip(r, cR);
  N = Math.round(88 * k); u.kind.value = 0; u.bnc.value = 1; u.cF.value = cR.textures[0]; ch(O, [0, 0, 1, 0]); for (let i = 0; i < N; i++) { const y = -(i + 0.5) / N, q = Math.sqrt(1 - y * y), a = i * GA; u.wgt.value = 2 / N; dirShot(new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q)); splat(false, true); }
  r.autoClear = ac; r.setRenderTarget(prev); dRT.dispose(); dm.material.dispose(); cM.material.dispose(); vM.material.dispose(); tG.dispose(); pg.dispose(); cast.dispose();
  return { cyc: cR, vert: vR, tub: tR, W };
}
function mip(r, rt) { const s = new THREE.Scene(), ac = r.autoClear; r.autoClear = false; const p = r.getRenderTarget(); r.setRenderTarget(rt); r.render(s, new THREE.Camera()); r.setRenderTarget(p); r.autoClear = ac; } // en tom uppritning räcker för att three ska göra mipkedjan

// värmekamerans palett, kallt till varmt
export const IRON = 'vec3 iron(float x){ x = sat(x); vec3 c = mix(vec3(.004,.008,.045), vec3(.045,.012,.16), smoothstep(0., .16, x)); c = mix(c, vec3(.26,.028,.235), smoothstep(.14, .32, x)); c = mix(c, vec3(.66,.11,.10), smoothstep(.30, .52, x)); c = mix(c, vec3(1.05,.36,.04), smoothstep(.50, .70, x)); c = mix(c, vec3(1.25,.80,.16), smoothstep(.68, .87, x)); return mix(c, vec3(1.5,1.32,.86), smoothstep(.86, 1., x)); }';
