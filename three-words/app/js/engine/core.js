// Renderare och efterbehandling. Allt ljus räknas i linjär HDR och blir bild först i sista passet.
//
// Ordning per bildruta:
//   scen A (och B under övergångar) -> egen HDR-yta med MSAA -> skärpedjup -> övergång -> (ackumulering i film)
//   -> glöd (bloom) -> exponering, AgX, färgton, vinjett, korn -> eventuellt akvarell
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from './glsl.js';

const VS = /* glsl */`in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`;
const FS_HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; out vec4 o;\n${COMMON}`;

let _tri, _cam, _mesh, _scene;
function tri() {
  if (_tri) return;
  _tri = new THREE.BufferGeometry();
  _tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  _cam = new THREE.Camera(); _scene = new THREE.Scene(); _scene.matrixAutoUpdate = false;
  _mesh = new THREE.Mesh(_tri); _mesh.frustumCulled = false; _scene.add(_mesh);
}

// Helskärmspass. frag skrivs som GLSL ES 3.00 med in vec2 vUv och out vec4 o (utöka med fler utgångar via raw: true)
export class Pass {
  constructor(frag, uniforms = {}, { defines = {}, raw = false, blending = THREE.NoBlending, transparent = false } = {}) {
    tri();
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: raw ? frag : FS_HEAD + frag, uniforms, defines, depthTest: false, depthWrite: false, blending, transparent });
    this.u = uniforms;
  }
  render(r, target) { _mesh.material = this.mat; const p = r.getRenderTarget(); r.setRenderTarget(target); r.render(_scene, _cam); r.setRenderTarget(p); }
  dispose() { this.mat.dispose(); }
}

export const hdrTarget = (w, h, o = {}) => {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: o.type || THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: o.min || THREE.LinearFilter, magFilter: o.mag || THREE.LinearFilter, wrapS: o.wrap || THREE.ClampToEdgeWrapping, wrapT: o.wrap || THREE.ClampToEdgeWrapping, depthBuffer: !!o.depth, stencilBuffer: false, samples: o.samples || 0, generateMipmaps: !!o.mips, count: o.count || 1 });
  if (o.depth) { rt.depthTexture = new THREE.DepthTexture(Math.max(1, w | 0), Math.max(1, h | 0), THREE.UnsignedIntType); rt.depthTexture.format = THREE.DepthFormat; }
  return rt;
};

export const POST = {
  exposure: 1, bloom: 0.10, knee: 0.9, radius: 0.72,
  contrast: 1.12, saturation: 1.08, lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1],
  vignette: 0.28, grain: 0.028, ca: 0.18,
  dof: 0, focus: 10, dofMax: 1,             // dof = bländare (0 är av), focus i meter från kameran
  fade: 0, fadeColor: [0, 0, 0],            // läggs på sist, över allt
  paint: 0, paintInk: 0,                    // akvarell 0..1 och blyertslinjer 0..1
};
export function mixPost(a, b, u) {
  const o = {};
  for (const k in POST) { const x = a[k] ?? POST[k], y = b[k] ?? POST[k]; o[k] = Array.isArray(POST[k]) ? x.map((v, i) => v + (y[i] - v) * u) : x + (y - x) * u; }
  return o;
}

const BLOOM_MIPS = 7;

export class Core {
  constructor(canvas, { quality = 'high', preserve = false } = {}) {
    this.canvas = canvas; this.q = quality;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
    r.autoClear = true; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; // sista passet kodar själv till sRGB
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
    r.debug.checkShaderErrors = true;
    this.maxSamples = Math.min(r.capabilities.maxSamples || 0, { ultra: 8, high: 4, med: 4, low: 0 }[quality] ?? 4);
    this.w = 0; this.h = 0;
    this._passes(); this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
  }

  // dpr: hur fint scenen räknas. out: hur fint den visas (sista passet skalar upp mjukt och skärper). I filmen är de lika.
  setSize(w, h, dpr = 1, out = dpr) {
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)), oW = out > dpr ? Math.round(w * out) : W, oH = out > dpr ? Math.round(h * out) : H;
    if (oW !== this.oW || oH !== this.oH) { this.oW = oW; this.oH = oH; this.r.setPixelRatio(1); this.r.setSize(oW, oH, false); }
    if (W === this.w && H === this.h) return;
    this.w = W; this.h = H; this.aspect = w / h;
    for (const k of ['A', 'B', 'D', 'C', 'P', 'ACC']) this[k]?.dispose();
    const s = this.maxSamples;
    this.A = hdrTarget(W, H, { depth: true, samples: s }); this.B = hdrTarget(W, H, { depth: true, samples: s });
    this.D = hdrTarget(W, H); this.C = hdrTarget(W, H); this.P = hdrTarget(W, H); this.ACC = null;
    this.mips?.forEach((m) => m.forEach((x) => x.dispose())); this.mips = [];
    let mw = W, mh = H;
    for (let i = 0; i < BLOOM_MIPS; i++) { mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); this.mips.push([hdrTarget(mw, mh), hdrTarget(mw, mh)]); }
  }

  _passes() {
    const T = () => ({ value: null }), V = (x) => ({ value: x });
    this.pCopy = new Pass(`uniform sampler2D t; void main(){ o = texture(t, vUv); }`, { t: T() });
    // skärpedjup: gyllene spiral, bara det som är ur fokus suddas (efter Dennis Gustafsson)
    this.pDof = new Pass(/* glsl */`
      uniform sampler2D t, d; uniform vec2 px; uniform float near, far, focus, ap, maxR, jit;
      float lin(float z){ return near*far/(far - z*(far-near)); }
      float coc(float z){ return min(abs(1./focus - 1./z)*ap, 1.)*maxR; }
      void main(){
        float cz = lin(texture(d, vUv).r), cs = coc(cz); vec3 c = texture(t, vUv).rgb; float tot = 1.; float rad = 1.0; float a0 = jit*TAU;
        for(float a = 0.; a < 170.; a += 1.){ if(rad >= maxR) break;
          float an = a*2.39996323 + a0; vec2 uv = vUv + vec2(cos(an), sin(an))*px*rad;
          vec3 s = min(texture(t, uv).rgb, vec3(60.)); float z = lin(texture(d, uv).r), ss = coc(z);
          if(z > cz) ss = clamp(ss, 0., cs*2.);
          float m = smoothstep(rad-.75, rad+.75, ss); c += mix(c/tot, s, m); tot += 1.; rad += 1.0/rad*1.15; }
        o = vec4(c/tot, 1.); }`,
      { t: T(), d: T(), px: V(new THREE.Vector2()), near: V(0.1), far: V(1000), focus: V(10), ap: V(0), maxR: V(18), jit: V(0) });
    // övergångar mellan två scener, i HDR
    this.pMix = new Pass(/* glsl */`${HASH}${NOISE}
      uniform sampler2D a, b; uniform float u, soft, aspect, seed, ea, eb; uniform int kind; uniform vec2 c;
      void main(){ vec3 A = texture(a, vUv).rgb*ea, B = texture(b, vUv).rgb*eb; vec2 p = (vUv - c)*vec2(aspect, 1.); float m = u;
        if(kind == 1){ float n = fbm(vUv*vec2(aspect,1.)*3. + seed)*.72 + .28*vnoise(vUv*vec2(aspect,1.)*22. + seed); m = smoothstep(0., 1., (u*(1.+soft) - n)/soft); }            // blöder in som vatten på papper
        else if(kind == 2){ float r = length(p)/length(vec2(max(c.x,1.-c.x)*aspect, max(c.y,1.-c.y))); m = smoothstep(0., 1., (u*(1.+soft) - r)/soft); }                          // öppnas från en punkt
        else if(kind == 3){ float l = sat(luma(A)); m = smoothstep(0., 1., (u*(1.+soft) - l)/soft); }                                                                               // mörkret först
        else if(kind == 4){ float l = 1.-sat(luma(A)); m = smoothstep(0., 1., (u*(1.+soft) - l)/soft); }                                                                            // ljuset först
        else if(kind == 5){ float y = 1.-vUv.y + (fbm(vec2(vUv.x*aspect*4., seed))-.5)*.12; m = smoothstep(0., 1., (u*(1.+soft) - y)/soft); }                                        // uppifrån och ned
        o = vec4(mix(A, B, sat(m)), 1.); }`,
      { a: T(), b: T(), u: V(0), soft: V(0.35), aspect: V(1.78), seed: V(0), kind: V(0), c: V(new THREE.Vector2(0.5, 0.5)), ea: V(1), eb: V(1) });
    this.pAcc = new Pass(`uniform sampler2D t; uniform float k; void main(){ o = vec4(min(texture(t, vUv).rgb, vec3(400.))*k, k); }`, { t: T(), k: V(1) }, { blending: THREE.CustomBlending, transparent: true });
    Object.assign(this.pAcc.mat, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.pDown = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float knee; uniform int first;
      vec3 S(vec2 d){ return min(texture(t, vUv + d*px).rgb, vec3(120.)); }
      vec3 K(vec3 c){ return c/(1.+luma(c)*.25); }
      void main(){ vec3 a=S(vec2(-2,2)),b=S(vec2(0,2)),c=S(vec2(2,2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,-2)),h=S(vec2(0,-2)),i=S(vec2(2,-2)),j=S(vec2(-1,1)),k=S(vec2(1,1)),l=S(vec2(-1,-1)),m=S(vec2(1,-1));
        vec3 s;
        if(first==1){ vec3 g0=K((a+b+d+e)*.25),g1=K((b+c+e+f)*.25),g2=K((d+e+g+h)*.25),g3=K((e+f+h+i)*.25),g4=K((j+k+l+m)*.25); s = g4*.5+(g0+g1+g2+g3)*.125;
          float L = max(s.r, max(s.g, s.b)); float q = clamp(L-knee*.5, 0., knee); q = q*q/(2.*knee+1e-4); s *= max(q, L-knee)/max(L, 1e-4); }
        else s = e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
        o = vec4(max(s, 0.), 1.); }`, { t: T(), px: V(new THREE.Vector2()), knee: V(0.9), first: V(0) });
    this.pUp = new Pass(/* glsl */`uniform sampler2D t, base; uniform vec2 px; uniform float radius;
      void main(){ vec3 s = vec3(0.); const float k[3] = float[3](1.,2.,1.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s += texture(t, vUv+vec2(x,y)*px).rgb*k[x+1]*k[y+1]/16.;
        o = vec4(mix(texture(base, vUv).rgb, s, radius), 1.); }`, { t: T(), base: T(), px: V(new THREE.Vector2()), radius: V(0.72) });
    // akvarell: räknas på den färdiga bilden. Fyrdelat Kuwahara-filter ger färgfält, fukten samlas i kanterna, papperet lyser igenom.
    this.pPaint = new Pass(/* glsl */`${HASH}${NOISE}
      uniform sampler2D t; uniform vec2 px; uniform float amt, ink, aspect, lift, seed;
      vec3 T(vec2 u){ return clamp(texture(t, u).rgb, 0., 1.); }
      vec3 sat3(vec3 c){ return clamp(c, 0., 1.); }
      void main(){ vec2 q = vUv*vec2(aspect,1.) + seed;
        vec2 w = (vec2(fbm(q*6.), fbm(q*6.+31.))-.5)*.011*amt; w += (vec2(vnoise(q*34.), vnoise(q*34.+9.))-.5)*.0030*amt; w.x /= aspect; vec2 u = vUv + w;
        const int R = 5; float st = mix(.8, 1.9, amt)*(1./(px.y*1080.));
        vec3 m[4]; vec3 s[4]; for(int k=0;k<4;k++){ m[k]=vec3(0.); s[k]=vec3(0.); }
        for(int j=0;j<=R;j++) for(int i=0;i<=R;i++){ vec2 d = vec2(i,j)*st;
          vec3 c=T(u+vec2(-d.x,-d.y)*px); m[0]+=c; s[0]+=c*c; c=T(u+vec2(d.x,-d.y)*px); m[1]+=c; s[1]+=c*c; c=T(u+vec2(d.x,d.y)*px); m[2]+=c; s[2]+=c*c; c=T(u+vec2(-d.x,d.y)*px); m[3]+=c; s[3]+=c*c; }
        float n = float((R+1)*(R+1)); vec3 best=vec3(0.); float tw=0.;
        for(int k=0;k<4;k++){ m[k]/=n; s[k]=abs(s[k]/n-m[k]*m[k]); float wgt = 1./(1.+pow(3000.*(s[k].r+s[k].g+s[k].b), 4.)) + 1e-6; best += m[k]*wgt; tw += wgt; }
        vec3 col = best/tw; float L = luma(col);
        col = L + (col - L)*1.22; col = 1. - (1.-sat3(col))*(1.-lift);                                              // ljusare och renare än fotot, som pigment i vatten
        float grain = vnoise(q*430.)*.5+vnoise(q*910.)*.5, wash = fbm(q*2.3+4.), pool = fbm(q*9.+2.);
        float e = 2.6*st; float lx=luma(T(u+vec2(e,0.)*px))-luma(T(u-vec2(e,0.)*px)), ly=luma(T(u+vec2(0.,e)*px))-luma(T(u-vec2(0.,e)*px)); float edge = sat(length(vec2(lx,ly))*2.2);
        float dens = 1. + .55*(wash-.5) + .42*(pool-.5) + .38*edge*(1.-ink*.4) + .26*(grain-.5);
        vec3 pig = pow(max(sat3(col), vec3(.015)), vec3(dens));
        vec3 paper = vec3(.968,.948,.902)*(1.-.045*grain);
        vec3 wc = paper*pig; float bare = smoothstep(.80, .97, luma(col) + (vnoise(q*60.)-.5)*.10); wc = mix(wc, paper, bare*.75);   // ljuset är omålat papper
        float fine = luma(T(vUv+vec2(1.4,0.)*px+w*.5))-luma(T(vUv-vec2(1.4,0.)*px+w*.5)), fin2 = luma(T(vUv+vec2(0.,1.4)*px+w*.5))-luma(T(vUv-vec2(0.,1.4)*px+w*.5));
        float pencil = smoothstep(.09, .34, length(vec2(fine, fin2))*(.55+.9*vnoise(q*240.))) * ink; wc = mix(wc, vec3(.23,.215,.225), pencil*.72);
        o = vec4(mix(texture(t, vUv).rgb, wc, amt), 1.); }`,
      { t: T(), px: V(new THREE.Vector2()), amt: V(0), ink: V(0), aspect: V(1.78), lift: V(0.14), seed: V(0) });
    // agxC, agx och agxOut: Benjamin Wrensch, "Minimal AgX", MIT. Se app/vendor/shaders/LICENSE
    this.pFinal = new Pass(/* glsl */`${HASH}
      uniform sampler2D t, bl; uniform vec2 px; uniform float up, exposure, bloom, contrast, saturation, vignette, grain, ca, fade, seed, aspect; uniform vec3 lift, gam, gain, fadeColor;
      vec3 agxC(vec3 x){ vec3 x2=x*x, x4=x2*x2; return 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + .4298*x2 + .1191*x - .00232; }
      vec3 agx(vec3 v){ const mat3 m = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
        v = clamp((log2(max(m*v, 1e-10)) + 12.47393)/16.5, 0., 1.); return agxC(v); }
      vec3 agxOut(vec3 v){ const mat3 m = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return m*v; }
      vec3 tm(vec3 c){ return c/(1.+max(c.r, max(c.g, c.b))); }
      vec3 S(vec2 u){ if(up < 1.01) return texture(t, u).rgb;                                                    // samma storlek: rakt av
        vec2 q = u/px - .5, f = fract(q), i = (floor(q) + .5)*px;                                                // Catmull-Rom i fem hämtningar, i ett dämpat ljus så att lampor inte ringer
        vec2 w0 = f*(-.5 + f*(1. - .5*f)), w1 = 1. + f*f*(-2.5 + 1.5*f), w2 = f*(.5 + f*(2. - 1.5*f)), w3 = f*f*(-.5 + .5*f), w12 = w1 + w2, o2 = w2/w12;
        vec2 a = i - px, b = i + o2*px, e = i + 2.*px; vec3 mid = tm(texture(t, b).rgb), n0 = tm(texture(t, vec2(b.x, a.y)).rgb), n1 = tm(texture(t, vec2(a.x, b.y)).rgb), n2 = tm(texture(t, vec2(e.x, b.y)).rgb), n3 = tm(texture(t, vec2(b.x, e.y)).rgb);
        vec3 r = mid*w12.x*w12.y + n0*w12.x*w0.y + n1*w0.x*w12.y + n2*w3.x*w12.y + n3*w12.x*w3.y; r /= w12.x*w12.y + w12.x*w0.y + w0.x*w12.y + w3.x*w12.y + w12.x*w3.y;
        vec3 lo = min(mid, min(min(n0, n1), min(n2, n3))), hi = max(mid, max(max(n0, n1), max(n2, n3)));
        vec3 k = (hi - lo)*.18; r += (mid*4. - n0 - n1 - n2 - n3)*.03*min(up - 1., 1.); r = clamp(r, lo - k, hi + k);                          // lätt skärpa, håller sig nära grannarnas värden
        return r/max(1. - max(r.r, max(r.g, r.b)), 1e-3); }
      void main(){ vec2 d = vUv-.5; float r2 = dot(d*vec2(aspect,1.), d*vec2(aspect,1.)); vec2 s = d*r2*ca*.012;
        vec3 c = vec3(S(vUv - s).r, S(vUv).g, S(vUv + s).b);
        c += texture(bl, vUv).rgb*bloom; c *= exposure; c = max(c, 0.);
        c *= mix(1., sq(sat(1. - r2*.62)), vignette*1.25);
        vec3 v = agx(c); v = pow(max(v*gain + lift, 0.), contrast/gam); float l = luma(v); v = l + (v-l)*saturation; v = agxOut(v);
        v = mix(v, fadeColor, fade);
        float n = hash13(vec3(gl_FragCoord.xy, seed*61.7)) + hash13(vec3(gl_FragCoord.xy + 17.3, seed*37.1)) - 1.;
        float lv = luma(clamp(v, 0., 1.)); v += n*(grain*(.35 + .65*sqrt(sat(1.-lv)))*(1.-fade*.6) + .0035);
        o = vec4(clamp(v, 0., 1.), 1.); }`,
      { t: T(), bl: T(), px: V(new THREE.Vector2()), up: V(1), exposure: V(1), bloom: V(0.1), contrast: V(1), saturation: V(1), vignette: V(0.3), grain: V(0.03), ca: V(0.5), fade: V(0), seed: V(0), aspect: V(1.78), lift: V(new THREE.Vector3()), gam: V(new THREE.Vector3(1, 1, 1)), gain: V(new THREE.Vector3(1, 1, 1)), fadeColor: V(new THREE.Vector3()) });
  }

  // Skärpedjup på en färdig scenyta. Returnerar texturen som ska användas vidare.
  dof(rt, cam, post, out, jit = 0) {
    if (!(post.dof > 0.0005) || this.q === 'low') return rt.texture;
    const u = this.pDof.u; u.t.value = rt.texture; u.d.value = rt.depthTexture; u.px.value.set(1 / this.w, 1 / this.h);
    u.near.value = cam.near; u.far.value = cam.far; u.focus.value = Math.max(0.01, post.focus); u.ap.value = post.dof; u.maxR.value = Math.max(1.5, 16 * (post.dofMax ?? 1) * (this.h / 1080)); u.jit.value = jit;
    this.pDof.render(this.r, out); return out.texture;
  }

  mix(texA, texB, tr, out) {
    const u = this.pMix.u; u.a.value = texA; u.b.value = texB; u.u.value = tr.u; u.soft.value = tr.soft ?? 0.35; u.aspect.value = this.aspect; u.seed.value = tr.seed ?? 0;
    u.kind.value = { dissolve: 0, bleed: 1, iris: 2, dark: 3, light: 4, down: 5 }[tr.kind] ?? 0; u.c.value.set(...(tr.center || [0.5, 0.5])); u.ea.value = tr.ea ?? 1; u.eb.value = tr.eb ?? 1;
    this.pMix.render(this.r, out); return out.texture;
  }

  accumBegin() { if (!this.ACC) this.ACC = hdrTarget(this.w, this.h, { type: THREE.FloatType }); const r = this.r, p = r.getRenderTarget(); r.setRenderTarget(this.ACC); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(p); }
  accumAdd(tex, k) { const r = this.r, ac = r.autoClear; r.autoClear = false; this.pAcc.u.t.value = tex; this.pAcc.u.k.value = k; this.pAcc.render(r, this.ACC); r.autoClear = ac; }

  // Glöd, akvarell och slutlig bild
  finish(tex, post, seed, target = null) {
    const r = this.r; let src = tex;
    const d = this.pDown.u, m = this.mips; let from = src, fw = this.w, fh = this.h;
    for (let i = 0; i < BLOOM_MIPS; i++) { d.t.value = from; d.px.value.set(1 / fw, 1 / fh); d.first.value = i === 0 ? 1 : 0; d.knee.value = post.knee; this.pDown.render(r, m[i][0]); from = m[i][0].texture; fw = m[i][0].width; fh = m[i][0].height; }
    const up = this.pUp.u; up.radius.value = post.radius; from = m[BLOOM_MIPS - 1][0].texture;
    for (let i = BLOOM_MIPS - 2; i >= 0; i--) { up.t.value = from; up.base.value = m[i][0].texture; up.px.value.set(1 / m[i + 1][0].width, 1 / m[i + 1][0].height); this.pUp.render(r, m[i][1]); from = m[i][1].texture; }
    const f = this.pFinal.u; f.t.value = src; f.bl.value = from; f.px.value.set(1 / this.w, 1 / this.h); f.aspect.value = this.aspect; f.up.value = target ? 1 : this.oW / this.w; f.seed.value = (seed * 7.31) % 97;
    for (const k of ['exposure', 'bloom', 'contrast', 'saturation', 'vignette', 'grain', 'ca', 'fade']) f[k].value = post[k];
    f.lift.value.set(...post.lift); f.gam.value.set(...post.gamma); f.gain.value.set(...post.gain); f.fadeColor.value.set(...post.fadeColor);
    if (post.paint > 0.002) { f.up.value = 1; f.grain.value *= 1 - post.paint * 0.8; f.vignette.value *= 1 - post.paint * 0.8; this.pFinal.render(r, this.P); this.watercolor(this.P.texture, target, { amt: post.paint, ink: post.paintInk, w: this.w, h: this.h, aspect: this.aspect }); } else this.pFinal.render(r, target);
  }
  // Måla om en färdig bild (visningsfärger, sRGB-kodad) till akvarell. out = yta eller null för skärmen.
  watercolor(tex, out, { amt = 1, ink = 0.7, w = 1024, h = 640, aspect = w / h, lift = 0.14, seed = 0 } = {}) { const u = this.pPaint.u; u.t.value = tex; u.px.value.set(1 / w, 1 / h); u.amt.value = amt; u.ink.value = ink; u.aspect.value = aspect; u.lift.value = lift; u.seed.value = seed; this.pPaint.render(this.r, out); }
}
