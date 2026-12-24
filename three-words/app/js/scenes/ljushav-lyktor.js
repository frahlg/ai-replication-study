// Var de 61 700 ljusen flyter, i vilken ordning de tänds, och vilket datum vart och ett är.
// Ljus nr i är de 45 minuter som börjar 3 september 2013 kl 00 + i * 45 min (startdatum antaget). 32 ljus är ett dygn, och ligger ihop.
// Det sista hela dygnet, nummer 1 928, är disputationsdagen den 13 december 2018. De fyra sista ljusen är natten efter.
import { rng, clamp, smooth } from '../engine/math.js';

export const N = 61700, DAY = 32, R = 4200;
const R0 = 95, P = 1.55, GOLD = 0.6180339887498949, FIB = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597];
// de första tolv är satta för hand, runt AI:ns ljus i origo: [x, z, när (andel av väntan före vågen)]
const FIRST = [[1.34, 0.46, 0], [-2.75, -3.4, 0.33], [3.95, 2.3, 0.52], [-5.7, 3.5, 0.63], [0.35, -7.6, 0.71], [6.9, -4.6, 0.775], [-1.9, 6.4, 0.825], [-8.5, -2.4, 0.865], [9.3, 4.7, 0.9], [2.7, -11.2, 0.93], [-4.3, 10.4, 0.955], [5.3, 11.6, 0.978]];
export const HERO = [0.18, -16.4]; // ljuset som kameran går mot sist

// stråk där kameran går lågt: inga lyktor där. [x, z] från och till, halva bredden
const LANES = [[[0, 38], [0, 28], 1.0], [[0.1, 9], [0.66, 2.6], 0.62], [[0.66, 2.6], [0.68, -1.2], 0.52], [[0.68, -1.2], [0.2, -14.2], 0.72], [[2.2, 33], [2.2, 9], 1.15]];

