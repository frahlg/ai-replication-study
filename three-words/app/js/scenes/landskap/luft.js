// Luft: dimma med solstrålar (strålgång i halv upplösning, skuggorna kommer ur stenens skuggkarta), sammansättning, vatten och ljuspunkter.
import * as THREE from 'three';
import { Pass } from '../../engine/core.js';
import { COMMON, HASH, NOISE } from '../../engine/glsl.js';
import { LIGHT, target, noise3 } from './sten.js';

const V = (value) => ({ value });
const DEPTH = /* glsl */`uniform sampler2D tD; uniform mat4 iP, cW; uniform float near, far;
  float lin(float z){ return near*far/(far - z*(far - near)); } float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
  vec3 ray(vec2 uv){ vec4 h = iP*vec4(uv*2. - 1., 1., 1.); return h.xyz/h.w/(-h.z/h.w); }                                    // längd 1 i djupled
`;
export const AIR = /* glsl */`uniform highp sampler3D tN; uniform vec4 uFog, uHaze, uFogBox; uniform float uFogUt; uniform vec2 uCut, uSplit; uniform vec3 uHazeC; uniform float uTime, uGlowK, uSunK;
  // uFog: täthet, höjd, botten, moln 0..1. uHaze: täthet, höjd, räckvidd, framåtspridning
  float dens(vec3 p, float d){ float y = max(p.y - uFog.z, 0.); if(y > uFog.y*6.) return 0.; vec3 q = p*vec3(.034,.075,.034) + vec3(uTime*.010, -uTime*.004, uTime*.016); float w = 1. - smoothstep(60., 110., d), n = textureLod(tN, q, 0.).r*.62 + (w > 0. ? mix(.5, textureLod(tN, q*2.7 + vec3(.3, uTime*.011, .1), 0.).r, w) : .5)*.38; /* det fina molnet är finare än stegen långt bort */ float m = mix(1., smoothstep(.36,.70,n)*2.1, uFog.w); vec2 b = smoothstep(uFogBox.xy - 9., uFogBox.xy, p.xz)*(1. - smoothstep(uFogBox.zw, uFogBox.zw + 9., p.xz)); return uFog.x*exp(-y/(uFog.y*(.7 + .6*n)))*m*mix(uFogUt, 1., b.x*b.y); }
  float hg(float c, float g){ float g2 = g*g; return (1. - g2)/pow(1. + g2 - 2.*g*c, 1.5)*.25; }
`;

