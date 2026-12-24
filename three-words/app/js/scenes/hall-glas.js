// Salen och glaset. Rummet är beskrivet en enda gång, i GLSL: väggar, golv, kolvar, cylindrar och kub läser samma funktion,
// så att varje spegling och varje bruten stråle visar samma sal.
//
// Kolvarna ritas som vanliga ytor (skarpa kanter med MSAA), men bilden i dem räknas stråle för stråle: genom glaset, vätskan,
// bubblorna och ut igen, med rätt brytning och totalreflektion.
import * as THREE from 'three';
import { COMMON, HASH } from '../engine/glsl.js';

export const ROOM = { x: 8.4, y: 7, z0: -27, z1: 15 };                                    // salens mått i meter
export const F = { R: 0.18, C: 0.165, N: 0.04, T: 0.5, W: 0.0032, B: 0.006, L0: 0.006, L1: 0.336, K: 0.05 }; // kolven: kula, centrum, hals, höjd, glasets tjocklek, botten, skalans 0 och 100
export const GRID = { nx: 8, nz: 14, s: 0.68, x0: -2.38, z0: 0, y: 0.02 };                   // 8 × 14 kolvar, rad 0 närmast
const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.'; };

export const hallU = () => {
  const V = (value) => ({ value });
  return {
    uW: V(0), uWin: V(1), uStrip: V(1), uStrk: V(99), uBars: V(new THREE.Vector2(0, 0)), uStK: V(1), uWest: V(0), uHaze: V(new THREE.Color(0, 0, 0)), uFog: V(0.02), uN: V(null),
    uSt: V(null), uAir: V(null), uBub: V(null), uLamp: V(1.9), uIrr: V(new THREE.Vector2(.050, 1.9)), uGridOn: V(0), uPa: V(.0006), uKN: V(4), uNE: V(6), uNB: V(8), uMe: V(-1),
    uLand: V(null), uOpen: V(0), uScroll: V(0), uOpenC: V(new THREE.Vector2(0.4, 0)), uPick: V(new THREE.Vector4(0, 0, 0, 0)),
    uMark: V(new THREE.Vector4(0, 0, 0, 0)), uScale: V(0), uHero: V(Array.from({ length: 44 }, () => new THREE.Vector4())), uNH: V(0),
    // "notan": punkter, linje, rör och mätare som glas och kub ska kunna spegla
    uDay: V(null), uGraf: V(new THREE.Vector4(0, 0, 0, 0)), uGrafZ: V(0), uCy: V(Array.from({ length: 8 }, () => new THREE.Vector4())), uCs: V(Array.from({ length: 8 }, () => new THREE.Vector4())), uShade: V(new THREE.Vector4(.7, .6, .2, .3)), uRes: V(new THREE.Vector3(1, 1, 0)),
    uEmber: V(new THREE.Vector4(0, .42, .62, .1)), // "vatskor": året sjunker till glöd bakom talen. mängd, från och till i bildens bredd, vad som är kvar
  };
};

