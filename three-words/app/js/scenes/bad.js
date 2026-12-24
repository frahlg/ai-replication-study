// bad: badkaret mot 4 180 batterier. tillbaka: felet avslöjas. Samma rum, samma ljus, samma saker.
// Allt räknas ur scenens tid. Ljuset är sex inbakade lampor med var sitt reglage (se bad/ljus.js).
import * as THREE from 'three';
import { POST, hdrTarget } from '../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth, outCubic, fbm1 } from '../engine/math.js';
import { rail, aim } from '../engine/rig.js';
import { Mirror } from '../lib/ocean.js';
import { ljusU, cycMesh, bake, FIELD, LAMP } from './bad/ljus.js';
import { Water, TUB } from './bad/kar.js';
import { Lyktor, tomma } from './bad/lyktor.js';
import { buildStatic, staticMaterial, noiseTex, onStool, droppe, KRAN, PALL, PAGE } from './bad/saker.js';
import { floorMaterial } from './bad/golv.js';
import { Air, compQuad } from './bad/luft.js';
import { Batteries, FILM_N, WAVE } from './bad/batterier.js';
import { Bottle, bulbGlass, page, FL } from './bad/flaska.js';

// ---- fysiken i utforskarläget ----
const T0 = 278.15, share = (c) => { const T = c + 273.15; return T - T0 < 1e-3 ? 0 : 1 - (T0 * Math.log(T / T0)) / (T - T0); };
export const bath = (c) => { const kJ = 4.18 * 400 * (c - 5), n = Math.round(kJ / 14), s = share(c); return { kJ, n, s, lit: Math.abs(c - 40) < 1e-6 ? 240 : Math.round(n * s) }; };

export default class {
  static explore = { bad: { at: 'c', title: { sv: 'Badvattnets temperatur', en: 'The temperature of the bath' }, hint: { sv: 'Varmare vatten rymmer mer energi, och en större del av den kan bli el.', en: 'Hotter water holds more energy, and a larger share of it can become electricity.' }, controls: [{ key: 'temp', type: 'range', min: 5, max: 90, step: 1, value: 40, unit: '°C', label: { sv: 'Badvattnet', en: 'Bath water' } }] } };

  constructor(ctx) { this.ctx = ctx; this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.03, 40); this.post = { ...POST }; this.scene = new THREE.Scene(); this.top = new THREE.Scene(); this.cp = new THREE.Vector3(); this.V = new THREE.Vector3(); this.V1 = new THREE.Vector3(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.rails = {}; }

