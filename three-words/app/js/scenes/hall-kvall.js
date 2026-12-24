// Kvällen i "notan": samma ljus, samma trä och samma öl som i scenen före. Åtta ölglas på ett bord, ett för varje motor.
// De dricks ur medan mätarna under bordet räknar summan. När frågan är ställd slocknar lampan, och glasen växer till mätrör.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { clamp, ramp, ramp5, lerp, hash, TAU } from '../engine/math.js';
import { drawTexture } from '../lib/studio.js';
import { ROOM_GLSL } from './hall-glas.js';
import { lathe, instanced, SM, HEAD, PREM } from './hall-bygg.js';

export const BIG = [1, 0, 1, 0, 0, 1, 0, 1], OH = BIG.map((b) => (b ? 0.54 : 0.38)), OR = BIG.map((b) => (b ? 0.160 : 0.114)), OL = BIG.map((b) => (b ? (0.160 - 0.112) / 0.54 : (0.114 - 0.080) / 0.38)); // höjd, radie upptill, väggens lutning
const f = (x) => { const s = String(+x.toFixed(4)); return /[.e]/.test(s) ? s : s + '.'; }, LAMPA = [0, 2.10, -0.30], RID = { z: -3.5, w: 14.4, y: -0.8, h: 7.2 }, BORD = { x: 6.0, z: 0.535, d: 0.050 }, SY = 0.80;

// iGl: väggens lutning, ölets yta, skummets tjocklek, kväll (1 ölglas, 0 mätrör). iEx: etikettens ruta, hur mycket av den som sitter, ytans lutning, skummets kupol
const KVALL = /* glsl */`
uniform sampler2D uKvT; uniform vec4 uLm, uOl[8]; uniform float uKv;
const vec3 SOL = vec3(1., .74, .44);
// bordsskivan: oljad ek i stavar längs bordet. l < 0: låt grafikkortet välja skärpa
vec3 tra(vec2 q, float l){ float v = q.y/.262 + .5, i = floor(v), e = (.5 - abs(fract(v) - .5))*.262, h = hash11(i + 4.3); vec2 g0 = vec2(q.x*.075 + h*3.7, q.y*1.25 + h*2.), g1 = vec2(q.x*.36 + h*5., q.y*7.5), g2 = vec2(q.x*1.6 + h, q.y*23.); float a, b, c; if(l < 0.){ a = texture(uN, g0).r; b = texture(uN, g1).g; c = texture(uN, g2).b; } else { a = textureLod(uN, g0, l).r; b = textureLod(uN, g1, l).g; c = textureLod(uN, g2, l).b; }
  float k = sat(.40 + .50*(h - .5) + 1.1*(a - .5) + .75*(b - .5)); return mix(vec3(.070, .030, .012), vec3(.300, .148, .062), k)*(.74 + .52*c)*mix(.30, 1., smoothstep(.0015, .0075, e)); }
// lampans ljus på bordet, och skenet från ridån
vec3 pol(vec2 q){ vec3 l = uLm.xyz - vec3(q.x, SY, q.y); float d2 = dot(l, l); return SOL*uLm.w*3.4*l.y/(d2*sqrt(d2))*(.55 + .45*exp(-q.x*q.x*.5)) + (vec3(1., .40, .10)*(.10 + .16*exp(-sq((q.x + 2.6)/1.5))) + vec3(.05, .16, .9)*.14*exp(-sq((q.x - 2.9)/1.3)))*uKv; }
vec3 ridan(vec3 P, vec3 d, float l){ float t = (${f(RID.z)} - P.z)/min(d.z, -1e-3); vec2 q = P.xy + d.xy*t; return textureLod(uKvT, vec2(q.x/${f(RID.w)} + .5, (q.y - (${f(RID.y)}))/${f(RID.h)}), l).rgb*uKv; }
`;
export const kvallU = () => ({ uKvT: { value: null }, uEt: { value: null }, uLm: { value: new THREE.Vector4(LAMPA[0], LAMPA[1], LAMPA[2], 0) }, uKv: { value: 0 }, uOl: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } });

