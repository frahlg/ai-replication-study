// Klipplistan: vilken modul som ritar vad och när, hur scenerna går över i varandra, och baklängesspolningen i vändpunkten.
import { clamp } from './engine/math.js';

export const MODULES = {
  ljushav: () => import('./scenes/ljushav.js'), fartyg: () => import('./scenes/fartyg.js'), maskin: () => import('./scenes/maskin.js'), glas: () => import('./scenes/glas.js'), bad: () => import('./scenes/bad.js'),
  landskap: () => import('./scenes/landskap.js'), hall: () => import('./scenes/hall.js'), skarm: () => import('./scenes/skarm.js'), mars: () => import('./scenes/mars.js'), spiken: () => import('./scenes/spiken.js'), vaxjo: () => import('./scenes/vaxjo.js'),
};
export const MOD = { ord: 'ljushav', ljus: 'ljushav', igen: 'ljushav', fartyg: 'fartyg', maskin: 'maskin', cylinder: 'maskin', glas: 'glas', bad: 'bad', tillbaka: 'bad', aret: 'landskap', halet: 'landskap', ai: 'landskap', vatskor: 'hall', notan: 'hall', skarm: 'skarm', mars: 'mars', spiken: 'spiken', vaxjo: 'vaxjo' };
// övergång IN i scenen: så många sekunder före och efter scenens början som båda syns
const IN = {
  ljus: { pre: 0, post: 0 }, fartyg: { pre: .7, post: .9, kind: 'dissolve' }, maskin: { pre: .15, post: .25, kind: 'dissolve' }, cylinder: { pre: .2, post: .3, kind: 'dark', soft: .5 },
  glas: { pre: .58, post: .9, kind: 'light', soft: .6 }, bad: { pre: .5, post: 1.1, kind: 'bleed', soft: .7, seed: 3 }, aret: { pre: .5, post: 1.0, kind: 'dissolve' }, vatskor: { pre: .6, post: .8, kind: 'dissolve' }, vaxjo: { pre: .3, post: .4, kind: 'dark', soft: .5 }, notan: { pre: .3, post: .5, kind: 'dark', soft: .5 },
  skarm: { pre: .5, post: .9, kind: 'dissolve' }, halet: { pre: .3, post: .6, kind: 'dissolve' }, ai: { pre: .4, post: .8, kind: 'dissolve' }, mars: { pre: .4, post: .6, kind: 'dissolve' }, spiken: { pre: .6, post: .9, kind: 'dissolve' }, igen: { pre: .8, post: 1.4, kind: 'dissolve' },
};
// spolningen: scen, sekunder på duken, från och till i scenens egen tid (andel av längden)
const REW = [['mars', .85, 1, .30], ['ai', .75, .92, .45], ['halet', .85, .72, .12], ['skarm', .5, .85, .35], ['notan', .65, .80, .30], ['vatskor', .55, .70, .25], ['aret', 1.05, .92, .28]];

export function buildShots(tl) {
  const S = tl.scenes, by = Object.fromEntries(S.map((s) => [s.id, s])), L = (s) => s.end - s.start, shots = [];
  const base = (s) => ({ id: s.id, mod: MOD[s.id], as: s.id, t0: s.start, len: L(s), seg: s.seg, ev: s.ev, w0: s.start });
  S.forEach((s, i) => {
    const tr = IN[s.id] || { pre: 0, post: 0 }, nx = S[i + 1], no = nx ? IN[nx.id] || { pre: 0, post: 0 } : { post: 2 }, end = s.end + (no.post || 0);
    if (s.id !== 'tillbaka') { shots.push({ ...base(s), start: s.start - tr.pre, end, trans: { ...tr } }); return; }
    // 1. det falska slutet (mars-falskt.js): Mars backar bort, titeln och eftertexterna kommer, stannar strax före "But" och springer tillbaka när spolningen börjar
    const m = by.mars, r0 = s.start + s.ev.rewind, r1 = s.start + s.ev.land, ut = .56;
    shots.push({ ...base(m), id: 'tillbaka.vila', start: s.start, t0: s.start, end: r0 + ut, map: () => L(m), live: true, falskt: { stopp: s.seg.b.t0 - .06, rewind: s.ev.rewind, ut }, trans: {} });
    // 2. baklänges genom filmen
    const tot = REW.reduce((a, r) => a + r[1], 0), k = (r1 - r0 - ut) / tot; let t = r0 + ut;
    REW.forEach(([id, d, a, b], j) => { const c = by[id], D = d * k, first = j === 0, last = j === REW.length - 1, n = L(c);
      const e = (u) => (first ? u * u : u); // börjar mjukt, full fart sedan
      shots.push({ ...base(c), id: 'spola.' + id, start: t - (first ? 0 : .10), end: t + D + (last ? .55 : .10), t0: t, rewind: true, map: (lt) => n * (a + (b - a) * e(clamp(lt / D, -.2, 1.6))), trans: { kind: 'dissolve', linear: true } }); t += D; });
    // 3. framme vid karet
    shots.push({ ...base(s), start: r1 - .1, end, trans: { kind: 'light', soft: .6 } });
  });
  shots.sort((a, b) => a.start - b.start); return shots;
}

// Hållpunkter för den som presenterar själv: i slutet av varje tanke, strax före nästa replik
export function buildHolds(tl, lang) { // bara repliker som finns på språket får ett stopp
  const H = []; for (const s of tl.scenes) { const g = Object.entries(s.seg).filter(([, x]) => !lang || x[lang]); g.forEach(([k, x], i) => { const nx = g[i + 1]; const t = nx ? nx[1].t0 - .2 : s.end - s.start - 1.4; H.push({ t: s.start + Math.max(t, x.t1 + .05), scene: s.id, seg: k }); }); }
  return H;
}
