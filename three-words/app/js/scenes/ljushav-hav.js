// Havet med de 61 700 ljusen. Ritas i egna pass, i den här ordningen:
//   vågor (FFT) -> lutningar och deras varians (så att det som är mindre än en bildpunkt blir glans, inte brus)
//   -> himmelskarta -> G: vattnets lutning och avstånd i varje bildpunkt -> S: ljusgatorna -> himmel, vatten, dis, ord -> lyktorna
// En ljusgata är inte en suddig bild av lyktan. För varje bildpunkt räknas sannolikheten att en vågyta där lutar just så att den
// speglar just det ljuset in i kameran (Cox och Munk, 1954). Därför blir gatorna långa vid låg kamera och korta uppifrån, av sig själva.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { OceanSim } from '../lib/ocean.js';
import { rng } from '../engine/math.js';
import { layout, N } from './ljushav-lyktor.js';

const V = (value) => ({ value }), v4 = (...a) => new THREE.Vector4(...a), v3 = (...a) => new THREE.Vector3(...a);
export const NQ = 6, ATLAS = 2048;

const CAM = /* glsl */`uniform vec2 uRes; uniform vec4 uProj; uniform mat3 uCam; uniform vec3 uCamP; uniform float uPx, uTime, uSub;
float lugn(vec2 n){ return 1. - uSub*smoothstep(-.60, -.86, n.y)*smoothstep(1.02, .50, abs(n.x)); } // mörkare längst ned i mitten, där undertexten ligger. n går från −1 till 1
vec3 ray(vec2 uv){ vec2 n = uv*2. - 1.; return uCam*vec3((n + uProj.zw)/uProj.xy, -1.); }`;

const WATER = /* glsl */`
uniform sampler2D d0, d1, d2; uniform vec3 uL; uniform float uTexN; uniform float uSwell; uniform vec4 uRing;
// långa, låga dyningar under de vågor som FFT:n räknar
void swell(vec2 p, out float h, out vec2 s){ h = 0.; s = vec2(0.); vec3 K[4]; K[0]=vec3(.93,-.37,29.); K[1]=vec3(.66,-.75,41.); K[2]=vec3(.99,.12,57.); K[3]=vec3(.52,-.85,88.);
  for(int i=0;i<4;i++){ float k = TAU/K[i].z, a = uSwell*(.30 - .035*float(i)), ph = dot(p, K[i].xy)*k - sqrt(9.81*k)*uTime + float(i)*2.1; h += a*sin(ph); s += a*k*cos(ph)*K[i].xy; } }
vec2 ring(vec2 p){ if(uRing.z <= 0.) return vec2(0.); float r = length(p) + 1e-4, q = r - uRing.x; return p/r*uRing.z*exp(-sq(q/uRing.y))*cos(q*uRing.w); }
vec3 wDisp(vec2 p, float dist, float cell){ float h; vec2 s; swell(p, h, s); vec3 o = vec3(0., h*(1.-smoothstep(1500., 6000., dist)), 0.);
  if(dist < 3000.) o += textureLod(d0, p/uL.x, max(log2(cell*uTexN/uL.x), 0.)).xyz*(1.-smoothstep(900., 3000., dist));
  if(dist < 600.) o += textureLod(d1, p/uL.y, max(log2(cell*uTexN/uL.y), 0.)).xyz*(1.-smoothstep(200., 600., dist));
  if(dist < 80.) o += textureLod(d2, p/uL.z, max(log2(cell*uTexN/uL.z), 0.)).xyz*(1.-smoothstep(25., 80., dist)); return o; }`;

// Dis. Ett fält som står fast i världen och driver sakta. Luften räknas i skal längs strålen, och varje lykta frågar samma fält hur mycket ljus som når fram.
const MIST = /* glsl */`uniform vec4 uMist, uMistW;
vec2 mistD(vec2 p, float t){ float far = smoothstep(90., 420., t), b = 0., d = 0.; // nära: slöjor. Långt bort: breda bankar med mjuk ovansida.
  if(far < 1.){ float a = textureLod(uNoise, p*.0019 + vec2(uTime*.0010, uTime*.0005), 0.).r, c = textureLod(uNoise, p*vec2(.021, .013) + vec2(uTime*.0041, 0.), 0.).r; b = textureLod(uNoise, p*vec2(.0067, .0091) + vec2(-uTime*.0019, .31), 0.).r; d = smoothstep(.40, .78, a*.50 + b*.32 + c*.18); }
  if(far > 0.){ float w = textureLod(uNoise, vec2(p.x/t*.30 + t*.0021 + uTime*.0002, .37 + t*.0011), 0.).r; d = mix(d, .22 + .34*smoothstep(.22, .82, w), far); b = mix(b, .34 + .28*w, far); }
  return vec2(d, uMistW.w*(.45 + 1.2*b)*(1. + .013*t)); } // täthet, och hur högt slöjan når
float mistI(float ya, float yb, float len, float hh){ ya = max(ya, 0.)/hh; yb = max(yb, 0.)/hh; float dy = yb - ya; return len*(abs(dy) < .01 ? exp(-ya) : (exp(-ya) - exp(-yb))/dy); }`;

const FRES = /* glsl */`float fres(float c){ c = 1. - sat(c); float c2 = c*c; return .02 + .98*c2*c2*c; }`;

// himlen: färger ur en liten tabell (rad 0 bort från solen, rad 1 mot solen), solens sken, moln, sken från ljusen i diset
const SKY = /* glsl */`
uniform sampler2D uGrad, uNoise; uniform vec3 uSun, uSunC; uniform vec4 uAur; uniform vec4 uGlow, uGlowN; uniform vec2 uGlowM; uniform vec3 uCloud; uniform vec4 uStar;
float nz(vec2 p){ return textureLod(uNoise, p, 0.).r; }
vec3 skyBase(vec3 d){ float el = asin(clamp(d.y, 0., 1.)), v = sqrt(el/(PI*.5)); vec2 h = normalize(d.xz + 1e-6), sh = normalize(uSun.xz + 1e-6); float az = acos(clamp(dot(h, sh), -1., 1.));
  float side = exp(-sq(az/(uAur.w*(1. + 2.4*el)))); vec3 c = mix(texture(uGrad, vec2(v*.992 + .004, .25)).rgb, texture(uGrad, vec2(v*.992 + .004, .75)).rgb, side);
  float g = acos(clamp(dot(d, normalize(uSun)), -1., 1.)); c += uSunC*(uAur.x*exp(-g/.030) + uAur.y*exp(-g/.10) + uAur.z*exp(-g/.32)*exp(-el/.20));
  float gk = uGlowN.x*exp(-el/uGlowN.y) + exp(-el/uGlow.w); if(uGlowN.z > 0.) gk = mix(gk, uGlowN.x*exp(-.5*sq(el/uGlowN.y)) + uGlowM.x*exp(-.5*sq(el/uGlowM.y)), uGlowN.z); // oskarpt: rund topp, ingen spets vid horisonten
  c += (uGlow.rgb*gk + uGlow.rgb*vec3(.30, .235, 1.05)*exp(-el/(uGlow.w*5.)))*(.75 + .5*nz(vec2(atan(d.x, -d.z)*.55 + uTime*.0006, el*1.3)));
  return c; }
#ifdef DAY
// moln: tunna slöjor högt upp, och låga stråk nära horisonten som får glöd underifrån
vec4 clouds(vec3 d, float fine){ float el = asin(clamp(d.y, 0., 1.)); if(uCloud.x <= .001 || el < .004) return vec4(0.); float g = acos(clamp(dot(d, normalize(uSun)), -1., 1.)), aHi = 0., aLo = 0.; vec3 cHi = vec3(0.), cLo = vec3(0.), lit = uSunC*(uCloud.y*(.30 + .70*exp(-g/.30)));
  if(el > .020){ // fjädermoln: stråken löper längs solens riktning, så att de möts vid horisonten där den går upp
    vec2 sh = normalize(uSun.xz + 1e-6), p = d.xz/(d.y + .075); p = vec2(p.x*-sh.y + p.y*sh.x, dot(p, sh)); p.x += p.y*.16; float big = nz(p*vec2(.052, .023) + vec2(.178, .464))*.46;
    if(big > -.10){ vec2 w = vec2(nz(p*vec2(.036, .017) + .31), nz(p*vec2(.041, .019) + .77)) - .5, c = p + w*vec2(.62, 2.6) + vec2(uTime*.004, 0.);
      float fib = nz(c*vec2(.19, .015) + .062)*.46 + nz(c*vec2(.53, .031) + .57)*.30 + (1. - abs(nz(c*vec2(1.25, .052) + .9)*2. - 1.))*.15 + (fine > .5 ? nz(c*vec2(2.9, .11))*.09 : .045);
      aHi = smoothstep(.50, .88, fib*.72 + big)*smoothstep(.020, .075, el)*.72*uCloud.x; if(aHi > .002) cHi = skyBase(normalize(vec3(d.x, d.y*.35 + .02, d.z)))*.55 + lit*mix(vec3(1., .66, .95), vec3(1.), exp(-el/.09))*(.25 + .85*fib); } }
  if(el < .13){ // tunna, låga strimmor med glödande underkant
    vec2 q = vec2(atan(d.x, -d.z)*.42 + uTime*.0004, el*4.6 + .11), w2 = vec2(nz(q*1.7 + .5) - .5, 0.)*.10; float m = nz(q + w2)*.66 + nz(q*vec2(2.9, 2.3) + .21)*.26 + (fine > .5 ? nz(q*vec2(8.1, 5.3))*.10 : 0.); aLo = smoothstep(.55, .76, m)*smoothstep(.004, .020, el)*(1. - smoothstep(.05, .13, el))*.86*uCloud.z;
    if(aLo > .002){ float m2 = nz(q + w2 + vec2(0., -.030))*.66 + nz(q*vec2(2.9, 2.3) + .21 + vec2(0., -.07))*.26 + .05*fine, rim = sat((m - m2)*3.2 + .25); cLo = skyBase(normalize(vec3(d.x, d.y + .11, d.z)))*vec3(1.15, .80, .92) + lit*vec3(1., .80, .70)*(.02 + 1.3*rim*rim)*(.25 + .75*exp(-g/.22)); } }
  return vec4(mix(cHi*aHi, cLo, aLo), aHi + aLo - aHi*aLo); }
#endif
vec3 skyF(vec3 d, float fine){ vec3 c = skyBase(d);
#ifdef DAY
  vec4 k = clouds(d, fine); c = c*(1. - k.a) + k.rgb;
#endif
  return c; }`;
const SKYMAP = /* glsl */`uniform sampler2D uSky; vec3 skyM(vec3 d, float l){ return textureLod(uSky, vec2(atan(d.x, -d.z)/TAU + .5, sqrt(asin(clamp(d.y, 0., 1.))/(PI*.5))), l).rgb; }`;

