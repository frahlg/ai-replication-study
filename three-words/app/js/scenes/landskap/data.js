// Fartygets riktiga år och AI:ns påhittade, uppackade och lagda i samma rutnät som stenfältet.
import { unpack } from '../../lib/studio.js';
import { floatTex, StoneField } from './sten.js';
import { rng } from '../../engine/math.js';

export const N = 96, D = 320, PZ = 1.1547, GX = 7, GF = 16, GB = 8;      // kvartar, rader, radavstånd i meter, strandstenar åt sidorna, framåt och bakåt
export const W = N + 2 * GX, H = D + GF + GB;
export const X = (q) => q - N / 2 + 0.5, Z = (r, q = 0) => -(r + 0.5 * ((q + GX) & 1)) * PZ;   // kvart och rad -> meter. x = 0 är midnatt
export const HERO = 64, K = 1.2;                                            // raden för 6 april, meter per knop

export async function year(ctx) {
  return ctx.shared('landskap:ar', async () => {
    const [y, a] = await Promise.all([ctx.json('year'), ctx.json('ai')]), sp8 = unpack(y.speed), fu8 = unpack(y.fuel), on = unpack(y.on), ai8 = unpack(a.fuel);
    const speed = new Float32Array(N * D), fuel = new Float32Array(N * D), ai = new Float32Array(N * D), has = new Uint8Array(N * D), fastIx = new Set(y.fast.map(([r, q]) => r * N + q));
    for (let k = 0; k < N * D; k++) { has[k] = sp8[k] !== 255 ? 1 : 0; speed[k] = has[k] ? sp8[k] / y.speedK : 0; if (sp8[k] === 210 && !fastIx.has(k)) speed[k] = 20.97; fuel[k] = fu8[k] !== 255 ? fu8[k] / y.fuelK : 0; ai[k] = ai8[k] !== 255 ? ai8[k] / a.fuelK : 0; } // 20,95–21,0 avrundas uppåt i filen: bara de 29 riktiga når 21
    // lyktor i dalen: bara kvartar mitt i natten då alla fyra huvudmotorer stod stilla. Minst en per sådan natt, glest och ojämnt som hyttfönster
    const lamps = [], r = rng(5); for (let d = 0; d < D; d++) { const c = []; for (let q = 49; q <= 71; q++) { const k = d * N + q; if (has[k] && !(on[k] & 15) && speed[k] < 1.5) c.push(q); } if (c.length < 4) continue; const n = Math.max(1, Math.round(c.length * (0.12 + 0.20 * r()))); for (let i = 0; i < n; i++) { const q = c.splice(Math.floor(r() * c.length), 1)[0]; lamps.push({ r: d, q, w: i ? 0.25 + 0.6 * r() * r() : 0.8 + 0.4 * r() }); } }
    return { speed, fuel, ai, has, on, fast: y.fast, lamps, start: new Date(y.start + 'Z').getTime(), hourReal: a.hourReal, hourAI: a.hourAI, hole: y.hole };
  });
}
// dygnen räknas från 1 (1 februari 2014) och går från midnatt till midnatt, mitt i en rad: raderna går från middag till middag
export const MAN = { sv: ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
export const datum = (v, lang) => { const t = new Date(Date.UTC(2014, 1, v)); return `${t.getUTCDate()} ${MAN[lang][t.getUTCMonth()]} 2014`; }, dygnStart = (v) => (v - 1) * N + N / 2;
export const LAT = { W, H, px: 1, pz: PZ, x0: -N / 2 - GX, z0: GF * PZ, jit: 0.17, gap: 0.035, seed: 1614 };

// Datan per cell: r = fart (−1 utanför datan), g = bränsle, b = strandstenens höjd, a = lampa (>0) eller hålet (−1)
export function cellData(Y) {
  const d = new Float32Array(W * H * 4), r = rng(9);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = i - GX, d0 = j - GF, k = (j * W + i) * 4;
    if (q >= 0 && q < N && d0 >= 0 && d0 < D) { d[k] = Y.speed[d0 * N + q]; d[k + 1] = Y.fuel[d0 * N + q]; }
    else { const ex = Math.max(-q, q - N + 1, 0) / GX, ez = Math.max(-d0 / GF, (d0 - D + 1) / GB, 0), e = Math.max(ex, ez > 0 && d0 < 0 ? Math.max(0, ez - 0.7) * 3 : ez); d[k] = -1; d[k + 1] = 0; d[k + 2] = 0.04 - e * e * 1.5 - r() * r() * e * 1.3 - (e > 0.6 && r() < 0.3 ? 0.6 : 0); } }
  for (const l of Y.lamps) d[((l.r + GF) * W + l.q + GX) * 4 + 3] = l.w;
  const mark = (r0, q) => { d[((r0 + GF) * W + q + GX) * 4 + 3] = -1; }; mark(304, 95); for (let q = 0; q <= 20; q++) mark(305, q);  // 2 december kl 11.45–17.00: svart, och ingen nämner det
  return floatTex(d, W, H);
}
export const yearField = (ctx, Y, o) => { const f = new StoneField(ctx, LAT, { res: { ultra: 10, high: 8, med: 6, low: 4 }[ctx.q.name], rim: 8, base: -1.4, chunk: 16, ...o }); return f; };
// höjden på marken där kameran flyger, för kontroll och pekare
export const speedAt = (Y, r, q) => (r >= 0 && r < D && q >= 0 && q < N ? Y.speed[r * N + q] : 0);
