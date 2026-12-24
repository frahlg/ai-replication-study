// De två lyktorna från början av `ljus`: en varm (jag) och en kall (AI:n). Små som värmeljus i badkaret, stora som riktiga lyktor när karet har blivit hav.
// Måtten är desamma som i ljushav-hav.js: papper med radien 0,118, spröt, flotte av mörkt trä, en låga respektive en upprätt markör. Allt gånger LS.
import * as THREE from 'three';
import { LJUS } from './ljus.js';

export const LS = 0.17; const V = (value) => ({ value });
const RP = 0.118, Y0 = 0.035, Y1 = 0.325, YF = 0.125, RF = 0.168;
export const tomma = () => V([new THREE.Vector4(99, 0, 99, 0), new THREE.Vector4(99, 0, 99, 0)]);

// i vattnets shader: lyktorna i ytans spegel, skuggan på botten och skenet i vattnet. uLk = foten i världen och hur tänd den är
export const LYKT_GLSL = /* glsl */`uniform vec4 uLk[2]; uniform float uLa; const vec3 LF0 = vec3(1., .42, .11), LF1 = vec3(.36, .68, 1.);
vec3 lykt(vec3 p, vec3 r, vec3 ut, float ru, out float sk){ vec3 c = vec3(0.); sk = 0.; float a2 = max(dot(r.xz, r.xz), 1e-5);
  for(int i = 0; i < 2; i++){ vec3 ro = (p - uLk[i].xyz)/${LS.toFixed(3)}; if(dot(ro.xz, ro.xz) > 900.) continue; float tm = -dot(ro.xz, r.xz)/a2; if(tm < 0.) continue; float rho = abs(ro.x*r.z - ro.z*r.x)/sqrt(a2), e = .008 + ru*tm, y = ro.y + r.y*(tm - sqrt(max(.0139 - rho*rho, 0.)/a2)), h = y - ${YF};
    float a = smoothstep(${RP} + e, ${RP} - e, rho)*smoothstep(.03 - e, .03 + e, y)*smoothstep(${Y1} + e, ${Y1} - e, y), f = smoothstep(${RF} + e, ${RF} - e, rho)*smoothstep(.036 + e, .036 - e, y)*(1. - a);
    c += a*(ut*.8 + uLk[i].w*(i == 0 ? LF0 : LF1)*(1.5/pow(1. + h*h/.0139, 1.4) + .25 + 2.4*exp(-sq(rho/.032) - sq((h - .01)/.05)))); sk = max(sk, max(a, f*.85)); } sk *= uLa; return c*uLa; }
vec3 lsken(vec2 p){ vec3 c = vec3(0.); for(int i = 0; i < 2; i++){ float d = length(p - uLk[i].xz); if(d < .6) c += uLk[i].w*(i == 0 ? LF0 : LF1)*vec3(.72, .92, 1.)*(.55*exp(-sq(d/.050)) + .16*exp(-d/.060)); } return c*uLa; }
float lskugga(vec2 p){ float s = 1.; for(int i = 0; i < 2; i++) s *= 1. - .46*smoothstep(.036, .020, length(p - uLk[i].xz)); return mix(1., s, uLa); }
`;

