// Orden och talen i glas: 109, fem korta etiketter med en tunn tråd till sin ström, och 48 av 109. Alla tal kommer ur data/flows.json.
import { clamp, ramp, bump, lerp, smooth, outCubic } from '../engine/math.js';

// en tunn tråd mellan två punkter i bild, som växer från etiketten och slutar i en liten ring
function trad(O, key, x0, y0, x1, y1, a, k = 1) {
  const dx = (x1 - x0) * O.w, dy = (y1 - y0) * O.h, L = Math.hypot(dx, dy), l = Math.max(0, L * k - .012 * O.h);
  O.put(key, { html: '', cls: 'glas-trad', x: x0, y: y0, ax: '0%', ay: '-50%', a: a * .62, rot: +Math.atan2(dy, dx).toFixed(4), w: `${l.toFixed(1)}px`, style: 'height:calc(var(--u)*0.085);min-height:1px;background:rgb(243,236,223);transform-origin:0 50%;padding:0' });
  O.put(key + 'r', { html: '', cls: 'glas-ring', x: x1, y: y1, a: a * .8 * ramp(k, .85, 1), w: 'calc(var(--u)*0.72)', style: 'height:calc(var(--u)*0.72);border-radius:50%;border:max(1px,calc(var(--u)*0.085)) solid rgb(243,236,223);box-sizing:border-box' });
}

export function text(S, t, w, f) {
  const { ctx, camera: cam } = S, O = ctx.overlay, E = S.flows.energy, e = f.ev, P = cam.aspect < 1, tr = (sv, en) => ctx.tr({ sv, en }); if (f.rewind) return;
  if (f.explore) return utforska(S, w, f);
  // 109 GWh: hela bränslet
  const a0 = bump(t, e.fuel + .25, e.fuel + .95, e.speed - .30, e.speed + .20);
  if (a0 > 0) { const y = P ? .17 : .118; O.put('glas.alla', { html: `${ctx.num(E.fuel)}<span class="unit">GWh</span>`, cls: 'num warm c', x: .5, y, a: a0, blur: (1 - ramp(t, e.fuel + .25, e.fuel + 1.0)) * 6 }); O.put('glas.korn', { text: ctx.q.particles > .99 ? tr('varje korn är en megawattimme', 'every grain is one megawatt hour') : tr('ett helt års bränsle', 'a whole year’s fuel'), cls: 'cap c', x: .5, y: y + (P ? .052 : .096), a: a0 * ramp(t, e.fuel + .35, e.fuel + 1.0) }); }
  // etiketterna: läget är fast i bilden, tråden följer strömmen. De två som läcker ut står kvar tills scenen tar slut
  const h0 = e.half - .10, slut = f.len - 2.15; const L = [
    { k: 'fart', n: E.prop, o: tr('Framdrift', 'Moving the ship'), p: P ? [-58, -4.6, 5.2] : [-80, -2.2, 5.6], x: P ? .06 : .052, y: P ? .725 : .555, t0: e.speed + .55, t1: e.funnel - .30, d: P ? [.040, -.020] : [.030, .066] },
    { k: 'el', n: E.el, o: tr('El', 'Electricity'), p: [6, 28.2, 11], x: P ? .56 : .598, y: P ? .30 : .245, t0: e.el + .45, t1: e.funnel - .30, d: P ? [.05, .044] : [.012, .078] },
    { k: 'varme', n: E.reused, o: tr('Värme ombord', 'Heat on board'), p: [-24, 8.4, 2.5], x: P ? .08 : .262, y: P ? .345 : .285, t0: e.heat + .05, t1: e.funnel + .45, d: P ? [.06, .044] : [.034, .078] },
    { k: 'ut', n: E.exhaust, o: tr('Ut genom skorstenen', 'Out through the funnel'), p: [-41.5, 46, 1], x: P ? .52 : .562, y: P ? .265 : .288, t0: e.funnel + .60, t1: slut, d: [-.010, .022], v: 1 },
    { k: 'hav', n: E.cooling, o: tr('Ut i havet', 'Out into the sea'), p: P ? [-42, -.4, 28] : [-31, -.4, 23], x: P ? .60 : .690, y: P ? .815 : .770, t0: e.sea + .45, t1: slut, d: P ? [-.02, .002] : [-.010, .020], v: 1 }];
  const nya = L.map((l) => ramp(t, l.t0, l.t0 + .6)), lyft = ramp(t, h0, h0 + .5);
  L.forEach((l, i) => { const a = nya[i] * (1 - ramp(t, l.t1, l.t1 + .45)), yngre = l.v ? 0 : L.reduce((s, m, j) => (j > i && !m.v ? Math.max(s, ramp(t, m.t0 - .2, m.t0 + .5)) : s), 0), al = a * lerp(1, .60, yngre), bl = (1 - nya[i]) * 5; if (a <= 0) return;
    // när rösten säger nästan hälften växer 29 och 19 en aning, samtidigt som summan tänds
    O.put('glas.n' + l.k, { html: `${ctx.num(l.n)}<span class="unit">GWh</span>`, cls: 'num s warm l', x: l.x, y: l.y, ax: '0%', a: al, scale: l.v ? 1 + .16 * lyft : 1, style: 'transform-origin:0 70%', blur: bl }); O.put('glas.o' + l.k, { text: l.o, cls: 'cap l', x: l.x + .001, y: l.y + (P ? .026 : .047), ax: '0%', a: al, blur: bl });
    const q = O.project(l.p, cam); if (q.vis) trad(O, 'glas.t' + l.k, l.x + l.d[0], l.y + l.d[1], q.x, q.y, al, outCubic(clamp((t - l.t0 - .15) / .7))); });
  // 48 av 109
  const a1 = bump(t, h0, h0 + .55, f.len - 1.45, f.len - .90), n48 = E.exhaust + E.cooling;
  if (a1 > 0) O.put('glas.lack', { html: `${ctx.num(n48)} <span style="font-size:.52em;letter-spacing:0">${tr('av', 'of')}</span> ${ctx.num(E.fuel)}<span class="unit">GWh</span>`, cls: P ? 'num warm c' : 'num warm l', x: P ? .5 : .558, y: P ? .135 : .150, ax: P ? '-50%' : '0%', a: a1, blur: (1 - ramp(t, h0, h0 + .6)) * 7 });
}

