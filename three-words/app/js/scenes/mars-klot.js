// Klotet: Mars som höjdkarta i en kub. Bakas en gång på grafikkortet, ritas sedan med ljus, skuggor och atmosfär.
//
//   landskap (högland, slätter, bassänger, vulkaner)  +  kratrar i åldersordning  +  slingrande raviner
//   -> höjd (km)  -> lutning och skrymslen  -> färg (stoft, mörk basalt, is)
//
// Riktningar: y är norr, öster ökar åt -z från +x. Längdgrader räknas österut.
import * as THREE from 'three';
import { Pass } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { rng } from '../engine/math.js';

const RAD = Math.PI / 180, KM = 3390, V = (v) => ({ value: v });
export const dirOf = (lon, lat) => { const a = lon * RAD, b = lat * RAD, c = Math.cos(b); return [c * Math.cos(a), Math.sin(b), -c * Math.sin(a)]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// kubens sidor: framåt, höger, upp (samma ordning och vändning som grafikkortet läser dem)
const FACES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]].map((f) => f.map((v) => new THREE.Vector3(...v)));

const GN = /* glsl */`
float gf(vec3 p, int n){ float a = .5, s = 0.; for(int i=0;i<n;i++){ s += a*gnoise3(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= .5; } return s*1.6; }
float ridge(vec3 p, int n){ float a = .5, s = 0., w = 1.; for(int i=0;i<n;i++){ float v = 1.-abs(gnoise3(p))*1.9; v *= v*w; w = clamp(v*1.6,0.,1.); s += a*v; p = p*2.07 + vec3(5.1,1.3,7.7); a *= .5; } return s; }
vec3 LL(float lon, float lat){ float a = lon*PI/180., b = lat*PI/180.; return vec3(cos(b)*cos(a), sin(b), -cos(b)*sin(a)); }
float ang(vec3 a, vec3 b){ return 2.*asin(min(length(a-b)*.5, 1.)); }
vec3 warp(vec3 d, float a, float b){ return normalize(d + a*vec3(gf(d*2.6+3.,3), gf(d*2.6+17.,3), gf(d*2.6+41.,3)) + b*vec3(gf(d*13.+3.,4), gf(d*13.+17.,4), gf(d*13.+41.,4))); }
float dl(float a, float b){ return mod(a-b+540., 360.)-180.; }
// polens dalar: spiraler som svänger, delar sig och tar slut
float dalar(vec3 d, float pc){ float a = atan(d.z,d.x), n = gf(d*7.+5.,4); return pow(sat(.5+.5*sin(pc*88. - a*2. + n*7.5)), 5.)*smoothstep(-.22,.25, gf(d*11.+41.,3))*smoothstep(.012,.05,pc); }
// högland = 1, slätt = 0. Gränsen ligger ungefär som på riktiga Mars.
float highland(vec3 d){ float lat = asin(clamp(d.y,-1.,1.))*180./PI, lon = atan(-d.z, d.x)*180./PI; float e = 6. + 32.*exp(-sq(dl(lon,25.)/46.)) - 12.*exp(-sq(dl(lon,150.)/45.)) - 26.*exp(-sq(dl(lon,-38.)/12.)); return smoothstep(-7., 8., e-lat); }
`;

// ---------- lokala former: kratrar och raviner ritas ovanpå fint grus ----------
const LOCAL_BASE = /* glsl */`${HASH}${NOISE}${GN}
uniform vec3 F, R, U;
void main(){ vec2 p = vUv*2.-1.; vec3 d = normalize(F + R*p.x + U*p.y); vec3 w = warp(d,.03,.012); float hi = highland(w);
  float h = mix(.05,.34,hi)*gf(d*24.,5) + mix(.05,.55,hi)*(ridge(w*9.,5)-.62)*.55 + mix(.03,.16,hi)*gf(d*92.,4) + mix(.03,.15,hi)*gf(d*235.+7.,2);
  h += (1.-hi)*.16*smoothstep(.72,.98, 1.-abs(gnoise3(w*vec3(7.,3.,7.)+9.))*2.2);                               // rynkor på lavaslätterna
  o = vec4(h, 0., 0., 1.); }`;

