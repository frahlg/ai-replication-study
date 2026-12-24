// "vatskor": 112 kolvar som kokar, en dator som letar, bensen kvar. Kolven blir en mätare: 22 procent, sedan 16.
import * as THREE from 'three';
import { clamp, ramp, ramp5, bump, lerp, smooth, outExpo, rng, hash, fbm1, TAU } from '../engine/math.js';
import { aim } from '../engine/rig.js';
import { unpack, RoundedBoxGeometry } from '../lib/studio.js';
import { flaskMat, GRID, F } from './hall-glas.js';
import { Line, noise3, flaskGeo, instanced, pucks, steam, halos, landMesh, smokeMesh, buildRig, jetMesh, signTex, glowCard, rail, wire, safeOrbit, hideBars, pull, freeArea, lens } from './hall-bygg.js';

const NF = 112, RIG = NF, WIN = 7, RZ = 7.1, WX = GRID.x0 + WIN * GRID.s; // vinnaren står längst till höger i första raden
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const flaskPos = (i) => [GRID.x0 + (i % 8) * GRID.s, GRID.y, -Math.floor(i / 8) * GRID.s];

// färger som pigment i vätska: vad som är kvar av vitt ljus efter 20 cm
const PAL = [[0.02, 0.46, 0.30], [0.01, 0.46, 0.56], [0.01, 0.24, 0.74], [0.02, 0.07, 0.78], [0.22, 0.03, 0.72], [0.62, 0.02, 0.44], [0.76, 0.02, 0.12], [0.84, 0.13, 0.03], [0.80, 0.34, 0.02], [0.26, 0.50, 0.03]];
const pal = (u) => { u = ((u % 1) + 1) % 1 * PAL.length; const i = Math.floor(u), f = smooth(u - i), a = PAL[i], b = PAL[(i + 1) % PAL.length]; return a.map((x, k) => Math.exp(lerp(Math.log(x), Math.log(b[k]), f))); };

// Datorns sökning: fyra genomgångar. Prova alla, släck de sämsta, prova resten igen, snabbare varje gång.
function searchPlan() {
  const r = rng(9), score = Float32Array.from({ length: NF }, (_, i) => { const [x, , z] = flaskPos(i); return Math.hypot((x - WX) * 0.8, z * 0.55) * 0.34 + r() * 1.0; }); score[WIN] = -9;
  const snake = (i) => { const w = Math.floor(i / 8); return w * 8 + (w % 2 ? 7 - (i % 8) : i % 8); }, path = [], plan = Array.from({ length: NF }, () => ({ test: [], off: 9 })); let alive = [...Array(NF).keys()]; const P = [[40, 0, 0.50], [13, 0.50, 0.76], [4, 0.76, 0.90], [1, 0.90, 1]];
  for (const [keep, a, b] of P) { const best = new Set([...alive].sort((x, y) => score[x] - score[y]).slice(0, keep)); alive.sort((x, y) => snake(x) - snake(y)); alive.forEach((i, k) => { const u = lerp(a, b, (k + 1) / alive.length); plan[i].test.push(u); path.push([u, i]); if (!best.has(i)) plan[i].off = u; }); alive = alive.filter((i) => best.has(i)); }
  plan.path = path; return plan;
}
// En enkel modell för utforskarläget: 22 % kring 12–14 knop, avtagande åt båda håll, inställd så att medel över årets logg blir 16 %
export const shareAt = (v) => (v < 12 ? 8.95 + 13.05 * Math.pow(Math.max(v, 0) / 12, 1.5) : v <= 14 ? 22 : 22 - (v - 14) * 0.4);

// årets dygn rinner in med 9 rader i sekunden och lugnar sig till 2,6 när rösten summerar. Sluten form, så bilden blir densamma hur man än spolar
const rolled = (x) => { const q = clamp((x - 2.5) / 6); return 9 * x - 6.4 * (6 * q * q * q * (1 - q / 2) + Math.max(0, x - 8.5)); };

