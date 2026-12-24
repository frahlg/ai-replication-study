// Öppningen: en lins som är helt ur fokus. Hela bilden suddas med en skiva, som i en riktig kamera, och de starkaste lamporna ritas som egna skivor ovanpå.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON } from '../engine/glsl.js';
import { rng, lerp } from '../engine/math.js';

const V = (value) => ({ value });
// bländarens form: rund, lite ljusare i kanten, och hopklämd som ett kattöga mot bildens kanter. q i skivradier, e kantens mjukhet, c läget i bild (-1..1)
const FORM = /* glsl */`float skiva(vec2 q, float e, vec2 c){ float r = length(q), s = smoothstep(1. + e, 1. - e, r)*(.86 + .26*r*r*r*r); float k = length(q + c*.44); return s*smoothstep(1.06 + e*1.6, 1.06 - e*1.6, k); }`;

export class Oskarpa {
  constructor(ctx) {
    this.ctx = ctx; this.D = hdrTarget(2, 2); this.E = hdrTarget(2, 2);
    this.ned = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float s, topp; void main(){ vec3 c = vec3(0.); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec3 a = min(texture(t, vUv + vec2(i, j)*px*s/3.).rgb, vec3(90.)); float L = max(a.r, max(a.g, a.b)); c += a*(1. + topp*smoothstep(.9, 5., L)); } o = vec4(c/9., 1.); }`, { t: V(null), px: V(new THREE.Vector2()), s: V(1), topp: V(0) });
    this.ut = new Pass(/* glsl */`${FORM} uniform sampler2D t; uniform vec2 px, uvK; uniform float r, jit, asp; const int N = 900;
      void main(){ vec2 c = (vUv - .5)*2.*vec2(1., .8); float n = clamp(3.14159*r*r*.95, 12., float(N)); vec3 s = vec3(0.); float tw = 0., a0 = jit*TAU + fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671, .00584))))*.25; vec2 mx = uvK - px*.5;
        for(int i=0;i<N;i++){ if(float(i) >= n) break; float k = sqrt((float(i) + .5)/n)*1.04, a = float(i)*2.39996323 + a0; vec2 q = vec2(cos(a), sin(a))*k; float w = skiva(-q, min(.75/r, .5), c); if(w <= 0.) continue; s += texture(t, clamp(vUv*uvK + q*r*px, px*.5, mx)).rgb*w; tw += w; } o = vec4(s/max(tw, 1e-3), 1.); }`, { t: V(null), px: V(new THREE.Vector2()), uvK: V(new THREE.Vector2(1, 1)), r: V(1), jit: V(0), asp: V(1.78) });
    this.upp = new Pass(/* glsl */`uniform sampler2D t; uniform vec2 px, uvK; void main(){ vec2 p = vUv*uvK/px - .5, i = floor(p), f = p - i; vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4. - 6.*f*f + 3.*f*f*f)/6., w3 = f*f*f/6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (i - .5 + w1/g0)*px, b = (i + 1.5 + w3/g1)*px, lo = px*.5, hi = uvK - px*.5;
      #define T(x, y) texture(t, clamp(vec2(x, y), lo, hi)).rgb
      o = vec4((T(a.x, a.y)*g0.x + T(b.x, a.y)*g1.x)*g0.y + (T(a.x, b.y)*g0.x + T(b.x, b.y)*g1.x)*g1.y, 1.); }`, { t: V(null), px: V(new THREE.Vector2()), uvK: V(new THREE.Vector2(1, 1)) });
  }
  // sudda rt med skivan R (bildpunkter), och lägg tillbaka. Räknas i en mindre bild ju större skivan är, så att kostnaden är densamma hela vägen
  blur(rt, R, { topp = 0, jit = 0 } = {}) {
    if (R < .6) return; const r = this.ctx.r, W = rt.width, H = rt.height, { D, E } = this; if (D.width !== W || D.height !== H) { D.setSize(W, H); E.setSize(W, H); }
    const prov = { ultra: 90e6, high: 16e6, med: 10e6, low: 6e6 }[this.ctx.q.name] || 16e6, s = Math.max(1, Math.pow((Math.PI * R * R * W * H) / prov, .25)), w = Math.max(2, Math.round(W / s)), h = Math.max(2, Math.round(H / s));
    for (const T of [D, E]) { T.viewport.set(0, 0, w, h); T.scissor.set(0, 0, w, h); T.scissorTest = true; } const n = this.ned.u; n.t.value = rt.texture; n.px.value.set(1 / W, 1 / H); n.s.value = s; n.topp.value = topp; this.ned.render(r, D);
    const u = this.ut.u; u.t.value = D.texture; u.px.value.set(1 / W, 1 / H); u.uvK.value.set(w / W, h / H); u.r.value = R / s; u.jit.value = jit; u.asp.value = W / H; this.ut.render(r, E); const v = this.upp.u; v.t.value = E.texture; v.px.value.copy(u.px.value); v.uvK.value.copy(u.uvK.value); this.upp.render(r, rt);
  }
  // de utvalda ljusen. lista: [{ p, c: [r,g,b], k: styrka, n: 0..1 när den får synas (stora skivor: bara de första) }]
  ljus(lista) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const n = lista.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4); lista.forEach((l, i) => { a.set([...l.p, l.n], i * 4); b.set([l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k, l.y || 0], i * 4); });
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n; const U = (this.u = { R: V(1), R0: V(1), uRes: V(new THREE.Vector2()), k: V(1), uT: V(0) });
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: /* glsl */`in vec4 iP, iC; uniform float R, R0, k, uT; uniform vec2 uRes; out vec2 q; flat out vec3 c; flat out vec2 vc; flat out float ve; flat out float tk;
        void main(){ vec4 p = projectionMatrix*viewMatrix*vec4(iP.xyz, 1.); float u = R/R0, syn = smoothstep(iP.w*.92, iP.w*.92 - .16, u); float sp = max(iC.w, 0.); vec2 st = vec2(1., 1. + sp*.55), h = (R*st + 1.5)/uRes*2.; vc = p.xy/max(p.w, 1e-3); q = position.xy*(1. + 1.5/R); vec3 ton = iC.w < 0. ? vec3(1.) : mix(vec3(1., 1.08, 1.25), vec3(1.08, .80, .50), smoothstep(.15, .95, u)); float en = min(pow(1./max(u, .03), 1.25), 26.)*smoothstep(1.6, 7., R); c = iC.rgb*ton*k*en*syn*(iC.w < 0. ? smoothstep(9., 26., R) : iC.w > 0. ? smoothstep(.12, .52, u) : 1.)*(iC.w > 0. ? .5 + .5*sin(uT*1.3 + iP.x) *.3 : 1.); ve = min(.9/R, .5) + sp*.10; tk = iC.w > 0. ? 0. : .22*smoothstep(.05, .5, u)*syn; gl_Position = p.w < 1. || syn <= 0. ? vec4(2., 2., 2., 1.) : vec4(p.xy + position.xy*h*p.w, 0., p.w); }`,
      fragmentShader: /* glsl */`precision highp float; in vec2 q; flat in vec3 c; flat in vec2 vc; flat in float ve; flat in float tk; out vec4 o; ${COMMON}${FORM} void main(){ float s = skiva(q, ve, vc*vec2(1., .8)); if(s <= 0.) discard; o = vec4(c*s, s*tk); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scen = new THREE.Scene(); this.scen.add(this.mesh);
  }
  skivor(rt, cam, R, R0, k, w) { if (R < 1.6 || !this.mesh) return; const r = this.ctx.r, u = this.u, ac = r.autoClear; u.R.value = R; u.R0.value = R0; u.uRes.value.set(rt.width, rt.height); u.k.value = k; u.uT.value = w; r.autoClear = false; r.setRenderTarget(rt); r.render(this.scen, cam); r.autoClear = ac; }
  dispose() { this.D.dispose(); this.E.dispose(); this.ned.dispose(); this.ut.dispose(); this.upp.dispose(); this.mesh?.geometry.dispose(); this.mesh?.material.dispose(); }
}

