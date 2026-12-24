// Maskinrummet: ljus, skuggor, omgivning, kamera, snittet genom skrovet och starten av motor 3 och 4.
import * as THREE from 'three';
import { POST } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { rail, aim } from '../engine/rig.js';
import { clamp, lerp, ramp, ramp5, inv, smooth, bump, hash, fbm1, noise1, outCubic, TAU } from '../engine/math.js';
import { Verkstad } from './maskin-bygge.js';
import { motor, rum, skrov, karna, KARNA, MOTOR_Z, SKROV } from './maskin-modell.js';
import { NT, VERT, FRAG, DEPTH_FRAG, Passen, grungeTexture, durkTexture, dekalTexture } from './maskin-ljus.js';

// rörlampor: mitt, längd, axel. 0–7 hör till motor 3, 8–11 till motor 4, resten lyser hela natten.
const LAMP = []; for (const z of [-1.15, -5.85, -10.6]) for (let i = 0; i < 4; i++) LAMP.push([3.1 - i * 2.6, 5.35, z, 1.5, 'x']);
LAMP.push([-9.4, 5.3, .1, 1.5, 'z'], [2.4, 5.35, 5.9, 1.5, 'x'], [-3.4, 5.35, 5.9, 1.5, 'x'], [3.2, 7.2, -11.6, 1.5, 'x'], [-7.2, 7.2, -11.6, 1.5, 'x'], [6.2, 7.2, 11.6, 1.5, 'x'], [-13.0, 3.2, 5.0, 1.5, 'z'], [11.2, 5.2, -4.2, 1.5, 'z'], [9.8, 5.3, 1.7, 1.5, 'z'], [8.4, 5.3, -9.6, 1.5, 'x'], [5.45, 1.27, -.10, .06, 'z'], [-13.7, 8.5, -1.8, 5.0, 'z']);
const LYS = [1, .80, .55], NATT = [1, .70, .40], KALL = [.42, .64, 1];
const SPOT = [ // läge, mål, halv vinkel (grader), mjuk kant, styrka, färg
  { p: [-.6, 26.4, 1.2], l: [-2.4, 0, -.6], a: 19, s: .35, c: KALL }, { p: [-12.7, 9.9, -10.6], l: [5.5, 1.2, 2.2], a: 40, s: .45, c: [1, .62, .32] },
  { p: [4.9, 9.9, -.4], l: [-2.2, 1.7, -4.1], a: 34, s: .5, c: [1, .80, .56] }, { p: [4.4, 9.9, -6.2], l: [-2.2, 1.6, -9.0], a: 34, s: .5, c: [1, .80, .56] }];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const V3 = (a) => new THREE.Vector3(...a), V = (value) => ({ value });