// lysande ord i luften: ett plan som vetter mot kameran. Samma funktion ritar dem och speglar dem i vattnet. e = halva bildpunkten i meter.
const PANEL = /* glsl */`
uniform sampler2D uAtlas, uPap; uniform vec4 uQr[${NQ}], uQu[${NQ}], uQc[${NQ}], uQv[${NQ}]; uniform vec4 uCur; uniform vec4 uCurC; uniform vec3 uAir; uniform vec2 uCurM; float gCur = 1.; uniform vec4 uPp[6]; uniform vec4 uPz; uniform vec3 uPc; uniform float uPanZ;
float box(float x, float b, float e){ return sat((x + b)/(2.*e) + .5) - sat((x - b)/(2.*e) + .5); }
vec3 words(vec2 p, float e){ vec3 c = vec3(0.);
  for(int i=0;i<${NQ};i++){ if(uQc[i].w <= .001) continue; vec4 r = uQr[i]; float rh = r.w - r.y; { vec2 a = vec2(max(r.x + .10*rh, uQv[i].w + 1.6), r.y + .34*rh), b = vec2(min(r.z - .10*rh, uQv[i].x), r.w - .30*rh), h = max(max(a - p, p - b), 0.); float l = length(h); c += uQc[i].rgb*vec3(1., .82, .66)*(uQc[i].w*uQv[i].z*step(a.x, b.x)*(exp(-l/(.32*rh)) + .45*exp(-l/(1.1*rh)))); } vec2 q = (p - r.xy)/(r.zw - r.xy); if(q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) continue;
    float lod = clamp(log2(max(2.*e*abs(uQu[i].z - uQu[i].x)/(r.z - r.x)*${ATLAS.toFixed(1)}, 1e-3)) - .35, 0., 6.); float a = textureLod(uAtlas, mix(uQu[i].xy, uQu[i].zw, q), lod).r;
    a *= (1. - smoothstep(uQv[i].x - e, uQv[i].x + e, p.x))*smoothstep(uQv[i].w, uQv[i].w + 2.4, p.x); c += uQc[i].rgb*(uQc[i].w*a*(1. + uQv[i].y*exp(-max(uQv[i].x - p.x, 0.)/.55))); }
  float cw = uCurC.w*gCur; if(cw > .001){ vec2 q = p - uCur.xy; float rr = uAir.z*min(uCur.z, uCur.w), ba = box(q.x, uCur.z, e)*box(q.y, uCur.w, e); if(rr > 0.) ba = mix(ba, sat(.5 - (length(max(abs(q) - uCur.zw + rr, 0.)) - rr)/(2.*e)), uAir.z); c += uCurC.rgb*(cw*ba); float d = length(vec2(q.x, max(abs(q.y) - uCur.w*.8, 0.))); c += uCurC.rgb*(cw*uCur.w*uAir.x*exp(-d/2.6)/(d + .30)); if(uAir.y > 0.){ float d2 = length(max(abs(q) - uCur.zw, 0.)); c += uCurC.rgb*vec3(1., .72, .42)*(cw*uAir.y*exp(-d2/(uCur.w*.16))); } }
  return c; }
// sex ark. rgb = ljus, a = täckning
vec4 sheets(vec2 p, float e){ vec4 o = vec4(0.); if(uPz.w <= .001) return o;
  for(int i=0;i<6;i++){ vec2 q = p - uPp[i].xy; if(abs(q.x) > uPz.y || q.y < -.5 || q.y > uPz.z + .5) continue; float hw = uPz.y*.5; q.x /= 1. - .10*abs(sin(uPp[i].x*3.1 + uTime*.11));
    float a = box(q.x, hw, e)*box(q.y - uPz.z*.5, uPz.z*.5, e); if(a <= 0.) continue; vec2 uv = vec2((float(i) + clamp(q.x/uPz.y + .5, .004, .996))/6., clamp(q.y/uPz.z, .002, .998));
    vec2 t = textureLod(uPap, uv, clamp(log2(max(2.*e/uPz.y*341., 1e-3)) - .3, 0., 5.)).rg; float low = smoothstep(.1, uPz.z*.55, uPp[i].y + q.y);
    float inner = .62 + .38*exp(-dot(vec2(q.x/hw, q.y/uPz.z*2. - .9), vec2(q.x/hw, q.y/uPz.z*2. - .9))*.55);
    vec3 cool = uPc*(1. - .62*t.r)*inner, hot = vec3(1.02, .66, .335)*1.55*(1. - .80*t.r)*inner*(.93 + .14*t.g); vec3 c = mix(cool, hot, uPp[i].w)*(uPp[i].z*mix(.25, 1., low)); float sx = q.x/hw; c *= 1. + .13*sin(sx*1.9 + float(i)*2.4) - .10*sx*sx + .55*exp(-max(uPz.z - q.y, 0.)/.028); a *= uPz.w*low*low*sat(uPp[i].z*1.5); o.rgb = o.rgb*(1. - a) + c*a; o.a += a*(1. - o.a); }
  return o; }
vec3 sheetGlow(vec2 p){ vec3 c = vec3(0.); if(uPz.w <= .001) return c; for(int i=0;i<6;i++){ if(uPp[i].w <= .01) continue; vec2 d = max(abs(p - uPp[i].xy - vec2(0., uPz.z*.55)) - vec2(uPz.y, uPz.z*.8)*.5, 0.); float l = length(d); c += vec3(1., .56, .22)*(uPp[i].w*uPz.w*(.075*exp(-l/.7) + .040*exp(-l/2.6))); } return c; }`;

// ---- vattnets yta till G: lutning (2), varians, avstånd
const G_VS = /* glsl */`${COMMON}${CAM}${WATER} uniform vec4 uFan; uniform vec2 uCell; out vec2 vP; out vec3 vW;
void main(){ float a = uFan.x + position.x*uFan.y, r = uFan.z*pow(uFan.w, position.y); vec2 p = uCamP.xz + r*vec2(sin(a), -cos(a)); vec3 d = wDisp(p, length(vec2(r, uCamP.y)), max(r*max(uCell.x, uCell.y), .02));
  vP = p; vW = vec3(p.x + d.x, d.y, p.y + d.z); gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }`;
const G_FS = /* glsl */`${COMMON}${HASH}${NOISE}${CAM}${WATER} uniform sampler2D m0, m1, m2, uNoise; uniform vec2 uPuff; in vec2 vP; in vec3 vW; out vec4 o;
void main(){ vec4 a = texture(m0, vP/uL.x), b = texture(m1, vP/uL.y), c = texture(m2, vP/uL.z);
  // kårar: fläckar där vinden når ned och krusar, blanka stråk emellan
  float k = mix(1., smoothstep(.30, .72, textureLod(uNoise, vP*vec2(.0045, .0085) + vec2(uTime*.0012, 0.), 0.).r)*1.7, uPuff.x);
  float dV = length(vW - uCamP), fn = uPuff.y*smoothstep(16., 4., dV); if(fn > .01){ vec4 e = texture(m2, mat2(.80, .60, -.60, .80)*vP/(uL.z*.27) + vec2(uTime*.011, -uTime*.007)); c.xy += e.xy*fn; c.z += max(e.z - dot(e.xy, e.xy), 0.)*fn*fn + 2.*dot(c.xy - e.xy*fn, e.xy*fn) + dot(e.xy, e.xy)*fn*fn; }
  vec2 m = a.xy + b.xy*mix(1., .55 + .45*k, uPuff.x) + c.xy*k; float v = max(a.z - dot(a.xy, a.xy), 0.) + max(b.z - dot(b.xy, b.xy), 0.) + max(c.z - dot(c.xy, c.xy), 0.)*k*k; float h; vec2 s; swell(vP, h, s); m += s + ring(vP);
  o = vec4(m, v, dV); }`;

// ---- lyktans läge på vågen, dess tändning och färg. Används både av lyktan och av ljusgatan.
const TALL = 'float tall(float s){ return .93 + .22*fract(s*37.7); }';
const LAMP = /* glsl */`
in vec4 iA, iB; uniform vec4 uEv, uUt, uLamp, uDayN; uniform vec3 uColdC; uniform float uPick, uHand;
float tvar(vec3 v){ return projectionMatrix[0][0]*v.x + projectionMatrix[2][0]*v.z; } float sida(vec3 v, float r){ float p = projectionMatrix[0][0], q = 1. + abs(projectionMatrix[2][0]); return abs(tvar(v)) + v.z - r*sqrt(q*q + p*p); } // > 0: helt utanför bildens sidor, även när linsen är förskjuten
vec3 foot(vec2 p, float dist, out vec3 up){ vec3 d = wDisp(p, dist, .5); up = vec3(0., 1., 0.); if(dist < 70.){ const float e = .30; float a = wDisp(p + vec2(e, 0.), dist, .5).y, b = wDisp(p + vec2(0., e), dist, .5).y; up = normalize(vec3((d.y - a)/e, 1., (d.y - b)/e)); } return vec3(p.x + d.x, d.y, p.y + d.z); }
float fl1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(fract(sin(i*127.1)*43758.5), fract(sin((i+1.)*127.1)*43758.5), f); }
// ljusstyrka: rgb. En låga fladdrar. AI:ns ljus gör det aldrig.
float gDay = 0.; vec3 lampLight(out float cold){ cold = step(iB.w, -.5); if(cold > .5) return uColdC*uLamp.y;
  float T = iA.w < 0. ? mix(uEv.x, uEv.y, iA.w + 1.) : mix(uEv.y, uEv.z, iA.w), age = uEv.w - T; if(age <= 0.) return vec3(0.);
  float s = iA.z*917.; float on = smoothstep(0., .30, age)*(1. - .55*exp(-sq((age - .42)/.16)))*(1. + 1.7*exp(-sq((age - .16)/.13)) + .5*exp(-age*1.3));
  if(uUt.w > 0.){ float q = uUt.w - (iA.w < 0. ? mix(uUt.z, uUt.y, iA.w + 1.) : mix(uUt.y, uUt.x, iA.w)) - .16*fract(s*.713); on *= smoothstep(.22, 0., q)*(1. + .7*exp(-sq((q + .10)/.09))); } // en by går in över havet: lågan flammar till och är borta
  float f = .80 + .26*fl1(uTime*2.1 + s) + .16*fl1(uTime*7.3 + s*1.7) - .30*smoothstep(.86, 1., fl1(uTime*.43 + s*2.3))*fl1(uTime*11. + s);
  vec3 c = mix(vec3(1., .345, .064), vec3(1., .545, .190), iB.x)*iB.y*on*f*uLamp.x;
  if(uDayN.x >= 0.){ float d = floor(iB.w/32.); gDay = d == uDayN.x ? uDayN.y : 0.; c *= d == uDayN.x ? mix(1., uDayN.w, uDayN.y) : mix(1., uDayN.z, uDayN.y); } if(iB.w == uPick) c *= 3.2; if(iB.w == uHand) c *= 1.25;
  return c; }`;

