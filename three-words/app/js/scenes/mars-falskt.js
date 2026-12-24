// Det falska slutet. Filmen låtsas att den är färdig: Mars drar sig undan tills klotet är punkten efter titeln, och eftertexterna börjar rulla.
// Strax före "But do you remember the bathtub?" stannar allt, och vid spolningen går det baklänges.
// Körs av mars.js i tagningen 'tillbaka.vila'. f.falskt = { stopp, rewind, ut }, f.real = sekunder in i scenen `tillbaka`.
import { clamp, lerp, ramp, ramp5, inOutCubic } from '../engine/math.js';

const BROMS = .42, RULLA = 3.05, FART = .098, YT = .385; // sekunder, sekunder, bildhöjder per sekund, titelns höjd i bild

// slutets egen klocka: går, bromsar till stopp, står still, och springer tillbaka
export function klocka(r, k) {
  const a = k.stopp - BROMS, U = a + BROMS * .5; if (r <= a) return r;
  if (r < k.stopp) { const x = (r - a) / BROMS; return a + BROMS * (x - x * x / 2); }
  return r <= k.rewind ? U : U * (1 - inOutCubic((r - k.rewind) / k.ut));
}
const rulle = (u) => { const x = u - RULLA; return x <= 0 ? 0 : FART * (x < .9 ? x * x / 1.8 : x - .45); }; // mjuk start, sedan jämn fart

// kamera: hur långt bort Mars är och var i bilden. rad0 = klotets radie i bildhöjder när scenen börjar
export function backa(mars, u, rad0) {
  const { ctx } = mars, O = ctx.overlay, port = ctx.core.aspect < 1, w = O.w || ctx.core.w, h = O.h || ctx.core.h, un = Math.min(w / 100, h * 1.7778 / 100) * (port ? 2 : 1), em = (port ? 7 : 9.4) * un, key = ctx.lang + w + 'x' + h;
  if (mars._fk !== key) { const el = document.createElement('span'); el.className = 'ov title'; el.style.cssText = `visibility:hidden;font-size:${em}px;letter-spacing:-.018em`; el.textContent = titel(ctx); O.root.appendChild(el); mars._fw = el.offsetWidth / em; el.remove(); mars._fk = key; }
  const p = ramp5(u, .30, 2.55), r1 = (.063 * em) / h, rad = rad0 * Math.pow(r1 / rad0, p), nara = (rad0 - rad) / (rad0 - r1), x1 = .5 + ((mars._fw / 2 + .085 - .085) * em) / w, y1 = YT - rulle(u) + (.293 * em) / h;
  return { p, rad, x: lerp(.5, x1, nara), y: lerp(.5, y1, nara), em, un, w, h, port };
}
const titel = (ctx) => ctx.tr({ sv: 'Tre ord', en: 'Three Words' });

export function texter(mars, u, B, r, k) {
  const { ctx } = mars, O = ctx.overlay, { em, un, h, w, port } = B, y = YT - rulle(u), ut = 1 - ramp(r, k.rewind + k.ut * .35, k.rewind + k.ut * .8), kant = (yy) => ramp(yy, -.02, .07);
  O.put('falskt.t', { cls: 'title', text: titel(ctx), x: .5 - (.085 * em) / w, y, a: ut * kant(y), words: { t: u - 1.55, step: .28, dur: 1.05 }, style: port ? '' : 'font-size:calc(var(--u)*9.4);letter-spacing:-.018em' });
  const ys = y + ((port ? 6.9 : 7.5) * un) / h; O.put('falskt.s', { cls: 'sub', text: ctx.tr({ sv: 'En doktorsavhandling, en gång till', en: 'A doctoral thesis, one more time' }), x: .5, y: ys, a: .94 * ut * ramp(u, 2.15, 2.95) * kant(ys) });
  // eftertexterna, som i vilken film som helst: en spalt mitt i bilden, uppåt i jämn fart. Toningen nedtill lämnar plats åt undertexten
  const C = mars.eftertexter?.[ctx.lang] || mars.eftertexter?.en; if (!C) return;
  const html = `<div style="will-change:transform">${C.map((g, j) => `<div style="margin:0 0 1.5em">${g.flatMap((x, m) => (m && /^(?:\p{Lu}[^,]+, ){3,}/u.test(x) ? x.split(', ') : [x])).map((x, m) => `<div style="${m === 0 && j < C.length - 1 ? 'color:var(--warm);font-size:.82em;margin:0 0 .22em' : 'text-wrap:balance'}">${x}</div>`).join('')}</div>`).join('')}</div>`;
  const el = O.put('falskt.e', { cls: 'wrap', html, x: .5, y: 0, ay: '0%', a: ut * ramp(u, 2.7, 3.7), w: port ? 42 : 46, style: `height:100%;text-align:center;font:400 calc(var(--u)*${port ? 2.0 : 1.72})/1.42 var(--sans);-webkit-mask-image:linear-gradient(#0000 2%,#000 12%,#000 74%,#0000 86%);mask-image:linear-gradient(#0000 2%,#000 12%,#000 74%,#0000 86%)` });
  if (el.firstChild) el.firstChild.style.transform = `translateY(${((y + (port ? .245 : .305)) * h).toFixed(2)}px)`;
}
