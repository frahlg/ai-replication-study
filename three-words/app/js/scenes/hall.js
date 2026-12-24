// Den mörka salen. Två scener i samma rum:
//   vatskor  (hall-vatskor.js)  112 kolvar som kokar, en dator som letar, bensen kvar
//   notan    (hall-notan.js)    två mätare, åtta motorer, en maskin som gissar
// hall-glas.js: rummet och glaset i GLSL. hall-bygg.js: former, texturer och små hjälpmedel.
// Allt är en ren funktion av scenens tid t och världens tid w.
import * as THREE from 'three';
import { POST, hdrTarget } from '../engine/core.js';
import { studioEnv } from '../lib/studio.js';
import { Mirror } from '../lib/ocean.js';
import { hallU, shellMat, floorMat, ROOM } from './hall-glas.js';
import { noiseTex } from './hall-bygg.js';
import { vatskor, exploreA } from './hall-vatskor.js';
import { notan, exploreB } from './hall-notan.js';

export default class Hall {
  constructor(ctx, mod) { this.ctx = ctx; this.mod = mod; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 60); this.post = { ...POST }; this.rails = {}; }

  async load() {
    const { ctx } = this, S = this.scene, q = ctx.q, u = this.u = hallU(); u.uN.value = noiseTex(ctx); this.low = q.name === 'low';
    // reflektioner för metall: samma ljuslister och fönster som i salen, lite starkare
    this.envMap = studioEnv(ctx, 'hall', { bg: (y) => (y > 0 ? [0.010, 0.014, 0.022] : [0.004, 0.005, 0.007]), sigma: 0.01, boxes: [{ p: [-9, 16, 4], s: [3, 40], k: 5, c: [1, 0.96, 0.9] }, { p: [10, 15, -6], s: [2.4, 40], k: 4, c: [1, 0.96, 0.9] }, { p: [-34, 6, 6], s: [12, 22], k: 0.9, c: [0.42, 0.62, 1] }, { p: [34, 8, -8], s: [16, 20], k: 0.6, c: [0.42, 0.62, 1] }, { p: [6, -14, 8], s: [10, 10], k: 1.6, c: [1, 0.5, 0.18] }].map((b) => ({ ...b, l: [0, 0, 0] })) });
    const box = new THREE.BoxGeometry(ROOM.x * 2, ROOM.y, ROOM.z1 - ROOM.z0); box.translate(0, ROOM.y / 2, (ROOM.z0 + ROOM.z1) / 2); box.setIndex(Array.from(box.index.array).filter((_, i) => Math.floor(i / 6) !== 3)); // utan botten: där ligger golvet
    this.shell = {}; this.floor = {}; this.mir = new Mirror(4, 4); this.uF = { ...u, uMir: { value: this.mir.rt.texture }, uMirVP: { value: this.mir.vp }, uMirPx: { value: new THREE.Vector2() }, uGlow: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(0, 0, 0, 1)] }, uGlowC: { value: [new THREE.Color(), new THREE.Color()] }, uBare: { value: 0 } };
    const fg = new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z1 - ROOM.z0); fg.rotateX(-Math.PI / 2); fg.translate(0, 0, (ROOM.z0 + ROOM.z1) / 2);
    for (const k of ['KOLVAR', 'NOTAN']) { const s = (this.shell[k] = new THREE.Mesh(box, shellMat(u, k))), fl = (this.floor[k] = new THREE.Mesh(fg, floorMat(this.uF, k))); s.frustumCulled = fl.frustumCulled = false; s.renderOrder = -5; fl.renderOrder = 5; S.add(s, fl); }
    this.A = new THREE.Group(); this.B = new THREE.Group(); this.noMirror = []; S.add(this.A, this.B);
    await Promise.all([this._loadA(), this._loadB()]);
    try { await ctx.r.compileAsync(S, this.camera); } catch { /* byggs vid första bilden i stället */ }
    await this._warm();
  }
  // rita några lägen till en pytteliten yta i förväg: grafikkortet bygger färdigt sina program, och filmen hackar inte när en ny sak syns
  async _warm() {
    const { ctx } = this, rt = hdrTarget(8, 8, { depth: true, samples: ctx.core.maxSamples }); this.mirK = 0.1;
    for (const [id, ts] of [['vatskor', [3, 7.6, 14, 25]], ['notan', [5, 12.7, 13.4, 17.5, 23.4, 30.6, 33]]]) { const sh = ctx.director?.shots.find((s) => s.as === id); if (!sh) continue; for (const t of ts) { const f = { id, len: sh.len, seg: sh.seg, ev: sh.ev, rewind: true }; try { this.update(t, 0, f); this.render(rt, 0, f); } catch (e) { console.error(e); } ctx.r.setRenderTarget(null); await new Promise((r) => setTimeout(r, 0)); } }
    this.mirK = 1; rt.dispose();
  }
  update(t, w, f) {
    this.camera.aspect = this.ctx.core.aspect; const A = f.id !== 'notan'; this.isA = A; this.A.visible = A; this.B.visible = !A;
    this.shell.KOLVAR.visible = this.floor.KOLVAR.visible = A; this.shell.NOTAN.visible = this.floor.NOTAN.visible = !A; if (A) this._vatskor(t, w, f); else this._notan(t, w, f); this.u.uPa.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.ctx.core.h;
  }
  render(rt, w, f) {
    const { r, core: c, q } = this.ctx, u = this.u, S = this.scene, m = q.mirror * (this.isA ? 0.72 : 1), /* golvet suddar ändå speglingen */ low = this.low, ultra = q.name === 'ultra', fl = this.floor[this.isA ? 'KOLVAR' : 'NOTAN'];
    this.mir.size(c.w * m * (this.mirK ?? 1), c.h * m * (this.mirK ?? 1)); this.uF.uMirPx.value.set(1 / this.mir.rt.width, 1 / this.mir.rt.height); this.uF.uMir.value = this.mir.rt.texture;
    // spegelbilden: färre studsar i glaset, svagare taklister (annars ser golvet ut som en väg)
    const hide = [fl, this.land, ...this.noMirror].filter((o) => o.visible), st = u.uStrip.value; hide.forEach((o) => (o.visible = false)); u.uNE.value = q.name === 'ultra' ? 4 : 3; u.uKN.value = low ? 0 : 1; u.uNB.value = low ? 0 : 4; u.uStrip.value = st * (this.stripMir ?? 0.3); const bx = u.uBars.value.x, by = u.uBars.value.y; if (this.isA) u.uBars.value.multiplyScalar(0.3); const sk = this.isA ? this.signs.map((g) => g.u.k.value) : []; sk.forEach((k, i) => (this.signs[i].u.k.value = k * 0.05)); // skyltarnas spegelbild ligger under undertexten
    // förskjuten lins: spegelkameran är upp och ned och ser höger som vänster, så sidledsförskjutningen byter tecken
    const pm = this.camera.projectionMatrix.elements, e8 = pm[8], sh = u.uRes.value.z; pm[8] = -e8; u.uRes.value.z = 0; this.mir.render(r, S, this.camera); pm[8] = e8; u.uRes.value.z = sh; hide.forEach((o) => (o.visible = true)); u.uStrip.value = st; u.uBars.value.set(bx, by); sk.forEach((k, i) => (this.signs[i].u.k.value = k));
    u.uNE.value = low ? 4 : ultra ? 9 : 7; u.uKN.value = low ? 1 : ultra ? 7 : 4; u.uNB.value = low ? 3 : 8; r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(S, this.camera);
  }
  dispose() { const seen = new Set(), kill = (x) => { if (x?.dispose && !seen.has(x)) { seen.add(x); x.dispose(); } }; this.scene.traverse((o) => { kill(o.geometry); for (const m of [].concat(o.material || [])) kill(m); }); this.mir.rt.dispose(); for (const k of ['uSt', 'uAir', 'uBub', 'uLand', 'uDay']) kill(this.u[k].value); this.signs?.forEach((s) => kill(s.u.m.value)); this.texB?.forEach(kill); this.kvl?.dispose(); }
  static explore = { vatskor: exploreA, notan: exploreB };
}
Object.assign(Hall.prototype, vatskor, notan);