// ---- ljusgatorna
const S_VS = /* glsl */`${COMMON}${TALL}${CAM}${WATER}${LAMP} uniform vec4 uStk; flat out vec3 vL, vC, vUp; flat out vec4 vFt; flat out vec2 vS; flat out float vN; out float vF; out vec2 vK;
void main(){ vec2 p = iA.xy; vec2 to = uCamP.xz - p; float D = length(to); gl_Position = vec4(2., 2., 2., 1.); vL = vC = vec3(0.); vS = vec2(.12, .15)*iB.z; vF = 1.; vK = position.xy; vN = 0.; vUp = vec3(0., 1., 0.); vFt = vec4(0.);
  if(D > uStk.x) return; if(dot(uCam*vec3(0., 0., -1.), vec3(-to.x, -uCamP.y, -to.y)) < -4.) return;
  { float d1 = clamp(uStk.z, .7, D*.97), r = 2.4 + 4.*uStk.y*(max(uCamP.y, .2)*d1/max(D, .1) + .2) + 2.6*D/uPx; vec3 v0 = (viewMatrix*vec4(p.x, 0., p.y, 1.)).xyz, v1 = (viewMatrix*vec4(p.x + to.x/max(D, .01)*d1, 0., p.y + to.y/max(D, .01)*d1, 1.)).xyz; if(tvar(v0)*tvar(v1) > 0. && sida(v0, r) > 0. && sida(v1, r) > 0.) return; }
  float cold; vec3 c = lampLight(cold); vC = c; if(max(c.r, c.b) < .004) return;
  vec3 up; vec3 f = foot(p, D, up); vec3 L = f + up*.165*iB.z; vUp = up; vFt = vec4(f - uCamP, iB.z*tall(iA.z)); to = uCamP.xz - f.xz; D = max(length(to), .01); vec2 t = to/D, n = vec2(-t.y, t.x); float H = max(uCamP.y, .2), h = .17, sg = uStk.y;
  float dm = min(D - H/(5.4*sg + h/max(D*.4, 1.)), uStk.z); dm = clamp(dm, .7, D*.97); vN = smoothstep(48., 26., D); if(vN > 0.) dm = max(dm, min(D*.44*iB.z/(H + .44*iB.z) + .25, D*.9)); float d = mix(mix(-.35, -1.35, vN), dm, position.y*.5 + .5);
  float w = .19*(D - d)/D + 3.*sg*(H*max(d, 0.) + h*(D - d))/D; w = max(w*1.35, 1.40*vN*smoothstep(1.4, 1.2, d)); w = max(w, 1.9*D/uPx);
  vec2 q = f.xz + t*d + n*w*position.x; vL = L - uCamP; vF = 1. - smoothstep(uStk.x*.6, uStk.x, D); gl_Position = projectionMatrix*viewMatrix*vec4(q.x, f.y*.6, q.y, 1.); }`;
const S_FS = /* glsl */`${COMMON}${CAM}${FRES} uniform sampler2D gG; uniform vec4 uStk; uniform vec3 uSunD, uSunG; uniform vec2 uGR; flat in vec3 vL, vC, vUp; flat in vec4 vFt; flat in vec2 vS; flat in float vN; in float vF; in vec2 vK; out vec4 o;
float glint(vec3 P, vec3 V, vec2 m, float vb, out float d2){ vec3 T = vL - P; d2 = dot(T, T) + .004; float d = sqrt(d2); vec3 L = T/d, H = L + V; float hl = length(H); H /= hl; if(H.y <= .02) return 0.;
  vec2 ds = -H.xz/H.y - m, ax = normalize(V.xz + 1e-6); float dl = dot(ds, ax), dt = dot(ds, vec2(-ax.y, ax.x)), iv = 1./max(V.y + L.y, .015); // lutning som saknas, längs och tvärs blicken
  float sl = vb + sq(.42*vS.y/d), st = vb + sq(.80*vS.x/d*iv); float P2 = exp(-.5*(dl*dl/sl + dt*dt/st))/(TAU*sqrt(sl*st)); float VH = dot(V, H), H2 = H.y*H.y;
  return fres(VH)*P2*(4.*vS.x*vS.y/d2)*VH/(4.*H2*H2*H.y*max(max(V.y - dot(V.xz, m), 0.), max(V.y, .45*sqrt(vb)))*max(VH, .05)); }
// lyktan i vattenspegeln: samma cylinder, sedd längs den studsade strålen, suddig så mycket som småvågorna kräver
float mirror(vec3 P, vec3 rd, vec2 m, float vb){ vec3 n = normalize(vec3(-m.x, 1., -m.y)); float c = dot(n, -rd); if(c <= .001) return 0.; vec3 R = reflect(rd, n), X = normalize(cross(vUp, vec3(0., 0., 1.))), Z = cross(X, vUp), d = (P - vFt.xyz)/vFt.w; vec3 ro = vec3(dot(d, X), dot(d, vUp), dot(d, Z)); R = vec3(dot(R, X), dot(R, vUp), dot(R, Z));
  float a2 = max(dot(R.xz, R.xz), 1e-5), tm = -dot(ro.xz, R.xz)/a2; if(tm <= 0.) return 0.; float rho = abs(ro.x*R.z - ro.z*R.x)/sqrt(a2), y = ro.y + R.y*(tm - sqrt(max(.0139 - rho*rho, 0.)/a2)), sl = sqrt(vb)*tm, e = .006 + 2.2*sl*(.12 + c), ey = .012 + 2.5*sl; // lutning längs blicken böjer strålen dubbelt, tvärs blicken bara med sinus av vinkeln: skarpa sidor, mjuka ändar
  float cv = smoothstep(.118 + e, .118 - e, rho)*smoothstep(.035 - ey, .035 + ey, y)*smoothstep(.325 + ey, .325 - ey, y); float hoop = 1. - .45*exp(-sq((y - .118)/(.006 + ey*.7)))*.006/(.006 + ey) - .45*exp(-sq((y - .222)/(.006 + ey*.7)))*.006/(.006 + ey);
  return fres(c)*cv*hoop*(.06 + .60/(1. + sq(y - .125)/.0139) + 2.7*exp(-sq(rho/(.034 + e)) - sq((y - .135)/(.048 + ey)))); } // papperet mörknar uppåt från lågan, som i lyktan själv
// lyktans skugga, bort från solen. Den släcker solens glitter i vattnet.
float skugga(vec3 P){ vec3 d = P - vFt.xyz; float k = length(uSunD.xz); vec2 s = uSunD.xz/k; float tm = -dot(d.xz, s), sz = vFt.w; if(tm <= 0.) return 0.; float rho = abs(d.x*s.y - d.z*s.x), y = d.y + max(uSunD.y, .002)/k*tm, q = .010 + .010*tm;
  return max(smoothstep(.118*sz + q, .118*sz - q, rho)*smoothstep(.325*sz + q, .325*sz - q, y)*.58, smoothstep(.168*sz + q, .168*sz - q, rho)*smoothstep(.030*sz + q, .030*sz - q, y)); }
void main(){ vec4 g = texelFetch(gG, ivec2(gl_FragCoord.xy), 0); if(g.w <= 0.) discard; vec3 rd = normalize(ray(gl_FragCoord.xy/uGR)), V = -rd; float vb = g.z*.5 + uStk.w; float fp = sq(g.w)/(uPx*max(uCamP.y, .2)); float a = 0., d2, near = 0.;
  if(fp < .22){ a = glint(rd*g.w, V, g.xy, vb, d2); near = 1./(d2 + .06); } else for(int i=0;i<4;i++){ a += .25*glint(rd*(g.w + (float(i) - 1.5)*.25*min(fp, g.w*.5)), V, g.xy, vb, d2); }
  if(vN > .01){ float wm = vN*smoothstep(.085, .035, sqrt(vb)); a = mix(a, mirror(rd*g.w, rd, g.xy, vb), wm); }
  vec2 e = smoothstep(vec2(1.), vec2(.70, .86), abs(vK)); a = min(a, 1.15)*e.x*e.y; float pr = sq(sat(1. - d2/1.75)); vec3 pool = vC*vec3(.60, .86, 1.)*near*pr*vN*.0021; // skenet närmast lyktan, nere i vattnet
  o = vec4((vC*a + pool)*vF*lugn(gl_FragCoord.xy/uGR*2. - 1.), uSunG.r > .001 ? skugga(rd*g.w)*vF*e.x : 0.); }`;

// ---- lyktorna: en fyrkant var, vänd mot kameran. Nära: en cylinder av tunt papper som strålen går igenom. Långt bort eller oskarpt: en skiva med rätt energi.
const L_VS = /* glsl */`${COMMON}${TALL}${CAM}${WATER}${LAMP}uniform sampler2D uNoise; ${MIST} uniform vec4 uLens, uHalo; uniform float uFog, uMirror; flat out vec4 vA, vD; flat out vec3 vC, vB, vU; flat out vec4 vE; flat out vec3 vT; out vec2 vQ; out vec3 vR;
void main(){ gl_Position = vec4(2., 2., 2., 1.); vT = vec3(0., 1., 0.); vA = vD = vec4(0.); vC = vB = vU = vR = vec3(0.); vE = vec4(0.); vQ = vec2(0.); vec3 rel = vec3(iA.x, 0., iA.y) - uCamP; vec3 fw = uCam*vec3(0., 0., -1.); float z0 = dot(rel, fw); if(z0 < -.6) return;
  { float zz = max(z0, .3), r = 3.2 + (min(uLens.x*abs(1./uLens.y - 1./zz), uLens.z) + 6.)*zz/uPx; if(sida((viewMatrix*vec4(iA.x, .1, iA.y, 1.)).xyz, r) > 0.) return; } // utanför bilden: klart, innan något dyrt räknas
  float cold; vec3 c = lampLight(cold); float D = length(rel); vT.x = max(smoothstep(.0, .22, max(c.r, c.b)), uLamp.z*smoothstep(150., 50., D)); vT.z = gDay; if(vT.x <= 0.) return; // uLamp.z: en släckt lykta ligger kvar som en mörk form
  vec3 up; vec3 f = foot(iA.xy, D, up); float sz = iB.z; if(uMirror > .5) { f.y = -f.y; up.y = -up.y; } float hv = tall(iA.z); vec3 m = f + up*(.0125 + .1625*hv)*sz; vec3 e = (viewMatrix*vec4(m, 1.)).xyz; float z = -e.z; if(z < .07) return;
  float k = uPx/z, A = .118*sz*k, B = .162*hv*sz*k, coc = min(uLens.x*abs(1./uLens.y - 1./z), uLens.z); float fog = exp(-D*uFog), md = 0.; if(D > 7.){ vec2 x0 = mistD(m.xz, D), x1 = mistD(mix(uCamP.xz, m.xz, .6), D*.6); md = x0.x; float tau = mix(x0.x, x1.x, .4)*mistI(uCamP.y, .25, min(D, 1500.), x0.y); fog *= exp(-min(tau*uMist.w*.0098*.60, 1.1)); } c *= fog; vT.y = fog;
  float far = smoothstep(20., 400., D); c *= 1. + uHalo.z*far; if(uMirror > .5){ c *= uMirror - 1.; B = max(B*1.6, 1.); }
  float ha = min(uHalo.x*sz*k*(1. + .7*md), uRes.y*.6)*(1. - smoothstep(60., 160., D)); if(gDay > 0.){ c *= 1. + gDay*min(D/22., 22.)*smoothstep(8., 2., B); ha = max(ha, gDay*uPx*.055); } if(ha < 4. || uMirror > .5 || max(c.r, c.b) < .003) ha = 0.; // det valda dygnet syns på långt håll
  if(max(c.r, c.b) < .003 && uHalo.w < .5) return; if(coc > 14. && max(c.r, c.b)*4.*A*B/(PI*coc*coc) < .0022) return;
  vec2 hs = max(vec2(A, B) + coc + 2.2, vec2(ha)); hs.x = max(hs.x, A*1.55 + 2.); vec4 p = projectionMatrix*vec4(e, 1.); c *= lugn(p.xy/p.w); p.xy += position.xy*hs*2./uRes*p.w; gl_Position = p; vQ = position.xy*hs; vR = ray(p.xy/p.w*.5 + .5);
  float bk = smoothstep(.10, .85, coc/B); vC = c*mix(vec3(1.), vec3(1.04, .84, .62), bk*(1. - cold)); vE = vec4(sz, 4.*A*B*mix(1., 1.9, bk), p.xy/p.w - position.xy*hs*2./uRes); vA = vec4(A, B, coc, ha); vD = vec4(z, iA.z, cold, smoothstep(3.5, 8., B)*(1. - smoothstep(.16, .52, coc/max(B, .01)))*(uMirror > .5 ? 0. : 1.)); vB = f - uCamP; vU = up; }`;