// ---------- rummet ----------
export const ROOM_GLSL = /* glsl */`
uniform vec2 uBars; uniform float uStrk, uStK, uWest, uW, uWin, uStrip, uFog, uGridOn, uOpen, uScroll; uniform vec3 uHaze; uniform sampler2D uN, uSt, uLand; uniform int uKN; uniform vec2 uOpenC; uniform vec4 uPick;
const vec3 H0 = vec3(${f(-ROOM.x)}, 0., ${f(ROOM.z0)}), H1 = vec3(${f(ROOM.x)}, ${f(ROOM.y)}, ${f(ROOM.z1)});
const float FR = ${f(F.R)}, FC = ${f(F.C)}, FN = ${f(F.N)}, FT = ${f(F.T)}, FW = ${f(F.W)}, FB = ${f(F.B)}, FK = ${f(F.K)}, GS = ${f(GRID.s)}, GY = ${f(GRID.y)}, GX = ${f(-GRID.x0)};
const vec3 LAMP = vec3(1., .47, .14), WARM = vec3(1., .62, .28), COLD = vec3(.62, .80, 1.);
// fönster av mörkt glas i stålram. Utanför: det sista skymningsljuset
float PA = 0., SPR = .0022; // SPR: hur mycket strålen har spritt sig per meter. En krökt yta sprider mer, och då ska det speglade bli mjukare
vec3 panes(vec2 q, float s){ float m = abs(fract(q.x/2.4) - .5)*2.4, wk = min(1., .17/s), a = 1. - (1. - smoothstep(1.13, 1.13 - s, m))*wk, v = abs(fract((q.y + .3)/2.45) - .5)*2.45; a *= 1. - (1. - smoothstep(1.18, 1.18 - s, v))*min(1., .10/s);
  float h = q.y/7.; vec3 c = mix(vec3(.016, .034, .066), vec3(.0022, .0050, .0135), smoothstep(.0, .62, h)); c += vec3(.060, .064, .072)*exp(-sq((h - .035)*9.5));
  PA = a; return c*a*uWin; }
vec3 dusk(vec2 q){ float h = q.y/7., n = texture(uN, vec2(q.x*.017, q.y*.13 + .3)).r; return (mix(vec3(.20, .30, .46), vec3(.010, .034, .115), smoothstep(-.05, .62, h)) + vec3(.40, .42, .46)*exp(-sq((h - .02)*8.)))*(.55 + .9*smoothstep(.25, .8, n)); }
// fyra rader mjuka ljuslister i taket. uStrk: sekunder sedan strömmen slogs på. Rören tänds bortifrån och hit, med en blinkning
float strike(vec2 q){ if(uStrk > 9.) return 1.; float x = uStrk - (floor(q.y/4.) + 7.)*.062 - hash12(floor(vec2((q.x + 4.8)/2.4, q.y/4.)) + 5.)*.07; return x < 0. ? 0. : x < .05 ? .9 : x < .11 ? .08 : smoothstep(.11, .20, x); }
vec3 strips(vec2 q, float s){ float x = abs(abs(q.x) - 2.4); x = abs(x - 1.2); float a = smoothstep(.045 + s, .045 - s*.4, x)*step(abs(q.x), 4.4)*min(1., .06/(.045 + s)), z = abs(fract(q.y/4.) - .5)*4.; a *= smoothstep(1.985 + s*.5, 1.975, z); return a > 0. ? vec3(1., .955, .90)*a*uStrip*strike(q) : vec3(0.); }
float soft(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x)*smoothstep(b + s, b - s, x); }
vec3 bars(vec2 q, float s){ float a = soft(q.x, -5.2, -.2, s + .12)*mix(.35, 1., smoothstep(-5.2, -1.2, q.x)), f = soft(q.y, .3, 5.8, s + .25)*mix(.55, 1., smoothstep(.3, 4.5, q.y)); return vec3(.86, .94, 1.)*a*f; }
vec3 fbar(vec2 q, float s){ return vec3(.86, .94, 1.)*soft(q.x, -7.2, -3.4, s + .15)*soft(q.y, 1.0, 5.6, s + .2)*.42; }
vec3 room(vec3 p, vec3 d, float s){ vec3 sg = step(0., d), t3 = max((mix(H0, H1, sg) - p)/((sg*2. - 1.)*max(abs(d), vec3(1e-5))), vec3(0.)); if(d.y < 0.) t3.y = 1e5; float t = min(t3.x, min(t3.y, t3.z)); vec3 q = p + d*t, c; s += t*SPR;
  if(t == t3.y) c = strips(q.xz, s)*uStK; else { c = panes(t == t3.x ? vec2(q.z, q.y) : vec2(q.x + 1.2, q.y), s); if(uWest > .001 && t == t3.x && d.x < 0.) c += dusk(vec2(q.z, q.y))*PA*uWest; if(uBars.x + uBars.y > .001){ if(t == t3.x) c += bars(vec2(q.z, q.y), s)*uBars.x; else if(d.z > 0.) c += fbar(vec2(q.x, q.y), s)*uBars.y; } }
  return mix(uHaze, c, exp(-t*uFog)); }
#ifdef KOLVAR
// ljuspölen som en tänd kolv lägger på det svarta golvet
vec3 pool(vec2 p){ vec2 u = vec2(p.x + GX, -p.y)/GS, c = floor(u + .5); if(uGridOn < .5 || c.x < 0. || c.y < 0. || c.x > 7. || c.y > 13.) return vec3(0.); int id = int(c.x) + int(c.y)*8;
  float r = length(u - c)*GS; vec4 a = texelFetch(uSt, ivec2(id, 0), 0), g = texelFetch(uSt, ivec2(id, 1), 0); return g.rgb*a.a*(.10/(1. + sq(r/.16)*sq(r/.16)) + .02*exp(-r*5.)); }
// de andra kolvarna, sedda genom glas eller i en spegling: stega genom rutnätet
vec4 others(vec3 p, vec3 d, int me){ if(uGridOn < .5) return vec4(0.);
  vec2 P = vec2(p.x + GX, -p.z), D = vec2(d.x, -d.z); D += step(abs(D), vec2(1e-5))*2e-5; vec2 iv = 1./D, a = (vec2(-.5*GS) - P)*iv, b = (vec2(7.5, 13.5)*GS - P)*iv; float t = max(max(min(a.x,b.x), min(a.y,b.y)), 0.), te = min(max(a.x,b.x), max(a.y,b.y)); if(te <= t) return vec4(0.);
  vec2 c = floor((P + D*(t + 1e-4))/GS + .5), s = sign(D), tm = ((c + .5*s)*GS - P)*iv, dt = abs(iv)*GS;
  for(int k = 0; k < uKN; k++){ if(c.x < 0. || c.y < 0. || c.x > 7. || c.y > 13.) break; int id = int(c.x) + int(c.y)*8; float y = p.y + d.y*min(tm.x, tm.y);
    if(id != me){ vec3 q = p - vec3(c.x*GS - GX, GY + FC, -c.y*GS); float bq = dot(q, d), dd = bq*bq - dot(q, q) + FR*FR; if(dd > 0.){ float th = -bq - sqrt(dd); if(th > 0.){ vec3 h = q + d*th; vec4 A = texelFetch(uSt, ivec2(id, 0), 0), G = texelFetch(uSt, ivec2(id, 1), 0);
        float yy = max(h.y + FC, 0.), li = smoothstep(G.a + .03, G.a - .03, yy), e2 = dd/(FR*FR), ed = 1. - sqrt(e2); vec3 cc = exp(log(max(A.rgb, vec3(.002)))*(yy*5.5 + .12))*G.rgb*A.a*li*e2*(.05 + 3.2*exp(-yy/.045)) + vec3(.022,.034,.05)*(ed*ed*ed + .06)*uWin;
        return vec4(mix(uHaze, cc, exp(-th*uFog*2.)), smoothstep(0., .9, e2)); } } }
    if(y > .9 && d.y > 0.) break; if(tm.x < tm.y){ c.x += s.x; tm.x += dt.x; } else { c.y += s.y; tm.y += dt.y; } }
  return vec4(0.); }
// årets fart som ett landskap av varma punkter under golvet. Rad = dygn, kolumn = kvart
#define LX .105
#define LZ .15
float speed(vec2 q){ return textureLod(uLand, vec2((q.x + .5)/96., (mod(q.y, 319.) + .5)/320.), 0.).r*25.5; }
float openAt(vec2 p){ vec2 c = floor((p - uOpenC)/GS + .5); float r = length(c) + hash12(c + 3.7)*1.1; return smoothstep(0., .55, uOpen*22. - r); }
// scenens slut: året slocknar, längst bort först. h är stavens eget lilla dröjsmål
float still(float z, float h){ return 1. - smoothstep(0., .14, uPick.z*1.32 - clamp((z + 15.)/16., 0., 1.)*.92 - h*.22); }
vec2 LS = vec2(.004, .012); // hur mycket en stråle mot året har spritt sig per meter, i sidled och på djupet. Större genom vätska: då flyter punkterna ihop i stället för att flimra
vec3 land(vec3 p, vec3 d){ float iy = 1./min(d.y, -1e-3), t = (-1.55 - p.y)*iy; vec2 q = p.xz + d.xz*t, k = vec2(q.x/LX + 47.5, -q.y/LZ + uScroll); if(k.x < -.5 || k.x > 95.5) return vec3(0.); float vl = textureLod(uLand, (k + .5)/vec2(96., 320.), 3.2).r*25.5;
  t = (-2.50 + vl*.092 - p.y)*iy; q = p.xz + d.xz*t; k = vec2(q.x/LX + 47.5, -q.y/LZ + uScroll); if(k.x < -.5 || k.x > 95.5) return vec3(0.); float v = speed(floor(k + .5)); // en gång till, mot stavarnas egen höjd
  vec2 g = abs(fract(k + .5) - .5)*vec2(LX, LZ), b = vec2(.021) + t*LS*vec2(1., 1./max(-d.y, .14)), m = smoothstep(vec2(.35), vec2(.85), b/vec2(LX, LZ)), e = mix(exp(-g*g/(b*b)), 1.772*b/vec2(LX, LZ), m); float pw = pow(v/21., 1.7), pk = uPick.w > .5 ? mix(.05, 1.5, smoothstep(.75, .45, abs(v - uPick.x))) : 1.;
  vl = textureLod(uLand, (k + .5)/vec2(96., 320.), 2.).r*25.5; float pl = pow(vl/21., 1.7); pw = mix(pw, pl, m.y); // utsmetat: medelvärdet av flera dygn
  return still(q.y, hash12(floor(k + .5) + 3.))*exp(-t*.09)*LAMP*(.004 + 5.8*pw*pk*e.x*e.y*(.021*.021)/(b.x*b.y) + .40*pl*mix(.35, e.x*.021/b.x, .45)*min(pk*3., 1.)); }
#else
vec3 pool(vec2 p){ return vec3(0.); }
#endif
#ifdef NOTAN
uniform sampler2D uDay; uniform vec4 uGraf; uniform float uGrafZ;
// punkterna och linjen ovanför sockeln, sedda i glas och speglingar
uniform vec4 uCy[8], uCs[8]; // x, radie, höjd, nivå | tänd, imma
const float SY = .80; const vec3 SIG = vec3(.62, 4.9, 15.5);
// ljuset nedifrån, filtrerat genom bränslet: guld vid foten, rödare uppåt
vec3 fuel(float y){ y = max(y, 0.); return vec3(1., .70, .36)*exp(-SIG*(y*.15 + .045))*(.15 + 1.25*exp(-y/.10) + .60*exp(-y/.45)); }
vec4 cyls(vec3 p, vec3 d){ vec4 o = vec4(0.); if(abs(p.z) > 3. || (p.y > 2. && d.y > 0.)) return o; float tb = 1e4, a = dot(d.xz, d.xz) + 1e-6;
  for(int i = 0; i < 8; i++){ vec4 C = uCy[i]; vec2 q = p.xz - vec2(C.x, 0.); float b = dot(q, d.xz), D = b*b - a*(dot(q, q) - C.y*C.y); if(D < 0.) continue; float t = (-b - sqrt(D))/a; if(t < 1e-3 || t > tb) continue; float y = p.y + d.y*t - SY; if(y < 0. || y > C.z) continue; tb = t;
    float ed = 1. - sqrt(D/a)/C.y, wd = .010 + .13*t, li = smoothstep(C.w + .045 + wd, C.w + .045 - wd, y)*(1. - uCs[i].y), cov = smoothstep(0., .10, D/(a*C.y*C.y))*smoothstep(0., .02, C.z - y); vec3 am = mix(vec3(1., .56, .20)*(.12 + .28*sqrt(max(1. - ed, 0.))), fuel(y - .045), smoothstep(.036, .054, y))*uCs[i].x*(1. - .45*ed*ed); vec3 fog = am*.30*exp(-y/.30) + vec3(.010, .014, .021)*uWin; vec3 cl = mix(vec3(.020, .028, .040)*ed*ed*uWin + vec3(.05)*uBars.x*smoothstep(.55, .60, ed)*smoothstep(.72, .66, ed), am, li); o = vec4(mix(cl, fog, uCs[i].y) + COLD*uCs[i].z*exp(-sq((y - C.w - .045)/.0045))*.42, max(max(li, uCs[i].y*.9), ed*.8))*cov; }
  return o; }
vec4 things(vec3 p, vec3 d){ vec4 o = vec4(0.);
  if(uGraf.w > .001 && abs(d.z) > 1e-3){ float t = (uGrafZ - p.z)/d.z; if(t > 0.){ vec3 q = p + d*t; float x = (q.x + uGraf.x)/(2.*uGraf.x)*95.; if(x > -1. && x < 96.){ float i = floor(x + .5), k = .5*t*.0016 + .012; vec2 v = texelFetch(uDay, ivec2(int(clamp(i, 0., 95.)), 0), 0).xy, e = vec2((x - i)*2.*uGraf.x/95., q.y - uGraf.y - v.x*uGraf.z);
      o.rgb += WARM*uGraf.w*5.*exp(-dot(e, e)/(k*k)) + COLD*uGraf.w*1.2*step(0., v.y)*exp(-sq((q.y - uGraf.y - v.y*uGraf.z)/(k*1.2))); } } }
  return o; }
#endif
vec3 amb(vec3 n){ return vec3(.86, .94, 1.)*(uBars.x*(.016 + .060*n.x*n.x) + uBars.y*.050*max(n.z, 0.)) + vec3(.020, .028, .044)*uWin*(1. - .5*abs(n.y)) + vec3(1., .955, .90)*uStrip*.05*max(n.y, 0.); }
vec3 env(vec3 p, vec3 d, float s, int me){ vec3 c = vec3(0.);
#ifdef KOLVAR
  vec4 o = others(p, d, me); if(o.a > .98) return o.rgb; float kb = o.a; vec3 cb = o.rgb;
#endif
#ifdef NOTAN
  vec4 o = things(p, d), cy = cyls(p, d); c += o.rgb*(1. - cy.a) + cy.rgb; if(cy.a > .97) return c; float ka = 1. - cy.a;
#else
  const float ka = 1.;
#endif
  vec2 wl = (mix(H0.xz, H1.xz, step(0., d.xz)) - p.xz)/((step(0., d.xz)*2. - 1.)*max(abs(d.xz), vec2(1e-5))); if(p.y + d.y*min(wl.x, wl.y) > 0.) return
#ifdef KOLVAR
    mix(room(p, d, s), cb, kb);
#else
    c + room(p, d, s)*ka;
#endif
 
  float t = -p.y/d.y; vec3 q = p + d*t; vec3 r = vec3(d.x, -d.y, d.z); float Fr = .06 + .94*pow(1. - min(r.y, 1.), 5.); q.y = 1e-3; vec3 u = room(q, r, s*1.4 + t*(.0098 + SPR));
#ifdef KOLVAR
  #ifndef FAR
  vec4 o2 = others(q, r, me); u = mix(u, o2.rgb, o2.a);
  #endif
  c += pool(q.xz); if(uOpen > .001) c += openAt(q.xz)*(1. - Fr)*land(q, d);
#endif
#ifdef NOTAN
  vec4 o2 = things(q, r); u = o2.a > .5 ? o2.rgb : u + o2.rgb;
#endif
  c += u*Fr*exp(-t*uFog)*ka;
#ifdef KOLVAR
  c = mix(c, cb, kb);
#endif
  return c; }
`;

