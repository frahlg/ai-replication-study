// glas: ett års bränsle. Fartyget är av glas, och 109 000 korn, ett per MWh, strömmar genom henne. Nästan hälften rinner ut, upp genom skorstenen och ned i havet.
import * as THREE from 'three';
import { POST } from '../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth, outCubic, inOutCubic, fbm1, TAU } from '../engine/math.js';
import { rail, aim } from '../engine/rig.js';
import { SKY, SKY_UNIFORMS, setSky } from '../lib/sky.js';
import { glasU } from './glas-ljus.js';
import { GlasSkepp } from './glas-skepp.js';
import { GlasHav } from './glas-hav.js';
import { Korn, U as BAN } from './glas-korn.js';
import { Dis } from './glas-dis.js';
import { text } from './glas-text.js';

const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k), VARV = 3.2, MITT = new THREE.Vector3(-30, 14, 0); // propellerns fart i radianer per sekund, och skärpans mitt
const HIMMEL = { ...SKY.blue, zen: C('#040c24', .50), mid: C('#0b2350', .62), hor: C('#24558f', .46), horSun: C('#7ea9c4', .62), sun: [14, -2.6], sunCol: C('#ff9a66', 1), halo: .05, stars: .8, cloud: .40, cloudLit: C('#566a96', .42), cloudDark: C('#0d1c3a', .55), haze: 1 };

// höjden har en egen kurva som aldrig skjuter över: så länge linsen är delad ska fartygets vattenlinje och linsens falla ihop
function stig(K) { const s = K.slice(1).map((k, i) => (k[1] - K[i][1]) / (k[0] - K[i][0])), m = K.map((k, i) => (i && i < K.length - 1 && s[i - 1] * s[i] > 0 ? (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]) : 0)); return (t) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = clamp((t - K[i][0]) / h), v = u * u, w = v * u; return (2 * w - 3 * v + 1) * K[i][1] + (w - 2 * v + u) * h * m[i] + (3 * v - 2 * w) * K[i + 1][1] + (w - v) * h * m[i + 1]; }; }

