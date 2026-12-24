// Teleskopet: ett gammalt okular av svarvad mässing sett rakt framifrån, tuben med sina knivskarpa bländare och objektivet längst fram.
// Axeln går längs -z. a = läge längs axeln, 0 vid ögonlinsen och växande mot himlen. Måtten är valda så att alla öppningar
// ligger i linje när kameran står vid a = -1: då syns bara synfältet. När kameran glider in öppnar de sig en efter en.
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { drawTexture } from '../lib/studio.js';
import { rng } from '../engine/math.js';

const V = (v) => ({ value: v }), TAU = Math.PI * 2;
export const CONE = 0.1517; // öppningarnas lutning: radie = CONE * (a + 1)
const M = { MASSING: 0, SVART: 1, SKALA: 2, LACK: 3, SKRUV: 4, BLANDARE: 5, KNIV: 6, VAGG: 7, RAFFLA: 8, CELL: 9 };

class Verkstad {
  constructor() { this.p = []; this.n = []; this.q = []; this.s = []; this.i = []; }
  // svarvad del: profil [[a, r, material, avrundning]], alla hörn rundas
  turn(prof, { seg = 256, teeth = 0, depth = 0, from = 0, to = 1e9, M4 = null, flip = false } = {}) {
    const P = []; let len = 0; const pt = prof.map((x) => ({ a: x[0], r: x[1], m: x[2], b: x[3] ?? 0.0022 })); for (let i = 1; i < pt.length; i++) pt[i].m ??= pt[i - 1].m; pt[0].m ??= M.MASSING;
    const nr = (A, B) => { const da = B.a - A.a, dr = B.r - A.r, l = Math.hypot(da, dr) || 1; return [-dr / l, da / l]; }; // normal i (a, r): framsidor som växer utåt vetter mot betraktaren
    for (let i = 0; i < pt.length; i++) {
      const c = pt[i], A = pt[i - 1], B = pt[i + 1]; if (A) len += Math.hypot(c.a - A.a, c.r - A.r);
      if (!A || !B) { const n = A ? nr(A, c) : nr(c, B); P.push({ a: c.a, r: c.r, n, v: len, e: 0, m: A ? A.m : c.m }); continue; }
      const n0 = nr(A, c), n1 = nr(c, B), la = Math.hypot(c.a - A.a, c.r - A.r), lb = Math.hypot(B.a - c.a, B.r - c.r), b = Math.min(c.b, la * 0.42, lb * 0.42), turnS = n0[0] * n1[1] - n0[1] * n1[0], cv = Math.abs(turnS) < 0.02 && n0[0] * n1[0] + n0[1] * n1[1] > 0 ? 0 : turnS > 0 ? -1 : 1;
      const p0 = [c.a - ((c.a - A.a) / la) * b, c.r - ((c.r - A.r) / la) * b], p1 = [c.a + ((B.a - c.a) / lb) * b, c.r + ((B.r - c.r) / lb) * b], K = 4;
      for (let k = 0; k <= K; k++) { const mm = k / K < 0.5 ? A.m : c.m; if (k && P[P.length - 1].m !== mm) P.push({ ...P[P.length - 1], m: mm }); const u = k / K, w = [(1 - u) ** 2, 2 * u * (1 - u), u * u], n = [n0[0] * (1 - u) + n1[0] * u, n0[1] * (1 - u) + n1[1] * u], l = Math.hypot(...n) || 1; P.push({ a: p0[0] * w[0] + c.a * w[1] + p1[0] * w[2], r: p0[1] * w[0] + c.r * w[1] + p1[1] * w[2], n: [n[0] / l, n[1] / l], v: len + (u - 0.5) * b, e: cv * Math.sin(u * Math.PI), m: mm }); }
    }
    const S = teeth ? teeth * 6 : seg, b0 = this.p.length / 3, v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (const q of P) for (let j = 0; j <= S; j++) {
      const th = (j / S) * TAU; let r = q.r, na = q.n[0], n1 = q.n[1], nt = 0;
      if (teeth && q.r > from && q.r < to) { const k = (th / TAU) * teeth, f = k - Math.floor(k), sh = Math.min(1, (q.r - from) / 0.006), y = f < 0.5 ? f * 2 : 2 - f * 2, yy = Math.min(1, Math.max(0, (y - 0.16) / 0.5)); r -= depth * (1 - yy) * sh; const sl = y > 0.16 && y < 0.66 ? (f < 0.5 ? 1 : -1) * sh : 0; nt = -sl * 0.85 * Math.abs(n1); }
      v.set(Math.cos(th) * r, Math.sin(th) * r, -q.a); nn.set(Math.cos(th) * n1 - Math.sin(th) * nt, Math.sin(th) * n1 + Math.cos(th) * nt, -na).normalize(); if (flip) nn.negate();
      if (M4) { v.applyMatrix4(M4); nn.transformDirection(M4); }
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z); this.q.push(q.m, q.v, q.e, q.r); this.s.push(th / TAU, 0, 0);
    }
    for (let i = 0; i < P.length - 1; i++) { if (P[i].m !== P[i + 1].m && Math.abs(P[i].v - P[i + 1].v) < 1e-9) continue; for (let j = 0; j < S; j++) { const x = b0 + i * (S + 1) + j, y = x + S + 1; this.i.push(x, y, x + 1, y, y + 1, x + 1); } }
    return this;
  }
  // spårskruv: liten svarvad kulle med ett skårat huvud (skåran målas i shadern ur lokala koordinater)
  screw(x, y, a, R, rot) { const b0 = this.p.length / 3, pr = [[R * 1.0, 0, 1, 0], [R, -R * 0.22, 0.96, -0.3], [R * 0.93, -R * 0.36, 0.5, -0.87], [R * 0.6, -R * 0.46, 0.16, -0.99], [0.0001, -R * 0.5, 0, -1]], S = 40; pr.forEach(([r, d, n1, na], k) => { for (let j = 0; j <= S; j++) { const th = (j / S) * TAU, c = Math.cos(th), s = Math.sin(th); this.p.push(x + c * r, y + s * r, -(a + d)); const l = Math.hypot(n1, na); this.n.push((c * n1) / l, (s * n1) / l, -na / l); this.q.push(M.SKRUV, k * 0.01, k < 3 ? 0.6 : 0, r / R); this.s.push((c * Math.cos(rot) + s * Math.sin(rot)) * r / R, (s * Math.cos(rot) - c * Math.sin(rot)) * r / R, rot); } }); for (let i = 0; i < pr.length - 1; i++) for (let j = 0; j < S; j++) { const p = b0 + i * (S + 1) + j, q = p + S + 1; this.i.push(p, p + 1, q, q, p + 1, q + 1); } return this; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array(this.q), 4)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(this.s), 3)); g.setIndex(this.i); return g; }
}