const L_FS = /* glsl */`${COMMON}${TALL}${HASH}${NOISE}${CAM} uniform sampler2D gG; uniform float uGs, uDayP; uniform vec3 uAmb, uSunB, uSunD; uniform vec4 uLens, uHalo, uLead; flat in vec4 vA, vD; flat in vec3 vC, vB, vU; flat in vec4 vE; flat in vec3 vT; in vec2 vQ; in vec3 vR; out vec4 o;
const float RP = .118, Y0 = .035, YF = .125, RF = .168; float Y1; // papperets radie, underkant, överkant, lågans höjd, flottens radie
float hair(vec2 p, float f, float w, float e){ float n = vnoise(p*f) - .5, g = f*e*.9; return exp(-sq(n/(w + g)))*w/(w + g); } // fibrer: nivålinjer i ett mjukt brus
float gTex, gH, gA; vec3 paper(vec3 q, float mu, float back, float e){ float bp = back > .5 ? 0. : PI, an = gA - bp + mod(atan(q.x, q.z) - gA + bp, TAU), h = q.y - YF, // vinkeln slår runt på den sida som inte syns
  s = vD.y*61.; float E = 1./pow(1. + h*h/(RP*RP), 1.4); // lågans ljus på papperets insida
  vec2 u = vec2(an*RP, q.y); float cl = vnoise(u*vec2(28., 22.) + s)*.6 + vnoise(u*vec2(74., 60.) + s*1.3)*.4; float tex = mix(.66, .52, gH) + mix(.30, .54, gH)*cl + .20*vnoise(u*vec2(16., 7.) + s*1.9) + .12*vnoise(u*vec2(56., 11.) + s*.7) + .06*vnoise(u*vec2(420., 900.) + s)*exp(-e*500.); // moln, veck, fiber
  tex *= 1. - .22*hair(u*mat2(.8, .6, -.6, .8) + s, 31., .022, e) - .18*hair(u*mat2(.5, -.87, .87, .5) + s*2.1, 47., .02, e) + .10*hair(u + s*3.7, 63., .02, e);
  if(gH > .5){ float dh = min(min(abs(q.y - .118), abs(q.y - .222)), min(abs(q.y - Y0), abs(q.y - Y1))), pl = abs(vnoise(vec2(an*13. + s, q.y*7. + s)) - .5); float pk = 1./(1. + max(e - .0017, 0.)*900.); tex *= 1. - .30*pk*exp(-dh/.016)*exp(-sq(pl*pk/.055)) + .10*pk*exp(-dh/.022)*smoothstep(.10, .30, pl); // papperet rynkas där det är knutet, och mjuknar ur fokus
    float so = smoothstep(Y1 - .10, Y1 + .002, q.y)*exp(-sq(sin((an - s)*.5)/.46))*(.30 + .70*fract(s*3.31))*(.55 + .9*cl); tex *= 1. - .62*so; }
  float sm = (fract(an/TAU + vD.y*7.) - .5)*TAU*RP; float ks = .0014/length(vec2(.0014, e)); tex *= 1. - .30*smoothstep(.0085 + e, .0065 - e, abs(sm)) - .16*ks*exp(-sq((sm - .0075)*ks/.0014)); // fogen: två lager papper
  float kh = .0027/length(vec2(.0027, e)), hoop = 1. - .60*kh*(exp(-sq((q.y - .118)*kh/.0027)) + exp(-sq((q.y - .222)*kh/.0027))); hoop *= smoothstep(-.002, .012, q.y - Y0)*.62 + .38; hoop *= 1. - .5*smoothstep(Y1 - .010, Y1 - .005, q.y); hoop *= 1. - (.18 + .20*gH*cl)*smoothstep(.030, .0, q.y - Y0 - .012 - .016*gH*cl); // spröt, kanter, fukt längst ned
  gTex = mix(.42, 1.22, sat(tex))*(.35 + .65*hoop)*(.80 + .20*smoothstep(Y0, Y1, q.y));
  vec3 warmUp = mix(vec3(1.), vec3(1., .72, .46), sat(h*4.6)*(1. - vD.z)); // rödare högre upp, där ljuset är svagt
  return vC*warmUp*tex*hoop*(back > .5 ? 1.10*E + .22 : (E*1.02 + .16)*(.44 + .56*mu)); }
void main(){ float hv = tall(vD.y); Y1 = .325*hv; vec2 q = vQ; float A = vA.x, B = vA.y, r = vA.z, ha = vA.w; vec4 C = vec4(0.); float px = 1./uPx*vD.x; float rl = length(vR), Dp = vD.x*rl;
  float oc = 1.; if(vD.x < 300.){ float g = texelFetch(gG, ivec2(gl_FragCoord.xy*uGs), 0).w; if(g > 0.) oc = smoothstep(-.30 - r*px*1.5, -.13, g - Dp); }
  if(vD.w > 0. && abs(q.x) < 1.8*A + .6*B + 1.5*r + 6. && abs(q.y) < 2.2*B + .8*A + 1.5*r + 6.){ // bara där strålen kan träffa kroppen. Lyktans eget system: y upp, foten i origo
    vec3 rd = vR/rl; vec3 X = normalize(cross(vU, vec3(0., 0., 1.))), Z = cross(X, vU); vec3 ro = vec3(dot(-vB, X), dot(-vB, vU), dot(-vB, Z)); rd = vec3(dot(rd, X), dot(rd, vU), dot(rd, Z)); float sz = vE.x; ro /= sz; float e = max(px, r*px)/sz*.75;
    float a2 = max(dot(rd.xz, rd.xz), 1e-5), b = dot(ro.xz, rd.xz), rho = abs(ro.x*rd.z - ro.z*rd.x)/sqrt(a2), tm = -b/a2;
    if(rho < RF + 2.5*e + .003){ vec3 col = vec3(0.); float al = 0.; gH = 1. - vD.z; gA = atan(ro.x, ro.z); float dF = max(RF*RF - rho*rho, 0.), ym = ro.y + rd.y*tm, sgn = ro.x*rd.z - ro.z*rd.x > 0. ? 1. : -1.; // flotten av mörkt trä, blöt i kanten
    { float tt = (Y0*.8 - ro.y)/min(rd.y, -1e-4); vec3 h = ro + rd*tt; float lr = length(h.xz)*(1. + gH*.07*(vnoise(h.xz*11. + vD.y*70.) - .5)), top = smoothstep(RF + e, RF - e, lr)*step(rd.y, 0.); float ts = tm - sqrt(dF/a2); vec3 w = ro + rd*ts; float sl = smoothstep(RF + e, RF - e, rho)*smoothstep(-.03 - e, -.03 + e, w.y), side = sl*smoothstep(Y0*.8 + e, Y0*.8 - e, w.y); float a = max(top, sl*smoothstep(Y0*.8 + 2.*e, Y0*.8 + e, w.y));
      float gr = mix(.5, vnoise(vec2(h.x*22. + vD.y*50., h.z*210.)), 1./(1. + max(e - .0017, 0.)*420.)); vec3 wood = mix(vec3(.105, .055, .026), vec3(.078, .049, .029)*(1. - .72*top*.004/(.004 + max(e - .0017, 0.)*.8)*smoothstep(.0045 + e, .0015, abs(fract(h.x/.083 + vD.y*5.) - .5)*.083)), gH)*(.55 + .7*gr); float il = mix(.22, .55*RP/max(lr - RP*.6, .03), top/(top + side + 1e-3)); col = wood*(vC*il + uAmb*mix(1.6, .95, side/(top + side + 1e-3)))*(1. + .5*side); col += uAmb*.10*exp(-sq((w.y - Y0*.74)/(.0022 + e)))*side; float mi = smoothstep(RF + e*2., RF - e*2., rho)*smoothstep(-.092, -.034, w.y)*step(w.y, 0.)*.72*(1. - a); col = mix(col, wood*(uAmb*.9 + vC*.05), mi/(mi + a + 1e-4)); al = a + mi; }
    float sa = ym < .118 ? Y0 : ym < .222 ? .118 : .222, sb = ym < .118 ? .118 : ym < .222 ? .222 : Y1, sg = sat((ym - sa)/(sb - sa)), RQ = RP*(1. - gH*(.13*sg*(1. - sg) - .055*sq(rho/RP)*(vnoise(vec2(ym*15. + sgn*7., vD.y*93.)) - .5))); // papperet sviktar in mellan spröten, och ingen lykta är helt rund
    float dc = RQ*RQ - rho*rho, sq2 = sqrt(max(dc, 0.)/a2), lat = smoothstep(RQ + e, RQ - e, rho); vec3 q1 = ro + rd*(tm - sq2), q2 = ro + rd*(tm + sq2); float mu = sqrt(max(dc, 0.))/RP;
    float y0 = Y0 + gH*.016*(vnoise(q1.xz*24. + vD.y*31.) - .5), y1 = Y1 + gH*.011*(vnoise(q1.xz*17. + vD.y*47.) - .5), y2 = Y1 + gH*.011*(vnoise(q2.xz*17. + vD.y*47.) - .5);
    float f1 = lat*smoothstep(y0 - e, y0 + e, q1.y)*smoothstep(y1 + e, y1 - e, q1.y), f2 = lat*smoothstep(y2 + e, y2 - e, q2.y)*smoothstep(Y0 - .02, Y0, q2.y)*step(y1 - e, q1.y);
    vec3 am = uAmb*.62, bk = vec3(exp(-acos(clamp(dot(normalize(vB), normalize(uSunD)), -1., 1.))/.26)), tr = uSunB*((.30 + .70*mu)*(.30 + 2.3*bk) + 4.2*bk*exp(-mu*mu*5.5));
    if(f2 > .003){ vec3 pB = paper(q2, mu, 1., e); pB += am*.62*gTex; col = mix(col, pB, f2); al = max(al, f2); }
    // lågan: en liten tunga av ljus. AI:ns är en stilla, upprätt markör.
    vec3 cp = ro + rd*tm; float yc = cp.y + (rd.y < 0. ? -rd.y : rd.y)*0.; float sw = (vD.z > .5 ? 0. : .010*sin(uTime*5.1 + vD.y*90.) + .006*sin(uTime*11.7 + vD.y*40.)), hy = (cp.y - YF);
    float fw = vD.z > .5 ? .0060 : .0135*smoothstep(-.030, -.006, hy)*(1. - smoothstep(.0, .060, hy)) + .0015, fh = vD.z > .5 ? smoothstep(.066 + e, .066 - e, abs(hy - .030)) : smoothstep(-.034, -.022, hy)*smoothstep(.066, .035, hy);
    float side = (ro.x*rd.z - ro.z*rd.x)/sqrt(a2) + sw*sat(hy*18.); float fl = exp(-sq(side/(fw + e*.7)))*fh*fw/(fw + e*.7); vec3 fc = vC*(vD.z > .5 ? 7. : 14.)*mix(vec3(1., 1.15, 1.5), vec3(1.), vD.z);
    float inside = lat*step(y1 - e, q1.y); col += fc*fl*inside; al = max(al, fl*inside);
    if(f1 > .003){ vec3 pF = paper(q1, mu, 0., e); // samma låga sedd genom papperet: en mjuk, varmare fläck
    if(vD.z > .5){ float bw = .0062, by = max(abs(hy - .030) - .058, 0.); pF *= .62; pF += vC*(3.6*bw/(bw + e)*exp(-sq(side/(bw + e*.8)) - sq(by/.008)) + .80*exp(-sq(side/.026) - sq(by/.026))); } // AI:ns: markören från första bilden, innanför papperet
    else { float bx = side/.034, by = (hy - .008)/(hy > .008 ? .060 : .036), tf = sat((hy + .030)/.082), wf = .0335*sqrt(tf)*(1. - tf), kf = .0052 + e; vec3 hot = vec3(1., 1.22, 1.60); pF *= 1. - .46*smoothstep(.021 + kf, .021 - kf, abs(side))*smoothstep(-.036 + kf, -.036 - kf, hy); pF += vC*hot*(1.55*exp(-bx*bx - by*by) + 3.1*smoothstep(kf, -kf, abs(side) - wf)*smoothstep(-.036, -.018, hy)*smoothstep(.054, .030, hy)); }
    pF += (am*(.72 + .28*mu) + tr*.62)*gTex; col = mix(col, pF, f1); al = max(al, f1); }
    float rim = lat*exp(-sq((q1.y - y1)/(.0035 + e)))*.8; col = mix(col, vC*.55 + am*1.3 + uSunB*1.6*bk, rim*.6*step(al, 2.)); C = vec4(col*min(al, 1.), min(al, 1.)); } }
  if(vD.w < 1. && abs(q.x) < A + 1.4*r + 5. && abs(q.y) < B + 1.4*r + 5.){ float sx = .40 + A*A/3. + r*r*.25, sy = .40 + B*B/3. + r*r*.25; float ga = vE.y/(TAU*sqrt(sx*sy))*exp(-.5*(q.x*q.x/sx + q.y*q.y/sy));
    float r1 = max(r, .7); { float q0 = mix(1., .42, smoothstep(.6, 1.7, r/max(B, .5))); A *= q0; B *= q0; } float hx = sqrt(sqrt(A*A*A*A + r1*r1*r1*r1)), hy = sqrt(sqrt(B*B*B*B + r1*r1*r1*r1)), so = .85/sqrt(1./(A*A) + 1./(r1*r1))*mix(1., .30, smoothstep(1.2, 3.5, r/max(A, .5))) + .45; vec2 w = abs(q) - vec2(hx, hy) + r1;
    float d = length(max(w, 0.)) + min(max(w.x, w.y), 0.) - r1, S = 4.*hx*hy - .858*r1*r1, k = r/max(A, .5), edge = sat(1. + d/r1), sh = smoothstep(so, -so, d)*mix(1., .80 + .42*edge*edge*edge, sat(k*.5 - .5));
    if(r > 6.){ float ce = length(q + vE.zw*r*.40) - hy*1.03; sh *= mix(1., smoothstep(so*1.6, -so*1.6, ce), sat(k*.5 - .6)); } // kattöga mot bildens kanter
    vec2 fq = q + vec2(0., .22*B); sh *= mix(.70 + 1.05*exp(-dot(fq, fq)/(2.*(sq(.34*A) + r*r*.30))), 1., sat(k*.8 - .4)); // lågan syns som en ljusare mitt tills den drunknar i skivan
    sh *= min(vE.y/max(S, 1e-3), 1.6); float m = smoothstep(1.2, 3., r + A*.8), cv = mix(ga, sh, m), bk = smoothstep(1.5, 6., r/max(B, .5)); // mycket oskarpt: en genomskinlig skiva av ljus
    C = mix(vec4((vC*1.05 + uAmb*.5*vT.y)*min(cv, mix(1.6, 3., bk)), min(cv, 1.)*mix(1., .35, bk)), C, vD.w); }
  C *= mix(oc, 1., smoothstep(2., 9., r))*vT.x; C.a *= vT.y; if(ha > 0.){ float rm = length(vec3(q - vec2(0., -.25*B), r*.8))*px; float R = ha*px, x = sat(rm/R); vec3 hl = vC*uHalo.y*.0135/(rm + .075)*sq(1. - x)*(1. - vD.z*.25); if(vT.z > 0.) hl = mix(hl, vC/max(vC.r, .01)*(1.5*exp(-x*26.) + .20*exp(-x*8.))*sq(1. - x), vT.z); C.rgb += hl*(1. - .75*C.a); } // dygnets sken: starkt intill lågan, med lång svans i diset
  if(uLead.z > 0. && vD.z > .5){ // strecket till etiketten: texten står stilla, men strecket håller kvar lyktan där den guppar
    vec2 p1 = (uLead.xy - vE.zw)*.5*uRes, p0 = vec2(vA.x*1.32, p1.y/sqrt(1. + sq(p1.y/(vA.y*.5)))), ba = p1 - p0, pa = vQ - p0; float hw = max(.5, uLead.w*.0375), d = length(pa - ba*sat(dot(pa, ba)/max(dot(ba, ba), 1.))), sk = .5*uLead.z*exp(-sq(d/(uLead.w*.6))), k = uLead.z*sat(hw + .5 - d);
    C = vec4(C.rgb*(1. - sk), C.a + sk*(1. - C.a)); C = mix(C, vec4(.44, .60, .82, 1.), k); }
  o = C; }`;

