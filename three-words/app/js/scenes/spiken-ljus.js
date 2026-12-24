// Ljuset i rummet där boken spikas upp. Allt räknas direkt i skuggaren, utan inbakade lampor:
// decembersolen genom ett spröjsat fönster, himlen i samma fönster, ljusen på brädan, duken och kornen under papperet.
//
// Rummet: balkens framsida är planet z = 0 och +z pekar mot kameran. Bokens mitt hänger i origo. Väggen står en bit bakom balken, fönsterväggen vinkelrätt åt vänster. Meter.
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { rng } from '../engine/math.js';

export const RUM = { vi: -0.36, vg: -0.455, z0: 0.10, z1: 0.62, y0: -0.17, y1: 1.10, sz: 0.36, sy: 0.075, sh: 0.30, zb: -0.20 }; // fönsterväggens insida, glaset, öppningen, spröjsen, väggen bakom balken
export const BALK = { x0: -0.165, x1: 0.150, y0: -0.64, y1: 0.50 }; // spantet: bredd, och den höjd som har egen teckning
const SOL = new THREE.Vector3(-0.82, 0.36, 0.44).normalize();
export const BOK = [0.170, 0.240, 0.013];                     // bredd, höjd, tjocklek
export const DUKEN = [0.365, 0.012, 0.180, 0.135, -0.182];     // projektorns duk till höger om balken: mitt, halva storleken, djup
export const FASTE = [0.0, 0.1055];                            // där spiken går in
export const PLANKOR = [-0.50, -0.385, -0.262, -0.155, -0.048, 0.071, 0.176, 0.298, 0.402, 0.527, 0.638, 0.77, 0.90]; // springorna i väggen bakom
// torksprickor i balken: x, mitten i höjdled, halva längden, bredd i mm. Ur dem ryker det när spiken går in
export const SPRICKOR = [[-0.128, 0.105, 0.330, 3.4], [0.112, -0.120, 0.360, 4.2], [-0.046, -0.330, 0.200, 2.6], [0.066, 0.330, 0.170, 2.2], [-0.092, -0.180, 0.150, 1.7], [0.030, 0.420, 0.120, 1.5]];
// gamla spikar som sitter kvar i balken: x, y, längd ut, lutning x, lutning y, radie
export const GAMLA = [[-0.137, 0.052, 0.020, 0.1, -0.5, 1.5], [-0.108, 0.142, 0.012, -0.2, 0.1, 1.9], [0.124, 0.088, 0.017, 0.35, -0.3, 1.5], [0.108, -0.052, 0.013, 0.35, -0.45, 1.5], [-0.121, -0.098, 0.018, -0.3, -0.5, 1.4], [0.070, 0.168, 0.014, 0.2, 0.2, 1.7], [0.132, -0.182, 0.021, -0.1, -0.7, 1.4], [-0.040, -0.158, 0.011, 0.1, 0, 2.0], [-0.142, -0.236, 0.020, 0.3, -0.4, 1.5], [0.022, 0.268, 0.013, -0.2, -0.1, 1.8], [-0.070, -0.420, 0.016, 0, -0.2, 1.8], [0.040, -0.480, 0.012, 0.2, 0, 1.6]];
// andras avhandlingar, äldre: var spiken sitter, vridning, bredd, höjd, tjocklek. Var och en hänger i ett hörn
export const ANDRA = [[-0.098, 0.424, 0.52, 0.165, 0.240, 0.011], [0.126, 0.436, -0.63, 0.165, 0.240, 0.009], [0.088, -0.200, -0.44, 0.160, 0.232, 0.012]].map(([x, y, v, b, h, t]) => { const k = v > 0 ? 1 : -1, a = -k * (b / 2 - 0.013), c = -(h / 2 - 0.013); return { x, y, v, b, h, t, mx: x + a * Math.cos(v) - c * Math.sin(v), my: y + a * Math.sin(v) + c * Math.cos(v) }; });