export default class Glas {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.spegel = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(32, 16 / 9, .5, 60000); this.post = { ...POST }; this.railar = {}; }
  async load() {
    const { ctx } = this, sky = (this.sky = SKY_UNIFORMS()), U = (this.U = glasU(sky)); setSky(sky, HIMMEL, 0);
    this.hav = new GlasHav(ctx, U); await new Promise((r) => setTimeout(r)); this.skepp = new GlasSkepp(ctx, U); await new Promise((r) => setTimeout(r)); this.flows = await ctx.json('flows'); this.korn = new Korn(ctx, U, this.flows); this.dis = new Dis(ctx, U, this.korn); this.hav.E.uMoln.value = this.dis.moln.rt.texture;
    this.scene.add(...this.hav.mesh, ...this.skepp.mesh, ...this.korn.mesh, ...this.dis.mesh); this.dela = [this.skepp.over, this.skepp.kantO, this.skepp.ruta, ...this.skepp.det.mesh, this.korn.over]; // det här syns också i vattnets spegel
    this.nere = [this.skepp.under, this.skepp.kantU, this.korn.under];                                                                          // och det här ligger under ytan
  }
  ral(e, len) {
    const k = e.fuel + '|' + e.funnel; if (this.railar[k]) return this.railar[k];
    const K = [{ t: -.8, p: [66, .30, 236], l: [-10, 25, 0], f: 32 }, { t: e.speed, p: [28, .30, 232], l: [-15, 25.5, 0], f: 32 }, { t: e.funnel - .9, p: [-22, .34, 224], l: [-21, 26, 0], f: 32.5 },
      { t: e.sea - .5, p: [-62, 14, 208], l: [-27, 27, 0], f: 34 }, { t: e.sea + 1.2, p: [-92, 32, 188], l: [-32, 26, 3], f: 35.5 }, { t: e.half, p: [-112, 41, 172], l: [-35, 25, 5], f: 36 }, { t: 18.6, p: [-122, 44, 156], l: [-39, 27, 5], f: 36.5 }, { t: len + 1.4, p: [-130, 45, 136], l: [-46, 34, 8], f: 38 }], r = rail(K), y = stig(K.map((k) => [k.t, k.p[1]]));
    return (this.railar[k] = (t) => { const v = r(t); v.p[1] = y(t); return v; });
  }
  update(t, w, f) {
    const { ctx, camera: cam, U } = this, e = f.ev, P = Object.assign(this.post, POST), X = !!f.explore, D = f.shot === 'lab' ? ctx.user : {}, len = f.len, H = ctx.core.h, van = f.shot === 'lab' ? 0 : Math.max(0, w - (f.abs ?? w)); cam.aspect = ctx.core.aspect; this.f = f; this.w = w;
    const k = this.ral(e, len)(t); if (D.kam) { k.p = D.kam.slice(0, 3); k.l = D.kam.slice(3, 6); k.f = D.kam[6] || 40; } aim(cam, k, { hand: .10, w, seed: 3, orbit: f.orbit, floor: 1.5 });
    setSky(this.sky, HIMMEL, w); const tf = (this.tf = Math.tan((cam.fov * Math.PI) / 360)); U.uW.value = w % 3600; U.uT.value = X ? 99 : t; U.uTan.value.set(tf * cam.aspect, tf); this.kamera(cam, ctx.core.w, H, 0);
    const dl = 7.5, yc = cam.position.y; U.uLens.value.set(Math.max(0, yc - .40) / dl, .0065, yc < dl * tf * 1.6 + 1 ? 1 : 0, dl); this.hav.E.uPlatt.value = 1 - ramp(yc, 1, 7); U.uKall.value = D.kall ?? lerp(1.12, 1.65, 1 - ramp(yc, 1, 12)); U.uGlas.value = D.glas ?? 1; U.uSida.value = 1 - ramp(yc, .6, 4.4);
    // ---- berättelsen: strömmarna öppnas en i taget ----
    const K = this.korn.U, E = this.flows.energy, G = (a, d) => (X ? 1 : outCubic(clamp((t - a) / d))) * 1.05, half = X ? 1 : ramp(t, e.half - .1, e.half + 1.3), F = (K.uF.value = [G(e.speed, 2.0), G(e.el, 2.0), G(e.heat, 2.4), G(e.funnel, 3.4), G(e.sea, 3.0), G(e.fuel + 1.8, 2.5)]), gn = F.map((x) => clamp(x));
    K.uIn.value = X ? 1 : .15 + .21 * smooth(clamp((t - e.fuel + .1) / 2.2)); const kvar = [E.prop, E.el, E.reused, E.exhaust, E.cooling, E.other].reduce((s, g, i) => s + g * (1 - gn[i]), 0) / E.fuel; K.uTank.value = X ? .34 : .34 + .66 * kvar * (1 - .35 * smooth(clamp((t - e.fuel) / 2.4)));
    const inre = lerp(1, .22, half), ut = lerp(1, 1.35, half); K.uLysa.value = [inre, inre, inre, ut, ut, inre * .8]; const g = ramp(t, e.speed - .5, e.speed + 1.6), I = X ? t : (() => { const a = clamp((t - e.speed + .5) / 2.1); return 2.1 * (a ** 3 - a ** 4 / 2) + Math.max(0, t - e.speed - 1.6); })(); K.uProp.value = this.skepp.U.uProp.value = VARV * (I + (X ? 1 : g) * van); K.uVarv.value = VARV;
    U.uGas.value = ramp(F[3], .22, .42); this.skepp.U.uEl.value.x = X ? 1 : clamp((t - e.el - .35) / 2.0); this.skepp.U.uDimma.value = lerp(1, .35, half); K.uBoke.value = 420; K.uFokus.value = cam.position.distanceTo(MITT);
    // utforska: energi eller arbete. Bytet är mjukt och kornen slocknar till grått
    if (X) { const v = +ctx.user.arbete ? 1 : 0; if (v !== this.arbV) { if (this.arbV !== undefined) ctx.snd?.bell?.(v ? 196 : 294, { gain: .05 }); this.arb0 = this.arbV === undefined ? v : this.arbK; this.arbW = w; this.arbV = v; } this.arbK = lerp(this.arb0, v, smooth(clamp((w - this.arbW) / 1.6))); } else { this.arbV = undefined; this.arbK = 0; } K.uArb.value = this.arbK; const mt = 1 - .62 * this.arbK;
    // ---- strömmarnas ljus på glaset och i vattnet. I början är det eldens ----
    const L = (i, a, r, b, c, s) => { U.uLa.value[i].set(...a, r); U.uLb.value[i].set(...b); U.uLc.value[i].set(c[0] * s, c[1] * s, c[2] * s); }, va = [1, .56, .22], mo = X ? 1 : ramp(t, e.fuel + 1.0, e.fuel + 2.6), eld = X ? 0 : (1 - clamp((t + .2) / 2.6)) ** 1.6, glod = X ? 0 : Math.exp(-Math.max(0, t) * 1.5) * 5;
    L(0, [-4, -4.8, 0], 5 + 40 * eld, [43, -4.8, 0], va, (.30 + .35 * kvar) * inre + glod); L(1, [-39, -1.5, 0], 6.5, [-17, -1.5, 0], va, 1.15 * mo * lerp(1, .5, half)); L(2, [-34, 6, 0], 4.2, [-38, 42, 0], va, .75 * gn[3] * ut * mt); L(3, [-40, 46, 0], 9, [-66, 64, 1], va, .55 * gn[3] * ut * mt); L(4, [-46, -4.6, 0], 5, [-84, -4.1, 0], va, .30 * gn[0] * inre); L(5, [-28, -4.5, 17], 8, [-46, -8, 33], va, .50 * gn[4] * ut * mt); L(6, [-52, 16, 0], 9, [44, 16, 0], [1, .66, .36], .16 * gn[1] * inre);
    const ed = this.dis.eld; ed.visible = eld > .002; if (ed.visible) { const a = ctx.overlay.project([-4, -4.8, 0], cam), b = ctx.overlay.project([43, -4.8, 0], cam); ed.material.uniforms.uEld.value = eld; ed.material.uniforms.uMal.value.set((a.x + b.x) / 2, 1 - (a.y + b.y) / 2, Math.abs(b.x - a.x) * .5 * cam.aspect, .02); }
    // ---- plymen: vinden vänder mot kameran när allt som läcker ut har lyst upp ----
    // före vändpunkten bär kornen ljuset och molnen är tunna, så att en GWh lyser ungefär lika mycket var den än rinner
    const vi = X ? 0 : ramp5(t, e.half + .6, len + .4), V0 = [-60, -30, 215, vi], pu = this.dis.plym.u, mu = this.dis.moln.u; K.uVind.value.set(...V0); this.dis.vind(V0); const fram = (k, u0) => clamp((BAN.ut + F[k] * (1 - BAN.ut) - u0) / (1 - u0)); const front = (g) => g + .36 * g ** 5; pu.uFro.value = X ? 1.4 : front(fram(3, BAN.topp)); mu.uFro.value = X ? 1.4 : front(fram(4, BAN.skrov)); { const g = this.arbK * .8, q = X ? 1 : lerp(.40, 1, half); pu.uTon.value.set(lerp(ut, .16, g), lerp(ut, .36, g), lerp(ut, 1.05, g)); mu.uTon.value.copy(pu.uTon.value).multiplyScalar(lerp(1.15, 1, half)); pu.uTon.value.multiplyScalar(q); }
    pu.uVit.value = X ? 0 : ramp(t, e.half + 2.6, len - 1.2); this.dis.pm.visible = pu.uFro.value > .001; this.hav.E.uMolnPa.value = mu.uFro.value > .001 ? 1 : 0;
    const vit = X ? 0 : ramp(t, len - (cam.aspect < 1 ? 1.45 : 1.90), len - .10); this.dis.vit.visible = vit > .001; this.dis.vit.material.uniforms.uDis.value = vit;
    this.hav.linje.material.uniforms.uLinje.value = 1 - ramp(eld, .25, .6); P.exposure = 1; P.saturation = lerp(lerp(1.20, 1.08, vit), 1.42, eld); P.vignette = lerp(.30, .10, Math.max(eld, vit)); P.bloom = lerp(.10, .13, eld);
    if (D.sol !== undefined) this.korn.mesh.forEach((m) => { m.visible = false; });
    text(this, t, w, f);
  }
  kamera(cam, W, H, spegel) { const U = this.U, m = cam.matrixWorld.elements; U.uRes.value.set(W, H); U.uPix.value = H * .5 * cam.projectionMatrix.elements[5]; U.uRi.value.set(m[0], m[1], m[2]); U.uUp.value.set(m[4], m[5], m[6]); U.uFw.value.set(-m[8], -m[9], -m[10]); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uSpegel.value = spegel; }
  render(rt, w, f) {
    const { ctx, camera: cam, U, hav } = this, r = ctx.r, c = ctx.core, q = ctx.q.mirror; hav.sim.update(w + 40);
    const on = cam.position.y > .6; hav.sea.u.reflOn.value = 0;
    if (on) { const m = hav.spegel, W = Math.round(c.w * q), H = Math.round(c.h * q), lens = U.uLens.value.z; m.size(W, H); U.uLens.value.z = 0; const ms = this.scene.children, dolda = []; for (const x of ms) if (!this.dela.includes(x) && x.visible) { x.visible = false; dolda.push(x); }
      this.kamera(cam, W, H, 1); m.render(r, this.scene, cam); dolda.forEach((x) => { x.visible = true; }); this.kamera(cam, c.w, c.h, 0); U.uLens.value.z = lens; }
    hav.sea.mesh.visible = on; hav.sea.update(cam, w, f, on ? hav.spegel : null);
    if (this.dis.pm.visible) this.dis.plym.render(f?.jit || 0); if (hav.E.uMolnPa.value) this.dis.moln.render(f?.jit || 0);
    // det som ligger under ytan ritas för sig, så att vågorna kan bryta bilden av det
    const dj = hav.djup, nere = this.nere.filter((x) => x.visible), upp = this.scene.children.filter((x) => x.visible && !nere.includes(x)); if (dj.width !== c.w || dj.height !== c.h) dj.setSize(c.w, c.h);
    upp.forEach((x) => { x.visible = false; }); r.setRenderTarget(dj); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam); upp.forEach((x) => { x.visible = true; });
    nere.forEach((x) => { x.visible = false; }); r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, cam); nere.forEach((x) => { x.visible = true; });
  }
  dispose() { this.dis.dispose(); this.hav.dispose(); this.skepp.dispose(); this.korn.dispose(); }
  static prov = { glas: [16.5, 20.4] };
  static explore = { glas: { at: 17, title: { sv: 'Energi eller arbete', en: 'Energy or work' }, hint: { sv: 'Nästan hälften av energin läcker ut som värme.', en: 'Almost half of the energy leaks out as heat.' }, controls: [{ key: 'arbete', type: 'choice', value: 0, options: [{ value: 0, label: { sv: 'Energi', en: 'Energy' } }, { value: 1, label: { sv: 'Arbete', en: 'Work' } }] }] } };
}