// utforska: samma 48 GWh, sedda som arbete
function utforska(S, w, f) {
  const { ctx, camera: cam } = S, O = ctx.overlay, E = S.flows.energy, X = S.flows.exergy, P = cam.aspect < 1, tr = (sv, en) => ctx.tr({ sv, en }), k = S.arbK, n0 = E.exhaust + E.cooling, n1 = X.exhaust + X.cooling, x = P ? .06 : .560, y = P ? .10 : .150;
  // texten bor till höger om plymen, och byter sida när man har vridit så att plymen hamnar där
  const q = P ? null : O.project([-78, 60, 24], cam), v = q && q.vis ? smooth(clamp((q.x - .44) / .10)) : 0;
  [[x, 1 - v, ''], [.06, v, 'v']].forEach(([x, a, n]) => { if (a <= 0) return;
    O.put('glas.x' + n, { html: `${ctx.num(Math.round(lerp(n0, n1, k)))}<span class="unit">GWh</span>`, cls: 'num warm l', x, y, ax: '0%', a });
    O.put('glas.xr' + n, { html: tr(`Av årets ${ctx.num(E.fuel)} GWh. Resten:<br>framdrift ${ctx.num(E.prop)}, el ${ctx.num(E.el)},<br>värme ombord ${ctx.num(E.reused)}, övrigt ${ctx.num(E.other)}`, `Of the year’s ${ctx.num(E.fuel)} GWh. The rest:<br>moving the ship ${ctx.num(E.prop)}, electricity ${ctx.num(E.el)},<br>heat on board ${ctx.num(E.reused)}, other ${ctx.num(E.other)}`), cls: 'lab l', x: x + .004, y: y + (P ? .088 : .164), ax: '0%', a: a * (1 - ramp(k, .1, .45)) * .8 });
    O.put('glas.xe' + n, { html: tr('läcker ut som värme', 'leaks out as heat'), cls: 'cap l', x: x + .004, y: y + (P ? .050 : .096), ax: '0%', a: a * (1 - ramp(k, .1, .45)) });
    O.put('glas.xa' + n, { html: tr('kan som mest bli arbete', 'is the most that can become work'), cls: 'cap l', x: x + .004, y: y + (P ? .050 : .096), ax: '0%', a: a * ramp(k, .55, .9) }); });
}
