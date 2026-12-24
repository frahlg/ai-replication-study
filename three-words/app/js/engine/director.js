// Regissören: vet vilken tagning som gäller vid tiden t, och hur två tagningar blandas i en övergång.
//
// En TAGNING (shot) är en bit av tidslinjen: { id, mod, as, start, end, t0, map, seg, ev, len, trans, rewind }.
//   mod    modulen som ritar (samma modul kan rita flera tagningar, bara en instans finns)
//   as     vilken scen modulen ska spela (skickas som f.id)
//   t0     filmtid då scenens lokala tid är 0
//   map    valfri funktion lokal tid -> scenens tid. Så spolas filmen baklänges genom sina egna scener.
import { smooth } from './math.js';
import { POST, mixPost } from './core.js';

export class Director {
  constructor(core, ctx, shots, modules) {
    this.core = core; this.ctx = ctx; this.shots = shots; this.modules = modules; this.inst = new Map();
    this.duration = shots.reduce((m, s) => Math.max(m, s.end), 0); ctx.director = this;
  }
  at(t) { const on = this.shots.filter((s) => t >= s.start && t < s.end); if (!on.length) return t < this.shots[0].start ? [this.shots[0]] : [this.shots[this.shots.length - 1]]; return on.slice(-2); }

  async prepare(mod) {
    if (!this.inst.has(mod)) this.inst.set(mod, this._bygg(mod));
    return this.inst.get(mod).ready;
  }
  // Modulen får ett eget sammanhang som märker om språket läses medan scenen byggs. Då är text målad i själva bilden, och scenen måste byggas om vid språkbyte.
  _bygg(mod) {
    const c = this.ctx, slot = { obj: null, ready: null, lang: c.lang, sprak: false }, marks = () => { if (!slot.obj) slot.sprak = true; };
    const own = Object.create(c, { lang: { enumerable: true, get: () => (marks(), c.lang) }, tr: { enumerable: true, value: (x) => (marks(), c.tr(x)) }, num: { enumerable: true, value: (x, d) => (marks(), c.num(x, d)) } });
    slot.ready = (async () => { const m = await this.modules[mod](); const o = new m.default(own, mod); o.post = o.post || { ...POST }; await o.load?.(); slot.obj = o; return o; })();
    return slot;
  }
  // vilka scener har text på fel språk målad i bilden? De som syns vid tiden t kommer först
  gamla(t = 0) { const fel = (m) => { const s = this.inst.get(m); return s?.obj && s.sprak && s.lang !== this.ctx.lang; }; return [...new Set([...this.at(t).map((s) => s.mod), ...this.inst.keys()])].filter(fel); }
  // bygg en ny instans vid sidan av och byt när den är färdig, så att bilden aldrig blir svart
  async byggOm(mod) { const old = this.inst.get(mod), slot = this._bygg(mod); await slot.ready; this.inst.set(mod, slot); old?.obj?.dispose?.(); return slot.obj; }
  // ladda det som behövs vid tiden t (och strax efter)
  async prepareAt(t, ahead = 0) { const m = new Set(this.shots.filter((s) => s.end > t && s.start < t + Math.max(ahead, .001)).map((s) => s.mod)); for (const x of m) await this.prepare(x); }
  obj(mod) { return this.inst.get(mod)?.obj || null; }
  dispose(mod) { const s = this.inst.get(mod); if (s?.obj) { s.obj.dispose?.(); this.inst.delete(mod); } }