const CR_VS = /* glsl */`precision highp float; in vec2 position; in vec4 iC, iK; uniform vec3 F, R, U; out vec3 vP; flat out vec4 vC, vK; flat out vec3 vE, vN;
void main(){ vec3 c = iC.xyz; vec3 e = normalize(cross(abs(c.y) > .97 ? vec3(1.,0.,0.) : vec3(0.,1.,0.), c)), n = cross(c, e); float s = iC.w*5.2; vP = c + (e*position.x + n*position.y)*s; vC = iC; vK = iK; vE = e; vN = n; gl_Position = vec4(dot(vP,R), dot(vP,U), 0., dot(vP,F)); }`;
const CR_FS = /* glsl */`precision highp float; precision highp int; in vec3 vP; flat in vec4 vC, vK; flat in vec3 vE, vN; out vec4 o;
${COMMON}${HASH}${NOISE}
void main(){ vec3 d = normalize(vP); vec2 q = vec2(dot(d,vE), dot(d,vN))/vC.w; if(dot(d,vC.xyz) < 0.) discard; float r0 = length(q); if(r0 > 5.) discard; vec2 u = q/max(r0,1e-4);
  float D = vC.w*${(2 * KM).toFixed(1)}, g = vK.y, sd = vK.z*97., big = smoothstep(18.,110.,D);
  float wob = gnoise3(vec3(u*1.35, sd))*.13 + gnoise3(vec3(u*3.4, sd+7.))*.075 + gnoise3(vec3(u*9., sd+3.))*.03*big; float r = r0*(1.+wob*(.8+.5*g));
  // skål: små kratrar är skålar, stora har plan botten, terrasser och en centraltopp
  float bowl = -1.+pow(min(r,1.), mix(2.1, 4.6, big)); float floorL = mix(-1., -.62, big); bowl = max(bowl, floorL - .02*(1.-r)); float ter = big*(1.-g)*.05*sin(r*46.+wob*20.)*smoothstep(.62,.72,r)*smoothstep(1.,.92,r);
  float peak = smoothstep(26.,44.,D)*(1.-smoothstep(120.,190.,D))*(1.-g*.8)*.34*exp(-sq(r/.13))*(1.+.8*gnoise3(vec3(q*9.,sd))); float ring = smoothstep(150.,230.,D)*(1.-g)*.12*exp(-sq((r-.5)/.07));
  float rimH = mix(.27,.08,g), rim = r < 1. ? exp(-sq((r-1.)/mix(.13,.26,g))) : pow(r,-3.4)*(1.-smoothstep(1.4,3.,r));
  float rag = 1.+.55*gnoise3(vec3(u*5.,sd+21.))*smoothstep(1.,1.5,r);
  float h = (r < 1. ? bowl + peak + ring + ter : 0.) + rimH*rim*rag; h *= vK.x;
  if(r < 1.) h += vK.x*.05*gnoise3(vec3(q*6.,sd+5.))*(1.-.5*g);
  float er = r < 1. ? mix(.90,.45,g) : mix(.40,.0,smoothstep(1.,1.9,r))*(1.-g);
  // stoft och sand: ljus eller mörk svans i vindens riktning, mörk sand på botten, utkastade fält
  float a = vK.w, wa = 3.6 + .7*sin(vC.y*5.+vC.x*2.); vec2 wd = vec2(cos(wa),sin(wa)); float al = dot(q,wd), ac = dot(q,vec2(-wd.y,wd.x)); float wid = .55+.16*al, tail = smoothstep(.4,1.1,al)*(1.-smoothstep(2.4,4.8,al+.9*gnoise3(vec3(q*2.4,sd))))*exp(-sq(ac/wid)*1.6);
  float alb = 0.; if(a > .5) alb += tail*(a-.5)*1.9; else if(a < -.5) alb += tail*(a+.5)*1.7;
  float sand = step(.62,hash11(sd+1.3))*smoothstep(.30,.0,length(q-vec2(cos(sd),sin(sd))*.30)*.75 + .30*gnoise3(vec3(q*3.,sd+2.))); alb -= .8*sand*step(r,1.)*step(.004,vC.w);
  if(g < .10) alb += (.45-.35*r)*(1.-smoothstep(1.2,2.8,r*(1.+.45*gnoise3(vec3(u*4.,sd+31.)))))*(hash11(sd+5.) > .5 ? 1. : -.7);
  if(r0 > 4.9) discard; o = vec4(h, alb, 0., er); }`;

const RI_VS = /* glsl */`precision highp float; in vec3 position; in vec3 aV; uniform vec3 F, R, U; out vec3 vP; out vec3 vV; void main(){ vP = position; vV = aV; gl_Position = vec4(dot(vP,R), dot(vP,U), 0., dot(vP,F)); }`;
const RI_FS = /* glsl */`precision highp float; in vec3 vP; in vec3 vV; out vec4 o; void main(){ float v = abs(vV.x); float p = 1.-smoothstep(.30,.86,v); float lev = exp(-pow((v-.98)/.2,2.))*.10; o = vec4(vV.y*(-p + lev), -.09*p*vV.z, 0., .35*p); }`;