const n = (x) => Number(x).toFixed(5), v3 = (a) => `vec3(${a.map(n).join(', ')})`;
export const RUM_GLSL = /* glsl */`
#define WI ${n(RUM.vi)}
#define WG ${n(RUM.vg)}
#define FZ0 ${n(RUM.z0)}
#define FZ1 ${n(RUM.z1)}
#define FY0 ${n(RUM.y0)}
#define FY1 ${n(RUM.y1)}
#define BX0 ${n(BALK.x0)}
#define BX1 ${n(BALK.x1)}
uniform vec3 uSv;
const vec3 SL = ${v3(SOL.toArray())}; const vec3 BH = ${v3(BOK.map((x) => x / 2))};
const vec3 FC = ${v3([RUM.vg, (RUM.y0 + RUM.y1) / 2, (RUM.z0 + RUM.z1) / 2])}, FU = ${v3([0, (RUM.y1 - RUM.y0) / 2, 0])}, FV = ${v3([0, 0, (RUM.z1 - RUM.z0) / 2])};
float mj(float x, float w){ return smoothstep(-w, w, x); }
float spr(float d, float h, float w){ return mj(d + h, w) - mj(d - h, w); }
// hur mycket av solen som når punkten p genom fönstret, med spröjsens skuggor. Halvskuggan växer med avståndet.
float ruta(vec3 p, float bl){ if(p.x < WG + .001) return 0.; float s = (p.x - WG)/(-SL.x), w = bl + s*.0062 + .0003; vec2 q = p.zy + SL.zy*s; if(q.x < FZ0 - w || q.x > FZ1 + w || q.y < FY0 - w) return 0.;
  float a = mj(q.x - FZ0, w)*mj(FZ1 - q.x, w)*mj(q.y - FY0, w)*mj(FY1 - q.y, w); a *= 1. - spr(q.x - ${n(RUM.sz)}, .0115, w); float dy = q.y - ${n(RUM.sy)}; dy -= ${n(RUM.sh)}*floor(dy/${n(RUM.sh)} + .5); a *= 1. - spr(dy, .0095, w);
  float s2 = (p.x - WI)/(-SL.x); if(s2 > 0.){ vec2 q2 = p.zy + SL.zy*s2; float w2 = bl + s2*.0062 + .0003; a *= mj(q2.x - FZ0, w2)*mj(q2.y - FY0, w2); }
  a *= mix(uSv.x, 1., mj(p.y - uSv.y, uSv.z));                                  // ett moln drar undan: ljuset stryker längs balken
  return a*(1. + .16*sin(q.x*61. + 2.4*sin(q.y*17. + 1.3) + 1.7*sin(q.y*41.))*smoothstep(.02, .004, bl)); }           // gammalt glas är aldrig plant
`;

