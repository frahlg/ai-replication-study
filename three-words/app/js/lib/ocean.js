// Hav. Vågorna räknas fram på grafikkortet varje bildruta: ett JONSWAP-spektrum (samma som oceanografer använder för
// hav med begränsad blåssträcka, som Ålands hav), tre storleksskalor, invers FFT. Vågorna är en ren funktion av tiden.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { SKY_GLSL } from './sky.js';
import { rng, gauss } from '../engine/math.js';

const G = 9.81;
const FFT_FS = (h) => /* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D a, b; uniform float N, S;
vec2 cm(vec2 x, vec2 y){ return vec2(x.x*y.x - x.y*y.y, x.x*y.y + x.y*y.x); }
void main(){ float idx = floor(${h ? 'gl_FragCoord.x' : 'gl_FragCoord.y'}); float hs = S*.5; float ev = floor(idx/S)*hs + mod(idx, hs);
  ivec2 e = ${h ? 'ivec2(int(ev), int(gl_FragCoord.y))' : 'ivec2(int(gl_FragCoord.x), int(ev))'}; ivec2 d = ${h ? 'ivec2(int(ev + N*.5), int(gl_FragCoord.y))' : 'ivec2(int(gl_FragCoord.x), int(ev + N*.5))'};
  float an = 6.28318530718*idx/S; vec2 tw = vec2(cos(an), sin(an));
  vec4 ea = texelFetch(a, e, 0), oa = texelFetch(a, d, 0), eb = texelFetch(b, e, 0), ob = texelFetch(b, d, 0);
  o0 = vec4(ea.xy + cm(tw, oa.xy), ea.zw + cm(tw, oa.zw)); o1 = vec4(eb.xy + cm(tw, ob.xy), eb.zw + cm(tw, ob.zw)); }`;

export class OceanSim {
  constructor(renderer, { N = 256, wind = 7.5, fetch = 9e4, dir = 0.6, L = [377, 71, 13.7], amp = [1, 1, 1], chop = [1.15, 1.05, 0.8], seed = 4, spread = 1 } = {}) {
    this.r = renderer; this.N = N; this.L = L; this.chop = chop; this.amp = amp; this.last = null;
    const wp = 22 * Math.pow((G * G) / (wind * fetch), 1 / 3), alpha = 0.076 * Math.pow((wind * wind) / (fetch * G), 0.22);
    const cuts = [1e-4, (2 * Math.PI / L[1]) * 5, (2 * Math.PI / L[2]) * 5, 1e4];
    const tex = { type: THREE.FloatType, min: THREE.NearestFilter, mag: THREE.NearestFilter, count: 2 };
    this.ping = hdrTarget(N, N, tex); this.pong = hdrTarget(N, N, tex);
    this.c = L.map((len, ci) => {
      const r = rng(seed * 101 + ci * 7919), dk = (2 * Math.PI) / len, h0 = new Float32Array(N * N * 4), wv = new Float32Array(N * N * 4), raw = new Float32Array(N * N * 2);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, k = Math.hypot(kx, kz), q = j * N + i; const g1 = gauss(r), g2 = gauss(r);
        if (k < cuts[ci] || k >= cuts[ci + 1] || k < 1e-6) { wv[q * 4 + 2] = 0; wv[q * 4] = kx; wv[q * 4 + 1] = kz; continue; }
        const w = Math.sqrt(G * k), dw = G / (2 * w), sg = w <= wp ? 0.07 : 0.09, gr = Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp));
        const S = ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, gr);
        // spridningen i sidled och packningen av fälten i pSpec: efter gasgiant/FFT-Ocean, MIT. Se app/vendor/shaders/LICENSE
        const th = Math.atan2(kz, kx) - dir, s = spread * (w <= wp ? 6.97 * Math.pow(w / wp, 4.06) : 9.77 * Math.pow(w / wp, -2.33)); // Hasselmann
        const Q = s < 5 ? (-0.000564 * s ** 4 + 0.00776 * s ** 3 - 0.044 * s ** 2 + 0.192 * s + 0.163) : (-4.8e-8 * s ** 4 + 1.07e-5 * s ** 3 - 9.53e-4 * s ** 2 + 5.9e-2 * s + 0.393);
        const D = Q * Math.pow(Math.abs(Math.cos(th / 2)), 2 * s) * 0.85 + 0.15 / (2 * Math.PI) * 1.0;
        const fade = Math.exp(-(k * k) * 0.00002); const A = Math.sqrt((2 * S * D * Math.abs(dw)) / k) * dk * fade * Math.SQRT1_2;
        raw[q * 2] = g1 * A; raw[q * 2 + 1] = g2 * A; wv[q * 4] = kx; wv[q * 4 + 1] = kz; wv[q * 4 + 2] = 1 / k; wv[q * 4 + 3] = w;
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i, m = ((N - j) % N) * N + ((N - i) % N); h0[q * 4] = raw[q * 2]; h0[q * 4 + 1] = raw[q * 2 + 1]; h0[q * 4 + 2] = raw[m * 2]; h0[q * 4 + 3] = -raw[m * 2 + 1]; }
      const mk = (d) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
      const out = hdrTarget(N, N, { type: THREE.HalfFloatType, wrap: THREE.RepeatWrapping, min: THREE.LinearMipmapLinearFilter, mips: true, count: 2 });
      out.textures.forEach((t) => { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.wrapS = t.wrapT = THREE.RepeatWrapping; });
      return { h0: mk(h0), wv: mk(wv), out };
    });
    const V = (value) => ({ value });
    this.pSpec = new Pass(/* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D h0, wv; uniform float t, amp;
      vec2 cm(vec2 x, vec2 y){ return vec2(x.x*y.x - x.y*y.y, x.x*y.y + x.y*y.x); } vec2 im(vec2 v){ return vec2(-v.y, v.x); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 H = texelFetch(h0, p, 0)*amp, W = texelFetch(wv, p, 0); float ph = W.w*t; vec2 e = vec2(cos(ph), sin(ph));
        vec2 h = cm(H.xy, e) + cm(H.zw, vec2(e.x, -e.y)); float kx = W.x, kz = W.y, ik = W.z; vec2 ih = im(h);
        vec2 Dx = ih*kx*ik, Dy = h, Dz = ih*kz*ik, Dxz = -h*kx*kz*ik, Hx = ih*kx, Hz = ih*kz, Dxx = -h*kx*kx*ik, Dzz = -h*kz*kz*ik;
        o0 = vec4(Dx + im(Dz), Dy + im(Dxz)); o1 = vec4(Hx + im(Hz), Dxx + im(Dzz)); }`, { h0: V(null), wv: V(null), t: V(0), amp: V(1) }, { raw: true });
    this.pH = new Pass(FFT_FS(true), { a: V(null), b: V(null), N: V(N), S: V(2) }, { raw: true });
    this.pV = new Pass(FFT_FS(false), { a: V(null), b: V(null), N: V(N), S: V(2) }, { raw: true });
    this.pOut = new Pass(/* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D a, b; uniform float ch;
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 A = texelFetch(a, p, 0), B = texelFetch(b, p, 0); o0 = vec4(A.x*ch, A.z, A.y*ch, A.w*ch); o1 = vec4(B.x, B.y, B.z*ch, B.w*ch); }`, { a: V(null), b: V(null), ch: V(1) }, { raw: true });
  }
  // räkna vågorna för tiden t (sekunder). Gör inget om samma tid redan är räknad.
  update(t) {
    const key = `${t.toFixed(5)}|${this.amp.join()}|${this.chop.join()}`; if (this.last === key) return; this.last = key;
    const r = this.r, N = this.N, prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
    this.c.forEach((c, i) => {
      const s = this.pSpec.u; s.h0.value = c.h0; s.wv.value = c.wv; s.t.value = t; s.amp.value = this.amp[i]; let src = this.ping, dst = this.pong; this.pSpec.render(r, src);
      for (const p of [this.pH, this.pV]) for (let S = 2; S <= N; S *= 2) { p.u.a.value = src.textures[0]; p.u.b.value = src.textures[1]; p.u.S.value = S; p.render(r, dst); [src, dst] = [dst, src]; }
      const o = this.pOut.u; o.a.value = src.textures[0]; o.b.value = src.textures[1]; o.ch.value = this.chop[i]; this.pOut.render(r, c.out);
    });
    r.autoClear = ac; r.setRenderTarget(prev);
  }
}

// Rutnät som följer kameran: tätt nära, glest långt bort
function radialGrid(rings, segs, r0, r1) {
  const pos = new Float32Array((rings + 1) * segs * 3), idx = new Uint32Array(rings * segs * 6), g = Math.pow(r1 / r0, 1 / rings);
  for (let i = 0; i <= rings; i++) { const r = i === 0 ? 0 : r0 * Math.pow(g, i); for (let j = 0; j < segs; j++) { const a = (j + (i % 2) * 0.5) / segs * Math.PI * 2, q = (i * segs + j) * 3; pos[q] = Math.cos(a) * r; pos[q + 1] = r; pos[q + 2] = Math.sin(a) * r; } }
  let k = 0; for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) { const a = i * segs + j, b = i * segs + ((j + 1) % segs), c = a + segs, d = b + segs; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return geo;
}

export const OCEAN_VERT = /* glsl */`
uniform sampler2D d0, d1, d2; uniform vec3 L; uniform vec3 camP; uniform float scale, segs, texN; uniform vec3 lodK;
vec3 oceanDisp(vec2 p, float dist){ float cell = max(dist*TAU/segs, .02); vec3 s = vec3(0.);
  s += textureLod(d0, p/L.x, max(log2(cell/(L.x/texN)), 0.)).xyz * (1.-smoothstep(3000., 9000., dist));
  s += textureLod(d1, p/L.y, max(log2(cell/(L.y/texN)), 0.)).xyz * (1.-smoothstep(600., 2200., dist));
  s += textureLod(d2, p/L.z, max(log2(cell/(L.z/texN)), 0.)).xyz * (1.-smoothstep(60., 260., dist)); return s; }`;