export function layout(seed = 11) {
  const r = rng(seed), g = (q) => 1 / (1 + Math.pow(q / R0, P));
  // glesare bakom ryggen (vinkel 0 är framåt, −z), men först en bit ut
  const M = 512, Q = new Float64Array(M + 1), q = (a) => 0.72 * smooth((Math.abs(a) - 0.95) / 1.3); for (let i = 0; i < M; i++) Q[i + 1] = Q[i] + q(-Math.PI + ((i + 0.5) / M) * 2 * Math.PI) * (2 * Math.PI / M);
  const kr = (d) => smooth((d - 45) / 90), Aint = (d) => 2 * Math.PI - kr(d) * Q[M];
  const K = 4096, cum = new Float64Array(K + 1), rad = (i) => R * Math.pow(i / K, 2); for (let i = 0; i < K; i++) { const a = rad(i), b = rad(i + 1), m = (a + b) / 2; cum[i + 1] = cum[i] + g(m) * Aint(m) * m * (b - a); }
  const rho = N / cum[K], x = new Float64Array(N), z = new Float64Array(N), s = new Float64Array(N);
  let k = 0; const inv = (u) => { const c = u * cum[K]; while (cum[k + 1] < c) k++; return rad(k + (c - cum[k]) / (cum[k + 1] - cum[k])); };
  const angle = (v, d) => { const kk = kr(d), tot = Aint(d); let lo = 0, hi = M; for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2, j = Math.floor(m), c = (m / M) * 2 * Math.PI - kk * (Q[j] + (Q[Math.min(j + 1, M)] - Q[j]) * (m - j)); if (c < v * tot) lo = m; else hi = m; } return -Math.PI + (lo / M) * 2 * Math.PI; };
  for (let i = 0; i < N; i++) {
    const d = inv((i + 0.5) / N), a = angle((i * GOLD) % 1, d), sp = 1 / Math.sqrt(rho * g(d) * (1 - kr(d) * q(a)));
    const ja = r() * 2 * Math.PI, jr = Math.sqrt(r()) * 0.5 * sp; s[i] = sp; x[i] = Math.sin(a) * d + Math.cos(ja) * jr; z[i] = -Math.cos(a) * d + Math.sin(ja) * jr;
  }
  // vinden drar ihop dem i stråk: en mjuk förskjutning som tätar och glesar, i allt längre stråk ju glesare de ligger
  const base = Float64Array.from(s), rows = [[23, 0.30, 0.55], [39, 0.30, -0.38], [74, 0.28, 0.22], [150, 0.27, 0.66], [330, 0.24, -0.12], [740, 0.20, 0.42]].map(([l, c, a], i) => ({ l, c, k: 2 * Math.PI / l, nx: Math.cos(a), nz: Math.sin(a), p: i * 2.4 + 0.7 }));
  for (let i = 0; i < N; i++) { const d = Math.hypot(x[i], z[i]); if (d < 8) continue; let ux = 0, uz = 0, J = 1;
    for (const b of rows) { const w = smooth((d - 0.35 * b.l) / (0.8 * b.l)) * smooth((b.l / base[i] - 3.5) / 3); if (w <= 0) continue; const f = b.k * (b.nx * x[i] + b.nz * z[i]) + b.p + 1.25 * Math.sin((b.k / 2.7) * (-b.nz * x[i] + b.nx * z[i]) + b.p * 3.1); ux -= ((b.c * w) / b.k) * Math.sin(f) * b.nx; uz -= ((b.c * w) / b.k) * Math.sin(f) * b.nz; J *= 1 - b.c * w * Math.cos(f); }
    x[i] += ux; z[i] += uz; s[i] = base[i] * Math.sqrt(Math.max(0.28, J)); }
  const F = FIRST.length; FIRST.forEach((f, i) => { x[i] = f[0]; z[i] = f[1]; }); x[F] = HERO[0]; z[F] = HERO[1]; const pin = F + 1; // låsta
  const push = (i, px, pz, min) => { let dx = x[i] - px, dz = z[i] - pz, d = Math.hypot(dx, dz); if (d >= min) return; if (d < 1e-4) { dx = 1; dz = 0; d = 1; } x[i] = px + (dx / d) * min; z[i] = pz + (dz / d) * min; };
  // knuffa isär dem som ligger för tätt. I ett solrosmönster är grannarna alltid ett fibonaccital bort.
  for (let it = 0; it < 5; it++) {
    for (let i = 0; i < N; i++) for (const o of FIB) { const j = i + o; if (j >= N) break; const dx = x[j] - x[i], dz = z[j] - z[i], want = 0.46 * (s[i] + s[j]), d2 = dx * dx + dz * dz; if (d2 >= want * want || d2 < 1e-9) continue; const d = Math.sqrt(d2), k2 = ((want - d) / d) * 0.42; if (i >= pin) { x[i] -= dx * k2; z[i] -= dz * k2; } if (j >= pin) { x[j] += dx * k2; z[j] += dz * k2; } }
    for (let i = pin; i < 900; i++) {
      push(i, 0, 0, 1.5); for (let p = 0; p < pin; p++) push(i, x[p], z[p], 1.25);
      for (const [a, b, w] of LANES) { const ex = b[0] - a[0], ez = b[1] - a[1], u = clamp(((x[i] - a[0]) * ex + (z[i] - a[1]) * ez) / (ex * ex + ez * ez)); push(i, a[0] + ex * u, a[1] + ez * u, w); }
    }
  }
  // ordningen i tid: utåt i ringar, sex ljus tjocka, och runt i ringen. Då blir 32 ljus i följd en egen liten fläck: ett dygn.
  const dist = new Float64Array(N); for (let i = 0; i < N; i++) dist[i] = Math.hypot(x[i], z[i]);
  const rest = []; for (let i = F; i < N; i++) rest.push(i); rest.sort((a, b) => dist[a] - dist[b]);
  const ord = []; for (let i = 0; i < F; i++) ord.push(i); for (let i = 0; i < DAY - F; i++) ord.push(rest[i]);
  let at = DAY - F, ring = 0;
  while (at < rest.length) {
    const d0 = dist[rest[at]], th = 5.7 * base[rest[at]]; let e = at; while (e < rest.length && dist[rest[e]] < d0 + th) e++; let n = Math.max(1, Math.round((e - at) / DAY)) * DAY; if (at + n > rest.length || rest.length - at - n < DAY) n = rest.length - at;
    const part = rest.slice(at, at + n), an = (i) => Math.atan2(x[i], -z[i]), dir = ring % 2 ? -1 : 1; part.sort((a, b) => dir * (an(a) - an(b)));
    for (let c = 0; c < part.length; c += DAY) { const day = part.slice(c, c + DAY), byR = [...day].sort((a, b) => dist[a] - dist[b]), row = new Map(byR.map((v, i) => [v, Math.floor(i / 5.34)])); day.sort((a, b) => row.get(a) - row.get(b) || (row.get(a) % 2 ? -1 : 1) * dir * (an(a) - an(b))); ord.push(...day); }
    at += n; ring++;
  }
  // tändning: s < 0 är de första, tvekande. s 0..1 är vågen: långsam först, sedan svindlande (radien växer exponentiellt)
  const L = Math.log(1 + R / 3), X = new Float32Array(N), Z = new Float32Array(N), S = new Float32Array(N), SP = new Float32Array(N), D = new Float32Array(N);
  for (let i = 0; i < N; i++) { const j = ord[i]; X[i] = x[j]; Z[i] = z[j]; SP[i] = s[j]; D[i] = dist[j]; S[i] = i < F ? FIRST[i][2] - 1 : clamp(0.93 * Math.log(1 + dist[j] / 3) / L - 0.045 + (r() - 0.5) * 0.05, 0.004 + 0.02 * r(), 0.955); }
  return { X, Z, S, SP, D, sorted: Float32Array.from(S).sort(), near: (m) => { let n = N; while (n > 0 && D[n - 1] > m) n--; return n; } };
}

// hur långt ut vågen har nått när andelen q av tiden har gått (meter)
export const reach = (q) => 3 * (Math.exp(((q + 0.045) * Math.log(1 + R / 3)) / 0.93) - 1);

const T0 = Date.UTC(2013, 8, 3);
export const whenOf = (i) => new Date(T0 + i * 45 * 60000);
const SV = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'], EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WSV = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'], WEN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dateText = (d, lang) => (lang === 'en' ? `${WEN[d.getUTCDay()]} ${d.getUTCDate()} ${EN[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${WSV[d.getUTCDay()]} ${d.getUTCDate()} ${SV[d.getUTCMonth()]} ${d.getUTCFullYear()}`);
export const clockText = (d, lang) => { const p = (n) => String(n).padStart(2, '0'); return `${p(d.getUTCHours())}${lang === 'en' ? ':' : '.'}${p(d.getUTCMinutes())}`; };