// ---- himmel, vatten, dis och ord i ett enda helskärmspass
const BG_FS = /* glsl */`${HASH}${NOISE}${CAM}${FRES}${SKY}${SKYMAP}${MIST}
uniform sampler2D gG, gS; uniform vec3 uBeam; uniform float uGs, uSDof, uSig, uOrd; uniform vec3 uDeep; uniform vec4 uBand, uLineP, uLens; uniform vec3 uLineC, uSunG; uniform float uLit, uFog, uFront, uJit, uDisc, uMicro, uSharp;
#ifdef WORDS
${PANEL}
#endif
vec2 onPlane(vec3 P, vec3 R, float z, out float t){ t = (z - P.z)/R.z; return P.xy + R.xy*t; }
// kall linje längs horisonten. Huvudet är vid azimut uLineP.x, tjocklek i radianer uLineP.y, höjd uLineP.z
vec3 line(vec3 d, float se, float sa){ if(uLineP.w <= .001) return vec3(0.); float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.)) - uLineP.z, s = sqrt(uLineP.y*uLineP.y + se*se), h = uLineP.x - az; float on = smoothstep(-sa, sa, h);
  return uLineC*uLineP.w*(uLineP.y/s)*exp(-.5*el*el/(s*s))*on*(.42 + 2.6*exp(-max(h, 0.)/.035) + .8*exp(-max(h, 0.)/.22)); }
// stjärnor i tre lager: några få klara, fler svaga, och ett fint stoft som bara anas. En ruta var, så att varje bildpunkt frågar en gång per lager.
vec3 stars(vec3 d){ float el = asin(clamp(d.y, -1., 1.)), sg = max(.60/uPx, 3.2e-4); vec2 p0 = vec2(atan(d.x, -d.z)*cos(el), el); vec3 o = vec3(0.);
  for(int j=0;j<3;j++){ float S = j == 0 ? 17. : j == 1 ? 39. : 88.; vec2 p = p0*S + float(j)*17.3, k = floor(p); vec3 h = hash33(vec3(k, 7. + float(j)*3.)); vec2 q = (p - k - .5 - (h.xy - .5)*.84)/S; float b = hash12(k + 3.7), m = j == 0 ? .10 + 3.6*pow(h.z, 9.) : j == 1 ? .04 + .62*pow(h.z, 4.) : .17*h.z*h.z;
    o += mix(vec3(1., .84, .66), vec3(.72, .85, 1.), b)*(m*(.82 + .18*sin(uTime*(1.3 + 2.1*b) + b*40.))*exp(-dot(q, q)/(2.*sg*sg))); }
  return o*uStar.x*smoothstep(.010, .16, el); }
float gF = 0.; vec3 water(vec3 rd, vec4 g, vec2 uv){ vec3 V = -rd, P = uCamP + rd*g.w; vec2 m = g.xy; float s2 = max(g.z*.5 + uMicro, 1e-5), coc0 = uSDof*abs(1./uLens.y - 1./g.w), bl = smoothstep(3., 26., coc0); m *= 1. - bl; s2 = mix(s2, uSig, bl); float s1 = sqrt(s2); vec2 ax = normalize(V.xz + 1e-6); vec3 c = vec3(0.); float tw = 0.;
  for(int k=-2;k<=2;k++){ float xi = float(k)*.95; vec2 s = m + ax*xi*s1; vec3 n = normalize(vec3(-s.x, 1., -s.y)); float nv = dot(n, V); if(nv <= .0008) continue; float wt = exp(-.5*xi*xi)*nv/n.y; vec3 R = reflect(-V, n); R.y = abs(R.y); c += wt*mix(uDeep, skyM(R, 1.), fres(nv)); tw += wt; }
  vec3 N = normalize(vec3(-m.x, 1., -m.y)); if(dot(N, V) < .01) N = normalize(N + V*(.02 - dot(N, V))); vec3 R0 = reflect(-V, N); float F0 = fres(dot(N, V)); if(tw < 1e-4){ c = mix(uDeep, skyM(vec3(R0.x, abs(R0.y), R0.z), 1.), F0); tw = 1.; } c /= tw;
  float e0 = asin(clamp(R0.y, -1., 1.)), sd = 2.*s1 + .010; c += uBand.rgb*(uBand.w*F0*exp(-.5*sq(e0/sd))/(2.507*sd)); // alla ljus långt bort, som ett lysande band vid horisonten
  // ljusgatorna, med oskärpa om linsen är öppen
  float coc = coc0; if(coc < .7) c += textureLod(gS, uv, 0.).rgb; else { coc = min(coc, 90.); float l = max(log2(coc*.55), 0.); vec3 a = textureLod(gS, uv, l).rgb*.6; float w = .6; for(int i=0;i<10;i++){ float an = float(i)*2.39996, r = sqrt((float(i) + .7)/10.)*coc; a += textureLod(gS, uv + vec2(cos(an), sin(an))*r/uRes, l).rgb; w += 1.; } c += a/w*uLens.w; }
  #ifdef DAY
  { vec3 S = normalize(uSun + vec3(0., .004, 0.)), H = normalize(S + V); vec2 ds = -H.xz/H.y - m; float dl = dot(ds, ax), dt = dot(ds, vec2(-ax.y, ax.x)), iv = 1./max(V.y + max(S.y, 0.), .02), sl = s2 + 2e-5, st = s2 + sq(.006*iv); float p2 = exp(-.5*(dl*dl/sl + dt*dt/st))/(TAU*sqrt(sl*st)), H2 = H.y*H.y; float VH = dot(V, H);
    float gl = fres(VH)*p2/(4.*H2*H2*max(max(dot(N, V), V.y), .5*s1)); float fr = smoothstep(uFront*.70, uFront*1.7, g.w); c += uSunG*(uDisc < .004 ? 11.*pow(gl/46., .44) : min(gl, 46.))*fr*(1. - sat(textureLod(gS, uv, 0.).a)); } // gryningens första punkt får en smal gata med ljus kärna, solen en full
  #endif
  c += line(R0, 2.*s1 + .001, .05)*F0;
  #ifdef WORDS
  if(uOrd > 0.){ // orden i vågorna: nio strålar längs blickens lutningsfördelning. Suddet mellan dem tar texturens grövre nivåer hand om.
    float sg = max(s1*uSharp, .0010); vec3 a = vec3(0.); float w = 0.; gCur = uCurM.x*mix(1., smoothstep(10., 14., g.w), uCurM.y);
    for(int k=-4;k<=4;k++){ float xi = float(k)*.62; vec2 s = m + ax*xi*sg; vec3 n = normalize(vec3(-s.x, 1., -s.y)); float nv = dot(n, V); if(nv <= .001) continue; float wt = exp(-.5*xi*xi)*nv; vec3 R = reflect(-V, n); w += wt; if(R.z >= -.02) continue; float t; vec2 h = onPlane(P, R, uPanZ, t); float F = fres(nv);
      if(t > 0.){ float e = max(t*sg*.62, .6*g.w/uPx) + .004*t*0.; a += wt*F*words(h, min(e, .55)); }
      if(uPz.w > .001){ h = onPlane(P, R, uPz.x, t); if(t > 0.){ vec4 q = sheets(h, min(max(t*sg*.7, .6*g.w/uPx), .6)); a += wt*F*q.rgb*q.a; } } }
    c += a/max(w, 1e-4); gCur = 1.; }
  #endif
  float gl0 = min(uGlow.r*7., 1.), f = (1. - exp(-g.w*uFog*mix(2.6, .55, gl0)))*smoothstep(-.42, -.06, rd.y); f = mix(f, 1., exp(rd.y/.0075)*smoothstep(260., 1500., g.w)*gl0); f = max(f, uGlowN.z*exp(-.5*sq(rd.y/uGlowN.w))); vec3 hd = normalize(vec3(rd.x, .0016, rd.z)), hz = skyM(hd, 0.); if(g.w > 700.) hz = mix(hz, skyBase(normalize(vec3(rd.x, 0., rd.z))), smoothstep(700., 2400., g.w)); gF = f; return mix(c, hz, f); }
// dis i tio skal, glesare ju längre bort. Alla ljus i det lyser upp det underifrån.
vec3 mist(vec3 rd, float dist, vec3 col){ if(uMist.w <= .001) return col; vec3 acc = vec3(0.); float T = 1.;
  #ifdef DAY
  float g0 = acos(clamp(dot(rd, normalize(uSun)), -1., 1.)); vec3 sc = uSunC*(.050*exp(-g0/.10) + .016*exp(-g0/.35)), base = uMist.rgb*skyM(normalize(vec3(rd.x, .028, rd.z)), 3.); // på dagen har diset himlens färg i samma riktning
  #else
  const vec3 sc = vec3(0.); vec3 base = uMist.rgb;
  #endif
  float ta = 8.75, tk = mix(.35, .85, smoothstep(.003, -.014, rd.y)); for(int i=0;i<10;i++){ float tb = ta*1.75, ya = uCamP.y + rd.y*ta; if(ta > dist) break; float te = min(tb, dist), yb = uCamP.y + rd.y*te, tq = mix(ta, te, tk); if(min(ya, yb) > uMistW.w*(8. + .104*te)){ if(rd.y >= uMistW.w*.104) break; ta = tb; continue; } vec2 m = mistD(uCamP.xz + rd.xz*tq, tq); float a = 1. - exp(-m.x*uMist.w*.0098*mistI(ya, yb, te - ta, m.y)*smoothstep(4., 40., tq));
    acc += T*a*(base + sc + uMistW.rgb*(exp(-max(min(ya, yb), 0.)/(1.1 + .05*tq))*smoothstep(uLit*1.25, uLit*.45, tq))); T *= 1. - a; ta = tb; }
  return col*T + acc; }
void main(){ vec3 rd = normalize(ray(vUv)); vec4 g = texelFetch(gG, ivec2(gl_FragCoord.xy*uGs), 0); vec3 col; float dist = 1e5, dm = 1e5;
  if(g.w > 0.){ dist = g.w; col = water(rd, g, vUv); dm = max(dist, exp2(mix(log2(dist), 12., smoothstep(.10, 1., gF)))); } else { vec3 d = rd; d.y = max(d.y, 0.); col = skyF(normalize(d), 1.);
    if(uStar.x > .002) col += stars(normalize(d));
  }
  #ifdef WORDS
  { float t; vec2 h; vec4 q = vec4(0.); vec3 gl = vec3(0.); if(rd.z < -.05){ if(uPz.w > .001){ h = onPlane(uCamP, rd, uPz.x, t); if(t > 0. && t < dist){ q = sheets(h, .5*t/uPx); col = col*(1. - q.a) + q.rgb*q.a; gl = sheetGlow(h)*smoothstep(0., 60., dist - t)*(1. - q.a*q.a*q.a)*.62; } } col = mist(rd, dm, col) + gl; h = onPlane(uCamP, rd, uPanZ, t); if(uOrd > 0. && t > 0. && t < dist) col += words(h, .5*t/uPx); } else col = mist(rd, dm, col); }
  #else
  col = mist(rd, dm, col); // där vattnet har löst upp sig i himlen går blicken lika långt genom diset som ovanför. Annars syns en kant.
  #endif
  #ifdef DAY
  if(uBeam.x > .001){ vec3 S = normalize(uSun); float a = length(rd - S); // solen, eller gryningens första punkt: en skiva, och en mjuk slöja av ljus i linsen. Inga strålar.
    if(g.w <= 0. && a < uDisc*1.2 + 2./uPx){ float k = clouds(rd, 1.).a, dk = smoothstep(uDisc + .7/uPx, uDisc - .7/uPx, a), hy = sat((rd.y - S.y)/uDisc*.5 + .5); vec3 tint = mix(vec3(1., .60, .26), vec3(1., .92, .74), smoothstep(-.2, 1., hy + rd.y*14.)); col += uSunC*tint*(dk*(1. - k*.6)*uBeam.y*(.65 + .35*sqrt(max(1. - sq(a/uDisc), 0.)))); }
    float b = max(a - uDisc, 0.); col += uSunC*vec3(1., .86, .66)*(uBeam.x*(9.*exp(-b/.0042) + 3.2*exp(-b/.014)) + uBeam.z*(1.05*exp(-a/.050) + .20*exp(-a/.19))); }
  #endif
  col += line(rd, .75/uPx, .004);
  o = vec4(max(col, 0.), 1.); }`;

