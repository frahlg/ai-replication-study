// "vaxjo": en enklare idé. Skämtet från en scen 2015: passagerarna vill ha öl, inte Finland. Flytta festen närmare, så går det åt en tiondel av bränslet.
// En enda tagning framåt: från en tom estrad ner till ett hav av öl, där Birka seglar mellan två pappersflaggor.
import * as THREE from 'three';
import { clamp, lerp, ramp, ramp5, bump, smooth, outBack, noise1, TAU } from '../engine/math.js';
import { POST, hdrTarget } from '../engine/core.js';
import { aim } from '../engine/rig.js';
import { Mirror } from '../lib/ocean.js';
import { SKY_UNIFORMS, setSky } from '../lib/sky.js';
import { Ship } from '../lib/ship.js';
import { G, SOL, ljusU, brus, bordTex, kaustik } from './vaxjo-ljus.js';
import { skumKarta, bubbelTex, skumMesh, krageMesh, hattMesh, bubblor, skumKlot, skumH, OFLAK, ruttP, ruttD, ruttU } from './vaxjo-skum.js';
import { Glas, flaska, bord } from './vaxjo-glas.js';
import { fond, dis, lampor } from './vaxjo-estrad.js';
import { Oe, lyktor, skeppslampor, skuggSkepp, flagga, Skuggkarta } from './vaxjo-o.js';

const RAD = Math.PI / 180, SK = 0.0112 / 177;                      // Birka i ölet: drygt en centimeter
const KAJ = 0.1, O0 = OFLAK;                          // ön ligger en tiondel av vägen bort
const TAKT = 1.9;                                                  // slag i sekunden
// räls genom nycklar [t, v1, v2, ...]: mjuk och utan översläng
function rals(K) { const n = K.length, D = K[0].length - 1, T = K.map(() => new Array(D).fill(0)); for (let d = 1; d <= D; d++) for (let i = 1; i < n - 1; i++) { const h0 = K[i][0] - K[i - 1][0], h1 = K[i + 1][0] - K[i][0], a = (K[i][d] - K[i - 1][d]) / h0, b = (K[i + 1][d] - K[i][d]) / h1; T[i][d - 1] = a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); }
  return (t) => { if (t <= K[0][0]) return K[0].slice(1); if (t >= K[n - 1][0]) return K[n - 1].slice(1); let i = 0; while (t > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = (t - K[i][0]) / h, u2 = u * u, u3 = u2 * u; return T[0].map((_, d) => (2 * u3 - 3 * u2 + 1) * K[i][d + 1] + (u3 - 2 * u2 + u) * h * T[i][d] + (3 * u2 - 2 * u3) * K[i + 1][d + 1] + (u3 - u2) * h * T[i + 1][d]); }; }