const glas = /* glsl */`
vec3 skum(vec3 P, vec3 n, vec2 q){ vec3 l = uLm.xyz - P; float d = length(l); l /= d; float b = texture(uN, q*3.1).b, g = texture(uN, q*1.05 + .3).g, w = sat(dot(n, l)*.72 + .28); return vec3(1., .905, .735)*(SOL*uLm.w*2.5*w/(.55 + d*d) + vec3(.20, .135, .080)*uKv)*(.70 + .28*g + .34*b*b); }
flat in vec4 vG, vX; uniform sampler2D uEt;
float Rv(float y){ return vD.x + vG.x*(y - vD.y); }
// det glaset ser: ridån bakom, bordet under, lampan ovanför. Framför, i den mörka salen, två lodräta ljus som ger glaset sina strimmor
vec3 kvall(vec3 P, vec3 d, float l){ vec3 c = vec3(.016, .0095, .006)*uKv; if(d.y < -.004){ float t = (SY - P.y)/d.y; vec2 q = P.xz + d.xz*t; if(abs(q.y) < ${f(BORD.z)} && t < 6.) return tra(q, 3.)*pol(q); }
  if(d.z < -.03) c += ridan(P, d, l); else { float a = d.x/max(d.z, .12), v = smoothstep(-.42, .0, d.y)*smoothstep(1.3, .5, d.y); c += (vec3(1., .80, .54)*2.1*smoothstep(.05, .02, abs(a + .62)) + vec3(1., .56, .22)*.55*smoothstep(.34, .10, abs(a + 1.5)) + vec3(.20, .42, 1.)*.8*smoothstep(.05, .02, abs(a - .95)))*v*uKv; }
  vec3 L = uLm.xyz - P; float a = dot(d, normalize(L)); return c + SOL*uLm.w*(1.4*smoothstep(.93, .965, a) + 11.*smoothstep(.9965, .9985, a)); }
// pappersetiketten: runt magen, nummer och ett märke för vad motorn gör
vec4 etikett(vec3 p, float R){ if(vX.y < .01) return vec4(0.); float w = min(R*1.72, .270), y0 = vD.y*.285, x = atan(p.x, p.z)*R/w + .5, y = (p.y - y0)/w; if(x < 0. || x > vX.y || y < 0. || y > 1.) return vec4(0.); return texture(uEt, (vec2(mod(vX.x, 4.), 1. - floor(vX.x*.25 + .01)) + clamp(vec2(x, y), .004, .996))*vec2(.25, .5)); }
vec3 olglas(){ vec3 d = normalize(vP - vCam), p = vP, P = vP + vO; float H = vD.y, L = vG.y + vX.z*p.x, S = vG.z, Tp = L + S, r = length(p.xz) + 1e-5, y = p.y, ri = Rv(H) - CW; bool lid = y > H - .012 && r < ri + .001 && vN.y > .5, rim = !lid && y > H - .006; vec3 col;
  if(lid && vX.w > .0008){ float q = min(r/ri, .985), dh = -vX.w*1.43*pow(q, 1.6)*pow(max(1. - pow(q, 2.6), .02), -.45)/ri; vec3 n = vec3(-dh*p.x/r, 1., -dh*p.z/r); n.xz += (texture(uN, p.xz*2.7 + vO.x).rg - .5)*.9; return skum(P, normalize(n), p.xz + vO.x); }
  vec3 n = lid ? vec3(0., 1., 0.) : normalize(vec3(p.x/r, -vG.x, p.z/r)); float c = max(-dot(d, n), .02), Fr = fres(c, 1./1.5), Rw = 2.*Fr/(1. + Fr);
  if(rim){ vec3 m = normalize(vec3(p.x/r*.6, .8, p.z/r*.6)); return kvall(P, reflect(d, m), 1.)*.55 + SOL*uLm.w*.45*pow(sat(dot(reflect(d, m), normalize(uLm.xyz - P))), 6.) + vec3(.035, .028, .022)*uKv; }
  if(lid){ // in genom öppningen: ner på skummet eller ut genom bakre väggen
    float t = (Tp - H)/min(d.y, -1e-3); vec3 q = p + d*t; float R = Rv(Tp) - CW; if(S > .002 && dot(q.xz, q.xz) < R*R) return skum(q + vO, normalize(vec3((texture(uN, q.xz*2.7 + vO.x).rg - .5)*.5, 1.).xzy), q.xz + vO.x);
    return kvall(P, d, .6)*.86; }
  vec3 sp = kvall(P, reflect(d, n), 1.)*(y < Tp ? Fr : Rw)*1.25; float an = atan(p.x, p.z);
  if(y < CB){ // foten: tjockt klart glas som samlar ljuset
    float k = smoothstep(0., CB, y), u = abs(dot(n.xz, normalize(vec2(-d.z, d.x)))); vec3 b = kvall(P, normalize(vec3(d.x - n.x*.45, d.y*.4 + .10*(k - .5), d.z - n.z*.45)), 2.); col = b*.55 + mix(vec3(.10, .075, .05), vec3(1., .42, .07), sat((L - CB)*14.))*uLm.w*(.07 + .52*exp(-sq((k - .72)/.20)) + .55*exp(-sq((k - .16)/.10)))*(1. - .75*u*u); return col*(1. - Fr) + sp; }
  if(y < L){ // öl: in genom väggen, ut på andra sidan, bärnsten på vägen
    vec3 e = refract(d, n, 1./1.36), q = p - n*CW; float a2 = dot(e.xz, e.xz) + 1e-5, t = max(-2.*dot(q.xz, e.xz)/a2, .0), bo = 0.; if(e.y < 0.){ float tb = (CB - q.y)/e.y; if(tb < t){ t = tb; bo = 1.; } } vec3 w = q + e*t, m = normalize(vec3(-w.x, 0., -w.z)), ut = refract(e, m, 1.36); if(dot(ut, ut) < .1) ut = reflect(e, m);
    vec3 T = exp(-vec3(.75, 3.1, 14.)*(t + .02)); float h = (y - CB)/max(L - CB, .02), u = dot(n.xz, normalize(vec2(-d.z, d.x))), sid = sat(1. - u*u);
    vec3 bg = bo > .5 ? tra(w.xz + vO.xz, 3.)*pol(w.xz + vO.xz)*.8 : kvall(w + vO, ut, 2.2);
    // ljuset uppifrån silas av skummet och samlas av glaset: mörkast under skummet, ljusast nedåt och på sidan bort från lampan
    float bort = dot(normalize(p.xz + 1e-4), normalize(vO.xz - uLm.xz)); float J = (.34 + .66*smoothstep(1.02, .10, h))*(.62 + .38*bort)*(.35 + .65*sid) + .35*exp(-sq((h - .05)/.10)); col = T*bg*1.15 + vec3(1., .36, .030)*uLm.w*J*.50*(1. - exp(-t*16.)) + vec3(1., .62, .20)*uLm.w*.17*exp(-sq((abs(u) - .80)/.055))*(.4 + .6*smoothstep(1., .2, h));
    float bu = texture(uN, vec2(an*vD.x*2.6 + vO.x, y*1.15 - uW*.075)).b*texture(uN, vec2(an*.9 + vO.x*3., y*.3)).g; col += vec3(1., .66, .25)*uLm.w*.34*smoothstep(.40, .62, bu)*sid; col *= mix(1., .55, smoothstep(L - .030, L, y)*step(.004, S)); col = col*(1. - Fr) + sp; }
  else if(y < Tp && S > .002){ float k = sat((y - L)/max(S, .004)); col = skum(P, normalize(vec3(n.x, .55, n.z)), vec2(an*vD.x, y) + vO.x)*mix(vec3(.80, .58, .30), vec3(.92), smoothstep(0., .55, k))*(.55 + .45*c)*(1. - Fr) + sp; }
  else { // tomt glas ovanför: skummet lämnar spår på väggen
    float t = d.y < 0. ? (Tp - y)/d.y : 1e4, a2 = dot(d.xz, d.xz) + 1e-5, tv = max(-2.*dot(p.xz, d.xz)/a2, 0.); vec3 bg; if(S > .002 && t < tv) { vec3 q = p + d*t; bg = skum(q + vO, vec3(0., 1., 0.), q.xz + vO.x)*.9; } else bg = kvall(P, d, .8)*vec3(.90, .93, .92); float ed = pow(1. - c, 2.4);
    vec2 s = vec2(an*vD.x, y); float hh = y/H, la = smoothstep(.50, .74, texture(uN, s*vec2(1.5, 3.2) + vO.x).g + .22*sin(hh*26. + 2.5*texture(uN, vec2(an*.21, .3 + vO.x)).r) + .12)*smoothstep(.40, .62, texture(uN, s*4.3 + vO.x).b)*smoothstep(H*.975, H*.93, y); la *= .30*vG.w*step(.002, S + .002);
    col = bg*(1. - Rw)*(1. - .30*ed) + sp + vec3(.055, .046, .040)*uKv*ed + skum(P, normalize(n + vec3(0., .4, 0.)), s)*la; }
  return col; }
vec3 medEtikett(vec3 k){ if(vN.y < .5){ vec4 e = etikett(vP, Rv(vP.y)); if(e.a > .003){ vec3 n = normalize(vec3(vP.x, 0., vP.z)); k = mix(k, e.rgb*(vec3(.50, .40, .29)*uKv*(.50 + .50*max(n.z, 0.)) + SOL*uLm.w*.30*sat(.6 + .4*n.z)), e.a); } } return k; }`;
// krokar i cylMat
export const olGlas = {
  vin: 'in vec4 iGl, iEx; flat out vec4 vG, vX;',
  form: `vG = iGl; vX = iEx; { float r0 = length(position.xz), rr = iDim.x + iGl.x*(vP.y - iDim.y); vP.xz = position.xz*rr; vN = normalize(vec3(normal.x, normal.y - iGl.x*step(.5, r0)*step(abs(normal.y), .5), normal.z)); if(position.y > .999 && r0 < .9465 && iEx.w > 0.) vP.y += iEx.w*pow(max(1. - pow(min(r0/.945, 1.), 2.6), 0.), .55); }`,
  huvud: KVALL + glas,
  start: 'if(vG.w > .999){ o = vec4(max(mix(uHaze, medEtikett(olglas()), exp(-length(vP - vCam)*uFog)), 0.), 1.); return; }',
  slut: 'if(vG.w > .001){ col = mix(col*vS.w + ov, medEtikett(olglas()), vG.w)/max(vS.w, .01); ov = vec3(0.); }',
};

