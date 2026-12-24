// Det alla scener delar: renderare, kvalitet, data, texter, tidpunkter i speakern, publikens reglage.
import * as THREE from 'three';
import { num } from './overlay.js';
import { SILENT } from './sound.js';

export const QUALITY = {
  ultra: { name: 'ultra', fft: 256, ocean: 'ultra', particles: 1, shadow: 4096, mirror: 1, tex: 1 },
  high: { name: 'high', fft: 256, ocean: 'high', particles: 1, shadow: 2048, mirror: 0.75, tex: 1 },
  med: { name: 'med', fft: 128, ocean: 'med', particles: 0.6, shadow: 1024, mirror: 0.5, tex: 0.5 },
  low: { name: 'low', fft: 128, ocean: 'low', particles: 0.35, shadow: 1024, mirror: 0.35, tex: 0.5 },
};
export async function makeContext(core, overlay, { lang = 'sv', cues = {}, text = {}, user = {}, base = './' } = {}) {
  const shared = new Map(), data = new Map();
  const ctx = {
    THREE, core, r: core.r, overlay, q: QUALITY[core.q] || QUALITY.high, lang, user, orbit: { yaw: 0, pitch: 0, dolly: 0 }, snd: SILENT, pointer: { x: 0.5, y: 0.5, down: false, on: false },
    // delad resurs: byggs första gången någon ber om den. factory får vara async.
    shared(key, factory) { if (!shared.has(key)) shared.set(key, factory()); return shared.get(key); },
    // datafil ur data/, läses en gång
    json(name) { if (!data.has(name)) data.set(name, fetch(`${base}data/${name}.json`).then((r) => { if (!r.ok) throw new Error(`data/${name}.json: ${r.status}`); return r.json(); })); return data.get(name); },
    // tidpunkt i filmen (sekunder från filmens början) för ett ord eller en händelse. Finns den inte används reserven.
    cue(name, fallback = 0) { const c = cues[ctx.lang]?.[name] ?? cues[name]; return c ?? fallback; },
    // text på valt språk: { sv, en } eller nyckel i textfilen
    tr(x) { if (x && typeof x === 'object') return x[ctx.lang] ?? x.sv; return text[x]?.[ctx.lang] ?? text[x]?.sv ?? x; },
    num: (x, d = 0) => num(x, d, ctx.lang),
  };
  return ctx;
}