// ---------- sammansatt höjd i kilometer ----------
const HEIGHT = /* glsl */`${HASH}${NOISE}${GN}
uniform vec3 F, R, U; uniform samplerCube tT;
float basin(vec3 w, vec3 c, float r, float dep, float rim){ float x = ang(w,c)/r; return -dep*(1.-smoothstep(.42,1.02,x)) + rim*exp(-sq((x-1.1)/.17))*(.7+.8*gnoise3(w*9.+c*3.)); }
float shield(vec3 d, vec3 c, float r, float H, float cal){ float x = ang(d,c)/r; float h = H*exp(-x*1.7)*(1.-smoothstep(.95,1.12,x)*.55)*(1.-smoothstep(1.,3.2,x)); return h - H*.20*(1.-smoothstep(cal*.8,cal,x)); }
float seg(vec3 d, vec3 a, vec3 b){ vec3 ab = b-a, ap = d-a; return length(ap - ab*clamp(dot(ap,ab)/dot(ab,ab),0.,1.)); }
float region(vec3 d){ vec3 w = warp(d,.075,.028); float hi = highland(w); float h = mix(-3.4, 1.0, hi) + .9*gf(d*3.1+7.,4)*mix(.35,1.,hi);
  h += basin(w, LL(70.,-42.), .345, 6.4, 1.5) + basin(w, LL(-43.,-50.), .155, 3.8, 1.1) + basin(w, LL(87.,13.), .165, 3.6, .6);
  h += 4.2*exp(-sq(ang(d,LL(-108.,-2.))/.52));
  h += shield(d, LL(-134.,18.6), .115, 13., .13) + shield(d, LL(-104.5,11.8), .085, 9., .13) + shield(d, LL(-113.,1.), .082, 8.4, .12) + shield(d, LL(-120.5,-9.), .088, 9., .3) + shield(d, LL(147.,25.), .07, 7.5, .1) + shield(d, LL(67.,8.), .10, 1.2, .3);
  // Valles Marineris: hoprasade gravar, aldrig räta
  vec3 v = warp(d,.03,.030); float s = min(min(min(seg(v,LL(-93.,-6.),LL(-80.,-7.5)) , seg(v,LL(-80.,-7.5),LL(-66.,-12.))), min(seg(v,LL(-66.,-12.),LL(-52.,-14.)), seg(v,LL(-78.,-5.),LL(-68.,-6.5)))), min(seg(v,LL(-52.,-14.),LL(-38.,-11.)), seg(v,LL(-85.,-13.),LL(-70.,-14.)))); h -= 6.5*(1.-smoothstep(.016,.036,s + .006*gnoise3(d*60.)));
  // polens lager: en trappad platta
  float pc = ang(w, vec3(0.,-1.,0.)), pn = ang(w, vec3(0.,1.,0.)); h += 1.9*(1.-smoothstep(.10,.21,pc)) + 2.2*(1.-smoothstep(.12,.24,pn)); h -= .34*dalar(d,pc)*(1.-smoothstep(.12,.24,pc));
  return h; }
void main(){ vec2 p = vUv*2.-1.; vec3 d = normalize(F + R*p.x + U*p.y); o = vec4(region(d) + textureLod(tT,d,0.).r, 0., 0., 1.); }`;

const SLOPE = /* glsl */`
uniform vec3 F, R, U; uniform samplerCube tH; uniform float N;
void main(){ vec2 p = vUv*2.-1.; vec3 d = normalize(F + R*p.x + U*p.y); vec3 e = normalize(cross(abs(d.y) > .9 ? vec3(1.,0.,0.) : vec3(0.,1.,0.), d)), n = cross(d,e); float s = PI*.5/N*1.05;
  #define HH(v) textureLod(tH, v, 0.).r
  float gx = (HH(d+e*s)-HH(d-e*s))*2. + (HH(d+(e+n)*s)-HH(d-(e-n)*s)) + (HH(d+(e-n)*s)-HH(d-(e+n)*s)), gy = (HH(d+n*s)-HH(d-n*s))*2. + (HH(d+(n+e)*s)-HH(d-(n-e)*s)) + (HH(d+(n-e)*s)-HH(d-(n+e)*s)); vec3 g = (e*gx + n*gy)/(8.*s*${KM.toFixed(1)});
  float h = HH(d), c = 0.; for(int i=0;i<12;i++){ float a = float(i)*2.39996, rr = sqrt((float(i)+.5)/12.)*11.*s; c += clamp((HH(d+(e*cos(a)+n*sin(a))*rr)-h)/(rr*${KM.toFixed(1)})*6., -1., 1.); }
  o = vec4(g*4., .5 - .5*c/12.); }`;

// ---------- färg ----------
const MARIA = [ // mörka områden, som på gamla och nya kartor: längd, bredd, halvaxlar, vridning, styrka
  [68, 3, 8, 11, 0, 1.05], [68, 14, 4.6, 8, .12, 1], [65, -5, 9, 5, 0, .9], [92, -17, 16, 6.5, .22, .85], [112, -24, 16, 7, .2, .8], [53, -23, 13, 4.4, -.45, .62], [42, -31, 9, 4.5, -.6, .55],
  [30, -9, 15, 3.9, .02, 1.02], [12, -8.5, 10, 3.6, 0, 1], [0, -3.6, 6.4, 4.4, 0, 1.15], [-6, -1.5, 3, 2.2, .5, .8], [-24, -9, 8, 7.5, .7, .95], [-29, -21, 9, 8, 0, .72], [-32, -33, 19, 8, .1, .72],
  [17, -27, 21, 4, .08, .40], [42, -49, 8, 11, -.3, .72], [62, -63, 38, 6, 0, .5], [-30, 46, 16, 11, 0, .95], [95, 47, 28, 8, 0, .7], [62, 35, 8, 3.2, .7, .5], [35, 41, 11, 5, 0, .5], [140, -24, 26, 7, .22, .85], [-160, -32, 26, 7, .15, .8], [-86, -27, 7, 5, 0, .75], [-52, -13, 9, 5, 0, .7], [-170, 20, 14, 6, .3, .3], [150, 40, 20, 8, 0, .4],
  [70, -42, 21, 15, 0, -.85], [-43, -50, 12, 8, 0, -.6], [24, 20, 20, 14, 0, -.25], [48, 12, 9, 9, 0, -.2]];
