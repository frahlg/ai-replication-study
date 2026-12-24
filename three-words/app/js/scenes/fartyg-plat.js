// Slutbilden: den våta plåten strax ovanför vattenlinjen. Samma stål, svetsar, rinnande vatten och ljus som scenen maskin börjar med,
// så att klippet in genom skrovet inte syns. Plåten ligger en centimeter utanför fartygets egen och tonas in när kameran är nära.
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { hullSection } from '../lib/ship.js';
import { grungeTexture } from './maskin-ljus.js';

const V = (value) => ({ value });
// Platsen: x längs skrovet, höjd över vattnet och kamerans avstånd från plåten. I maskin är samma punkt (8.6, 6.0) och avståndet 2,615 m.
// Här måste kameran in under avvisarlisten, så avståndet är kortare och mönstret lika mycket mindre (S). Då är bilden densamma, och den blå randen ligger där den ligger på henne.
export const PLATS = { x: -26.4, y: .925, ut: 1.9 }; const S = 2.615 / PLATS.ut;

// Färg, svets, rost, rinnande vatten och droppar: samma räkning som PLAT i maskin-ljus.js. Enda skillnaden är att det finaste tonas bort på håll.
const PLAT = /* glsl */`
    vec2 q = P.xy; float bly = 5.36; float bla = smoothstep(.004, -.004, q.y - bly + (vnoise(q*vec2(14.,3.))-.5)*.004); alb = mix(vec3(.60,.62,.62), vec3(.012,.026,.070), bla); alb *= .88 + .2*g.r; rough = .34;
    vec3 n = vec3(0.,0.,1.); float bx = q.x*TAU/.8, by = q.y*TAU/2.4; n.xy += vec2(cos(bx), cos(by)*.4)*.012; vec2 sv = vec2(q.x - 9.92, q.y - 6.93); float sy = smoothstep(.011, 0., abs(sv.y)), sx = smoothstep(.010, 0., abs(sv.x)); float wv = sin(q.x*420.)*.5 + sin(q.y*420.)*.5; n.y += -sign(sv.y)*sy*.55*smoothstep(0.,.008,abs(sv.y))*fin; n.x += -sign(sv.x)*sx*.55*smoothstep(0.,.008,abs(sv.x))*fin; n.xy += (sx+sy)*wv*.10*fin;
    float ro = smoothstep(.60, .86, texture(tG, vec2(q.x*.74, q.y*.060) + .13).a + .22*texture(tG, q*.8).r - .08); float under = smoothstep(6.95, 6.6, q.y)*smoothstep(4.6, 6.2, q.y); ro *= .25 + .75*under; float sk = smoothstep(.64, .74, texture(tG, q*1.1 + .4).r); ro = max(ro*.75, sk*.8*smoothstep(.050, .008, min(abs(sv.y), abs(sv.x)) + .05*(g2.r - .30))); alb = mix(alb, vec3(.16,.052,.018)*(.6 + .8*g2.g), ro*.50); rough = mix(rough, .7, ro);
    float vat = 0.; for(int l=0;l<2;l++){ float w = l == 0 ? .115 : .046; float c0 = floor(q.x/w); for(int d=-1;d<=1;d++){ float c = c0 + float(d), hh = hash12(vec2(c, 3. + float(l))); if(hh > (l == 0 ? .62 : .40)) continue; float cx = (c + .5 + (hash12(vec2(c, 9.))-.5)*.7)*w + (vnoise(vec2(q.y*1.7, c*7.3))-.5)*.05 + (vnoise(vec2(q.y*8., c*3.1))-.5)*.010; float s = (l == 0 ? .0052 : .0026)*(.55 + .9*vnoise(vec2(q.y*7. + uW*(.5 + hh), c))), x = (q.x - cx)/s; float h = exp(-x*x)*smoothstep(.18, .42, vnoise(vec2(q.y*1.1 + uW*.10, c*5.))); vat = max(vat, h); n.x += x*h*(l == 0 ? .85 : .7)*mix(.4, 1., fin); } }
    if(fin > .01) for(int l=0;l<2;l++){ float k = l == 0 ? 34. : 90.; vec2 u = q*k + (l == 0 ? 0. : 13.); vec2 dc = floor(u), dh = hash22(dc); if(hash12(dc + 3.) > (l == 0 ? .30 : .42)) continue; vec2 df = fract(u) - .5 - (dh-.5)*(l == 0 ? .50 : .72); float dr = l == 0 ? .10 + .16*dh.x*dh.y : .08 + .07*dh.x; df.y *= .82; float r = length(df)/dr, dm = smoothstep(1., .8, r)*smoothstep(1.3, 3.2, dr/(k*max(length(fwidth(q))*.7, 1e-5)))*fin; n.xy += df/dr*dm*.95; vat = max(vat, dm*.9); }
    vec3 gVat = vec3(n.xy, vat); rough = mix(rough, .055, vat); alb *= 1. - .30*vat;`;