export class Air {
  constructor(ctx, L, sky, { steps } = {}) {
    this.ctx = ctx; const n = steps || { ultra: 56, high: 27, med: 20, low: 14 }[ctx.q.name];
    this.u = { ...L, tD: V(null), iP: V(new THREE.Matrix4()), cW: V(new THREE.Matrix4()), near: V(0.1), far: V(1000), tN: V(noise3(ctx)), uFog: V(new THREE.Vector4(0.1, 2.5, 0, 1)), uHaze: V(new THREE.Vector4(0.002, 30, 420, 0.72)), uFogBox: V(new THREE.Vector4(-1e4, -1e4, 1e4, 1e4)), uFogUt: V(.45), uCut: V(new THREE.Vector2(1e6, 1)), uSplit: V(new THREE.Vector2(9, 1)), uHazeC: V(new THREE.Color(1, 1, 1)), uTime: V(0), uJit: V(0), uGlowK: V(1), uSunK: V(1), uGolv: V(-1e5) };          // uGolv: dimman slutar vid den höjden (halet, när isen är borta)
    this.pFog = new Pass(/* glsl */`${HASH}${LIGHT}${DEPTH}${AIR} uniform float uJit, uGolv;
      float bay(vec2 p){ ivec2 q = ivec2(p) & 3; int a = q.x ^ q.y, b = q.y; return (float(((a & 1) << 3) | ((b & 1) << 2) | (a & 2) | ((b & 2) >> 1)) + .5)/16.; } /* 16 olika startpunkter i varje ruta om 4x4: pMix väger alla lika, så rutmönstret tar ut sig självt */
      void main(){ float z = textureLod(tD, vUv, 0.).r; vec3 v = ray(vUv), rd = normalize(mat3(cW)*v); float L = z >= 1. ? 1e5 : lin(z)*length(v), tm = min(min(L, uHaze.z), rd.y < -1e-4 ? (uGolv - uEye.y)/rd.y : 1e9); vec3 col = vec3(0.); float T = 1.; float c = dot(rd, uSun), ph = mix(hg(c, uHaze.w), hg(c, -.15), .28); vec3 sunC = uSunC*ph*uSunK, hz = normalize(vec3(rd.x, .06, rd.z));
        vec3 amb = (skyAt(vec3(0,1,0), 5.5)*.55 + skyAt(hz, 4.5)*.55)*uHazeC; float j = fract(bay(gl_FragCoord.xy) + uJit*7.137), k = 3.2, ek = exp(k) - 1., pt = 0.;
        for(int i=0;i<${n};i++){ float x = (float(i) + j)/${n}., t = tm*(exp(k*(float(i) + 1.)/${n}.) - 1.)/ek, ts = tm*(exp(k*x) - 1.)/ek; vec3 p = uEye + rd*ts; float dt = t - pt; pt = t;
          float vf = dens(p, ts), hf = uHaze.x*exp(-max(p.y, 0.)/uHaze.y)*sat((ts - 12.)/110.), rho = (vf + hf)*(1. - smoothstep(uCut.x - uCut.y, uCut.x + uCut.y, p.x)); if(rho < 1e-6) continue; vec2 u = muv(p.xz), ua = abs(u - .5); float occ = 1.; bool sch = shaftIn(p) > 0.; if(sch) occ = shaftLit(p); vec3 S = sunC*sunAt(p);
          if(p.y < uTop + 7. && max(ua.x, ua.y) < .53){ if(!sch) occ = 1. - .62*sat((textureLod(tH, u, uLod + 3.6).r - p.y)*.16); float gy = p.y - textureLod(tH, u, uLod + 1.).r; if(gy < 7.) S += uGlow*uGlowK*glowAt(p)*exp(-max(gy, 0.)*.75)*.30; } /* bara där det finns sten i närheten */
          S += amb*occ; float a = exp(-rho*dt); col += T*S*(1. - a); T *= a; if(T < .004) break; }
        if(z < 1. && L > uHaze.z && T > .004){ /* bortom räckvidden: resten av sträckan räknas i ett svep, så att diset inte tar slut vid en linje på havet */
          vec3 a = uEye + rd*uHaze.z, b = uEye + rd*min(L, 6e3); vec2 H = vec2(uFog.y*.95, uHaze.y), y0 = max(vec2(a.y - uFog.z, a.y), 0.), y1 = max(vec2(b.y - uFog.z, b.y), 0.), q = H/max(abs(rd.y), .0015)*abs(exp(-y1/H) - exp(-y0/H));
          float t2 = exp(-(q.x*uFog.x*uFogUt*.8 + q.y*uHaze.x)*(1. - smoothstep(uCut.x - uCut.y, uCut.x + uCut.y, max(a.x, b.x)))*(1. - smoothstep(uSplit.x - uSplit.y, uSplit.x + uSplit.y, rd.x/max(length(rd.xz), .05)))); col += T*(1. - t2)*skyAt(normalize(vec3(rd.x, .012, rd.z)), 1.5); T *= t2; }
        o = vec4(col, T); }`, { ...this.u });
    this.pMix = new Pass(/* glsl */`${DEPTH} uniform sampler2D tC, tF; uniform vec2 px; 
      void main(){ vec3 c = textureLod(tC, vUv, 0.).rgb; float z = textureLod(tD, vUv, 0.).r, d = lin(z), tol = .05 + d*(.02 + d*1e-4); vec2 q = vUv/px - .5, b = floor(q + .5), f = q - b; vec4 s = vec4(0.); float w = 0.;
        for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 g = vec2(x,y), uv = (b + g + .5)*px, e = clamp(2.5 - abs(g - f), 0., 1.); float r = (lin(textureLod(tD, uv, 0.).r) - d)/tol, k; r *= r; k = e.x*e.y*(1e-4 + 1./(1. + r*r)); s += textureLod(tF, uv, 0.)*k; w += k; }
        s /= w; o = vec4(c*s.a + s.rgb, min(d, 6e4)); }`, { tC: V(null), tF: V(null), px: V(new THREE.Vector2()), tD: this.u.tD, iP: this.u.iP, cW: this.u.cW, near: this.u.near, far: this.u.far });
    this.pCopy = new Pass(`uniform sampler2D t; void main(){ o = vec4(textureLod(t, vUv, 0.).rgb, 1.); }`, { t: V(null) });
    this.T = null;
  }
  size() { const { w, h } = this.ctx.core; if (this.T && this.T.width === w && this.T.height === h) return; this.T?.dispose(); this.F?.dispose(); this.T = target(w, h); this.F = target(Math.ceil(w / 2), Math.ceil(h / 2)); }
  // rt har redan de täta sakerna. Lägger dimma över dem och lämnar färdig bild i rt (djupet finns kvar) och i this.T (rgb, a = djup i meter)
  apply(r, rt, cam, f) {
    this.size(); const u = this.u, m = this.pMix.u; u.tD.value = rt.depthTexture; u.iP.value.copy(cam.projectionMatrixInverse); u.cW.value.copy(cam.matrixWorld); u.near.value = cam.near; u.far.value = cam.far; u.uJit.value = f?.jit || 0;
    const ac = r.autoClear; r.autoClear = false; this.pFog.render(r, this.F); m.tC.value = rt.texture; m.tF.value = this.F.texture; m.px.value.set(1 / this.F.width, 1 / this.F.height); this.pMix.render(r, this.T); this.pCopy.u.t.value = this.T.texture; this.pCopy.render(r, rt); r.autoClear = ac;
  }
  dispose() { this.T?.dispose(); this.F?.dispose(); this.pFog.dispose(); this.pMix.dispose(); this.pCopy.dispose(); }
}