const COLOR = /* glsl */`${HASH}${NOISE}${GN}
uniform vec3 F, R, U; uniform samplerCube tT, tH, tN; uniform vec4 mA[${MARIA.length}]; uniform vec2 mB[${MARIA.length}];
void main(){ vec2 p = vUv*2.-1.; vec3 d = normalize(F + R*p.x + U*p.y); vec3 w = warp(d,.050,.034); float lat = asin(clamp(w.y,-1.,1.))*180./PI, lon = atan(-w.z,w.x)*180./PI;
  float m = -.18; for(int i=0;i<${MARIA.length};i++){ vec2 q = vec2(dl(lon,mA[i].x)*cos(mA[i].y*PI/180.), lat-mA[i].y); float c = cos(mB[i].x), s = sin(mB[i].x); q = vec2(q.x*c+q.y*s, q.y*c-q.x*s)/mA[i].zw; m += mB[i].y*exp(-pow(dot(q,q),1.25)*.72); }
  // fransiga kanter: sand följer vinden, i strimmor
  float wa = 3.6+.7*sin(d.y*5.+d.x*2.); vec3 e = normalize(cross(vec3(0.,1.,0.),d)), n = cross(d,e), wd = e*cos(wa)+n*sin(wa), wc = cross(d,wd); vec3 sp = d*30. - wd*dot(d,wd)*0.; float str = gnoise3(vec3(dot(d,wc)*150., dot(d,wd)*16., d.x*20.+d.y*9.))*.6 + gnoise3(vec3(dot(d,wc)*320., dot(d,wd)*34., d.z*24.))*.4;
  float hig = highland(w); m += .46*gf(d*8.,5) + .30*gf(d*27.,5) + .26*str + .13*hig; float M = smoothstep(.12,1.12,m); M *= .86 + .28*gf(d*19.+5.,4);
  vec4 T = textureLod(tT,d,0.); float h = textureLod(tH,d,0.).r, cav = textureLod(tN,d,0.).a; float slope = length(textureLod(tN,d,0.).xyz)*.25;
  M = clamp(M - T.g*.75, 0., 1.); M = mix(M, M*.72+.10, smoothstep(.55,.35,cav));                                    // stoft samlas i gropar
  float dust = gf(d*5.+31.,4), red = gf(d*7.+77.,3);
  vec3 bright = mix(vec3(.440,.182,.062), vec3(.340,.118,.036), sat(.5+red*1.2)), dark = mix(vec3(.050,.030,.022), vec3(.078,.036,.021), sat(.5+dust)), mid = vec3(.205,.082,.032);
  vec3 c = M < .5 ? mix(bright, mid, smoothstep(0.,1.,M*2.)) : mix(mid, dark, smoothstep(0.,1.,M*2.-1.)); float flak = gf(warp(d,.09,.05)*11.+61.,5); c *= 1. + .32*dust + .28*flak + .20*gf(d*70.,3) + .14*str; c = mix(c, c*vec3(.88,.82,.82), sat(flak*1.4)*.45); c = mix(c, c*vec3(1.05,.94,.82), sat(-flak*1.4)*.45); c *= 1. - .10*hig; c *= 1. - .25*smoothstep(.03,.16,slope); c = mix(c, vec3(.50,.27,.125), .35*smoothstep(.62,.75,cav)*(1.-M));
  c = mix(c, c*vec3(1.10,1.02,.92), smoothstep(2.,-6.,h)*.35);
  // is: söderkalotten med sprucken kant, rimfrost i norr och på Hellas botten
  float pc = ang(d, normalize(vec3(.035,-1.,.02))), edge = .200 + .030*gf(d*6.,3) + .024*gf(d*22.,4) + .010*(cav-.5)*4.; float brk = gf(d*46.,4); float ice = 1.-smoothstep(edge-.030, edge+.016, pc + .034*brk*smoothstep(edge-.08, edge, pc)); ice *= 1. - .80*smoothstep(.86,.95, 1.-abs(gnoise3(warp(d,.05,.03)*8.)*2.2))*smoothstep(.05,.14,pc); float fr = .45*(1.-smoothstep(edge,edge+.055,pc))*smoothstep(-.1,.5,gf(d*40.,3)+.2);
  float pn = ang(d, vec3(0.,1.,0.)); ice = max(ice, 1.-smoothstep(.16,.19,pn+.03*gf(d*9.,4)));
  vec3 iceC = mix(vec3(.72,.69,.66), vec3(.52,.41,.33), .55*sat(.5+.9*gf(d*17.+3.,4))); iceC = mix(iceC, vec3(.46,.29,.19), .62*dalar(d, ang(w,vec3(0.,-1.,0.)))); c = mix(c, iceC, sat(ice)); c = mix(c, vec3(.62,.50,.42), sat(fr)*(1.-sat(ice))); vec3 wh = warp(d,.12,.045); float hel = 1.-smoothstep(.06,.31,ang(wh,LL(70.,-42.))+.07*gf(d*9.,4)); c = mix(c, vec3(.52,.345,.22), hel*sat(.30 + .95*gf(wh*12.+3.,5) + .28*gnoise3(vec3(dot(d,wc)*60., dot(d,wd)*11., 3.)))*.62);
  o = vec4(sqrt(clamp(c,0.,1.)), sat(ice)); }`;

