// 4 180 batterier. Varje batteri är en ren funktion av tiden: var det är, hur det lutar, om det lyser.
// Vågen är en rulle, som en upprullad matta av batterier: den rullar ut sina egna led över golvet.
// Kaos i rullen, perfekt ordning efter den. Några eftersläntrare hoppar ned i sina luckor, och ett sista.
import * as THREE from 'three';
import { hdrTarget } from '../../engine/core.js';
import { drawTexture } from '../../lib/studio.js';
import { lathe } from './form.js';
import { LJUS, FIELD } from './ljus.js';

export const NMAX = 10260, FILM_N = FIELD.cols * FIELD.rows; // 4 180
export const LAST = { col: 17, row: 61, dur: 0.66 };          // det sista batteriet och hur länge det flyger
export const WAVE = { dur: 2.95, last: 3.06 };                 // sekunder från "pour" tills vågen är slut, och tills sista batteriet står
const f = (x) => Number(x).toFixed(5);
const BAT = /* glsl */`
#define BH .0505
uniform float bT, uW, uMode, uPour, uDrop, uPulse, uGen; uniform vec2 uLit;
const vec2 F0_ = vec2(FX0, FZ0), FS_ = vec2(${f((FIELD.cols - 1) * FIELD.d)}, ${f((FIELD.rows - 1) * FIELD.d)}); const vec2 DW = vec2(-.61982, -.78475), LAT = vec2(.78475, -.61982);
const float S0 = -1.05, SL = 3.10, WD = ${f(WAVE.dur)}, WP = 1.45, DL = .050;
vec2 cell(int id){ int c = id/${FIELD.rows}; return vec2(float(c), float(id - c*${FIELD.rows})); }
mat3 rotAA(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1. - c; return mat3(c + a.x*a.x*k, a.y*a.x*k + a.z*s, a.z*a.x*k - a.y*s, a.x*a.y*k - a.z*s, c + a.y*a.y*k, a.z*a.y*k + a.x*s, a.x*a.z*k + a.y*s, a.y*a.z*k - a.x*s, c + a.z*a.z*k); }
// rullen vid tiden t: läge och lutning för mattans punkt s i den smala strimman l
void rulle(float s, float l, float sa, float sb, float off, float t, vec3 h, vec3 h2, float hold, out vec3 p, out mat3 Q){
  float x = clamp((t - uPour)/WD, 0., 1.), sf = S0 + SL*(1. - pow(1. - x, WP)) + off; float a = min(sf, sb - .02), Lr = sb - max(a, sa), b0 = max(a, sa); float R0 = sqrt(Lr*DL/PI) + .012; float q = max(s - b0, 0.);
  float R = sqrt(max(Lr - q, 0.)*DL/PI) + .012, ph = max(sa - sf, 0.)/R0 + 2.*sqrt(PI/DL)*(sqrt(Lr) - sqrt(max(Lr - q, 0.))); q += max(sa - sf, 0.); ph = max(ph, hold); R = max(R, R0*step(.01, hold));
  float k = max(smoothstep(.015, .26, q), step(.01, hold)); float up = -cos(ph); R *= 1. + k*(h.x*.55 - .16 + .75*pow(h2.z, 9.)*max(up, 0.));
  float ps = sf + .02 + R*sin(ph) + k*(h2.x - .5)*.13, y = R0 - R*cos(ph) + k*(h.z - .35)*.045 + k*.018*sin(t*13. + h2.y*40.); float pl = l + k*((h.y - .5)*.16 + .02*sin(t*7. + h.z*50.));
  vec2 g = F0_ + FS_ + DW*ps + LAT*pl; p = vec3(g.x, y, g.y); vec3 ax = normalize(vec3(h.x, h.y, h2.x) - .5 + 1e-3); Q = rotAA(ax, k*((h.z - .5)*5. + (h2.y - .3)*13.*max(uPour + WD*.7 - t, 0.)*.6 + q*9.*(h2.x - .5)))*rotAA(vec3(LAT.x, 0., LAT.y), ph); }
// st: x ljus, y dött (grått), z blixt när det landar, w 1 = står, 0..1 = i luften
void bat(int id, out vec3 p, out mat3 R, out vec4 st){
  float fi = float(id); vec2 c = cell(id), g = F0_ + c*PITCH; vec3 h = hash31(fi*1.371 + 3.1), h2 = hash31(fi*2.113 + 17.7); g += (h.xy - .5)*.0010; float yaw = (h2.x - .5)*.34 + .25; mat3 Q = mat3(1.), Y = rotAA(vec3(0., 1., 0.), yaw); p = vec3(g.x, 0., g.y); float stand = 1., fl = 0., on = 1., age = 1e3;
  if(uMode < .5){
    vec2 rel = g - F0_ - FS_; float s = dot(rel, DW), l = dot(rel, LAT), off = .055*sin(l*4.3 + .8) + .030*sin(l*10.1 + 2.2) + .012*sin(l*23. + 1.); vec2 r0 = -l*LAT/DW, r1 = (-FS_ - l*LAT)/DW; float sa = max(r0.x, r0.y) - .001, sb = max(min(r1.x, r1.y), sa) + .03;
    float e = clamp((s - off - S0)/SL, 0., 1.), Ti = uPour + WD*(1. - pow(1. - e, 1./WP)); bool last = c == vec2(${LAST.col}., ${LAST.row}.), late = h2.y < .030 || last; float dur = .40, Tl = Ti; if(late) Tl = min(Ti + .20 + .55*h2.z, uPour + WD + .02*h.x); if(last){ Tl = uPour + ${f(WAVE.last)}; dur = ${f(LAST.dur)}; }
    age = bT - Tl; if(bT < uPour) on = 0.;
    if(age < 0.){ stand = 0.; float hold = 0.; float t0 = bT; if(late && Tl - dur > Ti - .45){ hold = smoothstep(Ti - .5, Ti - .1, bT)*2.75; t0 = min(bT, Tl - dur); } rulle(s, l, sa, sb, off, t0, h, h2, hold, p, Q); fl = 0.; on *= .20 + .55*step(.80, h.z) + .25*sin(bT*21. + h.x*60.)*h.y;
      if(late && bT > Tl - dur){ float u = 1. + age/dur; vec3 a = p; p = mix(a, vec3(g.x, 0., g.y), vec3(u, u*u, u)); p.y += 4.*u*(1. - u)*(last ? .27 : .085 + .10*h.x); float v = 1. - u; Q = rotAA(normalize(vec3(h.x - .5, .12, h.y - .5)), v*(last ? 12.6 : 7. + 6.*h.z)*(1. - .35*u))*mat3(1.); if(last) on = .9; } }
    else { float d = exp(-age*8.5); Q = rotAA(normalize(vec3(h.x - .5, 0., h.y - .5 + 1e-3)), .105*d*sin(age*34. + 1.1*h.z)); p.y = .0045*abs(sin(age*21.))*exp(-age*11.); fl = exp(-age*5.5); on = smoothstep(0., .10, age); }
    if(uGen < .5){ } }
  float lit = on*(.62 + .06*sin(uW*1.7 + h.x*6.28)*h.y);
  // strömmen som samlar sig mot lampan
  float dp = length((g - vec2(FX0, FZ0))*vec2(1., 1.)); float tp = bT - uPulse - (2.0 - dp)*.36; lit += on*1.1*smoothstep(-.10, .0, tp)*exp(-max(tp, 0.)*5.);
  // när de slocknar: en våg från det bortre högra hörnet mot de 240 som blir kvar längst fram
  vec2 r = vec2(c.x, ${f(FIELD.rows - 1)} - c.y); bool keep = r.x < uLit.x && r.y*uLit.x + r.x < uLit.y; float dead = 0.; if(uDrop > -1e3 && !keep){ float sd = (FS_.x - c.x*PITCH)*.42 + c.y*PITCH*.907; float td = uDrop + 1.92*(1. - pow(max(1. - sd/2.0, 0.), .72)) + h.z*.10; float a = bT - td; if(a > 0.){ float fk = a < .16 ? .35 + .65*step(.5, fract(a*19. + h.x)) : 0.; lit *= mix(fk, 0., smoothstep(.05, .20, a)); dead = smoothstep(.02, .42, a); if(uMode < .5) Q = rotAA(normalize(vec3(h.y - .5, 0., h.x - .5 + 1e-3)), .045*exp(-a*8.)*sin(a*30.))*Q; } }
  if(keep && uDrop > -1e3) lit *= 1. + .55*smoothstep(uDrop + 1.7, uDrop + 2.5, bT);
  R = Q*Y; if(uMode < .5 && age < 0.){ float tl = sqrt(max(1. - R[1].y*R[1].y, 0.)); p.y += max(-(min(0., BH*R[1].y) + p.y - .00725*tl), 0.); } st = vec4(max(lit, 0.), dead, fl, stand); }
`;