// brus längs ett varv utan skarv där vinkeln slår runt, och hur nött en bländares kant är
const RUNT = /* glsl */`float skv(float az){ return smoothstep(2.2, 3.14159265, az); }
float runtV(float az, float k, float q){ float u = skv(az), v = vnoise(vec2(az*k, q)); return u > 0. ? mix(v, vnoise(vec2((az-6.2831853)*k, q)), u) : v; }
float runtF(float az, float k, float q){ float u = skv(az), v = fbm(vec2(az*k, q)); return u > 0. ? mix(v, fbm(vec2((az-6.2831853)*k, q)), u) : v; }
float NOTT(float az, float a){ return .42 + .85*smoothstep(.45,.8, runtV(az, 26., a*3.) + .35*runtV(az, 90., a)); }`;
// på långt håll är en kant smalare än en bildpunkt: då ritas den som en mjuk linje med rätt bredd, i stället för som taggig geometri
const KVS = /* glsl */`precision highp float; in vec4 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec2 res; uniform float pxk; out float vD, vW, vA, vZ, vT;
void main(){ vec2 d = vec2(cos(position.z), sin(position.z)); mat4 V = viewMatrix*modelMatrix; vec4 v = V*vec4(d*position.y, -position.x-.014, 1.), c = projectionMatrix*v, e = projectionMatrix*(V*vec4(d*(position.y+.02), -position.x-.014, 1.)), g = projectionMatrix*(V*vec4(d*position.y, -position.x+.004, 1.)); vZ = max(-v.z,.02); vW = LIP; float ut = max(vW,.75)*.5+1.4; vec2 s = normalize((e.xy/e.w-c.xy/c.w)*res); c.xy += s*position.w*ut*2./res*c.w; c.z = g.z/g.w*c.w; vD = position.w*ut; vA = position.z; vT = position.x; gl_Position = -v.z < .06 || vW > 2.6 ? vec4(2.,2.,2.,1.) : c; }`.replace('LIP', 'position.y*.004/(pxk*vZ*vZ)');
const KFS = /* glsl */`precision highp float; in float vD, vW, vA, vZ, vT; out vec4 o; uniform vec3 field; ${COMMON}${HASH}${NOISE}${RUNT}
void main(){ float az = vA > 3.14159265 ? vA-6.2831853 : vA, h = max(vW,.75)*.5, cov = max(0., min(vD+.65,h)-max(vD-.65,-h))/1.3; o = vec4(field*NOTT(az,vT)*(.72+.28*cos(az-2.5))*cov*(1.-smoothstep(1.3,2.5,vW))*mix(1., exp(-vZ*.03), .5), 0.); }`;