// ---------- var kratrar och raviner ligger ----------
const hiJS = (lon, lat) => { const dl = (a, b) => ((((a - b + 540) % 360) + 360) % 360) - 180, g = (c, w) => Math.exp(-((dl(lon, c) / w) ** 2)), e = 6 + 32 * g(25, 46) - 12 * g(150, 45) - 26 * g(-38, 12); return Math.min(1, Math.max(0, (e - lat + 7) / 15)); };
const NAMED = [ // stora, kända kratrar på den här sidan: längd, bredd, diameter i km, slitning
  [16.7, -2.7, 459, .55], [55.6, -14, 467, .6], [32.1, 23.4, 408, .62], [60.8, 21.3, 394, .6], [38, -9.2, 191, .5], [19.2, -17, 245, .5], [1.9, -24.4, 252, .5], [18.9, -46.6, 201, .35], [29.7, -47.8, 172, .3], [8, -52.6, 184, .4], [74, -28, 174, .35], [35.9, 13.5, 344, .85], [37.9, 2.7, 158, .55], [23.4, 10.8, 171, .4], [30.2, 10.2, 154, .5], [-8, 22, 167, .3], [26.5, 19.3, 116, .35], [43.6, 14.2, 116, .4], [46, -34, 200, .6], [31, -37, 180, .5], [-11, -12, 150, .45], [49, 1, 130, .45], [12, -35, 230, .7], [54, -35, 140, .4], [24, -28, 150, .45]];
function craters(count, minKm) {
  const R = rng(1877), out = [];
  while (out.length < count) {
    const z = R() * 2 - 1, lon = R() * 360 - 180, lat = Math.asin(z) / RAD, hi = hiJS(lon, lat), D = Math.min(330, minKm * Math.pow(1 - R(), -1 / 1.86)), age = Math.pow(R(), D > 60 ? 0.45 : 0.75);
    const dH = Math.hypot((((lon - 70 + 540) % 360) - 180) * Math.cos(lat * RAD), lat + 42), dT = Math.hypot((((lon + 110 + 540) % 360) - 180) * Math.cos(lat * RAD), lat - 4);
    let p = 0.10 + 0.90 * hi; if (dH < 19) p *= 0.22; if (dT < 34) p *= 0.16; if (Math.abs(lat) > 78) p *= 0.15; if (R() > p) continue; if (hi < 0.4 && age > 0.55) continue;
    out.push([lon, lat, D, age, R(), R()]);
  }
  for (const [lon, lat, D, g] of NAMED) out.push([lon, lat, D, g, R(), 0.5]);
  out.sort((a, b) => b[3] - a[3] + (b[2] - a[2]) * 0.0012); // äldst först, stora före små
  const C = new Float32Array(out.length * 4), K = new Float32Array(out.length * 4);
  out.forEach(([lon, lat, D, g, s, k], i) => { const dep = 0.40 * Math.pow(D, 0.49) * (1 - 0.70 * g) * (D > 35 && D < 140 ? 1.18 : 1); C.set([...dirOf(lon, lat), D / 2 / KM], i * 4); K.set([dep, g, s, g < 0.42 && D > 18 ? (k < 0.30 ? 0.6 + k * 1.5 : k > 0.66 ? -0.55 - (k - 0.66) * 1.4 : 0) : 0], i * 4); });
  return { n: out.length, C, K, list: out };
}
// raviner: vatten som en gång rann nedför, slingrande och förgrenade
function ravines() {
  const R = rng(1965), pos = [], aV = [], idx = [], turnV = (t, s, a) => { const c = Math.cos(a), q = Math.sin(a); return [t[0] * c + s[0] * q, t[1] * c + s[1] * q, t[2] * c + s[2] * q]; };
  // en gren: börjar smalt uppe i höglandet och slutar bredast. Riktningen svänger mjukt kring sin huvudkurs
  const strip = (p0, t0, len, w0, w1, dep, wig, kids, level) => {
    const n = Math.max(6, Math.round(len / 0.0038)), st = len / n, base = pos.length / 3, path = [], ph = [R() * 6, R() * 6, R() * 6], k1 = 9 + 8 * R(), k2 = 27 + 18 * R(), k3 = 70 + 40 * R(), bend = (R() - 0.5) * 0.9; let p = unit(p0), t = unit(cross(cross(p, t0), p)), last = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = i * st, w = (w0 + (w1 - w0) * Math.pow(u, 0.7)) * (0.94 + 0.12 * R()), co = bend * u + wig * (0.55 * Math.sin(k1 * x * 3 + ph[0]) + 0.42 * Math.sin(k2 * x * 3 + ph[1]) + 0.13 * Math.sin(k3 * x * 3 + ph[2])) + (R() - 0.5) * 0.03; let s = cross(p, t);
      t = unit(turnV(t, s, co - last)); last = co; s = cross(p, t); path.push([p, t]);
      for (const v of [-1, 1]) { pos.push(...unit([p[0] + s[0] * w * v, p[1] + s[1] * w * v, p[2] + s[2] * w * v])); aV.push(v, dep * Math.min(1, 0.12 + u * 2.6) * (level ? 1 : 1 - Math.pow(u, 18)), 1); }
      if (i) { const a = base + i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); }
      p = unit([p[0] + t[0] * st, p[1] + t[1] * st, p[2] + t[2] * st]); t = unit(cross(cross(p, t), p));
    }
    // bifloder: börjar vid sidan om och rinner in i huvudfåran nedströms
    for (let c = 0; c < kids; c++) { const L2 = len * (0.16 + 0.30 * R()), [q, tq] = path[Math.floor(n * (0.18 + 0.72 * ((c + R()) / kids)))], sg = R() < 0.5 ? 1 : -1, an = sg * (0.55 + 0.45 * R()); const s = cross(q, tq), back = turnV([-tq[0], -tq[1], -tq[2]], s, an); let a = q; { const m = 24; let tt = back; for (let j = 0; j < m; j++) { a = unit([a[0] + tt[0] * L2 / m, a[1] + tt[1] * L2 / m, a[2] + tt[2] * L2 / m]); tt = unit(cross(cross(a, tt), a)); } } const go = [q[0] - a[0], q[1] - a[1], q[2] - a[2]]; strip(a, go, L2 * 1.02, w0 * 0.7, w0 + (w1 - w0) * 0.45, dep * 0.8, wig * 0.8, level < 1 && L2 > 0.07 ? 2 : 0, level + 1); }
  };
  const S = [[43, -8, 78, .34, 7, 2.0], [24, -26, -28, .26, 5, 1.6], [8, 2, 82, .36, 6, 2.0], [29, 24, 68, .30, 6, 2.0], [47, 26, 96, .24, 5, 1.8], [12, -13, 205, .22, 5, 1.5], [-6, -20, 152, .32, 6, 2.0], [57, -28, -72, .22, 5, 1.6], [36, -20, 228, .24, 5, 1.6], [45, 4, 118, .24, 5, 1.6], [70, -18, 255, .20, 4, 1.4], [0, 12, 128, .30, 5, 1.9], [-16, 6, 112, .40, 4, 3.0], [-28, 6, 96, .42, 4, 3.2], [82, -22, 40, .3, 5, 1.7], [30, -40, 246, .26, 5, 1.6], [6, -42, 62, .24, 5, 1.5], [130, -14, 90, .3, 6, 1.8], [-150, -20, 120, .3, 6, 1.6], [170, -10, 80, .34, 6, 1.8]];
  for (const [lon, lat, az, len, kids, dep] of S) { const p = dirOf(lon, lat), e = unit(cross([0, 1, 0], p)), n = cross(p, e), a = az * RAD; strip(p, [e[0] * Math.cos(a) + n[0] * Math.sin(a), e[1] * Math.cos(a) + n[1] * Math.sin(a), e[2] * Math.cos(a) + n[2] * Math.sin(a)], len, 0.0026, 0.0098, dep * 0.62, 0.62, kids, 0); /* breda och grunda: djupa och smala ser ut som sprickor i lera */ }
  return { pos: new Float32Array(pos), aV: new Float32Array(aV), idx };
}