export default class {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.004, 30); this.post = { ...POST }; }
  async load() {
    const { ctx } = this, r = ctx.r, q = ctx.q.name, low = q === 'low', S = this.scene, U = (this.U = ljusU()); this.low = low;
    U.uBr.value = brus(); this.bordRT = bordTex(r, low ? 1024 : 2048); U.uBord.value = this.bordRT.texture; U.uSk.value = skumKarta(low ? 384 : 640); U.uBt = { value: bubbelTex(low ? 512 : 1024) };
    U.uKau.value = kaustik(low ? 90000 : 260000, U.uSig.value.toArray(), skumH); this.sk = new Skuggkarta(low ? 512 : 1024); Object.assign(U, { uSkug: { value: this.sk.rt.depthTexture }, uSkM: { value: this.sk.M }, uSkOn: { value: 1 }, uSkB: { value: low ? 0 : 1 } });
    this.fond = fond(U); this.dis = dis(U, low ? 7 : 14); this.lampor = lampor(U); this.bord = bord(U, q); this.glas = new Glas(U, q); this.flaska = flaska(U, q); this.skum = skumMesh(U, { ultra: 600, high: 420, med: 340, low: 240 }[q] ?? 420); this.skumS = skumMesh(U, low ? 130 : 200); this.hatt = hattMesh(U, low ? 60 : 130); this.krage = krageMesh(U, !low); this.klot = skumKlot(U, low ? 0.35 : 1, this.glas.uYta); this.bub = bubblor(U, low ? 0.45 : 1);
    this.oe = new Oe(ctx, U, q); this.lykt = lyktor(this.oe); this.fS = flagga(ctx, U, 'Stockholm'); this.fS.position.set(-0.0268, 0, 0.0142); this.fF = flagga(ctx, U, 'Finland', -1); this.fF.position.set(0.0325, 0, -0.0140);
    this.sky = SKY_UNIFORMS(); this.ship = new Ship(ctx, { detail: 'far', sky: this.sky }); this.ship.group.scale.setScalar(SK); this.ship.lampor.visible = false; this.ship.kropp.layers.enable(1); this.ship.group.add((this.skrov = skuggSkepp())); this.slamp = skeppslampor(this.ship);
    for (const m of [this.krage, this.bub]) m.layers.enable(1); this.skumS.layers.set(1); this.mir = new Mirror(4, 4); this.mir.cam.layers.set(1); this.svart = new THREE.Color(0, 0, 0);
    S.add(this.fond, this.lampor, this.bord, this.glas.group, this.flaska, this.skum, this.skumS, this.hatt, this.krage, this.klot, this.bub, this.oe.group, this.fS, this.fF, this.ship.group, this.dis);
    await this.varm();
  }
  // rita några lägen till en pytteliten yta i förväg: grafikkortet bygger sina program, och filmen hackar inte när något nytt syns
  async varm() {
    const { ctx } = this, sh = ctx.director?.shots.find((x) => x.as === 'vaxjo'); if (!sh) return; const rt = hdrTarget(8, 8, { depth: true, samples: ctx.core.maxSamples }), e = sh.ev; this.liten = true; try { await ctx.r.compileAsync(this.scene, this.camera); } catch { /* byggs vid första bilden i stället */ }
    for (const t of [e.titel, e.seglar - 0.6, e.dans + 0.5]) { const f = { id: 'vaxjo', len: sh.len, seg: sh.seg, ev: e, rewind: true }; try { this.update(t, 0, f); this.render(rt, 0, f); } catch (x) { console.error(x); } ctx.r.setRenderTarget(null); await new Promise((r) => setTimeout(r, 0)); } this.liten = false; rt.dispose();
  }
  // ---------- kameran: avståndet minskar i jämna steg på logaritmisk skala, höjd och riktning följer med ----------
  kamera(t, e, len) {
    const key = [e.ned, e.seglar, e.finland, e.o, e.spar, e.applad, len].join(); if (this._kk !== key) { this._kk = key; const L = Math.log, n = e.ned, s = e.seglar;
      // tid, ln(avstånd), höjdvinkel, sidovinkel, glasets plats i bild (x, y, halva bilden = 1), bildvinkel
      this._r = rals([[-2, L(3.55), 6.4, 8, -0.24, -0.20, 32], [n - 1.0, L(2.85), 7.2, 8, -0.25, -0.18, 32], [n + 0.45, L(1.95), 10, 8.4, -0.26, -0.15, 33], [s - 0.15, L(0.27), 24, 9.4, -0.27, -0.20, 41], [s + 0.75, L(0.124), 26, 9.8, -0.22, -0.24, 47], [s + 1.7, L(0.083), 24, 9.8, -0.18, -0.18, 51], [e.finland, L(0.0700), 22.8, 9.8, -0.17, -0.15, 52], [e.o + 0.5, L(0.0655), 22.0, 9.4, -0.15, -0.14, 52], [e.dans + 0.4, L(0.0600), 21.2, 8.6, -0.14, -0.14, 52], [e.spar - 0.15, L(0.0585), 21, 8.4, -0.16, -0.14, 52], [e.spar + 1.3, L(0.0570), 20.8, 4.4, -0.185, -0.22, 52], [e.applad + 0.15, L(0.0561), 20.7, 4.1, -0.18, -0.215, 52], [e.slut - 0.1, L(0.0543), 20.5, 3.9, -0.09, -0.15, 52], [len, L(0.0530), 20.4, 3.8, -0.08, -0.14, 52]]); }
    return this._r(t);
  }
  // Stående skärm: längre bort och runt till vänster, så att flaskan hamnar ovanför glaset i stället för bredvid
  staende(v, ex) { const [ld, el, az, , , fv] = v, k = ramp(-ld, -0.9, 1.8), T = Math.tan((fv * RAD) / 2) / 1.75 * lerp(1.45, 1.75, k); return ex ? v : [ld + Math.log(lerp(1.0, 1.72, k)), el + 10 * k, az - 31 * k, lerp(-0.30, -0.12, k), lerp(-0.12, -0.10, k), (2 * Math.atan(T)) / RAD]; }
  // v: ln(avstånd), höjd- och sidovinkel mot glaset, glasets plats i bilden (-1..1), bildvinkel. Publikens vridning går runt glaset, mjukt begränsad
  stall(v, o, ex) {
    const cam = this.camera, asp = this.ctx.core.aspect, mjuk = (x, a, b) => (x < 0 ? -a * Math.tanh(-x / a) : b * Math.tanh(x / b)); if (asp < 1) v = this.staende(v, ex); let [ld, el, az, sx, sy, fv] = v; if (o) { az += mjuk((o.yaw || 0) / RAD, 42, 42); el -= mjuk((o.pitch || 0) / RAD, 36, el - 8); ld = clamp(ld + (o.dolly || 0), Math.log(ex ? 0.095 : 0.05), Math.log(ex ? 0.55 : 6)); }
    const D = Math.exp(ld), a = az * RAD, h = el * RAD; cam.aspect = asp; const p = [D * Math.sin(a) * Math.cos(h), D * Math.sin(h), D * Math.cos(a) * Math.cos(h)], th = Math.tan((fv * RAD) / 2) * (asp < 1.6 ? Math.min(1.6 / asp, 1.75) : 1), tw = th * asp, ya = Math.atan2(-p[0], p[2]) - Math.atan(sx * tw), pi = -h - Math.atan(sy * th);
    aim(cam, { p, l: [p[0] + D * Math.sin(ya) * Math.cos(pi), p[1] + D * Math.sin(pi), p[2] - D * Math.cos(ya) * Math.cos(pi)], f: fv, r: 0 }); cam.near = clamp(D * 0.06, 0.003, 0.12); cam.far = 30; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return D;
  }
  update(t, w, f) {
    const { ctx, U, camera: cam, post: po } = this, e = f.ev, ex = f.explore, len = f.len;
    // ---------- ljuset: strålkastaren slår till på ett ögonblick, scenens färger följer efter ----------
    const ts = t - e.spot, te = t - e.slut, glod = (x, a) => (x <= 0 ? 0 : 1 - Math.exp(-x / a)), slack = te > 0 ? Math.exp(-te / 0.055) : 1; let sp = glod(ts, 0.045) * (1 + 0.10 * Math.exp(-Math.max(ts, 0) / 0.16)) * slack, ru = (0.10 * ramp(t, -0.2, 0.4) + 0.90 * ramp(ts, 0, 0.75)) * (te > 0 ? Math.exp(-te / 0.09) : 1); if (ex) { sp = 1; ru = 1; }
    U.uSp.value = sp; U.uRu.value = ru;
    // ---------- var hon är: 0 Stockholm, 1 Finland. Tillbaka som ett gummiband ----------
    const snap0 = e.o + 0.45 * (e.dans - e.o), snap1 = e.dans - 0.05; let s = ramp5(t, e.seglar - 0.1, e.finland), ob = ramp5(t, e.o, e.o + 1.15); const sp0 = clamp((t - snap0) / (snap1 - snap0)), spand = bump(t, e.o + 0.1, snap0, snap0, snap0 + 0.02) * 0.022; if (t > snap0) s = lerp(1, KAJ, outBack(sp0, 0.9)); s += spand;
    let andel = s, gung = ramp(t, e.dans - 0.3, e.dans + 0.5), O = O0, xO = 0; if (ex) { xO = this.dragen(w); s = andel = xO; ob = 1; gung = 1; } else this._x = null;
    // ---------- kameran ----------
    const port = ctx.core.aspect < 1, v = ex ? (port ? [Math.log(0.25), 31, -21, -0.10, 0.02, 40] : [Math.log(0.163), 27, -9, -0.37, -0.285, 44]) : this.kamera(t, e, len); this.stall(v, f.orbit, ex);
    this._nl = lerp(0.06, 1, ramp(-Math.log(cam.position.length()), 1.2, 2.5)); const lys = (this.lys = ex ? 1 : 1 - ramp(t, e.slut + 0.40, e.slut + 0.72)); this.stallSkepp(t, w, s, f, e, sp, snap0, ex);
    // ---------- skärpan ----------
    const dist = (p) => { const q = new THREE.Vector3(...p).sub(cam.position), d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld); return Math.max(0.01, q.dot(d)); }, sk = this.ship.group.position, zS = dist([sk.x, 0.001, sk.z]), zO = dist([this.oe.group.position.x, 0.003, this.oe.group.position.z + 0.0092]), zF = dist([G.FX, -0.06, G.FZ]), zB = dist([0, -0.02, 0]); this._zB = dist([0, 0, 0.012]); const LL = (a, b, k) => Math.exp(lerp(Math.log(a), Math.log(b), k));
    let fo = LL(zB, zS, ramp(t, e.seglar - 0.6, e.seglar + 0.6)); fo = LL(fo, zO, ramp(t, e.o + 0.1, e.o + 0.8)); const ff = ramp5(t, e.spar - 0.15, e.spar + 0.85) * (1 - ramp5(t, e.applad, e.applad + 0.75)); fo = LL(fo, zF, ff); const Dk = cam.position.length(); po.focus = fo; const mx = ramp(-Math.log(Dk), 0.3, 2); po.dof = 0.34 * Math.pow(Dk, 0.70) * lerp(1, 1.2, mx); po.dofMax = lerp(1, 1.25, mx); const oo = ramp(t, e.o + 0.1, e.o + 0.8) * (1 - ramp(t, e.spar - 0.15, e.spar + 0.6)); po.dof *= ex ? 0.36 : lerp(1, 0.6, oo); U.uFoc.value.set(1 / po.focus, po.dof, 16 * po.dofMax); const nar = ramp(-Math.log(Dk), 0.0, 2.2);
    for (const m of [this.lampor, this.lykt, this.slamp]) { const l = m.userData.u; l.uFok.value = po.focus; l.uAp.value = m === this.lampor ? lerp(0.016, 0.0052, nar) : po.dof * po.dofMax * (16 / 540) * (this.low ? 0.35 : 1); l.uAsp.value = cam.aspect; l.uHoj.value = ctx.core.h; } this.fond.userData.u.uMj.value = lerp(0.0012, 0.045, nar) * (1 - 0.75 * ff);
    this.dis.userData.u.uDi.value = 1 - ramp(-Math.log(Dk), -0.6, 1.2); this.dis.userData.u.uJ2.value = f.jit || 0.5; this.dis.visible = this.dis.userData.u.uDi.value > 0.002 && sp > 0.002;
    // skumhatten sjunker undan medan kameran glider ner. I vidbilden är ölet lite disigare, så att det lyser som en lykta
    const hu = ex ? 0 : 1 - ramp(t, e.ned + 0.25, e.seglar - 0.15); U.uHuv.value = hu; this.hatt.visible = hu > 0; this.glas.kantd.visible = !ex && Dk > 0.8; this.fS.position.y = this.fF.position.y = -0.013 * ramp(hu, 0.35, 0.75); { const k = port ? 1.26 : 1; this.fS.children[0].scale.y = k; this.fS.userData.duk.position.y = (k - 1) * 0.0225; } if (this.low) for (const g of [this.fS, this.fF]) g.userData.duk.material.uniforms.uLag.value = 0.6 * ff;   // på högkant står flaggan högre, så att öns tallar syns
    U.uE.value.set(2.5, 2.16, 1.70).multiplyScalar(lerp(1.42, 1, ramp(-Math.log(Dk), -1.0, 0.7))); U.uSpr.value.set(1, 0.58, 0.13).multiplyScalar(lerp(0.8, 0.11, ramp(-Math.log(Dk), -1.0, 0.6)));
    U.uW.value = w % 3600; U.uJit.value = f.jit || 0.5; U.uBs.value = f.film ? 0.5 / 480 : 0;
    // ---------- dansen: lyktorna gungar, ljuset andas mjukt och bubblorna stiger i takt ----------
    const td = t - e.dans, fas = ex ? w * TAKT : td * TAKT, puls = 0.5 + 0.5 * Math.cos(fas * TAU), app = ex ? 0 : bump(t, e.applad, e.applad + 0.12, e.applad + 0.9, e.applad + 1.6);
    U.uBub.value = 0.5 * ((w % 3600) - gung * 0.80 * Math.sin(fas * TAU) / (TAU * TAKT)); U.uGlod.value = gung * (0.45 + 0.55 * puls) * 1.0;
    const P = this.oe.lykt, E = this.oe.sken, la = U.uLa.value, sum = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], og = this.oe.group; P.forEach((p, i) => { const tt = ex ? 1 : ramp(t, e.o + 0.75 + i * 0.075, e.o + 1.05 + i * 0.075), a = Math.sin(fas * Math.PI + (i % 2) * 0.5) * 0.16 * gung, tj = app * 0.13; const fl = 1 + 0.05 * noise1(w * 5 + i * 7.1) * (1 + app); E[i * 4] = a + tj * noise1(w * 23 + i * 3.1, 2) + 0.03 * Math.sin(w * 1.3 + i); E[i * 4 + 1] = a * 0.5 + tj * noise1(w * 21 + i * 5.7, 5); E[i * 4 + 2] = 5.2 * tt * lys * fl * (0.90 + 0.22 * gung * puls); const g = sum[i < 3 ? 0 : i < 9 ? 1 : 2]; g[0] += p[0]; g[1] += p[1]; g[2] += p[2]; g[3] += tt * lys * fl; }); this.lykt.geometry.attributes.iE.needsUpdate = true;
    this.oe.mat.uniforms.uTand.value = lys * ramp(t + (ex ? 99 : 0), e.o + 0.55, e.o + 0.8); this.stallO(ob, O, xO, t, w, e, gung, ex); og.updateMatrixWorld(); [3, 6, 5].forEach((n, i) => { const g = sum[i], p = new THREE.Vector3(g[0] / n, g[1] / n - 0.4, g[2] / n).applyMatrix4(og.matrixWorld); la[i].set(p.x, p.y, p.z, g[3] * 1.5e-6 * (0.86 + 0.30 * gung * puls) * ob); });
    // oljan: hela flaskan räcker till Finland
    U.uNiv.value = lerp(G.F1, G.F0, clamp(andel - Math.max(0, spand)) * 0.975); U.uFi.value = G.F1; po.exposure = lerp(1.35, 1.04, ramp(-Math.log(Dk), -1.1, 0.8));
    if (!f.rewind) this.text(t, e, port, ex, xO);
  }
  // utforskaren: reglaget dras mjukt till sin plats, och en klocka hörs för var tjugondel av vägen
  dragen(w) {
    const u = this.ctx.user, m = clamp((u.fest ?? 10) / 100, KAJ, 1), n = Math.round(m * 20); if (this._x === null || this._x === undefined) { this._x = m; this._n = n; } else this._x += (m - this._x) * (1 - Math.exp(-clamp(w - this._w, 0, 0.1) * 7)); this._w = w;
    if (n !== this._n) { this._n = n; this.ctx.snd?.bell(392 * 2 ** ([0, 2, 4, 7, 9, 12][Math.round((20 - n) / 18 * 5)] / 12), { gain: 0.07 }); } return this._x;
  }
  text(t, e, port, ex, xO) {
    const { ctx } = this, ov = ctx.overlay, tr = (sv, en) => ctx.tr({ sv, en }), ut = e.ned + 0.35, ta = bump(t, e.titel, e.titel + 0.8, ut, ut + 0.6);
    if (!ex && ta > 0) { const x = port ? 0.5 : 0.775, y = port ? 0.155 : 0.20; ov.put('vaxjo.gp', { text: tr('Forskar Grand Prix 2015', 'Researchers\u2019 Grand Prix, 2015'), cls: 'quote c', x, y, a: ta }); ov.put('vaxjo.vinst', { text: tr('Vinnare av regionfinalen i Växjö', 'Winner, regional final in Växjö'), cls: 'sub c', x, y: y + (port ? 0.034 : 0.062), a: bump(t, e.titel + 0.5, e.titel + 1.3, ut, ut + 0.6) * 0.8, scale: 0.8 }); }
    // på resan till Finland: ordet följer oljans yta neråt i flaskan
    const nb = ex ? 0 : bump(t, e.seglar + 1.0, e.seglar + 1.5, e.o + 0.1, e.o + 0.5); if (nb > 0) { const q = ov.project([G.FX + 0.046, this.U.uNiv.value, G.FZ], this.camera); ov.put('vaxjo.olja', { html: `<span style="display:inline-block;width:1.5em;height:max(1px,.07em);background:currentColor;opacity:.6;vertical-align:.30em;margin-right:.5em"></span>${tr('bränsle', 'fuel')}`, cls: 'cap l', x: q.x, y: q.y, ax: '0%', ay: '-50%', a: nb * 0.9 }); }
    const na = ex ? 1 : bump(t, e.spar + 0.75, e.spar + 1.45, e.applad + 0.55, e.applad + 1.0); if (na <= 0) return; const b = ov.project([G.FX, -0.02, G.FZ], this.camera), pr = Math.round(100 - 100 * (ex ? xO : KAJ)), x = port ? 0.30 : ex ? clamp(b.x + lerp(0.21, -0.20, ramp(b.x, 0.30, 0.34)), 0.13, 0.6) : Math.min(b.x + 0.132, 0.89), y = port ? 0.14 : ex ? 0.13 : 0.30;
    ov.put('vaxjo.proc', { html: `${ctx.num(-pr)}<span class="unit">%</span>`, cls: 'num warm c', x, y, a: na, scale: port ? 1 : ex ? 0.72 : 0.8 }); ov.put('vaxjo.vad', { text: ex ? tr('bränsle, jämfört med Finland', 'fuel, compared with Finland') : tr('bränsle', 'fuel'), cls: 'cap c', x, y: y + (port ? 0.045 : ex ? 0.066 : 0.074), a: na * 0.85 });
  }
  stallSkepp(t, w, s, f, e, sp, snap0, ex) {
    const { U, ship } = this, uu = ruttU(s), p = ruttP(uu), d = ruttD(clamp(uu)), g = ship.group, ds = (ramp5(t + 0.02, e.seglar - 0.1, e.finland) - ramp5(t - 0.02, e.seglar - 0.1, e.finland)) / 0.04, fart = ex ? 0 : t < snap0 ? clamp(ds * 3.0) : 0, bak = !ex && t > snap0 ? Math.exp(-(t - snap0) * 3.2) : 0;
    g.position.set(p[0], 0.00002 * Math.sin(w * 2.1), p[1]); g.rotation.set(0.012 * Math.sin(w * 1.7), Math.atan2(-d[1], d[0]), 0.006 * Math.sin(w * 1.3 + 1), 'YXZ'); g.updateMatrixWorld(true);
    const fy = (uu2) => (r, g, b) => new THREE.Color(r, g, b).multiplyScalar(uu2 * Math.max(sp, 0.05 * this.lys)), F = fy(36), st = { zen: F(0.013, 0.012, 0.013), mid: F(0.034, 0.026, 0.020), hor: F(0.060, 0.043, 0.028), horSun: F(0.10, 0.060, 0.032), sun: [Math.atan2(SOL.x, -SOL.z) / RAD, Math.asin(SOL.y) / RAD], sunCol: new THREE.Color(2.3, 2.0, 1.58).multiplyScalar(sp), halo: 0, stars: 0, cloud: 0, cloudLit: new THREE.Color(0, 0, 0), cloudDark: new THREE.Color(0, 0, 0), moon: 0, haze: 0 }; setSky(this.sky, st, w); ship.setTime(w).lights(ex ? 1 : 1 - ramp(t, e.slut + 0.30, e.slut + 0.62)); this.slamp.userData.u.uK.value = 0.65 * ship.u.uTand.value * this._nl;
    const y = this.glas.uYta; y.uFa.value.set(p[0], p[1], d[0], d[1]); y.uFv.value.set(fart, 0, 0, 0); const kv = this.bub.material.uniforms.uKv.value, us = clamp(ruttU(Math.max(0, s - 0.09))); kv.set(us, bak * 0.0026, (t - snap0) * 34, ex ? 0.7 : 1); y.uKv.value.copy(kv);
  }
  stallO(ob, O, xO, t, w, e, gung, ex) {
    const g = this.oe.group, U = this.U; let x = O[0], z = O[1]; if (ex) { const a = ruttP(ruttU(KAJ)), b = ruttP(ruttU(xO)); x += b[0] - a[0]; z += b[1] - a[1]; }
    const k = ex ? 1 : ob; g.position.set(x, lerp(-0.0135, 0, k) + 0.00022 * Math.sin(clamp((t - e.o - 1.0) / 0.9) * TAU) * (1 - clamp((t - e.o - 1.0) / 0.9)), z); g.visible = k > 0.001; U.uO.value.set(x, z, smooth(clamp((k - 0.25) / 0.6)), ex ? 0 : 1 - ramp(k, 0.12, 0.75)); this.krage.visible = U.uO.value.z > 0.001;
    const y = this.glas.uYta, tr = t - e.o - 0.35; y.uRing.value.set(x, z, ex || tr < 0 ? 0 : Math.exp(-tr * 1.5) * clamp(tr * 5), 0.006 + Math.max(tr, 0) * 0.021);
  }
  render(rt, w, f) {
    const r = this.ctx.r, c = this.ctx.core, S = this.scene, D = this.camera.position.length(), kn = ramp(-Math.log(D), -0.15, 0.25), nara = kn > 0 || this.liten, y = this.glas.uYta; this.U.uSkOn.value = kn; this.klot.visible = this.bub.visible = nara; if (nara) { this.sk.render(r, S); const q = this.ctx.q.mirror * (this.liten ? 0.05 : 0.8); this.mir.size(c.w * q, c.h * q); this.mir.render(r, S, this.camera, 0.00002); y.uMi.value = this.mir.rt.texture; y.uMiVP.value.copy(this.mir.vp); y.uMiPa.value = kn; } else { y.uMiPa.value = 0; y.uMi.value = this.U.uBr.value; }
    { const S = this.liten ? 32 : { ultra: 720, high: 512, med: 448, low: 320 }[this.ctx.q.name] ?? 512, { focus, dof, dofMax } = this.post, z = this._zB + 0.041; this.glas.djup(r, this.camera, c.w, c.h, S, Math.min(Math.abs(1 / focus - 1 / z) * dof, 1) * 16 * dofMax * (c.h / 1080) * 1.2); }
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(S, this.camera);
  }
  dispose() {
    const sett = new Set(), bort = (x) => { if (x?.dispose && !sett.has(x)) { sett.add(x); x.dispose(); } }; for (const m of [this.slamp, this.skrov]) { m.removeFromParent(); bort(m.geometry); bort(m.material); } this.ship.dispose();
    this.scene.traverse((o) => { bort(o.geometry); for (const m of [].concat(o.material || [])) { for (const k in m.uniforms || {}) { const v = m.uniforms[k]?.value; if (v?.isTexture && !v.isRenderTargetTexture) bort(v); } bort(m); } }); bort(this.glas); bort(this.bordRT); bort(this.sk); bort(this.mir.rt); this.scene.clear();
  }
  static explore = { vaxjo: { at: 'dans', title: { sv: 'Hur långt till festen?', en: 'How far to the party?' }, hint: { sv: 'I samma fart tar en tiondel av vägen en tiondel av bränslet. Flytta ön.', en: 'At the same speed, a tenth of the way takes a tenth of the fuel. Move the island.' }, controls: [{ key: 'fest', type: 'range', min: 10, max: 100, step: 1, value: 10, unit: '%', label: { sv: 'Av vägen till Finland', en: 'Of the way to Finland' } }] } };
}