const FRES = /* glsl */`
float fres(float c, float e){ float g = 1. - e*e*(1. - c*c); if(g <= 0.) return 1.; g = sqrt(g); float a = (e*c - g)/(e*c + g), b = (e*g - c)/(e*g + c); return .5*(a*a + b*b); }`;

// ---------- kolvarnas material ----------
// Tillstånd per kolv i uSt (112 × 4): [färg efter 20 cm, tänd] [glöd, nivå i m] [lampans färg, kok] [frö, imma, mätskala, damm]
const FLASK_VS = /* glsl */`
in vec3 iPos; in float iId; uniform sampler2D uSt; out vec3 vP, vN; flat out vec3 vCam, vO; flat out int vI; flat out vec4 sA, sB, sC, sD;
void main(){ vP = position; vN = normal; vO = iPos; vCam = cameraPosition - iPos; vI = int(iId + .5); sA = texelFetch(uSt, ivec2(vI,0), 0); sB = texelFetch(uSt, ivec2(vI,1), 0); sC = texelFetch(uSt, ivec2(vI,2), 0); sD = texelFetch(uSt, ivec2(vI,3), 0);
  gl_Position = projectionMatrix*viewMatrix*vec4(position + iPos, 1.); }`;
const FLASK_FS = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
in vec3 vP, vN; flat in vec3 vCam, vO; flat in int vI; flat in vec4 sA, sB, sC, sD; layout(location = 0) out vec4 o;
${COMMON}${HASH}${ROOM_GLSL}${FRES}
uniform sampler2D uBub; uniform vec2 uIrr; uniform float uLamp, uPa; uniform int uNE, uNB, uNH; uniform vec4 uHero[44], uMark; uniform float uScale;
const float NL = 1.40;
// kolvens inre: kula med hals och plan botten. k: 1 vägg, 2 botten, 3 öppningen upptill
float wallHit(vec3 p, vec3 d, out int k){ const float ri = FR - FW, rn = FN - FW; const float yj = FC + sqrt(ri*ri - rn*rn); vec3 q = p - vec3(0., FC, 0.);
  float b = dot(q, d), D = b*b - dot(q, q) + ri*ri, tS = D > 0. ? -b + sqrt(D) : -1.; float a2 = dot(d.xz, d.xz) + 1e-7, b2 = dot(p.xz, d.xz), c2 = dot(p.xz, p.xz) - rn*rn, D2 = b2*b2 - a2*c2, tN = D2 > 0. ? (-b2 + sqrt(D2))/a2 : -1.;
  float t; k = 1; vec3 s = p + d*tS; if(p.y > yj && c2 < 4e-4){ float y = p.y + d.y*tN; t = (y > yj || tS < 0.) ? tN : tS; } else t = (tS > 0. && !(s.y > FC && dot(s.xz, s.xz) < rn*rn)) ? tS : max(tN, tS);
  if(d.y < 0.){ float tb = (FB - p.y)/d.y; if(tb < t){ t = tb; k = 2; } } else if(d.y > 0.){ float tt = (FT - p.y)/d.y; if(tt < t){ t = tt; k = 3; } }
  return max(t, 1e-4); }