// dekaler behöver genomskinliga hål, och det bromsar grafikkortet. De läggs sist i en egen grupp så att allt annat slipper.
function dela(g) { const I = g.index.array, S = g.attributes.aSrf.array, A = [], B = []; for (let i = 0; i < I.length; i += 3) (S[I[i] * 4 + 2] === 8 ? B : A).push(I[i], I[i + 1], I[i + 2]); g.setIndex(new THREE.BufferAttribute(cat(A, B), 1)); g.addGroup(0, A.length, 0); g.addGroup(A.length, B.length, 1); }
const cat = (a, b) => { const o = new Uint32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

export class Rum {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(45, 1.78, .05, 80); this.post = { ...POST }; this.trash = []; }
  async load() {
    const { ctx } = this, r = ctx.r, q = ctx.q.name, S = SKROV;
    const U = this.U = { eng: V([0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0))), uW: V(0), tG: V(grungeTexture(ctx)), tD: V(durkTexture(ctx)), tDek: V(dekalTexture(ctx)), tAO: V(null), tVol: V(null), env0: V(null), env1: V(null), envM: V(0), uCap: V(0), uDis: V(.016), uUt: V(1), iRes: V(new THREE.Vector2()), amb: V(new THREE.Vector3()), lys: V(new THREE.Vector4(1, 1, 0, 0)), on: V(new Float32Array(NT)),
      tA: V([...Array(NT)].map(() => new THREE.Vector4())), tB: V([...Array(NT)].map(() => new THREE.Vector4())), tC: V([...Array(NT)].map(() => new THREE.Vector3())), sP: V(SPOT.map(() => new THREE.Vector4())), sD: V(SPOT.map(() => new THREE.Vector4())), sC: V(SPOT.map(() => new THREE.Vector3())), sM: V(SPOT.map(() => new THREE.Matrix4())), tSh: V(null), uSh: V(0),
      kR: V(new THREE.Vector3()), kX: V(new THREE.Vector2(S.x, S.y)), kH: V(new THREE.Vector2()), ringC: V([new THREE.Vector3(), new THREE.Vector3()]), uK: V(new THREE.Vector4(KARNA.x, KARNA.z, 0, 0)), uKl: V(.03) };
    LAMP.forEach(([x, y, z, L, ax], i) => { const d = L / 2, k = ax === 'x' ? 0 : 2, a = [x, y, z], b = [x, y, z]; a[k] -= d; b[k] += d; U.tA.value[i].set(...a, i < 22 ? .03 : i === 22 ? .02 : .4); U.tB.value[i].set(...b, i === 23 ? 9 : i === 22 ? 4 : 0); });
    // geometri
    const G = this.G = { m: motor().geometry(), r: this._rum().geometry(), s: skrov().geometry(), k: karna().geometry() }; dela(G.m); dela(G.r); this.trash.push(...Object.values(G));
    const vs = COMMON + VERT, mat = (defines = {}, side = THREE.DoubleSide) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: FRAG, uniforms: U, defines, side, alphaToCoverage: ctx.core.maxSamples > 0 && !!(defines.SNITT || defines.KARNA) }), dep = (defines = {}, po = false) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: DEPTH_FRAG, uniforms: U, defines, side: THREE.DoubleSide, polygonOffset: po, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
    this.mat = [mat(), mat({ DEKAL: 1 })]; this.matK = [mat({ KARNA: 1 }), mat({ DEKAL: 1 })]; this.matS = mat({ SNITT: 1 }); this.dep = dep(); this.depS = dep({ SNITT: 1 }); this.depK = dep({ KARNA: 1 }); this.depL = dep({}, true); this.trash.push(...this.mat, ...this.matK, this.matS, this.dep, this.depS, this.depK, this.depL);
    const E = this.E = new THREE.InstancedMesh(G.m, this.mat, 4), M4 = new THREE.Matrix4(); MOTOR_Z.forEach((z, i) => E.setMatrixAt(i, M4.makeTranslation(0, 0, z))); this.R = new THREE.Mesh(G.r, this.mat); this.S = new THREE.Mesh(G.s, this.matS); this.K = new THREE.Mesh(G.k, this.matK[0]); this.K.visible = false;
    for (const m of [E, this.R, this.S, this.K]) { m.frustumCulled = false; m.matrixAutoUpdate = false; this.scene.add(m); }
    this._vatten(U); this.pass = new Passen(ctx, { sP: U.sP, sD: U.sD, sC: U.sC, sM: U.sM, tSh: U.tSh, uSh: U.uSh, tA: U.tA, tB: U.tB, tC: U.tC });
    // skuggkartor: allt som kastar skugga står stilla, så de ritas en gång
    const N = { ultra: 4096, high: 3072, med: 2048, low: 1024 }[q], sh = this.sh = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: true }); const dt = sh.depthTexture = new THREE.DepthTexture(N, N, THREE.FloatType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; this.trash.push(sh, dt);
    const lc = new THREE.PerspectiveCamera(), prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; sh.scissorTest = true; this._sätt(E, this.depL); this._sätt(this.R, this.depL); this.S.visible = this.W.visible = false;
    SPOT.forEach((s, i) => { lc.fov = s.a * 2 + 1.5; lc.aspect = 1; lc.near = .4; lc.far = 40; lc.position.set(...s.p); lc.up.set(0, i ? 1 : 0, i ? 0 : 1); lc.lookAt(...s.l); lc.updateProjectionMatrix(); lc.updateMatrixWorld(true); const x = (i & 1) * N / 2, y = (i >> 1) * N / 2; sh.viewport.set(x, y, N / 2, N / 2); sh.scissor.set(x, y, N / 2, N / 2); r.setRenderTarget(sh); r.clear(); r.render(this.scene, lc); U.sM.value[i].multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse); const d = V3(s.l).sub(V3(s.p)).normalize(), c0 = Math.cos((s.a * Math.PI) / 180); U.sD.value[i].set(d.x, d.y, d.z, c0); U.sP.value[i].set(...s.p, lerp(c0, 1, s.s)); });
    U.tSh.value = dt; U.uSh.value = 1.6 / N; r.autoClear = ac; this._sätt(E, this.mat); this._sätt(this.R, this.mat); r.setRenderTarget(prev);
    // omgivningen fångas i rummet självt, natt och vaket, med en extra studs
    const n = q === 'low' || q === 'med' ? 128 : 256, cr = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false }), cc = new THREE.CubeCamera(.3, 60, cr); cc.position.set(3.4, 4.6, -.6); cc.updateMatrixWorld(true); const pm = new THREE.PMREMGenerator(r), K = [];
    for (const vaken of [0, 1]) { let last = null; for (const cap of [2, 1]) { this._ljus({ natt: 1, m3: vaken, m4: vaken, w: 0, lamp3: [1, 1, 1, 1, 1, 1, 1, 1].map(() => vaken), lamp4: [1, 1, 1, 1].map(() => vaken) }); U.uCap.value = cap; U.env0.value = U.env1.value = last; U.envM.value = 0; U.kR.value.set(0, 0, 0); if (cap === 2) U.env0.value = U.env1.value = ctx.core.black; cc.update(r, this.scene); const t = pm.fromCubemap(cr.texture); if (last) last.userData.rt.dispose(); t.texture.userData = { rt: t }; last = t.texture; this.trash; if (cap === 1) K.push(t); } }
    U.uCap.value = 0; U.env0.value = K[0].texture; U.env1.value = K[1].texture; this.trash.push(...K); cr.dispose(); pm.dispose(); r.setRenderTarget(prev); this.S.visible = this.W.visible = true;
  }
  _sätt(m, x) { m.material = x; }
  // lampornas armaturer läggs till i rummets nät
  _rum() { const R = rum(); LAMP.forEach(([x, y, z, L, ax], i) => { if (i > 21) return; R.push(x, y, z, 0, ax === 'x' ? 0 : Math.PI / 2, 0); R.aux = 0; R.m('vit', { c: 0xd8d9d2 }); R.box(0, .075, 0, L + .16, .05, .15, .012); for (const s of [-1, 1]) { R.box(s * (L / 2 + .055), .03, 0, .05, .09, .13, .008); R.push(0, .035, s * .085, s * -.62, 0, 0); R.box(0, 0, 0, L + .10, .008, .075, .002); R.pop(); R.m('galv'); R.tube([[s * L * .36, .1, 0], [s * L * .36, .4 + (y > 6 ? .1 : 0), 0]], .007, { seg: 6 }); R.m('vit', { c: 0xd8d9d2 }); } R.aux = 64 + i; R.m('vit', { c: 0xfff4e0 }); R.s[2] = 5; for (const s of [-1, 1]) R.cyl(-L / 2 + .03, .012, s * .033, .013, L - .06, 'x', 12, .004); R.aux = 0; R.m('gummi'); if (y < 6) R.tube([[L * .3, .1, .03], [L * .34, .28, .10], [L * .2, .42, .02]], .006, { seg: 6 }); R.pop(); }); return R; }

  // vattnet i sidotanken: står som glas i snittet
  _vatten(U) { const S = SKROV, g = new THREE.BufferGeometry(), P = [], N = [], seg = 96; const ut = S.ut - S.plåt - .002, inn = S.tank + .002; // yta
    P.push(S.x - 5.5, S.vatten, inn, S.x + 5.5, S.vatten, inn, S.x + 5.5, S.vatten, ut, S.x - 5.5, S.vatten, inn, S.x + 5.5, S.vatten, ut, S.x - 5.5, S.vatten, ut); for (let i = 0; i < 6; i++) N.push(0, 1, 0);
    for (let i = 0; i < seg; i++) { const a = Math.PI + (i / seg) * Math.PI, b = Math.PI + ((i + 1) / seg) * Math.PI, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)]; for (const [c, z] of [[A, inn], [B, inn], [B, ut], [A, inn], [B, ut], [A, ut]]) { P.push(c[0], c[1], z); N.push(-c[0], -c[1], .02); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    const vs = `uniform vec3 kR; uniform vec2 kX; out vec3 vP, vN; void main(){ vec3 p = position; if(normal.z > .01) p.xy = kX + p.xy*max(kR.y, .001); vP = p; vN = normal; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`, Y = S.vatten.toFixed(3);
    const fs = (tint) => `precision highp float; in vec3 vP, vN; out vec4 o; ${COMMON}${HASH}${NOISE} uniform vec3 kR, ringC[2]; uniform vec2 kX; uniform float uW;
      float H(vec2 q){ return vnoise(q*vec2(7.,11.) + uW*.45) + .5*vnoise(q.yx*vec2(19.,15.) - uW*.6) + .25*vnoise(q*37. + uW); }
      void main(){ float r = length(vP.xy - kX); bool yta = vN.z < .01; if(kR.y < .02 || (yta && r < kR.y) || (!yta && vP.y > ${Y})) discard; vec3 V = normalize(cameraPosition - vP), N = yta ? vec3(0., 1., 0.) : normalize(vN); vec2 q = yta ? vP.xz : vec2(atan(vP.y-kX.y, vP.x-kX.x)*.7, vP.z); float h = H(q), e = .004; vec2 gr = vec2(H(q + vec2(e,0.)) - h, H(q + vec2(0.,e)) - h)/e; if(yta) N = normalize(vec3(-gr.x*.011, 1., -gr.y*.011)); else { vec3 T = vec3(-N.y, N.x, 0.); N = normalize(N - T*gr.x*.008 - vec3(0.,0.,1.)*gr.y*.008); } if(dot(N,V) < 0.) N = -N; float nv = dot(N, V), F = .02 + .98*pow(1. - nv, 5.);
      ${tint ? 'float d = yta ? .5 : .7; o = vec4(exp(-vec3(1.25,.42,.36)*d/max(nv, .35))*(1. - F), 1.);' : `vec3 L = vec3(0.), R = reflect(-V, N); for(int i=0;i<2;i++){ if(ringC[i].r <= .0005) continue; float z = i == 0 ? 14.285 : 12.95, rr = i == 0 ? kR.x : kR.z; for(int j=0;j<10;j++){ float an = (float(j)+.5)/10.*TAU; vec3 l = vec3(kX + vec2(cos(an), sin(an))*rr, z) - vP; float d2 = dot(l,l) + .01; l /= sqrt(d2); float s = max(dot(R, l), 0.); L += ringC[i]*(pow(s, 260.)*9.*F*12. + .010)/d2; } }
      float k = 0.; { vec2 u = vP.xz*vec2(11., 13.); u += vec2(vnoise(u*.6 + uW*.5), vnoise(u*.6 + 7. - uW*.4))*1.7; float a = abs(vnoise(u + uW*.3) - .5), b = abs(vnoise(u*1.7 - uW*.35) - .5); k = pow(sat(1. - (a + b)*2.2), 5.); } float ljus = dot(ringC[1], vec3(.33)) + .4*dot(ringC[0], vec3(.33)); float men = yta ? 0. : exp(-sq((vP.y - ${Y} + .006)/.0045)); vec3 varm = vec3(1., .50, .20); L += (vec3(.012,.050,.056)*(.35 + 1.6*k) + varm*k*.05)*ljus + (vec3(.5,.8,.85)*.10 + varm*.5)*men*(.05 + ljus) + F*vec3(.030,.040,.055); o = vec4(L, 1.);`} }`;
    const bl = { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, uniforms: U, vertexShader: vs, glslVersion: THREE.GLSL3 }, m1 = new THREE.ShaderMaterial({ ...bl, fragmentShader: fs(true), blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }), m2 = new THREE.ShaderMaterial({ ...bl, fragmentShader: fs(false), blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.W = new THREE.Group(); [m1, m2].forEach((m, i) => { const w = new THREE.Mesh(g, m); w.frustumCulled = false; w.renderOrder = 5 + i; this.W.add(w); }); this.scene.add(this.W); this.trash.push(g, m1, m2); }

  // allt ljus ur ett tillstånd
  _ljus({ natt, m3, m4, lamp3, lamp4, w }) { const U = this.U, set = (i, k, c) => { U.tC.value[i].set(c[0] * k, c[1] * k, c[2] * k); U.on.value[i] = k; };
    for (let i = 0; i < 8; i++) { set(i, 9 * lamp3[i], LYS); U.on.value[i] = .15 + 22 * lamp3[i]; } for (let i = 0; i < 4; i++) { set(8 + i, 9 * lamp4[i], LYS); U.on.value[8 + i] = .15 + 22 * lamp4[i]; }
    const n = [8, 8, 8, 9, 8, 7, 8, 15, 13, 13]; for (let i = 0; i < 10; i++) { const k = natt * n[i] * (1 + .03 * Math.sin(w * 3.1 + i * 2)); set(12 + i, k, NATT); U.on.value[12 + i] = 9 * natt; }
    U.amb.value.set(.020, .027, .040).multiplyScalar(natt); set(22, 1.5, [1, .60, .27]); set(23, 7, [1, .66, .34]); U.lys.value.set(2.2, 9, 0, 0); U.sC.value[0].set(...KALL).multiplyScalar(1500 * natt); U.sC.value[1].set(...SPOT[1].c).multiplyScalar(330 * natt); U.sC.value[2].set(...SPOT[2].c).multiplyScalar(210 * m3); U.sC.value[3].set(...SPOT[3].c).multiplyScalar(210 * m4); }

  update(t, w, f) {
    const { U, camera: cam, ctx } = this, e = f.ev, S = SKROV; cam.aspect = ctx.core.aspect; cam.near = .05; cam.far = 80; const van = f.shot === 'lab' ? 0 : Math.max(0, w - (f.abs ?? w) - .02); // hur länge bilden hållits kvar medan världen gått vidare: motorerna går då också vidare
    // ---- motorerna startar
    const varv = (t0) => { const s = t - t0; if (s <= 0) return [0, 0, 0, 0]; const a = Math.min(s, 2.6), om = 52, fi = (s < 2.6 ? om * a * a * a / (3 * 2.6 * 2.6) : om * 2.6 / 3 + om * (s - 2.6)), fv = fi + om * van; const run = ramp(s, .25, 2.2), ryck = Math.exp(-s * 2.6) * Math.sin(s * 21) * .017 + Math.exp(-Math.max(s - .55, 0) * 3) * (s > .55 ? Math.sin((s - .55) * 26) * .009 : 0); return [run, fv, ryck, .0011 * run + .004 * bump(s, 0, .1, .4, 1.4)]; };
    const m3 = varv(e.me3), m4 = varv(e.me4); U.eng.value[2].set(...m3); U.eng.value[3].set(...m4); U.uW.value = w;
    const tänd = (t0, i) => { const s = t - t0; if (s <= 0) return 0; const blink = s < .12 ? .35 * smooth(s / .06) * (1 - smooth((s - .06) / .06)) : 0; return blink + ramp(s, .16, .55) * (1 + .5 * Math.exp(-(s - .16) * 4)); };
    const lamp3 = [0, 1, 2, 3, 0, 1, 2, 3].map((k, i) => tänd(e.me3 + .10 + k * .21 + (i > 3 ? .09 : 0))), lamp4 = [0, 1, 2, 3].map((k) => tänd(e.me4 + .08 + k * .20)); this._ljus({ natt: 1, m3: ramp(t, e.me3 + .1, e.me3 + 1.2), m4: ramp(t, e.me4 + .1, e.me4 + 1.2), lamp3, lamp4, w });
    U.envM.value = ramp(t, e.me3 + .15, e.me3 + 1.3) * .6 + ramp(t, e.me4 + .1, e.me4 + 1.1) * .4;
    // ---- snittet
    const u1 = ramp5(t, e.cut, e.cut + 1.35), u2 = ramp5(t, e.cut + 1.45, e.cut + 3.0), R1 = .78 * u1, R2 = .70 * ramp5(t, e.cut + .1, e.cut + 1.5), R3 = .92 * u2; U.kR.value.set(R1, R2, R3); const het = (t0, t1) => (t < t0 ? 0 : lerp(1900, 760, Math.pow(inv(t1, t1 + 2.4, t), .6))); U.kH.value.set(het(e.cut, e.cut + 1.3), het(e.cut + 1.45, e.cut + 2.9)); const gl = (T) => Math.pow(Math.max(T - 700, 0) / 1200, 3); U.ringC.value[0].set(1, .42, .12).multiplyScalar(.13 * gl(U.kH.value.x) * (R1 + .05)); U.ringC.value[1].set(1, .46, .15).multiplyScalar(.16 * gl(U.kH.value.y) * (R3 + .05)); U.uUt.value = 1;
    // ---- kärnan genom locket
    const k0 = e.enter - .05, kr = KARNA.r * ramp5(t, k0, k0 + .95), hk = t < k0 ? 0 : Math.pow(1 - inv(k0 + .8, k0 + 2.2, t), 2); U.uK.value.set(KARNA.x, KARNA.z, kr, .30 * hk); this.K.visible = kr > .001; this.em = this.K.visible ? this.matK : this.mat;
    // ---- kameran
    const k = this._kamera(t, e);
    this.S.visible = this.W.visible = k.p[2] > 10.5 || f.explore; aim(cam, k, { hand: t > e.enter ? .002 : .006, w, seed: 3, orbit: f.orbit, aspectFit: 1.35, floor: .4 });
    if (t > e.enter - 1) { const d = _a.set(k.l[0] - k.p[0], k.l[1] - k.p[1], k.l[2] - k.p[2]).normalize(), u = ramp(t, e.enter - 1, e.enter + .5); _b.set(-u, 1 - u * .9, -.12 * u).normalize(); _m.lookAt(_c.set(0, 0, 0), d, _b); _q.setFromRotationMatrix(_m); cam.quaternion.slerp(_q, ramp(t, e.enter - 1, e.enter - .2)); cam.updateMatrixWorld(true); }
    const P = this.pass.vol.u.puff.value; for (let i = 0; i < 3; i++) P[i].set(0, 0, 0, 0); const pf = (i, t0, z, x) => { const s = t - t0; if (s > 0 && s < 4) P[i].set(x + s * .15, 2.7 + s * .35, z, s); }; pf(0, e.me3, MOTOR_Z[2] + 1.0, 1.8); pf(1, e.me4, MOTOR_Z[3] + 1.0, 1.8);
    const vk = U.envM.value; this.pass.vol.u.dis.value = lerp(.030, .024, vk); this.pass.vol.u.disL.value = lerp(lerp(.0062, .0046, ramp(t, 5.5, 8.5)), .0040, vk); this.pass.vol.u.disK.value = [2.6, .22, .16, .16]; this.post = { ...POST, exposure: lerp(1 + .38 * ramp(t, 2.3, 4.2), .96, vk), bloom: .11, contrast: lerp(1.12 + .10 * ramp(t, 2.3, 4.2), 1.24, vk), saturation: lerp(1.06, 1.12, vk), vignette: lerp(.30, .38, vk), gain: [1 + .02 * vk, 1, 1 - .03 * vk], dof: k.dof || 0, focus: k.focus || 6, dofMax: 1 }; U.uKl.value = lerp(.055, .020, ramp(t, e.enter + .8, e.enter + 2.0)); this._text(t, f, e);
  }
  _text(t, f, e) {
    if (f.rewind || f.explore) return; const o = this.ctx.overlay, tr = this.ctx.tr, smal = this.ctx.core.aspect < 1, x = smal ? .08 : .065, y = smal ? .197 : .43, skugga = smal ? 'text-shadow:0 0 .3em rgba(8,7,5,.75),0 0 1em rgba(8,7,5,.65),0 0 2.2em rgba(8,7,5,.6)' : 'text-shadow:0 0 .5em rgba(8,7,5,.45),0 0 1.6em rgba(8,7,5,.40)', ut = 1 - ramp(t, e.enter - .55, e.enter - .15), a = ramp(t, e.me3 + .10, e.me3 + .55) * ut;
    o.put('maskin.tid', { text: tr({ sv: '04.15', en: '04:15' }), cls: 'num m', x, y, ax: '0%', a, style: skugga }); o.put('maskin.motor', { html: tr({ sv: 'Huvudmotor 3', en: 'Main engine 3' }) + `<span style="opacity:${ramp(t, e.me4 + .10, e.me4 + .55).toFixed(3)}">${tr({ sv: ' och 4', en: ', then 4' })}</span>`, cls: 'cap', x: x + .003, y: y + (smal ? .042 : .072), ax: '0%', a: ramp(t, e.me3 + .35, e.me3 + .8) * ut, style: skugga });
  }
  _kamera(t, e) {
    const c = [KARNA.x, KARNA.z], R = this.rals ||= rail([
      { t: 0, p: [8.6, 6, 16.9], l: [8.6, 6, 5], f: 40 }, { t: 1.7, p: [8.6, 6, 15.7], l: [8.6, 5.99, 4.5], f: 42 }, { t: 2.55, p: [8.6, 6.0, 14.35], l: [8.4, 5.8, 3.4], f: 46 }, { t: 3.55, p: [8.6, 6.0, 13.15], l: [6.0, 5.1, 3.4], f: 52 }, { t: e.inside, p: [8.62, 6.0, 11.95], l: [2.6, 4.1, 2.4], f: 56 },
      { t: 5.9, p: [9.2, 5.95, 8.6], l: [.2, 3.6, -.2], f: 57 }, { t: 7.4, p: [9.8, 5.65, 4.2], l: [-.6, 3.6, -.4], f: 57 }, { t: 8.9, p: [9.3, 5.35, .9], l: [-3, 3.7, -.4], f: 55 }, { t: e.me3, p: [8.1, 5.15, -.7], l: [-2.6, 3.0, -2.6], f: 52 },
      { t: e.me4 + .3, p: [6.0, 5.0, -1.9], l: [-1.8, 2.5, -3.9], f: 49 }, { t: e.enter, p: [3.1, 4.72, -3.0], l: [.2, 2.7, -3.5], f: 48 }, { t: e.enter + .95, p: [c[0] + .10, 4.05, c[1] + .02], l: [c[0], 2.5, c[1]], f: 52 }, { t: 15.24, p: [c[0] + .012, 2.52, c[1]], l: [c[0], 1.8, c[1]], f: 62 }, { t: 17.2, p: [c[0] + .012, 2.12, c[1]], l: [c[0], 1.6, c[1]], f: 66 }]);
    const k = R(t); k.focus = Math.hypot(k.p[0] - k.l[0], k.p[1] - k.l[1], k.p[2] - k.l[2]); return k; }

  render(rt, w, f) { const { ctx, U, pass, camera: cam } = this, r = ctx.r, C = ctx.core; pass.size(C.w, C.h); U.iRes.value.set(1 / C.w, 1 / C.h); const ac = r.autoClear; r.autoClear = false;
    this.E.material = this.K.visible ? this.depK : this.dep; this.R.material = this.dep; this.S.material = this.depS; this.K.material = this.dep; const wv = this.W.visible; this.W.visible = false; r.setRenderTarget(pass.Z); r.clear(); r.render(this.scene, cam); this.E.material = this.em; this.R.material = this.mat; this.K.material = this.matK[0]; this.S.material = this.matS; this.W.visible = wv;
    r.autoClear = true; pass.run(cam, w, f.jit || 0, this.S.visible ? 1 : 0); r.autoClear = false; U.tAO.value = pass.a.texture; U.tVol.value = pass.v.texture; r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, cam); r.autoClear = ac; }
  dispose() { this.trash.forEach((x) => x.dispose?.()); this.pass?.dispose(); }
}
