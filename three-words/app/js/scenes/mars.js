// "Kanalerna": Mars i ett gammalt teleskop. Raka kanaler finns så länge bilden är suddig.
// Klotet har radien 1, står i origo och ligger mitt i bild med radie 0,36 av bildhöjden från första till sista bilden.
import * as THREE from 'three';
import { POST, Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { aim } from '../engine/rig.js';
import { clamp, lerp, ramp, ramp5, bump, smooth, fbm1 } from '../engine/math.js';
import { Teleskop } from './mars-teleskop.js';
import { Sond } from './mars-sond.js';
import { klocka, backa, texter } from './mars-falskt.js';
import { bakeMars, dirOf, ARCS, NODES, GLOBE_VS, GLOBE_FS } from './mars-klot.js';

const FRAMIFRAN = new THREE.Vector3(-0.25, 0.25, 1).normalize(), V = (v) => ({ value: v }), RAD = Math.PI / 180, FOV = 20, DIST = Math.sqrt(1 + 1 / (0.72 * Math.tan((FOV * RAD) / 2)) ** 2), LON = 27, LAT = -23, ROLL = 0.16;
// punkter: plats i den sista bilden (x åt höger, y uppåt, klotets radie = 1), ljusstyrka, och -1 om punkten ligger bakom horisonten.
// De som syns ligger vid mörka fläckar.
const N0 = [[-0.66, -0.49, 0.9], [-0.73, -0.05, 0.85], [-0.24, -0.16, 1], [0.11, -0.24, 1], [0.41, -0.34, 1], [0.80, 0.22, 0.75], [0.03, 0.66, 0.9], [0.46, 0.68, 0.7], [-0.06, 0.17, 1], [-0.41, 0.11, 0.9], [-0.84, 0.25, 0.7], [-0.46, 0.50, 0.9], [0.44, 0.36, 1], [-0.34, -0.66, 0.85], [0.08, -0.80, 0.75], [0.45, -0.66, 0.8], [-0.10, -0.48, 0.9], [0.74, -0.28, 0.8],
  [-0.62, -0.42, 0.6, -1], [-0.66, 0.36, 0.6, -1], [0.80, -0.04, 0.6, -1], [0.20, -0.78, 0.6, -1], [0.58, -0.52, 0.6, -1], [0.05, 0.10, 0.8, -1]];
// linjer: från, till, styrka. Långa raka drag som korsar varandra, solfjädrar ur samma fläck, och några som fortsätter runt horisonten
const L0 = [[2, 14, 1], [3, 16, 0.8], [13, 4, 0.9], [2, 16, 0.7], [4, 14, 0.8], [0, 16, 0.8], [3, 15, 0.9], [13, 21, 0.6], [2, 9, 0.9], [8, 4, 1], [16, 15, 0.6], [0, 18, 0.6], [1, 13, 0.9], [9, 3, 0.7], [14, 22, 0.6], [10, 8, 1], [17, 8, 0.8], [4, 22, 0.6], [12, 3, 0.8], [1, 9, 0.8], [6, 2, 0.8], [11, 12, 1], [17, 20, 0.6], [9, 11, 0.8], [5, 4, 0.7], [6, 12, 0.8], [10, 19, 0.6], [8, 12, 0.7], [11, 19, 0.6], [5, 20, 0.6], [6, 11, 0.6], [7, 12, 0.7], [1, 18, 0.5], [7, 6, 0.5], [12, 17, 0.6], [14, 21, 0.5]];

const COMP = /* glsl */`${HASH}${NOISE}
uniform sampler2D tG; uniform vec2 ctr, tanF; uniform float Rn, aspect, blur, sr, sgn, seeing, w, star, glowI, hpx, jit, con; uniform vec3 camR, camU, camF, tint;
// stjärnor: få, ojämnt spridda, tätare i ett stråk. När bilden är suddig är de också det: mjuka fläckar, och de svaga syns inte alls
vec3 stars(vec3 d){ vec3 c = vec3(0.), a = abs(d); vec2 uv; float f; if(a.x > a.y && a.x > a.z){ uv = d.yz/a.x; f = d.x > 0. ? 1. : 2.; } else if(a.y > a.z){ uv = d.xz/a.y; f = d.y > 0. ? 3. : 4.; } else { uv = d.xy/a.z; f = d.z > 0. ? 5. : 6.; }
  float band = exp(-sq((dot(d, normalize(vec3(.38,.86,.30))) + .10*gnoise3(d*7.))/.16)), cl = smoothstep(-.35,.55,gnoise3(d*11.+3.)*.7+gnoise3(d*31.)*.5), pw = 2.*tanF.y/hpx, sz = max(1., hpx/1080.);
  for(int k=0;k<3;k++){ float S = k == 0 ? 19. : k == 1 ? 47. : 118.; vec2 q = uv*S, id = floor(q); vec3 h = hash32(id + f*37. + float(k)*101.); float dens = k == 0 ? .30 : k == 1 ? .10+.42*cl*(.35+band) : .02+.62*cl*(.12+band); if(h.z > dens) continue;
    vec2 e = q-id-.12-.76*h.xy; float m = pow(hash12(id+f*11.+float(k)*7.), k == 0 ? 7. : 5.)*(k == 0 ? 4.2 : k == 1 ? .75 : .30) + (k == 0 ? .06 : .025), r = length(e)/S/pw/sz, T = hash12(id*1.7+f);
    float b = exp(-r*r*1.25) + (k == 0 ? .035*exp(-r*.85)*smoothstep(.8,3.,m) : 0.); if(sr > .3){ float R = k == 0 ? sr : min(sr, 6.5), q2 = sq(r/R); b = mix(b, k == 2 ? 0. : exp(-q2*q2*1.3 - q2*.9)*(k == 0 ? 5. : 2.6)/(1.+1.25*R*R), smoothstep(.3,1.8,sr)); }
    c += mix(vec3(1.,.70,.46), vec3(.64,.79,1.), smoothstep(.20,.80,T))*m*b; }
  return c + vec3(.30,.34,.42)*.0055*band*(.35+cl); }
void main(){ vec2 p = (vUv-ctr)*vec2(aspect,1.)/Rn, k = Rn/vec2(aspect,1.); float r = length(p), al = 0.; vec3 col = vec3(0.);
  if(r < 1.45){ vec2 ds = vec2(0.);
    // luften ovanför teleskopet: bilden simmar, långsamt i stort och snabbt i smått
    if(seeing > .001) ds = (vec2(gnoise3(vec3(p*1.3, w*.9)), gnoise3(vec3(p*1.3+9., w*.9)))*.016 + vec2(gnoise3(vec3(p*3.4+3., w*2.3)), gnoise3(vec3(p*3.4+19., w*2.3)))*.0085 + vec2(gnoise3(vec3(p*8.+5., w*4.1)), gnoise3(vec3(p*8.+29., w*4.1)))*.0032)*seeing;
    vec2 uv = ctr + (p+ds)*k;
    if(blur < .0012){ vec4 g = textureLod(tG, uv, .30); col = g.rgb; al = g.a; }
    else { vec3 s = vec3(0.), tw = vec3(0.); float sa = 0., lod = max(0., log2(blur*Rn*hpx*1.25/(1.02*sqrt(float(TAPS))))); for(int i=0;i<TAPS;i++){ float rr = sqrt((float(i)+.5)/float(TAPS)), an = jit*2. + (float(i)+.5)*2.39996323; vec4 g = textureLod(tG, uv + vec2(cos(an),sin(an))*rr*1.07*blur*k, lod);
        vec3 wt = (.72+.5*rr*rr)*(1.-smoothstep(vec3(-.10), vec3(.02), rr - vec3(1., .945, .945-.055*sgn)*mix(vec3(1.), vec3(.93,1.,1.06), step(sgn,0.)))); s += g.rgb*wt; tw += wt; sa += g.a*wt.g; } col = s/tw; al = sa/tw.g; } }
  // kontrasten läggs mest på ljusheten: per färgkanal blir ockran mättad som en basketboll
  col = max(col, 0.); { float l = max(dot(col, vec3(.35,.50,.15)), 1e-4); col = mix(pow(col/.24, vec3(con))*.24, col*pow(l/.24, con-1.), .8)*tint; }
  float h = max(r-1., 0.); col += vec3(.50,.22,.10)*glowI*(exp(-h*5.)*.6 + exp(-h*1.6)*.4)*(1.-al*.9);
  if(star > .001 && al < .995) col += stars(normalize(camF + camR*(vUv.x*2.-1.)*tanF.x + camU*(vUv.y*2.-1.)*tanF.y))*star*(1.-al);
  o = vec4(col, 1.); }`;

const ADD = { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide, glslVersion: THREE.GLSL3 };
const LINE_VS = /* glsl */`precision highp float; in vec3 position; in float iI; uniform vec4 arcA[${ARCS}], arcB[${ARCS}]; uniform mat4 VP; uniform mat3 rotLi; uniform vec3 C, sun; uniform vec2 res; uniform float lift, halfW; out float vU, vX, vE, vP, vB, vVis, vMu; flat out float vL, vI;
vec3 sl(vec3 a, vec3 b, float u){ float L = acos(clamp(dot(a,b),-1.,1.)); return (a*sin(L*(1.-u)) + b*sin(L*u))/sin(L); }
void main(){ int i = int(iI+.5); vec3 a = arcA[i].xyz, b = arcB[i].xyz; float u = position.x, rad = 1.+lift; vec3 p = rotLi*(sl(a,b,u)*rad), q = rotLi*(sl(a,b,u+.01)*rad); vec4 c = VP*vec4(p,1.), d = VP*vec4(q,1.); vec2 t = normalize((d.xy/d.w-c.xy/c.w)*res), n = vec2(-t.y,t.x);
  c.xy += (n*position.y + t*position.z)*halfW/res*2.*c.w; gl_Position = c; vU = u; vX = position.y*halfW; vE = position.z*halfW; vP = arcA[i].w; vB = arcB[i].w; vI = iI; vMu = dot(normalize(p),sun);
  vec3 v = p-C; float l = length(v); v /= l; float tc = dot(-C,v), d2 = dot(C,C)-tc*tc; vL = acos(clamp(dot(a,b),-1.,1.)); float fc = dot(normalize(p),-v); vVis = (tc < l && d2 < 1. ? 0. : 1.)*mix(smoothstep(-.02,.16,fc), smoothstep(-.11,.13,fc), clamp(lift*20.,0.,1.)); }`;
const LINE_FS = /* glsl */`precision highp float; in float vU, vX, vE, vP, vB, vVis, vMu; flat in float vL, vI; out vec4 o; uniform vec3 cold; uniform float coreW, I, tip, gap, natt, bly; ${HASH}${NOISE}
void main(){ if(vP <= .001) discard; float s = vU*vL, on = vP >= 1. ? 1. : vE > 0. ? 0. : 1.-smoothstep(vP-.004, vP+.0005, vU), head = vP < 1. ? exp(-max(vP-vU,0.)*26.)*step(vU,vP+.004)*tip : 0.;
  // blyerts: handen trycker olika hårt, pappret tar emot olika, och strecket är tunnast där pennan sätts an och lyfts
  float tryck = gnoise3(vec3(s*7.,vI*3.7,1.)), korn = gnoise3(vec3(s*85.,vI*5.1,vX*.30+7.))*.65 + gnoise3(vec3(s*230.,vI*2.3,vX*.55))*.55, anl = smoothstep(0.,.09,min(vU,1.-vU)*vL);
  float w = coreW*mix(1., (.96+.55*tryck)*mix(.72,1.,anl), bly), x = length(vec2(vX - bly*coreW*.75*gnoise3(vec3(s*11.,vI*1.9,4.)),vE))/w;
  // linjen ligger i samma ljus som marken under den: full i dagen, nästan borta på nattsidan
  float dag = mix(1., .045+.955*smoothstep(-.10,.62,vMu), natt), pr = mix(1., clamp(.86+.95*tryck+.85*korn, .16, 1.5), bly);
  float k = (on*vB*I*pr*dag + head*1.5*mix(.08, 1., dag))*vVis, c = exp(-x*x*.9); k *= mix(1., smoothstep(.012,.050, min(vU,1.-vU)*vL), gap); if(k < .002) discard; o = vec4(cold*(c + .05*exp(-x*.62))*k, min(c*k*.9, 1.)); }`;
const PT_VS = /* glsl */`precision highp float; in vec2 position; in vec4 iP; uniform mat4 VP; uniform mat3 rotLi; uniform vec3 C; uniform vec2 res, hot; uniform float size; out vec2 vQ; out float vB;
void main(){ vec3 p = rotLi*(iP.xyz*1.004); float id = float(gl_InstanceID), h = max(1.-min(abs(id-hot.x),1.), 1.-min(abs(id-hot.y),1.)); vec4 c = VP*vec4(p,1.); c.xy += position*size*(.55+.45*iP.w)*(1.+.7*h)*7./res*2.*c.w; gl_Position = c; vQ = position*7.; vB = iP.w*(1.+1.2*h)*smoothstep(.0,.22,dot(normalize(p),normalize(C-p))); }`;
const PT_FS = /* glsl */`precision highp float; in vec2 vQ; in float vB; out vec4 o; uniform vec3 warm; uniform float I; void main(){ float r = length(vQ), c = (exp(-r*r*1.35)*3.6 + .15*exp(-r*1.05))*(1.-smoothstep(5.5,7.,r)); o = vec4(mix(warm, vec3(1.,.80,.54), exp(-r*r*2.8))*c*I*vB, 0.); }`;

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; };
const m3 = () => V(new THREE.Matrix3()), v2 = (...a) => V(new THREE.Vector2(...a)), v3 = (...a) => V(new THREE.Vector3(...a)), v4s = (n) => V(Array.from({ length: n }, () => new THREE.Vector4()));