  _frame(shot, t, w, frame) {
    const lt0 = t - shot.t0, lt = shot.map ? shot.map(lt0) : lt0;
    return [lt, shot.map && !shot.live ? shot.w0 + lt : w, { explore: false, film: false, ...frame, id: shot.as, shot: shot.id, seg: shot.seg, ev: shot.ev || {}, len: shot.len, abs: t, u: lt / shot.len, rewind: !!shot.rewind, real: lt0, falskt: shot.falskt }];
  }
  // kör en tagning: uppdatera till lokal tid och rita till ytan rt, med skärpedjup. Returnerar textur.
  _run(shot, t, w, rt, out, jit, frame) {
    const o = this.obj(shot.mod), core = this.core; if (!o) return { tex: core.black, post: POST };
    const [lt, lw, f] = this._frame(shot, t, w, frame);
    o.update(lt, lw, f); if (shot.tweak) shot.tweak(o, lt, f);
    const post = { ...POST, ...o.post }, cam = o.camera, r = core.r;
    if (cam && frame.jx !== undefined) { cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] += (frame.jx * 2) / core.w; cam.projectionMatrix.elements[9] += (frame.jy * 2) / core.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
    if (o.render) o.render(rt, lw, f); else { r.setRenderTarget(rt); r.setClearColor(o.clear ?? 0x000000, 1); r.clear(); r.render(o.scene, cam); }
    r.setRenderTarget(null);
    return { tex: cam ? core.dof(rt, cam, post, out, jit) : rt.texture, post };
  }
  // rita en enda tagning till en egen yta (används för att måla av en scen på ett papper)
  still(shotId, lt, w, rt, out, extra = {}) { const s = this.shots.find((x) => x.id === shotId) || { ...extra.shot }; return this._run({ ...s, t0: 0, map: null }, lt, w, rt, out, 0, { film: true, still: true, ...extra }); }

  // HDR-bild för en tidpunkt. frame: { orbit, user, hold, film, jx, jy }
  compose(t, w, frame = {}) {
    const on = this.at(t), core = this.core, jit = frame.jit || 0;
    if (on.length === 1) { const a = this._run(on[0], t, w, core.A, core.D, jit, frame); return { tex: a.tex, post: a.post, ids: [on[0].id] }; }
    const [a, b] = on, tr = b.trans || {}, raw = Math.min(1, Math.max(0, (t - b.start) / Math.max(1e-3, a.end - b.start))), u = tr.linear ? raw : smooth(raw);
    const A = this._run(a, t, w, core.A, core.D, jit, { ...frame, leaving: raw });
    if (!this.P2 || this.P2.width !== core.w || this.P2.height !== core.h) { this.P2?.dispose(); this.P2 = core.C.clone(); }
    const B = this._run(b, t, w, core.B, this.P2, jit, { ...frame, entering: raw });
    // tagningarna har olika exponering: räkna in den före blandningen, så att övergången sker i bildens ljus och inte i scenens
    const tex = core.mix(A.tex, B.tex, { ...tr, u, ea: A.post.exposure, eb: B.post.exposure }, core.C);
    return { tex, post: { ...mixPost(A.post, B.post, u), exposure: 1 }, ids: [a.id, b.id], u };
  }

  draw(t, w, frame = {}) {
    const core = this.core; core.r.info.reset(); this.ctx.overlay?.begin();
    const c = this.compose(t, w, frame); this.ctx.overlay?.end(); core.finish(c.tex, c.post, Math.round(t * 60) / 60); return c.ids;
  }

  // Filmkvalitet: n delbilder över slutartiden ger rörelseoskärpa, kantutjämning och mjukt skärpedjup på en gång
  drawFilm(t, w, { n = 8, fps = 30, shutter = 0.5, frame = {} } = {}) {
    if (n <= 1) return this.draw(t, w, { ...frame, film: true });
    const core = this.core; core.r.info.reset(); core.accumBegin(); let post;
    for (let i = 0; i < n; i++) {
      const dt = ((i + 0.5) / n - 0.5) * (shutter / fps), jx = halton(i + 1, 2) - 0.5, jy = halton(i + 1, 3) - 0.5;
      this.ctx.overlay?.begin();
      const c = this.compose(t + dt, w + dt, { ...frame, film: true, jx, jy, jit: i / n }); core.accumAdd(c.tex, 1 / n); post = c.post;
    }
    this.texter(t, w, { ...frame, film: true }); // texten ska stå exakt i bildrutans mitt: kör uppdateringen en gång till utan att rita
    core.finish(core.ACC.texture, post, Math.round(t * 60) / 60);
  }

  // Bara texten ovanpå, bilden står kvar. Filmrenderaren byter språk så här när 3D-bilden är densamma på båda språken.
  texter(t, w, frame = {}) { this.ctx.overlay?.begin(); for (const s of this.at(t)) { const o = this.obj(s.mod); if (o) { const [lt, lw, f] = this._frame(s, t, w, frame); o.update(lt, lw, f); } } this.ctx.overlay?.end(); }
}
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
