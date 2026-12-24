// Luften i rummet: solstrimmor med spröjsens skuggor, dis runt lågorna, projektorns kägla och dammet efter slaget.
// Strålgång i halv upplösning mot scenens djup. Läggs på bilden efteråt, med hänsyn till kanterna.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH } from '../engine/glsl.js';
import { SPRICKOR, FASTE, LJUS, brus3 } from './spiken-ljus.js';

const n = (x) => Number(x).toFixed(5);
const HD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform mat4 iVP; uniform vec2 uPr; uniform sampler2D tD; vec3 plats(vec2 u, float z){ vec4 p = iVP*vec4(vec3(u, z)*2. - 1., 1.); return p.xyz/p.w; } float djup(vec2 u){ return uPr.y/(textureLod(tD, u, 0.).r*2. - 1. + uPr.x); }`;
export class Luft {
  constructor(ctx, U) {
    this.ctx = ctx; const V = (value) => ({ value }), q = ctx.q.name; this.div = { ultra: 2, high: 2, med: 3, low: 4 }[q]; this.t3 = brus3(q === 'low' ? 32 : 48); this.A = hdrTarget(4, 4); this.B = hdrTarget(4, 4);
    this.u = { ...U, iVP: V(new THREE.Matrix4()), uPr: V(new THREE.Vector2()), tD: V(null), t3: V(this.t3), uSl: V(-1), uKg: V(0.0105) };
    this.pass = new Pass(/* glsl */`${HD}${COMMON}${HASH}${LJUS} uniform sampler3D t3; uniform float uSl, uKg; const vec3 E[6] = vec3[6](${SPRICKOR.map((s) => `vec3(${n(s[0])}, ${n(s[1])}, ${n(s[2])})`).join(', ')});
      float hg(float c, float g){ return (1. - g*g)/pow(1. + g*g - 2.*g*c, 1.5)*.25; }
      #define FX ${n(FASTE[0])}
      #define FY ${n(FASTE[1])}
      // dammet som slaget skakar loss: ur torksprickorna, ur den nya sprickan och ut från hålet, sedan sjunker det
      float moln(vec3 p){ if(uSl < 0. || uSl > 6. || p.z > .31) return 0.; float t = uSl, k = 1. - exp(-t*5.); vec3 q = p; q.y += .035*t*t/(1. + .5*t); vec3 w = textureLod(t3, q*3.1 + vec3(0., t*.05, 0.), 0.).rgr - .5; q += w*(.022 + .05*k); float s = 0., zz = (q.z - .006 - .055*k)/(.010 + .034*k), zf = exp(-zz*zz); if(zf > .01){ for(int i = 0; i < 6; i++){ float x = (q.x - E[i].x)/(.006 + .018*k), y = (q.y - E[i].y)/(E[i].z*.8); s += exp(-x*x - y*y*y*y)*.42; } float x = (q.x - FX)/(.007 + .026*k), y = (q.y - FY - .15)/.16; s += exp(-x*x - y*y*y*y)*1.5; s *= zf; } vec3 d = q - vec3(${n(FASTE[0])}, ${n(FASTE[1] + 0.022)}, .012); float r = length(d*vec3(1., .85, 1.)), R = .115*k; s += exp(-sq((r - R*.55)/(.016 + .055*k)))*1.5; float g = textureLod(t3, q*9.5 + 3., 0.).g; return s*smoothstep(.22, .72, g)*exp(-t*1.05)*min(t*40., 1.); }
      void main(){ float zb = texture(tD, vUv).r; vec3 P = plats(vUv, zb), rd = P - camP; float tm = length(rd); rd /= tm; tm = min(tm, 2.4); float t0 = 0.; if(rd.x < -1e-4) tm = min(tm, (WG - .002 - camP.x)/rd.x); 
        float jt = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uJit), N = uSol.r > .002 ? float(STEG) : floor(float(STEG)*.65), dt = (tm - t0)/N; vec3 L = vec3(0.); float cS = dot(rd, SL), pS = hg(cS, .60)*2.4 + .16;
        for(int i = 0; i < int(N); i++){ vec3 p = camP + rd*(t0 + (float(i) + jt)*dt); vec2 nn = textureLod(t3, p*1.35 + vec3(uT*.004, -uT*.006, uT*.003), 0.).rg; float d = (.42 + 1.05*nn.r*nn.r + .30*(nn.g - .5)), m = moln(p); vec3 li = vec3(0.); d += m*9.;
          if(uSol.r > .002){ float s = ruta(p, .0022)*balkS(p, SL, .0062); if(s > .002) li += uSol*s*pS*.035*bokS(p, SL, 9., .02); }
          vec3 fd = FC - p; fd.y = max(abs(fd.y) - .5, 0.); fd.z = max(abs(fd.z) - .2, 0.); li += uHim*.0010/(dot(fd, fd) + .05)*(.25 + 1.6*pow(sat(dot(rd, normalize(FC - p))*.5 + .5), 5.));
          for(int k = 0; k < 5; k++){ if(uLj[k].w < .001) continue; vec3 e = uLj[k].xyz - p; float r2 = dot(e, e) + .0012; li += uLjC*uLj[k].w/r2*.0062; }
          if(uPro.g > .001){ float b = kagla(p, .012); if(b > .001) li += uPro*b*uKg*(hg(dot(rd, normalize(PP - p)), .35)*2. + .3); }
          li += uAmb*m*2.2; L += li*d*dt; }
        o = vec4(L, 1.); }`, this.u, { raw: true, defines: { STEG: { ultra: 40, high: 21, med: 15, low: 10 }[q] } });
    this.pB = new Pass(/* glsl */`${HD}${COMMON} uniform sampler2D tA; uniform vec2 dir; void main(){ vec3 s = vec3(0.); float w = 0., z0 = djup(vUv); for(int i = -3; i <= 3; i++){ vec2 u = vUv + dir*float(i); float k = exp(-float(i*i)*.16)/(.03 + abs(djup(u) - z0)); s += textureLod(tA, u, 0.).rgb*k; w += k; } o = vec4(s/w, 1.); }`, { uPr: this.u.uPr, tD: this.u.tD, tA: V(null), dir: V(new THREE.Vector2()) }, { raw: true });
    this.pC = new Pass(/* glsl */`${HD}${COMMON} uniform sampler2D tA; void main(){ vec2 sz = vec2(textureSize(tA, 0)), g = vUv*sz - .5, f = fract(g), b = floor(g); float z0 = djup(vUv); vec3 s = vec3(0.); float w = 0.; for(int j = 0; j < 2; j++) for(int i = 0; i < 2; i++){ vec2 u = (b + vec2(i, j) + .5)/sz; float k = (i == 0 ? 1. - f.x : f.x)*(j == 0 ? 1. - f.y : f.y)/(.012 + abs(djup(u) - z0)) + 1e-5; s += textureLod(tA, u, 0.).rgb*k; w += k; } o = vec4(s/w, 0.); }`, { uPr: this.u.uPr, tD: this.u.tD, tA: V(null) }, { raw: true, blending: THREE.CustomBlending, transparent: true });
    // utan MSAA sitter djupet i samma mål som bilden och får inte läsas medan den ritas: då räcker en rak uppskalning
    this.pE = new Pass(`${HD} uniform sampler2D tA; void main(){ o = vec4(texture(tA, vUv).rgb, 0.); }`, { tA: V(null) }, { raw: true, blending: THREE.CustomBlending, transparent: true });
    for (const p of [this.pC, this.pE]) Object.assign(p.mat, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    // ligger först i samma scen som dammkornen, så att bilden bara behöver öppnas en gång till
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.lagg = new THREE.Mesh(g, this.pC.mat); this.lagg.frustumCulled = false; this.lagg.renderOrder = -1;
  }
  render(rt, cam) {
    const c = this.ctx.core, r = this.ctx.r, W = Math.ceil(c.w / this.div), H = Math.ceil(c.h / this.div); if (this.A.width !== W || this.A.height !== H) { this.A.setSize(W, H); this.B.setSize(W, H); }
    this.u.tD.value = rt.depthTexture; this.u.iVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); const m = cam.projectionMatrix.elements; this.u.uPr.value.set(m[10], m[14]); this.pass.render(r, this.A); const b = this.pB.u; b.tA.value = this.A.texture; b.dir.value.set(1 / W, 0); this.pB.render(r, this.B); b.tA.value = this.B.texture; b.dir.value.set(0, 1 / H); this.pB.render(r, this.A); const p = rt.samples > 0 ? this.pC : this.pE; p.u.tA.value = this.A.texture; this.lagg.material = p.mat;
  }
  dispose() { this.A.dispose(); this.B.dispose(); this.t3.dispose(); for (const p of [this.pass, this.pB, this.pC, this.pE]) p.dispose(); }
}