export const vatskor = {
  async _loadA() {
    const { ctx, u } = this, G = this.A;
    this.st = new Float32Array(128 * 4 * 4); u.uSt.value = new THREE.DataTexture(this.st, 128, 4, THREE.RGBAFormat, THREE.FloatType); this.bub = new Float32Array(8 * 128 * 4); u.uBub.value = new THREE.DataTexture(this.bub, 8, 128, THREE.RGBAFormat, THREE.FloatType);
    // allt kolvarnas ljus tillsammans, utsmetat över salen: 20 × 24 rutor, 16,8 × 20 m. Golv, stål och tak läser det
    this.air = new Uint16Array(20 * 24 * 4); { const T = new THREE.DataTexture(this.air, 20, 24, THREE.RGBAFormat, THREE.HalfFloatType); T.minFilter = T.magFilter = THREE.LinearFilter; u.uAir.value = T; const g = (n, m, c0, c1) => Array.from({ length: n * m }, (_, k) => { const d = c0(k % n) - c1(Math.floor(k / n)); return Math.exp(-d * d / 1.7) + 0.16 * Math.exp(-d * d / 14); }); this.airX = g(8, 20, (c) => GRID.x0 + c * GRID.s, (x) => (x + 0.5) * 0.84 - 8.4); this.airZ = g(14, 24, (r) => -r * GRID.s, (z) => (z + 0.5) / 1.2 - 14); }
    const r = rng(33); this.fl = Array.from({ length: NF + 1 }, (_, i) => { const c = i % 8, rw = Math.floor(i / 8), h = 0.03 + rw * 0.052 + c * 0.060 + (r() - 0.5) * 0.20; let T = pal(h); const pale = r() < 0.16 ? 0.55 : r() * 0.18; T = T.map((x) => lerp(x, 0.85, pale));
      if (i === WIN) T = [0.80, 0.95, 0.985]; if (i === RIG) T = [0.10, 0.62, 0.66]; const g = T.map((x) => Math.pow(x, i === WIN || i === RIG ? 0.78 : 1.0)), m = Math.max(...g); return { T, glow: g.map((x) => (x / m) * (i === WIN ? 0.13 : 0.52)), boil: 0.35 + 0.65 * r(), level: F.L0 + (0.50 + 0.22 * r()) * (F.L1 - F.L0), seed: r(), del: (rw / 13) * 0.95 + Math.abs(c - 3.5) * 0.035 + r() * 0.05 }; });
    this.plan = searchPlan();
    const inst = () => ({ iPos: [3, new Float32Array(NF * 3)], iId: [1, new Float32Array(NF)] });
    const mk = (geo, mat) => { const a = inst(), g = instanced(geo, a, 0), m = new THREE.Mesh(g, mat); m.frustumCulled = false; G.add(m); return { m, g, n: 0 }; };
    this.lod = [mk(flaskGeo(this.low ? 72 : 120, 44, 14), flaskMat(u, true)), mk(flaskGeo(44, 17, 7), flaskMat(u)), mk(flaskGeo(24, 10, 4), flaskMat(u, false, true))];
    const all = inst(); for (let i = 0; i < NF; i++) { const p = flaskPos(NF - 1 - i); all.iPos[1].set([p[0], p[1], p[2]], i * 3); all.iId[1][i] = NF - 1 - i; } // bakifrån och fram: ångan blandas rätt
    this.puck = pucks(u, NF, all); this.steam = steam(u, NF, all, this.low ? { w: 0.3, h: 0.8 } : {}); this.halo = halos(u, NF, all); G.add(this.puck, this.steam, this.halo);
    // försöksuppställningen
    this.rig = buildRig(ctx, u, this.envMap); this.rig.group.position.z = RZ; G.add(this.rig.group); this.rigM = new Set(); this.rig.group.traverse((o) => { const m = o.material; if (m && m.envMap) { m.userData.e = m.envMapIntensity; this.rigM.add(m); } });
    const b = V3(this.rig.X, 0.198, RZ); this.rigP = b; this.smoke = smokeMesh(u, noise3(ctx), b); G.add(this.smoke);
    this.lHot = new THREE.PointLight(0xff7a2a, 0, 3, 2); this.lHot.position.set(this.rig.X, 0.14, RZ + 0.02); this.lLamp = new THREE.PointLight(0xffa04a, 0, 6, 2); this.lLamp.position.copy(this.rig.lamp).add(V3(0, 0, RZ)); this.lKey = new THREE.DirectionalLight(0xe6eeff, 0.5); this.lKey.position.set(-3, 6, 5); this.lSign = new THREE.PointLight(0xffd8d0, 0, 3, 2); G.add(this.lHot, this.lLamp, this.lKey, this.lSign);
    this.jet = jetMesh(u); this.jet.position.copy(this.rig.jet).add(V3(0, 0, RZ + 0.012)); G.add(this.jet); this.lampGlow = glowCard(); this.lampGlow.position.copy(this.lLamp.position); G.add(this.lampGlow);
    this.trail = new Line(15, { color: [0.55, 1.05, 1.95], width: 0.011 }); G.add(this.trail.mesh);
    // skyltarna
    this.signs = [0, 1].map((k) => { const g = new THREE.Group(), s = 0.225, tex = signTex(k), pl = new THREE.Mesh(new RoundedBoxGeometry(s, s, 0.012, 4, 0.010), new THREE.MeshPhysicalMaterial({ color: 0x1a0a0b, metalness: 0.2, roughness: 0.4, envMap: this.envMap })); pl.rotation.z = Math.PI / 4;
      const f = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.506, s * 1.506), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, uniforms: { m: { value: tex }, k: { value: 0 } }, vertexShader: 'out vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'precision highp float; in vec2 u; uniform sampler2D m; uniform float k; out vec4 o; void main(){ vec2 q = abs(u - .5); float d = q.x + q.y, px = fwidth(d); float a = smoothstep(.4695 + px, .4695, d); if(a < .002) discard; vec3 c = texture(m, u).rgb; float tube = .80 + .30*exp(-dot(q, q)*9.); o = vec4(c*(.012 + k*tube), a); }' })); f.position.z = 0.0065; g.add(pl, f);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.32, 14), new THREE.MeshPhysicalMaterial({ color: 0x14161a, metalness: 1, roughness: 0.35, envMap: this.envMap })); post.position.y = -0.16 - s * 0.68; g.add(post); g.u = f.material.uniforms; G.add(g); return g; });
    // året under golvet
    const Y = await ctx.json('year'), sp = unpack(Y.speed), d = new Uint8Array(96 * 320); for (let i = 0; i < d.length; i++) d[i] = sp[i] === 255 ? 0 : sp[i]; this.speed = sp; const t = new THREE.DataTexture(d, 96, 320, THREE.RedFormat, THREE.UnsignedByteType); t.unpackAlignment = 1; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.needsUpdate = true; u.uLand.value = t; this.land = landMesh(u, this.low ? 90 : 150); G.add(this.land);
  },

  _air() {
    const { st, airX: X, airZ: Z, air } = this, A = this._airA || (this._airA = new Float32Array(14 * 20 * 3)), h = THREE.DataUtils.toHalfFloat; A.fill(0);
    for (let i = 0; i < NF; i++) { const l = st[i * 4 + 3]; if (l < 0.004) continue; const q = 128 * 4 + i * 4, c = i % 8, o = Math.floor(i / 8) * 60; for (let x = 0; x < 20; x++) { const k = X[x * 8 + c] * l; A[o + x * 3] += st[q] * k; A[o + x * 3 + 1] += st[q + 1] * k; A[o + x * 3 + 2] += st[q + 2] * k; } }
    for (let z = 0; z < 24; z++) for (let x = 0; x < 20; x++) { let a = 0, b = 0, c = 0; for (let r = 0; r < 14; r++) { const k = Z[z * 14 + r], o = r * 60 + x * 3; a += A[o] * k; b += A[o + 1] * k; c += A[o + 2] * k; } const o = (z * 20 + x) * 4; air[o] = h(a); air[o + 1] = h(b); air[o + 2] = h(c); }
    this.u.uAir.value.needsUpdate = true;
  },
  // bubblor: läget räknas ur världens tid, varje varv börjar på en ny plats
  _bubble(out, o, k, seed, time, boil, L, big) {
    const h = hash(k * 1.37 + seed * 91.7), rate = 0.42 + 0.55 * hash(k * 2.11 + seed * 13.1), ph0 = time * rate + h * 9, c = Math.floor(ph0), ph = ph0 - c, a = hash(c * 0.71 + k * 3.3 + seed * 7) * TAU, r0 = 0.060 * Math.sqrt(hash(c * 1.9 + k * 5.7 + seed)), g = clamp((boil * 1.15 - h * 0.95) / 0.15);
    const y = 0.008 + (L - 0.006) * Math.pow(ph, 1.25), s = 1 + 0.95 * ph, wob = 0.006 * ph * Math.sin(ph * 17 + h * 30); out[o] = Math.cos(a) * r0 * s + wob; out[o + 1] = y; out[o + 2] = Math.sin(a) * r0 * s + wob * 0.7; out[o + 3] = g > 0 ? big * (0.24 + 0.76 * hash(c * 2.7 + k)) * (0.30 + 0.70 * ph) * g * Math.min(1, (1 - ph) * 9 + 0.35) : 0;
  },
  _railA(E, len, S) {
    const X = WX; return (this.rails.a ||= rail([
      // rakt mot lågan: den ligger still i bilden (x 0,33, y 0,75) medan allt annat växer runt den. Sedan följer blicken ångan åt höger
      { t: -1, p: [0.11, 0.60, RZ + 3.30], l: [0.205, 0.615, RZ], f: 31 }, { t: E.boil, p: [0.05, 0.52, RZ + 2.10], l: [0.04, 0.435, RZ], f: 31 }, { t: E.steam + 0.6, p: [0.08, 0.51, RZ + 1.86], l: [0.09, 0.425, RZ], f: 31 }, { t: E.bottles + 0.02, p: [0.12, 0.56, RZ + 1.74], l: [0.12, 0.45, RZ], f: 31.5 },
      { t: E.bottles + 1.25, p: [3.12, 1.40, 3.18], l: [0.17, 0.09, -2.6], f: 38 }, { t: E.winner - 0.35, p: [3.04, 1.00, 2.28], l: [0.72, 0.18, -2.2], f: 38 },
      { t: E.signs + 0.4, p: [X + 0.08, 0.50, 1.56], l: [X + 0.27, 0.235, 0], f: 31 }, { t: E.p22 - 2.2, p: [X + 0.10, 0.47, 1.36], l: [X + 0.26, 0.205, 0], f: 31 },
      { t: E.p22 + 1.2, p: [X + 0.12, 0.47, 1.22], l: [X + 0.255, 0.170, 0], f: 31 }, { t: E.p16, p: [X + 0.17, 0.56, 1.06], l: [X + 0.255, 0.140, 0], f: 33 },
      // härifrån bara framåt: närmare kolven, och förbi den på högra sidan
      { t: S.e.t1, p: [X + 0.235, 0.565, 0.92], l: [X + 0.295, 0.135, -0.06], f: 33 }, { t: S.f.t0 + 0.9, p: [X + 0.28, 0.565, 0.84], l: [X + 0.335, 0.135, -0.13], f: 33 }, { t: S.f.t0 + 2.8, p: [X + 0.42, 0.575, 0.60], l: [X + 0.46, 0.145, -0.38], f: 33 }, { t: len + 3, p: [X + 0.90, 0.61, -0.40], l: [X + 0.94, 0.18, -1.38], f: 33 }]));
  },
  // sista tagningen: upp från kolven och ut över året, som ligger som en väg av ljus mot horisonten. Stående skärm: vägen under talen
  _outA(k, t, len, F0, P) {
    const e = ramp5(t, F0 + 2.0, F0 + 5.7), d = 0.115 * (t - len + 1.4); if (e <= 0) return; const X = WX, p = P ? [X + 0.92, 1.30, -0.48 - d] : [X + 1.21, 1.16, -0.52 - d], l = P ? [X + 1.00, 0.97, -2.18 - d] : [X + 1.60, 0.74, -2.27 - d];
    for (let i = 0; i < 3; i++) { k.p[i] = lerp(k.p[i], p[i], e); k.l[i] = lerp(k.l[i], l[i], e); }
  },
  _vatskor(t, w, f) {
    const { ctx, u, st, bub, post } = this, E = f.ev, cam = this.camera, ex = !!f.explore, P = cam.aspect < 1, s = f.seg, fr = ex ? freeArea(ctx, 216) : null;
    // kamera
    let k = this._railA(E, f.len, s)(t); if (ex) { k = { p: [WX - 0.04, 0.60, 1.42], l: [WX, P ? 0.215 : 0.16, 0], f: 33, r: 0 }; if (P) pull(k, 1.34); }
    else if (P) { const m = ramp(t, E.winner - 0.3, E.signs + 0.4); k.l[0] = lerp(k.l[0], WX, m); k.p[0] = lerp(k.p[0], WX, m); const c = ramp(t, E.p22 - 2.5, E.p22); k.l[1] += 0.03 * m + 0.085 * c; pull(k, lerp(lerp(1.45, 1, m), 1.14, c));
      // stående skärm: högre upp, så att de fjorton raderna fyller höjden
      const hi = bump(t, E.bottles + 0.15, E.bottles + 1.3, E.winner - 1.1, E.winner + 0.7), z = 4.55 - 0.14 * Math.max(0, t - E.bottles); [3.35, 2.85, z].forEach((v, i) => (k.p[i] = lerp(k.p[i], v, hi))); [0.66, -0.12, -2.2].forEach((v, i) => (k.l[i] = lerp(k.l[i], v, hi))); k.f = lerp(k.f, 30, hi); }
    if (!ex) this._outA(k, t, f.len, s.f.t0, P);
    if (ctx.user.kam) { const q = ctx.user.kam; k = { p: [WX + q[0], q[1], q[2]], l: [WX + q[3], q[4], q[5]], f: q[6], r: 0 }; }
    if (ex) lens(cam, fr.x * (P ? 0.5 : 0.32), P ? (0.30 + fr.y - 0.055) / 2 : 0.5); else lens(cam);
    aim(cam, k, { hand: 0.0035, w, seed: 3, orbit: ex ? safeOrbit(k, f.orbit, 1.15, 2.2) : null, floor: 0.06, aspectFit: t < E.winner && !ex ? 1.9 : 1.55 });
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;

    // salens ljus: först bara uppställningen i mörkret, sedan tänds salen, sedan slocknar den runt vinnaren
    const on = ramp(t, E.bottles + 0.02, E.bottles + 1.2), won = ramp(t, E.winner - 0.5, E.winner + 1.1), open = ex ? 1 : ramp(t, E.real - 0.05, E.real + 1.5);
    // slutet: året slocknar bortifrån och hit, sedan lampan under kolven. Nästa scen är en tom, mörk estrad
    // (presentationens sista stopp ligger 1,4 s före slutet, så inget får släckas innan dess)
    const bye = ex ? 0 : clamp((t - f.len + 1.37) / 1.15), night = ex ? 0 : ramp(t, f.len - 1.3, f.len - 0.05), last = ex ? 0 : ramp(t, f.len - 0.62, f.len - 0.10);
    // början: lågan tänds ensam i mörkret, sedan kommer salen fram ur det
    const fire = ex ? 1 : ramp(t, -0.55, 0.0) * (1 + 0.5 * bump(t, -0.45, 0.0, 0.1, 1.5)), key = ex ? 1 : ramp(t, 0.15, 2.0);
    u.uW.value = w; u.uWin.value = lerp(0.42, 0.62, on) * lerp(1, 1.45, won) * lerp(1, 0.40, night) * lerp(0.12, 1, key); u.uStrip.value = lerp(0.9, 1.3, on) * lerp(1, 0.62, won) * lerp(1, 0.6, open) * (1 - night) * key; u.uFog.value = 0.020; u.uBars.value.set(lerp(1.5, 1.0, on), lerp(0.9, 0.5, on)).multiplyScalar((1 - 0.94 * night) * lerp(0.05, 1, key)); u.uStK.value = 0.16; u.uStrk.value = 99; u.uWest.value = 0; if (ex) hideBars(u, cam); u.uGridOn.value = t > E.bottles + 0.005 || ex ? 1 : 0; this.stripMir = lerp(0.09, 0.02, on);

    // kolvarna
    // nn: på väg in mot vinnaren. Först då behöver den närbildens glas, med fler bubblor, damm och droppar
    const rel = (t - E.search) / (E.winner - E.search), nn = ex ? 1 : ramp(t, E.winner - 1.0, E.winner + 0.2); let hr = 0, hg = 0, hb = 0;
    // nivån i den som är kvar: 62 %, sedan 22, sedan 16
    const go22 = ramp5(t, E.p22 - 2.5, E.p22), go16 = ramp5(t, E.p16 - 2.1, E.p16); let pct = lerp(lerp(62, 22, go22), 16, go16); if (ex) pct = shareAt(ctx.user.knop ?? 13);
    for (let i = 0; i <= NF; i++) {
      const o = this.fl[i]; let lit, boil = o.boil, L = o.level, im = 0.35, lc = [1, 0.97, 0.92];
      if (i === RIG) { boil = ramp(t, E.boil - 0.15, E.boil + 1.3) * 0.95; lit = 0.95 * ramp(t, -0.35, 1.2); lc = [0.95, 0.40, 0.12]; im = ramp(t, E.boil + 0.4, E.steam + 0.6) * 0.7; L = F.L0 + 0.60 * (F.L1 - F.L0); }
      else {
        const a = ramp(t, E.bottles + o.del, E.bottles + o.del + 0.38), strike = a * (1 - a) * 1.6; lit = a + strike; boil *= ramp(t, E.bottles + o.del * 0.7 - 0.5, E.bottles + o.del + 0.5);
        if (i !== WIN) { const p = this.plan[i], off = ramp(rel, p.off, p.off + 0.075); for (const x of p.test) { const d = rel - x; if (d > -0.02 && d < 0.12) lit += 0.9 * Math.exp(-(((d - 0.005) / 0.016) ** 2)); } lit *= 1 - off; lit += 0.05 * off * Math.exp(-Math.max(0, rel - p.off) * 2.4); boil *= 1 - ramp(rel, p.off, p.off + 0.5); im *= 1 - off; }
        else { lit *= (1 + 0.25 * won) * (1 - last); boil = lerp(boil, 0.62, won) * lerp(1, 0.55, ex ? 1 : go22); L = F.L0 + (pct / 100) * (F.L1 - F.L0); im = 0.45 * lerp(1, 0.22, ex ? 1 : go22); lc = [0.80, 0.97, 1]; }
      }
      const q = i * 4, N = 128 * 4, hero = i === WIN || i === RIG; st.set([o.T[0], o.T[1], o.T[2], lit], q); st.set([o.glow[0], o.glow[1], o.glow[2], L], N + q); st.set([lc[0], lc[1], lc[2], boil], N * 2 + q); st.set([o.seed, im * (hero ? 1 : 0.3), i === RIG ? -2.6 : i === WIN ? 0.50 : 2.1, i === WIN ? nn : hero ? 1 : 0], N * 3 + q);
      if (i < NF) { hr += o.glow[0] * lit; hg += o.glow[1] * lit; hb += o.glow[2] * lit; }
      if (boil > 0.01 && lit > 0.02) for (let b = 0; b < 8; b++) this._bubble(bub, (i * 8 + b) * 4, b, i === WIN ? o.seed + 0.31 : o.seed, w, boil, L, i !== WIN ? 0.0095 : b % 5 ? 0.0062 : 0.0125); else for (let b = 0; b < 8; b++) bub[(i * 8 + b) * 4 + 3] = 0;
    }
    u.uSt.value.needsUpdate = u.uBub.value.needsUpdate = true; this._air(); const hz = 0.00020, W = u.uWin.value; u.uHaze.value.setRGB(0.0012 + hr * hz + 0.0014 * W, 0.0018 + hg * hz + 0.0026 * W, 0.0032 + hb * hz + 0.0050 * W); if (open > 0) { u.uHaze.value.r += 0.005 * open * (1 - night); u.uHaze.value.g += 0.0025 * open * (1 - night); }
    // hjälten: den kolv kameran är nära. Fler bubblor, kondens, etsad skala
    const he = t < E.winner && cz > RZ - 0.1 && !ex ? RIG : WIN, ho = this.fl[he], hL = st[128 * 4 + he * 4 + 3], hB = st[128 * 8 + he * 4 + 3], nh = this.low ? 14 : 44; u.uNH.value = nh; const a4 = this._hb || (this._hb = new Float32Array(4)); for (let b = 0; b < nh; b++) { this._bubble(a4, 0, b, ho.seed + 0.31, w, hB, hL, b % 5 === 0 ? 0.0125 : 0.0062); u.uHero.value[b].set(a4[0], a4[1], a4[2], a4[3] * (b < 8 || he === RIG ? 1 : nn)); }
    u.uLamp.value = he === RIG ? 1.5 : lerp(1.15, 0.80, ex ? 1 : go22); u.uScale.value = ex ? 1 : ramp(t, E.p22 - 2.4, E.p22 - 0.9) * (1 - last); u.uMark.value.set(22, ex ? 0 : ramp(t, E.p22 - 0.35, E.p22 + 0.1) * (1 - last), 16, ex ? 0 : ramp(t, E.p16 - 0.35, E.p16 + 0.1) * (1 - last)); if (ex) u.uMark.value.set(pct, 1, 0, 0);
    // detaljnivå efter avstånd
    this.lod.forEach((l) => (l.n = 0)); const put = (j, x, y, z, id) => { const l = this.lod[j]; l.g.attributes.iPos.array.set([x, y, z], l.n * 3); l.g.attributes.iId.array[l.n++] = id; };
    const rigOn = t < E.bottles + 0.95 && !ex; if (rigOn) put(0, this.rigP.x, this.rigP.y, this.rigP.z, RIG); if (u.uGridOn.value) for (let i = 0; i < NF; i++) { const p = flaskPos(i), d = Math.hypot(p[0] - cx, p[1] + 0.2 - cy, p[2] - cz); if (p[2] > cz + 0.4 && !ex) continue; put(i === WIN && he === WIN && nn > 0 ? 0 : d < (st[i * 4 + 3] > 0.01 ? 4.5 : 2.4) ? 1 : 2, ...p, i); }
    this.lod.forEach((l) => { l.g.instanceCount = l.n; l.m.visible = l.n > 0; l.g.attributes.iPos.needsUpdate = l.g.attributes.iId.needsUpdate = true; }); this.puck.visible = this.steam.visible = this.halo.visible = !!u.uGridOn.value; this.steam.U.uAmt.value = lerp(1, 0.75, won);

    // uppställningen: röken, ångan, hjulet, lampan
    for (const m of [this.rig.group, this.smoke, this.lHot, this.lLamp, this.lampGlow, this.jet]) m.visible = rigOn; this.lKey.intensity = rigOn ? 1.7 * key : 0.25;
    if (rigOn) {
      const hot = lerp(0.74, 1, ramp(t, 0, E.boil)) * (1 + 0.10 * fbm1(w * 2.3, 4)) * fire; this.smoke.U.uHot.value = hot; this.smoke.U.uKey.value = 0.8 * lerp(0.06, 1, key); for (const m of this.rigM) m.envMapIntensity = m.userData.e * lerp(0.03, 1, key); this.smoke.U.uJit.value = f.jit || 0; this.lHot.intensity = 0.34 * hot;
      const T0 = E.steam + 0.12, tau = Math.max(0, t - T0), Tm = 0.9, v = 1 - Math.exp(-tau / Tm); this.rig.wheel.rotation.z = 0.3 + 5.8 * (tau - Tm * v); const lamp = Math.pow(clamp((v - 0.10) / 0.65), 1.7) * (1 + 0.03 * fbm1(w * 9, 2));
      const tu = this.rig.tube.material.U; tu.uFill.value = ramp(t, E.steam - 0.8, E.steam + 0.08) * 1.14; tu.uFlow.value = w; this.jet.U.uAmt.value = ramp(t, E.steam - 0.02, E.steam + 0.5);
      this.rig.fil.material.color.setRGB(26 * lamp, 12.5 * lamp * lamp, 3.6 * lamp ** 3); this.rig.bulb.material.U.uTint.value.setRGB(0.9 * lamp, 0.46 * lamp, 0.14 * lamp); this.lLamp.intensity = 0.75 * lamp; this.lampGlow.material.uniforms.k.value = lamp; this.lampGlow.quaternion.copy(cam.quaternion);
    }
    const gl = this.uF.uGlow.value, gc = this.uF.uGlowC.value; gl[0].set(this.rig.X, RZ, rigOn ? this.lHot.intensity * 3.2 : 0, 0.11); gc[0].setRGB(1, 0.40, 0.10); gl[1].set(this.rig.lamp.x, RZ, rigOn ? this.lLamp.intensity * 0.9 : 0, 0.40); gc[1].setRGB(1, 0.54, 0.20);

    // datorns blick: en kall linje genom de kolvar den nyss provade
    { const pa = this.plan.path, a = bump(rel, -0.02, 0.03, 0.97, 1.06); this.trail.mesh.visible = !ex && a > 0.002; if (this.trail.mesh.visible) { let k = 0; while (k < pa.length - 1 && pa[k + 1][0] <= rel) k++; const u = k < pa.length - 1 ? clamp((rel - pa[k][0]) / (pa[k + 1][0] - pa[k][0])) : 0, A = flaskPos(pa[k][1]), B = flaskPos(pa[Math.min(k + 1, pa.length - 1)][1]), e = smooth(u); this.trail.set(14, lerp(A[0], B[0], e), 0.545, lerp(A[2], B[2], e), 1); for (let j = 0; j < 14; j++) { const q = flaskPos(pa[Math.max(0, k - 13 + j)][1]); this.trail.set(j, q[0], 0.545, q[2], ((j + 1 - u) / 15) ** 1.6); } this.trail.flush(); this.trail.u.uA.value = a; this.trail.u.uPx.value = 1 / ctx.core.h; } this.noMirror = [this.trail.mesh]; }

    // skyltarna: den första direkt, den andra efter en liten tankepaus
    const sg = [E.signs, E.signs + 1.15].map((a) => { const x = t - a; return x < 0 ? 0 : x < 0.07 ? 0.55 : x < 0.16 ? 0.12 : ramp(x, 0.16, 0.34); }), so = 1 - ramp(t, s.d.t0 - 0.16, s.d.t0 + 0.5); this.signs.forEach((g, i) => { const a = sg[i] * so * (ex ? 0 : 1); g.visible = sg[i] > 0 && a > 0.002; if (P) g.position.set(WX - 0.110 + i * 0.22, 0.105, 0.50); else g.position.set(WX + 0.52 + i * 0.37, 0.27, -0.30); g.scale.setScalar(P ? 0.52 : 1); g.rotation.y = P ? 0 : -0.10; g.rotation.x = P ? -0.30 : 0; g.u.k.value = a * 0.95; }); this.lSign.position.set(WX + 0.70, 0.30, -0.12); this.lSign.intensity = 0.10 * (sg[0] + sg[1]) * so * (ex ? 0 : 1);

    // golvet öppnar sig, och året rinner förbi
    { const lo = ramp(t, s.f.t0 - 0.6, s.f.t0 + 0.4) * (ex ? 0 : 1); if (P && ex) u.uShade.value.set(0.5, 1.024 - fr.y, 0.75, 0.05); else if (P) u.uShade.value.set(0.35, lerp(0.84, 0.78, lo), 0.7, lerp(0.13, 0.20, lo)); else if (ex) u.uShade.value.set(fr.x * 0.575 + 0.095, 0.535, 0.17, 0.33); else u.uShade.value.set(0.69, lerp(0.60, 0.545, lo), 0.20, lerp(0.30, 0.37, lo)); } { const m = ex ? 0 : P ? 0 : 1, v = ramp(t, s.f.t0 - 0.8, s.f.t0 + 0.8); u.uEmber.value.set(m, lerp(0.44, 0.38, v), lerp(0.60, 0.54, v), lerp(0.13, 0.045, v)); } u.uRes.value.set(ctx.core.w, ctx.core.h, open); u.uOpen.value = open; u.uOpenC.value.set(WX, 0); u.uScroll.value = ex ? 64 + w * 1.6 : 166 + rolled(Math.max(0, t - E.real + 0.6)); this.land.visible = open > 0.001; u.uPick.value.set(ctx.user.knop ?? 13, 0, bye, ex ? 1 : 0); this.floor.KOLVAR.material.depthWrite = open < 0.02;

    // bild
    Object.assign(post, { exposure: 1.25, bloom: 0.11, knee: 0.9, radius: 0.76, contrast: 1.12, saturation: 1.14, vignette: 0.34, grain: 0.022, ca: 0.16 });
    const wide = bump(t, E.bottles + 0.1, E.bottles + 1.1, E.winner - 0.2, E.winner + 1.3), hd = Math.hypot(cx - (he === RIG ? 0.1 : WX), cz - (he === RIG ? RZ : 0.05), cy - 0.25); post.dof = lerp(he === RIG ? 0.9 : 0.75, 1.2, wide) * (ex ? 0.5 : P && so < 1 || P && sg[0] > 0 && so > 0 ? 0.25 : 1); post.exposure = lerp(1.32, 1.75, wide); post.contrast = lerp(1.12, 1.17, wide); post.focus = lerp(lerp(hd, 5.2, wide), 4.6, ex ? 0 : ramp(t, s.f.t0 + 2.6, s.f.t0 + 4.2)); post.dofMax = lerp(1, 0.35, wide);
    if (f.rewind) return; if (ex) this._exploreA(t, w, f, pct, fr); else this._textA(t, w, f);
  },

  _textA(t, w, f) {
    const { ctx, camera: cam } = this, O = ctx.overlay, E = f.ev, s = f.seg, P = cam.aspect < 1, tr = (sv, en) => ctx.tr({ sv, en }), pc = (n) => `${n}<span class="unit">%</span>`, px = P ? 0.07 : 0.565;
    O.put('vatskor.namn', { text: tr('Bensen', 'Benzene'), cls: 'head l', x: P ? 0.5 : px, y: P ? 0.17 : 0.165, ax: P ? '-50%' : '0%', a: bump(t, E.winner + 0.2, E.winner + 1.1, s.d.t0 - 0.16, s.d.t0 + 0.4) });
    // talen, med en tunn linje till sitt märke på glaset. Det nyaste är störst: planen kliver undan för sanningen, och båda för kilona
    const T1 = f.len - 1.37, out = 1 - ramp(t, T1, T1 + 0.55), F0 = s.f.t0, u1 = ramp5(t, E.p16 - 0.9, E.p16 + 0.2), u2 = ramp5(t, F0 - 0.5, F0 + 0.6), L3 = (a, b, c) => lerp(lerp(a, b, u1), c, u2), nx = P ? 0.07 : 0.54, OR = 'transform-origin:0 50%';
    const tal = (k, n, y, sc, a, c, ca) => { O.put('vatskor.' + k, { html: pc(n), cls: 'num cold l', x: nx, y, ax: '0%', a, scale: sc, style: OR }); O.put(`vatskor.${k}c`, { text: c, cls: 'cap l', x: nx + 0.003, y: y + (P ? 0.022 * sc + 0.018 : 0.066 * sc + 0.028), ax: '0%', a: ca }); };
    const a22 = ramp(t, E.p22 - 0.05, E.p22 + 0.5) * out, a16 = ramp(t, E.p16 - 0.05, E.p16 + 0.5) * out, dim = L3(1, 0.68, 0.66), y22 = P ? L3(0.105, 0.105, 0.085) : L3(0.36, 0.195, 0.130), y16 = P ? lerp(0.215, 0.170, u2) : lerp(0.435, 0.275, u2);
    tal('22', 22, y22, P ? L3(0.8, 0.8, 0.6) : L3(1, 0.8, 0.5), a22 * dim, tr('Ritad för en enda bra fart', 'Designed for one good speed'), ramp(t, E.p22 + 0.3, E.p22 + 0.9) * out * dim);
    tal('16', 16, y16, P ? lerp(0.8, 0.6, u2) : lerp(1, 0.6, u2), a16, tr('Så som hon verkligen kördes', 'The way she really sailed'), ramp(t, E.p16 + 0.3, E.p16 + 0.9) * out);
    if (!P) { const w1 = 1 - ramp(t, F0 - 0.9, F0 - 0.2); this._leader('vatskor.l22', 22, nx - 0.012, y22, a22 * lerp(0.75, 0.4, u1) * w1); this._leader('vatskor.l16', 16, nx - 0.012, y16, a16 * 0.75 * w1); }
    this._full(ramp(t, E.p22 - 1.6, E.p22 - 0.9) * (1 - ramp(t, s.e.t0 + 0.8, s.e.t0 + 1.6)), true);
    // kilona landar: störst av allt i bilden
    const fa = ramp(t, F0 + 0.30, F0 + 0.85) * out, land = 1 + 0.10 * (1 - outExpo((t - F0 - 0.30) / 1.1)), late = (d) => ramp(t, F0 + d, F0 + d + 0.6) * out;
    O.put('vatskor.kg', { html: `${ctx.num(1372)}<span class="unit">kg</span>`, cls: 'num l', x: nx - (P ? 0 : 0.004), y: P ? 0.290 : 0.500, ax: '0%', a: fa, scale: land, style: `${OR};font-size:calc(var(--u)*${P ? 13 : 13.5})` });
    O.put('vatskor.dag', { text: tr('mindre bränsle om dagen', 'less fuel a day'), cls: 'num s l', x: nx + 0.002, y: P ? 0.361 : 0.648, ax: '0%', a: late(0.75) }); O.put('vatskor.byggt', { text: tr('räknat, inte byggt', 'calculated, not built'), cls: 'cap l', x: nx + 0.003, y: P ? 0.393 : 0.708, ax: '0%', a: late(1.7) * 0.72 });
    O.put('vatskor.kred', { html: tr('Vätskorna simulerades av Maria E. Mondejar', 'The liquids were simulated by Maria E. Mondejar'), cls: 'src l', x: nx + 0.003, y: P ? 0.417 : 0.800, ax: '0%', a: late(2.4) * 0.85 });
  },
  // punkt på kolvens kant i bild, vid en viss procent. sida: 1 höger, -1 vänster
  _edge(pct, side) { const cam = this.camera, y = F.L0 + (pct / 100) * (F.L1 - F.L0), r = Math.max(Math.sqrt(Math.max(F.R ** 2 - (y - F.C) ** 2, 0)), F.N), dx = cam.position.x - WX, dz = cam.position.z, l = Math.hypot(dx, dz); return this.ctx.overlay.project([WX + (dz / l) * r * side, GRID.y + y, (-dx / l) * r * side], cam); },
  _leader(key, pct, sx, sy, a) { const e = this._edge(pct, 1); wire(this.ctx.overlay, key, e.x, e.y, sx, sy, a); },
  // vad en full kolv betyder
  _full(a, two) { const e = this._edge(100, -1), O = this.ctx.overlay, br = two ? '<br>' : ' ', x = Math.max(e.x - 0.052, this.camera.aspect < 1 ? 0.36 : 0.152); wire(O, 'vatskor.l100', x + 0.007, e.y, e.x, e.y, a * 0.6); O.put('vatskor.100', { html: this.ctx.tr({ sv: `all el${br}ombord`, en: `all the electricity${br}on board` }), cls: 'cap r', x, y: e.y, ax: '-100%', a: a * 0.85 }); },
  _exploreA(t, w, f, pct, fr) {
    const { ctx } = this, O = ctx.overlay, P = this.camera.aspect < 1, tr = (sv, en) => ctx.tr({ sv, en }), v = ctx.user.knop ?? 13, px = P ? 0.07 : fr.x * 0.575, two = fr.x < 1; if (!this.hours) { this.hours = new Float32Array(24); for (const x of this.speed) if (x !== 255) this.hours[Math.min(23, Math.round(x / 10))] += 0.25; }
    O.put('vatskor.x', { html: `${ctx.num(pct, 0)}<span class="unit">%</span>`, cls: P ? 'num m cold l' : 'num cold l', x: px, y: P ? 0.12 : 0.29, ax: '0%', a: 1 }); O.put('vatskor.xc', { html: two ? tr('av fartygets el<br>kan komma från värmen', 'of the ship’s electricity<br>could come from the heat') : tr('av fartygets el kan komma från värmen', 'of the ship’s electricity could come from the heat'), cls: 'cap l', x: px + 0.004, y: P ? 0.157 : 0.366, ax: '0%', ay: '0%', a: 0.95 });
    O.put('vatskor.xh', { html: `${ctx.num(this.hours[Math.round(v)], 0)}<span class="unit">${tr('timmar', 'hours')}</span>`, cls: 'num s warm l', x: px, y: P ? (two ? 0.248 : 0.225) : 0.527, ax: '0%', a: 1 }); O.put('vatskor.xt', { text: tr('gick hon så på ett år', 'at that speed in a year'), cls: 'cap warm l', x: px + 0.002, y: P ? (two ? 0.281 : 0.258) : 0.578, ax: '0%', a: 0.95 }); O.put('vatskor.xm', { html: ['Enkel modell: 22 % vid 12 till 14 knop,', '16 % i snitt över året'].map((s, i) => tr(s, ['Simple model: 22% at 12 to 14 knots,', '16% on average over the year'][i])).join(P ? ' ' : '<br>'), cls: 'src l', x: P ? 0.07 : px + 0.002, y: P ? fr.y - 0.024 : 0.637, ax: '0%', ay: P ? '-50%' : '0%', a: 0.85 });
    if (!P && !(f.orbit && Math.abs(f.orbit.yaw || 0) > 0.7)) { this._leader('vatskor.lx', pct, px - 0.012, 0.29, 0.7); this._full(1, true); }
    // en klocka när farten passerar ett steg: mer el, högre ton
    if (v !== this.v0) { if (this.v0 !== undefined) ctx.snd.bell(392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][clamp(Math.round((pct - 9) / 1.85), 0, 7)] / 12), { gain: 0.07 }); this.v0 = v; }
  },
};
export const exploreA = { at: 'd', title: { sv: 'Hur fort går hon?', en: 'How fast is she going?' }, hint: { sv: 'Dra i farten. Ljuspunkterna under golvet är de kvartar då hon verkligen gick så fort.', en: 'Drag the speed. The lights under the floor are the quarter-hours when she really went that fast.' }, controls: [{ key: 'knop', type: 'range', min: 0, max: 21, step: 1, value: 13, unit: { sv: 'knop', en: 'knots' }, label: { sv: 'Fart', en: 'Speed' } }] };
