// Måtten, ljuset och rummet i "vaxjo": en tom estrad, ett högt bord, ett glas öl och en flaska olja.
// Rummet finns bara som en funktion rum(punkt, riktning, oskärpa). Bakgrunden, glasets brytning och golvets spegling läser alla samma funktion,
// så det som syns genom ölet är det som verkligen står bakom. Origo ligger mitt i ölets yta, y uppåt, kameran kommer från +z. Meter.
import * as THREE from 'three';
import { Pass } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { rng, lerp, TAU } from '../engine/math.js';

export const V = (value) => ({ value });
export const G = {
  YT: -0.134, YR: 0.0095, YI: -0.118, RO: 0.0431, KO: 0.0941, RI: 0.0404, KI: 0.102,       // glaset: bord, kant, innerbotten, radier vid ölets yta och lutning
  GOLV: -1.234, ZV: -4.7, BX: 0.13, BZ: -0.22, BR: 0.40,                                   // golv, ridå, bordets mitt och radie
  FX: 0.272, FZ: -0.44, FR: 0.039, FI: 0.0362, F0: -0.1235, F1: -0.004,                    // flaskan: läge, radier, oljans botten och fulla nivå
  SR: 0.0415,                                                                              // halva sidan på skummets karta
};
export const LAMPA = new THREE.Vector3(-1.62, 3.34, -2.53), SOL = LAMPA.clone().normalize();  // strålkastaren: snett bakom, till vänster
const KA = { x: -0.07, z: -0.07, s: 0.29 };                                                // kaustikens ruta på bordet
const n = (x) => Number(x).toFixed(6), v3 = (a) => `vec3(${a.map(n).join(', ')})`;
// ljusen vid ridåns fot: läge i x, bredd, styrka, färg (0 orange, 1 blå)
const LYS = [[-3.55, 1.0, 1.0, 0], [-2.25, 0.9, 0.62, 0], [-0.62, 1.0, 0.75, 1], [1.05, 1.0, 1.0, 1], [2.75, 1.0, 1.05, 1], [4.55, 1.1, 1.0, 1]];

export const HUVUD = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;`;
export const RUM = /* glsl */`${COMMON}
const float ${Object.entries(G).map(([k, x]) => `${k} = ${n(x)}`).join(', ')}; const vec2 BC = vec2(BX, BZ), FC = vec2(FX, FZ);
const vec3 L = ${v3(SOL.toArray())}, LP = ${v3(LAMPA.toArray())}, ORA = vec3(1., .315, .040), BLA = vec3(.030, .150, 1.);
uniform float uW, uSp, uRu, uNiv, uFi; uniform vec3 uE, uFoc; uniform sampler2D uBord, uKau, uBr;
float osk(float z){ return min(abs(uFoc.x - 1./max(z, .004))*uFoc.y, 1.)*uFoc.z; }
vec3 dimpa(vec3 c, float z){ float m = mix(60., 1.25, smoothstep(.7, 4., osk(z))), l = max(c.r, max(c.g, c.b)); return l > m ? c*(m/l) : c; }
float mj(float x, float w){ return smoothstep(-w, w, x); }
float fres(float c, float e){ c = abs(c); float g = 1./(e*e) - 1. + c*c; if(g < 0.) return 1.; g = sqrt(g); float a = (g - c)/(g + c), b = (c*(g + c) - 1.)/(c*(g - c) + 1.); return .5*a*a*(1. + b*b); }   // e: brytningsindex på strålens sida delat med andra sidans
// ridån i tunga veck, belyst nerifrån. x i meter, h höjd över golvet, s oskärpa i meter
vec3 rida(float x, float h, float s){ if(h < 0. || uRu <= 0.) return vec3(0.); float a = x*17. + 1.9*sin(x*2.3 + .7) + 1.2*sin(x*6.1 + 1.9) + .25*sin(h*1.4 + x*3.), lu = cos(a), topp = .5 + .5*sin(a), vk = exp(-s*22.); vec3 c = vec3(0.);
  const vec4 LY[6] = vec4[6](${LYS.map((l) => `vec4(${l.map(n).join(', ')})`).join(', ')});
  for(int i = 0; i < 6; i++){ vec4 l = LY[i]; float dx = x - l.x, w0 = l.y*(.13 + .165*h), w = sqrt(w0*w0 + s*s), g = exp(-dx*dx/(w*w))*w0/w; if(g < .002) continue;
    float b = smoothstep(.02, .85, h)/(1. + pow(h/1.35, 2.4)), sk = mix(.50, mix(.10, 1., topp*topp)*sat(.62 - .45*lu*clamp(dx*2.6, -1., 1.)), vk); c += (l.w < .5 ? ORA*1.25 : BLA)*g*b*sk*l.z; }
  return c*uRu; }