export const LJUS = /* glsl */`${RUM_GLSL}
uniform vec3 camP, uSol, uHim, uAmb, uLjC, uPro, uDl, uStu, uPap, uHorn; uniform vec4 uLj[5], uNa, uNb, uKo[5], uDuk; uniform mat4 uBi; uniform float uT, uJit, uDz;
// vem skuggar vem: boken och spiken skuggar bara det som hänger på balken, och balken skuggar allt som är bakom den
#if defined(BOKEN) || defined(FRI) || defined(BAKOM)
#define UTANBOK
#endif
#if defined(SPIKEN) || defined(FRI) || defined(BAKOM)
#define UTANSPIK
#endif
float gGul = 0.;
vec3 eInt(vec3 a, vec3 b){ float c = clamp(dot(a, b), -.99999, .99999); return cross(a, b)*(acos(c)/sqrt(1. - c*c)); }
float rectE(vec3 p, vec3 n, vec3 c, vec3 u, vec3 v){ vec3 d = c - p; vec3 a1 = normalize(d-u-v), a2 = normalize(d+u-v), a3 = normalize(d+u+v), a4 = normalize(d-u+v); vec3 f = eInt(a2, a1) + eInt(a3, a2) + eInt(a4, a3) + eInt(a1, a4); if(dot(d, cross(u, v)) > 0.) f = -f; return max(dot(f, n), 0.)*.5; }
float specR(vec3 p, vec3 R, vec3 c, vec3 u, vec3 v, float sg){ vec3 n = normalize(cross(u, v)); float dn = dot(R, n); if(abs(dn) < .02) return 0.; float t = dot(c - p, n)/dn; if(t < 0.) return 0.; vec3 q = p + R*t - c; float lu = length(u), lv = length(v), s = sg*t*2.2/sqrt(abs(dn)) + 1e-4; float x = dot(q, u)/lu, y = dot(q, v)/lv; return (mj(x + lu, s) - mj(x - lu, s))*(mj(y + lv, s) - mj(y - lv, s)); }
// boken som låda i vägen för en stråle. k: hur mjuk kant
float bokS(vec3 p, vec3 l, float tm, float k){ vec3 q = (uBi*vec4(p, 1.)).xyz, d = mat3(uBi)*l; d = mix(d, vec3(1e-6), vec3(lessThan(abs(d), vec3(1e-6)))); vec3 a = (-BH - q)/d, b = (BH - q)/d, mn = min(a, b), mx = max(a, b); float t0 = max(mn.x, max(mn.y, mn.z)), t1 = min(min(mx.x, mx.y), min(mx.z, tm)); float e = .0012 + max(t0, 0.)*k; return 1. - smoothstep(-e*.3, e, t1 - max(t0, 0.)); }
float kapsel(vec3 p, vec3 l, float tm, vec3 a, vec3 b, float ra, float rb, float an){ vec3 ba = b - a, oa = p - a; float bb = dot(ba, ba), bl = dot(ba, l), bo = dot(ba, oa), lo = dot(l, oa); float h = clamp((bo - lo*bl)/max(bb - bl*bl, 1e-8), 0., 1.), t = dot(ba*h - oa, l); if(t <= 0. || t > tm) return 1.; h = clamp(dot(oa + l*t, ba)/bb, 0., 1.); float w = t*an + .00025; return mj(length(oa + l*t - ba*h) - mix(ra, rb, h), w); }
float spikS(vec3 p, vec3 l, float tm, float an){ vec3 m = (uNa.xyz + uNb.xyz)*.5 - p, e = uNb.xyz - uNa.xyz; float s = dot(m, l); if(s < -.12 || dot(m, m) - s*s > sq(length(e)*.5 + .016 + s*an)) return 1.; vec3 d = normalize(e); return kapsel(p, l, tm, uNa.xyz, uNb.xyz, .0012, .0054, an)*kapsel(p, l, tm, uNb.xyz - d*.0045, uNb.xyz - d*.0035, .0128, .0128, an); }
// Balken är hög, så det räcker att räkna i golvplanet. balkS: en stråle mot ljuset. balkH: hur stor del av fönstret som syns förbi balken.
float balkS(vec3 q, vec3 l, float an){ if(q.x < BX1 || l.x > -1e-4) return 1.; float t = (q.x - BX1)/-l.x; return mj(q.z + l.z*t, .001 + t*an); }
float balkH(vec3 q){ if(q.x < BX1 || q.z > 0.) return 1.; float a = (q.x - BX1)/(q.x - WG); return sat((FZ1 + q.z*(1./max(a, 1e-3) - 1.))/(FZ1 - FZ0)); }
// projektorns kägla: 1 där strålen genom p träffar duken
const vec3 PP = vec3(.86, .34, 1.55);
float kagla(vec3 p, float e){ vec2 w = PP.xy + (p.xy - PP.xy)*(PP.z - uDz)/max(PP.z - p.z, 1e-3), q = abs(w - uDuk.xy)/uDuk.zw; return mj(1. - q.x, e)*mj(1. - q.y, e); }

struct S { vec3 alb, n, ng, emi, f0; float rough, sol, ao, tr; };
float ggx(float nh, float a2){ float d = nh*nh*(a2 - 1.) + 1.; return a2/(PI*d*d); }
float vis(float nl, float nv, float a){ float k = a*.5; return .25/((nl*(1.-k) + k)*(nv*(1.-k) + k)); }
vec3 fz(vec3 f0, float x){ return f0 + (1. - f0)*pow(1. - x, 5.); }
// rummets mörker: varmt trä åt väggen till, lite ljus från golvet
vec3 runt(vec3 R){ return uAmb*(.35 + .5*sat(R.z) + .35*sat(-R.y))*mix(vec3(1.), vec3(.40,.27,.18), sat(-R.z*1.4 + .2)); }
vec3 lys(S s, vec3 P){
  vec3 V = normalize(camP - P), N = s.n, Q = P + s.ng*.0007; if(dot(N, V) < .02) N = normalize(N + V*(.03 - dot(N, V))); float nv = max(dot(N, V), .02), a = max(sq(s.rough), .002), a2 = a*a; vec3 R = reflect(-V, N), D = vec3(0.), G = vec3(0.), F = s.f0 + (max(vec3(1. - s.rough), s.f0) - s.f0)*pow(1. - nv, 5.);
  float gl = dot(s.ng, SL), nl = sat(dot(N, SL))*smoothstep(-.02, .06, gl), tl = s.tr*sat(-gl);
  if(uSol.r > .002 && nl + tl > 0.){ float v = ruta(Q, 0.)*s.sol; if(v > .002){
    #ifndef UTANBOK
    v *= bokS(Q, SL, 9., .02);
    #endif
    #ifndef UTANSPIK
    v *= spikS(Q, SL, 9., .0055);
    #endif
    #ifdef BAKOM
    v *= balkS(Q, SL, .0062);
    #endif
    D += uSol*v*(nl + tl); vec3 H = normalize(SL + V); G += uSol*v*nl*ggx(sat(dot(N, H)), max(a2, .0006))*vis(nl, nv, a)*fz(s.f0, sat(dot(V, H)))*PI; } }
  if(uHim.b > .0005){ float v = 1.;
    #ifdef BAKOM
    v = balkH(Q);
    #endif
    #ifndef UTANBOK
    v = 0.; for(int i = 0; i < 4; i++){ vec3 c = FC + FU*(i < 2 ? -.55 : .25) + FV*(i % 2 == 0 ? -.6 : .55) - Q; float r = length(c); v += bokS(Q, c/r, r, .10)*.25; }
    #endif
    D += uHim*(rectE(Q, N, FC, FU, FV) + (s.tr > 0. ? s.tr*rectE(Q, -N, FC, FU, FV) : 0.))*v*.3183*s.ao; G += uHim*specR(Q, R, FC, FU, FV, .02 + a*.75)*F*v*s.ao; }
  for(int i = 0; i < 5; i++){ if(uLj[i].w < .001) continue; vec3 d = uLj[i].xyz - Q; float r2 = dot(d, d), r = sqrt(r2); d /= r; float c = sat(dot(N, d))*smoothstep(-.01, .07, dot(s.ng, d)) + s.tr*sat(-dot(N, d)); if(c <= 0.) continue; float v = uLj[i].w/(r2 + .0014);
    #ifndef UTANBOK
    v *= bokS(Q, d, r, .03);
    #endif
    #ifndef UTANSPIK
    v *= spikS(Q, d, r, .02);
    #endif
    #ifdef BAKOM
    v *= balkS(Q, d, .11);
    #endif
    D += uLjC*v*c*mix(s.ao, 1., .5); vec3 H = normalize(d + V); float b2 = sq(min(1., a + .004/r)); G += uLjC*v*c*ggx(sat(dot(N, H)), b2)*vis(c, nv, a)*fz(s.f0, sat(dot(V, H)))*PI; }
  // duken lyser på balkens sida
  #ifdef DUKLJUS
  if(uDl.g > .001){ vec3 c = vec3(uDuk.xy, uDz), u = vec3(uDuk.z, 0., 0.), v = vec3(0., uDuk.w, 0.); float f = smoothstep(uDz - .004, uDz + .012, Q.z)*smoothstep(.02, .30, s.ng.x); if(f > .001){ f *= s.ao*smoothstep(.36, .62, fbm(vec2(Q.y*19., 5.))); D += uDl*rectE(Q, N, c, u, v)*.15*f; G += uDl*specR(Q, R, c, u, v, .16 + a*.8)*F*f*.12; } }
  #endif
  // studsat ljus: den belysta väggen lyser tillbaka på allt som står framför den, och papperet på spiken
  { float f = smoothstep(.0, .02, P.z)*exp(-max(P.z, 0.)/.45); D += uStu*f*(.5 - .5*N.z)*s.ao; G += uStu*f*sat(.35 - R.z*.8)*.5*F*s.ao; }
  #ifdef SPIKEN
  { vec3 q = (uBi*vec4(Q, 1.)).xyz, u = vec3(BH.x, 0., 0.), v = vec3(0., BH.y, 0.), c = vec3(0., 0., BH.z); if(q.z > BH.z){ D += uPap*rectE(q, mat3(uBi)*N, c, u, v)*.3183; G += uPap*specR(q, mat3(uBi)*R, c, u, v, .04 + a*.9)*F; } }
  #endif
  D += uAmb*(.62 + .38*N.z)*(.8 - .3*N.y)*s.ao; G += runt(R)*F*s.ao;
  #ifdef GULT
  { vec3 E = D; E.r = max(E.r, E.g*1.08); E.g = min(E.g, E.r*.86); D = mix(D, E, gGul); }      // samma sak för randen på omslaget, med ljusstyrkan kvar
  #endif
  return s.alb*D + G + s.emi; }
`;

