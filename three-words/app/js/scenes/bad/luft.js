// Luften: ånga som strålgång genom ett virvlande fält, ljusstrimman från fönstret, diset i början, och värmekameran.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../../engine/core.js';
import { COMMON, HASH } from '../../engine/glsl.js';
import { rng } from '../../engine/math.js';
import { LJUS, WIN, IRON } from './ljus.js';
import { TUB_GLSL } from './kar.js';

// 3D-brus som kaklar: r mjuka moln, g finare
export function noise3(n = 64) {
  const R = rng(11), d = new Uint8Array(n * n * n * 2), acc = [new Float32Array(n * n * n), new Float32Array(n * n * n)];
  const oct = (o, per, amp) => { const L = new Float32Array(per ** 3); for (let i = 0; i < L.length; i++) L[i] = R(); const ix = new Int32Array(n), fx = new Float32Array(n); for (let i = 0; i < n; i++) { const q = (i * per) / n; ix[i] = q | 0; const u = q - (q | 0); fx[i] = u * u * u * (u * (u * 6 - 15) + 10); } const P2 = per * per;
    for (let z = 0, q = 0; z < n; z++) { const z0 = ix[z] * P2, z1 = ((ix[z] + 1) % per) * P2, w = fx[z]; for (let y = 0; y < n; y++) { const y0 = ix[y] * per, y1 = ((ix[y] + 1) % per) * per, v = fx[y]; for (let x = 0; x < n; x++, q++) { const a = ix[x], b = (a + 1) % per, u = fx[x]; const e = (i) => L[i + a] + (L[i + b] - L[i + a]) * u; const c0 = e(z0 + y0), c1 = e(z0 + y1), c2 = e(z1 + y0), c3 = e(z1 + y1); const g = c0 + (c1 - c0) * v, h = c2 + (c3 - c2) * v; o[q] += amp * (g + (h - g) * w); } } } };
  [[4, 0.55], [8, 0.28], [16, 0.17]].forEach(([p, a]) => oct(acc[0], p, a)); [[5, 0.5], [10, 0.3], [21, 0.2]].forEach(([p, a]) => oct(acc[1], p, a)); for (let i = 0; i < n * n * n; i++) { d[i * 2] = Math.min(255, Math.max(0, (acc[0][i] - 0.5) * 1.75 * 255 + 127)); d[i * 2 + 1] = Math.min(255, Math.max(0, (acc[1][i] - 0.5) * 1.75 * 255 + 127)); }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const RAY = /* glsl */`uniform mat4 iVP; vec3 wpos(vec2 uv, float z){ vec4 p = iVP*vec4(vec3(uv, z)*2. - 1., 1.); return p.xyz/p.w; }`;
const FSV = 'out vec2 vUv; void main(){ vUv = position.xy*.5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

export class Air {
  constructor(ctx, U) {
    this.ctx = ctx; const V = (value) => ({ value }), q = ctx.q.name; this.steps = { ultra: 72, high: 32, med: 22, low: 14 }[q]; /* strålen klipps till ångan, så stegen blir lika korta som förr med färre */ this.div = { ultra: 2, high: 2, med: 3, low: 3 }[q]; this.n3 = noise3(); this.S = hdrTarget(4, 4);
    this.u = { ...U, t3: V(this.n3), tD: V(null), iVP: V(new THREE.Matrix4()), uSt: V(1), uJit: V(0), uT: V(0), uBeam: V(1), uN: V(this.steps), uRes: V(new THREE.Vector2(4, 4)) };
    this.pass = new Pass(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; ${LJUS} ${RAY} uniform sampler3D t3; uniform sampler2D tD; uniform float uSt, uJit, uT, uBeam; uniform int uN; uniform vec2 uRes;
      // ångans täthet: slöjor som lossnar från ytan, stiger, vrids och löses upp
      float dens(vec3 p, out float fine){ float h = p.y - YW_; fine = 0.; vec2 q = p.xz - vec2(.12*h*h + .06*h*sin(uT*.13 + h*2.4), -.10*h); float e = pow(abs(q.x)/(.86 + .06*h), 2.) + pow(abs(q.y)/(.37 + .34*h), 2.); if(e > 1.9) return 0.;
        vec3 a = vec3(p.x*.55, p.y*.34 - uT*.040, p.z*.55); vec2 w = textureLod(t3, a, 0.).rg - .5; float sw = .16 + .42*h; vec3 b = vec3(p.x + w.x*sw, p.y*.46 - uT*.085 + w.y*.12, p.z + w.y*sw)*1.35; vec2 n = textureLod(t3, b, 0.).rg; float r = 1. - abs(2.*textureLod(t3, b*vec3(2.3,1.5,2.3) + w.xyx*.30, 0.).g - 1.); fine = r;
        float env = (1. - smoothstep(.10, 1.35, e + (n.g - .5)*1.5))*(1. - smoothstep(1.0, 1.9, e)); env *= smoothstep(-.002, .035, h)*(exp(-h*2.3) + .10*exp(-h*.8))*(1. - smoothstep(.75, 1.42, h)); float lo = exp(-h*9.);
        float d = smoothstep(.40 - .10*lo, .98, n.r*.70 + r*r*.34 + lo*.12); float ry = .705 + .135*pow(sat((-p.x - .08)/.86), 1.9), se = pow(abs(p.x)/.95, 2.6) + pow(abs(p.z)/.44, 2.6); env *= mix(1. - smoothstep(.80, .98, se), 1., smoothstep(-.012, .075, p.y - ry)); return d*env; }
      float hg(float c, float g){ return (1. - g*g)/pow(1. + g*g - 2.*g*c, 1.5)*.25; }
      void main(){ float z = texelFetch(tD, ivec2((floor(gl_FragCoord.xy) + .5)/uRes*vec2(textureSize(tD, 0)) - .01), 0).r; vec3 P = wpos(vUv, z), rd = P - camP; float tm = length(rd); rd /= tm; vec3 lo = vec3(-1.35, YW_, -1.05), hi = vec3(1.5, 2.02, .95); vec3 a = (lo - camP)/rd, b = (hi - camP)/rd; vec3 mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, mn.y), max(mn.z, 0.)), t1 = min(min(mx.x, mx.y), min(mx.z, tm)); { float hm = clamp(camP.y + max(rd.y*t0, rd.y*t1) - YW_, 0., 1.42), zr = (.37 + .34*hm)*1.38; vec2 z2 = (vec2(-zr - .10*hm, zr) - camP.z)/rd.z; t0 = max(t0, min(z2.x, z2.y)); t1 = min(t1, max(z2.x, z2.y)); } /* stegen läggs bara där det kan finnas ånga */ vec3 L = vec3(0.); float T = 1.;
        float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uJit);
        if(t1 > t0 && uSt > .001){ int N = uN; float dt = (t1 - t0)/float(N); float cS = dot(rd, D_SPOT), cW = dot(rd, D_WIN); float pS = hg(cS, .62)*2.6 + .35, pW = hg(cW, .5)*2. + .4;
          float tau = 0.; for(int i = N - 1; i >= 0; i--){ vec3 p = camP + rd*(t0 + (float(i) + ign)*dt); float fi; float d = dens(p, fi)*uSt*5.2; if(d < .002) continue; float h = p.y - YW_; float dl = d*(.6 + fi); float sh = exp(-dl*.16); // bakifrån och fram: det som redan är passerat skymmer motljuset, så tunna slöjor lyser och tjock ånga får form
            vec3 l = P_LAMP - p; float d2 = dot(l, l) + .004; float pB = hg(dot(rd, l/sqrt(d2)), .45)*2. + .5; vec3 li = lSoft*.42 + lAmb*.42 + lSpot*spotMask(p)*pS*sh*(.30 + 1.72*exp(-tau*2.5)) + lWin*pW*.55*gobo(p, D_WIN, .05) + lWin*.10 + lCyc*(.10 + .34*sat(-rd.z)*sat(-rd.z)) + lBath*.62/(1. + sq(h/.40))*(.72 + .28*sh) + lBulb*min(1.9/d2, 14.)*pB*.30;
            float at = exp(-d*dt); L = L*at + (1. - at)*li; T *= at; tau += d*dt; } }
        // fönsterljuset syns som en strimma i luften: exakt väglängd genom det sneda prismat
        if(uBeam > .001){ vec2 c = vec2(${WIN.z.toFixed(4)}, ${WIN.y.toFixed(4)}), hw = vec2(${(WIN.w / 2).toFixed(4)}, ${(WIN.h / 2).toFixed(4)}), k = D_WIN.zy/D_WIN.x; vec2 q0 = camP.zy + k*(${WIN.x.toFixed(4)} - camP.x) - c, dq = rd.zy - k*rd.x; float sL = 0.; vec2 i0, i1;
          for(int m = 0; m < 3; m++){ vec2 e = m == 0 ? hw : m == 1 ? vec2(.030, hw.y) : vec2(hw.x, .026); vec2 A = (-e - q0)/dq, B2 = (e - q0)/dq; vec2 n0 = min(A, B2), n1 = max(A, B2); float s0 = max(max(n0.x, n0.y), 0.), s1 = min(min(n1.x, n1.y), min(tm, 9.)); float xw = (${WIN.x.toFixed(4)} - camP.x)/rd.x; if(rd.x < 0.) s1 = min(s1, xw); float len = max(s1 - s0, 0.); sL += m == 0 ? len : -len*.7; if(m == 0){ i0 = vec2(s0, s1); } }
          vec3 pm = camP + rd*(i0.x + i0.y)*.5; float dn = .55 + .9*textureLod(t3, pm*.35 + vec3(0., -uT*.008, uT*.006), 0.).r; L += T*lWin*max(sL, 0.)*dn*.020*uBeam*(hg(dot(rd, D_WIN), .45) + .22); }
        o = vec4(L, T); }`, this.u, { raw: true });
  }
  render(tD, cam, w) { const c = this.ctx.core; const W = Math.ceil(c.w / this.div), H = Math.ceil(c.h / this.div); if (this.S.width !== W || this.S.height !== H) this.S.setSize(W, H); this.u.uRes.value.set(W, H); this.u.tD.value = tD; this.u.uT.value = w; this.u.iVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); this.pass.render(this.ctx.r, this.S); }
  dispose() { this.S.dispose(); this.n3.dispose(); this.pass.dispose(); }
}

// Slutpasset som en rektangel i en egen scen, så att glas kan ritas ovanpå i samma svep. Skriver även djupet vidare till skärpedjupet.
export function compQuad(U, air) {
  const V = (value) => ({ value }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const u = { ...U, tS: V(null), tD: V(null), tA: V(air.S.texture), t3: V(air.n3), iVP: V(new THREE.Matrix4()), uHaze: V(0), uHazeC: V(new THREE.Vector3(2.95, 2.45, 1.86)), uTh: V(0), uTs: V(0), uT: V(0), uAsp: V(1.78), uLift: V(0), uNF: V(new THREE.Vector2(1, 1)) };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, vertexShader: FSV, fragmentShader: /* glsl */`in vec2 vUv; out vec4 o; ${LJUS}${TUB_GLSL}${RAY} uniform sampler2D tS, tD, tA; uniform sampler3D t3; uniform float uHaze, uTh, uTs, uT, uAsp, uLift; uniform vec3 uHazeC;
      ${IRON}
      uniform vec2 uNF; float dst(vec2 uv){ return uNF.x/(uNF.y - textureLod(tD, uv, 0.).r); } // djup i meter rakt framåt
      vec4 ups(vec2 uv, float dist){ vec2 sz = vec2(textureSize(tA, 0)), sd = vec2(textureSize(tD, 0)), gp = uv*sz - .5, fr = fract(gp), g0 = floor(gp); vec4 a = vec4(0.); float ws = 0.; for(int j = -1; j <= 2; j++) for(int i = -1; i <= 2; i++){ vec2 q = clamp(g0 + vec2(i, j), vec2(0.), sz - 1.); float d = uNF.x/(uNF.y - texelFetch(tD, ivec2((q + .5)/sz*sd - .01), 0).r); // samma djuppixel som ångpasset läste
         vec2 e = abs(vec2(i, j) - fr); float w = exp(-dot(e, e)*.34)/(.02 + abs(d - dist)*step(.03, abs(d - dist))); a += texelFetch(tA, ivec2(q), 0)*w; ws += w; } return a/ws; }
      void main(){ vec4 s = texture(tS, vUv); float z = texture(tD, vUv).r; vec3 c = dec(s.rgb); vec3 P = wpos(vUv, z); float dist = length(P - camP); if(z > .99999) c = envR(camP + normalize(P - camP)*2., normalize(P - camP), .5, 1.); // bakom fonden: rummets egen mörka ton
        // ångan ligger i halv upplösning. I kanter blandas två avstånd i samma bildpunkt: då läggs ångan på framsidan och baksidan var för sig
        vec4 a = ups(vUv, uNF.x/(uNF.y - z)); ivec2 px = ivec2(gl_FragCoord.xy); vec2 e1 = 1./vec2(textureSize(tD, 0)); float dl = dst(vUv - vec2(e1.x, 0.)), dr = dst(vUv + vec2(e1.x, 0.)), dd = dst(vUv - vec2(0., e1.y)), du = dst(vUv + vec2(0., e1.y)); bool hz = abs(dl - dr) > abs(dd - du); float dA = hz ? dl : dd, dB = hz ? dr : du;
        if(abs(dA - dB) > .05 + .02*min(dA, dB)){ vec2 st = hz ? vec2(e1.x, 0.) : vec2(0., e1.y); if(dA > dB){ st = -st; float q = dA; dA = dB; dB = q; } vec3 cn = dec(textureLod(tS, vUv - st, 0.).rgb), cf = dec(textureLod(tS, vUv + st, 0.).rgb), dc = cn - cf; float k = sat(dot(c - cf, dc)/max(dot(dc, dc), 1e-6)); if(dot(dc, dc) < 1e-5) k = .5; vec4 an = ups(vUv, dA), af = ups(vUv, dB); c = mix(c*af.a + af.rgb, c*an.a + an.rgb, k); a = mix(af, an, k); } else c = c*a.a + a.rgb;
        if(uTh > .001){ // värmekameran: allt varmt finns i vattnet. Sedan sprids det till kar, luft, golv och väggar, och späds ut tills allt är lika ljummet
          vec2 w1 = texture(t3, P*.15 + vec3(0., -uT*.010, .2)).rg - .5; float n = texture(t3, P*vec3(.21,.17,.21) + vec3(w1.x*.55, w1.y*.40 - uT*.020, w1.y*.55)).r - .5; n += .22*(texture(t3, P*.55 + vec3(w1.y, w1.x - uT*.034, w1.x)*.8).g - .5); vec3 q = P - vec3(0., .56, 0.); float up = max(q.y, 0.); float r = length(q/vec3(1.15, .62 + min(up, 2.)*.55, .74)); r = r*(1. + n*.60) + n*.25; // strömmar som vrider varandra
          float R = mix(.12, 10.2, pow(uTs, 1.5)), fr = 1. - smoothstep(R*.24, R*1.02 + .32, r); float hot = mix(1., .47, smoothstep(.0, .80, uTs)); float L = luma(c), det = L/(L + .16); float amb = .065 + .035*det;
          float T = min(max(s.a, amb), hot); T = mix(T, hot*mix(.90, 1., smoothstep(.4, .9, uTs)), fr); float pl = 1. - a.a; T = max(T, mix(amb, hot*.92, sat(pl*1.7))*step(.001, pl)); T += (det - .5)*.10*(1. - .35*uTs) + n*.05*fr*(1. - .5*uTs);
          vec3 th = iron(T)*(.48 + .84*det); c = mix(c, th, uTh); }
        if(uHaze > .0005){ // varmt vitt dis som lättar: tätt långt bort, slöjor nära
          vec2 q = (vUv - .5)*vec2(uAsp, 1.); float n = texture(t3, vec3(q*.55 + vec2(uT*.012, -uT*.030), uT*.018)).r*.6 + texture(t3, vec3(q*1.25 + vec2(-uT*.02, -uT*.055), uT*.03 + .4)).g*.4; float k = uHaze*uHaze*3.2*(.35 + .65*smoothstep(1., 4.5, dist)) + 0.; float h = 1. - exp(-k*(.25 + 1.9*n)); h = max(h, smoothstep(1. - n*.75, 1.35 - n*.55, uHaze*1.35)); vec3 hc = uHazeC*(.86 + .22*n + .10*(vUv.y - .5)); c = mix(c, hc, sat(h)); }
        o = vec4(max(c, 0.), 1.); gl_FragDepth = z; }` })); m.frustumCulled = false; m.renderOrder = -1000; return m;
}