export default class Mars {
  constructor(ctx, mod) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(FOV, 1.78, 0.02, 60); this.post = { ...POST }; }
  async load() {
    const { ctx } = this, r = ctx.r, q = ctx.q.name, pick = (u, h, m, l) => ({ ultra: u, high: h, med: m, low: l }[q]), t0 = performance.now();
    this.eftertexter = await ctx.json('credits'); this.mars = bakeMars(r, { N: pick(1536, 1024, 640, 512), count: pick(14000, 10000, 6000, 5000), minKm: pick(14, 17, 24, 28) });
    const U = this.U = { C: v3(), camR: v3(), camU: v3(), camF: v3(), tanF: v2(), rot: m3(), rotL: m3(), rotLi: m3(), VP: V(new THREE.Matrix4()), res: v2(), arcA: v4s(ARCS), arcB: v4s(ARCS), arcN: V(0), node: v4s(NODES), nodeN: V(0), lift: V(0), warm: v3(1, 0.62, 0.28), cold: v3(0.56, 0.78, 1), t: V(0) };
    const end = this.spin(LON, LAT, ROLL, new THREE.Matrix3()), d = new THREE.Vector3();
    this.nodes = N0.map(([x, y, l, s = 1]) => { d.set(x, y, s * Math.sqrt(1 - x * x - y * y)).applyMatrix3(end).normalize(); return [d.x, d.y, d.z, l]; }); this.nodes.forEach((n, i) => U.node.value[i].set(...n)); U.nodeN.value = this.nodes.length;
    // småpunkter i kratrar som syns i den sista bilden: också uppmätta, men utan linjer
    const endI = end.clone().transpose(), taken = N0.filter((n) => !n[3]).map(([x, y]) => [x, y]), small = [];
    for (const [lon, lat, D] of [...this.mars.craters].sort((a, b) => b[2] - a[2])) { d.set(...dirOf(lon, lat)).applyMatrix3(endI); if (d.z < 0.25 || small.length > 54 || taken.some(([x, y]) => Math.hypot(x - d.x, y - d.y) < 0.105)) continue; taken.push([d.x, d.y]); small.push([...dirOf(lon, lat), 0.10 + 0.16 * ((D * 7.3) % 1)]); }
    // klotet ritas till en egen yta, som sedan ses genom okularet
    const S = this.S = { tH: V(this.mars.height), tN: V(this.mars.slope), tA: V(this.mars.color), box: V(new THREE.Vector4(0, 0, 1, 1)), sun: v3(-0.6, 0.45, 0.66), sunI: V(1), relief: V(3), pxA: V(0.001), canal: V(0), pool: V(0), dim: V(1), shade: V(1), limb: V(0), night: V(0), air: V(1), steps: V(pick(26, 16, 10, 0)) };
    for (const k of ['C', 'camR', 'camU', 'camF', 'tanF', 'rot', 'rotL', 'arcA', 'arcB', 'arcN', 'node', 'nodeN', 'lift', 'warm', 't']) S[k] = U[k];
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); gg.setIndex([0, 1, 2, 0, 2, 3]); gg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const gm = new THREE.Mesh(gg, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GLOBE_VS, fragmentShader: GLOBE_FS, uniforms: S, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); gm.frustumCulled = false; this.gScene = new THREE.Scene(); this.gScene.add(gm);
    this.G = hdrTarget(4, 4, { mips: true, min: THREE.LinearMipmapLinearFilter });
    this.comp = new Pass(COMP, { tG: V(this.G.texture), ctr: v2(0.5, 0.5), tanF: U.tanF, camR: U.camR, camU: U.camU, camF: U.camF, Rn: V(0.36), aspect: V(1.78), blur: V(0), sr: V(0), sgn: V(1), seeing: V(0), w: V(0), star: V(1), glowI: V(0), hpx: V(1080), jit: V(0), con: V(1), tint: v3(1, 1, 1) }, { defines: { TAPS: pick(44, 28, 22, 16) } });
    // linjerna: band med rundade ändar längs storcirklar
    const seg = 48, lp = [0, -1, -1, 0, 1, -1], li = []; for (let i = 0; i <= seg; i++) lp.push(i / seg, -1, 0, i / seg, 1, 0); lp.push(1, -1, 1, 1, 1, 1); for (let i = 0; i < seg + 2; i++) { const a = i * 2; li.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const lg = this.lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 3)); lg.setIndex(li); lg.setAttribute('iI', new THREE.InstancedBufferAttribute(new Float32Array(ARCS).map((_, i) => i), 1)); lg.instanceCount = ARCS; lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
    this.lu = { arcA: U.arcA, arcB: U.arcB, VP: U.VP, rotLi: U.rotLi, C: U.C, res: U.res, lift: U.lift, cold: U.cold, sun: this.S.sun, natt: V(1), bly: V(1), halfW: V(8), coreW: V(1.2), I: V(1), tip: V(1), gap: V(0) };
    this.lines = new THREE.Mesh(lg, new THREE.RawShaderMaterial({ ...ADD, vertexShader: LINE_VS, fragmentShader: LINE_FS, uniforms: this.lu }));
    const pg = quad(), all = [...this.nodes, ...small]; pg.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(all.flat()), 4)); pg.instanceCount = all.length;
    this.pu = { VP: U.VP, rotLi: m3(), C: U.C, res: U.res, warm: U.warm, size: V(2.4), I: V(1), hot: v2(-9, -9) }; this.pts = new THREE.Mesh(pg, new THREE.RawShaderMaterial({ ...ADD, vertexShader: PT_VS, fragmentShader: PT_FS, uniforms: this.pu }));
    this.lines.frustumCulled = this.pts.frustumCulled = false; this.pts.renderOrder = 2; this.tel = new Teleskop(ctx); this.probe = new Sond(); this.scene.add(this.lines, this.pts, this.tel.group, this.probe.mesh);
    this.tap = (e) => { const P = ctx.pointer; if (P) { P.x = e.clientX / innerWidth; P.y = e.clientY / innerHeight; P.on = true; } }; addEventListener('pointerdown', this.tap, true); // på pekskärm finns ingen svävande pekare: spara var fingret landade
    r.getContext().finish(); this.loadMs = performance.now() - t0;
  }

  // klotets vridning: värld -> klot. Söder är uppåt, som i ett astronomiskt teleskop
  spin(lon, lat, roll, out) { const c = new THREE.Vector3(...dirOf(lon, lat)), n = new THREE.Vector3(0, 1, 0).addScaledVector(c, -c.y).normalize().negate(), x = new THREE.Vector3().crossVectors(n, c), a = Math.cos(roll), b = Math.sin(roll), X = x.clone().multiplyScalar(a).addScaledVector(n, b), Y = n.clone().multiplyScalar(a).addScaledVector(x, -b); return out.set(X.x, Y.x, c.x, X.y, Y.y, c.y, X.z, Y.z, c.z); }

  update(t, w, f) {
    const { ctx, U, S } = this, e = f.ev, len = f.len, cam = this.camera, T = (k, d) => ctx.user['m_' + k] ?? d, c = this.comp.u, h = ctx.core.h, px = h / 1080; cam.aspect = ctx.core.aspect; U.t.value = f.jit || 0; { const tp = t - e.probe; cam.near = !f.explore && tp >= 0 && tp < 4.6 ? Math.min(3, 0.54 * Math.exp(0.7 * tp)) : 0.02; } // närplanet följer sonden, annars räcker djupet inte till hennes tunna plåtar
    // det falska slutet (tagningen 'tillbaka.vila'): klotet backar bort och blir punkten efter titeln
    const Q = f.falskt && !f.explore ? { u: klocka(f.real, f.falskt) } : null; let bx = .5, by = .5; aim(cam, { p: [0, 0, DIST], l: [0, 0, 0], f: FOV, r: 0 }, { orbit: f.orbit, hand: 0 });
    if (Q) { const th = Math.tan((cam.fov * RAD) / 2); Object.assign(Q, backa(this, Q.u, 1 / Math.sqrt(DIST * DIST - 1) / th / 2)); bx = Q.x; by = Q.y; const z = Math.sqrt(1 + 1 / (2 * th * Q.rad) ** 2), dx = -(2 * bx - 1) * th * cam.aspect * z, dy = -(1 - 2 * by) * th * z; aim(cam, { p: [dx, dy, z], l: [dx, dy, 0], f: FOV, r: 0 }, { hand: 0 }); }
    const th = Math.tan((cam.fov * RAD) / 2), m = cam.matrixWorld.elements, D = Q ? cam.position.z : cam.position.length(), rad = 1 / Math.sqrt(D * D - 1) / th / 2; c.ctr.value.set(bx, 1 - by); U.tanF.value.set(th * cam.aspect, th); U.C.value.copy(cam.position); U.camR.value.set(m[0], m[1], m[2]); U.camU.value.set(m[4], m[5], m[6]); U.camF.value.set(-m[8], -m[9], -m[10]); U.VP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.res.value.set(ctx.core.w, h);
    S.box.value.set(2 * bx - 1, 1 - 2 * by, (rad * 2.3) / cam.aspect, rad * 2.3); S.pxA.value = (2 * th) / h / 1.25; c.Rn.value = rad; c.aspect.value = cam.aspect; c.hpx.value = h; c.w.value = w; c.jit.value = f.jit || 0; S.relief.value = T('relief', 4.5);
    this.lu.halfW.value = 9 * Math.max(px, 0.75); this.lu.coreW.value = T('lw', 0.80) * Math.max(px, 0.85); this.pu.size.value = 2.2 * Math.max(px, 0.75); this.pu.hot.value.set(-9, -9);

    // ---- vridning: lugn och jämn, bromsar mjukt till stilla före sista bilden ----
    const v0 = 0.62, br = len - 0.35 - e.drawn, slow = (x) => { const u = clamp((x - e.drawn) / br); return x < e.drawn ? v0 * (e.drawn - x + br / 2) : v0 * br * (0.5 - u + u ** 3 - u ** 4 / 2); };
    const lon = (x) => LON + slow(x) + 7 * (1 - ramp5(x, e.none - 0.1, e.points + 1.9)); this.spin(lon(t), LAT, ROLL, U.rot.value); this.pu.rotLi.value.copy(U.rot.value).transpose();
    // när skärpan har kommit släpper linjerna ytan: planeten vrider sig vidare under dem. Sista gången ligger de åter mellan punkterna
    const loose = t > e.none && t < e.drawn - 0.1, x1 = Math.min(1, t - e.none); this.spin(loose ? lon(e.none) - v0 * (x1 - (x1 * x1) / 2) : lon(t), LAT, ROLL, U.rotL.value); U.rotLi.value.copy(U.rotL.value).transpose();
    if (f.explore) return this.utforska(w, f);

    // ---- ljus och skärpa ----
    const sharp = ramp(t, e.focus, e.none - 0.1), late = ramp(t, e.focus, e.none), az = lerp(0.60, T('az', 1.08), ramp(t, 9.5, e.none)), tf = t - e.focus; S.sun.value.set(-Math.sin(az) * 0.83, Math.sin(az) * 0.56, Math.cos(az)).normalize();
    const hunt = Math.abs(Math.exp(-1.9 * tf) * Math.cos(4.1 * tf)) * (1 - ramp(t, e.focus + 1.2, e.none)), seen = lerp(0.17, 0.056, ramp(t, 0.1, 1.7)) * (1 + 0.24 * fbm1(w * 0.7, 5));
    c.blur.value = T('blur', tf < 0 ? seen : 0.064 * hunt); c.sgn.value = tf < 0 ? 1 : Math.sign(Math.cos(4.1 * tf)) || 1; c.seeing.value = T('see', 1 - sharp); c.star.value = T('star', ramp(t, e.lines - 0.6, e.lines + 1.6)); c.glowI.value = 0.040 * (1 - ramp(t, 7, 10));
    const dn = ramp(t, e.points - 0.1, e.points + 1.7); S.sunI.value = T('sunI', lerp(lerp(0.62, 0.82, ramp(t, e.probe - 0.6, e.none)), 0.92, dn)); S.air.value = lerp(0.30, 1, late); S.limb.value = 1 - late; c.con.value = lerp(1.3, T('con', lerp(1.18, 1, dn)), late); { const g = 1 - ramp(t, e.focus, e.none - 0.4); c.tint.value.set(1 - 0.12 * g, 1 - 0.20 * g, 1 - 0.24 * g); } S.canal.value = T('canal', 1 - sharp);

    // ---- linjerna: en osynlig penna, först ett streck i taget, sedan allt fortare ----
    const nL = L0.length, again = t >= e.drawn - 0.06, hov = again ? 1 : 1 - ramp(t, e.points - 1.5, e.points - 0.05); // strecken är borta innan punkterna tänds: då finns bara det uppmätta
    U.arcN.value = nL; this.lg.instanceCount = nL;
    L0.forEach(([i, j, s], n) => { const a = this.nodes[i], b = this.nodes[j], t0 = again ? e.drawn - 0.05 + 0.75 * ((n * 0.618) % 1) : e.lines + 4.2 * (1 - Math.pow(1 - n / nL, 1.5)); U.arcA.value[n].set(a[0], a[1], a[2], ramp(t, t0, t0 + (again ? 0.55 : 0.8))); U.arcB.value[n].set(b[0], b[1], b[2], s * (1 + (again ? 0.8 * bump(t, t0, t0 + 0.3, t0 + 0.4, t0 + 1.6) : 0))); });
    this.lu.I.value = T('li', 0.62) * hov; this.lu.natt.value = T('natt', again ? 0.45 : 1); this.lu.bly.value = T('bly', 1); this.lu.tip.value = again ? 0.5 : 1; this.lu.gap.value = again ? 1 : 0; S.shade.value = hov; U.lift.value = T('lift', again ? 0.003 : 0.003 + 0.05 * ramp(t, e.none - 0.1, e.none + 1.3));

    // ---- punkterna: ytan tonas ned till det vi faktiskt såg ----
    S.dim.value = T('dim', lerp(1, 0.055, dn)); S.pool.value = T('pool', dn); this.pu.I.value = dn; S.night.value = 0.35 + 0.65 * dn;

    // ---- teleskopet: kameran glider in genom okularet, genom tuben och ut mot himlen ----
    const L = this.tel, go = T('c', -1.06 + 0.135 * (Math.exp(0.57 * t) - 1)), on = go < 9.6 && t < e.probe; L.group.visible = on; L.group.position.z = DIST + go;
    if (on) { const near = 1 - ramp(t, 2.4, 3.9); L.u.lamp.value = T('lamp', 1) * near; L.u.cool.value = near; L.u.spin.value = 0.62 * ramp(t, -0.4, 2.2) - 0.3; L.u.w.value = w; L.eye.refl.value = clamp((-go - 0.1) / 0.5); L.obj.refl.value = 1; L.du.on.value = ramp(t, 2.9, 4.2) * (1 - ramp(t, 6.4, 7.2)); L.du.res.value.set(ctx.core.w, h); L.u.pxk.value = (2 * th) / h; L.du.hpx.value = h; L.u.field.value.set(0.95, 0.44, 0.20).multiplyScalar(ramp(t, 2.0, 4)); }

    // ---- Mariner 4: kommer bakifrån, stor i förgrunden, förbi klotets rand och in bakom den ----
    const P = this.probe, tp = t - e.probe, pv = tp > -0.9 && tp < 4.6; P.mesh.visible = pv; if (pv) this.sond(P, tp, S.sun.value);

    // ---- text: i mörkret till vänster om klotet ----
    if (!f.rewind) { const nar = cam.aspect < 1, put = (k, tx, a) => ctx.overlay.put('mars.' + k, { text: tx, cls: 'cap', x: nar ? 0.06 : 0.058, y: nar ? 0.20 : 0.47, a, ax: '0%', ay: '-50%' }); put('s', 'Schiaparelli, 1877', bump(t, e.lines + 0.8, e.lines + 1.6, e.probe - 1.1, e.probe - 0.4)); put('m', 'Mariner 4, 1965', bump(t, e.probe + 0.5, e.probe + 1.3, e.none + 0.9, e.none + 1.7)); }
    const rack = ramp(t, 0.15, 1.8), zr = 1.09 - (go + 1), foc = 1 / lerp(1 / Math.max(0.2, zr), 1 / 60, rack);
    this.post = { ...POST, exposure: T('ex', 1.55), bloom: 0.09, vignette: 0.2, saturation: 1.05, ca: 0.1, dof: on ? T('dof', 0.9) * (1 - ramp(t, 6.0, 7.0)) : pv && tp < 2 ? 0.30 : 0, focus: foc, dofMax: 1.1 };
    if (Q) { const p = Q.p, bort = 1 - ramp(p, 0.04, 0.42), dag = ramp(p, 0.30, 0.85); this.lu.I.value *= bort; this.pu.I.value *= 1 - ramp(p, 0.15, 0.55); S.pool.value = dn * bort; S.dim.value = lerp(S.dim.value, 1, dag); S.night.value = lerp(S.night.value, 0.35, dag); S.sunI.value = lerp(S.sunI.value, 1.9, dag); S.sun.value.lerp(FRAMIFRAN, dag * 0.75).normalize(); c.glowI.value = 0.16 * ramp(p, 0.8, 1); c.star.value *= lerp(1, 0.38, ramp(p, 0.6, 1)); /* så att ingen stjärna ser ut som ett skiljetecken */ texter(this, Q.u, Q, f.real, f.falskt); }
  }

  // sondens bana i bildhöjder från mitten, avståndet växer jämnt i ögat. Farkosten vrider sig sakta: solblänket far en gång över panelerna, cell för cell
  sond(P, tp, sun) {
    const K = [[-0.9, 1.75, 0.10], [-0.35, 1.20, 0.13], [0.15, 0.84, 0.16], [0.65, 0.585, 0.19], [1.2, 0.425, 0.215], [1.9, 0.338, 0.232], [2.8, 0.292, 0.236], [4.6, 0.250, 0.220]]; let i = 0; while (i < K.length - 2 && tp > K[i + 1][0]) i++;
    const g = (j, d) => { const a = K[Math.max(0, j - 1)], b = K[Math.min(K.length - 1, j + 1)]; return (b[d] - a[d]) / (b[0] - a[0]); }, hh = K[i + 1][0] - K[i][0], u = (tp - K[i][0]) / hh, u2 = u * u, u3 = u2 * u, H = (d) => (2 * u3 - 3 * u2 + 1) * K[i][d] + (u3 - 2 * u2 + u) * hh * g(i, d) + (3 * u2 - 2 * u3) * K[i + 1][d] + (u3 - u2) * hh * g(i + 1, d);
    const z = 1.55 * Math.exp(0.70 * tp), s = 2 * Math.tan((FOV * RAD) / 2) * z; P.mesh.position.set(H(1) * s, H(2) * s, DIST - z); P.mesh.scale.setScalar(0.105);
    const view = new THREE.Vector3(0, 0, DIST).sub(P.mesh.position).normalize(), half = view.clone().add(sun).normalize(), sv = 1 + 0.62 * Math.tanh((tp - 0.95) * 0.68), y = sun.clone().lerp(half, sv).normalize(), a = new THREE.Vector3(0.62, 0.70, 0.35), x = a.addScaledVector(y, -a.dot(y)).normalize(), zz = new THREE.Vector3().crossVectors(x, y);
    P.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, zz)); P.mesh.rotateY(0.35 + 0.07 * tp); P.u.sun.value.copy(sun); P.u.I.value = (this.ctx.user.m_pI ?? 1) * lerp(0.30, 0.62, ramp(tp, 0.4, 2.0)); P.u.shine.value = 0.16;
  }

  // ---- utforskaren: vrid skärpan och rita egna linjer mellan punkterna ----
  utforska(w, f) {
    const { ctx, U, S } = this, cam = this.camera, c = this.comp.u, P = ctx.pointer || {}, usr = ctx.user, s = clamp((usr.fokus ?? 30) / 100), X = (this.ex ??= { L: [[2, 14, -9], [8, 4, -9], [10, 8, -9]], a: -1, pick: -1, down: false, clr: usr.sudda || 0, s0: s, sw: -9 });
    // ljuset följer med betraktaren, så att den sida man ser alltid har form
    const R = U.camR.value, Up = U.camU.value, F = U.camF.value; S.sun.value.set(0, 0, 0).addScaledVector(R, -0.68).addScaledVector(Up, 0.45).addScaledVector(F, -0.58).normalize();
    c.blur.value = 0.085 * Math.pow(1 - s, 1.4); c.sgn.value = 1; c.seeing.value = Math.min(1, (1 - s) * 1.4); c.star.value = 1; c.glowI.value = 0; c.con.value = lerp(1.3, 1, s); c.tint.value.set(1, lerp(0.91, 1, s), lerp(0.86, 1, s)); S.sunI.value = lerp(0.70, 1, s); S.air.value = lerp(0.35, 1, s); S.limb.value = 1 - s; S.canal.value = 1 - ramp(s, 0.35, 0.95); S.dim.value = 0.62; S.pool.value = 0.55; S.shade.value = 1; S.night.value = 1; U.lift.value = 0.003 + 0.05 * ramp(s, 0.70, 1); this.pu.I.value = 1;
    this.tel.group.visible = this.probe.mesh.visible = false; U.rotL.value.copy(U.rot.value); U.rotLi.value.copy(this.pu.rotLi.value);
    // vilken punkt pekar man på? bara den sida som syns räknas
    const W = this.nodes.map((n) => new THREE.Vector3(n[0], n[1], n[2]).applyMatrix3(this.pu.rotLi.value)); let near = -1, best = 0.040; W.forEach((p, i) => { if (p.dot(cam.position) < 1.25) return; const q = ctx.overlay.project(p, cam), r = Math.hypot((q.x - P.x) * cam.aspect, q.y - P.y); if (P.on && r < best) { best = r; near = i; } });
    const toggle = (a, b) => { const k = X.L.findIndex((l) => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a)); if (k >= 0) X.L.splice(k, 1); else if (X.L.length < ARCS - 1) { X.L.push([a, b, w]); ctx.snd?.play('pencil', { gain: 0.5, rate: 0.9 + 0.25 * ((a * 7 + b * 3) % 5) / 5 }); } };
    if (P.down && !X.down) X.a = near;
    if (!P.down && X.down) { if (X.a >= 0 && near >= 0 && near !== X.a) { toggle(X.a, near); X.pick = -1; } else if (X.a >= 0 && near === X.a) { if (X.pick >= 0 && X.pick !== near) { toggle(X.pick, near); X.pick = -1; } else X.pick = X.pick === near ? -1 : near; } else X.pick = -1; X.a = -1; }
    X.down = !!P.down; if ((usr.sudda || 0) !== X.clr) { X.clr = usr.sudda || 0; X.L.length = 0; X.pick = -1; }
    if (Math.abs(s - X.s0) > 0.10 && Math.abs(w - X.sw) > 0.7) { X.s0 = s; X.sw = w; ctx.snd?.play('focus', { gain: 0.3 }); }
    // så länge man håller i en punkt ritar man. Annars vrider man klotet. Spärren släpper av sig själv om scenen lämnas
    const hold = near >= 0 || X.a >= 0; if (hold) { usr.noOrbit = X.own = true; clearTimeout(this.noT); this.noT = setTimeout(() => { usr.noOrbit = X.own = false; }, 160); } else if (X.own) { usr.noOrbit = X.own = false; clearTimeout(this.noT); }
    const from = X.a >= 0 ? X.a : X.pick; let n = 0; const arc = (a, b, p, k) => { U.arcA.value[n].set(a[0], a[1], a[2], p); U.arcB.value[n].set(b[0], b[1], b[2], k); n++; };
    for (const [a, b, w0] of X.L) arc(this.nodes[a], this.nodes[b], w < w0 ? 1 : ramp(w, w0, w0 + 0.5), 1); // klockan börjar om när man kommer tillbaka: gamla linjer är redan ritade
    if (from >= 0 && P.on) { let b = null; if (near >= 0 && near !== from) b = this.nodes[near]; else if (near < 0) { const d = new THREE.Vector3(P.x * 2 - 1, 1 - P.y * 2, 0.5).unproject(cam).sub(cam.position).normalize(), C = cam.position, tc = -C.dot(d), q2 = C.lengthSq() - tc * tc, p = C.clone().addScaledVector(d, tc - Math.sqrt(Math.max(0, 1 - q2))).normalize().applyMatrix3(U.rot.value); b = [p.x, p.y, p.z]; } if (b) arc(this.nodes[from], b, 1, 0.55); }
    U.arcN.value = n; this.lg.instanceCount = Math.max(1, n); if (!n) U.arcA.value[0].set(1, 0, 0, 0); this.lu.I.value = 0.68; this.lu.natt.value = 0.8; this.lu.bly.value = 1; this.lu.tip.value = 1; this.lu.gap.value = 1; this.pu.hot.value.set(near, from);
    const k = X.L.length, nar = cam.aspect < 1; if (k) ctx.overlay.put('mars.x', { html: ctx.tr({ sv: `${k} ${k === 1 ? 'kanal' : 'kanaler'} på kartan.<br>Ingen på Mars.`, en: `${k} canal${k === 1 ? '' : 's'} on the map.<br>None on Mars.` }), cls: 'cap', x: nar ? 0.06 : 0.058, y: nar ? 0.20 : 0.47, a: ramp(s, 0.86, 0.98), ax: '0%', ay: '-50%' });
    this.post = { ...POST, exposure: 1.55, bloom: 0.09, vignette: 0.2, saturation: 1.05, ca: 0.1, dof: 0 };
  }

  render(rt, w, f) {
    const c = this.comp.u; c.sr.value = Math.min(14, c.blur.value * c.Rn.value * c.hpx.value * (this.ctx.user.m_sr ?? 0.5) / Math.max(1, c.hpx.value / 1080));
    const r = this.ctx.r, k = { ultra: 1.6, high: 1.25, med: 1, low: 1 }[this.ctx.q.name], W = Math.round(this.ctx.core.w * k), Hh = Math.round(this.ctx.core.h * k); if (this.G.width !== W || this.G.height !== Hh) this.G.setSize(W, Hh);
    const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.G); r.setClearColor(0, 0); r.clear(); r.render(this.gScene, this.camera);
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); this.comp.render(r, rt); r.setRenderTarget(rt); r.render(this.scene, this.camera); r.autoClear = ac;
  }
  dispose() { removeEventListener('pointerdown', this.tap, true); clearTimeout(this.noT); this.mars.dispose(); this.tel.dispose(); this.probe.dispose(); this.G.dispose(); this.comp.dispose(); for (const s of [this.scene, this.gScene]) s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }

  static explore = { mars: { at: 'd', title: { sv: 'Rita egna kanaler', en: 'Draw your own canals' }, hint: { sv: 'Dra från punkt till punkt. Vrid sedan in skärpan. Dra bredvid för att snurra på Mars.', en: 'Drag from point to point. Then bring it into focus. Drag elsewhere to turn Mars.' },
    controls: [{ key: 'fokus', type: 'range', min: 0, max: 100, step: 1, value: 30, unit: '%', label: { sv: 'Skärpa', en: 'Focus' } }, { key: 'sudda', type: 'button', label: { sv: 'Sudda linjerna', en: 'Erase the lines' } }] } };
}