// Profiler i mm: skarp kant mellan avsnitten. del 0 stål, 1 etikett, 2 lysande ring
const P0 = [[0, [[0, 0.35], [4.4, 0.35], [4.9, 0.05], [5.7, 0], [6.05, 0.25]]], [1, [[6.05, 0.3], [6.75, 0.42], [7.12, 0.8], [7.25, 1.5]]], [1, [[7.25, 1.5], [7.25, 17], [7.25, 33], [7.25, 47.6]]], [1, [[7.25, 47.6], [7.13, 48.4], [6.8, 48.85], [6.2, 49.0], [5.75, 48.85]]], [2, [[5.75, 48.8], [5.6, 48.5], [5.0, 48.5]]], [3, [[5.0, 48.55], [3.7, 48.62]]], [0, [[3.7, 48.6], [3.45, 48.95], [2.95, 49.15], [2.78, 49.5]]], [0, [[2.78, 49.5], [2.72, 50.1], [2.45, 50.42], [1.4, 50.52], [0, 50.55]]]];
const P1 = [[1, [[5.8, 0.05], [6.9, 0.5], [7.25, 1.5]]], [1, [[7.25, 1.5], [7.25, 47.7]]], [1, [[7.25, 47.7], [6.75, 48.85], [5.75, 48.9]]], [2, [[5.75, 48.6], [5.0, 48.5]]], [3, [[5.0, 48.55], [3.6, 48.6]]], [0, [[3.6, 48.6], [2.8, 49.4], [2.6, 50.3], [0, 50.55]]]];
const P2 = [[1, [[6.6, 0.1], [7.25, 1.6], [7.25, 47.7], [6.5, 49]]], [2, [[6.0, 48.9], [4.95, 48.8]]], [3, [[4.95, 48.8], [3.4, 48.8]]], [0, [[3.4, 48.9], [2.6, 50.3], [0, 50.5]]]];
function batGeo(P, segs) { const p = [], n = [], i = [], d = []; let at = 0; for (const [m, s] of P) { const g = lathe([s.map(([r, y]) => [r / 1000, y / 1000])], segs); p.push(...g.p); n.push(...g.n); for (let k = 0; k < g.p.length / 3; k++) d.push(m, g.uv[k * 2]); for (const k of g.i) i.push(k + at); at += g.p.length / 3; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('del', new THREE.Float32BufferAttribute(d, 2)); g.setIndex(i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); const a = new THREE.InstancedBufferAttribute(new Float32Array(NMAX), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iid', a); g.instanceCount = 0; return g; }

// Etiketten. Påhittat märke utan logga: rött foliefält, gräddvit krage, energin i stora siffror. Alfa = hur metallisk ytan är.
const label = (volt, kj) => drawTexture(1024, 1024, (g, w, h) => {
  const mm = h / 50.5, Y = (v) => h - v * mm; g.fillStyle = '#c8341a'; g.fillRect(0, 0, w, h); const rect = (a, b, c) => { g.fillStyle = c; g.fillRect(0, Y(b), w, (b - a) * mm); };
  rect(0, 9.6, '#efe2c8'); rect(10.5, 10.95, '#efe2c8'); rect(0, 0.9, '#8e8a84');
  for (const o of [0, 0.5]) { const x = (o + 0.25) * w; g.fillStyle = '#efe2c8'; g.fillRect(x - 1.9 * mm, Y(45.2) - 0.42 * mm, 3.8 * mm, 0.84 * mm); g.fillRect(x - 0.42 * mm, Y(45.2) - 1.9 * mm, 0.84 * mm, 3.8 * mm); g.fillStyle = '#c8341a'; g.fillRect(x - 1.9 * mm, Y(5.2) - 0.42 * mm, 3.8 * mm, 0.84 * mm);
    g.save(); g.translate(x, Y(27)); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#f3e7cf'; g.font = `600 ${10.6 * mm}px Barlow, sans-serif`; g.fillText(kj, 0, 3.0 * mm); g.font = `500 ${2.7 * mm}px Barlow, sans-serif`; g.fillText('AA   ' + volt, 0, 7.2 * mm); g.restore(); }
});

const VS = /* glsl */`in float iid; in vec2 del; out vec3 vP, vN, vL; out float vU; flat out int vD; flat out vec4 vS, vA; flat out vec3 vB; flat out vec2 vC; flat out float vI, vO; ${LJUS} ${BAT}
  void main(){ int id = int(iid + .5); vec3 p; mat3 R; vec4 st; bat(id, p, R, st); vec3 P = p + R*position; vP = P; vN = R*normal; vL = position; vU = del.y; vD = int(del.x + .5); vS = st; vI = iid; vC = cell(id); vec3 q = vec3(p.x, 0., min(p.z, ZF - .1)); vA = textureLod(B0, cycUV(q), 0.); vec4 b = textureLod(B1, cycUV(q), 0.); vB = b.rgb; vec2 fu = fieldUV(p.xz); vO = textureLod(tState, fu, 1.4).r; gl_Position = projectionMatrix*viewMatrix*vec4(P, 1.); if(st.x <= 0. && uMode < .5 && bT < uPour) gl_Position = vec4(2., 2., 2., 1.); }`;
const FS = /* glsl */`in vec3 vP, vN, vL; in float vU; flat in int vD; flat in vec4 vS, vA; flat in vec3 vB; flat in vec2 vC; flat in float vI, vO; out vec4 o; ${LJUS} uniform sampler2D tLab; uniform float uRing;
  void main(){ vec3 N = normalize(vN), V = normalize(camP - vP); if(dot(N, V) < -.2) N = -N; float dz = max(.049 - vL.y, 0.), st = vS.w, dn = vO*st, pp = PITCH*uPxr/length(camP - vP), sm = smoothstep(8.5, 4., pp); vec3 alb, f0; float ro, met; vec3 h = hash31(vI*3.3 + 1.); vec3 LB = lBatt*vec3(1.);
    if(vD == 1){ vec4 t = texture(tLab, vec2(vU*1., vL.y/.0505)); alb = t.rgb; float red = smoothstep(.10, .45, alb.r - alb.g*1.2); met = red*.62; ro = mix(.30, .23, red) + .05*h.x; f0 = mix(vec3(.045), alb*1.15, met); vec3 gr = vec3(dot(alb, vec3(.3,.6,.1)))*.50 + .145; alb = mix(alb, gr*vec3(.96,.99,1.03), vS.y); f0 = mix(f0, vec3(.05), vS.y); met *= 1. - vS.y; ro = mix(ro, .62, vS.y); }
    else if(vD == 2){ alb = vec3(.55,.50,.42); met = 0.; f0 = vec3(.04); ro = .4; alb *= mix(1., .62, vS.y); }
    else if(vD == 3){ alb = vec3(.022,.020,.020); met = 0.; f0 = vec3(.04); ro = .42; }
    else { alb = vec3(0.); met = 1.; f0 = mix(vec3(.62,.60,.57), vec3(.47,.47,.475), vS.y); ro = mix(.17, .34, vS.y) + .08*h.y; }
    if(vD < 2) ro = mix(ro, .46, sm*.75); // små batterier får mattare blänk, annars gnistrar varje kant för sig
    float up = N.y*.5 + .5, sd = 1. - sat(N.y); vec2 fq = fieldUV(vP.xz + normalize(vN.xz + 1e-4)*PITCH*.95); float occ = st*min(textureLod(tState, fq, 0.).r*.65 + textureLod(tState, fieldUV(vP.xz + normalize(vN.xz + 1e-4)*PITCH*2.2), 1.).r*.35, 1.); dn = occ; float ao = mix(1., .035 + .965*exp(-dz*78.), occ*sd); ao *= mix(1., .55 + .45*smoothstep(.0, .022, vL.y), st*sd); if(vD == 0 && N.y < 0.) ao *= mix(1., .1, st);
    float sW = batSh(vP, D_WIN, vC, st), sS = batSh(vP, D_SPOT, vC, st); vec3 l = P_LAMP - vP; float d2 = dot(l, l); l /= sqrt(d2); float sB = batSh(vP, l, vC, st);
    vec3 dw = lWin*vA.b/D_WIN.y, ds = lSpot*vA.a*spotMask(vP)/D_SPOT.y, db = lBulb*vB.g/max(l.y, .12);
    vec3 E = (lAmb*vA.r*mix(.62, 1., up*up) + lSoft*vA.g*mix(.42, 1., sat(N.y*.7 + .3)))*ao + dw*sat(dot(N, D_WIN))*sW + ds*sat(dot(N, D_SPOT))*sS + db*sat(dot(N, l))*sB + lWin*(.05 + .10*vA.b*sd)*ao + lBath*.03*ao;
    vec3 lt = normalize(vec3(0., .62, .30) - vP); E += lBath*(vB.r*mix(.5, 1., up) + .11*sat(dot(N, lt) + .35)/(1. + 1.2*sq(vP.z - .3)))*ao;                  // skenet från karet
    vec3 R = reflect(-V, N); float nv = sat(dot(N, V)); float esc = mix(1., smoothstep(-.004, .012, R.y*.0095/max(length(R.xz), .05) - dz + .004), dn*sd); vec3 env = envR(vP + vec3(0.,.02,0.), vec3(R.x, abs(R.y) + .02, R.z), ro, 1.);
    { float tz = (.42 - vP.z)/min(R.z, -.02); vec3 q = vP + R*tz; float ab = exp(-sq(q.x/.85))*smoothstep(.56, .74, q.y)*exp(-max(q.y - .7, 0.)*1.5); float tb = step(R.z, -.05); env += lBath*ab*.55*tb; vec2 e = (q.xy - vec2(0., .44))/vec2(.93, .28); env = mix(env, lWin*.045 + lBath*.03 + lSoft*.6 + lBulb*.05, tb*smoothstep(1.05, .92, length(e))*.9); }
    vec3 nb = LB*vS.x*exp(-dz*160.)*.10*mix(vec3(1.), vec3(.9,.4,.3), .5) + (dw*.02 + db*.03)*vec3(.7,.3,.2);
    vec3 F = f0 + (max(vec3(1. - ro), f0) - f0)*pow(1. - nv, 5.); vec3 col = alb*(1. - met)*E + mix(nb*ao, env, esc)*F*mix(1., ao, .5);
    col += (dw*specL(N, V, D_WIN, max(ro, .10), f0)*sW + ds*specL(N, V, D_SPOT, max(ro, .10), f0)*sS + db*specL(N, V, l, max(ro, .10), f0)*sB); if(met > .1) col += alb*met*E*.38;
    // ljuset i ringen vid pluspolen
    float lit = vS.x + vS.z*1.6; float rg = vD == 2 ? 1. : 0.; vec3 hot = mix(LB, vec3(dot(LB, vec3(.33))), .12*sat(lit - .6)); float rr = length(vL.xz); col += hot*lit*(mix(rg*2.3, vD == 2 || vD == 3 ? .56 : 0., sm) + (vD == 0 && vL.y > .04 ? .20*sat(1. - (vL.y - .0486)/.0014) + .012 : 0.) + (vD == 3 ? .30*smoothstep(.0036, .0050, rr) : 0.))*uRing; if(vD == 1) col += alb*hot*lit*(1.5*smoothstep(.0068, .0057, rr) + .10*exp(-dz*200.)*st)*uRing;
    // på håll är ringen tunnare än en bildpunkt: då lyser hela locket med samma ljusmängd (sm ovan), och ännu längre bort tar medelfärgen över
    float far = st*farK(pp, V.y); if(far > .001){ vec3 Em = lAmb*vA.r*.8 + lSoft*vA.g*.8 + dw*D_WIN.y + ds*D_SPOT.y + db*max(l.y, 0.) + lBath*vB.r; col = mix(col, farC(Em, envR(vP + vec3(0.,.02,0.), vec3(-V.x, abs(V.y) + .02, -V.z), .35, 1.), vS.y, hot*lit*uRing), far); }
    o = vec4(enc(col), mix(.16 + .22*sat(lit), 1., uMir)); }`;

// Samma landningstider som i shadern, för räkneverket i bild
function landings() { const fr = (x) => x - Math.floor(x), h31 = (p) => { let a = fr(p * 0.1031), b = fr(p * 0.103), c = fr(p * 0.0973); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return [fr((a + b) * c), fr((a + c) * b), fr((b + c) * a)]; };
  const T = [], W = (FIELD.cols - 1) * FIELD.d, H = (FIELD.rows - 1) * FIELD.d; for (let id = 0; id < FILM_N; id++) { const c = Math.floor(id / FIELD.rows), r = id % FIELD.rows, h = h31(id * 1.371 + 3.1), h2 = h31(id * 2.113 + 17.7), x = c * FIELD.d + (h[0] - 0.5) * 0.001 - W, z = r * FIELD.d + (h[1] - 0.5) * 0.001 - H, s = x * -0.61982 + z * -0.78475, l = x * 0.78475 + z * -0.61982, off = 0.055 * Math.sin(l * 4.3 + 0.8) + 0.03 * Math.sin(l * 10.1 + 2.2) + 0.012 * Math.sin(l * 23 + 1), e = Math.min(1, Math.max(0, (s - off + 1.05) / 3.1)), Ti = WAVE.dur * (1 - Math.pow(1 - e, 1 / 1.45)); let t = Ti; if (h2[1] < 0.03) t = Math.min(Ti + 0.2 + 0.55 * h2[2], WAVE.dur + 0.02 * h[0]); if (c === LAST.col && r === LAST.row) t = WAVE.last; T.push(t); } return Float32Array.from(T).sort(); }

export class Batteries {
  constructor(ctx, U) {
    this.ctx = ctx; const V = (value) => ({ value }), q = ctx.q.name, hi = q === 'ultra' || q === 'high'; this.S = hdrTarget(FIELD.tw, FIELD.th, { mips: true, min: THREE.LinearMipmapLinearFilter }); U.tState.value = this.S.texture; this.U = U;
    this.u = { ...U, tLab: V(label(ctx.tr({ sv: '1,5 V', en: '1.5 V' }), '14 kJ')), bT: V(0), uW: V(0), uMode: V(1), uPour: V(0), uDrop: V(-1e4), uPulse: V(1e4), uGen: V(0), uLit: V(new THREE.Vector2(20, 240)), uRing: V(1) };
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: VS, fragmentShader: FS }); this.mat = mat; const seg = { ultra: [40, 20, 10], high: [30, 16, 8], med: [22, 12, 7], low: [16, 9, 6] }[q];
    this.lod = [batGeo(P0, seg[0]), batGeo(P1, seg[1]), batGeo(P2, seg[2])].map((g) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; }); this.all = new THREE.Mesh(batGeo(P2, 6), mat); this.all.frustumCulled = false; this.all.visible = false; const a = this.all.geometry.attributes.iid; for (let i = 0; i < NMAX; i++) a.array[i] = i; a.setUsage(THREE.StaticDrawUsage); a.needsUpdate = true;
    this.land = landings(); this.group = new THREE.Group(); this.group.add(...this.lod, this.all); this.px = hi ? [30, 10] : [36, 12]; this.n = 0;
    // en liten karta över fältet: står det ett batteri här, och lyser det?
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NMAX * 3), 3)); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); this.pts = new THREE.Points(pg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...this.u, tState: V(null) }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `out vec4 vS; ${LJUS} ${BAT} void main(){ vec3 p; mat3 R; vec4 st; bat(gl_VertexID, p, R, st); vS = vec4(st.w > .5 ? 1. : .55*exp(-p.y*9.), (st.x + st.z*1.4)*(st.w > .5 ? 1. : .5*exp(-p.y*6.)), st.z, 1.); if(uMode < .5 && bT < uPour) vS = vec4(0.); gl_Position = vec4(fieldUV(p.xz)*2. - 1., 0., 1.); gl_PointSize = 1.; }`, fragmentShader: 'precision highp float; in vec4 vS; out vec4 o; void main(){ o = vS; }' })); this.pts.frustumCulled = false; this.ps = new THREE.Scene(); this.ps.add(this.pts); this.cam0 = new THREE.Camera();
  }
  // mode 0: filmens förlopp. mode 1: alla står redan. n: antal. lit: hur många som lyser kvar
  update({ t, w, mode = 1, n = FILM_N, lit = 240, pour = 0, drop = -1e4, pulse = 1e4, flying = false }) { const u = this.u; u.bT.value = t; u.uW.value = w % 1000; u.uMode.value = mode; u.uPour.value = pour; u.uDrop.value = drop; u.uPulse.value = pulse; const W = Math.max(1, Math.round(Math.sqrt((lit * 5) / 3))); u.uLit.value.set(W, lit); this.n = Math.min(NMAX, Math.max(0, Math.round(n))); this.flying = flying; this.U.uField.value = this.n > 0 ? 1 : 0; this.U.uGn.value = this.gn = this.n > 0 ? Math.ceil((Math.ceil(this.n / FIELD.rows) + 4) / 16) : 0; } // uGn: så många block om 16 kolumner som är i bruk
  // hur många som står upp vid tiden t
  count(t) { const a = t - this.u.uPour.value; let lo = 0, hi = this.land.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.land[m] <= a) lo = m + 1; else hi = m; } return lo; }
  // välj detaljnivå efter storlek i bild, hoppa över det som är utanför
  cull(cam, h) {
    const n = this.n, A = this.lod.map((m) => m.geometry.attributes.iid), k = [0, 0, 0], e = cam.matrixWorldInverse.elements, fy = 1 / Math.tan((cam.fov * Math.PI) / 360), pxm = 0.0145 * fy * h * 0.5, _ = (this.u.uPxr.value = fy * h * 0.5 * (this.ctx.core.maxSamples > 1 ? 1 : 0.55)), tx = cam.aspect / fy, ty = 1 / fy, { x: X, z: Z, d: D, rows: Rr } = FIELD, cols = Math.ceil(n / Rr);
    for (let r = Rr - 1; r >= 0; r--) for (let c = 0; c < cols; c++) { const id = c * Rr + r; if (id >= n) continue; const x = X + c * D, z = Z + r * D, y = 0.025, d = -(e[2] * x + e[6] * y + e[10] * z + e[14]); if (!this.flying) { if (d < -0.05) continue; const a = Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]), b = Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]), dd = Math.max(d, 0.02); if (a > dd * tx + 0.05 * (1 + tx) || b > dd * ty + 0.05 * (1 + ty)) continue; } const px = pxm / Math.max(d, 0.05), L = px > this.px[0] ? 0 : px > this.px[1] ? 1 : 2; A[L].array[k[L]++] = id; }
    this.lod.forEach((m, i) => { m.geometry.instanceCount = k[i]; m.visible = k[i] > 0; A[i].clearUpdateRanges(); A[i].addUpdateRange(0, Math.max(1, k[i])); A[i].needsUpdate = true; }); this.counts = k; this.all.geometry.instanceCount = n;
  }
  mirror(on) { this.lod.forEach((m) => { m.visible = !on && m.geometry.instanceCount > 0; }); this.all.visible = on && this.n > 0; }
  state() { const r = this.ctx.r, p = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.pts.geometry.setDrawRange(0, Math.max(1, this.n)); r.setRenderTarget(this.S); r.setClearColor(0, 0); r.clear(); if (this.n > 0) r.render(this.ps, this.cam0); r.setRenderTarget(p); r.autoClear = ac; }
  dispose() { this.S.dispose(); for (const m of [...this.lod, this.all]) m.geometry.dispose(); this.mat.dispose(); this.u.tLab.value.dispose(); this.pts.geometry.dispose(); this.pts.material.dispose(); }
}