// allt bortom bordet och golvet: ridån, den släckta duken framför den, mörkret i salen
vec3 bak(vec3 p, vec3 d, float s){ vec3 m = vec3(.0011, .0013, .0020)*uRu; if(d.z > -.03) return m; float t = (ZV - p.z)/d.z; vec3 q = p + d*t; float h = q.y - GOLV; vec3 c = rida(q.x, h, s*t + .002);
  c += (ORA*exp(-sq((q.x + 3.3)/1.7) - h*.55)*.060 + BLA*exp(-sq((q.x - 2.4)/2.6) - h*.45)*.070)*uRu*step(0., h);                          // dis nära lamporna
  float t2 = (ZV + .40 - p.z)/d.z; vec2 r = abs((p + d*t2).xy - vec2(2.62, 1.05)) - vec2(1.95, 1.22); float k = s*t2 + .004, du = mj(-r.x, k)*mj(-r.y, k); c = mix(c, vec3(.0035, .0044, .0072)*uRu, du);
  return c*smoothstep(-.03, -.12, d.z) + m; }
// strålkastarens kägla: 1 innanför, mjuk kant. p i rummet
float kagla(vec3 p, float w){ vec3 r = p - LP; float a = -dot(r, L), R = a*.098; float e = length(r + L*a); return mj(R - e, w*(.5 + a*.1))*mix(.24, 1.45, exp(-sq(e/(R*.60)))); }
// mjuk förstoring av en textur (kubisk, fyra prov): sneda ådror i träet får inga sågtänder. gKub: 1 bara när bordet självt ritas
float gKub = 0.; vec4 kub(sampler2D t, vec2 uv){ vec2 n = vec2(textureSize(t, 0)), x = uv*n - .5, f = fract(x), g = 1. - f, w0 = g*g*g/6., w1 = (4. - 6.*f*f + 3.*f*f*f)/6., w3 = f*f*f/6., g0 = w0 + w1, g1 = 1. - g0; x -= f; vec2 a = (x + w1/g0 - .5)/n, b = (x + w3/g1 + 1.5)/n; return g0.y*(g0.x*textureLod(t, a, 0.) + g1.x*textureLod(t, vec2(b.x, a.y), 0.)) + g1.y*(g0.x*textureLod(t, vec2(a.x, b.y), 0.) + g1.x*textureLod(t, b, 0.)); }
// glasets skugga på bordet: höljet av foten och kanten, kastat längs ljuset. Skarp vid foten, mjukare längre bort
float glasskugga(vec2 q, float s){ vec2 b = -L.xz/L.y*(YR - YT); float ra = Ro(YT), rb = Ro(YR), h = dot(b, b), u = dot(q, b)/h, d = ra - rb; vec2 e = vec2(abs(dot(q, vec2(b.y, -b.x)))/h, u), c = vec2(sqrt(h - d*d), d); float k = c.x*e.y - c.y*e.x, n = dot(e, e), a = k < 0. ? sqrt(h*n) - ra : k > c.x ? sqrt(h*(n + 1. - 2.*e.y)) - rb : dot(c, e) - ra; return mj(-a, .0002 + .013*max(u, 0.)*(YR - YT)/L.y + s); }
vec3 bordet(vec2 q, float s){ vec2 r = q - BC; float lo = s*2560.; vec4 tr = textureLod(uBord, r/(2.*BR) + .5, log2(max(lo, 1.))); if(gKub > .5 && lo < 1.) tr = mix(kub(uBord, r/(2.*BR) + .5), tr, smoothstep(.55, 1., lo)); vec3 a = tr.rgb*tr.rgb; vec2 k = (q - vec2(${n(KA.x)}, ${n(KA.z)}))/${n(KA.s)}; vec3 l = textureLod(uKau, k, log2(max(s*1100., 1.))).rgb + 1. - glasskugga(q, s);
  vec2 f = q - FC, ax = -L.xz/L.y; float hm = .205, u = clamp(dot(f, ax)/dot(ax, ax), 0., hm), e = length(f - ax*u), br = mix(FR, .014, smoothstep(.148, .172, u)), w = .002 + u*.022 + s, sk = mj(br - e, w); float ol = mj((uNiv - YT) - u, .004 + s); l *= mix(vec3(1.), mix(vec3(.80, .62, .40)*.75, vec3(.012), ol), sk);   // flaskans skugga: svart där oljan står, brun där den runnit undan
  float ao = 1. - .55*exp(-max(length(q) - Ro(YT), 0.)/.006)*step(Ro(YT), length(q)) - .6*exp(-max(e - .0385, 0.)/.008)*step(u, .001);
  return a*(uE*uSp*L.y*l*kagla(vec3(q.x, YT, q.y), .15) + (ORA*.028 + BLA*.022 + vec3(.004))*uRu*ao); }
