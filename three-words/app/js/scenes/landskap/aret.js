// aret: ett år som landskap. En pelare per kvart, höjden är farten.
import * as THREE from 'three';
import { POST } from '../../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth } from '../../engine/math.js';
import { rail, aim } from '../../engine/rig.js';
import { COMMON, HASH, NOISE } from '../../engine/glsl.js';
import { SKY_UNIFORMS, SKY_GLSL, setSky, SkyDome, mixSky } from '../../lib/sky.js';
import { SkyMap, floatTex, LIGHT } from './sten.js';
import { sparks, lanterns, rings, lines } from './luft.js';
import { X, Z, W, H, N, D, GF, GX, HERO, K, PZ, MAN, datum, dygnStart } from './data.js';

const CAP = (o) => (o.ctx.core.aspect < 1 ? .235 : .247);          // raden under det stora talet
export const TIMMAR = { sv: ['12', '18', '24', '06', '12'], en: ['noon', '6 pm', 'midnight', '6 am', 'noon'] };          // dygnets axel, från middag till middag
const C3 = (r, g, b, k = 1) => new THREE.Color(r * k, g * k, b * k), V = (value) => ({ value });
const AZ = 56;                                                               // solen står snett framför, till höger
export const LJUS = {
  natt:  { zen: C3(.0022, .0085, .026), mid: C3(.0065, .026, .066), hor: C3(.022, .070, .118), horSun: C3(.60, .30, .11), sun: [AZ + 8, -4], sunCol: C3(.40, .10, .03), halo: .3, stars: .9, cloud: .36, cloudLit: C3(.12, .075, .07), cloudDark: C3(.004, .014, .032), moon: 0, haze: 1 },
  forst: { zen: C3(.016, .058, .175), mid: C3(.085, .185, .34), hor: C3(.34, .42, .50), horSun: C3(1.75, .86, .34), sun: [AZ, 3], sunCol: C3(12, 3.3, .75), halo: .35, stars: 0, cloud: .46, cloudLit: C3(1.05, .50, .30), cloudDark: C3(.060, .110, .20), moon: 0, haze: 1 },
  guld:  { zen: C3(.018, .080, .26), mid: C3(.085, .225, .47), hor: C3(.34, .50, .70), horSun: C3(1.75, 1.08, .58), sun: [AZ - 6, 11], sunCol: C3(17, 9.2, 4.5), halo: .35, stars: 0, cloud: .44, cloudLit: C3(1.7, 1.12, .74), cloudDark: C3(.12, .21, .35), moon: 0, haze: 1 },
  mulet: { zen: C3(.0085, .036, .115), mid: C3(.030, .100, .220), hor: C3(.130, .235, .335), horSun: C3(1.30, .68, .29), sun: [AZ + 40, 8], sunCol: C3(9.5, 4.0, 1.45), halo: .30, stars: 0, cloud: .52, cloudLit: C3(.50, .33, .26), cloudDark: C3(.030, .070, .135), moon: 0, haze: 1 },
};

const CELLS = /* glsl */`uniform sampler2D tData, tStart, tFast; uniform float uT, uK, uGather, uLamp, uPlate, uAll, uAllK, uPick, uDay, uDag; uniform vec2 uCh; uniform vec4 uOrb;
  float grow(float u){ u = sat(u); float a = 1. - u; return 1. - a*a*a*(1. + .8*u*sin(u*9.)*.35); }
  void main(){ ivec2 id = ivec2(gl_FragCoord.xy); vec4 d = texelFetch(tData, id, 0), s = texelFetch(tStart, ivec2(id.y, 0), 0); vec2 fid = vec2(id); vec4 r = vec4(hash22(fid*1.31 + 3.3), hash22(fid*2.17 + 41.7)); float q = fid.x - ${GX}., row = fid.y - ${GF}.;
    float y0 = (r.x - .5)*.13, g = 0., h, gold = 0., wet = .9, seam = 0.;
    if(d.r < 0.) h = d.b + y0*.6; else { float u = (uT - s.r - mix(r.z*.38, q*.0165, s.g))/s.b; g = uAll > .5 ? 1. : grow(u); h = mix(y0, max(d.r*uK, 0.) + y0*.4, g); wet = mix(.9, .10, smoothstep(.6, 5., u)*g); }
    // något stort och varmt rör sig under stenen, passerar under oss, går framåt och lägger sig till en enda rad
    vec2 P = vec2(q - 47.5, -row*${PZ}) - uOrb.xy; float lum = .35 + .9*r.w; float core = exp(-dot(P*vec2(.8,1.), P*vec2(.8,1.))/(2.*uOrb.z*uOrb.z)), tail = exp(-abs(P.x)*.16)*exp(-max(P.y, 0.)/16.)*step(0., P.y);
    seam = uOrb.w*(core + tail*.10)*lum*(d.r < 0. ? .6 : 1.) + uGather*exp(-abs(row - ${HERO}.)*.45)*(30. + 8.*sin(q*.31 + uT*2.))*lum*(1. - .75*g);
    if(d.a > 0.) seam = -d.a*sat(uLamp - row*.0042)*g*1.6;
    float ix = texelFetch(tFast, id, 0).r; if(ix > 0.){ float e = uT - uCh.x - (ix - 1.)*uCh.y; gold = e > 0. ? (1. - exp(-e*22.))*(1.25 + 7.*exp(-e*3.2)) : 0.; float h0 = min(h, 21.*uK + .05); if(uAll < .5) h = e > 0. ? mix(h0, max(h, 21.*uK + .36), 1. - exp(-e*11.)) : h0; }          // toppen vilar mot glaset tills tonen kommer, då trycker den sig igenom till sin riktiga höjd
    if(uAll > .5){ gold = d.r >= uPlate - .001 && d.r > .05 ? uAllK : 0.; if(gold > 0.) h = max(h, uPlate*uK + .26); }
    if(uDay > .001 && d.r >= 0.){ float k = row*${N}. + q - uDag; if(k >= 0. && k < ${N}.) gold = max(gold, 1.7*sat(uDay*2.6 - k/${N}.)); }          // ett dygn från midnatt till midnatt
    if(uPick >= 0. && abs(fid.y*${W}. + fid.x - uPick) < .5) gold = 4.5;
    o = vec4(h, seam, gold, d.a < 0. ? 3. : wet); }`;