export class OceanSurface {
  // sim: OceanSim, skyU: himlens uniforms, opt.extra: egna GLSL-bitar { decl, vert, frag }
  constructor(sim, skyU, { q = 'high', extra = {}, defines = {} } = {}) {
    this.sim = sim; const [rings, segs] = { ultra: [760, 640], high: [560, 448], med: [380, 320], low: [260, 200] }[q] || [560, 448];
    const V = (value) => ({ value });
    this.u = { ...skyU, d0: V(null), d1: V(null), d2: V(null), n0: V(null), n1: V(null), n2: V(null), L: V(new THREE.Vector3(...sim.L)), camP: V(new THREE.Vector3()), scale: V(1), segs: V(segs), texN: V(sim.N), lodK: V(new THREE.Vector3()),
      reflT: V(null), reflOn: V(0), reflC: V(new THREE.Vector4(0, 12, 0, 40)), mirVP: V(new THREE.Matrix4()), jit: V(0), res: V(new THREE.Vector2(1, 1)), deep: V(new THREE.Color(0.012, 0.034, 0.042)), scatter: V(new THREE.Color(0.02, 0.075, 0.075)), foamCol: V(new THREE.Color(0.72, 0.78, 0.8)), foamAmt: V(1), fogDens: V(0.00016), glit: V(1), rough0: V(0.045), slopeK: V(1),
      shipM: V(new THREE.Matrix4()), shipOn: V(0), shipSpeed: V(0), wTime: V(0), lampP: V(new THREE.Vector4(0, 0, 0, 0)), lampC: V(new THREE.Color(0, 0, 0)), alphaCut: V(0), ...(extra.uniforms || {}) };
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, defines, side: THREE.DoubleSide,
      vertexShader: /* glsl */`${COMMON}${HASH}${NOISE}${OCEAN_VERT}
        out vec3 vW; out vec2 vP; out float vD; ${extra.decl || ''}
        void main(){ vec2 p = position.xz*scale + camP.xz; float dist = position.y*scale; vec3 dd = oceanDisp(p, max(length(vec3(dist, camP.y, 0.)), .5)); vec3 W = vec3(p.x + dd.x, dd.y, p.y + dd.z); vP = p; vD = dist; ${extra.vert || ''} vW = W; gl_Position = projectionMatrix*viewMatrix*vec4(W, 1.); }`,
      fragmentShader: /* glsl */`precision highp float; precision highp sampler2D; in vec3 vW; in vec2 vP; in float vD; out vec4 o; ${COMMON}${HASH}${NOISE}${SKY_GLSL}
        uniform sampler2D n0, n1, n2, d0, d1, d2, reflT; uniform vec3 L, camP, deep, scatter, foamCol, lampC; uniform vec4 lampP; uniform vec4 reflC; uniform mat4 mirVP; uniform float reflOn, jit, foamAmt, fogDens, glit, rough0, slopeK, shipOn, shipSpeed, wTime, alphaCut; uniform vec2 res; uniform mat4 shipM; ${extra.decl || ''} ${extra.fragDecl || ''}
        float D_ggx(float nh, float a){ float a2 = a*a; float d = nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
        // skum kring och bakom fartyget, i dess eget koordinatsystem: +x förut, z åt styrbord
        float wake(vec3 W, out float calm){ calm = 0.; if(shipOn < .5) return 0.; vec3 s = (shipM*vec4(W,1.)).xyz; float v = sat(shipSpeed/11.); float f = 0.;
          float hx = s.x/88.5; float hw = 14.3*sqrt(max(0., 1. - pow(max(hx, -0.15)*1.02, 4.)))*step(abs(hx), 1.); float dz = abs(s.z) - hw;
          float n = fbm(s.xz*vec2(.16,.34) + vec2(wTime*shipSpeed*.16, 0.)), n2 = vnoise(s.xz*vec2(.9,1.6)+vec2(wTime*shipSpeed*.9, 0.));
          if(abs(s.x) < 92.) f += smoothstep(3.2*v+.6, 0., dz)*step(-1.5, dz)*(.25+.9*v)*(.35+n)*smoothstep(-92., 60., s.x);
          float back = -(s.x+82.); if(back > 0.){ float wd = 9. + sqrt(back)*1.25; float core = exp(-sq(s.z/wd)); f += core*v*exp(-back/420.)*smoothstep(.28,.80,n*.8+n2*.35)*1.5*smoothstep(0.,8.,back); calm = core*exp(-back/900.)*v; }
          float bx = 84. - s.x; if(bx > 0.){ float arm = bx*.30; float e = abs(abs(s.z) - 3. - arm); f += exp(-sq(e/(1.2+bx*.02)))*v*v*exp(-bx/70.)*smoothstep(.25,.7,n)*1.3; }
          return sat(f); }
        void main(){ float dist = length(vW - camP); vec3 V = (camP - vW)/dist;
          vec4 a = texture(n0, vP/L.x), b = texture(n1, vP/L.y), c = texture(n2, vP/L.z);
          float w1 = 1.-smoothstep(900., 4000., dist), w2 = 1.-smoothstep(90., 520., dist); vec4 s = a + b*w1 + c*w2;
          float calm; float wk = wake(vW, calm); s *= (1. - calm*.65)*slopeK;
          vec2 sl = s.xy/max(1. + s.zw, vec2(.35)); vec3 N = normalize(vec3(-sl.x, 1., -sl.y));
          float jxz = texture(d0, vP/L.x).w + texture(d1, vP/L.y).w*w1 + texture(d2, vP/L.z).w*w2; float J = (1.+s.z)*(1.+s.w) - jxz*jxz;
          float lost = rough0 + .085*smoothstep(20., 2600., dist) + .05*smoothstep(1500., 9000., dist); // lutningar som inte längre syns blir glans i stället
          if(dot(N, V) < .02) N = normalize(N + V*(.04 - dot(N, V)));
          float nv = max(dot(N, V), .001); float F = .02 + .98*pow(1.-nv, 5.*exp(-2.2*lost))/(1. + 18.*pow(lost, 1.5));
          vec3 R = reflect(-V, N); R.y = abs(R.y) + lost*.35; R = normalize(R); vec3 rf = sky(R, .25 + lost);
          if(reflOn > .5){ // varje vågyta speglar en egen punkt på fartyget: följ den speglade strålen dit och läs spegelbilden där. Ger långa ljusgator.
            float rg = max(6., length(vW.xz - reflC.xz) - reflC.w*.35); vec4 acc = vec4(0.); vec3 Rb = reflect(-V, N);
            for(int i=0;i<12;i++){ vec3 h = hash33(vec3(gl_FragCoord.xy, float(i)*3.7 + jit*91.)) - .5; float j = (float(i) + h.z + .5)/12. - .5;
              vec3 r1 = Rb + vec3(h.x*lost*.9, j*lost*3.4, h.y*lost*.9); r1.y = abs(r1.y) + .0005; vec4 q = mirVP*vec4(vec3(vW.x, 0., vW.z) + normalize(r1)*rg, 1.); vec2 uv = q.xy/max(q.w, 1e-3)*.5 + .5;
              if(q.w > 0.) acc += vec4(min(texture(reflT, clamp(uv, vec2(.001), vec2(.999))).rgb, vec3(24.)), texture(reflT, clamp(uv, vec2(.001), vec2(.999))).a)*step(0., uv.y)*step(uv.y, 1.); }
            acc /= 12.; rf = rf*(1. - sat(acc.a)) + acc.rgb; }
          vec3 Ls = normalize(sSun); vec3 H = normalize(Ls + V); float al = max(sq(lost*1.35 + .07), .0016); float sp = D_ggx(max(dot(N,H),0.), al)*step(0., Ls.y)*sat(dot(N,Ls)*3.)*.25/max(nv, .12);
          float hgt = vW.y; vec3 skyE = sMid*.55 + sHor*.45 + sSunCol*sat(Ls.y)*.08; vec3 body = deep*skyE + scatter*skyE*sat(.22 + hgt*.16)*(.35 + .65*pow(sat(dot(V, -vec3(Ls.x, 0., Ls.z))*.5+.5), 3.));
          vec3 col = mix(body, rf, F); col += sSunCol*min(sp, 90.)*(.02 + F*1.0)*glit*sat(Ls.y*12.);
          float br = fbm(vP*.55 + wTime*.03)*.62 + vnoise(vP*3.7)*.38; float fo = smoothstep(.18, .95, (.62 - J)*2.0*foamAmt + (br-.5)*.75)*foamAmt*w1; fo = max(fo, wk*smoothstep(.18,.62, br + wk*.35));
          vec3 amb = sMid*.7 + sHor*.5 + sSunCol*sat(Ls.y+.05)*.22; float ld = length(lampP.xyz - vW); vec3 lamp = lampC*lampP.w/(1. + ld*ld*.0016); col = mix(col, foamCol*(amb + lamp), sat(fo)*.86); col += lamp*deep*3.*(1.-fo);
          float fg = 1. - exp(-dist*fogDens*sHaze); vec3 hd = normalize(vec3(-V.x, .012, -V.z)); col = mix(col, skyClouds(hd, skyGrad(hd), 2), sat(fg));
          ${extra.frag || ''}
          o = vec4(max(col, 0.), 1.); }` });
    this.mesh = new THREE.Mesh(radialGrid(rings, segs, 1.2, 42000), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  // f = bildrutans data från regissören (för jämnare spegling i film), mirror = en Mirror som redan är ritad
  update(cam, w, f = null, mirror = null) {
    const u = this.u, s = this.sim; u.jit.value = f?.jit || 0; if (mirror) { u.reflT.value = mirror.rt.texture; u.mirVP.value.copy(mirror.vp); u.reflOn.value = 1; } ['d0', 'd1', 'd2'].forEach((k, i) => { u[k].value = s.c[i].out.textures[0]; }); ['n0', 'n1', 'n2'].forEach((k, i) => { u[k].value = s.c[i].out.textures[1]; });
    u.camP.value.setFromMatrixPosition(cam.matrixWorld); u.scale.value = Math.max(0.35, Math.min(6, Math.abs(u.camP.value.y) / 18)); u.wTime.value = w;
  }
}