const LVS = /* glsl */`precision highp float; in vec3 position, normal, aS; in vec4 aQ; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float spin; out vec3 vP, vN, vL, vS, vM; out vec4 vQ;
void main(){ vec3 p = position, n = normal; vM = p; if((abs(aQ.x-2.) < .1 || abs(aQ.x-8.) < .1) && aQ.w > .2){ float c = cos(spin), s = sin(spin); mat2 r = mat2(c,s,-s,c); p.xy = r*p.xy; n.xy = r*n.xy; } vec4 w = modelMatrix*vec4(p,1.); vL = p; vP = w.xyz; vN = mat3(modelMatrix)*n; vQ = aQ; vS = aS; gl_Position = projectionMatrix*viewMatrix*w; }`;
const LFS = /* glsl */`precision highp float; precision highp int; in vec3 vP, vN, vL, vS, vM; in vec4 vQ; out vec4 o; uniform vec3 cameraPosition, field; uniform sampler2D tSc; uniform float lamp, cam, inside, w, spin, cool, pxk;
${COMMON}${HASH}${NOISE}
${RUNT}
// observatoriet runt omkring: en oljelampa snett uppe till vänster, dess sken på trä, och en smal springa natthimmel till höger
vec3 room(vec3 d, float rg){ vec3 Ld = normalize(vec3(-.66,.50,.56)); float x = dot(d,Ld); float s = .0016+rg*rg*.55; vec3 c = vec3(1.,.56,.235)*lamp*(3.9*exp((x-1.)/s)*(.10/(.05+rg*rg*3.)) ); c += vec3(1.,.50,.20)*lamp*.19*smoothstep(-.35,1.,x)*(.6+.4*x); c += vec3(1.,.52,.22)*lamp*.34*exp((dot(d,normalize(vec3(-.95,-.20,.24)))-1.)/(.05+rg*rg*.6));
  float sl = exp(-sq((d.x-.70-.12*d.y)/(.055+rg*.55)))*smoothstep(-.35-rg,.35+rg,d.y)*smoothstep(-.5,.3,d.z)*(.075/(.055+rg*.55)); c += vec3(.32,.46,.74)*sl*.20*cool; c += vec3(1.,.50,.21)*lamp*.115*exp((dot(d,normalize(vec3(.80,-.30,.52)))-1.)/(.22+rg*.5)); c += vec3(.030,.019,.011)*lamp + vec3(.008,.012,.020)*cool*(.5+.5*d.y); c *= 1.-.82*exp((d.z-1.)/(.030+rg*rg*.25)); return c; }   // mitt för oss är det mörkt: där är vi själva
void main(){ int m = int(vQ.x+.5); vec3 N = normalize(vN), Vw = normalize(cameraPosition-vP); if(!gl_FrontFacing) N = -N; float rL = length(vL.xy); vec2 ax = vL.xy/max(rL,1e-4); vec3 T = vec3(-ax.y, ax.x, 0.); T = normalize(T - N*dot(N,T)); vec3 B = cross(N,T); vec3 col = vec3(0.);
  float px = length(fwidth(vL))*.7; float dm = 0.; { vec2 q = vM.xy*620., id = floor(q); float h = hash12(id); dm = step(.90,h)*smoothstep(.52,.12,length(fract(q)-.25-.5*hash22(id)))*(.4+.6*hash12(id+3.))*(1.-smoothstep(.45,1.1,px*620.)); } dm *= smoothstep(.35,.75,vnoise(vM.xy*13.+1.)); float fb = fbm(vM.xy*9.+vM.z*4.), f2 = fbm(vM.xy*31.-vM.z*11.), wear = sat(vQ.z), cav = sat(-vQ.z);
  if(m == ${M.MASSING} || m == ${M.SKALA} || m == ${M.SKRUV} || m == ${M.RAFFLA} || m == ${M.CELL} || m == ${M.SVART} || m == ${M.LACK}){
    vec3 F0 = vec3(.86,.62,.27); float ra = .13, rb = .34, spec = 1.; vec3 dif = vec3(0.);
    // svarvspår och repor
    float ln = vQ.y*900.; float lf = 1.-smoothstep(.25,1.1,px*900.*.7); float g = (vnoise(vec2(ln, vS.x*3.))-.5)*.16*lf + (vnoise(vec2(vQ.y*210.,vS.x*2.))-.5)*.05; if(m == ${M.SKRUV}) g = (vnoise(vS.xy*vec2(3.,60.))-.5)*.12;
    float sc = 0.; for(int k=0;k<4;k++){ float a = float(k)*1.13+.4; vec2 q = rot2(a)*vM.xy; float n = vnoise(vec2(q.x*5.+float(k)*9., q.y*420.)); sc += smoothstep(.93,.985,n)*smoothstep(.45,.75,vnoise(q*vec2(7.,13.)+float(k)*31.)); } sc *= 1.-smoothstep(.0012,.004,px);
    N = normalize(N + B*g + T*(f2-.5)*.03);
    float kn = 0.; if(m == ${M.RAFFLA}){ float n = vQ.w > .2 ? 230. : 64., pt = TAU*vQ.w/n; vec2 q = vec2(vS.x*n + vQ.y/pt*.62, vS.x*n - vQ.y/pt*.62), k2 = fract(q)-.5; float mx = max(abs(k2.x),abs(k2.y)), fd = 1.-smoothstep(.30,.75,px/pt); vec3 dr = abs(k2.x) > abs(k2.y) ? sign(k2.x)*normalize(T+B*.62) : sign(k2.y)*normalize(T-B*.62); N = normalize(N + dr*smoothstep(.13,.27,mx)*.80*fd); kn = smoothstep(.34,.5,mx)*fd; }
    // patina: brun i skrymslen, matt där fingrar har tagit
    float pat = sat(smoothstep(.40,.78,fb)*.75 + cav*.8 + .25*f2); vec3 ox = mix(vec3(1.), vec3(.46,.33,.24), pat); ra += .13*pat; rb += .10*pat; float smudge = smoothstep(.52,.72,vnoise(vM.xy*21.+3.)); ra += .06*smudge;
    if(m == ${M.SVART} || m == ${M.LACK}){ // svärtad mässing och svart lack, med blank metall där kanten är nött
      float worn = smoothstep(.55,.72, wear*.95 + (f2-.5)*.55 + (fb-.5)*.3 + sc*.18); vec3 blk = m == ${M.LACK} ? vec3(.013,.012,.012) : vec3(.020,.015,.012); float rg = m == ${M.LACK} ? .24+.10*fb : .40; vec3 n2 = normalize(N + (m == ${M.LACK} ? .016 : .03)*vec3(vnoise(vL.xy*130.)-.5, vnoise(vL.xy*130.+7.)-.5, 0.)); vec3 R = reflect(-Vw,n2); float fr = .04+.96*pow(1.-max(dot(n2,Vw),0.),5.); vec3 dl = blk*(vec3(1.,.55,.25)*lamp*1.6*max(dot(n2,normalize(vec3(-.66,.50,.56))),0.)+vec3(.04,.05,.07)*cool); float du = dm*.8 + cav*.18; col = dl + room(R,rg)*fr*.9 + vec3(.05,.036,.026)*lamp*du*.5; if(worn < .01){ col *= inside; o = vec4(col,1.); return; }
      vec3 c2 = vec3(0.); for(int i=-2;i<=2;i++){ vec3 nn = normalize(N + B*float(i)*.16); c2 += room(reflect(-Vw,nn),.24); } col = mix(col, c2/5.*F0*.8, worn); }
    else { float en = 0.; vec3 emb = vec3(0.);
      if(m == ${M.SKALA}){ vec2 uv = vec2(vS.x, vS.z); vec4 tx = textureLod(tSc, vec2(uv.x, uv.y), max(0.,log2(px/.00042))); en = tx.r; float e1 = textureLod(tSc, uv+vec2(.00028,0.), max(0.,log2(px/.00042))).r, e2 = textureLod(tSc, uv+vec2(0.,.012), max(0.,log2(px/.00042))).r; N = normalize(N + T*(e1-en)*.55 + B*(e2-en)*.55); }
      if(m == ${M.SKRUV}){ float sl = smoothstep(.17,.13,abs(vS.y))*step(vQ.w,.94); en = sl; N = normalize(N + vec3(-sin(vS.z),cos(vS.z),0.)*sign(vS.y)*smoothstep(.05,.0,abs(abs(vS.y)-.16))*.7); }
      vec3 c2 = vec3(0.); float tw = 0.; for(int i=-ROOMS;i<=ROOMS;i++){ float x = float(i)/float(ROOMS); float wg = exp(-x*x*1.6); vec3 nn = normalize(N + B*x*rb*1.25); c2 += room(reflect(-Vw,nn), max(ra, .36/float(ROOMS)))*wg; tw += wg; } c2 /= tw; float nv = max(dot(N,Vw),0.); vec3 F = F0 + (1.-F0)*pow(1.-nv,5.); col = c2*F*ox; col *= (1.-.5*cav)*(1.-.75*kn); col += c2*sc*.35 + room(N,.6)*wear*.06*F0;
      col = mix(col, vec3(.010,.007,.005)*lamp + col*.10, en); if(m == ${M.CELL}) col *= .32; float du = dm*.7; col += vec3(.07,.05,.035)*lamp*du*.35; }
    col *= inside;
  } else {
    // tubens insida: kimröksfärg. Ljuset från planeten stryker längs väggarna och tänder de tunna kanterna
    float a = -vL.z, dep = length(vP-cameraPosition), rim = CONEK*(a+1.), az = atan(ax.y,ax.x), lit = .72+.28*cos(az-2.5);
    float dust = .55+.9*runtF(az, 7., a*2.+rL*6.), grain = 1.+(vnoise(vL.xy*90.)-.5)*.4*(1.-smoothstep(.25,.9,px*90.)), pxy = length(fwidth(vL.xy))*.7;
    vec3 kant = field*NOTT(az,a)*lit*(a > 9.5 ? .0105/max(.0105, pxy*1.5) : smoothstep(1.3,2.5,rL*.004/(pxk*dep*dep)));
    if(m == ${M.BLANDARE}){ float x = (rL-rim); col = field*.0105*lit*exp(-x*3.4)*dust*grain + field*.060*exp(-x*30.)*lit; float brush = 1.+(runtV(az, 2., rL*150.)-.5)*.5*(1.-smoothstep(.25,.9,px*150.)); col *= brush; col += vec3(.0016,.0012,.0011)*exp(-x*1.3)*dust; }
    else if(m == ${M.KNIV}) col = kant;
    else { float gz = pow(1.-abs(dot(N,Vw)),3.); col = field*(.006 + .16*gz)*lit*dust*exp(-max(8.5-a,0.)*.10); float seam = exp(-sq((abs(fract(az/TAU*3.+.12)-.5)-.0)/.004)); col *= 1.-.5*seam; }
    col *= mix(1., exp(-dep*.03), .5); }
  o = vec4(max(col,0.), 1.); }`.replace('CONEK', CONE.toFixed(4));