export class Aret {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.over = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.12, 5000); this.post = { ...POST }; }
  async load(sh) {
    const ctx = this.ctx, Y = this.Y = sh.Y, F = this.F = sh.F, L = F.L; this.sky = SKY_UNIFORMS(); this.dome = new SkyDome(this.sky); this.map = new SkyMap(this.sky); this.scene.add(this.dome.mesh); this.air = sh.air; this.sea = sh.sea;
    const fast = new Float32Array(W * H * 4); Y.fast.forEach(([r, q], i) => { fast[((r + GF) * W + q + GX) * 4] = i + 1; }); this.tFast = floatTex(fast, W, H); this.tStart = floatTex(new Float32Array(H * 4), H, 1);
    this.cells = { tData: V(sh.tData), tStart: V(this.tStart), tFast: V(this.tFast), uT: V(0), uK: V(K), uGather: V(0), uLamp: V(0), uPlate: V(21), uAll: V(0), uAllK: V(1.25), uPick: V(-1), uDay: V(0), uDag: V(0), uCh: V(new THREE.Vector2()), uOrb: V(new THREE.Vector4()) };
    const at = (r, q) => { const k = ((r + GF) * W + q + GX) * 2; return [F.P[k], F.P[k + 1]]; };
    const lp = new Float32Array(Y.lamps.length * 4); Y.lamps.forEach((l, i) => { const [x, z] = at(l.r, l.q); lp.set([x, Y.speed[l.r * N + l.q] * K + .2, z, l.w], i * 4); });
    this.lamps = sparks(L, lp, { size: 3.6 }); this.lamps.u.uLant.value = 1; this.lamps.renderOrder = 90; this.over.add(this.lamps); this.lant = lanterns(L, lp); this.scene.add(this.lant);
    this.goldAt = Y.fast.map(([r, q]) => [...at(r, q), Y.speed[r * N + q] * K]); this.halo = sparks(L, new Float32Array(29 * 4), { size: 7 }); this.halo.u.uCore.value = .001; this.over.add(this.halo); this.rings = rings(L, 29); this.over.add(this.rings);
    this.plate = this._plate(L); this.over.add(this.plate);
    this.hours = []; { const v = Float32Array.from(Y.speed).sort(); for (let k = 0; k <= 220; k++) { let a = 0, b = v.length; while (a < b) { const m = (a + b) >> 1; if (v[m] >= k / 10 - 1e-4) b = m; else a = m + 1; } this.hours.push((v.length - a - (k ? 0 : 98)) / 4); } }
  }
  _plate(L) { // glasskivan: speglar himlen ovanifrån och stenarna underifrån, släpper igenom resten. Glaset är valsat, så spegelbilden lever en aning
    const u = this.pu = { ...L, ...this.sky, tT: V(null), uA: V(0), uTr: V(.8), uJit: V(0), tRT: this.F.u.tRT };
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.NoBlending,
      vertexShader: `out vec3 vW, vN; void main(){ vW = (modelMatrix*vec4(position,1.)).xyz; vN = normal; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */`precision highp float; in vec3 vW, vN; out vec4 o; ${COMMON}${HASH}${NOISE}${LIGHT}${SKY_GLSL} uniform float uA, uJit, uTr; uniform sampler2D tRT, tT;
        void main(){ vec3 Vv = uEye - vW; float d = length(Vv); vec3 V = Vv/d; bool edge = abs(vN.y) < .5; vec3 bg = texelFetch(tT, ivec2(gl_FragCoord.xy), 0).rgb, N = vN*sign(dot(vN, V));
          if(edge){ o = vec4(mix(bg, mix(bg*.35 + skyAt(-V, 3.)*vec3(.16,.34,.30), vec3(.62,.80,1.)*1.6, .55), uA), 1.); return; }
          vec2 wv = (vec2(vnoise(vW.xz*.043), vnoise(vW.zx*.043 + 37.)) - .5)*.0014 + (vec2(vnoise(vW.xz*.23), vnoise(vW.zx*.23 + 11.)) - .5)*.0003; N = normalize(N + vec3(wv.x, 0., wv.y)); float nv = max(dot(N,V), .0015), F1 = .04 + .96*pow(1. - nv, 5.), F = 2.*F1/(1. + F1); vec3 R = reflect(-V, N), rf;
          if(vN.y*V.y < 0. || R.y < 0.){ vec4 q = trace(vW, R, 420., 60, fract(uJit + 52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))); rf = mix(skyAt(R, 3.)*.35, q.rgb, q.a); }
          else { rf = sky(normalize(vec3(R.x, max(R.y, .004), R.z)), .2); if(d < 190.){ vec4 q = trace(vW + vec3(0.,.02,0.), R, 40., 18, uJit); rf = mix(rf, q.rgb, q.a); } }
          float near = 1. - smoothstep(14., 80., d), fl = texture(tRT, vW.xz*.93).b*.55 + texture(tRT, vW.zx*2.9 + .3).b*.45, dust = smoothstep(.56, .78, fl)*near; vec3 H = normalize(uSun + V); float nh = max(H.y, 0.);
          vec3 col = bg*vec3(.92,.99,1.)*uTr*(1. - F) + rf*F + uSunC*(min(.0012/(PI*sq(nh*nh*(.0012 - 1.) + 1.))*.25, 40.)*(.04 + F)*.35 + .05/(PI*sq(nh*nh*(.05 - 1.) + 1.))*.006 + dust*.0016) + dust*.05*skyAt(vec3(0,1,0), 5.);
          col += uGlow*glowAt(vW)*(.007 + .05*dust);                                                                        // guldet lyser upp dammet på skivan
          o = vec4(mix(bg, max(col, 0.), uA), 1.); }` });
    const bx = N / 2 + 2.5, bz = D * PZ / 2 + 2.5, c = [[-bx, -bz], [bx, -bz], [bx, bz], [-bx, bz]]; this.rim = lines(c.map((a, i) => [[a[0], .1, a[1]], [c[(i + 1) % 4][0], .1, c[(i + 1) % 4][1]]]), { px: 1.5, far: 900 });     // kanten är ritad: en gräns från ritbordet
    const q = new THREE.Mesh(new THREE.BoxGeometry(N + 5, 0.2, D * PZ + 5), m); q.add(this.rim); q.position.set(0, 25, -D * PZ / 2); q.renderOrder = 60; q.frustumCulled = false; return q;
  }
  _starts(e) { // när varje rad börjar resa sig
    const key = [e.day, e.year, e.yearDone].join(); if (this.sk === key) return; this.sk = key; const d = this.tStart.image.data, dur = 1.25, far = e.yearDone - e.year - dur - 0.4;
    for (let j = 0; j < H; j++) { const r = j - GF; d[j * 4 + 1] = 0; d[j * 4 + 2] = dur; if (r === HERO) { d[j * 4] = e.day; d[j * 4 + 1] = 1; d[j * 4 + 2] = 1.5; } else if (r > HERO) d[j * 4] = e.year + far * Math.pow((r - HERO) / (D - 1 - HERO), 0.58); else d[j * 4] = e.year + 0.25 + (e.yearDone - e.year - dur - 0.6) * Math.pow(clamp((HERO - r) / HERO), 0.72); } this.tStart.needsUpdate = true;
  }
  _path(e, len) { const k = [e.day, e.valley, e.plane, len].join(); if (this.pk === k) return; this.pk = k; const p = (t, p, l, f, x) => ({ t, p, l, f, ...x });
    this.cam = rail([
      p(-2, [-3.4, 1.02, 16], [-2.2, .05, 10.4], 44), p(3.5, [-2.5, .98, 11.4], [-1.5, .20, 5], 44), p(e.day - 1.4, [-.9, 1.2, 6.4], [-.4, 1.6, -8], 45), p(e.day + 1.2, [0, 1.9, 3.8], [0, 6.4, -60], 47), p(e.day + 2.5, [.2, 2.9, 2.4], [.2, 6.6, -72], 47),
      p(e.year + .3, [1.4, 12, -1], [2, 5, -78], 47), p(e.year + 2.3, [5.5, 29, -5], [7.5, 0, -92], 47), p(e.yearDone, [10, 39, -13], [11.3, 5, -104], 45), p(e.valley + .8, [13.3, 30, -21], [12.4, 3, -76], 45), p(e.valley + 2.2, [16.7, 14.2, -37.2], [12.7, 3.8, -73], 48), /* över de två tornen, sedan ned mellan pelarna och inte genom dem */
      p(e.valley + 3.4, [14.6, 5.9, -46.4], [11.6, 4.6, -80], 50), p(e.valley + 4.7, [11.8, 4.1, -52], [10.8, 5.8, -86], 50), p(e.valley + 5.8, [10.4, 4.8, -56.4], [10.8, 7.4, -94], 50), p(e.valley + 7.2, [10, 13.6, -69], [12, 9.5, -118], 47),
      p(e.plane + .1, [7.6, 22, -84], [13.5, 17, -150], 45), p(e.plane + 1.2, [3.4, 29, -94], [15, 27, -172], 44), p(e.plane + 2, [.6, 33.4, -101], [16.8, 21, -182], 42), p(e.planeDown + .6, [-2.6, 35.4, -109], [18.5, 20.5, -192], 40), p(e.chimes + 2, [-4.5, 34, -119], [19.5, 22, -196], 38), p(e.hours, [-3, 31.4, -132], [20.5, 23.8, -200], 38), p(e.hours + 4.4, [5, 28.4, -154], [22.4, 25, -206], 38), p(len + 2, [10, 26.9, -172], [23, 25.2, -208], 38)]); }
  update(t, w, f) {
    const { ctx, sky, F } = this, e = f.ev, u = this.cells, L = F.L, tr = ctx.tr, O = ctx.overlay; this._starts(e); this._path(e, f.len); u.uAll.value = 0; u.uPick.value = -1; u.uDay.value = 0; const ex = f.explore ? this._explore(t, w, f) : null;
    // ljuset: före gryningen, första strålen, låg morgonsol, sedan drar det ihop sig till mulet när glaset ligger på plats
    const s1 = ramp(t, 2, e.year + 1.5), s2 = ramp(t, e.year, e.valley + 3), s3 = ramp(t, e.plane - 3, e.chimes + 2); const st = mixSky(mixSky(mixSky(LJUS.natt, LJUS.forst, s1), LJUS.guld, s2), LJUS.mulet, s3); setSky(sky, st, w);
    L.uSun.value.copy(sky.sSun.value).normalize(); L.uSunC.value.copy(st.sunCol).multiplyScalar(1.05 * smooth(clamp((st.sun[1] + 1) / 5))); { const d0 = f.explore ? 0 : bump(t, e.valley + .8, e.valley + 3, e.plane - 2, e.plane + .2); L.uSunC.value.multiplyScalar(1 + .55 * d0); } L.uTop.value = 21.5 * K + .6; L.uRow.value = t < e.year + 1.5 ? -(HERO + .25) * PZ : 1e9; const dal = f.explore ? 0 : bump(t, e.valley + .8, e.valley + 3, e.plane - 2, e.plane + .2); L.uAmb.value = lerp(1.9, 1.75, s1) * lerp(1, .84, dal);           // nere i dalen: djupare skymning, lyktorna bär ljuset
    const kam = f.explore ? this._utsikt(this.cam(t)) : this.cam(t); this.camera.aspect = ctx.core.aspect; aim(this.camera, kam, { orbit: f.orbit, hand: lerp(.012, .05, ramp(t, e.day, e.year)), w, floor: 1, aspectFit: lerp(1.75, 2.9, smooth(bump(t, e.day - 4, e.day + .8, e.year - .1, e.year + 2.4))) });          // på högkant: hela dygnet ska få plats på bredden
    if (f.explore) this._ovan(this.camera, kam.l);
    // cellerna
    const t1 = f.seg.a.t1 - .9, go = clamp((t + 1.5) / (t1 + 1.5)); u.uT.value = t; u.uOrb.value.set(lerp(3.5, 0, go), lerp(22, Z(HERO), Math.pow(go, 1.15)), lerp(4.2, 7, go), lerp(.7, 4.6, ramp(t, 0, 4)) * (1 - ramp(t, t1 - .3, t1 + .6)));
    u.uGather.value = ramp(t, t1 - .8, e.day - .1) * (1 - ramp(t, e.day + 1, e.day + 3)); u.uLamp.value = 2.4 * clamp((t - e.valley + 1.2) / 3.6); u.uCh.value.set(e.chimes, (e.chimesEnd - e.chimes) / 28);
    F.u.uWet.value = lerp(.95, .30, ramp(t, e.year + 1, e.valley + 2)); F.u.uPud.value = 1 - ramp(t, e.year, e.year + 4); F.u.uTime.value = w;
    this.lamps.u.uTime.value = this.lant.u.uTime.value = w; this.lamps.u.uK.value = lerp(1, .7, s3); this.lamps.u.uOn.value = u.uLamp.value; this.lamps.visible = u.uLamp.value > .002; this.lant.visible = this.lamps.visible && t < e.plane + 1;
    const a = this.air.u; a.uTime.value = w * .55; a.uFog.value.set(lerp(.028, .17, ramp(t, e.yearDone - 1, e.valley + 2)) * lerp(1, .5, ramp(t, e.plane, e.plane + 2)), 2.2, .2, 1); a.uHaze.value.set(lerp(lerp(.0028, .0018, s2), .0008, s3), 22, 460, .66); a.uSunK.value = lerp(lerp(.5, .34, s2), .13, dal); a.uHazeC.value.setRGB(lerp(1, .80, s2), lerp(1, .95, s2), lerp(1, 1.15, s2)).multiplyScalar(lerp(1, .62, dal)); a.uGlowK.value = lerp(1, 3.4, dal); this.sea.u.uRf.value = lerp(1, .55, s2); a.uFogBox.value.set(-56, -900, 56, 60); a.uFogUt.value = lerp(.45, .10, ramp(t, e.year, e.yearDone));
    // skivan kommer uppifrån, passerar oss och lägger sig till rätta
    const y = 21 * K + .13 + 260 * Math.pow(1 - clamp((t - e.plane) / (e.planeDown - e.plane)), 3.2); this.plate.position.y = y - .1; this.plate.visible = t > e.plane - .05; this.pu.uA.value = ramp(t, e.plane - .05, e.plane + .4) * ramp(this.camera.position.y - y, -3, 5); /* underifrån vore den en kantig fläck på himlen, så den syns först när den har passerat oss */ this.rim.u.uK.value = .8 * this.pu.uA.value; this.rim.u.uRes.value.set(ctx.core.w, ctx.core.h); this.pu.uTr.value = lerp(lerp(.86, .62, ramp(t, e.planeDown, e.chimes + 2)), .10, ramp(t, e.hours + 1, f.len + .5)); this.lamps.u.uGlass.value = this.plate.visible ? y : 1e4;
    const ha = this.halo.a.array, ra = this.rings.a.array; let any = false; this.goldAt.forEach(([x, z, h], i) => { const q = t - e.chimes - (i * (e.chimesEnd - e.chimes)) / 28, k = q > 0 ? (1 - Math.exp(-q * 22)) * (.55 + 1.5 * Math.exp(-q * 3)) : 0; ha.set([x, h + .25, z, k], i * 4); ra.set([x, y + .02, z, Math.max(q, 0)], i * 4); any ||= q > 0; }); this.halo.a.needsUpdate = this.rings.a.needsUpdate = true; this.halo.visible = this.rings.visible = any; this.halo.u.uK.value = 1.15; this.rings.u.uK.value = 1.1;
    if (ex) this._skiva(ex); const settled = t > e.yearDone + 6.5, gp = t < e.chimes ? 0 : t > e.chimesEnd + 3 ? 1 : t; this.key = settled ? [u.uLamp.value.toFixed(3), gp, u.uAll.value, u.uAllK.value.toFixed(3), u.uPlate.value.toFixed(3), u.uPick.value, u.uDay.value.toFixed(3), u.uDag.value].join() : undefined;
    const P = this.post; P.exposure = lerp(lerp(1.5, .82, ramp(t, 3, e.year + 2)), .80, s3) * lerp(1, .62, ramp(t, e.hours + 2, f.len)); P.bloom = lerp(.10, .14, s3); P.dof = t < e.day ? .9 * (1 - ramp(t, e.day - 1.5, e.day)) : 0; P.focus = 5.2; P.ca = .07; P.vignette = .30; P.contrast = lerp(1.16, 1.24, s3) + .09 * dal; P.saturation = lerp(1.10, 1.16, s3); P.grain = .018;
    if (f.rewind) return; if (ex) this._skylt(ex, O, tr); else this._text(t, e, f, O, tr);
  }
  // ---------- utforska: höj och sänk skivan, peka på en pelare, hitta en dag ----------
  _explore(t, w, f) {
    const { ctx } = this, U = ctx.user, s = (this.xs ||= { k: 21, d: 0, d0: 0, d1: 0, t0: -9, w: -9, ton: -1, pek: -1, dn: 65, r: 64, gick: 0, topp: 0 }), knop = clamp(U.knop ?? 21, 0, 22), dn = Math.round(clamp(U.dygn ?? 0, 0, 319)), dag = dn ? 1 : 0, dw = w - s.w; s.w = w; const live = dw > 0 && dw < .5;
    if (!live) { s.k = knop; s.d = s.d0 = s.d1 = dag; s.t0 = -9; s.ton = Math.round(knop / 2); } else { s.k += (knop - s.k) * (1 - Math.exp(-dw * 5)); if (Math.abs(knop - s.k) < .004) s.k = knop; if (dag !== s.d1) { s.d0 = s.d; s.d1 = dag; s.t0 = w; } s.d = lerp(s.d0, s.d1, ramp5(w, s.t0, s.t0 + 3)); }
    if (dn && dn !== s.gick) { s.dn = dn; s.topp = -1; for (let k = dygnStart(dn), i = 0; i < N; i++) if (this.Y.has[k + i]) s.topp = Math.max(s.topp, this.Y.speed[k + i]); if (live && w - (s.tb || 0) > .07) { s.tb = w; const m = Math.round(Math.max(0, s.topp) / 2); ctx.snd?.bell(196 * 2 ** (Math.floor(m / 5) + [0, 2, 4, 7, 9][m % 5] / 12), { gain: .2, sec: 1 }); } } s.gick = dn;
    s.r = !live || s.d < .02 ? s.dn - 1 : s.r + (s.dn - 1 - s.r) * (1 - Math.exp(-dw * 3.5));          // kameran glider längs året när man drar
    const n = Math.round(knop / 2); if (n !== s.ton) { s.ton = n; ctx.snd?.bell(196 * 2 ** (Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5] / 12), { gain: .5 }); }
    const u = this.cells, share = this.hours[Math.round(knop * 10)] / this.hours[0]; u.uAll.value = 1; u.uPlate.value = s.k; u.uAllK.value = lerp(1.25, .16, Math.pow(clamp(share), .35)); u.uDay.value = s.d; u.uDag.value = dygnStart(s.dn); u.uLamp.value = 2.4; return { ...s, knop, dag };
  }
  _utsikt(k) { const d = this.xs.d; if (d <= 0) return k; const z = Z(this.xs.r + .5), g = { p: [9, 66, z + 58], l: [13, 5, z - 3], f: 41 }, m = (a, b) => a.map((v, i) => lerp(v, b[i], d)); return { p: m(k.p, g.p), l: m(k.l, g.l), f: lerp(k.f, g.f, d), r: 0 }; }
  _skiva(s) { const y = s.k * K + .13; this.plate.position.y = y - .1; this.plate.visible = true; this.pu.uA.value = 1; this.pu.uTr.value = .74; this.lamps.u.uGlass.value = y; const ha = this.halo.a.array; this.goldAt.forEach(([, , h], i) => { ha[i * 4 + 3] = h >= s.k * K - .01 ? .55 : 0; }); this.halo.visible = true; this.rings.visible = false; const c = this._peka(this.camera); s.cell = c; if (c >= 0) this.cells.uPick.value = ((Math.floor(c / N) + GF) * W + (c % N) + GX); }
  // publiken får vrida fritt, men kameran håller sig ovanför stenen: en kon runt varje pelare, så att höjden följer mjukt
  _ovan(cam, l) {
    const p = cam.position, S = this.Y.speed, q0 = Math.round(p.x + N / 2 - .5), r0 = Math.round(-p.z / PZ); let g = 1; for (let r = Math.max(0, r0 - 17); r <= Math.min(D - 1, r0 + 17); r++) for (let q = Math.max(0, q0 - 20); q <= Math.min(N - 1, q0 + 20); q++) { const h = S[r * N + q] * K + 2.4; if (h > g) g = Math.max(g, h - 1.4 * Math.max(0, Math.hypot(X(q) - p.x, Z(r, q) - p.z) - 1.6)); }
    if (p.y < g) { p.y = g; cam.lookAt(l[0], l[1], l[2]); cam.updateMatrixWorld(true); }
  }
  // vilken pelare pekar man på? Strålen går i steg genom landskapet på processorn, mot samma höjder som stenen har
  _peka(cam) { const { pointer: p } = this.ctx; if (!p?.on || p.x > 1 || p.y > .92) return -1; const pb = document.getElementById('panel')?.getBoundingClientRect(); if (pb?.width && p.x * innerWidth > pb.left - 6 && p.x * innerWidth < pb.right + 6 && p.y * innerHeight > pb.top - 6 && p.y * innerHeight < pb.bottom + 6) return -1; const o = cam.position, d = (this.pv ||= new THREE.Vector3()).set(p.x * 2 - 1, 1 - p.y * 2, .5).unproject(cam).sub(o).normalize(), S = this.Y.speed, P = this.F.P, top = 21.7 * K; let s = o.y > top ? (d.y < 0 ? (top - o.y) / d.y : 1e9) : 0;
    for (; s < 430; s += .16) { const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s; if (y < -.6) break; const q0 = Math.round(x + N / 2 - .5); let best = 1.6, c = -1; for (let q = q0 - 1; q <= q0 + 1; q++) { if (q < 0 || q >= N) continue; const r = Math.round(-z / PZ - .5 * ((q + GX) & 1)); if (r < 0 || r >= D) continue; const k = ((r + GF) * W + q + GX) * 2, e = Math.hypot(P[k] - x, P[k + 1] - z); if (e < best) { best = e; c = r * N + q; } } if (c >= 0 && y <= S[c] * K + .04) return this.Y.has[c] ? c : -1; } return -1; }
  _skylt(s, O, tr) {
    const { ctx } = this, h = this.hours[Math.round(s.knop * 10)], hh = Math.floor(h), mm = Math.round((h - hh) * 60), few = h < 100, tim = few ? tr({ sv: `${hh} ${hh === 1 ? 'timme' : 'timmar'}${mm ? ` och ${mm} minuter` : ''}`, en: `${hh} ${hh === 1 ? 'hour' : 'hours'}${mm ? ` and ${mm} minutes` : ''}` }) : tr({ sv: `${ctx.num(Math.round(h))} timmar`, en: `${ctx.num(Math.round(h))} hours` });
    const v = ctx.num(s.knop, s.knop % 1 ? 1 : 0), a = 1 - ramp(s.d, .1, .5), b = ramp(s.d, .6, .95), st = 'text-shadow:0 0 .22em rgba(2,8,18,.95),0 0 .6em rgba(2,8,18,.95),0 0 1.3em rgba(2,8,18,.9),0 0 2.6em rgba(2,8,18,.75)'; O.put('aret.xh', { text: h > 0 ? tim : tr({ sv: 'aldrig', en: 'never' }), cls: 'num m warm', x: .07, y: .17, ax: '0%', scale: ctx.core.aspect < 1 ? .76 : 1, style: 'transform-origin:0 50%;text-shadow:0 0 .1em rgba(2,8,18,.55),0 0 .34em rgba(2,8,18,.5),0 0 .9em rgba(2,8,18,.35)', a }); O.put('aret.xk', { text: tr({ sv: `i ${v} knop eller mer, av 319 dygn`, en: `at ${v} knots or more, out of 319 days` }), cls: 'cap', x: .073, y: CAP(this), ax: '0%', a, style: 'text-shadow:0 0 .3em rgba(2,8,18,.75),0 0 1em rgba(2,8,18,.65),0 0 2.4em rgba(2,8,18,.4)' });
    O.put('aret.xd', { text: datum(s.dn, ctx.lang), cls: 'num m warm', x: .07, y: .17, ax: '0%', a: b, style: st }); O.put('aret.xe', { text: s.topp < 0 ? tr({ sv: 'inga mätvärden', en: 'no readings' }) : tr({ sv: `toppfart ${ctx.num(s.topp, 1)} knop`, en: `top speed ${ctx.num(s.topp, 1)} knots` }), cls: 'cap', x: .073, y: CAP(this), ax: '0%', a: b, style: st });
    const c = s.cell; if (c !== this.xs.pek) { this.xs.pek = c; if (c >= 0 && s.w - (this.xs.tp || 0) > .07) { this.xs.tp = s.w; const n = Math.round(this.Y.speed[c] / 2); ctx.snd?.bell(196 * 2 ** (Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5] / 12), { gain: .16, sec: .8 }); } } if (c < 0) return;
    const r = Math.floor(c / N), q = c % N, k = ((r + GF) * W + q + GX) * 2, p = O.project([this.F.P[k], this.Y.speed[c] * K + .7, this.F.P[k + 1]], this.camera), t = new Date(this.Y.start + c * 9e5), d = t.getUTCDate(), kl = String(t.getUTCHours()).padStart(2, '0'), mi = String(t.getUTCMinutes()).padStart(2, '0'), x = clamp(p.x, .04, ctx.core.aspect > 1 ? .62 : .5), y = clamp(p.y - .012, .36, .9);
    O.put('aret.xp', { html: `${ctx.num(this.Y.speed[c], 1)}<span class="unit">${tr({ sv: 'knop', en: 'knots' })}</span>`, cls: 'num s', x, y: y - .036, ax: '0%', ay: '-100%', style: st + ';padding:.35em 2em 2.1em 1.2em;margin:2.1em 0 0 -1.2em;background:radial-gradient(closest-side,rgba(5,9,18,.46),rgba(5,9,18,.36) 45%,rgba(5,9,18,.10) 80%,rgba(5,9,18,0))' }); O.put('aret.xt', { text: tr({ sv: `${d} ${MAN.sv[t.getUTCMonth()]}, kl ${kl}.${mi}`, en: `${d} ${MAN.en[t.getUTCMonth()]}, ${kl}:${mi}` }), cls: 'cap', x, y, ax: '0%', ay: '-100%', style: st });
  }
  _text(t, e, f, O, tr) {
    const cam = this.camera, stå = this.ctx.core.aspect < 1, a = bump(t, e.day + 1.2, e.day + 1.9, e.year, e.year + .5), z = Z(HERO) + 1.6; tr(TIMMAR).forEach((s, i) => { const p = O.project([X(i * 24 - .5), -.2, z], cam); O.put('aret.ax' + i, { text: s, cls: 'num s', x: stå ? clamp(p.x, .085, .915) : p.x, y: p.y + .035, a: a * ramp(t, e.day + .9 + i * .16, e.day + 1.5 + i * .16) }); });
    O.put('aret.dygn', { text: tr({ sv: 'ett dygn, en pelare per kvart', en: 'one day, one pillar every 15 minutes' }), cls: 'cap', x: .5, y: .2, a }); O.put('aret.hojd', { text: tr({ sv: 'höjden är farten', en: 'height shows speed' }), cls: 'cap dim', x: .5, y: .245, a: a * ramp(t, e.day + 2, e.day + 2.6) * .8 });
    const nr = 1 + Math.round(318 * Math.pow(clamp((t - e.year - .3) / (e.yearDone - e.year - .3)), 1.7)); O.put('aret.n', { html: `${nr}<span class="unit">${tr(nr === 1 ? { sv: 'dygn', en: 'day' } : { sv: 'dygn', en: 'days' })}</span>`, cls: 'num', x: .07, y: .2, ax: '0%', a: bump(t, e.year + .8, e.year + 1.3, e.valley - .2, e.valley + .4) });
    const k = bump(t, e.valley + .5, e.valley + 1, e.valley + 2.1, e.valley + 2.5); [[44, 'kl 23', '11 pm'], [68, 'kl 05', '5 am']].forEach(([q, sv, en], i) => { const p = O.project([X(q) + (i ? 4 : -4), 19, Z(74)], cam); O.put('aret.kl' + i, { text: tr({ sv, en }), cls: 'num s', x: stå ? clamp(p.x, .12, .88) : p.x, y: p.y, a: k, style: 'text-shadow:0 0 .25em rgba(4,8,18,.8),0 0 .7em rgba(4,8,18,.75),0 0 1.5em rgba(4,8,18,.55)' }); });
    O.put('aret.knop', { html: `21<span class="unit">${tr({ sv: 'knop', en: 'knots' })}</span>`, cls: 'num m', x: .07, y: .18, ax: '0%', a: bump(t, e.planeDown - .5, e.planeDown + .1, e.hours - .5, e.hours - .1) });
    const h = bump(t, e.hours, e.hours + .5, f.len - .7, f.len - .1); O.put('aret.tim', { text: tr({ sv: '7 timmar och 15 minuter', en: '7 hours and 15 minutes' }), cls: 'num m warm', x: .07, y: .17, ax: '0%', scale: stå ? .76 : 1, style: 'transform-origin:0 50%', a: h }); O.put('aret.av', { text: tr({ sv: 'av 319 dygn', en: 'out of 319 days' }), cls: 'cap', x: .073, y: CAP(this), ax: '0%', a: h * ramp(t, e.hours + .8, e.hours + 1.4) });
  }
  render(rt, w, f) {
    const { ctx, F, camera: cam } = this, r = ctx.r, px = Math.tan((cam.fov * Math.PI) / 360) * 2 / ctx.core.h; F.setPass(this, () => F.setCells(CELLS, this.cells)); F.L.tSky.value = this.map.rt.texture; this.map.render(r); F.aim(cam); F.u.uJit.value = this.sea.u.uJit.value = this.pu.uJit.value = f.jit || 0; this.sea.u.uTime.value = w; this.sea.u.uPix.value = px; F.prepare(r, this.key);
    this.scene.add(F.group, this.sea); F.u.uDx.value = 0; const ac = r.autoClear; r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, cam); this.air.apply(r, rt, cam, f);
    for (const s of [this.lamps, this.halo]) { s.u.tT.value = this.air.T.texture; s.u.uPx.value = px; } this.pu.tT.value = this.air.T.texture; r.autoClear = false; r.setRenderTarget(rt); r.render(this.over, cam); r.autoClear = ac;
  }
  dispose() { this.map.dispose(); this.tFast.dispose(); this.tStart.dispose(); for (const m of [this.plate, this.rim, this.lamps, this.halo, this.lant, this.rings]) { m.geometry.dispose(); m.material.dispose(); } }
}