vec3 golvet(vec3 q, vec3 d, float s){ vec2 b = textureLod(uBr, q.xz*.21, 0.).rg, b2 = textureLod(uBr, q.zx*.63 + .3, 1.).ba; float sm = s + .012 + .045*b.r*b.r;
  vec3 v = q + L*((YT - GOLV)/L.y); float sk = mj(length(v.xz - BC) - BR, .035); vec2 fo = q.xz - BC, ax = -L.xz/L.y; float u = clamp(dot(fo, ax)/dot(ax, ax), 0., 1.1); sk *= mj(length(fo - ax*u) - .030, .006 + u*.02);
  vec3 c = vec3(.034, .032, .031)*(.55 + .9*b.r + .35*smoothstep(.62, .9, b2.r))*(uE*uSp*L.y*kagla(q, .13)*sk + rida(q.x, .7, 1.3)*exp(-(q.z - ZV)*.75)*1.6);
  vec3 r = vec3(d.x, abs(d.y), d.z); float F = .05 + .95*pow(1. - r.y, 5.); vec3 sp = bak(q, r, sm); float tt = (YT - .036 - GOLV)/max(r.y, 1e-4); vec2 vv = (q + r*tt).xz - BC; float oc = mj(BR - length(vv), .004 + sm*tt);
  float hl = length(r.xz); vec2 dn = r.xz/hl; float pe = abs(fo.x*dn.y - fo.y*dn.x), al = -dot(fo, dn), hy = r.y/hl*al; if(al > 0. && hy < 1.09) oc = max(oc, mj(.032 - pe, .003 + sm*al)); if(al > 0. && hy < .03 + .02*al) oc = max(oc, mj(.23 - pe, .01 + sm*al)*smoothstep(.05, .02, hy));
  return c + sp*(1. - oc)*F*(.75 + .5*b.g); }
vec3 rum(vec3 p, vec3 d, float s){ if(d.y < -1e-4){ float t = (YT - p.y)/d.y, m = 0.; vec3 c = vec3(0.); if(t > 0.){ vec2 q = (p + d*t).xz; m = mj(BR - length(q - BC), s*t + .0006); if(m > .002) c = bordet(q, s*t + .0002); if(m > .998) return c; }
    t = (GOLV - p.y)/d.y; vec3 q = p + d*t; return mix(q.z > ZV ? golvet(q, d, s) : bak(p, d, s), c, m); } return bak(p, d, s); }
