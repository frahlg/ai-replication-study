// Natthavet kring fartyget: låg halvmåne i dis, lätt dyning, ljusgatorna i vattnet och lampornas sken i luften.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { SKY_GLSL, SKY_UNIFORMS, setSky } from '../lib/sky.js';
import { OceanSim, OceanSurface, Mirror } from '../lib/ocean.js';

const V = (value) => ({ value });
export const NG = 6; // ljuslinjer som får luften att glöda: [ände a, mjukhet], [ände b], färg

// Skenet i diset räknas i sluten form längs strålen, från varje rad av lampor. Inget brus, inga steg.
const SKEN = /* glsl */`
uniform vec4 gA[${NG}], gB[${NG}]; uniform vec3 gC[${NG}]; uniform vec4 uMist; uniform float wT;
vec3 sken(vec3 O, vec3 D, float L){ vec3 c = vec3(0.); for(int i=0;i<${NG};i++){ if(gC[i].r <= 0.) continue; vec3 A = gA[i].xyz, U = gB[i].xyz - A, w0 = O - A; float b = dot(D,U), e = dot(U,U), d = dot(D,w0), f = dot(U,w0), den = e - b*b; float q = clamp((f - b*d)/(den + 1e-3), 0., 1.); vec3 Q = A + U*q - O; float tb = dot(Q,D), h = sqrt(max(dot(Q,Q) - tb*tb, 0.) + gA[i].w*gA[i].w); c += gC[i]*(atan((L - tb)/h) + atan(tb/h))/h; } return c; }
// ett tunt lager dis närmast vattnet: hur mycket av det strålen går igenom. x styrka, y höjd
float disLager(vec3 O, vec3 D, float L){ float H = uMist.y, a = exp(-max(O.y, 0.)/H), y1 = max(O.y + D.y*L, 0.), k = abs(D.y) < 1e-4 ? a*L : H*(a - exp(-y1/H))/D.y; return uMist.x*max(k, 0.); }
float disMoln(vec2 p){ p = p*.011 + vec2(wT*.012, wT*.004); return .35 + 1.3*vnoise(p*vec2(.7, 1.4))*vnoise(p*2.3 + 7.) + .25*vnoise(p*5.1); }
`;

// skrovet står i vägen för månen och solen: ingen glitterväg i lä av fartyget
const SKUGGA = /* glsl */`float skugga(vec3 W, vec3 L){ if(shipOn < .5) return 1.; vec3 S = (shipM*vec4(W, 1.)).xyz, d = mat3(shipM)*L; float zp = -14.*sign(d.z), t = (zp - S.z)/(abs(d.z) < 1e-4 ? 1e-4 : d.z); if(t <= 0.) return 1.; vec3 P = S + d*t; return 1. - smoothstep(-92., -84., P.x)*smoothstep(88., 76., P.x)*smoothstep(31., 25., P.y); }`;

// krusningar på några centimeter, i fläckar där vinden tar i. De löser upp ljusgatorna närmast kameran, som annars ser ut som folie
const KRUS = /* glsl */`uniform vec4 uKrus; float krs(vec2 p){ return vnoise(p) + .5*vnoise(p*2.13 + 5.7); }
vec2 krus(vec2 p, float dist){ float k = uKrus.x*(1. - smoothstep(uKrus.y*.35, uKrus.y, dist)); if(k <= 0.) return vec2(0.); mat2 R = mat2(.87, -.5, .5, .87); vec2 fr = vec2(uKrus.z, uKrus.z*.30), q = R*p*fr + vec2(wT*1.7, wT*.35); float e = .35, a = krs(q); vec2 g = vec2(krs(q + vec2(e, 0.)) - a, krs(q + vec2(0., e)) - a)/e; return transpose(R)*(g*vec2(1., .3))*k*(.45 + 1.1*smoothstep(.3, .75, vnoise(p*.11 + wT*.06))); }`;