export class Plat {
  constructor(ctx) {
    const X = PLATS.x, nx = 28, ny = 12, x0 = X - 5, x1 = X + 10, y0 = -.9, y1 = 2.03, p = [], ix = []; this.z = hullSection(X, PLATS.y);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, y = y0 + (y1 - y0) * j / ny; p.push(x, y, -hullSection(x, y) - .012); if (i < nx && j < ny) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; ix.push(a, c, b, b, c, d); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    this.u = { tG: V(grungeTexture(ctx)), uW: V(0), uK: V(1), uTon: V(1), uKam: V(new THREE.Vector3()), uP: V(new THREE.Vector3(X, PLATS.y, this.z)) };
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `out vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`,
      fragmentShader: /* glsl */`precision highp float; in vec3 vL; out vec4 o; uniform sampler2D tG; uniform float uW, uK, uTon; uniform vec3 uKam, uP; ${COMMON}${HASH}${NOISE}
vec3 ggx(vec3 N, vec3 V, vec3 L, float a, vec3 F0){ vec3 H = normalize(V+L); float nv = max(dot(N,V), 1e-3), nl = max(dot(N,L), 0.), nh = max(dot(N,H), 0.), vh = max(dot(V,H), 0.); float a2 = a*a, d = (nh*a2-nh)*nh+1.; float D = a2/(PI*d*d), G = .5/(nl*sqrt(nv*nv*(1.-a2)+a2) + nv*sqrt(nl*nl*(1.-a2)+a2) + 1e-5); vec3 F = F0 + (1.-F0)*pow(1.-vh, 5.); return F*(D*G*nl); }
void main(){ const float S = ${S.toFixed(5)}; vec3 P = vec3(vec2(8.6, 6.) + S*vec2(uP.x - vL.x, vL.y - uP.y), 14.285), C = vec3(vec2(8.6, 6.) + S*vec2(uP.x - uKam.x, uKam.y - uP.y), 14.285 + S*(-uKam.z - uP.z)); vec3 V = C - P; float dist = length(V); V /= dist; float px = max(length(dFdx(P)), length(dFdy(P))), fin = smoothstep(.0075, .0032, px);
  float al = uTon*smoothstep(17., 7., dist)*smoothstep(4.9, 3.0, uP.x - vL.x)*smoothstep(9.8, 4., vL.x - uP.x)*smoothstep(-.9, -.5, vL.y); if(al <= .002) discard;
  vec4 g = texture(tG, P.xy*.37), g2 = texture(tG, (P.xy + 3.1)*1.9); vec3 alb; float rough; ${PLAT}
  vec3 N = normalize(n), F0 = vec3(.04), R = reflect(-V, N); float nv = max(dot(N,V), 1e-3), a = max(rough*rough, .004); vec3 dif = vec3(0.), spe = vec3(0.);
  vec3 L = normalize(vec3(-.55, .62, .56)); float nl = max(dot(N,L), 0.), lj = mix(.22, 1.35, smoothstep(-2.4, 2.1, (P.y - 6.)*.75 - (P.x - 8.6)*.80 + .25)); float lins = gVat.z*max(dot(gVat.xy, vec2(.66,-.75)), 0.); dif += vec3(.52,.68,1.)*(nl + lins*2.1)*lj; spe += vec3(.52,.68,1.)*(ggx(N, V, L, max(a,.012), F0) + 1.6*gVat.z*ggx(N, V, normalize(vec3(-.80,.16,.58)), .07, F0))*PI*1.5*lj;
  { vec2 kq2 = P.xy*vec2(1.5, 2.6) + vec2(uW*.10, -uW*.05); kq2 += vec2(vnoise(kq2*.8 + uW*.16), vnoise(kq2*.8 + 9. - uW*.13))*1.5; float k1 = 1. - abs(2.*vnoise(kq2 + uW*.12) - 1.), k2 = 1. - abs(2.*vnoise(kq2*1.7 - uW*.10 + 4.) - 1.), ka = 1.25*pow(k1, 11.)*(.35 + .65*k2) + .55*pow(k2, 16.)*(.3 + .7*k1); vec3 Lu = normalize(vec3(.1, -.72, .68)); dif += vec3(.36,.60,.92)*(.05 + 1.05*ka)*max(dot(N, Lu), 0.)*smoothstep(7.4, 4.8, P.y)*.62; }
  dif += vec3(.05,.075,.12)*(.6+.4*N.y); spe += (mix(vec3(.02,.03,.05), vec3(.20,.27,.40), smoothstep(-.1,.7,R.y)) + vec3(.40,.52,.80)*smoothstep(.05,.75,-R.x)*gVat.z)*(F0 + (1.-F0)*pow(1.-nv,5.))*.8;
  o = vec4(min((alb/PI*dif + spe/PI), vec3(90.))*uK, al); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this._i = new THREE.Matrix4();
  }
  // k: ljusstyrkan, så att plåten har samma ljus som i maskin fast den här scenen exponerar längre
  update(w, cam, grupp, k, ton) { const u = this.u; u.uW.value = w; u.uK.value = k; u.uTon.value = ton; this.mesh.visible = ton > 0; u.uKam.value.copy(cam.position).applyMatrix4(this._i.copy(grupp.matrixWorld).invert()); }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