// Välj lamporna som blir skivor: de som syns från babord akter. Några få stora först, resten när skivorna krymper.
export function valjLjus(ship, mane) {
  const P = ship.lampor.geometry.getAttribute('iP').array, C = ship.lampor.geometry.getAttribute('iC').array, R1 = rng(614), R2 = rng(57), L = [];
  for (let i = 0; i < P.length / 4; i++) {
    const p = [P[i * 4], P[i * 4 + 1], P[i * 4 + 2]], mitt = Math.abs(p[2]) < 4, slinga = mitt && p[0] < -46 && p[1] > 26 && p[1] <= 32, R = slinga ? R2 : R1; if (!(p[2] < -4 || (mitt && p[1] > 32) || p[0] < -72 || slinga)) continue; // slinga: ljusslingans aktra ände, med egen slump så att öppningens skivor ligger kvar
    const s = Math.abs(C[i * 4 + 3]), rod = C[i * 4] > C[i * 4 + 1] * 3, sido = rod || C[i * 4 + 1] > C[i * 4] * 3, v = R(), ton = rod ? [.5, .035, .02] : [1, lerp(.44, .66, v), lerp(.12, .32, v * v)]; L.push({ p, c: ton, k: (.055 + .62 * Math.pow(R(), 4.2)) * (sido ? 0 : 1), n: 0, v: R() + (s > 18 ? .5 : 0) + (rod ? 1 : 0) + (mitt ? -.25 : 0) });
  }
  L.sort((a, b) => b.v - a.v); L.forEach((l, i) => { l.n = i < 46 ? 1.4 : Math.pow(46 / (i + 1), .50); });
  const sp = L.filter((l, i) => i < 40 && l.p[1] < 30).map((l) => ({ ...l, p: [l.p[0], -l.p[1] * .92, l.p[2]], k: l.k * .30 + .012, y: 1 })); // spegelbilden: svagare, utdragen och mjuk
  if (mane) L.push({ p: mane, c: [.62, .74, 1], k: .16, n: 1.4, y: -1 }); return [...L, ...sp];
}