// Stilla vatten runt stenen: himmel, spegelbild av pelarna ur höjdkartan, små krusningar som försvinner med avståndet
export function water(ctx, L, y = -0.35, size = 2600) {
  const u = { ...L, tN: V(noise3(ctx)), uTime: V(0), uJit: V(0), uRip: V(1), uRf: V(1), uPix: V(0.0007), uCut: V(new THREE.Vector2(1e6, 1)), uSplit: V(new THREE.Vector2(9, 1)), uDeep: V(new THREE.Color(0.010, 0.022, 0.030)) };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: `out vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: /* glsl */`precision highp float; precision highp sampler3D; in vec3 vW; out vec4 o; ${COMMON}${HASH}${LIGHT} uniform sampler3D tN; uniform vec2 uSplit; uniform float uTime, uJit, uRip, uRf, uPix; uniform vec2 uCut; uniform vec3 uDeep; float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
      float hw(vec2 p, float d, float l){ return textureLod(tN, vec3(p*.021, uTime*.018), l).r*.55 + textureLod(tN, vec3(p.yx*.083 + .3, uTime*.045), l + 2.).r*.15*exp(-d*.008) + textureLod(tN, vec3(p*.29 + .7, uTime*.09), 0.).r*.030*exp(-d*.045); }
      void main(){ float cut; { vec2 q = vW.xz - uEye.xz; float l = max(length(q), .05); cut = (1. - smoothstep(uCut.x - uCut.y, uCut.x + uCut.y, vW.x - max(uSplit.x + uSplit.y, 0.)*l))*(1. - smoothstep(uSplit.x - uSplit.y, uSplit.x + uSplit.y, q.x/l)); } /* samma mörker som himlen ovanför */ if(cut <= 0.){ o = vec4(0.,0.,0.,1.); return; } vec3 Vv = uEye - vW; float d = length(Vv); vec3 V = Vv/d; float e = .12 + d*.004; float l = max(log2(d*sqrt(d/max(uEye.y - vW.y, .5))*uPix*2.), 0.), h = hw(vW.xz, d, l); vec2 s = vec2(hw(vW.xz + vec2(e,0.), d, l) - h, hw(vW.xz + vec2(0.,e), d, l) - h)/e*uRip/(1. + d*.0115); /* l: så grovt som en bildpunkt är där borta */ vec3 N = normalize(vec3(-s.x, 1., -s.y)); float nv = max(dot(N,V), .003), F = .02 + .98*pow(1. - nv, 5.); vec3 R = reflect(-V, N); R.y = abs(R.y) + .002;
        vec3 rf = skyAt(R, 1.2 + min(d*.004, 1.6)); vec4 q = trace(vW, R, 260., 40, ign(gl_FragCoord.xy + uJit*61.)); rf = mix(rf, q.rgb, q.a); vec3 H = normalize(uSun + V); float a = .0025 + min(d*1.2e-5, .01), nh = max(dot(N,H), 0.), D = a/(PI*sq(nh*nh*(a - 1.) + 1.)), sh = sunAt(vW + vec3(0.,.05,0.));
        vec3 c = uDeep*(skyAt(vec3(0,1,0), 5.5) + uSunC*.05*sh) + rf*F*uRf + uSunC*sh*min(D*.25, 60.)*(.02 + F)*.25*uRf; c = mix(c, skyAt(normalize(vec3(-V.x, .012, -V.z)), 1.5), sat(1. - exp(-sq(d/900.)))); o = vec4(c*cut, 1.); }` });
  const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2); const q = new THREE.Mesh(g, m); q.position.y = y; q.frustumCulled = false; q.renderOrder = 50; q.u = u; return q;
}

// Ljuspunkter: små kärnor med sken i luften. p: Float32Array [x, y, z, styrka] per punkt. Skenet räknas som ljus spritt längs siktlinjen.
export function sparks(L, p, { size = 1, tT, max = p.length / 4 } = {}) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new THREE.InstancedBufferAttribute(p, 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aL', a); g.instanceCount = max;
  const u = { ...L, tT: tT || V(null), uRes: V(new THREE.Vector2(1, 1)), uTime: V(0), uSize: V(size), uCore: V(0.05), uCol: V(new THREE.Color(1, 0.62, 0.28)), uK: V(1), uHalo: V(1), uPx: V(0.001), uLant: V(0), uOn: V(99), uGlass: V(1e4) };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    vertexShader: /* glsl */`${COMMON}${HASH} in vec4 aL; uniform float uSize, uTime, uCore, uPx, uOn, uGlass; uniform vec3 uEye; out vec2 vU; out float vS, vD; flat out float vC, vH; void main(){ vec4 c = viewMatrix*vec4(aL.xyz, 1.); float d = -c.z; float fl = .86 + .14*sin(uTime*(3.1 + hash12(aL.xz)*2.3) + hash12(aL.zx)*40.)*sin(uTime*1.7 + aL.x); vS = aL.w*fl*sat(uOn + aL.z*.0036); if(uEye.y > uGlass && aL.y < uGlass){ float nv = sat(normalize(uEye - aL.xyz).y); vS *= .9*(1. - (.08 + .92*pow(1. - nv, 5.))); } vC = max(uCore, d*uPx*1.1); float s = uSize*mix(1., .30, smoothstep(18., 90., d))*mix(.55, 1., sat(aL.w)); vH = s; c.xy += position.xy*s; vU = position.xy*s; vD = d; gl_Position = aL.w < .001 ? vec4(2.,2.,2.,1.) : projectionMatrix*c; }`,
    fragmentShader: /* glsl */`precision highp float; in vec2 vU; in float vS, vD; flat in float vC, vH; out vec4 o; ${COMMON} uniform sampler2D tT; uniform vec2 uRes; uniform vec3 uCol; uniform float uK, uSize, uHalo, uCore, uLant; void main(){ float r = length(vU); float z = texelFetch(tT, ivec2(gl_FragCoord.xy), 0).a; float soft = sat((z - vD)/.6 + 1.); float core = smoothstep(vC, vC*.35, r)*min(1., sq(uCore/vC)*1.6)*10.*mix(1., smoothstep(3., 12., vD), uLant); float e = 1. - sat(r/vH); float halo = (.030/(r + .06) + .012/(r*r + .02))*e*e*uHalo; o = vec4(uCol*vS*uK*(core*mix(vec3(1.), vec3(1.6,1.5,1.4), .5) + halo*soft), 0.); }` });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 100; q.u = u; q.a = a; return q;
}

// Små skeppslyktor: mörk ram, varma rutor. Syns bara när kameran är nära.
export function lanterns(L, p) {
  const b = new THREE.BoxGeometry(0.15, 0.2, 0.15), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.setIndex(b.index); g.setAttribute('aL', new THREE.InstancedBufferAttribute(p, 4)); g.instanceCount = p.length / 4;
  const u = { uEye: L.uEye, uCol: V(new THREE.Color(1, 0.55, 0.2)), uK: V(1), uTime: V(0) };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: /* glsl */`${COMMON}${HASH} in vec4 aL; uniform vec3 uEye; uniform float uTime; out vec3 vL, vN; out float vS; void main(){ float a = hash12(aL.xz)*6.28, c = cos(a), s = sin(a); mat2 R = mat2(c, -s, s, c); vL = position/vec3(.075,.1,.075); vec3 p = position; if(p.y > 0.) p.xz *= .82; p.xz = R*p.xz; vN = vec3(R*normal.xz, normal.y).xzy; vS = aL.w*(.86 + .14*sin(uTime*(3.1 + hash12(aL.xz)*2.3) + hash12(aL.zx)*40.)); vec3 w = aL.xyz + p; gl_Position = distance(uEye, w) > 34. || aL.w < .01 ? vec4(2.,2.,2.,1.) : projectionMatrix*viewMatrix*vec4(w, 1.); }`,
    fragmentShader: /* glsl */`precision highp float; in vec3 vL, vN; in float vS; out vec4 o; ${COMMON} uniform vec3 uCol; uniform float uK; void main(){ vec3 a = abs(vL); bool cap = a.y > .985; vec2 e = a.x > .985 ? vec2(vL.z, vL.y) : vec2(vL.x, vL.y); float fr = cap ? 1. : max(smoothstep(.70,.80,abs(e.x)), smoothstep(.72,.82,abs(e.y))); float fl = exp(-sq(e.x*1.5) - sq((e.y + .15)*1.1)); o = vec4(mix(uCol*vS*uK*(1.6 + 9.*fl), vec3(.010,.009,.009) + uCol*.02*vS*uK, fr), 1.); }` });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 40; q.u = u; return q;
}

// Ljus på glaset: en pöl av sken runt varje topp och en ring som sprider sig när den tänds. p: [x, y, z, tid sedan den tändes]
export function rings(L, n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aL', a); g.instanceCount = n;
  const u = { uCol: L.uGlow, uK: V(1), uEye: L.uEye };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `in vec4 aL; out vec2 vU; out vec3 vW; flat out float vT; void main(){ vU = position.xz*15.; vT = aL.w; vW = aL.xyz + vec3(vU.x, 0., vU.y); gl_Position = aL.w <= 0. ? vec4(2.,2.,2.,1.) : projectionMatrix*viewMatrix*vec4(vW, 1.); }`,
    fragmentShader: /* glsl */`precision highp float; in vec2 vU; in vec3 vW; flat in float vT; out vec4 o; ${COMMON} uniform vec3 uCol, uEye; uniform float uK; void main(){ float r = length(vU), d = distance(uEye, vW), e = sat(1. - r/15.); float R = 13.*(1. - exp(-vT*1.35)), w = .10 + vT*.16 + d*.0012; float ring = exp(-sq((r - R)/w))*exp(-vT*1.7)*1.5; float pool = (.10/(r*r*.35 + .20))*e*e*(1. - exp(-vT*9.)); o = vec4(uCol*uK*(ring + pool), 0.); }` });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 70; q.u = u; q.a = a; return q;
}

// Tunna kalla linjer: något som är ritat eller gissat. Bredd i pixlar, mjuka kanter. a, b: ändpunkter, w: styrka per linje (kan ändras: .k)
export function lines(segs, { px = 1.4, far = 1e9, max } = {}) {
  const n = max || segs.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4); segs.forEach((s, i) => { A.set([...s[0], s[2] ?? 1], i * 4); B.set([...s[1], s[3] ?? 0], i * 4); }); const a = new THREE.InstancedBufferAttribute(A, 4), b = new THREE.InstancedBufferAttribute(B, 4); g.setAttribute('aA', a); g.setAttribute('aB', b); g.instanceCount = segs.length;
  const u = { uRes: V(new THREE.Vector2(1, 1)), uPx: V(px), uCol: V(new THREE.Color(0.62, 0.8, 1)), uK: V(1), uFar: V(far), uDraw: V(1), uVy: V(0) };          // uVy: så många meter som linjen hinner röra sig i höjdled under en delbild (filmkvalitet), så att den suddas jämnt
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */`${COMMON} in vec4 aA, aB; uniform vec2 uRes; uniform float uPx, uDraw, uVy; out float vV, vD; flat out float vS; out float vX; void main(){ float dr = sat(uDraw*1.0001 - aB.w); vec4 a = viewMatrix*modelMatrix*vec4(aA.xyz, 1.), b = viewMatrix*modelMatrix*vec4(mix(aA.xyz, aB.xyz, dr), 1.); float n = -.06; if(a.z > n && b.z > n){ gl_Position = vec4(2.,2.,2.,1.); return; } if(a.z > n) a = mix(a, b, (a.z - n)/(a.z - b.z)); if(b.z > n) b = mix(b, a, (b.z - n)/(b.z - a.z));
      vec4 A = projectionMatrix*a, B = projectionMatrix*b; vec2 d = (B.xy/B.w - A.xy/A.w)*uRes; float L = length(d); vec2 nn = L > 1e-4 ? vec2(-d.y, d.x)/L : vec2(0.,1.); vec4 p = position.x < .5 ? A : B; vX = 0.; if(uVy != 0.){ vec4 m = (position.x < .5 ? a : b) + viewMatrix*vec4(0., uVy, 0., 0.); if(m.z < n){ m = projectionMatrix*m; vX = abs(dot((m.xy/m.w - p.xy/p.w)*uRes, nn))*.25; } } float w = uPx*(uRes.y/1080.)*.5 + 1. + vX; p.xy += nn*position.y*w*2./uRes*p.w; vV = position.y*w; vD = position.x < .5 ? -a.z : -b.z; vS = aA.w*step(1e-4, dr); gl_Position = p; }`,
    fragmentShader: /* glsl */`precision highp float; in float vV, vD, vX; flat in float vS; out vec4 o; ${COMMON} uniform vec2 uRes; uniform vec3 uCol; uniform float uK, uPx, uFar; void main(){ float h0 = uPx*(uRes.y/1080.)*.5, h = h0 + vX, a = (1. - smoothstep(max(h - .5, 0.), h + .75, abs(vV)))*(h0 + .3)/(h + .3); o = vec4(uCol*uK*vS*a*exp(-vD/uFar), 0.); }` });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 80; q.u = u; q.A = a; q.B = b; return q;
}