vec3 wallN(vec3 p){ float r = length(p.xz) + 1e-5; vec3 nr = vec3(p.x/r, 0., p.z/r), q = p - vec3(0., FC, 0.), ns = normalize(q); float s = length(q) - FR, n = max(r - FN, -q.y), h = max(FK - abs(s - n), 0.)/FK*.5; return normalize(s < n ? mix(ns, nr, h) : mix(nr, ns, h)); }
// vätskeytans lutning: kokande vågor, och menisken som klättrar upp längs glaset
vec3 surfN(vec3 p, float L, float boil, float seed){ vec2 q = p.xz*3.1 + seed*vec2(.37, .73); vec2 a = textureLod(uN, q*.55 + vec2(uW*.06, -uW*.04), 3.6).rg - .5, b = textureLod(uN, q*1.5 - vec2(uW*.10, uW*.08), 3.2).gr - .5; vec2 g = (a*1.2 + b)*(.03 + .6*boil);
  float rw = sqrt(max(sq(FR - FW) - sq(L - FC), 1e-5)), r = length(p.xz) + 1e-5; g += p.xz/r*1.6*exp(-(rw - r)/.0045); return normalize(vec3(-g.x, 1., -g.y)); }
float lampI(vec3 p){ float r2 = dot(p.xz, p.xz); return smoothstep(.0745, .066, sqrt(r2))*(.30 + .85*exp(-r2/.0011)); }
float irr(vec3 p){ float h = max(p.y, 0.), e = 1. - h/sqrt(h*h + .0064); return (uIrr.x + uIrr.y*e)*exp(-dot(p.xz, p.xz)*mix(60., 20., sat(h*6.))); }
// bubblor: närmaste träff längs strålen
#ifdef FAR
#define MB min(uNE, 5)
#elif defined(HERO)
#define MB uNE
#else
#define MB min(uNE, 6)
#endif
#if defined(HERO)
#define BI 5 // efter några studsar känner ingen igen en bubbla
#elif defined(FAR)
#define BI 0 // och på långt håll syns de inte alls
#else
#define BI 1
#endif
bool bubbles(vec3 p, vec3 d, inout float t, out vec4 B){ bool h = false; B = vec4(0.);
#ifdef HERO
  for(int i = 0; i < uNH; i++){ vec4 b = uHero[i];
#else
  for(int i = 0; i < uNB; i++){ vec4 b = texelFetch(uBub, ivec2(i, vI), 0);
#endif
    vec3 q = p - b.xyz; float bq = dot(q, d); if(bq > 0.) continue; float D = bq*bq - dot(q, q) + b.w*b.w; if(D <= 0.) continue; float x = -bq - sqrt(D); if(x > 1e-4 && x < t){ t = x; B = b; h = true; } }
  return h; }
void main(){
  vec3 d = normalize(vP - vCam), n = normalize(vN), p = vP, col = vec3(0.), T = vec3(1.); float lit = sA.a, L = sB.a, boil = sC.a; vec3 sig = -log(max(sA.rgb, vec3(.002)))/.2, lamp = sC.rgb*lit;
  bool lid = p.y > FT - .008 && n.y > .9, liq = false; float c = max(-dot(d, n), .001);
  if(!lid){ liq = p.y < L; float Fr = fres(c, 1./1.5), Rw = liq ? Fr : 2.*Fr/(1. + Fr);
#ifdef HERO
    // fingeravtryck, damm och kondens på glaset
    vec2 u = vec2(atan(p.z, p.x)*FR, p.y); float sm = texture(uN, u*2.2 + 3.1).g, du = texture(uN, u*9. + .3).b; float dust = smoothstep(.62, .86, sm)*.6 + smoothstep(.80, .92, du);
    vec3 am = room(p + vO, n, 2.5)*.5 + lamp*.05*irr(p)*4.; col += am*dust*.05*sD.a;
    if(!liq && sD.y > .01){ vec2 g = u*150., id = floor(g); float hh = hash12(id + 7.), rr = .16 + .30*hash12(id*1.7 + 2.); vec2 e = fract(g) - .5 - (hash22(id) - .5)*.35; float dd = length(e); if(hh < .62*sD.y*sD.a*smoothstep(FT, L + .03, p.y)*smoothstep(.0, .05, p.y - L) && dd < rr){ vec2 k = e/rr; float bend = sqrt(max(1. - dot(k, k), 0.)); vec3 tx = normalize(vec3(-n.z, 0., n.x) + 1e-5), ty = cross(n, tx); n = normalize(n + (tx*k.x + ty*k.y)*.85); d = normalize(d - (tx*k.x + ty*k.y)*.55*(1. - bend*.4)); } }
#endif
    col += Rw*env(vP + vO, reflect(normalize(vP - vCam), n), .04 + length(vP - vCam)*uPa*72., vI); T *= (1. - Rw)*mix(vec3(1.), vec3(.90, .97, .955), min(.10/c, 1.)); if(liq) d = refract(d, n, 1./NL); p -= n*FW; }
  float ln = (vP.y - L)/.0016; // vätskans kant mot glaset
  float mo = 1.; bool pb = false; for(int i = 0; i < MB; i++){ int k; float t = wallHit(p, d, k); float ts = (L - p.y)/d.y; bool sf = ts > 2e-4 && ts < t; if(sf) t = ts; vec4 B; bool bb = false;
    if(liq){ float tw = t; bb = boil > .01 && i < BI && bubbles(p, d, t, B); vec3 a = exp(-sig*t); if(lit > .002){ float w = 1. - exp(-t*5.5); if(i < 2){ if(!pb){ vec3 m = p + d*tw*.42; float n = texture(uN, m.xz/(max(m.y, 0.) + .11)*.50 + sD.x*7. + uW*.012).g; mo = .42 + 1.9*sq(smoothstep(.25, .85, n)); } w *= mo; } pb = bb; // bakom en bubbla fortsätter samma ljusstråk
      vec3 J = (irr(p + d*t*.15)*vec3(1.) + irr(p + d*t*.5)*sqrt(a) + irr(p + d*t*.85)*a)/3.; vec3 g = (sD.z > 0. ? sD.z*sC.rgb : -sD.z*sB.rgb)*exp(-sig*(max(p.y + d.y*t*.4, 0.)*1.9 + .008)); col += T*J*w*g*lit; } T *= a; }
    else if(sD.y > .01){ vec3 m = p + d*t*.5; float v = texture(uN, m.xy*2.1 + vec2(m.z*2., -uW*.09) + sD.x).r*texture(uN, m.zy*3.7 + vec2(m.x, -uW*.16)).g; float a = 1. - exp(-t*sD.y*22.*v*smoothstep(.46, .26, m.y)); vec3 st = (sB.rgb*.42 + vec3(.018,.022,.026))*lit*(.22 + 1.5*exp(-(m.y - L)/.09)) + lamp*.05 + room(vec3(0., 1., 0.) + vO, vec3(0., 1., 0.), 3.)*.10; col += T*a*st; T *= 1. - a; }
    p += d*t; if(max(T.r, max(T.g, T.b)) < .012) break;
    if(bb && !(sf && abs(p.y - L) < 1e-5)){ vec3 bn = normalize(p - B.xyz); float cb = -dot(d, bn), g = 1. - NL*NL*(1. - cb*cb); if(g < 0.){ d = reflect(d, bn); p = B.xyz + bn*B.w*1.002; } else { vec3 di = refract(d, bn, NL); vec3 q = p - di*2.*dot(di, bn)*B.w; d = refract(di, (B.xyz - q)/B.w, 1./NL); p = q + d*2e-4; } continue; }
    if(sf){ vec3 sn = surfN(p, L, boil, sD.x*37.); if(d.y > 0.) sn = -sn; float cc = max(-dot(d, sn), .001), e = liq ? NL : 1./NL, Fr = fres(cc, e); if(Fr > .995){ d = reflect(d, sn); if(d.y*sn.y < 0.) d.y = -d.y; }
      else { if(!liq) col += T*Fr*env(p + vO, reflect(d, sn), .3, vI); T *= 1. - Fr; d = refract(d, sn, e); liq = !liq; } p += d*2e-4; continue; }
    if(k == 2){ col += T*lampI(p)*lamp*uLamp; col += T*sB.rgb*lit*.30; break; }
    if(k == 3){ col += T*env(p + vO, d, .04, vI); break; }
    vec3 wn = wallN(p); float cc = max(dot(d, wn), .001);
    if(liq){ float Fr = fres(cc, NL); if(Fr > .995 && i < MB - 1){ d = reflect(d, -wn); p -= wn*2e-4; continue; } vec3 rd = refract(d, -wn, NL); LS = vec2(.050, .055); if(dot(rd, rd) > .1) col += T*(1. - Fr)*env(p + vO, rd, .05, vI); break; }
    float Fr = fres(cc, 1./1.5), Rw = 2.*Fr/(1. + Fr);  col += T*((1. - Rw)*env(p + vO, d, .04, vI) + Rw*env(p + vO, reflect(d, -wn), .12, vI)); break; }
  if(!lid) col += (sB.rgb*.6 + .10)*lit*exp(-ln*ln)*.35;
#ifdef HERO
  // etsad skala: streck på glasets framsida, och två märken som sitter kvar
  if(uScale > .001 && !lid){ vec3 fwd = normalize(vec3(vCam.x, 0., vCam.z)), sd = vec3(fwd.z, 0., -fwd.x); float x = dot(vP, sd), z = dot(vP, fwd), pc = (vP.y - ${f(F.L0)})/${f(F.L1 - F.L0)}*100., px = fwidth(vP.y), pcx = px/${f(F.L1 - F.L0)}*100.; if(z > 0.){
      float k2 = floor(pc/2. + .5)*2., big = step(abs(mod(k2 + 5., 10.) - 5.), .1), w = big > .5 ? .030 : .015, li = smoothstep(.16 + pcx, .16, abs(pc - k2))*smoothstep(w + px, w, abs(x))*step(1., k2)*step(k2, 60.)*step(pc, uScale*66.); col = mix(col, vec3(.55, .66, .78), li*.62);
      for(int m = 0; m < 2; m++){ vec2 q = m == 0 ? uMark.xy : uMark.zw; if(q.y > .001){ float l = smoothstep(.30 + pcx, .30, abs(pc - q.x)); col = mix(col, COLD*1.5, l*q.y); } } } }
#endif
  col = mix(uHaze, col, exp(-length(vP - vCam)*uFog)); o = vec4(max(col, 0.), 1.); }`;

export const flaskMat = (u, hero = false, far = false) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, defines: { KOLVAR: 1, ...(hero ? { HERO: 1 } : {}), ...(far ? { FAR: 1 } : {}) }, vertexShader: FLASK_VS, fragmentShader: FLASK_FS });

// ---------- höga glascylindrar ("notan") ----------
// Samma sorts strålgång som kolvarna, i en rak cylinder med tjock botten. iDim: radie, höjd. iSt: nivå (m), tänd, imma, ljus på hela cylindern
// x: krokar för den som vill forma om eller måla på röret (se ölglasen i hall-notan.js). Utan dem är det ett rakt rör
export const cylMat = (u, x = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, defines: { NOTAN: 1 },
  vertexShader: /* glsl */`in vec3 iPos; in vec2 iDim; in vec4 iSt; ${x.vin || ''} out vec3 vP, vN; flat out vec3 vCam, vO; flat out vec2 vD; flat out vec4 vS;
    void main(){ vP = vec3(position.x*iDim.x, position.y > .5 ? iDim.y + (position.y - 1.)*.1 : position.y*.1, position.z*iDim.x); vN = normal; ${x.form || ''} vO = iPos; vD = iDim; vS = iSt; vCam = cameraPosition - iPos; gl_Position = projectionMatrix*viewMatrix*vec4(vP + iPos, 1.); }`,
  fragmentShader: /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
  in vec3 vP, vN; flat in vec3 vCam, vO; flat in vec2 vD; flat in vec4 vS; layout(location = 0) out vec4 o;
  ${COMMON}${HASH}${ROOM_GLSL}${FRES}
  uniform int uNE; uniform float uPa; const float NL = 1.46, CW = .009, CB = .045;
  float wallHit(vec3 p, vec3 d, float ri, out int k){ float a2 = dot(d.xz, d.xz) + 1e-7, b2 = dot(p.xz, d.xz), c2 = dot(p.xz, p.xz) - ri*ri, D = b2*b2 - a2*c2, t = D > 0. ? (-b2 + sqrt(D))/a2 : 1e-4; k = 1; if(d.y < 0.){ float tb = (CB - p.y)/d.y; if(tb < t){ t = tb; k = 2; } } else if(d.y > 0.){ float tt = (vD.y - p.y)/d.y; if(tt < t){ t = tt; k = 3; } } return max(t, 1e-4); }
  vec3 surfN(vec3 p, float ri, float boil){ vec2 q = p.xz*2.2 + vO.xz; vec2 g = (texture(uN, q + vec2(uW*.05, -uW*.04)).rg + texture(uN, q*2.1 - uW*.05).gr - 1.)*(.05 + boil); float r = length(p.xz) + 1e-5; g += p.xz/r*1.5*exp(-(ri - r)/.006); return normalize(vec3(-g.x, 1., -g.y)); }
  // glasets fot: tjock, klar, tar ljuset ur lampan under
  vec3 foot(vec2 q, float R, float lit){ float r2 = dot(q, q)/(R*R); return vec3(1., .56, .20)*lit*(.16 + .95*exp(-r2*3.2)); }
  ${x.huvud || ''}
  void main(){ ${x.start || ''} vec3 d = normalize(vP - vCam), n = normalize(vN), p = vP, col = vec3(0.), T = vec3(1.), sp = vec3(0.), dv = d, ov = (WARM*.62 + COLD*.34)*uGraf.w*exp((vP.y + vO.y - 1.95)/.55); /* skenet från dygnet som hänger ovanför */ float ri = vD.x - CW, L = max(vS.x, 0.) + CB, lit = vS.y; float rr = length(vP.xz); if(vP.y > .012 && vP.y < vD.y - .012){ n = vec3(vP.x/rr, 0., vP.z/rr); p.xz = n.xz*vD.x; } bool lid = vP.y > vD.y - .012 && rr < ri, rim = vP.y > vD.y - .006 && !lid, ft = vP.y < CB && !lid, liq = false; float c = max(-dot(d, n), .001); if(lid) ov = vec3(0.);
    if(rim){ col = room(vP + vO, reflect(d, normalize(vec3(vP.xz/rr*.7, .7).xzy)), .6)*.35 + vec3(.012, .017, .024)*uWin + vec3(.05)*uBars.x; ov *= .30; }
    else {
      if(!lid){ liq = p.y < L && vS.x > .002; float Fr = fres(c, 1./1.5), Rw = liq || ft ? Fr : mix(2.*Fr/(1. + Fr), Fr, vS.z); SPR = .0022 + 2.*length(vP - vCam)*uPa/(vD.x*max(c, .10)); sp = Rw*env(vP + vO, reflect(d, n), .03, -1)*1.35; SPR = .0022; col += sp; T *= (1. - Rw)*mix(vec3(1.), vec3(.86, .955, .935), min(.16/c, 1.)); if(ft) d = refract(d, n, 1./1.5); else if(liq) d = refract(d, n, 1./NL); if(!ft) p -= n*CW; }
      if(ft){ float up = d.y > 0. ? (CB - p.y)/d.y : -p.y/min(d.y, -1e-3); float a2 = dot(d.xz, d.xz) + 1e-6, b2 = dot(p.xz, d.xz), t = max(-2.*b2/a2, 0.); vec3 q = p + d*min(up, t); col += T*(foot(q.xz, vD.x, lit)*(.62 + .38*smoothstep(0., CB, vP.y)) + env(q + vO, d, .2, -1)*.25); }
      else for(int i = 0; i < uNE; i++){ int k; float t = wallHit(p, d, ri, k), ts = (L - p.y)/d.y; bool sf = vS.x > .002 && ts > 2e-4 && ts < t; if(sf) t = ts;
        if(liq){ vec3 a = exp(-SIG*t); vec3 m0 = p + d*t*.12, m1 = p + d*t*.5, m2 = p + d*t*.88; float g0 = 1. - .55*dot(m0.xz, m0.xz)/(ri*ri), g1 = 1. - .55*dot(m1.xz, m1.xz)/(ri*ri), g2 = 1. - .55*dot(m2.xz, m2.xz)/(ri*ri);
          vec3 J = (fuel(m0.y - CB)*g0 + fuel(m1.y - CB)*sqrt(a)*g1 + fuel(m2.y - CB)*a*g2)/3.; col += T*J*(1. - exp(-t*7.))*lit*1.25; T *= a; }
        p += d*t; if(max(T.r, max(T.g, T.b)) < .012) break;
        if(sf){ vec3 sn = surfN(p, ri, .02); if(d.y > 0.) sn = -sn; float cc = max(-dot(d, sn), .001), e = liq ? NL : 1./NL, Fr = fres(cc, e); if(Fr > .995){ d = reflect(d, sn); if(d.y*sn.y < 0.) d.y = -d.y; } else { if(!liq) col += T*Fr*(env(p + vO, reflect(d, sn), .3, -1) + fuel(p.y - CB)*lit*.4); T *= 1. - Fr; d = refract(d, sn, e); liq = !liq; } p += d*2e-4; continue; }
        if(k == 2){ col += T*foot(p.xz, ri, lit); break; }
        if(k == 3){ col += T*env(p + vO, d, .45, -1); break; }
        vec3 wn = vec3(p.xz/max(length(p.xz), 1e-4), 0.).xzy; float cc = max(dot(d, wn), .001);
        if(liq){ float Fr = fres(cc, NL); if(Fr > .995 && i < uNE - 1){ d = reflect(d, -wn); p -= wn*2e-4; continue; } vec3 rd = refract(d, -wn, NL); if(dot(rd, rd) > .1) col += T*(1. - Fr)*env(p + vO, rd, .05, -1); break; }
        float Fr = fres(cc, 1./1.5), Rw = 2.*Fr/(1. + Fr); col += T*((1. - Rw)*env(p + vO, d, .22, -1) + Rw*.55*env(p + vO, reflect(d, -wn), .55, -1)); break; }
      if(!lid){ float ln = (vP.y - L)/.0035; if(vS.x > .002) col += (fuel(L - CB)*2.2 + vec3(.05, .025, .008))*lit*exp(-ln*ln)*(1. - vS.z);
        // imma: så länge ingen vet vad motorn drack ser man inte in. Några droppar har runnit och lämnat klara strimmor
        if(vS.z > .001 && !ft){ vec2 q = vec2(atan(vP.z, vP.x)*vD.x, vP.y); float m = texture(uN, q*.55 + vO.xz).r, fi = texture(uN, q*5.5 + vO.xz).b; float cx = floor(q.x/.052), h = hash11(cx + vO.x*31.), wob = (texture(uN, vec2(h, q.y*.9)).r - .5)*.022, len = .10 + .75*hash11(cx*1.7 + vO.x*7.); float run = step(.62, h)*smoothstep(.0062, .0022, abs(q.x - (cx + .5)*.052 - wob))*smoothstep(0., .03, q.y - (vD.y - .08 - len*vD.y))*smoothstep(vD.y - .05, vD.y - .10, q.y);
          ov *= vS.z*(.8 + .4*fi)*(.020*exp((vP.y - vD.y)/.12) + .15*pow(1. - c, 5.)); float a = sat(vS.z*(1.32 + (m - .5)*.45 + (fi - .5)*.14))*smoothstep(vD.y - .004, vD.y - .045, vP.y)*(1. - run*.7*smoothstep(1., .75, vS.z)); vec3 im = (1. - .30*run)*( amb(n)*(.86 + .28*fi)*.36 + room(vP + vO, dv, 1.6)*(.55 + .45*c) + vec3(1., .50, .16)*lit*(.62*exp(-(vP.y - CB)/.085) + .20*exp(-(vP.y - CB)/.30))*(.40 + .60*c)); col = mix(col - sp, im, a) + sp; } else ov *= ft ? 0. : .10*pow(1. - c, 4.); } }
    ${x.slut || ''} col = mix(uHaze, col*vS.w + ov, exp(-length(vP - vCam)*uFog)); o = vec4(max(col, 0.), 1.); }` });

