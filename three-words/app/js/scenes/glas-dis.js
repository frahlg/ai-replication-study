// Dis: plymen ur skorstenen och det varma molnet i havet, räknade som volymer i låg upplösning runt samma kurvor som kornen följer, och det vita diset som till sist fyller rutan.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { rng, lerp } from '../engine/math.js';
import { GLAS } from './glas-ljus.js';
import { helskarm } from './glas-hav.js';

// 3D-brus som kaklar: r mjuka moln, g finare. Samma tal som ångan i badrummet, så att diset går över i den utan skarv
function brus(n = 64) {
  const R = rng(11), d = new Uint8Array(n * n * n * 2), acc = [new Float32Array(n * n * n), new Float32Array(n * n * n)];
  const okt = (o, per, amp) => { const L = new Float32Array(per ** 3), P2 = per * per; for (let i = 0; i < L.length; i++) L[i] = R(); const ix = new Int32Array(n), fx = new Float32Array(n); for (let i = 0; i < n; i++) { const q = (i * per) / n; ix[i] = q | 0; const u = q - (q | 0); fx[i] = u * u * u * (u * (u * 6 - 15) + 10); }
    for (let z = 0, q = 0; z < n; z++) { const z0 = ix[z] * P2, z1 = ((ix[z] + 1) % per) * P2, w = fx[z]; for (let y = 0; y < n; y++) { const y0 = ix[y] * per, y1 = ((ix[y] + 1) % per) * per, v = fx[y]; for (let x = 0; x < n; x++, q++) { const a = ix[x], b = (a + 1) % per, u = fx[x], e = (i) => L[i + a] + (L[i + b] - L[i + a]) * u, c0 = e(z0 + y0), c1 = e(z0 + y1), c2 = e(z1 + y0), c3 = e(z1 + y1), g = c0 + (c1 - c0) * v, h = c2 + (c3 - c2) * v; o[q] += amp * (g + (h - g) * w); } } } };
  [[4, .55], [8, .28], [16, .17]].forEach(([p, a]) => okt(acc[0], p, a)); [[5, .5], [10, .3], [21, .2]].forEach(([p, a]) => okt(acc[1], p, a)); for (let i = 0; i < n * n * n; i++) for (let k = 0; k < 2; k++) d[i * 2 + k] = Math.min(255, Math.max(0, (acc[k][i] - .5) * 1.75 * 255 + 127));
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const NK = 96;
class Volym { // en volym runt en kurva: [{ s, p, r }]
  constructor(ctx, U, t3, defs, steg) {
    const V = (value) => ({ value }); this.ctx = ctx; this.ra = hdrTarget(4, 4); this.rt = hdrTarget(4, 4); this.d = new Float32Array(NK * 4); this.tk = new THREE.DataTexture(this.d, NK, 1, THREE.RGBAFormat, THREE.FloatType); this.tk.minFilter = this.tk.magFilter = THREE.NearestFilter;
    this.u = { ...U, t3: V(t3), uKurva: V(this.tk), uAx: V(new THREE.Vector4()), uLm: V(1), uFro: V(0), uKraft: V(1), uJit: V(0), uLo: V(new THREE.Vector3()), uHi: V(new THREE.Vector3()), uTon: V(new THREE.Vector3(1, .5, .2)), uVit: V(0) };
    this.pass = new Pass(/* glsl */`precision highp float; precision highp sampler2D; precision highp sampler3D; in vec2 vUv; out vec4 o; ${GLAS}
      uniform sampler3D t3; uniform sampler2D uKurva; uniform vec4 uAx; uniform float uLm, uFro, uKraft, uJit, uVit; uniform vec3 uLo, uHi, uTon;
      vec4 kurva(float q){ float x = clamp(q, 0., 1.)*${NK - 1}.; int i = min(int(x), ${NK - 2}); return mix(texelFetch(uKurva, ivec2(i, 0), 0), texelFetch(uKurva, ivec2(i + 1, 0), 0), x - float(i)); }
      void main(){ vec2 n = vUv*2. - 1.; vec3 rd = normalize(uFw + uRi*n.x*uTan.x + uUp*n.y*uTan.y); vec3 a = (uLo - uCam)/rd, b = (uHi - uCam)/rd, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, mn.y), max(mn.z, 0.)), t1 = min(mx.x, min(mx.y, mx.z)); vec3 L = vec3(0.); float T = 1.;
        if(t1 > t0){ float ig = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uJit*.618), dt = (t1 - t0)/float(STEG); vec2 ax = uAx.zw;
          for(int i = 0; i < STEG; i++){ vec3 p = uCam + rd*(t0 + (float(i) + ig)*dt); vec2 w = p.xz - uAx.xy; float q = dot(w, ax)/uLm; if(q < 0. || q > 1.) continue; vec4 k = kurva(q); float s = k.w; vec2 e = vec2(dot(w, vec2(-ax.y, ax.x)) - k.x, p.y - k.y)/k.z;
            #ifdef VATTEN
            e.y *= 1.5; if(p.y > -.2) continue;
            #endif
            float d = length(e); if(d > 1.7) continue; float an = VRID*(2.2 + 5.4/(.35 + d))*s*1.25; mat2 m = rot2(an); vec2 r = m*e;
            vec3 nc = vec3(r*.34, s*FLODE - uW*FART); float n1 = textureLod(t3, nc, 0.).r, n2 = textureLod(t3, nc*vec3(2.6, 2.6, 2.1) + n1*.35, 0.).g; float th = atan(r.y, r.x), arm = .5 + .5*cos(3.*th - 1.2);
            float de = 1. - smoothstep(.0, 1.12, d + (n1 - .5)*.80 + (n2 - .5)*.50); de *= de*(1.6 - .6*de)*(.16 + 1.7*n2*n2 + .6*n1*n1)*mix(1., .22 + 1.35*arm*arm, ARMAR*smoothstep(.12, .5, d)); float sf = s + (n1 - .5)*.18; de *= smoothstep(sf, sf + .24, uFro)*(1. - smoothstep(.70, 1., s));
            if(de < .002) continue; float od = de*TATHET/(1. + k.z*.10), at = exp(-od*dt), karn = exp(-d*d*2.4);
            // glöden: vit och guld i kärnan och nära mynningen, djupt orange längst ut och när värmen har klingat av
            vec3 ton = mix(vec3(1., .315, .115), vec3(1., .50, .19), sat(karn*1.1 + .55*n2 - s*.6)); ton = mix(ton, vec3(1., .74, .44), karn*exp(-s*9.)); ton = mix(ton, vec3(2.1, 1.62, 1.12), uVit); vec3 li = ton*uTon*(GLOD/(1. + k.z*k.z*.010))*(.18 + 1.5*de + .9*karn);
            #ifdef VATTEN
            li *= exp(p.y*.040); li = mix(li, li*vec3(.72, .95, 1.10), sat(-p.y*.05));
            #else
            li += (sMid*.45 + sHor*.30)*(.20 + .4*n1);
            #endif
            L += T*(1. - at)*li; T *= at; if(T < .02) break; } }
        o = vec4(L, (1. - T)*TACK)*uKraft; }`, this.u, { raw: true, defines: { ...defs, STEG: steg } });
    // startpunkterna längs strålen är spridda i ett mönster om tre gånger tre punkter: medelvärdet av nio grannar tar bort det helt
    this.jamn = new Pass(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(t, 0) - 1; vec4 s = vec4(0.); for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++) s += texelFetch(t, clamp(p + ivec2(x, y), ivec2(0), m), 0); o = s/9.; }`, { t: V(this.ra.texture) }, { raw: true });
  }
  // lägg kurvan i en tabell längs sin egen axel, så att strålen kan slå upp mitten och bredden med ett steg
  kurva(K) {
    const A = K[0].p, B = K[K.length - 1].p, l = Math.hypot(B[0] - A[0], B[2] - A[2]), ax = [(B[0] - A[0]) / l, (B[2] - A[2]) / l]; let lm = 0; const Q = K.map((k) => { const x = k.p[0] - A[0], z = k.p[2] - A[2], q = x * ax[0] + z * ax[1]; lm = Math.max(lm, q); return [q, -x * ax[1] + z * ax[0], k.p[1], k.r, k.s]; });
    let i = 0; for (let j = 0; j < NK; j++) { const q = (lm * j) / (NK - 1); while (i < Q.length - 2 && Q[i + 1][0] < q) i++; const a = Q[i], b = Q[i + 1], u = Math.min(1, Math.max(0, (q - a[0]) / Math.max(1e-4, b[0] - a[0]))); for (let k = 0; k < 4; k++) this.d[j * 4 + k] = lerp(a[k + 1], b[k + 1], u); }
    this.tk.needsUpdate = true; this.u.uAx.value.set(A[0], A[2], ...ax); this.u.uLm.value = lm; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const k of K) for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], k.p[d] - k.r * 1.45); hi[d] = Math.max(hi[d], k.p[d] + k.r * 1.45); } this.u.uLo.value.set(...lo); this.u.uHi.value.set(...hi);
  }
  render(jit) { const c = this.ctx.core, div = { ultra: 3, high: 4, med: 5, low: 6 }[this.ctx.q.name] || 4, W = Math.ceil(c.w / div), H = Math.ceil(c.h / div); if (this.rt.width !== W || this.rt.height !== H) { this.ra.setSize(W, H); this.rt.setSize(W, H); } this.u.uJit.value = jit; this.pass.render(this.ctx.r, this.ra); this.jamn.render(this.ctx.r, this.rt); }
  dispose() { this.ra.dispose(); this.rt.dispose(); this.tk.dispose(); this.pass.dispose(); this.jamn.dispose(); }
}

export class Dis {
  constructor(ctx, U, korn) {
    const V = (value) => ({ value }), hog = { ultra: 48, high: 30, med: 22, low: 16 }[ctx.q.name] || 30; this.n3 = brus();
    this.plymK = korn.medel(3, 0); this.molnK = korn.medel(4, 0);
    this.plym = new Volym(ctx, U, this.n3, { VRID: '1.', FLODE: '4.2', FART: '(4.2/6.5)', ARMAR: '.90', TATHET: '.42', GLOD: '1.60', TACK: '.50' }, hog);
    this.moln = new Volym(ctx, U, this.n3, { VATTEN: 1, VRID: '.22', FLODE: '3.0', FART: '(3.0/7.8)', ARMAR: '.0', TATHET: '.42', GLOD: '1.5', TACK: '.5' }, Math.round(hog * .7)); this.moln.kurva(this.molnK.map((k) => ({ ...k, r: k.r * 1.25 + k.b * .55 + .6 })));
    const lagg = (rt, ord) => helskarm(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uRes; void main(){ vec2 p = .75/vec2(textureSize(t, 0)); vec4 c = (texture(t, vUv + p*vec2(-1., -.4)) + texture(t, vUv + p*vec2(.4, -1.)) + texture(t, vUv + p*vec2(1., .4)) + texture(t, vUv + p*vec2(-.4, 1.)))*.25; o = c; }`, { ...U, t: V(rt.texture) }, ord);
    this.pm = lagg(this.plym.rt, 345);
    this.vit = helskarm(/* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; ${GLAS} uniform sampler3D t3; uniform float uDis; uniform vec2 uKalla;
      void main(){ vec2 as = vec2(uRes.x/uRes.y, 1.), q = (vUv - .5)*as; float n = texture(t3, vec3(q*.55 + vec2(uW*.012, -uW*.030), uW*.018)).r*.6 + texture(t3, vec3(q*1.25 + vec2(-uW*.02, -uW*.055), uW*.03 + .4)).g*.4;
        float r = length((vUv - uKalla)*as), H = sat(uDis*(1.9 - .9*smoothstep(0., 1., uDis)) - r*.62*(1. - uDis)); if(uDis > .995) H = 1.; float k = H*H*3.2, h = 1. - exp(-k*(.25 + 1.9*n)); h = max(h, smoothstep(1. - n*.75, 1.35 - n*.55, H*1.35)); h = sat(h);
        vec3 hc = vec3(2.95, 2.45, 1.86)*(.86 + .22*n + .10*(vUv.y - .5)); hc = mix(hc*vec3(.98, .74, .47), hc, smoothstep(.20, .95, H)); o = vec4(hc*h, h); }`, { ...U, t3: V(this.n3), uDis: V(0), uKalla: V(new THREE.Vector2(.3, .8)) }, 490);
    // öppningen: cylinderns vita sken fyller rutan, drar ihop sig med strimmor inåt och blir oljans ljus i tankarna
    this.eld = helskarm(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; ${GLAS} uniform float uEld; uniform vec4 uMal;
      void main(){ vec2 as = vec2(uRes.x/uRes.y, 1.); float k = uEld, lin = 1. - smoothstep(.10, .70, k); vec2 q = (vUv - mix(uMal.xy, vec2(.56, .64), smoothstep(.30, 1., k)))*as; q.x = sign(q.x)*max(abs(q.x) - uMal.z*lin, 0.);
        float d = length(q); vec2 e = q/max(d, 1e-4); float t = uT, n = vnoise3(vec3(e*1.7, t*1.1 - d*1.5))*.55 + vnoise3(vec3(e*5.2 + 7., t*1.9 - d*2.6))*.32 + vnoise3(vec3(e*15., t*2.7 - d*4.))*.13;
        float r = mix(.020, 3.1, k*k*k)*(.40 + 1.2*n), I = exp(-pow(d/r, mix(.62, 1.7, k)))*smoothstep(0., .30, k);
        vec3 c = mix(vec3(.95, .21, .030), vec3(2.5, 1.06, .20), smoothstep(.04, .50, I)); c = mix(c, vec3(4.6, 3.25, 1.35), smoothstep(.42, .98, I)); o = vec4(c*I, sat(I*1.2)); }`, { ...U, uEld: V(0), uMal: V(new THREE.Vector4(.6, .3, .2, .02)) }, 495);
    this.mesh = [this.pm, this.vit, this.eld];
  }
  // vind: [x, y, z, styrka], samma som kornen får
  vind(v) { this.plym.kurva(this.plymK.map((k) => { const g = Math.pow(k.s, 1.35) * v[3]; return { s: k.s, r: k.r * 1.02 + .3, p: [k.p[0] + v[0] * g, k.p[1] + v[1] * g, k.p[2] + v[2] * g] }; })); }
  dispose() { this.plym.dispose(); this.moln.dispose(); this.n3.dispose(); this.mesh.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); }
}