const V = (value) => ({ value });
const T3 = (...a) => V(new THREE.Vector3(...a)), T4 = (...a) => V(new THREE.Vector4(...a)), FEM = () => V(Array.from({ length: 5 }, () => new THREE.Vector4()));
export const ljusU = () => ({ camP: T3(), uSol: T3(), uHim: T3(), uAmb: T3(), uLjC: T3(1, 0.52, 0.17), uPro: T3(), uDl: T3(), uStu: T3(), uPap: T3(), uHorn: T3(), uSv: T3(1, 9, 0.2), uLj: FEM(), uKo: FEM(), uNa: T4(), uNb: T4(), uDuk: T4(...DUKEN.slice(0, 4)), uDz: V(DUKEN[4]), uBi: V(new THREE.Matrix4()), uT: V(0), uJit: V(0) });

// Material i rummet. kod fyller i S s (färg, normal, grovhet). vert får ändra p och n i föremålets eget system.
export function yta(U, kod, { vert = '', decl = '', fdecl = '', varv = '', uniforms = {}, defines = {}, ...rest } = {}) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uniforms }, defines, ...rest,
    vertexShader: /* glsl */`${COMMON}${HASH} out vec3 vP, vN, vO; out vec2 vU; ${varv.replace(/\bvar\b/g, 'out')} ${decl} void main(){ vec3 p = position, n = normal; vU = uv; mat4 M = modelMatrix; ${vert} vO = p; vec4 w = M*vec4(p, 1.); vP = w.xyz; vN = normalize(mat3(M)*n); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`precision highp float; precision highp int; precision highp sampler2D; in vec3 vP, vN, vO; in vec2 vU; ${varv.replace(/\bvar\b/g, 'in')} out vec4 o; ${COMMON}${HASH}${NOISE}${LJUS}${decl}${fdecl}
      void main(){ vec3 Ng = normalize(vN)*(gl_FrontFacing ? 1. : -1.); S s; s.alb = vec3(.5); s.n = s.ng = Ng; s.emi = vec3(0.); s.f0 = vec3(.04); s.rough = .6; s.sol = s.ao = 1.; s.tr = 0.; ${kod} o = vec4(clamp(lys(s, vP), 0., 8.), 1.); }` });      // taket håller små solglimtar från att bli prickar i oskärpan
}

// 3D-brus som kaklar, för dammet i luften: r mjuka moln, g finare
export function brus3(N = 48) {
  const R = rng(23), d = new Uint8Array(N * N * N * 2), oct = (per, amp, ch, acc) => { const L = new Float32Array(per ** 3); for (let i = 0; i < L.length; i++) L[i] = R(); const ix = new Int32Array(N), fx = new Float32Array(N); for (let i = 0; i < N; i++) { const q = (i * per) / N; ix[i] = q | 0; const u = q - (q | 0); fx[i] = u * u * (3 - 2 * u); } const P2 = per * per;
    for (let z = 0, q = 0; z < N; z++) { const a = ix[z] * P2, b = ((ix[z] + 1) % per) * P2, w = fx[z]; for (let y = 0; y < N; y++) { const c = ix[y] * per, e = ((ix[y] + 1) % per) * per, v = fx[y]; for (let x = 0; x < N; x++, q++) { const i = ix[x], j = (i + 1) % per, u = fx[x], s = (k) => L[k + i] + (L[k + j] - L[k + i]) * u, g = s(a + c) + (s(a + e) - s(a + c)) * v, h = s(b + c) + (s(b + e) - s(b + c)) * v; acc[q] += amp * (g + (h - g) * w); } } } };
  [[[3, 0.55], [6, 0.29], [12, 0.16]], [[6, 0.5], [12, 0.3], [24, 0.2]]].forEach((o, ch) => { const acc = new Float32Array(N * N * N); for (const [p, a] of o) oct(p, a, ch, acc); for (let i = 0; i < acc.length; i++) d[i * 2 + ch] = Math.min(255, Math.max(0, (acc[i] - 0.5) * 1.9 * 255 + 127)); });
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
