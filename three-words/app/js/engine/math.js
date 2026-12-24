// Små rena funktioner. Allt i filmen är en funktion av tiden, så inget här har minne.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const inv = (a, b, x) => clamp((x - a) / (b - a || 1e-9));
export const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
export const smoother = (u) => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
export const ramp = (t, a, b) => smooth(inv(a, b, t));            // 0 före a, 1 efter b, mjukt
export const ramp5 = (t, a, b) => smoother(inv(a, b, t));
export const bump = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d)); // in a..b, ut c..d
export const outExpo = (u) => { u = clamp(u); return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u); };
export const inExpo = (u) => { u = clamp(u); return u <= 0 ? 0 : Math.pow(2, 10 * (u - 1)); };
export const outCubic = (u) => { u = clamp(u); return 1 - Math.pow(1 - u, 3); };
export const inCubic = (u) => { u = clamp(u); return u * u * u; };
export const inOutCubic = (u) => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
export const outBack = (u, s = 1.4) => { u = clamp(u) - 1; return u * u * ((s + 1) * u + s) + 1; };
// kritiskt dämpad studs: 0 vid u=0, landar på 1 med en liten översläng
export const spring = (u, f = 2.2, d = 5) => (u <= 0 ? 0 : 1 - Math.exp(-d * u) * Math.cos(f * Math.PI * 2 * u * 0.5));
export const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); };
export function rng(seed = 1) {           // mulberry32: samma följd varje gång
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export const noise1 = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i + seed * 57.3), hash(i + 1 + seed * 57.3), u) * 2 - 1; };
export const fbm1 = (x, seed = 0) => noise1(x, seed) * 0.6 + noise1(x * 2.1 + 7.3, seed + 1) * 0.28 + noise1(x * 4.3 + 1.7, seed + 2) * 0.12;
export const mix3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
export const TAU = Math.PI * 2;