`.replace('float mj(', 'float Ro(float y){ return RO + KO*y; } float Ri(float y){ return RI + KI*y; }\nfloat mj(');

// Glasets koniska väggar och strålens väg genom ölet
export const OLET = /* glsl */`${HASH}
uniform vec3 uSig, uSpr; uniform sampler2D uSk; uniform float uBub, uJit, uGlod, uBs; uniform vec4 uO, uLa[3]; uniform float uOR;
const float N1 = 1.34, N2 = 1.52;
// närmaste skärning framåt med konen r(y) = a + b*y
float kon(vec3 o, vec3 d, float a, float b){ float r = a + b*o.y, A = d.x*d.x + d.z*d.z - b*b*d.y*d.y, B = o.x*d.x + o.z*d.z - b*d.y*r, C = o.x*o.x + o.z*o.z - r*r, D = B*B - A*C; if(D < 0.) return 1e5; D = sqrt(D); if(abs(A) < 1e-6) A = 1e-6; float t1 = (-B - D)/A, t2 = (-B + D)/A, lo = min(t1, t2), hi = max(t1, t2); return lo > 9e-6 ? lo : hi > 9e-6 ? hi : 1e5; }
vec3 konN(vec3 p, float b){ vec2 r = normalize(p.xz); return normalize(vec3(r.x, -b, r.y)); }
// skummets tjocklek i meter: krans, flak, och kransen kring ön. uO: öns mitt (x, z), hur högt den stigit, hur mycket flak som är kvar där
uniform float uHuv; float gPx = 0., gBr = .5;                     // gBr: brus 0..1 per bildpunkt, sätts av den som ritar öl
float hatt(vec2 q, float br){ return uHuv <= 0. ? -1. : mix(-.0046, .0088 + .0112*sqrt(max(0., 1. - pow(dot(q, q)/(RI*RI), 3.))), uHuv) + (br - .45)*(.0052*(1.15 - uHuv) + .0016*uHuv); }
float skumF(vec2 q, float lod){ vec4 t = textureLod(uSk, q/(2.*SR) + .5, lod); return t.r + t.g*uO.w; }                       // det som ritas som yta: kransen kring ön är ett eget nät
float skumT(vec2 q, float lod){ vec4 t = textureLod(uSk, q/(2.*SR) + .5, lod); float h = max(t.r + t.g*uO.w, hatt(q, t.b)); if(uO.z > .001){ vec2 e = (q - uO.xy)/vec2(1., .74); float d = length(e), a = atan(e.y, e.x), R = uOR*(1. + .10*sin(a*3. + 1.) + .06*sin(a*7.)); h = max(h, .0011*uO.z*smoothstep(.10, .30, abs(a - 1.36))*exp(-sq((d - R)/.0019))*(.35 + 1.3*t.b)); } return h; }
// ljuset i vätskan: strålkastaren uppifrån mellan flaken, och genom väggen, där glaset är en lins som drar ihop ljuset till en kil på andra sidan. Sist skenet från lyktorna
const vec3 LB = normalize(vec3(L.x/N1, sqrt(1. - (1. - L.y*L.y)/(N1*N1)), L.z/N1)); const vec2 LH = L.xz/length(L.xz), LS = vec2(sqrt(1. - L.y*L.y/(N1*N1)), L.y/N1);
vec3 sprid(vec3 p, vec3 d, float t, float j){ vec3 s = vec3(0.); int K = gPx > .0002 ? 9 : 5; float dt = t/float(K); for(int k = 0; k < K; k++){ float a = dt*(float(k) + j); vec3 x = p + d*a; float ts = max(-x.y/LB.y, 0.); vec2 e = (x + LB*ts).xz; float r = length(e), inn = mj(RI - .0015 - r, .0025), f = skumT(e, 4.2); vec3 li = exp(-uSig*ts)*inn*(1.10*exp(-f*900.) + .16);
    float R = Ri(x.y), u = -dot(x.xz, LH)/R, b = abs(dot(x.xz, vec2(-LH.y, LH.x)))/R, ds = (u + sqrt(max(1. - b*b, 0.)))*R/LS.x, w = mix(1., .36, sq(sat(u*.5 + .5))); li += exp(-uSig*ds)*smoothstep(w*1.12, w*.45, b)/w*.95*smoothstep(.004, -.006, x.y + ds*LS.y); li *= uE*uSp;
    for(int i = 0; i < 3; i++){ vec3 v = uLa[i].xyz - x; float q = dot(v, v); li += vec3(1., .50, .16)*uLa[i].w*exp(-uSig*sqrt(q)*.8)/(q + 6e-5); }
    s += exp(-uSig*a)*li; } return s*dt*uSpr; }