const HIMMEL = /* glsl */`
uniform vec4 uMoln; // x mängd, y ljus i slöjan, z månens skiva, w stjärnor
float slojor(vec3 d, out float tjock){ vec2 p = d.xz/(d.y + .11); vec2 q = p*vec2(.55, .9) + vec2(sTime*.0021, sTime*.0009); float w = fbm(q*.8 + 3.); float a = fbm(q*1.5 + vec2(w*2.6, w*1.2)), b = fbm(q*vec2(3.1, 5.2) + a*2.2 + 11.); tjock = smoothstep(.34, .78, a*.78 + b*.30 + uMoln.x); return tjock; }
vec3 mane(vec3 d, float tau){ vec3 L = normalize(sSun); float g = dot(d, L); if(g < .9) return vec3(0.); vec3 t = normalize(cross(L, vec3(0.,1.,0.))), b = cross(t, L); vec2 p = vec2(dot(d,t), dot(d,b))/.0078; float r = length(p); if(r > 1.3) return vec3(0.);
  vec3 n = vec3(p, sqrt(max(1. - r*r, 0.))); float l = smoothstep(-.05, .30, dot(n, normalize(vec3(.95, -.34, -.10)))); float hav = .74 + .44*fbm(p*2.3 + 5.) - .30*smoothstep(.42, .7, vnoise(p*1.6 + 2.)); return vec3(1., .90, .74)*smoothstep(1.06, .95, r)*(l*hav*7. + .05)*exp(-tau*1.5); }
vec3 natthimmel(vec3 d, bool full){ vec3 col = skyGrad(d); float g = max(dot(d, normalize(sSun)), 0.), v = acos(min(g, 1.)); float tj; float m = slojor(d, tj)*smoothstep(.0, .09, d.y);
  if(full) col += skyStars(d)*uMoln.w*(1. - m*.96)*smoothstep(.10, .42, d.y);
  float fram = .55*exp(-v*v/.0028) + .42*exp(-v/.085) + .16*exp(-v/.34); // slöjan lyser där månen står bakom
  vec3 sl = mix(sCloudDark, sCloudLit, .35 + .65*tj) + sSunCol*uMoln.y*fram*vec3(1., .93, .82)*(1.15 - .55*tj);
  col = mix(col, sl, m*.86); col += sSunCol*uMoln.y*(.050*exp(-v/.05) + .030*exp(-v/.22))*vec3(1., .94, .84);
  if(full) col += mane(d, m*1.5)*uMoln.z; return col; }
`;