const PREMUL = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, depthTest: false, depthWrite: false };
const ADD = { ...PREMUL, blendDst: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };

// Tillståndet för en bildruta. Scenerna fyller i det de vill ändra.
export const LOOK = () => ({
  kind: 'ljus', amp: [0.8, 0.5, 0.35], swell: 0.1, puff: 0.7, fine: 0, ring: [0, 1, 0, 3], micro: 0.00002,
  sky: { a: null, b: null, side: 0.6 }, sun: [0, -8], sunC: [0, 0, 0], aur: [0, 0, 0], glow: [0, 0, 0, 0.03], cloud: [0, 0, 0], star: 0, disc: 0.0085, beam: [0, 20, 0], sunG: [0, 0, 0], front: 0,
  deep: [0.0006, 0.0014, 0.0022], fog: 0.0004, mist: [0.004, 0.007, 0.012, 0], mistW: [0, 0, 0, 0.7], lit: 1e9, band: [1, 0.55, 0.2, 0],
  lamps: 'all', ev: [0, 1, 2, 1e4], ut: [0, 0, 0, 0], mork: 0, warm: 1, cold: 0, coldC: [0.44, 0.71, 1.0], halo: [0.75, 1, 0.8], lens: [0, 10, 0, 1], amb: [0, 0, 0], sunB: [0, 0, 0], day: [-1, 0, 1, 1], pick: -9, streak: [240, 14],
  sub: 0, quads: [], cur: null, curM: 1, curN: 0, air: 0.006, near: 0, round: 0, sharp: 1, panZ: 0, papers: null, line: null,
});