// ögonlinsen och objektivet: bara reflexer, läggs ovanpå
const GFS = /* glsl */`precision highp float; in vec3 vP, vN, vL, vS; in vec4 vQ; out vec4 o; uniform vec3 cameraPosition; uniform float lamp, refl, kind; ${COMMON}${HASH}${NOISE}
void main(){ vec2 p = vL.xy/vQ.w; float r = length(p); if(r > 1.) discard; vec3 c = vec3(0.);
  if(kind < .5){ vec2 l = vec2(-.52,.42); // lampan speglad i två ytor: en skarp båge och en större, upp och ned
    float a = length((p-l)*vec2(1.,1.25)); vec2 fl = (p-l)*vec2(1.9,1.); c += vec3(1.,.66,.34)*(1.1*exp(-sq(length(fl)/.030)) + .035*exp(-a*8.)); float b = length((p+l*.70)*vec2(1.7,1.)); c += vec3(.95,.62,.36)*(.045*exp(-sq(b/.05)) + .006*exp(-b*5.)); float arc = exp(-sq((r-.945)/.012))*smoothstep(.35,1.,dot(normalize(p),normalize(l))); c += vec3(1.,.60,.29)*.085*arc; float ar2 = exp(-sq((r-.93)/.03))*smoothstep(.5,1.,dot(normalize(p),normalize(vec2(.8,.35)))); c += vec3(.46,.50,.60)*.030*ar2;
    float sp = 0.; for(int k=0;k<2;k++){ vec2 q = p*(k == 0 ? 17. : 39.), id = floor(q); vec2 h = hash22(id+float(k)*9.); float d = length(fract(q)-.2-.6*h); sp += step(.80,hash12(id+3.))*smoothstep(.10,.03,d)*hash12(id+7.); } c += vec3(1.,.62,.34)*sp*.05; c += vec3(1.,.6,.32)*.012*smoothstep(.45,.8,fbm(p*vec2(9.,3.)+4.))*(1.-r); c *= lamp; }
  else { float arc = exp(-sq((r-.978)/.0055))*smoothstep(-.1,1.,dot(normalize(p),vec2(-.75,.66))); c += vec3(.55,.70,1.)*.075*arc; float a2 = exp(-sq((length(p-vec2(.16,-.12))-.80)/.012))*smoothstep(.2,1.,dot(normalize(p),vec2(.7,-.7))); c += vec3(1.,.62,.40)*.035*a2; }
  o = vec4(c*refl, 0.); }`;