export function bakeMars(r, { N = 1024, count = 9000, minKm = 17 } = {}) {
  const cube = (type, format, mips) => new THREE.WebGLCubeRenderTarget(N, { type, format, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, anisotropy: mips ? 4 : 1 });
  const T = cube(THREE.HalfFloatType, THREE.RGFormat, false), H = cube(THREE.HalfFloatType, THREE.RedFormat, true), G = cube(THREE.HalfFloatType, THREE.RGBAFormat, true), A = cube(THREE.UnsignedByteType, THREE.RGBAFormat, true);
  const face = () => ({ F: V(new THREE.Vector3()), R: V(new THREE.Vector3()), U: V(new THREE.Vector3()) }), set = (u, i) => { u.F.value.copy(FACES[i][0]); u.R.value.copy(FACES[i][1]); u.U.value.copy(FACES[i][2]); };
  const prev = r.getRenderTarget(), ac = r.autoClear, scene = new THREE.Scene(), cam = new THREE.Camera(); r.autoClear = false; const junk = [];
  const run = (frag, extra, rt) => { const u = { ...face(), ...extra }, p = new Pass(frag, u); junk.push(p); for (let i = 0; i < 6; i++) { if (i === 5 && rt.texture.minFilter === THREE.LinearMipmapLinearFilter) rt.texture.generateMipmaps = true; set(u, i); drawFace(r, p, rt, i); } };
  const blend = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, glslVersion: THREE.GLSL3 };
  run(LOCAL_BASE, {}, T);
  const cr = craters(count, minKm), rv = ravines(), uc = face(), ur = face();
  const gc = new THREE.InstancedBufferGeometry(); gc.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); gc.setIndex([0, 1, 2, 0, 2, 3]); gc.setAttribute('iC', new THREE.InstancedBufferAttribute(cr.C, 4)); gc.setAttribute('iK', new THREE.InstancedBufferAttribute(cr.K, 4)); gc.instanceCount = cr.n; gc.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
  const gr = new THREE.BufferGeometry(); gr.setAttribute('position', new THREE.BufferAttribute(rv.pos, 3)); gr.setAttribute('aV', new THREE.BufferAttribute(rv.aV, 3)); gr.setIndex(rv.idx); gr.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
  const mc = new THREE.Mesh(gc, new THREE.RawShaderMaterial({ ...blend, vertexShader: CR_VS, fragmentShader: CR_FS, uniforms: uc })), mr = new THREE.Mesh(gr, new THREE.RawShaderMaterial({ ...blend, vertexShader: RI_VS, fragmentShader: RI_FS, uniforms: ur })); mc.frustumCulled = mr.frustumCulled = false; mr.renderOrder = 0; mc.renderOrder = 1;
  scene.add(mr, mc); // ravinerna är gamla: nyare kratrar slår sönder dem
  for (let i = 0; i < 6; i++) { set(uc, i); set(ur, i); r.setRenderTarget(T, i); r.render(scene, cam); }
  run(HEIGHT, { tT: V(T.texture) }, H); run(SLOPE, { tH: V(H.texture), N: V(N) }, G);
  run(COLOR, { tT: V(T.texture), tH: V(H.texture), tN: V(G.texture), mA: V(MARIA.map((m) => new THREE.Vector4(m[0], m[1], m[2], m[3]))), mB: V(MARIA.map((m) => new THREE.Vector2(m[4], m[5]))) }, A);
  r.setRenderTarget(prev); r.autoClear = ac; for (const p of junk) p.dispose(); gc.dispose(); gr.dispose(); mc.material.dispose(); mr.material.dispose(); T.dispose();
  return { height: H.texture, slope: G.texture, color: A.texture, craters: cr.list, dispose() { H.dispose(); G.dispose(); A.dispose(); } };
}
// Pass.render väljer yta men inte sida av en kub, därför en egen variant
let _s, _c, _m; function drawFace(r, p, rt, i) { if (!_s) { _s = new THREE.Scene(); _c = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); _m = new THREE.Mesh(g); _m.frustumCulled = false; _s.add(_m); } _m.material = p.mat; r.setRenderTarget(rt, i); r.render(_s, _c); }