export class Hav {
  constructor(ctx) { this.ctx = ctx; this.r = ctx.r; }
  async load() {
    const { ctx, r } = this, q = ctx.q.name, lay = (this.lay = await ctx.shared('ljushav:lyktor', () => layout()));
    this.sim = new OceanSim(r, { N: ctx.q.fft, wind: 3, fetch: 8e3, dir: -1.25, L: [97, 23, 5.3], chop: [1, 0.9, 0.7], seed: 9, spread: 0.6 });
    this.mom = hdrTarget(ctx.q.fft, ctx.q.fft, { wrap: THREE.RepeatWrapping, min: THREE.LinearMipmapLinearFilter, mips: true, count: 3 }); const an = Math.min(q === 'low' ? 2 : 8, r.capabilities.getMaxAnisotropy()); this.mom.textures.forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; });
    this.pMom = new Pass(/* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform sampler2D a, b, c;
      vec4 f(sampler2D t){ vec4 x = texelFetch(t, ivec2(gl_FragCoord.xy), 0); vec2 s = x.xy/max(1. + x.zw, vec2(.35)); return vec4(s, dot(s, s), 1.); } void main(){ o0 = f(a); o1 = f(b); o2 = f(c); }`, { a: V(null), b: V(null), c: V(null) }, { raw: true });
    // mjukt brus som går att lägga kant i kant, till dis, moln och kårar
    { const W = 512, H = 512, n = new Float32Array(W * H), rr = rng(77); for (const [cx, cy, a] of [[8, 8, 0.5], [16, 16, 0.26], [32, 32, 0.13], [64, 64, 0.07], [128, 128, 0.04]]) { const g = new Float32Array(cx * cy).map(() => rr()); const s = (t) => t * t * t * (t * (t * 6 - 15) + 10); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x / W) * cx, v = (y / H) * cy, i = Math.floor(u), j = Math.floor(v), fx = s(u - i), fy = s(v - j), A = (p, w) => g[(w % cy) * cx + (p % cx)]; n[y * W + x] += a * ((A(i, j) * (1 - fx) + A(i + 1, j) * fx) * (1 - fy) + (A(i, j + 1) * (1 - fx) + A(i + 1, j + 1) * fx) * fy); } }
      const d = new Uint8Array(W * H); for (let i = 0; i < d.length; i++) d[i] = Math.round(255 * Math.min(1, Math.max(0, (n[i] - 0.5) * 1.55 + 0.5))); this.noise = new THREE.DataTexture(d, W, H, THREE.RedFormat, THREE.UnsignedByteType); Object.assign(this.noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true }); }
    this.gradD = new Uint16Array(128 * 2 * 4); this.grad = new THREE.DataTexture(this.gradD, 128, 2, THREE.RGBAFormat, THREE.HalfFloatType); Object.assign(this.grad, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.sky = hdrTarget(q === 'low' ? 512 : 1024, q === 'low' ? 128 : 256, { wrap: THREE.ClampToEdgeWrapping, min: THREE.LinearMipmapLinearFilter, mips: true }); this.sky.texture.wrapS = THREE.RepeatWrapping;
    const s = this.sim, M3 = new THREE.Matrix3(), four = (n) => Array.from({ length: n }, () => v4());
    const u = this.u = {
      uRes: V(new THREE.Vector2()), uGR: V(new THREE.Vector2()), uProj: V(v4()), uCam: V(M3), uCamP: V(v3()), uPx: V(1), uTime: V(0), uSub: V(0), uGs: V(1), gG: V(null), gS: V(null), uJit: V(0),
      d0: V(s.c[0].out.textures[0]), d1: V(s.c[1].out.textures[0]), d2: V(s.c[2].out.textures[0]), m0: V(this.mom.textures[0]), m1: V(this.mom.textures[1]), m2: V(this.mom.textures[2]), uL: V(v3(...s.L)), uTexN: V(s.N), uSwell: V(0.1), uRing: V(v4()), uPuff: V(new THREE.Vector2(0.7, 0)), uMicro: V(2e-5),
      uFan: V(v4()), uCell: V(new THREE.Vector2()), uGrad: V(this.grad), uNoise: V(this.noise), uSky: V(this.sky.texture), uSun: V(v3(0, 0, -1)), uSunC: V(v3()), uAur: V(v4()), uGlow: V(v4()), uGlowN: V(v4(0, 1, 0, 1)), uGlowM: V(new THREE.Vector2(1, 0.02)), uCloud: V(v3()), uStar: V(v4()), uDisc: V(0.0085), uBeam: V(v3()), uLit: V(1e9), uSunG: V(v3()), uFront: V(0),
      uDeep: V(v3()), uFog: V(0.0004), uMist: V(v4()), uMistW: V(v4()), uBand: V(v4()), uLineP: V(v4()), uLineC: V(v3(0.62, 0.8, 1)),
      uEv: V(v4()), uUt: V(v4()), uLamp: V(v4()), uColdC: V(v3()), uDayN: V(v4()), uPick: V(-9), uHand: V(-9), uStk: V(v4()), uLens: V(v4()), uSDof: V(0), uSig: V(0.002), uHalo: V(v4()), uLead: V(v4()), uMirror: V(0), uAmb: V(v3()), uSunB: V(v3()), uSunD: V(v3(0, 0, -1)), uDayP: V(0),
      uAtlas: V(null), uPap: V(null), uQr: V(four(NQ)), uQu: V(four(NQ)), uQc: V(four(NQ)), uQv: V(four(NQ)), uCur: V(v4()), uCurC: V(v4()), uAir: V(v3(0.006, 0, 0)), uCurM: V(new THREE.Vector2(1, 0)), uSharp: V(1), uOrd: V(0), uPp: V(four(6)), uPz: V(v4()), uPc: V(v3()), uPanZ: V(0),
    };
    const mk = (vs, fs, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: vs, fragmentShader: `precision highp float; precision highp sampler2D; ${fs}`, ...o });
    // vattnets rutnät: en solfjäder framför kameran, tätt nära och glest långt bort
    const [nc, nr] = { ultra: [420, 900], high: [280, 600], med: [190, 400], low: [110, 240] }[q] || [280, 600]; this.nc = nc; this.nr = nr;
    { const p = new Float32Array((nc + 1) * (nr + 1) * 3), ix = new Uint32Array(nc * nr * 6); let k = 0; for (let j = 0; j <= nr; j++) for (let i = 0; i <= nc; i++) { const o = (j * (nc + 1) + i) * 3; p[o] = ((i + (j % 2 ? 0.5 : 0)) / nc) * 2 - 1; p[o + 1] = j / nr; } for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) { const a = j * (nc + 1) + i, b = a + 1, c = a + nc + 1, d = c + 1; ix[k++] = a; ix[k++] = b; ix[k++] = c; ix[k++] = b; ix[k++] = d; ix[k++] = c; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); this.gWater = g; }
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; const sc = new THREE.Scene(); sc.matrixWorldAutoUpdate = false; sc.add(o); return [sc, o]; };
    [this.sG] = mesh(this.gWater, mk(G_VS, G_FS, { side: THREE.DoubleSide, blending: THREE.NoBlending }));
    // ett ljus = åtta tal: x, z, frö, tändtal | ton, styrka, storlek, nummer. AI:ns ljus har nummer −1 och ligger i origo.
    const r2 = rng(5), A = new Float32Array((N + 1) * 4), B = new Float32Array((N + 1) * 4); for (let i = 0; i <= N; i++) { const k = i - 1; const a = r2(), b = r2(), c = r2(), d = r2(); if (!i) { A.set([0, 0, 0.5, 0], 0); B.set([0, 1, 1, -1], 0); continue; } const first = k < 12; A.set([lay.X[k], lay.Z[k], a, lay.S[k]], i * 4); B.set([first ? 0.55 + 0.35 * b : Math.pow(b, 0.9), first ? 1 : 0.62 + 0.62 * c * c + 0.14 * d, first ? 1 : 0.86 + 0.26 * d, k], i * 4); }
    const inst = (order, n = order.length) => { const g = new THREE.InstancedBufferGeometry(); g.ord = order; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(order.length * 4), b = new Float32Array(order.length * 4); order.forEach((j, i) => { a.set(A.subarray(j * 4, j * 4 + 4), i * 4); b.set(B.subarray(j * 4, j * 4 + 4), i * 4); }); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n; return g; };
    // ritas bakifrån och fram: fyra färdiga ordningar, en per väderstreck som kameran tittar åt
    const all = Array.from({ length: N + 1 }, (_, i) => i), by = (f) => all.slice().sort((a, b) => f(a) - f(b)); const X = (i) => A[i * 4], Z = (i) => A[i * 4 + 1];
    this.gL = { back: inst(by(Z)), front: inst(by((i) => -Z(i))), right: inst(by((i) => -X(i))), left: inst(by(X)), one: inst([0]) }; this.nearN = lay.near(300) + 1; this.gS = inst(all.slice(0, this.nearN)); this.A = A; this.B = B;
    this.mL = mk(L_VS, L_FS, PREMUL); [this.sL, this.oL] = mesh(this.gL.back, this.mL); [this.sS, this.oS] = mesh(this.gS, mk(S_VS, S_FS, ADD));
    // allt som hamnar i bilden ritas i ett enda anrop, så att MSAA-ytan löses upp en gång: himmel och vatten, de speglade lyktorna, lyktorna
    const med = (g, m, o) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; this.sL.add(x); return x; }, tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.oM = med(this.gL.back, mk(L_VS, L_FS, { ...PREMUL, uniforms: { ...u, uMirror: V(0) } }), -1); this.oB = med(tri, this.mL, -2);
    this.pSky = {}; this.pBg = {}; for (const [k, d] of [['ord', { WORDS: 1 }], ['ljus', {}], ['igen', { WORDS: 1, DAY: 1 }]]) { this.pBg[k] = new Pass(BG_FS, u, { defines: d }); if (k !== 'ord') this.pSky[k] = new Pass(`uniform float uTime; ${SKY} void main(){ float az = (vUv.x - .5)*TAU, el = sq(vUv.y)*PI*.5; vec3 d = vec3(sin(az)*cos(el), sin(el), -cos(az)*cos(el)); o = vec4(skyF(d, 0.), 1.); }`, { ...u }, { defines: d }); } this.pSky.ord = this.pSky.ljus;
  }
  // ordningarna går bakifrån och fram, så de lyktor som ligger bakom kameran är de sista i raden: de ritas inte alls
  _framfor(g, lamps, M, fwd) {
    if (lamps !== 'all') return; const v = Math.atan2(Math.min(Math.abs(fwd[0]), Math.abs(fwd[1])), Math.max(Math.abs(fwd[0]), Math.abs(fwd[1]))), i = Math.abs(fwd[1]) >= Math.abs(fwd[0]) ? 1 : 0, dir = fwd[i] < 0 ? 1 : -1, n = g.ord.length; if (v + this.brett > 1.45) { g.instanceCount = n; return; }
    const lim = dir * M[i ? 14 : 12] + 5; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (dir * this.A[g.ord[m] * 4 + i] < lim) lo = m + 1; else hi = m; } g.instanceCount = lo;
  }
  size() {
    const c = this.ctx.core, k = { ultra: 1, high: 1, med: 0.75, low: 0.6 }[this.ctx.q.name] ?? 1, w = Math.max(2, Math.round(c.w * k)), h = Math.max(2, Math.round(c.h * k)); this.u.uRes.value.set(c.w, c.h);
    if (this.G && this.G.width === w && this.G.height === h) return; this.G?.dispose(); this.S?.dispose();
    this.G = hdrTarget(w, h, { depth: true, min: THREE.NearestFilter, mag: THREE.NearestFilter }); this.S = hdrTarget(w, h, { min: THREE.LinearMipmapLinearFilter, mips: true }); this.fresh = 1; this.u.gG.value = this.G.texture; this.u.gS.value = this.S.texture; this.u.uGR.value.set(w, h); this.u.uGs.value = w / c.w;
  }
  gradient(sky) { // färgstopp vid 0, 1.5, 5, 13, 32 och 90 graders höjd. Kubiskt mellan dem, så att inga band syns.
    const E = [0, 1.5, 5, 13, 32, 90].map((e) => Math.sqrt(e / 90)), d = this.gradD, h = THREE.DataUtils.toHalfFloat, n = E.length; for (const [row, S] of [[0, sky.a], [1, sky.b || sky.a]]) for (let i = 0; i < 128; i++) { const x = i / 127; let k = 0; while (k < n - 2 && x > E[k + 1]) k++; const t = (x - E[k]) / (E[k + 1] - E[k]);
      for (let c = 0; c < 3; c++) { const L = (j) => Math.log(Math.max(S[Math.min(n - 1, Math.max(0, j))][c], 1e-6)), dx = (j) => { if (j <= 0) return (L(1) - L(0)) / (E[1] - E[0]); if (j >= n - 1) return 0; const a = (L(j) - L(j - 1)) / (E[j] - E[j - 1]), b = (L(j + 1) - L(j)) / (E[j + 1] - E[j]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }; const H = E[k + 1] - E[k], t2 = t * t, t3 = t2 * t; d[(row * 128 + i) * 4 + c] = h(Math.exp((2 * t3 - 3 * t2 + 1) * L(k) + (t3 - 2 * t2 + t) * H * dx(k) + (-2 * t3 + 3 * t2) * L(k + 1) + (t3 - t2) * H * dx(k + 1))); } d[(row * 128 + i) * 4 + 3] = 15360; }
    this.grad.needsUpdate = true;
  }
  draw(rt, cam, s, w, f = {}) {
    const { r, u, ctx } = this, core = ctx.core; this.size(); const P = cam.projectionMatrix.elements, M = cam.matrixWorld.elements;
    u.uProj.value.set(P[0], P[5], P[8], P[9]); u.uCam.value.set(M[0], M[4], M[8], M[1], M[5], M[9], M[2], M[6], M[10]); u.uCamP.value.set(M[12], M[13], M[14]); u.uPx.value = (P[5] * core.h) / 2; u.uTime.value = w; u.uSub.value = s.sub; u.uJit.value = f.jit || 0;
    u.uSwell.value = s.swell; u.uRing.value.set(...s.ring); u.uPuff.value.set(s.puff, s.fine); u.uMicro.value = s.micro;
    const [az, el] = s.sun.map((x) => (x * Math.PI) / 180); u.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); u.uSunC.value.set(...s.sunC); u.uAur.value.set(...s.aur, s.sky.side); u.uGlow.value.set(...s.glow); u.uCloud.value.set(...s.cloud); u.uStar.value.set(s.star, 0, 0, 0); u.uDisc.value = s.disc; u.uBeam.value.set(...s.beam); u.uSunG.value.set(...s.sunG); u.uFront.value = s.front;
    u.uDeep.value.set(...s.deep); u.uFog.value = s.fog; u.uLit.value = s.lit; u.uMist.value.set(...s.mist); u.uMistW.value.set(...s.mistW); u.uBand.value.set(...s.band);
    u.uEv.value.set(...s.ev); u.uUt.value.set(...s.ut); u.uLamp.value.set(s.warm, s.cold, s.mork, 0); u.uColdC.value.set(...s.coldC); u.uDayN.value.set(...s.day); u.uPick.value = s.pick; const px = core.h / 1080; u.uLens.value.set(s.lens[0] * px, s.lens[1], s.lens[2] * px, s.lens[3]); u.uSDof.value = s.lens[0] * px; u.uHalo.value.set(s.halo[0], s.halo[1], s.halo[2], s.amb[1] > 0.02 || s.mork > 0 ? 1 : 0); u.uAmb.value.set(...s.amb); u.uSunB.value.set(...s.sunB); u.uSunD.value.copy(u.uSun.value);
    { const ci = u.uSDof.value / s.lens[1] / u.uPx.value, g = 0.3 * s.glow[3], b = Math.hypot(g, 0.55 * ci), z = Math.min(1, Math.max(0, (ci * core.h - 1.5) / 12)); u.uGlowN.value.set((1.8 * g * (1 - 0.5 * z)) / b, b, z, Math.max(1e-4, 0.5 * ci)); const b2 = Math.hypot(s.glow[3], 0.55 * ci); u.uGlowM.value.set((s.glow[3] / b2) * (1 - 0.3 * z), b2); } // horisontens ljusa kant blir oskarp när linsen är öppen
    for (let i = 0; i < NQ; i++) { const q = s.quads[i]; u.uQc.value[i].set(0, 0, 0, 0); if (!q || q.a <= 0.001) continue; u.uQr.value[i].set(...q.rect); u.uQu.value[i].set(...q.uv); u.uQc.value[i].set(...q.c, q.a); u.uQv.value[i].set(q.edge ?? 1e4, q.hot ?? 0, q.glow ?? 0.010, q.from ?? -1e4); }
    u.uPanZ.value = s.panZ; u.uAir.value.set(s.air, s.near, s.round); u.uCurM.value.set(s.curM, s.curN); u.uSharp.value = s.sharp; if (s.cur) { u.uCur.value.set(...s.cur.box); u.uCurC.value.set(...s.cur.c, s.cur.a); } else u.uCurC.value.w = 0;
    u.uOrd.value = s.papers || (s.cur && s.cur.a > 0.001) || s.quads.some((q) => q.a > 0.001) ? 1 : 0; if (s.papers) { s.papers.p.forEach((p, i) => u.uPp.value[i].set(...p)); u.uPz.value.set(s.papers.z, s.papers.w, s.papers.h, s.papers.a); u.uPc.value.set(...s.papers.c); } else u.uPz.value.w = 0;
    if (s.lead) u.uLead.value.set(...s.lead); else u.uLead.value.z = 0;
    if (s.line) { u.uLineP.value.set(s.line.head, Math.max(s.line.th, 0.6 / u.uPx.value), s.line.el, s.line.a); u.uLineC.value.set(...s.line.c); } else u.uLineP.value.w = 0;
    this.sim.amp[0] = s.amp[0]; this.sim.amp[1] = s.amp[1]; this.sim.amp[2] = s.amp[2]; this.sim.update(w + 400);
    const prev = r.getRenderTarget(), ac = r.autoClear; { const p = this.pMom.u; ['a', 'b', 'c'].forEach((k, i) => { p[k].value = this.sim.c[i].out.textures[1]; }); this.pMom.render(r, this.mom); }
    this.gradient(s.sky); this.pSky[s.kind].render(r, this.sky);
    // solfjäderns bredd och närmaste kant ur bildens hörn
    { const c = new THREE.Vector3(), yaw = Math.atan2(-M[8], M[10]); let half = 0, low = 0; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { c.set(((x + P[8]) / P[0]), ((y + P[9]) / P[5]), -1).applyMatrix3(u.uCam.value); let a = Math.atan2(c.x, -c.z) - yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); half = Math.max(half, Math.abs(a)); low = Math.max(low, Math.atan2(-c.y, Math.hypot(c.x, c.z))); }
      this.brett = half; const full = low > 1.2 || half > 2; const h = full ? Math.PI : Math.min(Math.PI, half * 1.06 + 0.1), H = Math.max(0.15, M[13]), r0 = Math.max(0.03, full ? 0.03 * H : (Math.max(0.12, H - 0.45) / Math.tan(low + 0.03)) * 0.55), g = 5e4 / r0; u.uFan.value.set(yaw, h, r0, g); u.uCell.value.set(Math.log(g) / this.nr, (2 * h) / this.nc); }
    r.autoClear = true; r.setClearColor(0, 0); r.setRenderTarget(this.G); r.clear(); r.render(this.sG, cam);
    const fwd = [-M[8], -M[10]]; this.oL.geometry = s.lamps === 'one' ? this.gL.one : Math.abs(fwd[1]) >= Math.abs(fwd[0]) ? (fwd[1] < 0 ? this.gL.back : this.gL.front) : fwd[0] > 0 ? this.gL.right : this.gL.left; this._framfor(this.oL.geometry, s.lamps, M, fwd); this.oS.geometry = s.lamps === 'one' ? this.gL.one : s.far ? this.oL.geometry : this.gS;
    let sg = 0.02; { const a = s.amp; sg = Math.sqrt((0.0352 * a[0]) ** 2 + (0.08 * a[1]) ** 2 + (0.123 * a[2] * (1 + 0.35 * s.puff)) ** 2) + s.swell * 0.03; } u.uStk.value.set(s.streak[0], Math.max(sg, 0.018), s.streak[1], s.micro); u.uSig.value = sg * sg * 0.5;
    this.S.texture.generateMipmaps = this.fresh || s.lens[0] > 0.5; this.fresh = 0; r.setRenderTarget(this.S); r.clear(); if (s.lamps) r.render(this.sS, cam);
    this.oB.material = this.pBg[s.kind].mat; this.oL.visible = !!s.lamps; this.oM.visible = !!s.lamps && s.mirror > 0.002; this.oM.geometry = this.oL.geometry; this.oM.material.uniforms.uMirror.value = 1 + s.mirror; r.setRenderTarget(rt); r.render(this.sL, cam);
    r.autoClear = ac; r.setRenderTarget(prev);
  }
  dispose() { this.G?.dispose(); this.S?.dispose(); this.mom.dispose(); this.sky.dispose(); this.noise.dispose(); this.grad.dispose(); this.gWater.dispose(); this.gS.dispose(); Object.values(this.gL).forEach((g) => g.dispose()); this.sim.c.forEach((c) => { c.h0.dispose(); c.wv.dispose(); c.out.dispose(); }); this.sim.ping.dispose(); this.sim.pong.dispose(); [this.sG, this.sL, this.sS].forEach((x) => x.children[0].material.dispose()); this.oM.material.dispose(); this.oB.geometry.dispose(); [this.pMom, ...Object.values(this.pSky), ...Object.values(this.pBg), ...Object.values(this.sim)].forEach((x) => x instanceof Pass && x.dispose()); }
}