const DUVS = /* glsl */`precision highp float; in vec2 position; in vec4 iD; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec2 res; uniform float hpx, w; out vec2 q; out float vB; void main(){ vec3 p = iD.xyz; float s = iD.w*61.; p.xy += .05*vec2(sin(w*.31+s), cos(w*.27+s*1.7)); vec4 v = viewMatrix*modelMatrix*vec4(p,1.); float z = -v.z; vec4 c = projectionMatrix*v; float coc = .0065*abs(1./z-.02)*hpx*.55 + .9*hpx/1080.; coc = min(coc, hpx*.03); c.xy += position*coc*1.6/res*2.*c.w; gl_Position = z < .06 ? vec4(2.,2.,2.,1.) : c; q = position*1.6; vB = (.35+iD.w)*smoothstep(.06,.4,z)*exp(-z*.22)/(.6+sq(coc*1080./hpx)*.16); }`.replace('void main', 'float sq(float x){ return x*x; } void main');
const DUFS = /* glsl */`precision highp float; in vec2 q; in float vB; out vec4 o; uniform vec3 field; uniform float on; void main(){ float r = length(q); float a = smoothstep(1.15,.75,r)*(.8+.35*smoothstep(.5,1.,r)); o = vec4(field*vB*a*on*.55, 0.); }`;