export class Hav {
  constructor(ctx, { wind = 3.1, amp = [1, 1, 1], seed = 4 } = {}) {
    this.ctx = ctx; const r = ctx.r, q = ctx.q, w4 = () => Array.from({ length: NG }, () => new THREE.Vector4(0, 0, 0, 1));
    this.sky = SKY_UNIFORMS(); this.u = { uDagh: V(0) }; this.g = { gA: V(w4()), gB: V(w4()), gC: V(Array.from({ length: NG }, () => new THREE.Vector3())), uMist: V(new THREE.Vector4(0, 3, 0, 0)), wT: V(0), uMoln: V(new THREE.Vector4(0, 1, 1, 1)) };
    const fix = (s) => s.replace('pow(side, 3.5)', 'pow(max(side, 0.), 3.5)'); // avrundning gav NaN mitt emot månen: en prickad lodrät linje
    const dm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: { ...this.sky, ...this.g, ...this.u }, vertexShader: `out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `precision highp float; in vec3 vD; out vec4 o; ${COMMON}${HASH}${NOISE}${fix(SKY_GLSL)}${SKEN}${HIMMEL} uniform float uDagh; void main(){ vec3 d = normalize(vD), q = normalize(vec3(d.x, max(d.y, 0.), d.z)); vec3 col = uDagh < 1. ? natthimmel(q, true) : vec3(0.); if(uDagh > 0.) col = mix(col, sky(q, 0.), uDagh); float tm = disLager(cameraPosition, q, 2400.); col = mix(col, skyGrad(normalize(vec3(d.x, .02, d.z)))*1.05, 1. - exp(-tm)); col += sken(cameraPosition, d, 2600.)*(1. + tm*.8); o = vec4(max(col, 0.), 1.); }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), dm); this.dome.frustumCulled = false; this.dome.renderOrder = -1000;
    this.sim = new OceanSim(r, { N: q.fft, wind, amp, seed }); this.sea = new OceanSurface(this.sim, this.sky, { q: q.ocean, extra: { uniforms: { ...this.g, reflS: V(null), uKrus: V(new THREE.Vector4(.05, 60, 6, 0)), uGata: V(new THREE.Vector4(1.15, 1.25, .02, 0)) }, fragDecl: `uniform sampler2D reflS; uniform vec4 uGata; ${SKEN} ${SKUGGA} ${KRUS}`,
      frag: /* glsl */`{ float tm = disLager(camP, -V, dist)*disMoln(vW.xz); vec3 hz = skyGrad(normalize(vec3(-V.x, .02, -V.z)))*1.05; col = mix(col, hz, 1. - exp(-tm)); col += sken(camP, -V, dist)*(1. + min(tm, 2.)*.8); }` } });
    this._gator(fix); this.mir = new Mirror(4, 4); this.st = hdrTarget(4, 4, { mips: true, min: THREE.LinearMipmapLinearFilter });
    // spegelbilden trycks ihop fyra gånger på höjden och får mip-nivåer. Då räcker några få prov för en lång mjuk ljusgata.
    this.pSt = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; void main(){ vec4 s = vec4(0.); for(int i=0;i<4;i++){ vec4 c = texture(t, vUv + vec2(0., (float(i) - 1.5)*px.y)); s += vec4(min(c.rgb, vec3(160.)), c.a); } o = s*.25; }`, { t: V(null), px: V(new THREE.Vector2()) });
  }
  // Byt havets spegling: följ strålen till fartygets sida, och läs den hoptryckta bilden längs vågornas lutning.
  _gator(fix) {
    const m = this.sea.mat, a = m.fragmentShader.indexOf('if(reflOn > .5){'), b = m.fragmentShader.indexOf('vec3 Ls = normalize(sSun);'); let s = m.fragmentShader; const n = { ultra: 14, high: 8, med: 6, low: 5 }[this.ctx.q.name] || 8;
    if (a > 0 && b > a) s = s.slice(0, a) + /* glsl */`if(reflOn > .5){ vec3 Rb = reflect(-V, N); Rb.y = abs(Rb.y); vec3 S0 = (shipM*vec4(vW.x, 0., vW.z, 1.)).xyz; mat3 sR = mat3(shipM); vec4 acc = vec4(0.); float tw = 0.; vec2 rs = vec2(textureSize(reflS, 0)); float ig = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + jit*.618);
              float ls = max(lost, uGata.z)*uGata.y, st = ls*3.2/float(${n}), lod = log2(max(st*uGata.w*.25, 1.)); vec3 T = normalize(vec3(Rb.z, 0., -Rb.x) + 1e-5);
              for(int i=0;i<${n};i++){ float j = (float(i) + ig)/float(${n})*2. - 1., w = exp(-2.2*j*j); vec3 r1 = Rb + T*(fract(ig*7.31 + float(i)*.618) - .5)*ls*.55; r1.y = abs(r1.y + j*ls*1.6) + .0008; r1 = normalize(r1);
                vec3 d = sR*r1, t1 = (vec3(-89., 0., -14.4) - S0)/d, t2 = (vec3(89., 60., 14.4) - S0)/d, mn = min(t1, t2), mx = max(t1, t2); float tn = max(max(mn.x, mn.z), .5), tf = min(mx.x, mx.z); tw += w; if(tf < tn) continue;
                vec4 q = mirVP*vec4(vec3(vW.x, 0., vW.z) + r1*tn, 1.); vec2 uv = q.xy/max(q.w, 1e-3)*.5 + .5; if(q.w <= 0. || abs(uv.x - .5) > .52 || abs(uv.y - .5) > .5) continue; acc += textureLod(reflS, clamp(uv, .5/rs, 1. - .5/rs), lod)*w; }
              acc /= tw; rf = rf*(1. - sat(acc.a)) + acc.rgb*uGata.x; }
          ` + s.slice(b).replace('*glit*sat(Ls.y*12.)', '*glit*sat(Ls.y*12.)*skugga(vW, Ls)');
    else console.warn('fartyg: hittade inte havets spegling, den gamla får vara kvar');
    m.fragmentShader = fix(s).replace('if(abs(s.x) < 92.) f += ', 'if(abs(s.x) < 92.) f += smoothstep(.1, 1.5, shipSpeed)*').replace('vec3 N = normalize(vec3(-sl.x, 1., -sl.y));', 'sl += krus(vP, dist); vec3 N = normalize(vec3(-sl.x, 1., -sl.y));'); m.needsUpdate = true;
  }
  ljus(i, a, soft, b, c, k) { this.g.gA.value[i].set(...a, soft); this.g.gB.value[i].set(...b, 0); this.g.gC.value[i].set(c[0] * k, c[1] * k, c[2] * k); }
  add(scene) { scene.add(this.dome, this.sea.mesh); }
  update(st, w) { setSky(this.sky, st, w); this.g.wT.value = w; this.sim.update(w + 40); }
  // Spegelbilden beskärs till fartyget, från vattenlinjen till skorstenens topp. Annars hamnar de övre däcken utanför, och deras ljus blir ett platt sjok i vattnet.
  _ram(cam, ship, pe) {
    const v = this._v ||= new THREE.Vector3(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; if (ship) for (const x of [-92, -55, -20, 20, 55, 92]) for (const z of [-15, 15]) for (const y of [0, 46]) {
      v.set(x, y, z).applyMatrix4(ship.group.matrixWorld); v.y *= -1; v.applyMatrix4(cam.matrixWorldInverse); const d = Math.max(-v.z, .8), X = pe[0] * v.x / d - pe[8], Y = pe[5] * v.y / d - pe[9]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    x0 = Math.max(x0 - .05, -1.25); x1 = Math.min(x1 + .05, 1.25); y0 = Math.max(y0 - .05, -3.4); y1 = Math.min(y1 + .08, 1.2); if (!(x1 - x0 > .1 && y1 - y0 > .1)) { x0 = y0 = -1; x1 = y1 = 1; }
    const sx = 2 / (x1 - x0), sy = 2 / (y1 - y0); pe[0] *= sx; pe[8] = -sx * pe[8] - (x1 + x0) / (x1 - x0); pe[5] *= sy; pe[9] = sy * pe[9] + (y1 + y0) / (y1 - y0); // spegelkameran är spegelvänd i sidled, därför byter x tecken
  }
  // spegeln: rita allt utom himmel och hav, från under ytan
  mirror(scene, cam, w, f, { bias = .05, ship = null, kropp = .5, lampor = 20, tand = 1 } = {}) {
    const { r, core: c, q } = this.ctx, k = q.mirror, W = c.w * k, H = c.h * k; this.mir.size(W, H); this.st.width !== (W | 0) && this.st.setSize(W | 0, Math.max(1, (H / 4) | 0));
    // först skrovet, sedan lamporna för sig: en riktig lampa är tusen gånger starkare än väggen den lyser på, och det är de som gör strecken i vattnet
    this.dome.visible = this.sea.mesh.visible = false; const rk = ship?.racken; if (ship) { ship.lampor.visible = false; if (rk) rk.visible = false; ship.lights(kropp); } const pe = cam.projectionMatrix.elements, spar = [pe[0], pe[5], pe[8], pe[9]]; this._ram(cam, ship, pe); const sk = pe[5]; this.mir.render(r, scene, cam, bias); [pe[0], pe[5], pe[8], pe[9]] = spar;
    if (ship) { ship.lampor.visible = true; const rest = ship.group.children.filter((m) => m !== ship.lampor && m.visible), ac = r.autoClear; rest.forEach((m) => { m.visible = false; }); ship.lights(lampor); r.autoClear = false; r.setRenderTarget(this.mir.rt); r.render(scene, this.mir.cam); r.setRenderTarget(null); r.autoClear = ac; rest.forEach((m) => { m.visible = true; }); if (rk) rk.visible = true; ship.lights(tand); }
    this.dome.visible = this.sea.mesh.visible = true;
    this.pSt.u.t.value = this.mir.rt.texture; this.pSt.u.px.value.set(1 / W, 1 / H); this.pSt.render(r, this.st); const u = this.sea.u; u.reflS.value = this.st.texture; u.uGata.value.w = H * .5 * sk; u.res.value.set(c.w, c.h); this.sea.update(cam, w, f, this.mir);
  }
  dispose() { this.st.dispose(); this.mir.rt.dispose(); this.pSt.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); this.sea.mesh.geometry.dispose(); this.sea.mat.dispose(); const s = this.sim; s.ping.dispose(); s.pong.dispose(); s.c.forEach((x) => { x.out.dispose(); x.h0.dispose(); x.wv.dispose(); }); [s.pSpec, s.pH, s.pV, s.pOut].forEach((p) => p.dispose()); }
}