// Spegelbild av fartyget i vattnet: samma objekt sedda från under ytan. Allt under vattenlinjen klipps bort (snedställt närplan).
export class Mirror {
  constructor(w, h) { this.rt = hdrTarget(w, h, { depth: true }); this.cam = new THREE.PerspectiveCamera(); this._p = new THREE.Plane(); this._c = new THREE.Vector4(); this._q = new THREE.Vector4(); this.vp = new THREE.Matrix4(); }
  size(w, h) { w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); }
  render(r, scene, cam, bias = 0.05) {
    const m = this.cam, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    p.y *= -1; d.y *= -1; up.y *= -1; m.near = cam.near; m.far = cam.far; m.position.copy(p); m.up.copy(up); m.lookAt(p.clone().add(d)); m.updateMatrixWorld(true); m.projectionMatrix.copy(cam.projectionMatrix); this.vp.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    this._p.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -bias, 0)).applyMatrix4(m.matrixWorldInverse);
    const c = this._c.set(this._p.normal.x, this._p.normal.y, this._p.normal.z, this._p.constant), e = m.projectionMatrix.elements, q = this._q;
    q.x = (Math.sign(c.x) + e[8]) / e[0]; q.y = (Math.sign(c.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14]; c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    const prev = r.getRenderTarget(), sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(scene, m); r.shadowMap.autoUpdate = sh; r.setRenderTarget(prev);
  }
}