// propellern och blixten: samma märken på glasen och i texten
const PROP = 'M50 46C36 42 24 25 33 11C39 1 57 2 61 14C64 25 57 37 53 45Z', BLIXT = 'M60 3L20 57L45 57L37 97L80 39L54 39Z';
const ikon = (g, aux, x, y, s, col) => { g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.translate(-50, -50); g.fillStyle = col; if (aux) g.fill(new Path2D(BLIXT)); else { for (let i = 0; i < 3; i++) { g.save(); g.translate(50, 50); g.rotate((i * TAU) / 3); g.translate(-50, -50); g.fill(new Path2D(PROP)); g.restore(); } g.beginPath(); g.arc(50, 50, 10.5, 0, TAU); g.fill(); } g.restore(); };
const ikonSvg = (aux) => `<svg viewBox="0 0 100 100" style="height:2em;width:2em;flex:none;fill:currentColor">${aux ? `<path d="${BLIXT}"/>` : [0, 120, 240].map((a) => `<path d="${PROP}" transform="rotate(${a} 50 50)"/>`).join('') + '<circle cx="50" cy="50" r="10.5"/>'}</svg>`;
export const medIkon = (aux, html) => `<span style="display:inline-flex;align-items:center;gap:.55em">${ikonSvg(aux)}<span>${html}</span></span>`;
const etikettTex = () => drawTexture(1024, 512, (g) => { g.clearRect(0, 0, 1024, 512); for (let k = 0; k < 8; k++) { const x = (k % 4) * 256, y = k < 4 ? 0 : 256, aux = k > 3; g.fillStyle = '#f3e6c8'; g.beginPath(); g.roundRect(x + 8, y + 8, 240, 240, 26); g.fill(); g.strokeStyle = aux ? '#1f4a7c' : '#8a3d12'; g.lineWidth = 7; g.beginPath(); g.roundRect(x + 21, y + 21, 214, 214, 17); g.stroke(); ikon(g, aux, x + 92, y + 128, aux ? 138 : 134, aux ? '#1f4a7c' : '#8a3d12'); g.fillStyle = '#17130d'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '600 146px Barlow'; g.fillText(String((k % 4) + 1), x + 190, y + 180); } });
// ridån och lamporna i mörkret bakom bordet, långt utanför skärpan. Ritas en gång, vid laddningen
const RIDA = `const float KW = ${f(RID.w)}, KH = ${f(RID.h)}, KY = ${f(RID.y)}; float h1(float p){ p = fract(p*.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  void main(){ vec2 P = vec2((vUv.x - .5)*KW, vUv.y*KH + KY); float x = P.x, h = P.y; vec3 c = vec3(0.); float a = x*6.1 + 1.6*sin(x*.66 + .7) + 1.0*sin(x*1.74 + 1.9) + .22*sin(h*.6 + x*.9), top = .5 + .5*sin(a), lu = cos(a);
    const vec4 LY[7] = vec4[7](vec4(-5.4, 1.05, 1.0, 0.), vec4(-3.35, .95, .95, 0.), vec4(-1.55, .80, .52, 0.), vec4(.15, .8, .30, 0.), vec4(1.75, .75, .46, 1.), vec4(3.45, .95, .95, 1.), vec4(5.4, 1.05, 1., 1.));
    for(int i = 0; i < 7; i++){ vec4 l = LY[i]; float dx = x - l.x, w = l.y*(.62 + .34*max(h, 0.)), g = exp(-dx*dx/(w*w)), b = smoothstep(-.5, .9, h)/(1. + pow(max(h, 0.)/2.75, 2.6)), sk = mix(.16, 1., pow(top, 1.7))*sat(.66 - .42*lu*clamp(dx*1.3, -1., 1.)); c += (l.w < .5 ? vec3(1., .315, .045)*1.0 : vec3(.030, .135, .92)*.95)*g*b*sk*l.z; }
    c += vec3(1., .36, .08)*.035*exp(-sq((x + 2.2)/3.6) - sq((h - 1.4)/2.)) + vec3(.03, .10, .6)*.03*exp(-sq((x - 4.)/2.4) - sq((h - 1.4)/2.));
    // två slingor med glödlampor, som mjuka cirklar
    for(int s = 0; s < 2; s++) for(int i = 0; i < 26; i++){ float k0 = float(i), S = float(s), u = (k0 + .5 + .3*(h1(k0 + S*31.) - .5))/26., X = (u - .5)*15. + S*.31, k = fract(u*(S < .5 ? 3. : 2.) + S*.35) - .5; vec2 B = vec2(X, (S < .5 ? 2.42 : 3.25) + (S < .5 ? 2.3 : 2.6)*k*k + .06*h1(k0*3.1 + S)); float r = S < .5 ? .088 : .108, d = length(P - B)/r, am = (.55 + .6*h1(k0*7.7 + S*5.))*(S < .5 ? 1.5 : 1.0); vec3 col = X > 2.6 && h1(k0*1.9 + S) > .45 ? vec3(.30, .52, 1.) : vec3(1., .56, .22); c += col*am*(smoothstep(1.06, .90, d)*(.72 + .42*smoothstep(.45, .95, d)) + .030*exp(-d*.42)); }
    c *= .70*smoothstep(1., .93, vUv.y); o = vec4(c, 1.); }`;