function form() {
  const P = [], N = [], D = [], I = []; // ytor av rotation: [radie, höjd] längs en linje, och vad det är: 0 papper, 1 trä, 2 varm låga, 3 kall markör, 4 stearin
  const lat = (pr, del, n) => { const b = P.length / 3; pr.forEach(([r, y], i) => { const [ra, ya] = pr[Math.max(i - 1, 0)], [rb, yb] = pr[Math.min(i + 1, pr.length - 1)], l = Math.hypot(rb - ra, yb - ya) || 1, nr = (yb - ya) / l, ny = -(rb - ra) / l;
    for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); P.push(s * r, y, c * r); N.push(s * nr, ny, c * nr); D.push(del); } });
    for (let i = 0; i < pr.length - 1; i++) for (let j = 0; j < n; j++) { const a = b + i * (n + 1) + j, c = a + n + 1; I.push(a, a + 1, c, a + 1, c + 1, c); } };
  const pa = []; for (const [a, b] of [[Y0, 0.118], [0.118, 0.222], [0.222, Y1]]) for (let i = 0; i <= 7; i++) { const g = i / 7; if (i || a === Y0) pa.push([RP * (1 - 0.13 * g * (1 - g)), a + (b - a) * g]); }
  lat(pa, 0, 72); lat([[RF * 0.98, -0.06], [RF, -0.05], [RF, 0.016], [RF - 0.004, 0.024], [RF - 0.012, 0.028], [0.0005, 0.028]], 1, 56);
  lat([[0.0005, YF - 0.032], [0.007, YF - 0.026], [0.0125, YF - 0.012], [0.0132, YF], [0.0105, YF + 0.018], [0.006, YF + 0.038], [0.0005, YF + 0.062]], 2, 14); lat([[0.0005, YF - 0.036], [0.006, YF - 0.036], [0.006, YF + 0.096], [0.0005, YF + 0.096]], 3, 12); lat([[0.034, 0.026], [0.034, YF - 0.042], [0.031, YF - 0.037], [0.0005, YF - 0.039]], 4, 24);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('del', new THREE.Float32BufferAttribute(D, 1)); g.setIndex(I); return g;
}

const VS = /* glsl */`in float del; uniform mat4 uM; uniform float uKall; out vec3 vP, vN, vL; flat out float vD; void main(){ vec3 q = position; if((del > 1.5 && del < 2.5 && uKall > .5) || (del > 2.5 && uKall < .5 && del < 3.5) || (del > 3.5 && uKall > .5)) q = vec3(0., .02, 0.); vL = q; vD = del; vP = (uM*vec4(q, 1.)).xyz; vN = mat3(uM)*normal; gl_Position = projectionMatrix*viewMatrix*vec4(vP, 1.); }`;
const FS = /* glsl */`in vec3 vP, vN, vL; flat in float vD; out vec4 o; ${LJUS} uniform mat4 uMi; uniform float uKall, uOn, uSea, uSol, uFro, uLa, uJit; uniform vec3 sSun;
void main(){ if(uLa < 1. && fract(52.9829189*fract(dot(gl_FragCoord.xy + uJit*vec2(47., 17.)*8., vec2(.06711056, .00583715)))) >= uLa) discard; // löses upp i korn, som filmens åtta delbilder gör till en mjuk toning
  vec3 N = normalize(vN), V = normalize(camP - vP), F = uKall > .5 ? vec3(.36, .68, 1.) : vec3(1., .42, .11); bool ut = gl_FrontFacing; if(!ut) N = -N; vec3 c;
  // ljuset i rummet, och sedan morgonhimlen när karet har blivit hav
  vec3 L = lSoft*(.46 + .30*N.y) + lAmb*.60 + lSpot*spotMask(vP)*(.62*sat(dot(N, D_SPOT)) + .20) + lWin*(.10 + .30*sat(dot(N, D_WIN))) + lBulb*.18 + uSea*(vec3(.165,.125,.185)*(.62 + .38*N.y) + uSol*vec3(1.9,.92,.38)*(.26*sat(dot(N, sSun)) + .20*sat(-dot(N, sSun))*step(vD, .5)));
  if(vD < .5){ float an = atan(vL.x, vL.z), h = vL.y - ${YF}, E = 1./pow(1. + h*h/.0139, 1.4); vec2 u = vec2(an*${RP}, vL.y);
    float mo = texture(tNoise, u*1.9 + uFro).r*.6 + texture(tNoise, u*5.3 - uFro).g*.4, fi = texture(tNoise, u*vec2(11., 3.) + uFro*2.).b, tx = .60 + .52*mo + .22*(fi - .5);
    float hp = 1. - .52*(exp(-sq((vL.y - .118)/.0036)) + exp(-sq((vL.y - .222)/.0036))); hp *= 1. - .45*smoothstep(${Y1} - .010, ${Y1} - .004, vL.y); hp *= .55 + .45*smoothstep(${Y0}, ${Y0} + .026, vL.y);
    vec3 cL = (uMi*vec4(camP, 1.)).xyz, rd = normalize(vL - cL); float a2 = max(dot(rd.xz, rd.xz), 1e-5), tm = -dot(cL.xz, rd.xz)/a2, si = (cL.x*rd.z - cL.z*rd.x)/sqrt(a2), hy = cL.y + rd.y*tm - ${YF}, mu = sat(dot(N, V));
    vec3 varm = mix(vec3(1.), vec3(1., .66, .42), sat(h*4.6)*(1. - uKall)); vec3 g = F*varm*(ut ? (E*1.06 + .11)*(.40 + .60*mu) : 1.10*E + .20)*(2.1 + .5*uSea);
    if(ut){ if(uKall > .5){ float by = max(abs(hy - .030) - .058, 0.); g = g*.66 + F*(3.4*exp(-sq(si/.0085) - sq(by/.009)) + 1.1*exp(-sq(si/.030) - sq(by/.030))); } else { float bx = si/.034, by = (hy - .008)/(hy > .008 ? .060 : .036); g += F*vec3(1., 1.22, 1.6)*4.4*exp(-bx*bx - by*by); } }
    c = vec3(.90,.862,.79)*L*(ut ? 1.06 : .74)*(.35 + .65*tx)*mix(1., hp, .8)*(1. - .45*uOn*uSea) + g*tx*hp*uOn; }
  else if(vD < 1.5){ float r = length(vL.xz), gr = texture(tNoise, vec2(vL.x*1.6, vL.z*14.) + uFro).r; vec3 w = vec3(.105,.060,.033)*(.80 + .4*gr)*(1. - .5*smoothstep(.0055, .0015, abs(fract(vL.x/.083 + .5) - .5)*.083)*step(.02, vL.y))*(1. - .35*uSea); c = w*L*.95 + w*F*uOn*3.2*smoothstep(${RF}, ${RP}, r)*step(.02, vL.y); c *= .55 + .45*smoothstep(-.02, .016, vL.y); }
  else if(vD < 3.5) c = uOn < .02 ? (uKall > .5 ? vec3(.10,.12,.14)*L : vec3(.02)*L) : mix(vec3(.05), F*(uKall > .5 ? vec3(1.1,1.05,1.)*13. : vec3(1.05,1.35,1.9)*17.), uOn);
  else c = vec3(.88,.84,.74)*L*.8 + F*uOn*1.6*smoothstep(.03, .086, vL.y);
  o = vec4(enc(c), 1.); }`;