// ---------- klotet i ljus ----------
export const ARCS = 48, NODES = 24;
// kortaste väg till storcirkelbågarna: x = avstånd i radianer, y = hur långt pennan kommit där (0 eller 1), z = läge längs bågen
export const ARC_GLSL = /* glsl */`
uniform vec4 arcA[${ARCS}], arcB[${ARCS}]; uniform int arcN;
float arcMask(vec3 d, float w){ float s = 0.; for(int i=0;i<arcN;i++){ vec3 a = arcA[i].xyz, b = arcB[i].xyz, n = normalize(cross(a,b)); float x = dot(d,n); if(abs(x) > w*3.) continue; vec3 q = normalize(d-n*x); float L = acos(clamp(dot(a,b),-1.,1.)), u = atan(dot(cross(a,q),n), dot(a,q))/L; float e = max(max(-u, u-min(arcA[i].w,1.)), 0.)*L; if(arcA[i].w <= .001) continue; s = max(s, exp(-(x*x+e*e)/(w*w))*arcB[i].w); } return s; }
`;
export const GLOBE_VS = /* glsl */`precision highp float; in vec2 position; uniform vec4 box; out vec2 vN; void main(){ vN = box.xy + position*box.zw; gl_Position = vec4(vN, 0., 1.); }`;
export const GLOBE_FS = /* glsl */`precision highp float; precision highp int; precision highp samplerCube; in vec2 vN; out vec4 o;
${COMMON}${HASH}${NOISE}${ARC_GLSL}
uniform samplerCube tH, tN, tA; uniform mat3 rot, rotL; uniform vec3 C, camR, camU, camF, sun, warm; uniform vec2 tanF; uniform float sunI, relief, pxA, canal, lift, pool, dim, shade, limb, night, air, t; uniform vec4 node[${NODES}]; uniform int nodeN, steps;
float hgt(vec3 d, float l){ return textureLod(tH, d, l).r/${KM.toFixed(1)}; }
float hiss(vec3 p){ return gnoise3(p); }
void main(){ vec3 rd = normalize(camF + camR*vN.x*tanF.x + camU*vN.y*tanF.y); float b = dot(C,rd), cc = dot(C,C), q = sqrt(max(cc-b*b,0.)), dist = -b; if(q > 1.14){ o = vec4(0.); return; } float aa = pxA*dist*.75;
  float cov = 1.-smoothstep(1.-aa, 1.+aa, q); vec3 Pn = normalize(C + rd*dist); vec3 col = vec3(0.); float day0 = dot(Pn, sun);
  if(q < 1.){ float s = -b - sqrt(max(1.-q*q, 0.)); vec3 P = normalize(C + rd*s), d = rot*P, Ld = rot*sun, Vd = -(rot*rd); float mu = max(dot(P,-rd), 0.), m0g = dot(P, sun);
    vec4 G = texture(tN, d); vec3 g = G.xyz*.25; vec4 cA = texture(tA, d); vec3 alb = cA.rgb*cA.rgb;
    // fint grus när man kommer nära
    float lod = pxA*s*${KM.toFixed(1)}; float fine = 1.-smoothstep(1.2,3.4,lod); if(fine > .01){ vec3 e = normalize(cross(vec3(0.,1.,0.),d)), n2 = cross(d,e); float f0 = hiss(d*700.), f1 = hiss(d*700.+e*.6), f2 = hiss(d*700.+n2*.6); g += (e*(f1-f0)+n2*(f2-f0))*.16*fine; alb *= 1.+.18*f0*fine; }
    vec3 N = normalize(d - g*relief); float m0 = dot(N, Ld), m1 = max(dot(N, Vd), 0.05);
    float day = smoothstep(-.055, .10, m0g);
    // slagskuggor: gå mot solen genom höjdkartan
    float sh = 1.; if(m0g > -.05 && steps > 0){ float e = relief*.62, h0 = hgt(d,0.)*e; vec3 O = d*(1.+h0+.0006); float el = max(m0g, .05), S = min(.013*e/el, .20), j = hash12(gl_FragCoord.xy+t)*.7+.15; float k = 0.; for(int i=0;i<steps;i++){ float x = (float(i)+j)/float(steps); x *= x; float ss = S*x + .0012; vec3 Q = O + Ld*ss; float r = length(Q); float hh = hgt(Q/r, clamp(log2(ss*${(KM / 60).toFixed(2)}),0.,3.))*e; k = max(k, (1.+hh-r)/(ss*.055+.0002)); } sh = 1.-smoothstep(0.,1.,k); }
    float lam = max(m0,0.), ls = 2.*lam/(lam+m1+.05); float dif = mix(lam, ls*.62, .55)*sh*day; float ao = mix(.34,1.16,smoothstep(.16,.64,G.a)); dif *= mix(ao,1.,.35);
    vec3 sky = vec3(.62,.44,.32)*.055*smoothstep(-.18,.35,m0g)*ao;
    vec3 L = vec3(1.,.965,.91)*dif*(1.-.35*exp(-max(m0g,0.)*9.)) + sky; col = alb*L*sunI*2.05;
    // is glittrar svagt
    col += cA.a*vec3(1.)*pow(max(dot(N,normalize(Ld+Vd)),0.),24.)*.10*sunI*sh*day;
    // de falska kanalerna finns bara i den suddiga bilden
    if(canal > .001){ vec3 dw = normalize(rotL*P); float cs = arcMask(dw, .017); col *= 1.-canal*.52*cs*(.75+.5*vnoise3(d*22.)); }
    // linjer som svävar kastar en tunn skugga
    if(lift > .002){ float B2 = dot(P,sun), rr = 1.+lift, ss = -B2 + sqrt(max(B2*B2 + rr*rr - 1., 0.)); vec3 Q = normalize(P + sun*ss); float w = .0036+.012*lift; col *= 1.-.55*shade*sat(lift*30.-.1)*arcMask(rotL*Q, w)*day; }
    // luften: stoft över skivan, mer mot randen
    float path = 1./(mu+.13); float dy = smoothstep(-.10,.42,m0g); float veil = (1.-exp(-.015*path*path*air)); col = mix(col, vec3(.56,.36,.235)*.60*dy*sunI, veil*.86); col += vec3(.26,.44,.78)*.17*air*pow(1.-mu,3.2)*dy*sunI;
    // tunna moln och dis i norr och längs kvällsranden
    float cl = 0., el2 = 0.; if(d.y > .26) cl = smoothstep(.42,.95,d.y+.16*gnoise3(d*3.))*(.55+.9*fbm3(d*vec3(9.,24.,9.))); if(m0g < .62) el2 = smoothstep(.45,.62,fbm3(d*vec3(5.,13.,5.)+4.))*smoothstep(.62,.1,m0g)*.5; col = mix(col, vec3(.60,.55,.53)*dy*sunI*.60, sat(cl*.62+el2*.22)*.50*air);
    col *= mix(1., pow(mu, .55)*1.12, limb); col *= dim; col *= mix(vec3(1.), vec3(.82,.95,1.10)*(.50+1.70*sq(max(m0,0.)))*mix(1., smoothstep(.40,.78,alb.r), .45), cA.a*(1.-dim)); // när dagen släcks blir isen svalare och får form
    // varje punkt vi faktiskt mätt lyser upp sin egen bit av marken
    if(pool > .001){ vec3 lit = vec3(0.); float e = relief; for(int i=0;i<nodeN;i++){ vec3 D = node[i].xyz*1.030 - d; float d2 = dot(D,D); if(d2 > .16) continue; float r = sqrt(d2); vec3 l = D/r; float nl = max(dot(N,l)*.75+.25*max(dot(d,l),0.), 0.); lit += node[i].w*nl*(.0042/(d2+.0016))*sq(1.-smoothstep(.0,.40,r)); } col += alb*lit*warm*pool*1.5*mix(ao,1.,.3); }
    col += alb*vec3(.55,.70,1.)*(.010+.020*pow(1.-mu,2.))*night*ao; col += vec3(.20,.33,.60)*.050*pow(1.-mu,5.)*night; }
  // atmosfärens rand
  float hx = (q-1.)/.0085, lim = q > 1. ? exp(-hx) : 0.; float hi2 = q > 1. ? exp(-(q-1.)/.017) : 0.; float dl0 = smoothstep(-.34,.34,day0); vec3 rim = (vec3(.62,.44,.33)*.28*lim + vec3(.20,.40,.80)*.075*hi2)*dl0*sunI*air*mix(1.,dim,.75);
  float ra = sat(lim*.75*dl0); vec3 outC = rim + vec3(.20,.36,.70)*.030*lim*night; float outA = ra; o = vec4(mix(outC, col, cov), max(cov, outA*(1.-cov))); }`;
export { KM };