// pärlband: lodräta strängar av bubblor. Närmaste punkt mellan strålen och strängen, sedan klotet. h: normalen, utom när ingen träffas (returnerar 1e5)
const int NS = 26;
float parlor(vec3 p, vec3 d, float tm, out vec3 h, out float st){ float b = 1e5; h = vec3(0.); st = 0.; if(gPx > .0006) return b; float bu = uBub + (gBr - .5)*uBs;   // uBs: delbildens längd i filmkvalitet, så att åtta kopior blir ett streck
    float dd = max(dot(d.xz, d.xz), 1e-5); for(int i = 0; i < NS; i++){ float fi = float(i); vec3 r = hash31(fi*7.13 + 2.7); float an = r.x*TAU + fi*2.4, ra = (i % 3 == 0 ? .97 : sqrt(r.y)*.9)*Ri(YI + r.z*.05), y0 = YI + (i % 3 == 0 ? r.z*.075 : .0005); vec2 c = ra*vec2(cos(an), sin(an)); if(i % 3 == 0) c *= Ri(0.)/Ri(y0)*.985;
    vec2 cc = c - p.xz; float ta = dot(cc, d.xz)/dd; if(ta < 0. || ta > tm) continue; vec2 e = cc - d.xz*ta; if(dot(e, e) > 1.4e-6) continue; float y = p.y + d.y*ta - y0; if(y < 0.) continue;
    float v0 = .022 + .02*r.y, ac = .055 + .05*r.x, fr = 8. + 16.*r.z*r.z, ag = (sqrt(v0*v0 + 2.*ac*y) - v0)/ac, ph = bu*fr + r.x*9., k = floor(ag*fr - fract(ph) + .5); ag = (k + fract(ph))/fr; if(ag < 0.) continue; float yy = y0 + v0*ag + .5*ac*ag*ag, R = .00015 + .00034*sqrt(ag)*(.7 + .6*r.y); if(yy > -.0002) continue;
    vec3 m = vec3(c.x + sin(yy*190. + fi)*.00022, yy, c.y + cos(yy*150. + fi*2.)*.00022) - p; float bq = dot(m, d), cq = dot(m, m) - R*R, D = bq*bq - cq; if(D < 0.) continue; float t = bq - sqrt(D); if(t > 0. && t < min(tm, b)){ b = t; h = normalize(d*t - m); st = R; } } return b; }
float gKo = 1., gSi = 0.;                                       // gSi: 1 när glaset ses från sidan. Då är ölet mörkast under skummet och ljusast nere åt höger, bort från lampan
float bred(vec3 o){ vec2 e = -normalize(cameraPosition.xz + 1e-6); return abs(o.x*e.y - o.z*e.x)/max(dot(o.xz, e), .05); }                              // hur långt åt sidan strålen lämnar glaset, sett från kameran
vec3 kort(vec3 o, vec3 p){ float si = mix(1., mix(1.30, .30, smoothstep(YI*.95, -.002, p.y))*(1. - .45*dot(p.xz, LH)/Ri(p.y)), gSi); return uE*uSp*mix(vec3(.34, .20, .06), vec3(.80, .42, .10), gSi)*gKo*si*(.30 + .70*smoothstep(-.95, .05, o.y))*(.55 + .45*smoothstep(.75, -.75, o.x))*smoothstep(1., .1, o.y)*mix(1., 1.15*smoothstep(.95, .30, bred(o)), gSi); }
// det som syns inifrån ölet åt hållet d från punkten p
vec3 olet(vec3 p, vec3 d, float j){ vec3 c = vec3(0.), T = vec3(1.); for(int i = 0; i < 5; i++){ float tk = kon(p, d, RI, KI), tb = d.y < 0. ? (YI - p.y)/d.y : 1e5, ty = d.y > 0. ? -p.y/d.y : 1e5, t = min(tk, min(tb, ty));
    if(i < 2){ vec3 h; float R, bt = parlor(p, d, t, h, R); if(bt < 1e4){ float ci = -dot(d, h), ring = smoothstep(.76, .60, ci); vec3 r = reflect(d, h); vec3 lj = uE*uSp*exp(-uSig*(-(p.y + d.y*bt) + .004)); float g = pow(max(dot(r, LB), 0.), 12.)*2.2; vec3 bc = lj*(vec3(.80, .52, .20)*(.20 + .55*sat(r.y))*ring + vec3(1., .84, .55)*g*step(.05, ring + .3)); c += T*(sprid(p, d, bt, j) + exp(-uSig*bt)*bc); T *= 1. - ring*.85; } }
    c += T*sprid(p, d, t, j); T *= exp(-uSig*t); p += d*t; if(luma(T) < .004) break;
    if(t == ty){ float f = smoothstep(.0001, .0010, skumT(p.xz, 2.5)); c += T*f*uE*uSp*vec3(.62, .50, .33)*.30*(i > 1 ? 1. - gSi : 1.); T *= 1. - f; vec3 o = refract(d, vec3(0., -1., 0.), N1); if(dot(o, o) < .01){ d.y = -d.y; p.y = -1e-6; if(f > .98) break; continue; } c += T*bak(p, o, .02)*(1. - fres(d.y, N1)); break; }
    if(t == tb){ vec3 g = refract(d, vec3(0., 1., 0.), N1/N2); vec2 q = p.xz + g.xz/(-g.y)*(YI - YT); float r = length(q); c += T*uE*uSp*mix(vec3(.08, .05, .02), vec3(.30, .21, .10), gSi)*gKo*smoothstep(1.05, .2, r/Ro(YT)); float ut = smoothstep(.90, 1.12, r/Ro(YT)), led = i > 0 ? .016*gSi : 0.; vec3 un = vec3(0.); if(ut < 1.) un += bordet(q, max(.0012, gPx) + led)*.92*(1. - ut); if(ut > 0.) un += rum(p, d, .02 + led*3.)*ut; c += T*un*(i > 0 ? mix(1., .62, gSi) : 1.); break; }   // led: ljus som gått längs väggen är blandat
    vec3 m = konN(p, KI), o = refract(d, -m, N1); if(dot(o, o) < .01){ d = reflect(d, m); T *= .985; p -= m*2e-6; continue; } float F = fres(dot(d, m), N1); c += T*(1. - F)*(rum(p + o*.004, o, .006)*mix(.96, mix(.96, .45, smoothstep(.3, .9, bred(o))), gSi) + kort(o, p)); T *= F; if(F < .10) break; d = reflect(d, m); p -= m*2e-6; }
  return c; }