export class Lyktor {
  constructor(U, W) { // W: vattnets uniformer (hav, sol, solens riktning)
    const g = (this.g = form()); this.group = new THREE.Group(); this.lk = U.uLk.value; this.la = U.uLa; this.jit = V(0);
    this.m = [0, 1].map((k) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: VS, fragmentShader: FS, uniforms: { ...U, uM: V(new THREE.Matrix4()), uMi: V(new THREE.Matrix4()), uKall: V(k), uOn: V(0), uSea: W.uSea, uSol: W.uSol, sSun: W.sSun, uFro: V(k * 0.37 + 0.11), uJit: this.jit } })); m.frustumCulled = false; this.group.add(m); return m; });
    this.group.visible = false; this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(LS, LS, LS); this.up = new THREE.Vector3(0, 1, 0); this.n = new THREE.Vector3();
  }
  // plats: [[x, z, tänd], [x, z, tänd]]. Vattnet lyfter och lutar dem, men inte för krusningar som är mindre än flotten
  stall(water, t, calm, sea, plats, al = 1) {
    this.la.value = al; if (al <= 0) plats = null; this.group.visible = !!plats; for (let k = 0; k < 2; k++) { if (!plats) { this.lk[k].set(99, 0, 99, 0); continue; }
      const [x, z, on] = plats[k], [h, gx, gz] = water.hojd(x, z, t, calm, sea), u = this.m[k].material.uniforms; this.p.set(x, 0.5992 + 0.8 * h, z); this.n.set(-gx * 0.55, 1, -gz * 0.55).normalize(); this.q.setFromUnitVectors(this.up, this.n); u.uM.value.compose(this.p, this.q, this.s); u.uMi.value.copy(u.uM.value).invert(); u.uOn.value = on; this.lk[k].set(x, this.p.y, z, on); }
  }
  dispose() { this.g.dispose(); this.m.forEach((m) => m.material.dispose()); }
}