export class Teleskop {
  constructor(ctx) {
    const q = ctx.q.name, hi = q === 'ultra' || q === 'high', S = hi ? 288 : 160, k = new Verkstad(), R = rng(1877), cone = (a) => CONE * (a + 1);
    // okularet framifrån: låsring, ögonmussla, skuldra, graderad kon, räfflad ring
    k.turn([[0.055, 0.1555, M.SVART], [0.004, 0.1555, M.SVART, 0.001], [0, 0.158, M.SVART, 0.002], [0, 0.1705, M.SVART, 0.0015], [0.006, 0.1715, M.SVART, 0.001], [0.006, 0.1745, M.SVART, 0.001], [-0.045, 0.1865, M.SVART, 0.004], [-0.047, 0.1925, M.MASSING, 0.004], [0.028, 0.1945, M.MASSING, 0.002], [0.031, 0.1915, M.MASSING, 0.001], [0.036, 0.1915, M.MASSING, 0.001], [0.039, 0.1965, M.MASSING, 0.0015], [0.050, 0.1975, M.MASSING, 0.001], [0.050, 0.2095, M.MASSING, 0.003]], { seg: S });
    this.scaleFrom = [0.054, 0.2125]; this.scaleTo = [0.122, 0.2600]; const b0 = k.s.length / 3; k.turn([[0.050, 0.2095, M.SKALA, 0.001], [0.054, 0.2125, M.SKALA, 0.002], [0.122, 0.2600, M.SKALA, 0.0025], [0.130, 0.2600, M.SKALA, 0.001]], { seg: S });
    for (let i = b0; i < k.s.length / 3; i++) k.s[i * 3 + 2] = Math.min(1, Math.max(0, (Math.hypot(k.p[i * 3], k.p[i * 3 + 1]) - 0.2125) / (0.26 - 0.2125)));
    k.turn([[0.130, 0.2600, M.MASSING], [0.134, 0.2560, M.MASSING, 0.001], [0.140, 0.2560, M.MASSING, 0.001], [0.142, 0.2660, M.RAFFLA, 0.002], [0.150, 0.2860, M.RAFFLA, 0.004], [0.300, 0.2870, M.RAFFLA, 0.004], [0.308, 0.2700, M.RAFFLA, 0.002]], { seg: S });
    k.turn([[0.300, 0.270, M.MASSING], [0.420, 0.270, M.MASSING, 0.002], [0.425, 0.300, M.MASSING, 0.003], [0.520, 0.302, M.MASSING, 0.003], [0.528, 0.352, M.MASSING, 0.004], [0.534, 0.360, M.MASSING, 0.002], [0.534, 0.450, M.MASSING, 0.004], [0.560, 0.458, M.MASSING, 0.003], [0.566, 0.470, M.LACK, 0.002], [0.566, 0.560, M.LACK, 0.012], [0.590, 0.600, M.LACK, 0.02], [0.600, 1.9, M.LACK]], { seg: S });
    for (let i = 0; i < 8; i++) { const an = ((i + 0.42) / 8) * TAU; k.screw(Math.cos(an) * 0.405, Math.sin(an) * 0.405, 0.534, 0.0185, R() * 6); }
    // kuggdrevets ratt, långt ned till höger
    const K4 = new THREE.Matrix4().makeRotationY(-1.15).setPosition(0.505, -0.245, -0.30); k.turn([[0, 0.001, M.MASSING], [-0.004, 0.030, M.MASSING, 0.003], [0.004, 0.036, M.MASSING, 0.002], [-0.006, 0.060, M.RAFFLA, 0.004], [-0.002, 0.078, M.RAFFLA, 0.005], [0.050, 0.078, M.RAFFLA, 0.005], [0.056, 0.060, M.RAFFLA, 0.003], [0.060, 0.022, M.MASSING, 0.002], [0.34, 0.022, M.MASSING]], { seg: 96, M4: K4 });
    // inuti: okularets rör, fältbländaren, dragröret
    k.turn([[0.150, 0.1715, M.KNIV], [0.153, 0.1735, M.BLANDARE, 0.0002], [0.153, 0.262, M.BLANDARE]].reverse(), { seg: S }); k.turn([[0.055, 0.1590, M.VAGG], [0.150, 0.190, M.VAGG], [0.60, 0.27, M.VAGG], [0.95, 0.315, M.VAGG]], { seg: S, flip: false });
    this.stops = hi ? [0.95, 1.55, 2.25, 3.05, 3.95, 4.95, 6.05, 7.25, 8.55] : [0.95, 2.0, 3.2, 4.6, 6.2, 8.2];
    this.stops.forEach((a, i) => { const r = cone(a) * (1.004 + 0.0035 * i); k.turn([[a, 1.80, M.BLANDARE], [a, r + 0.010, M.BLANDARE, 0.0004], [a + 0.012, r, M.KNIV, 0.0004], [a + 0.016, r, M.KNIV]].map((x) => x), { seg: S }); });
    k.turn([[0.95, 1.80, M.VAGG], [10.4, 1.80, M.VAGG]], { seg: S });
    // objektivet: cell med tre distanser
    { const a = 9.9, r = cone(a) * 1.02; k.turn([[a, 1.80, M.BLANDARE], [a, r + 0.09, M.CELL, 0.004], [a + 0.03, r + 0.075, M.CELL, 0.003], [a + 0.03, r + 0.02, M.CELL, 0.004], [a + 0.05, r, M.KNIV, 0.002], [a + 0.12, r, M.KNIV]], { seg: S }); this.objR = r; }
    this.geo = k.geometry(); this.tris = k.i.length / 3;
    // graderingen: 360 delstreck, siffror var tionde grad. Ingen tillverkare: vi hittar inte på namn
    const TW = hi ? 8192 : 4096, TH = 128; this.scale = drawTexture(TW, TH, (g, W, H) => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; const u = W / 360; for (let d = 0; d < 360; d++) { const L = d % 10 === 0 ? 0.40 : d % 5 === 0 ? 0.32 : 0.22, lw = (d % 10 === 0 ? 0.115 : 0.085) * u; g.fillRect((d + 0.5) * u - lw / 2, H * 0.94 - H * L, lw, H * L); } g.fillRect(0, H * 0.945, W, H * 0.018); g.font = `500 ${H * 0.40}px "EB Garamond", Baskerville, serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let d = 0; d <= 360; d += 10) { g.save(); g.translate((d + 0.5) * u, H * 0.43); g.scale(-0.50 * ((W / (TAU * 0.236)) / (H / 0.083)), 1); g.fillText(String(d % 360), 0, 0); g.restore(); } }, { srgb: false, mips: true, flipY: true }); this.scale.wrapS = THREE.RepeatWrapping; this.scale.anisotropy = 8; this.scale.needsUpdate = true;
    this.u = { tSc: V(this.scale), lamp: V(1), cool: V(1), inside: V(1), cam: V(0), w: V(0), spin: V(0), pxk: V(0.0004), field: V(new THREE.Vector3(0.9, 0.42, 0.20)) };
    this.group = new THREE.Group(); const o = { glslVersion: THREE.GLSL3, vertexShader: LVS };
    this.body = new THREE.Mesh(this.geo, new THREE.RawShaderMaterial({ ...o, fragmentShader: LFS, uniforms: this.u, side: THREE.DoubleSide, defines: { ROOMS: q === 'ultra' ? 4 : 2 } })); this.body.frustumCulled = false; this.group.add(this.body);
    const add = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false, side: THREE.DoubleSide }; const disc = (r, a, kind) => { const g = new THREE.CircleGeometry(r, 96), n = g.attributes.position.count; g.translate(0, 0, -a); g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 3 ? r : 0)), 4)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const u = { lamp: this.u.lamp, spin: this.u.spin, refl: V(1), kind: V(kind) }, m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ ...o, ...add, fragmentShader: GFS, uniforms: u })); m.renderOrder = 5; m.frustumCulled = false; this.group.add(m); return u; };
    this.eye = disc(0.1555, 0.02, 0); this.obj = disc(this.objR, 9.95, 1);
    const lp = [], li = [], nS = 360; this.stops.forEach((a, i) => { const r = cone(a) * (1.004 + 0.0035 * i), b = lp.length / 4; for (let j = 0; j <= nS; j++) lp.push(a, r, (j / nS) * TAU, -1, a, r, (j / nS) * TAU, 1); for (let j = 0; j < nS; j++) { const p = b + j * 2; li.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); } });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 4)); lg.setIndex(li); this.lu = { field: this.u.field, pxk: this.u.pxk, res: V(new THREE.Vector2(1920, 1080)) }; const lm = new THREE.Mesh(lg, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: KVS, fragmentShader: KFS, uniforms: this.lu, ...add })); lm.frustumCulled = false; lm.renderOrder = 4; this.group.add(lm);
    const nD = hi ? 300 : 140, D = new Float32Array(nD * 4); for (let i = 0; i < nD; i++) { const a = 0.6 + 9 * R(), r = Math.sqrt(R()) * cone(a) * 0.95, th = R() * TAU; D.set([Math.cos(th) * r, Math.sin(th) * r, -a, R()], i * 4); }
    const dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.setAttribute('iD', new THREE.InstancedBufferAttribute(D, 4)); dg.instanceCount = nD; dg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20); this.du = { field: this.u.field, on: V(0), res: this.lu.res, hpx: V(1080), w: this.u.w }; const dm = new THREE.Mesh(dg, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: DUVS, fragmentShader: DUFS, uniforms: this.du, ...add })); dm.frustumCulled = false; dm.renderOrder = 6; this.dust = dm; this.group.add(dm);
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.scale.dispose(); }
}