const VS = 'out vec3 vW, vN, vL; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vL = position; vN = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*viewMatrix*w; }';
export class Kvall {
  constructor(ctx, u, G) {
    const rt = (this.rt = hdrTarget(2048, 1024, { mips: true, min: THREE.LinearMipmapLinearFilter })), ps = new Pass(RIDA); ps.render(ctx.r, rt); ps.dispose(); u.uKvT.value = rt.texture; this.et = etikettTex(); u.uEt.value = this.et; this.u = u; this.grp = new THREE.Group(); G.add(this.grp); this.uA = { value: 1 };
    const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.frustumCulled = false; this.grp.add(o); return o; }, U = { ...u, uA: this.uA };
    // ridån är större än sin bild: utanför den fortsätter mörkret
    this.rid = add(new THREE.PlaneGeometry(26, 15), SM({ uniforms: U, ...PREM, depthWrite: true, vertexShader: VS, fragmentShader: `${HEAD} uniform sampler2D uKvT; uniform float uKv, uA; in vec3 vW, vN, vL; out vec4 o; void main(){ vec2 q = vec2(vW.x/${f(RID.w)} + .5, (vW.y - (${f(RID.y)}))/${f(RID.h)}); o = vec4(texture(uKvT, q).rgb*uKv*step(q.y, 1.), uA); }` }), 0, 6.7, RID.z); this.rid.renderOrder = -4;
    // bordet
    this.bord = add(new THREE.BoxGeometry(BORD.x * 2, BORD.d, BORD.z * 2), SM({ uniforms: U, defines: { NOTAN: 1 }, vertexShader: VS, fragmentShader: `${HEAD}${ROOM_GLSL}${KVALL} uniform float uA; in vec3 vW, vN, vL; out vec4 o; void main(){ if(uA < .999 && hash12(gl_FragCoord.xy + fract(uW*7.13)*61.) > uA) discard; vec3 V = vW - cameraPosition; float D = length(V); V /= D; vec3 n = normalize(vN), col; vec2 q = vW.xz;
      if(n.y > .5){ vec3 L = pol(q); // glasen: skugga närmast foten, och bärnstensfärgat ljus bort från lampan
        for(int i = 0; i < 8; i++){ vec4 g = uOl[i]; vec2 r = q - vec2(g.x, 0.); float d = length(r); L *= mix(1., mix(.22, 1., smoothstep(g.y*.90, g.y*1.45, d)), uKv); vec2 a = normalize(vec2(g.x, 0.) - uLm.xz); float s = dot(r, a), b = abs(dot(r, vec2(-a.y, a.x))), len = g.y + .62*length(vec2(g.x, 0.) - uLm.xz), m = smoothstep(g.y*1.05, g.y*.70, b)*smoothstep(0., g.y, s)*smoothstep(len, len*.35, s); L *= 1. - .50*m; L += vec3(1., .43, .07)*uLm.w*g.z*m*(.55*exp(-sq(b/(g.y*.42))) + .22)*exp(-max(s - g.y, 0.)*2.6); }
        vec3 wd = tra(q, -1.); col = wd*L; vec3 m = normalize(vec3((texture(uN, q*vec2(.9, 6.)).rg - .5)*vec2(.012, .05), 1.).xzy), rd = reflect(V, m); float Fr = .035 + .965*pow(1. - max(-dot(V, m), 0.), 5.); rd.y = abs(rd.y); vec3 sp = ridan(vW, rd, 3.4);
        // glasens spegelbild i lacken
        float t = -q.y/min(rd.z, -1e-3); if(q.y > 0. && rd.z < 0.){ float x = q.x + rd.x*t, y = rd.y*t; for(int i = 0; i < 8; i++){ vec4 g = uOl[i]; float k = smoothstep(g.y, g.y*.80, abs(x - g.x))*smoothstep(g.w + .02, g.w - .02, y); sp = mix(sp, mix(vec3(.05, .04, .03), vec3(1., .47, .075), g.z)*uLm.w*.62, k*.85); } }
        col += sp*Fr*1.15; }
      else { float h = (SY - vW.y)/${f(BORD.d)}; col = tra(vec2(vW.x, .11 + h*.05), -1.)*(vec3(.30, .22, .15)*uKv + SOL*uLm.w*.10)*mix(1., .35, h) + vec3(1., .72, .42)*uLm.w*.16*exp(-h*9.)*exp(-vW.x*vW.x*.12); }
      o = vec4(max(mix(uHaze, col, exp(-D*uFog)), 0.), 1.); }` }), 0, SY + 0.0025 - BORD.d / 2, 0);
    // lampan: en skärm av grön emalj, vit inuti
    this.lamp = new THREE.Group(); this.grp.add(this.lamp); const sk = lathe([[0.330, 0, 1, -0.3], [0.334, 0.012, 1, 0.3], [0.312, 0.060, 0.8, 0.6], [0.250, 0.125, 0.62, 0.78], [0.160, 0.180, 0.45, 0.9], [0.075, 0.212, 0.5, 0.86], [0.050, 0.230, 1, 0.2], [0.046, 0.300, 1, 0.1], [0.018, 0.318, 0.2, 1], [0.006, 0.330, 1, 0], [0.006, 6, 1, 0]], 72);
    const lm = SM({ uniforms: U, side: THREE.DoubleSide, vertexShader: VS, fragmentShader: `${HEAD} uniform vec4 uLm; uniform float uKv, uA; in vec3 vW, vN, vL; out vec4 o; void main(){ vec3 V = normalize(vW - cameraPosition), n = normalize(vN); vec3 c; if(gl_FrontFacing){ float r = pow(1. - abs(dot(V, n)), 3.); vec3 h = normalize(normalize(vec3(-.6, .35, .8)) - V); c = vec3(.012, .052, .036)*(.35 + .65*n.y)*uKv*.9 + vec3(1., .42, .12)*uKv*(.10*r*sat(-n.x*.8 + .5) + .28*pow(sat(dot(n, h)), 60.)) + vec3(.06, .18, .9)*uKv*.10*r*sat(n.x) + vec3(1., .66, .34)*uLm.w*.9*smoothstep(.013, .002, vL.y); } else { float k = vL.y/.23; c = vec3(1., .66, .32)*uLm.w*mix(1.25, .75, sat(k)); } o = vec4(c*uA, 1.); }` }); const dome = new THREE.Mesh(sk, lm), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 16), SM({ uniforms: U, vertexShader: VS, fragmentShader: `${HEAD} uniform vec4 uLm; in vec3 vW, vN, vL; out vec4 o; void main(){ o = vec4(vec3(1., .74, .42)*(.02 + 5.*uLm.w), 1.); }` })); bulb.position.y = 0.055; for (const o of [dome, bulb]) { o.frustumCulled = false; this.lamp.add(o); }
  }
  // klunkarna: varje glas dricks ur i sin egen takt, och alla är tomma när frågan kommer
  static niva(i, t, a, b) { const n = BIG[i] ? 4 : 3, per = (b - a) / n; let v = 1, sl = 0; for (let j = 0; j < n; j++) { const x = t - (a + per * (j + 0.62 * hash(i * 7.3 + j * 1.9))); if (x <= 0) continue; v -= ramp5(x, 0, 0.62) / n; if (x < 2.4) sl += Math.sin(x * 15 + i) * Math.exp(-x * 2.6) * ramp(x, 0, 0.15) * 0.055; } return [Math.max(0, v), sl]; }
  // syns: från scenens första bild, också innan lampan är tänd. Den svarta ridån döljer salen. k: 1 kväll, 0 sal. lj: lampan
  stall(syns, k, lj, up) { const u = this.u; this.grp.visible = syns; u.uKv.value = syns ? k : 0; u.uLm.value.set(LAMPA[0], LAMPA[1] + up, LAMPA[2], syns ? lj : 0); this.lamp.position.set(LAMPA[0], LAMPA[1] + up, LAMPA[2]); }
  dispose() { this.rt.dispose(); this.et.dispose(); }
}