  async load() {
    const { ctx } = this, q = ctx.q, U = (this.U = ljusU()), V = (value) => ({ value });
    U.tNoise.value = noiseTex(); this.stat = buildStatic(); this.cyc = cycMesh(); await new Promise((r) => setTimeout(r));
    const lo = q.name === 'low', b = (this.baked = bake(ctx, this.stat, this.cyc, { size: lo ? 512 : 1024, res: lo ? 512 : 1024, k: { ultra: 1.6, high: 1, med: 0.6, low: 0.4 }[q.name] })); U.B0.value = b.cyc.textures[0]; U.B1.value = b.cyc.textures[1]; await new Promise((r) => setTimeout(r));
    const add = (m, s = this.scene) => { m.frustumCulled = false; s.add(m); return m; };
    this.mStat = add(new THREE.Mesh(this.stat, staticMaterial(U, b.vert.textures[0], b.vert.textures[1], b.tub.textures[0], b.tub.textures[1], this.stat.userData))); this.mFloor = add(new THREE.Mesh(this.cyc, floorMaterial(U, { tSh: V(null), shVP: V(new THREE.Matrix4()), uSh: V(0) })));
    U.uLk = tomma(); U.uLa = V(1); this.water = new Water(ctx, U); this.scene.add(this.water.mesh); this.lyk = new Lyktor(U, this.water.u); this.scene.add(this.lyk.group); this.bat = new Batteries(ctx, U); this.scene.add(this.bat.group); this.page = page(ctx, U); this.scene.add(this.page); this.drop = droppe(U); this.scene.add(this.drop);
    this.air = new Air(ctx, U); this.quad = compQuad(U, this.air); this.top.add(this.quad); this.bottle = new Bottle(ctx, U, this.air); this.bottle.mesh.forEach((m) => this.top.add(m)); this.bulb = bulbGlass(U); this.top.add(this.bulb); U.uBtL.value = this.bottle.lvl;
    this.mir = lo ? null : new Mirror(4, 4); if (this.mir) { const t = this.mir.rt.texture; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
    await new Promise((r) => setTimeout(r)); this.warm();
  }
  // Rita varje material en gång på en liten yta, så att inget hackar första gången det syns i filmen
  warm() {
    const c = this.ctx.core; if (!c.w) return; const rt = hdrTarget(64, 36, { depth: true, samples: c.maxSamples }), ev = { dark: 5, tub: 8, pour: 10, equal: 13, lamp: 17, phone: 18, drop: 24, left: 26, luke: 31, bottle: 37, label: 37.5, hold: 40, land: 0, wrong: 4, silent: 5, two: 8, page: 11, found: 19 }, f = { len: 43, ev, seg: { c: { t1: 15 }, d: { t1: 21.7 }, e: { t1: 27 } }, rewind: true, film: true };
    for (const [id, t] of [['bad', 11.6], ['bad', 20.5], ['tillbaka', 14], ['tillbaka', 21]]) { this.update(t, 100 + t, { ...f, id }); this.render(rt, 100 + t, f); } this.ctx.r.setRenderTarget(null); rt.dispose(); this.rails = {};
  }

  // ---- kameran ----
  rail(id, ev, seg, len) {
    const tall = this.camera.aspect < 1, key = id + ev.dark + ev.land + tall; if (this.rails[key]) return this.rails[key]; let K;
    if (id === 'bad') { const e = ev; K = [
      { t: -0.5, p: [-0.62, 1.62, 5.0], l: [0, 0.55, 0], f: 30 }, { t: e.dark, p: [-0.36, 1.6, 4.62], l: [0.02, 0.47, 0.05], f: 30 }, { t: e.tub, p: [-0.16, 1.6, 4.42], l: [0.12, 0.42, 0.25], f: 31 },
      { t: e.pour + 0.5, p: [0.08, 1.6, 4.25], l: [0.26, 0.29, 0.72], f: 34 }, { t: e.equal, p: [0.32, 1.44, 4.12], l: [0.3, 0.31, 0.68], f: 37.5 }, { t: seg.c.t1 + 0.5, p: [0.49, 1.2, 3.79], l: [0.31, 0.325, 0.62], f: 39.5 },
      { t: e.lamp + 0.2, p: [0.66, 0.64, 3.27], l: [0.22, 0.65, 0.4], f: 35 }, { t: e.phone + 0.4, p: [0.5, 0.82, 3.13], l: [0.02, 0.67, 0.4], f: 33.5 }, { t: seg.d.t1 - 0.8, p: [0.31, 1.33, 2.95], l: [0.1, 0.66, 0.1], f: 28.5 },
      { t: e.drop, p: [0.46, 1.56, 2.74], l: [0.42, 0.06, 1.4], f: 39.5 }, { t: e.left + 0.4, p: [0.42, 1.5, 2.71], l: [0.38, 0, 1.58], f: 43 }, { t: seg.e.t1 + 1.8, p: [0.4, 1.47, 2.7], l: [0.36, 0, 1.56], f: 43 }, { t: e.luke, p: [0.3, 1.41, 2.67], l: [0.14, 0.42, 0.5], f: 43 }, { t: e.bottle, p: [0.12, 1.33, 2.42], l: [0.04, 0.55, 0], f: 43 }];
      if (tall) [[0, 1], [0, 1], [0, 1], [0.18, 1.07], [0.2, 1.07], [0.18, 1.06], [-0.03, 1.16], [-0.08, 1.2], [0.02, 1.12], [0.17, 1.04], [0.2, 1.06], [0.21, 1.06], [0.08, 1.02], [0, 1]].forEach(([dx, z], i) => { K[i].p[0] += dx; K[i].l[0] += dx; K[i].f *= z; }); // stående skärm: hela fältet, lampan och telefonen ska få plats
      const a = rail(K), h = this.hold(e.bottle, e.label, e.hold); this.rails[key] = (t) => (t < e.bottle ? a(t) : h(t)); return this.rails[key]; }
    // över sidan 52: z meter nedanför sidans mitt, avståndet d, höjdvinkeln och sidvinkeln räknade från sidans eget håll
    const blad = (z, d, el, az) => { const l = onStool(PAGE.x + z * Math.sin(PAGE.yaw), 0.002, PAGE.z + z * Math.cos(PAGE.yaw)), a = az + PALL.yaw + PAGE.yaw; return { p: [l[0] + d * Math.cos(el) * Math.sin(a), l[1] + d * Math.sin(el), l[2] + d * Math.cos(el) * Math.cos(a)], l }; };
    const e = ev, h0 = this.hold(0, 1, 2)(99), S = { p: [-0.81, 0.684, 2.1], l: [-0.622, 0.606, 0.95], f: 23 }; K = [{ t: e.land, ...h0 }, { t: e.wrong - 0.3, p: [-0.812, 0.679, 2.06], l: [-0.621, 0.605, 0.95], f: 23 }, { t: e.silent + 0.3, ...S, stop: true }, { t: e.two + 0.1, ...S, stop: true },
      { t: e.page + 0.6, p: [-0.745, 0.80, 1.95], l: [-0.585, 0.565, 0.94], f: 24 }, { t: e.page + 1.9, ...blad(0.012, 0.86, 0.66, -0.16), f: 24 }, { t: e.page + 3.0, ...blad(0.004, 0.47, 0.88, -0.05), f: 24 }, { t: e.page + 4.5, ...blad(-0.004, 0.335, 0.98, 0), f: 24 }, { t: e.found - 2.05, ...blad(-0.006, 0.295, 1.0, 0), f: 24, stop: true },
      { t: e.found + 0.3, p: [-0.40, 1.02, 1.16], l: [-0.16, 0.62, 0.36], f: 29 }, { t: e.found + 2.4, p: [-0.27, 1.22, 1.02], l: [0, 0.62, 0.02], f: 31 }, { t: e.found + 5.2, p: [-0.35, 0.99, 0.56], l: [0.1, 0.6, -0.05], f: 30 }, { t: e.found + 7.8, p: [-0.42, 0.83, 0.16], l: [-0.01, 0.594, 0.0], f: 28 }, { t: len + 0.9, p: [-0.36, 0.765, 0.07], l: [0.0, 0.595, 0.03], f: 26.5 }];
    // stående skärm: hela textraden ryms på bredden, vattnet fyller höjden, och till sist står solgatan mitt i bilden
    if (tall) [[5, blad(0.012, 0.98, 0.80, -0.12)], [6, blad(0.010, 0.66, 1.0, -0.04)], [7, blad(0.008, 0.53, 1.12, 0)], [8, blad(0.006, 0.49, 1.14, 0)], [9, { p: [-0.36, 1.34, 1.0], l: [-0.16, 0.62, 0.24], f: 27 }], [10, { p: [-0.25, 1.40, 0.66], l: [-0.02, 0.6, -0.03], f: 26 }], [11, { p: [-0.34, 1.06, 0.40], l: [0.0, 0.6, -0.02], f: 26 }], [12, { p: [-0.42, 0.84, 0.15], l: [-0.09, 0.612, 0.024], f: 25 }], [13, { p: [-0.36, 0.765, 0.07], l: [-0.068, 0.608, 0.006], f: 22.5 }]].forEach(([i, k]) => Object.assign(K[i], k));
    K.splice(9, 0, { t: e.found - 0.55, p: tall ? [-0.42, 1.18, 1.18] : [-0.44, 0.94, 1.21], l: tall ? [-0.28, 0.56, 0.62] : [-0.28, 0.565, 0.60], f: tall ? 25 : 26.3 }); // kameran lyfter först, så att kanten och vattnet syns i stället för karets undersida
    return (this.rails[key] = rail(K));
  }
  hold(b, l, h) { return rail([{ t: b, p: [-0.835, 0.665, 2.06], l: [-0.618, 0.603, 0.95], f: 23 }, { t: l + 0.6, p: [-0.826, 0.663, 2.0], l: [-0.618, 0.603, 0.95], f: 23 }, { t: h + 0.9, p: [-0.818, 0.66, 1.95], l: [-0.618, 0.603, 0.95], f: 23, stop: true }]); }

  update(t, w, f) {
    const { ctx, U, camera: cam } = this, e = f.ev || {}, D = ctx.user.dbg || {}, P = Object.assign(this.post, POST), id = f.id === 'tillbaka' ? 'tillbaka' : 'bad', B = id === 'bad'; cam.aspect = ctx.core.aspect; this.w = w; this.f = f; this.id = id;
    const set = (k, c, a) => U[k].value.set(c[0] * a, c[1] * a, c[2] * a), add = (k, c, a) => { U[k].value.x += c[0] * a; U[k].value.y += c[1] * a; U[k].value.z += c[2] * a; };
    const X = B && f.explore; let s;
    // ---- var är vi i berättelsen? ----
    if (B) {
      const cut = t < e.bottle - 0.09 ? 0 : 1, blk = t >= e.bottle - 0.09 && t < e.bottle ? 1 : 0, off = Math.max(0, t - e.dark);
      const pw = t < e.dark ? 1 : 0.2 * Math.exp(-off / 0.075), dr = t - e.drop;
      s = { pw, tub: ramp(t, e.tub - 0.15, e.tub + 1.5), lamp: t < e.lamp ? 0 : (1 - Math.exp(-(t - e.lamp) / 0.07)) * (1 + 0.35 * Math.exp(-(t - e.lamp) / 0.12)), phone: ramp(t, e.phone, e.phone + 0.16), haze: 1 - ramp(t, -0.2, 2.1), th: ramp(t, e.luke - 0.1, e.luke + 0.9), ts: ramp(t, e.luke + 1.0, e.bottle - 0.5), cut, blk, key: cut, exp: lerp(1.04, 1.75, ramp(t, e.dark + 0.08, e.dark + 1.6)) };
      s.lamp *= 1 - 0.86 * ramp(t, e.drop - 0.1, e.drop + 1.6); s.dusk = ramp(t, e.drop, e.drop + 2) * (1 - cut); s.phone *= 1 - ramp(t, e.drop + 0.2, e.drop + 0.35); s.clear = 0; s.dawn = 0; s.bottles = cut ? 1 : 0; s.age = t - e.bottle; s.exp = lerp(s.exp, 1.5, cut);
      const half = f.jx === undefined ? 0 : ((f.jit || 0) + 0.0625 - 0.5) / 120; // filmens åtta delbilder: batterierna får halva slutartiden, annars syns de snabbaste som åtta skilda kopior
      this.bat.update({ t: t - half, w, mode: 0, n: t < e.pour || cut ? 0 : FILM_N, pour: e.pour, drop: e.drop, pulse: e.lamp - 0.95, flying: t < e.pour + WAVE.last + 0.6 });
    } else {
      const c = ramp(t, e.land + 0.4, e.land + 4.2); s = { pw: 0, tub: 1, lamp: 0.14 * (1 - c), phone: 0, haze: 0, th: 0, ts: 0, cut: 1, blk: 0, key: 1, clear: c, dawn: ramp(t, e.found + 3.2, e.found + 8.6), exp: lerp(lerp(lerp(1.5, 1.25, c), 0.98, ramp(t, e.found - 1.4, e.found + 1)), 1.55, ramp(t, e.found + 4.4, e.found + 7.2)), bottles: t < e.two - 1.05 ? 1 : 2, age: 20 + t, age2: t - e.two, sida: ramp(t, e.page + 1.9, e.page + 3.4) * (1 - ramp(t, e.found - 1.85, e.found - 0.55)) };
      this.bat.update({ t: 1e3, w, mode: 1, n: 0, drop: 0 }); // batterierna står utanför bild här
    }
    if (X) { const c = clamp(Number(ctx.user.temp ?? 40), 5, 90), b = (this.bath = bath(c)); s = { pw: 0, tub: clamp((c - 5) / 35, 0, 1.6), lamp: 0.0, phone: 0, haze: 0, th: 0, ts: 0, cut: 0, blk: 0, key: 0, clear: 0, dawn: 0, exp: 1.95, bottles: 0, age: 0, c }; this.bat.update({ t: 1e3, w, mode: 1, n: b.n, lit: b.lit, drop: 0 }); const n = Math.floor((c - 5) / 7.7); if (n !== this.ton) { if (this.ton !== undefined) ctx.snd?.bell(196 * 2 ** (Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5] / 12), { gain: 0.4 }); this.ton = n; } }
    // ---- lamporna ----
    const on = 1 - s.blk, dim = lerp(1, 0.42, s.cut) * on * (1 - 0.45 * (s.dusk || 0));
    set('lSoft', [0.75, 0.85, 1], 0.10 * s.pw); set('lAmb', [0.60, 0.73, 1], 0.075 * s.pw); set('lCyc', [0.70, 0.81, 1], 0.27 * s.pw); /* öppningen: en enda varm lampa snett bakifrån, allt annat är kall skugga */ add('lAmb', [0.015, 0.025, 0.049], dim); set('lSpot', [1, 0.825, 0.585], 5.4 * s.pw); set('lWin', [0.40, 0.60, 1.0], lerp(0.60, 0.62, s.pw) * dim); add('lWin', [1, 1, 0.9], 0.09 * s.pw); set('lBath', [1, 0.60, 0.27], 0.95 * s.tub * lerp(1, 0.5, s.cut) * on * (1 - 0.0 * s.dawn)); set('lBulb', [1, 0.61, 0.28], 1.0 * s.lamp * on); add('lAmb', [1, 0.6, 0.32], 0.030 * s.lamp * on); add('lRoom', [1, 0.6, 0.32], 0.05 * s.lamp * on); set('lBatt', [1, 0.50, 0.16], 1.25 * on);
    set('lRoom', [0.69, 0.82, 1], 0.038 * s.pw); add('lRoom', [0.006, 0.011, 0.024], dim); set('lKey', [1, 0.90, 0.76], 1.15 * s.key * on); U.uMask.value.set(0, 0.2, 9, 1); if (s.cut) { set('lSpot', [1, 0.90, 0.74], 1.35 * on); U.uMask.value.set(-0.68, 0.95, 0.30, 0.22); } U.uKeyM.value.set(-0.66, 0.95, lerp(0.27, 0.6, s.clear), lerp(0.16, 0.5, s.clear));
    if (s.clear > 0) { const c = s.clear; add('lSoft', [1, 1, 0.985], 0.33 * c); add('lAmb', [0.94, 0.98, 1.05], 0.125 * c); add('lRoom', [1, 1, 1], 0.095 * c); add('lCyc', [1, 0.99, 0.97], 0.88 * c); add('lSpot', [1.75, 1.505, 1.17], c); /* samma lampa som i öppningen, men med ljusare skuggor */ U.uMask.value.z = lerp(0.3, 6, c ** 3); U.lWin.value.multiplyScalar(1 - 0.7 * c); U.lBath.value.multiplyScalar(1 - 0.7 * c); }
    if (s.sida > 0) { const q = s.sida, m = onStool(PAGE.x, 0, PAGE.z - 0.018); for (const x of ['lSoft', 'lAmb', 'lRoom', 'lCyc']) U[x].value.multiplyScalar(1 - 0.93 * q); U.lKey.value.multiplyScalar(1 - 0.97 * q); { const L = U.lSpot.value; L.set(lerp(L.x, 2.9, q), lerp(L.y, 2.53, q), lerp(L.z, 1.96, q)); } U.uMask.value.set(lerp(U.uMask.value.x, m[0] + 0.024, q), lerp(U.uMask.value.y, m[2] - 0.035, q), Math.exp(lerp(Math.log(U.uMask.value.z), Math.log(0.012), q)), lerp(U.uMask.value.w, 0.15, q)); } // vid sidan 52 samlar sig ljuset kring stycket vi talar om
    if (s.dawn > 0) { const k = 1 - 0.75 * s.dawn; for (const x of ['lSoft', 'lAmb', 'lSpot', 'lKey', 'lBath', 'lCyc']) U[x].value.multiplyScalar(k); }
    U.uTime.value = w % 4096;
    // ---- vattnet och ångan ----
    const wu = this.water.u; wu.uGlow.value = s.tub; const dT = 5.2, tip = KRAN.tip, bada = B && e.drop ? f.seg.d.t1 - 1.05 : 0; const drops = []; let dy = 0, dr = 0, ds = 1; // droppen faller från kranen: 0,26 s fritt fall till ytan
    const hits = B && !X ? [bada, bada + 7.3, bada - 9.4, bada - 14.1] : [w - (w % dT), w - (w % dT) - dT, w - (w % dT) + dT]; const now = B && !X ? t : w; for (const h of hits) { const a = now - h; if (a >= 0 && a < 7) drops.push([tip[0], tip[2], a, 0.02]); else if (a < 0 && a > -1.4) { const g = ramp(a, -1.4, -0.3), q = Math.max(0, a + 0.262); dr = 0.0037 * Math.cbrt(g); dy = tip[1] - 0.0042 * g - 0.5 * 9.81 * q * q; ds = 1.22 - 0.2 * Math.min(1, q / 0.05) + 0.08 * Math.sin(q * 90) * Math.exp(-q * 9); } }
    this.drop.visible = dr > 0.0004 && !s.cut; this.drop.material.uniforms.uP.value.set(tip[0], dy, tip[2], dr); this.drop.material.uniforms.uSt.value = ds;
    this.drops = drops; this.sea = s.dawn; this.dag = B ? 0 : lerp(0.55, 1, ramp(t, e.found + 7.4, e.found + 10.6)); this.sol = B ? 1 : 1 - 0.96 * ramp(t, e.found + 9.2, e.found + 10.3); // sist glider färgen över i havet som nästa scen börjar med, och solgatan slocknar: annars hänger glittret kvar över fartyget i övertoningen
    this.calm = lerp(1, 0.6, s.dawn); this.vat = !s.cut || (!B && t > e.found - 1.2); this.water.mesh.visible = this.vat;
    // "Me and a later version of the same AI": de två lyktorna från filmens början flyter i karet. Den varma tänds på "Me", den kalla på "AI", och båda följer med ut på havet
    { const g = f.seg?.g, me = e.jag ?? (g ? e.found + (ctx.lang === 'sv' ? 2.8 : 2.62) : 1e9), ai = e.ain ?? me + 1.55, dr = t - e.found - 5, on = (t0) => { const q = clamp((t - t0) / 0.9, 0, 1); return q * (0.75 + 0.25 * q) * (1 - 0.10 * Math.exp(-6 * q) * Math.sin(q * 40)); }; this.lyk.stall(this.water, w % 4096, this.calm, this.sea, !B && this.vat ? [[-0.012 + 0.0040 * dr + 0.003 * Math.sin(w * 0.31), (cam.aspect < 1 ? -0.026 : -0.016) + 0.003 * Math.sin(w * 0.23 + 1), on(me)], [0.046 + 0.0036 * dr + 0.003 * Math.sin(w * 0.27 + 2), (cam.aspect < 1 ? 0.033 : 0.056) + 0.003 * Math.sin(w * 0.29 + 4), on(ai)]] : null, 1 - ramp(t, e.found + 9.75, e.found + 10.4)); } // de löses upp innan målningen har tagit över, annars hänger de som spöken över fartyget // bakom flaskan syns varken vattnet eller golvets spegling
    const qu = this.quad.material.uniforms, au = this.air.u; qu.uHaze.value = s.haze; qu.uTh.value = s.th * (1 - s.cut); qu.uTs.value = s.ts; au.uSt.value = lerp(1, 0.75, s.cut) * (B && !X ? lerp(0.52, 1, ramp(t, e.dark, e.dark + 2.4)) : 1) * (1 - 0.9 * s.clear) * clamp(1 - 2.2 * s.dawn, 0, 1) * (X ? clamp((s.c - 18) / 22, 0, 1.7) : 1); au.uBeam.value = (1 - s.pw) * (1 - s.clear); au.uN.value = Math.round(this.air.steps * (s.cut ? 0.7 : 1) * (1 - 0.45 * ramp(s.clear, 0.5, 1))); // tunn ånga i det klara ljuset klarar sig med färre steg
    const su = this.mStat.material.uniforms; this.mFloor.material.uniforms.uWet.value = B ? 1 : 0; su.uFil.value = 30 * s.lamp * on; su.uPhone.value = s.phone * 1.5; su.uTel.value = s.cut ? 0 : 1; su.uCharge.value = B ? 0.18 + 0.12 * ramp(t, e.phone + 0.8, e.drop) : 0; this.bulb.material.uniforms.uOn.value = s.lamp * on; this.bulb.material.uniforms.uUt.value = s.th * (1 - s.cut); this.bulb.material.uniforms.uTs.value = s.ts; { const T0 = e.lamp - 1.75, up = cam.aspect < 1 ? 2.3 : 1.35, ly = B && !X ? up * (1 - ramp5(t, T0, e.lamp - 0.2)) : up, q = Math.max(0, t - T0), sw = 0.011 * Math.exp(-q * 0.42) * (1 - Math.exp(-q)); su.uLy.value.set(sw * Math.sin(q * 1.85), sw * 0.6 * Math.sin(q * 1.8 + 1), ly); this.bulb.material.uniforms.uLy.value.copy(su.uLy.value); } // lampan sänks ned på sin sladd strax innan den tänds
    // ---- flaskor, etiketter, sidan ----
    const bt = this.bottle, fall = s.bottles > 1 ? clamp((e.two - t) / 1.05, 0, 1) : 0; bt.lift(1, 0.47 * fall ** 1.9); // den andra flaskan sänks ned mjukt och landar på "two"
    bt.mesh.forEach((m, k) => { const v = k < s.bottles, q = m.material.uniforms; m.visible = v; const p = q.uB.value; U.uBt.value[k].set(p.x, p.y, p.z, v ? 1 : 0); }); if (s.bottles) bt.slosh(0, s.age); if (s.bottles > 1) bt.slosh(1, s.age2, 1 - Math.exp(-Math.max(0, s.age2) / 0.06)); bt.common.uYaw.value = -0.15; bt.common.uRed.value = B ? 0 : ramp(t, e.wrong, e.wrong + 0.62);
    const pg = this.page, pu = pg.material.uniforms, t0 = B ? 0 : e.page - 0.35, t1 = t0 + 1.55; pg.visible = !B && t > t0 && t < e.found + 5; su.uPg.value.w = 0; // ett löst blad singlar ned och lägger sig bredvid flaskorna
    if (pg.visible) { const u = clamp((t - t0) / (t1 - t0), 0, 1), v = 1 - u, h = 0.5 * v ** 1.7, sw = Math.sin(u * 8.2 + 0.6) * v, p = onStool(PAGE.x + 0.1 * v + 0.085 * sw, h, PAGE.z - 0.05 * v); this.E.set(0.38 * v * Math.cos(u * 7.1), PALL.yaw + PAGE.yaw + 0.55 * v, -0.62 * Math.cos(u * 8.2 + 0.6) * v ** 0.8, 'YXZ'); pu.uM.value.compose(this.V.set(...p), this.Q.setFromEuler(this.E), this.V1.set(1, 1, 1)); pu.uFall.value = v ** 0.8; pu.uYel.value = ramp(t, e.page + 3.0, e.page + 3.55) + ramp(t, e.page + 3.72, e.page + 4.35); su.uPg.value.set(p[0], p[2], PALL.yaw + PAGE.yaw + 0.55 * v, Math.exp(-h * 26)); }
    // ---- kameran ----
    let k; if (X) { const g = clamp((Math.ceil(this.bath.n / FIELD.rows) * FIELD.d - 1.045) / 1.5, 0, 1), T = cam.aspect < 1; k = T ? { p: [0.47 + 0.68 * g, 2.42 + 0.8 * g, 5.85 + 2.1 * g], l: [0.27 + 0.68 * g, -0.36 - 0.12 * g, 0.75], f: 34, r: 0 } : { p: [0.9 + 0.7 * g, 1.98 + 0.3 * g, 5.25 + 0.95 * g], l: [0.62 + 0.72 * g, 0.44 - 0.06 * g, 0.6], f: 34, r: 0 }; } else k = this.rail(id, e, f.seg, f.len)(t); // utforskarläget: kameran backar när fältet växer, och panelen till höger får plats
    if (D.p) k = { p: D.p, l: D.l, f: D.f || 32, r: 0 }; const still = s.cut; aim(cam, k, { orbit: f.orbit, floor: 0.06, w, hand: lerp(0.005, 0.0012, still), seed: 4, aspectFit: B ? 1.75 : 1.5 }); this.k = k;
    // ---- efterbehandling ----
    P.exposure = s.exp * (D.exp || 1); P.bloom = 0.085 + 0.055 * Math.min(1, s.lamp); P.vignette = 0.30; P.grain = 0.026; P.contrast = 1.1 + 0.04 * s.pw; P.saturation = 1.06; const zf = (p) => { const m = cam.matrixWorldInverse.elements; return -(m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]); };
    if (s.cut) { const bp = onStool(...[FL.places[0][0], 0.09, FL.places[0][1] + 0.04]); let z = zf(bp); P.dof = 0.055; P.dofMax = 1; if (B) { P.focus = lerp(z + 1.1, z, ramp5(t, e.bottle + 0.1, e.label + 0.35)); } else { const pz = zf(onStool(PAGE.x, 0.002, PAGE.z + PAGE.h * (0.5 - PAGE.line) - 0.008)), q = s.sida; P.dof = lerp(P.dof, cam.aspect < 1 ? 0.5 : 0.95, q); P.bloom = lerp(P.bloom, 0.02, q); P.ca = lerp(P.ca, 0.03, q); P.contrast = lerp(P.contrast, 1.26, q); z = lerp(z, pz, ramp(t, e.page + 0.9, e.page + 2.6)); z = lerp(z, zf([-0.2, 0.70, 0.42]), ramp(t, e.found - 1.6, e.found - 0.7)); z = lerp(z, zf([0, 0.6, 0]), ramp(t, e.found, e.found + 2.6)); P.focus = z; /* skärpan följer med blicken: sidan, karets kant, vattnet */ P.dof *= 1 - ramp(t, e.found + 0.8, e.found + 4.6); } } else P.dof = 0;
    this.s = s; if (!f.rewind) this.text(t, f, s, X);
  }

  vid() { const p = this.ctx.overlay.project(this.V.set(...onStool(FL.places[0][0] + 0.078, 0.107, FL.places[0][1])), this.camera); return { x: p.x, y: p.y }; } // texten bredvid flaskan sitter fast i rummet, i höjd med talet
  text(t, f, s, X) {
    const { ctx, camera: cam } = this, O = ctx.overlay, e = f.ev, tr = ctx.tr, n = (x, d) => ctx.num(x, d), show = (a, b, i = 0.5, o = 0.45) => ramp(t, a, a + i) * (1 - ramp(t, b - o, b)); const tall = cam.aspect < 1;
    if (X) { const b = this.bath; O.put('bad.x1', { html: `${n(b.n)} <span class="unit">${tr({ sv: 'batterier', en: 'batteries' })}</span>`, cls: 'num m', x: tall ? 0.06 : 0.055, y: tall ? 0.09 : 0.085, ax: 0, ay: 0 }); const br = tall ? ' ' : '<br>'; O.put('bad.x2', { html: tr({ sv: `${n(b.lit)} av dem${br}kan bli el,${br}${n(b.s * 100, 1)} procent`, en: `${n(b.lit)} of them${br}can become electricity,${br}${n(b.s * 100, 1)} per cent` }), cls: 'cap warm', x: tall ? 0.06 : 0.058, y: tall ? 0.155 : 0.205, ax: 0, ay: 0 }); return; } // på bredden står raderna smalt till vänster om ångan och karets ljusa kant
    if (this.id === 'bad') {
      const cnt = this.bat.count(t), ut = e.equal + 2.5, yq = tall ? 0.12 : 0.155, L = tall ? 0.06 : 0.055, R = tall ? 0.94 : 0.945; // två mått på samma rad, och en tunn kall linje mellan dem
      O.put('bad.tub', { text: tr({ sv: '400 liter, 40 °C', en: '400 litres, 40 °C' }), cls: 'num s l', x: L, y: yq, ax: 0, a: show(e.tub + 0.7, ut) });
      O.put('bad.bat', { html: `<span style="display:inline-block;min-width:2.35em;text-align:right">${n(cnt)}</span> ${tr({ sv: 'batterier', en: 'batteries' })}`, cls: 'num s r', x: R, y: tall ? yq + 0.12 : yq, ax: '-100%', a: show(e.pour + 0.35, ut) });
      const el = ramp(t, e.equal + 0.05, e.equal + 0.75), ea = show(e.equal, ut); O.put('bad.linje', { html: '', cls: 'cold', x: tall ? 0.5 : 0.44, y: tall ? yq + 0.06 : yq + 0.004, w: (tall ? 40 : 27) * el, a: ea, style: 'height:calc(var(--u)*.11);background:currentColor;border-radius:1em;box-shadow:0 0 calc(var(--u)*.5) rgba(150,190,240,.55)' });
      O.put('bad.eq', { text: tr({ sv: 'lika mycket energi', en: 'the same energy' }), cls: 'sub', x: tall ? 0.5 : 0.44, y: tall ? yq + 0.035 : yq - 0.036, a: show(e.equal + 0.35, ut) });
      O.put('bad.n240', { text: tr({ sv: `240 av ${n(4180)}`, en: `240 of ${n(4180)}` }), cls: 'num m l', x: 0.05, y: tall ? 0.765 : 0.63, ax: 0, a: show(e.left, f.seg.e.t1 + 2.35) }); O.put('bad.n240b', { text: tr({ sv: 'så mycket kan högst bli el', en: 'the most that can become electricity' }), cls: 'cap l', x: 0.053, y: tall ? 0.815 : 0.715, ax: 0, a: show(e.left + 0.7, f.seg.e.t1 + 2.35) });
      O.put('bad.src', { text: tr({ sv: 'Avhandlingen, s. 52', en: 'The thesis, p. 52' }), cls: 'cap', ...this.vid(), ax: 0, a: ramp(t, e.label + 0.7, e.label + 1.5) * (1 - ramp(t, f.len - 0.5, f.len + 0.2)) }); // borta innan nästa scen har tagit över bilden
    } else {
      O.put('tillbaka.src', { text: tr({ sv: 'Avhandlingen, s. 52', en: 'The thesis, p. 52' }), cls: 'cap', ...this.vid(), ax: 0, a: ramp(t, e.land + 0.3, e.land + 0.8) * (1 - ramp(s.clear, 0.32, 0.42)) }); // kommer först när bilden har tonat in. Vit mot mörkret, mörk när ljuset har kommit
      O.put('tillbaka.src2', { text: tr({ sv: 'Avhandlingen, s. 52', en: 'The thesis, p. 52' }), cls: 'cap ink', ...this.vid(), ax: 0, a: ramp(s.clear, 0.4, 0.55) * (1 - ramp(t, e.wrong - 0.4, e.wrong + 0.1)) });
      const a2 = show(e.two + 0.1, e.page + 0.1); if (a2 > 0) { // två likadana flaskor, en klammer över båda och summan. Klammern sitter fast i korkarna. r: flaskans halva bredd, 43,5 av de 105 mm som skiljer dem åt
        const kork = (k) => O.project(this.V.set(...onStool(FL.places[k][0], 0.297, FL.places[k][1])), cam), p = kork(0), q = kork(1), r = (q.x - p.x) * 0.414, x = (p.x + q.x) / 2, y = Math.max(Math.min(p.y, q.y) - (tall ? 0.022 : 0.04), tall ? 0.09 : 0.145); // aldrig utanför bildens överkant
       
        O.put('tillbaka.klammer', { html: '', cls: 'ink', x, y, ay: 0, a: a2, w: (q.x - p.x + 2 * r) * outCubic((t - e.two - 0.1) / 0.7) * (tall ? 50 : Math.max(100, cam.aspect * 56.25)), style: 'height:calc(var(--u)*.9);border:solid currentColor;border-width:calc(var(--u)*.12) calc(var(--u)*.12) 0;border-radius:calc(var(--u)*.35) calc(var(--u)*.35) 0 0' });
        O.put('tillbaka.kg', { text: `${n(1.4, 1)} kg`, cls: 'num m ink', x, y: y - (tall ? 0.008 : 0.014), ay: '-100%', a: a2 }); }
    }
  }

  render(rt, w, f) {
    const { ctx, U, camera: cam, bat } = this, r = ctx.r, c = ctx.core, cp = this.cp.setFromMatrixPosition(cam.matrixWorld);
    if (!this.S || this.S.width !== c.w || this.S.height !== c.h) { this.S?.dispose(); this.S = hdrTarget(c.w, c.h, { depth: true, samples: Math.min(4, c.maxSamples) }); } // fyra räcker: filmkvaliteten lägger ihop åtta delbilder
    if (this.vat) this.water.update(w % 4096, { calm: this.calm, sea: this.sea, dag: this.dag, sol: this.sol, drops: this.drops }); bat.state(); bat.cull(cam, c.h);
    const fu = this.mFloor.material.uniforms, jit = f.jit || 0; fu.uJit.value = jit; this.air.u.uJit.value = jit; this.lyk.jit.value = jit; fu.uMOn.value = 0;
    if (this.mir && !this.s.cut) { this.mir.size(Math.ceil(c.w * 0.5), Math.ceil(c.h * 0.5)); this.mFloor.visible = false; this.water.mesh.visible = false; bat.mirror(true); U.uMir.value = 1; U.uGn.value = 0; U.camP.value.set(cp.x, -cp.y, cp.z); this.mir.render(r, this.scene, cam, 0.0); this.mFloor.visible = true; this.water.mesh.visible = this.vat; bat.mirror(false); U.uMir.value = 0; U.uGn.value = bat.gn; fu.tM.value = this.mir.rt.texture; fu.tMD.value = this.mir.rt.depthTexture; fu.mVP.value.copy(this.mir.vp); fu.iMVP.value.copy(this.mir.vp).invert(); fu.uMOn.value = 1; }
    U.camP.value.copy(cp); r.setRenderTarget(this.S); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam);
    this.air.render(this.S.depthTexture, cam, w % 4096); const qu = this.quad.material.uniforms; qu.tS.value = this.S.texture; qu.tD.value = this.S.depthTexture; qu.iVP.value.copy(this.air.u.iVP.value); qu.uT.value = w % 4096; qu.uAsp.value = c.aspect; qu.uNF.value.set((cam.near * cam.far) / (cam.far - cam.near), cam.far / (cam.far - cam.near)); qu.tA.value = this.air.S.texture; this.bottle.sync(this.S.texture, this.air.S.texture, cam);
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(this.top, cam);
  }

  dispose() { for (const x of [this.S, this.baked?.cyc, this.baked?.vert, this.baked?.tub, this.water, this.lyk, this.bat, this.air, this.bottle, this.U?.tNoise.value, this.stat, this.cyc, this.mStat?.material.uniforms.tPhone.value, this.mStat?.material, this.mFloor?.material, this.quad?.geometry, this.quad?.material, this.bulb?.geometry, this.bulb?.material, this.page?.geometry, this.page?.material.uniforms.tPg.value, this.page?.material, this.drop?.geometry, this.drop?.material, this.mir?.rt]) x?.dispose?.(); }
}