// ---------- salens skal: väggar och tak ----------
export const shellMat = (u, kind) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.BackSide, defines: { [kind]: 1 },
  vertexShader: 'out vec3 vW, vNn; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vNn = -normal; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */`precision highp float; precision highp int; precision highp sampler2D; in vec3 vW, vNn; out vec4 o; ${COMMON}${HASH}${ROOM_GLSL}
  uniform sampler2D uAir; vec3 air(vec3 p){ return texture(uAir, vec2(p.x*.62/16.8 + .5, (p.z + 14.)/20.)).rgb; }
  void main(){ vec3 V = vW - cameraPosition; float D = length(V); vec3 d = V/D, n = normalize(vNn), c; float s = max(length(fwidth(vW))*1.2, .015);
    if(abs(n.y) > .5){ c = strips(vW.xz, s) + vec3(.0025, .003, .004); float b = smoothstep(.10, .10 - s, abs(fract(vW.z/4. + .5) - .5)*4.); c += vec3(.002, .0025, .0032)*b;
      #ifdef KOLVAR
      c += air(vW)*(.0025 + .004*b);
      #endif
    }
    else { vec2 q = abs(n.x) > .5 ? vec2(vW.z, vW.y) : vec2(vW.x + 1.2, vW.y); c = panes(q, s); c *= .62 + .80*smoothstep(.25, .80, texture(uN, vec2(q.x*.021 + .2, q.y*.075 + .1)).r); float m = abs(fract(q.x/2.4) - .5)*2.4, fr = smoothstep(1.13 - s, 1.13, m); c += fr*vec3(.0035, .0042, .0055)*(1. + .6*smoothstep(1.2, 1.13, m));
      vec3 r = reflect(d, n); float Fr = (.05 + .95*pow(1. - max(-dot(d, n), 0.), 5.))*(1. - fr);
      #ifdef KOLVAR
      vec4 a = others(vW + n*.01, r, -1); c += a.rgb*a.a*min(Fr*2.6, 1.)*(1. - fr) + air(vW)*exp(-vW.y*.34)*(.0025 + .034*fr);
      #endif
      c += strips(vW.xz + r.xz*(H1.y - vW.y)/max(r.y, 1e-3), .3)*step(.02, r.y)*Fr*.5; }
    c = mix(uHaze, c, exp(-D*uFog)); o = vec4(c, 1.); }` });

// ---------- det svarta golvet ----------
export const floorMat = (u, kind) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, defines: { [kind]: 1 }, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: true,
  vertexShader: 'out vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */`precision highp float; precision highp int; precision highp sampler2D; in vec3 vW; out vec4 o; ${COMMON}${HASH}${ROOM_GLSL}
  uniform sampler2D uMir; uniform mat4 uMirVP; uniform vec2 uMirPx; uniform vec4 uGlow[2]; uniform vec3 uGlowC[2]; uniform float uBare;
  #ifdef KOLVAR
  uniform sampler2D uAir; uniform vec4 uEmber; uniform vec3 uRes;
  #endif
  void main(){ vec3 V = cameraPosition - vW; float D = length(V); V /= D; vec2 p = vW.xz; vec2 gp = (p - vec2(GX, 0.))/GS, cel = floor(gp + .5), e = abs(gp - cel); float jl = max(fwidth(p.x) + fwidth(p.y), .0012);
    // varje platta ligger en aning snett: speglingen hoppar till i fogarna, som på ett riktigt golv
    vec2 tl = (hash22(cel + 11.) - .5)*.0042, w1 = (texture(uN, p*.21).rg - .5)*.0060, w2 = (texture(uN, p*1.7).gr - .5)*.0016; vec2 nn = tl + w1 + w2;
    vec4 q = uMirVP*vec4(vW.x, 0., vW.z, 1.); vec2 uv = q.xy/q.w*.5 + .5; float sc = clamp(2.2/D, .05, 1.6); uv += nn*sc*vec2(1., 1.6);
    float sm = texture(uN, p*.55 + .2).r, wear = smoothstep(.42, .74, sm); float bl = 1.1 + 2.6*wear; vec3 R = texture(uMir, uv).rgb*.28;
    for(int i = 0; i < 6; i++){ float a = float(i)*2.399 + .7; vec2 k = vec2(cos(a), sin(a)*1.7)*bl*(.35 + float(i)*.22); R += min(texture(uMir, uv + k*uMirPx).rgb, vec3(12.))*.12; }
    float cv = max(V.y, .0), Fr = .105 + .895*pow(1. - cv, 5.); float joint = smoothstep(GS*.0 + .5 - .0035/GS - jl/GS*.6, .5 - .0012/GS, max(e.x, e.y)); vec3 c = R*Fr*(1. - .20*wear)*(1. - joint*.85);
    // damm och matta stråk fångar ljuset
    float fin = smoothstep(.60, .95, texture(uN, p*2.3 + .6).b), dst = fin*.6 + wear*.5; vec3 L = vec3(0.);
    #ifdef KOLVAR
    for(int j = -1; j <= 1; j++) for(int i = -1; i <= 1; i++){ vec2 u2 = vec2(p.x + GX, -p.y)/GS, k = floor(u2 + .5) + vec2(i, j); if(k.x < 0. || k.y < 0. || k.x > 7. || k.y > 13.) continue; int id = int(k.x) + int(k.y)*8; vec4 A = texelFetch(uSt, ivec2(id, 0), 0); if(A.a < .004) continue; vec4 G = texelFetch(uSt, ivec2(id, 1), 0); float r = length(u2 - k)*GS; vec2 dv = (u2 - k)*GS; float an = atan(dv.y, dv.x); float ca = .72 + .75*pow(texture(uN, vec2(an*.32 + G.a*9., r*1.3 + float(id)*.17 + uW*.02*A.a)).g, 2.)*smoothstep(.07, .16, r);
      L += G.rgb*A.a*(ca*1.5/(1. + pow(r/.150, 4.)) + .30*exp(-r*4.6))*smoothstep(1.0, .35, r); }
    L *= uGridOn; c += texture(uAir, vec2(p.x/16.8 + .5, (p.y + 14.)/20.)).rgb*(.0048 + .0036*fin)*(1. - joint*.7);
    #endif
    for(int i = 0; i < 2; i++){ float r = length(p - uGlow[i].xy); L += uGlowC[i]*uGlow[i].z/(1. + pow(r/uGlow[i].w, 2.6)); }
    c += L*(.052 + .080*dst); c += (vec3(.010, .015, .024)*uWin + vec3(.010)*uStrip)*(.05 + .30*dst)*.5;
    float al = 1.;
    #ifdef KOLVAR
    if(uOpen > .001){ float a = openAt(p); vec2 q2 = (p - uOpenC)/GS; vec2 cc = floor(q2 + .5); float lead = smoothstep(.0, .3, a)*(1. - smoothstep(.55, 1., a)); al = mix(1., Fr + .035 + joint*.55 + dst*.03, a); c = mix(c, R*Fr*.8 + L*.012, a); c += COLD*.030*lead + vec3(.10, .15, .17)*joint*a*.20*(1. - .72*uEmber.x*smoothstep(uEmber.y, uEmber.z, gl_FragCoord.x/uRes.x)); }
    #endif
    al = min(al, 1.); c = mix(uHaze*al, c, exp(-D*uFog)); o = vec4(max(c, 0.), al); }` });