`;

export function ljusU() {
  return { uW: V(0), uSp: V(1), uRu: V(1), uNiv: V(G.F1), uFi: V(0), uE: V(new THREE.Vector3(2.5, 2.16, 1.70)), uFoc: V(new THREE.Vector3(1, 0, 0)), uBord: V(null), uKau: V(null), uBr: V(null),
    uSig: V(new THREE.Vector3(2.4, 6.8, 30)), uSpr: V(new THREE.Vector3(0.5, 0.29, 0.07)), uHuv: V(0), uSk: V(null), uBub: V(0), uBs: V(0), uJit: V(0.5), uGlod: V(0), uO: V(new THREE.Vector4(0, 0, 0, 1)), uOR: V(0.0095), uLa: V([0, 1, 2].map(() => new THREE.Vector4(0, 0.01, 0, 0))) };
}

// sömlöst brus i fyra storlekar, en per kanal
export function brus() {
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(77);
  [[4, 6], [8, 5], [32, 3], [64, 1]].forEach(([f0, oct], ch) => { const a = new Float32Array(N * N); let amp = 1, fr = f0; for (let o = 0; o < oct && fr <= 128; o++, fr *= 2, amp *= 0.55) { const B = Float32Array.from({ length: fr * fr }, () => r()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x / N) * fr, v = (y / N) * fr, i = u | 0, j = v | 0, fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), i1 = (i + 1) % fr, j1 = (j + 1) % fr; a[y * N + x] += amp * lerp(lerp(B[j * fr + i], B[j * fr + i1], sx), lerp(B[j1 * fr + i], B[j1 * fr + i1], sx), sy); } } let lo = 1e9, hi = -1e9; for (const x of a) { lo = Math.min(lo, x); hi = Math.max(hi, x); } for (let i = 0; i < a.length; i++) d[i * 4 + ch] = Math.round(((a[i] - lo) / (hi - lo)) * 255); });
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// bordsskivan: oljad ek i limmade stavar. Sparas som roten ur albedo. a: hur blank ytan är (repor, fukt)
export function bordTex(r, N) {
  const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false }); rt.texture.anisotropy = 8;
  const p = new Pass(/* glsl */`${HASH}${NOISE} void main(){ vec2 m = (vUv - .5)*${n(2 * G.BR)}; m = rot2(.31)*m; float bw = .088, rad = floor(m.y/bw + .37), id = hash11(rad + 3.), fy = fract(m.y/bw + .37)*bw;
      vec2 q = vec2(m.x*1.7 + id*37., m.y*24. + id*91.); q.y += 1.5*vnoise(vec2(m.x*2.6 + id*9., m.y*8.)) + .5*vnoise(vec2(m.x*9., m.y*22.)); float ring = fbm(q*vec2(.9, 1.)), ad = .5 + .5*sin(q.y*5.4 + ring*7.), por = smoothstep(.60, .95, vnoise(vec2(m.x*75. + id*50., m.y*1500.)))*smoothstep(.25, .8, ad), fin = vnoise(vec2(m.x*30., m.y*2600.));
      vec3 a = mix(vec3(.060, .028, .013), vec3(.150, .076, .036), .20 + .8*ad*ring*1.5); a *= .88 + .24*id; a *= .88 + .24*fin; a *= 1. - .62*por; float fog = min(fy, bw - fy); a *= mix(.35, 1., smoothstep(.0002, .0009, fog)); a *= .84 + .32*vnoise(m*7.);
      float rep = 0.; for(int i = 0; i < 9; i++){ vec2 h2 = hash21(float(i)*3.7 + 1.); float an = h2.x*3.1; vec2 c = (hash21(float(i)*9.1) - .5)*.6, dd = rot2(an)*(m - c); rep += smoothstep(.0004, .0, abs(dd.y + .02*sin(dd.x*4.)))*smoothstep(.07 + .1*h2.y, .0, abs(dd.x)); } a = mix(a, vec3(.24, .15, .09), rep*.30); float blank = .55 + .35*vnoise(m*11.) - .25*rep - .12*por; o = vec4(sqrt(a), blank); }`);
  p.render(r, rt); p.dispose(); return rt;
}

// ---------- ljusets väg genom glaset, räknad en gång: 280 000 strålar från lampan, ner på bordet ----------
const kon = (o, d, a, b) => { const r = a + b * o[1], A = d[0] * d[0] + d[2] * d[2] - b * b * d[1] * d[1], B = o[0] * d[0] + o[2] * d[2] - b * d[1] * r, C = o[0] * o[0] + o[2] * o[2] - r * r; let D = B * B - A * C; if (D < 0) return 1e5; D = Math.sqrt(D); const t1 = (-B - D) / A, t2 = (-B + D) / A, lo = Math.min(t1, t2), hi = Math.max(t1, t2); return lo > 9e-6 ? lo : hi > 9e-6 ? hi : 1e5; };
export function kaustik(antal, sig, skum) {
  const N = 330, c = KA.s / N, a = new Float32Array(N * N * 3), R = rng(5), { YT, YR, YI, RO, KO, RI, KI } = G, l = SOL, U = new THREE.Vector3().crossVectors(l, new THREE.Vector3(0, 1, 0)).normalize(), W = new THREE.Vector3().crossVectors(U, l), M = new THREE.Vector3(0, (YT + YR) / 2, 0);
  const bu = 0.047, bv = 0.088, flux = (4 * bu * bv) / antal / (c * c * l.y), ro = (y) => RO + KO * y, ri = (y) => RI + KI * y, sida = Math.round(Math.sqrt(antal * bu / bv)), rader = Math.round(antal / sida);
  const norm = (p, b, s) => { const r = Math.hypot(p[0], p[2]), k = s / Math.hypot(1, b); return [(p[0] / r) * k, -b * k, (p[2] / r) * k]; };
  const bryt = (d, m, e) => { const k = d[0] * m[0] + d[1] * m[1] + d[2] * m[2], q = 1 - e * e * (1 - k * k); if (q < 0) { for (let i = 0; i < 3; i++) d[i] -= 2 * k * m[i]; return false; } const s = e * k + Math.sqrt(q); for (let i = 0; i < 3; i++) d[i] = e * d[i] - s * m[i]; return true; };
  for (let j = 0; j < rader; j++) for (let i = 0; i < sida; i++) {
    const u = ((i + R()) / sida * 2 - 1) * bu, v = ((j + R()) / rader * 2 - 1) * bv, ja = (R() - 0.5) * 0.026, jb = (R() - 0.5) * 0.026, d = [-l.x + U.x * ja + W.x * jb, -l.y + U.y * ja + W.y * jb, -l.z + U.z * ja + W.z * jb], dl = Math.hypot(...d); d[0] /= dl; d[1] /= dl; d[2] /= dl;
    const p = [M.x + U.x * u + W.x * v - d[0] * 0.3, M.y + U.y * u + W.y * v - d[1] * 0.3, M.z + U.z * u + W.z * v - d[2] * 0.3]; let st = 0, T = [1, 1, 1], hit = false, rort = false; // 0 luft ute, 1 luft inne, 2 glas, 3 öl
    for (let k = 0; k < 12; k++) {
      const tO = kon(p, d, RO, KO), tI = kon(p, d, RI, KI), yO = p[1] + d[1] * tO, yI = p[1] + d[1] * tI; let t = 1e5, ev = '';
      const pl = (y) => (d[1] !== 0 ? (y - p[1]) / d[1] : -1), inom = (tt, r) => Math.hypot(p[0] + d[0] * tt, p[2] + d[2] * tt) < r;
      if (st === 0) { if (tO < 1e4 && yO > YT && yO < YR) { t = tO; ev = 'O'; } const tr = pl(YR); if (tr > 1e-6 && tr < t && inom(tr, ri(YR))) { t = tr; ev = 'topp'; } const tb = pl(YT); if (tb > 0 && tb < t) { t = tb; ev = 'bord'; } }
      else if (st === 1) { if (tI < 1e4 && yI > 0) { t = tI; ev = 'I'; } const ty = pl(0); if (ty > 1e-6 && ty < t) { t = ty; ev = 'yta'; } if (d[1] > 0) { const tr = pl(YR); if (tr < t) break; } }
      else if (st === 2) { if (tO < 1e4) { t = tO; ev = 'O'; } if (tI < t && yI > YI && yI < YR) { t = tI; ev = 'I'; } const tb = pl(YI); if (d[1] > 0 && tb > 1e-6 && tb < t && inom(tb, ri(YI))) { t = tb; ev = 'botten'; } const tf = pl(YT); if (tf > 1e-6 && tf < t) { t = tf; ev = 'bord'; } const tr = pl(YR); if (d[1] > 0 && tr < t) break; }
      else { if (tI < 1e4) { t = tI; ev = 'I'; } const ty = pl(0); if (ty > 1e-6 && ty < t) { t = ty; ev = 'yta'; } const tb = pl(YI); if (tb > 1e-6 && tb < t) { t = tb; ev = 'botten'; } }
      if (!ev) break; if (st === 3) for (let m = 0; m < 3; m++) T[m] *= Math.exp(-sig[m] * t); p[0] += d[0] * t; p[1] += d[1] * t; p[2] += d[2] * t;
      if (ev === 'bord') { hit = rort; break; } rort = true;
      if (ev === 'topp') { st = 1; continue; }
      if (ev === 'O') { const ut = st === 2, m = norm(p, KO, ut ? -1 : 1); if (bryt(d, m, ut ? 1.52 : 1 / 1.52)) st = ut ? 0 : 2; T = T.map((x) => x * 0.955); }
      else if (ev === 'I') { const y = p[1], ut = st !== 2, na = y > 0 ? 1 : 1.34, m = norm(p, KI, ut ? -1 : 1); if (bryt(d, m, ut ? na / 1.52 : 1.52 / na)) st = ut ? 2 : y > 0 ? 1 : 3; }
      else if (ev === 'yta') { const f = skum(p[0], p[2]); if (f > 0.0003) { T = T.map((x) => x * 0.16); d[0] += (R() - 0.5) * 1.1; d[2] += (R() - 0.5) * 1.1; const q = Math.hypot(...d); d[0] /= q; d[1] /= q; d[2] /= q; } const ned = d[1] < 0; if (bryt(d, [0, ned ? 1 : -1, 0], st === 1 ? 1 / 1.34 : 1.34)) st = st === 1 ? 3 : 1; }
      else if (ev === 'botten') { const ned = d[1] < 0; if (bryt(d, [0, ned ? 1 : -1, 0], st === 3 ? 1.34 / 1.52 : 1.52 / 1.34)) st = st === 3 ? 2 : 3; }
    }
    if (!hit) continue; const x = (p[0] - KA.x) / c - 0.5, z = (p[2] - KA.z) / c - 0.5, ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz; for (let q = 0; q < 4; q++) { const X = ix + (q & 1), Z = iz + (q >> 1), k = ((q & 1 ? fx : 1 - fx) * (q >> 1 ? fz : 1 - fz)) * flux; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const o = (Z * N + X) * 3; a[o] += T[0] * k; a[o + 1] += T[1] * k; a[o + 2] += T[2] * k; }
  }
  // bara ljuset som gått genom glaset: det direkta räknas i skuggaren (glasskugga), så att skuggans kant blir skarp
  const h = new Uint16Array(N * N * 4), F = THREE.DataUtils.toHalfFloat;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (let m = 0; m < 3; m++) { let s = 0, w = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Z = z + j; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const k = (2 - Math.abs(i)) * (2 - Math.abs(j)); s += a[(Z * N + X) * 3 + m] * k; w += k; } h[(z * N + x) * 4 + m] = F(Math.min(30, s / w)); h[(z * N + x) * 4 + 3] = 15360; }
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
