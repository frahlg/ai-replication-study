// Havet kring glasfartyget: himlen och vattnets djup som bakgrund, den riktiga vågytan gjord halvt genomskinlig, och vattenlinjen på linsen när kameran står halvt under ytan.
// Allt under vattenlinjen ritas först i en egen bild. Vågytan läser den bilden förskjuten efter sin egen lutning: så vrider sig skrov, propellrar och korn med vågorna.
import * as THREE from 'three';
import { hdrTarget } from '../engine/core.js';
import { OceanSim, OceanSurface, Mirror } from '../lib/ocean.js';
import { hullSection } from '../lib/ship.js';
import { GLAS, GLAS_KROPP } from './glas-ljus.js';

const HELSKARM = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };
const VS = 'out vec2 vUv; void main(){ vUv = position.xy*.5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
export const helskarm = (frag, uniforms, ord, blend = true) => { const m = new THREE.Mesh(HELSKARM(), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, transparent: true, depthTest: false, depthWrite: false, ...(blend ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { blending: THREE.NoBlending }), vertexShader: VS, fragmentShader: frag })); m.frustumCulled = false; m.renderOrder = ord; return m; };

export class GlasHav {
  constructor(ctx, U) {
    const q = ctx.q, V = (value) => ({ value }); this.ctx = ctx; this.U = U;
    this.fond = helskarm(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; ${GLAS}
      void main(){ vec2 n = vUv*2. - 1.; vec3 rd = normalize(uFw + uRi*n.x*uTan.x + uUp*n.y*uTan.y); float un = smoothstep(-.6, .6, under(gl_FragCoord.xy)); vec3 c = vec3(0.);
        if(un < 1.){ if(rd.y > -.004) { vec3 h = normalize(vec3(rd.x, max(rd.y, 0.), rd.z)); c = sky(h, 0.) + KVALL*exp(-h.y*30.)*pow(sat(dot(normalize(h.xz), normalize(sSun.xz))), 9.); } else { vec3 t = refract(rd, vec3(0., 1., 0.), .75); c = vattenfarg(t); } }
        if(un > 0.){ vec3 u = vattenfarg(vec3(rd.x, min(rd.y, 0.), rd.z)); // strålar som faller genom ytan
          float a = atan(rd.x, -rd.z), d = max(-rd.y, 0.); float st = vnoise(vec2(a*26. + d*3., uW*.11))*.6 + vnoise(vec2(a*61. - d*5., uW*.17 + 7.))*.4; u *= 1. + .55*(st - .5)*smoothstep(.0, .06, d)*exp(-d*3.); u += vattensken(rd)*vec3(.22, .24, .25)*(.80 + .4*st);
          // svävande korn i vattnet, som drar förbi långsamt
          for(int i = 0; i < 3; i++){ float z = 9. + 8.*float(i); vec2 g = vec2(a*z*2.2 + uCam.x*.09 + uW*.035*float(i + 1), -d*z*2.2 + uW*.022)*1.6, id = floor(g), h = hash22(id + float(i)*19.), fq = fract(g) - .15 - .7*h; float s = .5 + .5*sin(uW*.7 + h.x*40.); u += uVatten*1.5*s*step(.70, fract(h.x*7.7 + h.y*3.1))*exp(-dot(fq, fq)*(420. + 500.*h.y)); } c = mix(c, u, un); }
        o = vec4(c, 1.); }`, U, -1000, false);
    // ---- vågytan ----
    const hb = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = -90 + (180 * (i + .5)) / 256; hb[i] = hullSection(x, 0) || 0; } this.halv = new THREE.DataTexture(hb, 256, 1, THREE.RedFormat, THREE.FloatType); this.halv.needsUpdate = true;
    this.sim = new OceanSim(ctx.r, { N: q.fft, wind: 3.1, fetch: 2.4e4, dir: 2.3, seed: 9 }); this.djup = hdrTarget(4, 4); this.E = { uHalv: V(this.halv), uKlar: V(.86), uPlatt: V(0), uMoln: V(null), uMolnPa: V(0), uDjupet: V(this.djup.texture) };
    this.undre = helskarm('precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uDjupet; void main(){ o = texture(uDjupet, vUv); }', { uDjupet: this.E.uDjupet }, 130);
    this.sea = new OceanSurface(this.sim, U, { q: q.ocean, extra: { uniforms: { ...U, ...this.E }, decl: 'uniform float uPlatt;', fragDecl: GLAS_KROPP + /* glsl */`uniform sampler2D uHalv, uMoln, uDjupet; uniform float uKlar, uMolnPa;
        float halvbredd(float x){ if(abs(x) > 89.5) return 0.; float q = clamp((x + 90.)/180.*256. - .5, 0., 254.99); int i = int(q); return mix(texelFetch(uHalv, ivec2(i, 0), 0).r, texelFetch(uHalv, ivec2(i + 1, 0), 0).r, q - float(i)); }
        // skum: en smal rand där vågorna slår mot glaset, vågen som viker ut från stäven, och det vispade vattnet bakom propellrarna. Fartyget står still i bilden, så skummet far akterut
        float skum(vec3 W, float ds, float dist){ if(abs(W.z) > 62. || W.x > 78. || W.x < -330.) return 0.; float fa = uW*5.2, f1 = vnoise(vec2(W.x*.42 + fa*.42, W.z*.75)), f2 = vnoise(vec2(W.x*1.35 + fa*1.35, W.z*2.1 + 3.)), f3 = vnoise(vec2(W.x*.11 + fa*.11, W.z*.24 + 9.)), n = f1*.55 + f2*.45, s = 0.;
          float slag = .55 + .45*sin(uW*.9 + W.x*.16 + f3*5.), bx = 72.7 - W.x;
          if(abs(W.x) < 90.) s += (1. - smoothstep(.05, .55 + 2.3*slag*f1 + 1.6*smoothstep(46., 0., bx), ds))*(.55 + .75*f2)*(.60 + .45*slag);                                    // mot sidan
          if(bx > -4. && bx < 120.){ float arm = .35*max(bx, 0.) + .5, e = abs(W.z) - arm, br = .55 + bx*.030; s += (exp(-sq(e/br)) + .35*exp(-sq((e + br*2.2)/(br*2.4))))*exp(-max(bx, 0.)/38.)*smoothstep(.24, .62, n + .22*exp(-bx/16.))*1.5*step(-.05, ds); }     // bogvågen
          float ba = -(W.x + 83.); if(ba > 0.){ float wd = 9.5 + sqrt(ba)*.95, q = abs(W.z)/wd; float kant = exp(-sq((q - .92)/.20)), mitt = exp(-sq(q*1.25)); s += (kant*.85 + mitt*.55*exp(-ba/26.))*exp(-ba/95.)*smoothstep(.30, .66, n*.72 + f3*.42)*smoothstep(0., 5., ba); }
          return sat(s); }`, vert: 'W = mix(W, vec3(p.x, 0., p.y), uPlatt*(1. - smoothstep(20., 90., dist)));',
      frag: /* glsl */`if(under(gl_FragCoord.xy) > .5) discard; float hb = halvbredd(vW.x), ds = abs(vW.z) - hb; if(hb > .05 && ds < 0.) discard;
        float kl = uKlar*exp(-dist*.0007), slapp = (1. - F)*kl; vec3 c2 = rf*F + body*(1. - F)*(1. - kl)*2.;
        // det som finns under ytan, flyttat dit vågens lutning bryter ljuset
        vec3 Nh = vec3(N.x, 0., N.z); vec2 bryt = vec2(dot(Nh, uRi), dot(Nh, uUp))*(1.5*uPix/dist)/uRes; vec4 ne = texture(uDjupet, gl_FragCoord.xy/uRes + bryt*smoothstep(.0, 1.2, ds + (1. - step(.05, hb))*2.)); c2 += slapp*(vattenfarg(refract(-V, vec3(0., 1., 0.), .75))*(1. - ne.a) + ne.rgb);
        if(uMolnPa > .5){ vec4 mo = texture(uMoln, gl_FragCoord.xy/uRes + N.xz*vec2(.045, .030)); c2 += mo.rgb*(1. - F)*.96; }
        float sk = skum(vW, ds, dist); if(sk > .003) c2 = mix(c2, (sMid*.80 + sHor*1.05 + KVALL*.40)*(.85 + .6*N.x) + stromljus(vW)*.45, sk*.80);
        vec3 hz = (skyClouds(hd, skyGrad(hd), 2) + KVALL*pow(sat(dot(normalize(hd.xz), normalize(sSun.xz))), 9.))*.86; c2 = mix(c2, hz, sat(fg)); o = vec4(max(c2, 0.), 1.); return;` } });
    Object.assign(this.sea.mat, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); this.sea.mesh.renderOrder = 200; const u = this.sea.u; u.fogDens.value = .00034; u.rough0.value = .040; u.reflC.value.set(-20, 14, 0, 46);
    this.spegel = new Mirror(4, 4);
    // ---- vattenlinjen på linsen ----
    this.linje = helskarm(/* glsl */`precision highp float; in vec2 vUv; out vec4 o; ${GLAS} uniform float uLinje;
      void main(){ if(uLens.z < .5) discard; float s = uRes.y/1080., d = under(gl_FragCoord.xy)/s; if(abs(d) > 40.) discard; float x = vUv.x*uRes.x/uRes.y;
        float tj = 1. + .7*vnoise(vec2(x*5. + uW*.2, 1.)); float ljus = exp(-sq((d + 1.6)/(1.1*tj)))*(.55 + .6*vnoise(vec2(x*14. - uW*.35, 3.))), mork = exp(-sq((d - 2.6*tj)/(2.6*tj)))*.55, dis = exp(-max(d, 0.)/11.)*step(0., d)*.16;
        vec3 h = skyGrad(vec3(uFw.x, .05, uFw.z)); o = vec4(h*ljus*.95 + uVatten*dis*2.4, clamp(mork + dis*.3 + ljus*.25, 0., 1.))*uLinje; }`, { ...U, uLinje: V(1) }, 500);
    this.mesh = [this.fond, this.undre, this.sea.mesh, this.linje];
  }
  dispose() { this.halv.dispose(); this.djup.dispose(); this.spegel.rt.dispose(); this.mesh.forEach((m) => { m.material.dispose(); m.geometry.dispose(); }); this.sim.c.forEach((c) => { c.h0.dispose(); c.wv.dispose(); c.out.dispose(); }); this.sim.ping.dispose(); this.sim.pong.dispose(); }
}
