// Tre scener på samma hav: "ord" (öppningen), "ljus" (61 700 ljus) och "igen" (slutet, i soluppgång).
// Havet och lyktorna ritas i ljushav-hav.js, var ljusen ligger bestäms i ljushav-lyktor.js. Här bor kamera, handling, ord och text.
// AI:ns ljus ligger i origo. Framåt är −z. Kameran går i samma spår genom ord och ljus: klippet mellan dem syns inte.
import * as THREE from 'three';
import { POST } from '../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth, smoother, outCubic, inOutCubic, mix3 } from '../engine/math.js';
import { aim } from '../engine/rig.js';
import { num } from '../engine/overlay.js';
import { drawTexture } from '../lib/studio.js';
import { Hav, LOOK, ATLAS } from './ljushav-hav.js';
import { N, DAY, reach, whenOf, dateText, clockText } from './ljushav-lyktor.js';

const RAD = Math.PI / 180, WARMW = [1.0, 0.80, 0.56], COLD = [0.62, 0.80, 1.0], WARM = [1.0, 0.62, 0.28];
const upper = (a, x) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; };
const mixS = (a, b, u) => a.map((c, i) => mix3(c, b[i], u));

// Kurva genom punkter [t, värde] utan översläng (Fritsch och Carlson), med given fart i ändarna, och sedan utjämnad i tiden så att inget börjar tvärt.
function curve(P, v0 = 0, v1 = 0, soft = 0.45) {
  const n = P.length, d = [], m = new Array(n); for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  m[0] = v0; m[n - 1] = v1; for (let i = 1; i < n - 1; i++) { const a = P[i][0] - P[i - 1][0], b = P[i + 1][0] - P[i][0]; m[i] = d[i - 1] * d[i] <= 0 ? 0 : (3 * (a + b)) / ((2 * b + a) / d[i - 1] + (b + 2 * a) / d[i]); }
  const at = (t) => { if (t <= P[0][0]) return P[0][1] + (t - P[0][0]) * v0; if (t >= P[n - 1][0]) return P[n - 1][1] + (t - P[n - 1][0]) * v1; let i = 0; while (t > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], u = (t - P[i][0]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * P[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * P[i + 1][1] + (u3 - u2) * h * m[i + 1]; };
  const W = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]; return soft > 0 ? (t) => { let s = 0; for (let k = 0; k < 7; k++) s += W[k] * at(t + ((k - 3) / 3) * soft); return s; } : at;
}
const CX = 2.2; // sidledsläget i slutscenen: fri väg mellan lyktorna
const V0 = 0.36, Z0 = 36, H0 = 1.0, F0 = 20, P0 = 0.92; // farten, läget, höjden, bildvinkeln och lutningen i klippet mellan ord och ljus
const ZS = 18.0, HZ = 0.5 + Math.tan(P0 * RAD) / (2 * Math.tan((F0 / 2) * RAD)); // slutscenen: platsen där kameran står still i tystnaden, och horisontens höjd i bild, samma som i filmens första bild
const tanF = (fov, a) => Math.tan((fov / 2) * RAD) * (a < 1.6 ? Math.min(1.6 / a, 1.75) : 1); // halva bildhöjden på en meters håll, vidgad på smala skärmar som i rig.js
const AMP0 = [0.36, 0.14, 0.085], SW0 = 0.05; // vågorna i samma ögonblick: ett nästan blankt hav, så att orden går att läsa i det

// himlens färger vid 0, 1.5, 5, 13, 32 och 90 graders höjd: a bort från solen, b mot den
const NIGHT = { a: [[0.0165, 0.0270, 0.0430], [0.0128, 0.0214, 0.0355], [0.0066, 0.0114, 0.0212], [0.0025, 0.0047, 0.0102], [0.0011, 0.0022, 0.0055], [0.0006, 0.0013, 0.0034]], b: [[0.0235, 0.0360, 0.0540], [0.0176, 0.0280, 0.0438], [0.0084, 0.0140, 0.0246], [0.0029, 0.0053, 0.0112], [0.0012, 0.0023, 0.0056], [0.0006, 0.0013, 0.0034]] };
const DAWN = [
  // 0: natt, bara en punkt vid horisonten
  { a: [[0.0130, 0.0205, 0.0350], [0.0108, 0.0178, 0.0315], [0.0066, 0.0115, 0.0225], [0.0030, 0.0057, 0.0128], [0.0014, 0.0029, 0.0070], [0.0008, 0.0017, 0.0042]], b: [[0.0260, 0.0240, 0.0330], [0.0180, 0.0205, 0.0320], [0.0080, 0.0125, 0.0235], [0.0032, 0.0060, 0.0132], [0.0014, 0.0029, 0.0070], [0.0008, 0.0017, 0.0042]] },
  // 1: första gryningen
  { a: [[0.036, 0.052, 0.094], [0.0300, 0.0480, 0.0915], [0.0190, 0.0365, 0.0780], [0.0085, 0.0205, 0.0500], [0.0042, 0.0108, 0.0300], [0.0024, 0.0060, 0.0175]], b: [[0.330, 0.088, 0.052], [0.182, 0.060, 0.080], [0.052, 0.043, 0.094], [0.0105, 0.0250, 0.0610], [0.0046, 0.0115, 0.0315], [0.0024, 0.0060, 0.0175]] },
  // 2: listan
  { a: [[0.120, 0.078, 0.125], [0.096, 0.070, 0.130], [0.046, 0.050, 0.122], [0.0135, 0.0285, 0.0800], [0.0068, 0.0165, 0.0480], [0.0038, 0.0098, 0.0300]], b: [[0.900, 0.250, 0.050], [0.560, 0.175, 0.070], [0.150, 0.078, 0.105], [0.0200, 0.0340, 0.0960], [0.0076, 0.0180, 0.0520], [0.0038, 0.0098, 0.0300]] },
  // 3: tystnaden, strax innan solen
  { a: [[0.250, 0.120, 0.160], [0.130, 0.083, 0.152], [0.050, 0.052, 0.135], [0.0150, 0.0315, 0.0900], [0.0074, 0.0182, 0.0530], [0.0043, 0.0108, 0.0330]], b: [[2.200, 0.620, 0.075], [0.700, 0.185, 0.095], [0.155, 0.075, 0.118], [0.0215, 0.0360, 0.1020], [0.0084, 0.0200, 0.0580], [0.0043, 0.0108, 0.0330]] },
  // 4: solen är uppe
  { a: [[0.420, 0.180, 0.170], [0.210, 0.115, 0.165], [0.070, 0.062, 0.145], [0.0185, 0.0370, 0.1000], [0.0088, 0.0212, 0.0600], [0.0050, 0.0125, 0.0370]], b: [[3.400, 1.150, 0.130], [1.500, 0.440, 0.100], [0.330, 0.125, 0.130], [0.0310, 0.0440, 0.1150], [0.0100, 0.0235, 0.0660], [0.0050, 0.0125, 0.0370]] },
];
// Rättelselistan i slutet. De fyra första är listan från 2018, i samma ordning.
const ERRATA = {
  sv: [['s. 55', '0,1 % svavel, ska vara 0,5 %'], ['s. 29', 'figur 5.3 är samma bild som 5.11'], ['s. 33', 'punkt 5 saknas i figur 5.6'], ['s. 29, 42', 'fel siffror i figur 5.3 och 5.11'], ['s. 52', '0,69 kg diesel, ska vara 1,4 kg'], ['s.', '']],
  en: [['p. 55', '0.1% sulphur, should be 0.5%'], ['p. 29', 'figure 5.3 is the same picture as 5.11'], ['p. 33', 'point 5 is missing from figure 5.6'], ['p. 29, 42', 'wrong numbers in figures 5.3 and 5.11'], ['p. 52', '0.69 kg of diesel, should be 1.4 kg'], ['p.', '']],
};
const KNOW = { sv: 'Jag vet inte.', en: 'I don’t know.' };

export default class {
  constructor(ctx, mod) { this.ctx = ctx; this.camera = new THREE.PerspectiveCamera(F0, 16 / 9, 0.1, 60000); this.post = { ...POST }; this.hav = new Hav(ctx); this.paths = {}; this.v = new THREE.Vector3(); }
  async load() { await this.hav.load(); this._type(); this.hav.u.uAtlas.value = this.atlas; this.hav.u.uPap.value = this.sheets; this.credits = await this.ctx.json('credits'); this.tl = await this.ctx.json('timeline'); }
  dispose() { this.hav.dispose(); this.atlas?.dispose(); this.sheets?.dispose(); }

  // ---- bokstäver och ark som texturer
  _type() {
    const { ctx } = this, fam = 'Barlow, "DIN Alternate", sans-serif', F = (this.fonts = {}); this.phrase = { ask: 'Replicate this paper.', know: KNOW.en };
    const c = document.createElement('canvas'); c.width = c.height = ATLAS; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, ATLAS, ATLAS); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    const put = (s, wgt, em, x, yb) => { g.font = `${wgt} ${em}px ${fam}`; g.letterSpacing = em > 200 ? `${-0.02 * em}px` : '0px'; g.fillText(s, x, yb); const adv = [0]; for (let i = 1; i <= s.length; i++) adv.push(g.measureText(s.slice(0, i)).width / em); const w = g.measureText(s).width, pad = 0.12 * em, a = 0.86 * em, b = 0.28 * em; return { adv, w: w / em, pad: pad / em, top: a / em, bot: b / em, uv: [(x - pad) / ATLAS, 1 - (yb + b) / ATLAS, (x + w + pad) / ATLAS, 1 - (yb - a) / ATLAS] }; };
    // båda språken ligger i kartan, så att språket kan bytas mitt i filmen
    const ask = put(this.phrase.ask, 400, 200, 40, 184); ['sv', 'en'].forEach((l, i) => { const y1 = 470 + i * 286, y2 = 1128 + i * 400; F[l] = { ask, know: put(KNOW[l], 400, 200, 40, y1), min: put({ sv: 'minuter', en: 'minutes' }[l], 400, 200, 1240, y1), mine: put(num(0.992, 3, l), 300, 300, 40, y2), ai: put(num(0.9966, 4, l), 300, 300, 940, y2) }; });
    const y = 1928, dig = []; g.font = `300 300px ${fam}`; g.letterSpacing = '0px'; const ws = [...'0123456789'].map((x) => g.measureText(x).width), cw = Math.ceil(Math.max(...ws)) + 4; for (let i = 0; i < 10; i++) { const x = 40 + i * 196 + (196 - cw) / 2; g.fillText(String(i), x + (cw - ws[i]) / 2, y); dig.push({ uv: [x / ATLAS, 1 - (y + 84) / ATLAS, (x + cw) / ATLAS, 1 - (y - 258) / ATLAS] }); } for (const l in F) Object.assign(F[l], { dig, cw: cw / 300 });
    const im = g.getImageData(0, 0, ATLAS, ATLAS).data, d = new Uint8Array(ATLAS * ATLAS); for (let j = 0; j < ATLAS; j++) for (let i = 0; i < ATLAS; i++) d[(ATLAS - 1 - j) * ATLAS + i] = im[(j * ATLAS + i) * 4];
    this.atlas = new THREE.DataTexture(d, ATLAS, ATLAS, THREE.RedFormat, THREE.UnsignedByteType); Object.assign(this.atlas, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true }); this.font = F.en;
    // sex uppsatser: rubrik, två spalter, en figur. Bara artikel 2 har sin riktiga rubrik, resten är grå rader.
    this.sheets = drawTexture(3072, 724, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 3072, 724); g.scale(1.5, 1.5); const cw = 2048 / 6; let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 6; i++) { g.save(); g.translate(i * cw, 0); g.beginPath(); g.rect(1, 1, cw - 2, 481); g.clip(); const m = 34, W = cw - 2 * m; g.fillStyle = 'rgb(200,0,0)'; g.textAlign = 'center';
        if (i === 1) { g.fillStyle = 'rgb(255,0,0)'; g.font = `600 21px ${fam}`; g.fillText('Auto Machine Learning', cw / 2, 50); g.font = `600 17px ${fam}`; g.fillText('for predicting Ship Fuel Consumption', cw / 2, 74, W + 10); } else { const n = 1 + (i % 2); for (let k = 0; k <= n; k++) { const w = W * (k === n ? 0.42 + 0.3 * rnd() : 0.86 + 0.12 * rnd()); g.fillRect((cw - w) / 2, 42 + k * 19, w, 9); } }
        g.fillStyle = 'rgb(130,0,0)'; g.fillRect(cw / 2 - 48, 96, 96, 5); const col = (W - 14) / 2; const fy = 170 + 40 * ((i * 2) % 5), fh = 78, fc = i % 2;
        for (let c = 0; c < 2; c++) for (let y = 122; y < 452; y += 8.2) { if (c === fc && y > fy - 9 && y < fy + fh + 6) continue; const end = rnd() < 0.14; g.fillStyle = `rgb(${120 + 50 * rnd()},0,0)`; g.fillRect(m + c * (col + 14), y, col * (end ? 0.3 + 0.5 * rnd() : 0.96 + 0.04 * rnd()), 3.4); }
        const x0 = m + fc * (col + 14); g.strokeStyle = 'rgb(210,0,0)'; g.lineWidth = 1.4; g.strokeRect(x0 + 3, fy, col - 6, fh); g.beginPath(); for (let k = 0; k <= 24; k++) { const u = k / 24, yy = fy + fh * (0.82 - 0.62 * Math.pow(u, 1.2 + 0.4 * i) + 0.06 * Math.sin(k * 1.7 + i)); k ? g.lineTo(x0 + 3 + (col - 6) * u, yy) : g.moveTo(x0 + 3, yy); } g.lineWidth = 2.2; g.stroke(); if (i % 3 !== 2) for (let k = 0; k < 26; k++) { const u = rnd(); g.fillRect(x0 + 5 + (col - 12) * u, fy + fh * (0.82 - 0.62 * Math.pow(u, 1.2 + 0.4 * i)) + 14 * (rnd() - 0.5), 2.4, 2.4); }
        g.globalCompositeOperation = 'lighter'; for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(0,${120 + 135 * rnd()},0,.16)`; g.fillRect(rnd() * cw, rnd() * 484, 1 + 11 * rnd() * rnd(), 0.7 + rnd()); } g.restore(); } }, { srgb: false });
  }
  // en rad text på planet: vänsterkant x, grundlinje y, storlek em (meter)
  _line(key, x, y, em, c, a, o = {}) { const m = this.font[key]; return { rect: [x - m.pad * em, y - m.bot * em, x + (m.w + m.pad) * em, y + m.top * em], uv: m.uv, c, a, ...o }; }
  _digit(n, x, y, em, c, a) { const m = this.font.dig[n]; return { rect: [x, y - (84 / 300) * em, x + this.font.cw * em, y + (258 / 300) * em], uv: m.uv, c, a }; }
  // hur många tecken som är skrivna: ojämna steg, som när en människa skriver
  _typed(s, t, a, b) { const n = s.length; if (t < a) return [0, -1]; let sum = 0; const g = [...s].map((ch, i) => { const v = 0.55 + 0.9 * Math.abs(Math.sin(i * 12.9 + 4.1)) + (s[i - 1] === ' ' ? 0.7 : 0) + (ch === '.' ? 0.8 : 0); return i ? (sum += v) : 0; }); const at = g.map((x) => a + (x / sum) * (b - a)); let k = 0; while (k < n && at[k] <= t) k++; return [k, t - at[k - 1]]; }
  _blink(w) { const p = (((w % 1.06) + 1.06) % 1.06), e = 0.045; return clamp(Math.min(1, p / e) - clamp((p - 0.53) / (e * 1.8))); }

  _aim(p, yaw, pitch, fov, f, w, hand = 0.004) {
    const cam = this.camera; cam.aspect = this.ctx.core.aspect; const y = yaw * RAD, q = pitch * RAD, L = 10;
    aim(cam, { p, l: [p[0] + Math.sin(y) * Math.cos(q) * L, p[1] + Math.sin(q) * L, p[2] - Math.cos(y) * Math.cos(q) * L], f: fov, r: 0 }, { hand, w, seed: 3 });
  }
  _wide(d) { const c = this.camera; return 2 * d * Math.tan((c.fov * RAD) / 2) * c.aspect; } // så många meter av bredden syns på avståndet d
  _onPlane(x, y, z) { const c = this.camera, v = this.v.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(c).sub(c.position), k = (z - c.position.z) / v.z; return [c.position.x + v.x * k, c.position.y + v.y * k]; } // skärm (0..1) till ordens plan
  _u() { const o = this.ctx.overlay; return o.w / o.h < 1 ? 0.02 * o.w / o.h : Math.min(0.01 * o.w / o.h, 0.017778); } // textens enhet --u, som andel av bildens höjd

  update(t, w, f) { const s = (this.s = LOOK()), l = this.ctx.lang === 'sv' ? 'sv' : 'en'; this.font = this.fonts[l]; this.phrase.know = KNOW[l]; this.post = { ...POST }; const o = this.ctx.overlay; this.put = f.rewind ? () => {} : (k, v) => o.put(`${f.id}.${k}`, v); if (f.id === 'igen') this.igen(t, w, f, s); else if (f.id === 'ljus') (f.explore ? this.utforska(t, w, f, s) : this.ljus(t, w, f, s)); else this.ord(t, w, f, s); if (f.rewind) { s.quads = []; s.cur = null; } }
  render(rt, w, f) { this.hav.draw(rt, this.camera, this.s, w, f); }

  // natten som ord och ljus delar. warm 0..1: hur mycket alla ljusen lyser upp luften, när disen nära, långt borta skenet vid horisonten
  _night(s, warm = 0, nära = warm, långt = warm) {
    s.sky = { side: 1.1, ...NIGHT }; s.sun = [4, -9]; s.fog = 0.0003; s.deep = [0.0004, 0.0010, 0.0017]; s.mist = [lerp(0.0165, 0.012, warm), lerp(0.0258, 0.015, warm), lerp(0.0400, 0.020, warm), lerp(0.62, 0.62, warm)]; s.mistW = [0.080 * nära, 0.030 * nära, 0.0070 * nära, lerp(0.75, 0.62, nära)]; s.glow = [0.50 * långt, 0.190 * långt, 0.0300 * långt, 0.0085]; s.band = [1, 0.46, 0.14, 0.030 * långt]; s.star = 0.42 * (1 - 0.94 * warm);
  }
  _postNight(all) { Object.assign(this.post, { exposure: lerp(1.6, 1.34, all), bloom: lerp(0.15, 0.13, all), knee: 0.8, radius: 0.76, contrast: 1.16, saturation: 1.14, vignette: 0.36, grain: 0.024, ca: 0.05 }); }

  // ================================================================ ord
  ord(t, w, f, s) {
    const e = f.ev, len = f.len, put = this.put, tr = (x) => this.ctx.tr(x); s.kind = 'ord'; this._night(s, 0);
    // kameran: står still i startbilden, glider sedan i gång på fem sekunder
    const tau = 5, tt = Math.max(0, t), dist = tt < tau ? (V0 * tt * tt * tt * (1 - tt / (2 * tau))) / (tau * tau) : V0 * (tt - tau / 2), total = V0 * (len - tau / 2), z = Z0 + total - dist; this._aim([0, H0, z], 0, P0, F0, f, w);
    const still = Math.max(bump(t, e.type - 2.4, e.type + 0.2, e.enter + 0.5, e.papers + 0.6), 0.8 * bump(t, e.clock - 0.8, e.clock + 0.8, e.point, len - 0.05)); s.amp = [AMP0[0] * (1 - 0.80 * still), AMP0[1] * (1 - 0.82 * still), AMP0[2] * (1 - 0.86 * still)]; s.swell = SW0 * (1 - 0.72 * still); s.sharp = lerp(0.9, 0.42, still); s.puff = 0.85; s.fine = 0.35 * (1 - still); s.streak = [240, 60];
    const P = this.phrase.ask, F = this.font, wide = this._wide(Z0 + 3.2), em = Math.min(1.46, (wide * 0.86) / F.ask.w), yb = 1.30;
    // markör och text
    const [n, since] = this._typed(P, t, e.type, e.typed), adv = F.ask.adv[n] * em, W = F.ask.w * em, sent = ramp(t, e.enter, e.enter + 0.9), gone = ramp(t, e.papers - 0.45, e.papers + 0.35), shift = -W / 2 * ramp5(t, e.type - 0.45, e.typed + 0.55), lift = 1.5 * ramp5(t, e.enter, e.enter + 1.5);
    const pulse = t > e.enter ? Math.exp(-(t - e.enter) * 4.5) * ramp(t, e.enter, e.enter + 0.06) : 0, x0 = shift - 0.02;
    if (n && gone < 1) s.quads.push(this._line('ask', x0, yb + lift, em, WARMW, (2.3 * lerp(1, 0.36, sent) + 2.6 * pulse) * (1 - gone), { edge: x0 + adv + 0.02 * em, hot: 1.7 * Math.exp(-Math.max(0, since) * 9) * (t < e.typed + 0.3 ? 1 : 0) }));
    const blink = t > e.type - 0.35 && t < e.typed + 0.35 ? 1 : 0.03 + 0.97 * this._blink(w), ch = 0.50 * em, cw = 0.034 * em; let cx = n ? x0 + adv + 0.10 * em : 0, cy = yb + 0.31 * em, ca = blink * 3.6 * (1 - ramp(t, e.enter, e.enter + 0.25)), hh = ch, hw = cw;
    if (t > e.enter + 0.3) { // när raden är skickad är markören borta. Den kommer tillbaka mellan de två talen, och blir ett ljus.
      const back = ramp(t, e.mine - 0.12, e.mine + 0.20), k = ramp5(t, e.point + 0.10, e.point + 0.72), sink = inOutCubic((t - e.point - 0.42) / 0.84); cx = 0; cy = lerp(yb + 0.31 * em, 0.165, sink); hh = lerp(ch, 0.05, k); hw = lerp(cw, 0.05, k); ca = back * lerp(lerp(blink, 1, ramp(t, e.point, e.point + 0.1)) * 3.6, 9, k) * (1 - ramp(t, len - 0.32, len - 0.06)); s.cold = 1.9 * ramp(t, len - 0.42, len - 0.10); s.air = 0.006 * lerp(1, 10, k); s.round = k; }
    s.cur = { box: [cx, cy, hw, hh], c: [0.52, 0.76, 1.0], a: ca }; s.curN = 1 - ramp(t, 1.3, 4); s.lamps = s.cold > 0 ? 'one' : null; s.halo = [0.75, 1.9, 1.5];
    if (t > e.enter) { const q = t - e.enter; s.ring = [q * 5.2, 1.6 + q * 0.5, 0.050 * Math.exp(-q * 0.55) * ramp(q, 0, 0.3), 2.1]; }
    // de sex artiklarna
    const out = ramp(t, e.clock - 0.38, e.clock + 0.26), pa = ramp(t, e.papers - 0.1, e.papers + 0.4) * (1 - out), lit = ramp(t, e.papers + 0.75, e.papers + 1.35), zP = -17, dP = z - zP, wp = this._wide(dP), h = Math.min(4.7, wp * 0.165), pw = h * 0.707, gap = Math.min(4.7, wp * 0.153);
    if (pa > 0) s.papers = { z: zP, w: pw, h, a: pa, c: [0.150, 0.205, 0.285], p: [0, 1, 2, 3, 4, 5].map((i) => { const u = outCubic((t - e.papers - 0.10 * i) / 1.7), x = (i - 2.5) * gap; return [x, lerp(-h * 1.02, 0.45 + 0.07 * Math.sin(w * 0.5 + i * 1.9), u) - 1.3 * out * out, i === 1 ? 1 : lerp(1, 0.55, lit), i === 1 ? lit : 0]; }) };
    const b2 = this.ctx.overlay.project([-1.5 * gap - (pw / 2) * (1 - 0.10 * Math.abs(Math.sin(-4.65 * gap + w * 0.11))), 0.45 + h, zP], this.camera), la = bump(t, e.papers + 0.85, e.papers + 1.35, e.clock - 0.25, e.clock + 0.15);
    const slim = this.ctx.core.aspect < 1, uh = this._u(); put('art', { cls: 'cap warm l', text: tr({ sv: 'Artikel 2 av 6', en: 'Paper 2 of 6' }), x: slim ? 0.075 : b2.x, y: b2.y - (slim ? 6.4 : 3.7) * uh, ax: '0%', ay: '-100%', a: la, style: 'font-weight:500' });
    put('art2', { cls: slim ? 'src wrap l' : 'src l', text: 'Auto Machine Learning for predicting Ship Fuel Consumption, 2018', x: slim ? 0.075 : b2.x, y: b2.y - 1.6 * uh, ax: '0%', ay: '-100%', a: la, w: slim ? 38 : undefined, style: slim ? 'font-size:calc(var(--u)*1.5)' : undefined });
    // tre kvart: en kall linje längs horisonten, och en räknare
    const head = lerp(-0.42, 0.42, inOutCubic((t - e.clock) / (e.done - e.clock))), ln = ramp(t, e.clock, e.clock + 0.1) * (1 - ramp(t, e.point + 0.10, e.point + 0.46)); if (ln > 0) s.line = { head, th: 0.00028, el: 0.0012, a: ln * lerp(0.85, 0.34, ramp(t, e.done, e.done + 1)), c: COLD };
    const up = ramp5(t, e.mine - 0.66, e.mine - 0.06), ck = ramp(t, e.clock + 0.08, e.clock + 0.48) * (1 - ramp(t, e.mine - 0.54, e.mine - 0.20)), cnt = Math.round(45 * clamp((t - e.clock) / (e.done - 0.55 - e.clock))), eN = 2.35 * Math.min(1, wide / 17), yN = 1.48, dw = F.cw * eN * 0.94;
    if (ck > 0) { const wm = F.min.w * eN * 0.42, tot = dw * 2 + 0.17 * eN + wm, xL = -tot / 2, y = yN + 1.3 * up; if (cnt > 9) s.quads.push(this._digit(Math.floor(cnt / 10), xL, y, eN, COLD, 1.6 * ck)); s.quads.push(this._digit(cnt % 10, xL + dw, y, eN, COLD, 1.6 * ck)); s.quads.push(this._line('min', xL + dw * 2 + 0.17 * eN, y, eN * 0.42, COLD, 1.2 * ck)); }
    // de två talen. Presentationen stannar 0,2 s efter mine och 0,1 s efter point: då ska bilden vara färdig, inte mitt i en toning.
    const off = 1 - ramp(t, e.point + 0.10, e.point + 0.50), m1 = ramp(t, e.mine - 0.08, e.mine + 0.20) * off, m2 = ramp(t, e.ai, e.ai + 0.4) * off, eB = Math.min(2.55, (0.43 * wide) / (0.62 + F.ai.w)), gapB = 0.62 * eB, mw = F.mine.w * eB, aw = F.ai.w * eB;
    if (m1 > 0) s.quads.push(this._line('mine', -gapB - mw, yN, eB, WARM, 2.3 * m1 * lerp(1, 0.72, m2))); if (m2 > 0) s.quads.push(this._line('ai', gapB, yN, eB, COLD, 1.9 * m2));
    const pr = (x, y) => this.ctx.overlay.project([x, y, 0], this.camera), a1 = pr(-gapB - mw / 2, yN + 0.86 * eB), a2 = pr(gapB + aw / 2, yN + 0.86 * eB), u = pr(0, 0.42);
    put('jag', { cls: 'cap warm c', html: tr({ sv: 'Min siffra, enligt AI:n', en: 'My score, according to the AI' }).replace(', ', slim ? ',<br>' : ', '), x: a1.x, y: a1.y, ay: '-100%', a: m1 }); put('aix', { cls: 'cap cold', text: tr({ sv: 'AI:n, 2026', en: 'The AI, 2026' }), x: a2.x, y: a2.y, ay: '-100%', a: m2 });
    put('r2', { cls: 'cap wrap c', text: tr({ sv: 'R². Hur väl modellen träffar mätvärdena. 1\u200a är\u00a0perfekt.', en: 'R². How well the model fits the measurements. 1\u200a is\u00a0perfect.' }), x: 0.5, y: u.y, w: this.ctx.core.aspect < 1 ? 40 : 60, a: 0.9 * ramp(t, e.mine + 0.35, e.mine + 0.9) * off });
    this._postNight(0);
  }

  // ================================================================ ljus
  _pathLjus(e, len) {
    const key = JSON.stringify([e, len]); if (this.paths.ljus?.key === key) return this.paths.ljus; const A = e.ai + 0.5, U = e.full + 1.6;
    return (this.paths.ljus = { key,
      z: curve([[0, Z0], [e.wave, 33.8], [e.full, 29.6], [U, 19.4], [A, 3.10], [e.go, 2.66], [e.title, -2.9], [e.titleOut, -10.0], [len, -12.4], [len + 2, -13.0]], -V0, 0),
      y: curve([[0, H0], [e.wave - 0.2, 1.04], [e.full - 0.6, 11.4], [e.full + 0.3, 11.5], [U, 7.2], [A, 0.80], [e.go, 0.72], [e.title, 1.22], [e.titleOut, 1.30], [len, 1.22], [len + 2, 1.20]]),
      x: curve([[0, 0], [U, 0], [A, 0.62], [e.go, 0.66], [e.title, 0.66], [e.titleOut, 0.32], [len, 0.24]]),
      yaw: curve([[0, 0], [U, 0], [A, -5.0], [e.go, -4.2], [e.title, 0], [len, 0]]),
      pitch: curve([[0, P0], [e.wave, P0], [e.full, -8.8], [U, -9.2], [U + (A - U) * 0.5, -9.6], [A, -7.6], [e.go, -6.8], [e.title, 1.9], [e.titleOut, 1.9], [len, 3.9], [len + 2, 4.3]]),
      fov: curve([[0, F0], [e.wave, 20.4], [e.full, 37], [U, 36], [A, 30], [e.go, 30], [e.title, 34], [e.titleOut, 34], [len, 30]]),
    });
  }
  ljus(t, w, f, s) {
    const e = f.ev, len = f.len, c = this._pathLjus(e, len), put = this.put, tr = (x) => this.ctx.tr(x), L = this.hav.lay, port = this.ctx.core.aspect < 1; s.kind = 'ljus';
    const z = c.z(t), y = c.y(t), x = c.x(t); this._aim([x, y, z], c.yaw(t), c.pitch(t), c.fov(t), f, w, lerp(0.004, 0.012, ramp(t, e.wave, e.full)));
    const s1 = clamp((t - e.wave) / (e.full - e.wave)), all = smooth((s1 - 0.25) / 0.75); { const q = clamp((t - e.wave) / (e.full - e.wave), 0, 1.6); this._night(s, all, smooth((s1 - 0.12) / 0.4), ramp(q, 0.72, 1.06)); s.lit = reach(q); }
    s.sub = 0.72 * bump(t, e.wave - 0.2, e.wave + 1, e.ai - 0.7, e.ai + 0.2);
    const live = ramp(t, 0, 2.6); const grow = ramp(t, e.wave - 1.5, e.wave + 3); s.amp = [lerp(lerp(AMP0[0], 0.24, live), 0.85, grow), lerp(lerp(AMP0[1], 0.15, live), 0.48, grow), lerp(lerp(AMP0[2], 0.42, live), 0.30, grow)]; s.swell = lerp(lerp(SW0, 0.03, live), 0.22, ramp(t, e.wave - 1, e.full)); s.puff = lerp(lerp(0.85, 0.15, live), 0.85, grow); s.fine = 0.35; s.streak = [240, lerp(60, 15, ramp(t, e.wave, e.wave + 2.5)) + 10 * ramp(t, e.go + 1, e.title)];
    const near = bump(t, e.ai - 0.5, e.ai + 0.3, e.go + 0.2, e.go + 1.6); s.ev = [e.first, e.wave, e.full, t]; const high = clamp((y - 1.5) / 10); s.mist[3] = lerp(lerp(0.62, 0.26, ramp(t, e.full, e.ai)), 0.40, high); s.mistW[3] = lerp(0.62, 0.55, high); s.fog = lerp(0.0003, 0.00017, high); s.cold = 1.9 - 0.4 * near + 0.7 * high; s.warm = 1.62 * lerp(1, 0.62, near); s.lamps = 'all'; s.halo = [0.75, lerp(1.9, 1, ramp(t, e.wave, e.wave + 2)), lerp(1.5, 3.4, high)];
    // skärpan: allt skarpt i det stora, grunt nära AI:ns ljus, och till sist släpper den helt
    const dC = Math.hypot(x, y - 0.17, z), sh = ramp(t, e.ai - 1.1, e.ai + 0.2) * (1 - ramp(t, e.go + 0.4, e.title)), out = ramp5(t, e.titleOut - 0.2, len - 0.15); s.lens = sh > 0 ? [92 * sh, Math.max(1.0, dC) * Math.pow(9, ramp(t, e.go + 0.1, e.go + 1.7)), 90, 1] : [0, 10, 0, 1];
    if (out > 0) { s.lens = [54 * smooth(out * 1.4), lerp(4.2, 0.45, out), 200, 1 - ramp(out, 0.4, 0.9)]; s.mirror = 0.30 * ramp(out, 0.3, 0.8);
      // de långt borta slocknar först, sedan falnar de nära. Horisonten ligger där nästa bild har sin, så att skivorna tonar över i fartygets fönster.
      const dör = ramp(t, len - 1.0, len + 0.5), k = 1 - 0.80 * dör; s.halo[2] *= 1 - ramp(t, len - 1.3, len - 0.2); s.warm *= lerp(1, 0.42, ramp(t, len - 0.7, len + 0.9)); for (let j = 0; j < 3; j++) { s.mistW[j] *= k; s.glow[j] *= k; } s.band[3] *= k; s.star *= 1 - ramp(out, 0.1, 0.6); }
    // texten
    const cnt = t < e.wave ? upper(L.sorted, (t - e.first) / (e.wave - e.first) - 1) : t >= e.full ? N : upper(L.sorted, s1), na = bump(t, e.wave + 0.9, e.wave + 1.7, e.full + 1.75, e.full + 2.35), c0 = f.seg?.c?.t0 ?? e.wave + 2.8;
    put('n', { cls: 'num warm', text: this.ctx.num(cnt), x: 0.5, y: 0.125, a: na }); put('n2', { cls: 'cap', text: tr({ sv: 'varje ljus är 45 minuter', en: 'each light is 45 minutes' }), x: 0.5, y: 0.125 + 4.95 * this._u(), a: na * 0.92 * ramp(t, c0 - 0.1, c0 + 0.6) }); // förklaringen kommer när rösten säger den
    // AI:ns ljus: en tunn linje ut från lyktan, och vad den är
    const side = this.ctx.overlay.project([0.20, 0.235, 0], this.camera), aa = bump(t, e.ai, e.ai + 0.5, e.go, e.go + 0.5), Lw = (port ? 3 : 4.2) * ramp5(t, e.ai, e.ai + 0.7), uw = this._u() / this.ctx.core.aspect;
    s.lead = aa > 0.001 && !f.rewind ? [(side.x + Lw * uw) * 2 - 1, 1 - side.y * 2, 0.8 * aa, this._u() * this.ctx.core.h] : null; put('ai', { cls: 'cap cold l', text: tr({ sv: 'AI:n, 45 minuter', en: 'The AI, 45 minutes' }), x: side.x + (Lw + 0.9) * uw, y: side.y, ax: '0%', a: aa * ramp(t, e.ai + 0.25, e.ai + 0.75), style: 'font-weight:500;text-shadow:0 0 .35em rgba(5,7,13,.9),0 0 .9em rgba(5,7,13,.85),0 0 1.8em rgba(5,7,13,.8),0 0 3em rgba(5,7,13,.6)' }); // en guldkam går bakom etiketten: mjukt mörker håller den läsbar
    const ta = bump(t, e.title, e.title + 0.9, e.titleOut + 0.11, e.titleOut + 0.84); put('t', { cls: 'title', text: tr({ sv: 'Tre ord', en: 'Three Words' }), x: 0.5, y: 0.275, a: ta, words: { t: t - e.title, step: 0.28, dur: 1.25 }, style: port ? '' : 'font-size:calc(var(--u)*9.4);letter-spacing:-.018em' }); put('t2', { cls: 'sub', text: tr({ sv: 'En doktorsavhandling, en gång till', en: 'A doctoral thesis, one more time' }), x: 0.5, y: 0.275 + (port ? 6.9 : 7.5) * this._u(), a: 0.94 * ta * ramp(t, e.title + 0.65, e.title + 1.5) });
    this._postNight(all);
  }

  // Utforska: samma bild som i filmen när alla är tända. Kretsa, gå till ett dygn, peka på ett ljus.
  // Ett dygn ses utifrån och in, så att alla tidigare dagar ligger bakom det. Resan dit är den enda rörelsen som minns var den var.
  utforska(t, w, f, s) {
    const e = f.ev, u = this.ctx.user, orb = f.orbit || {}, L = this.hav.lay, put = this.put, tr = (x) => this.ctx.tr(x), lang = this.ctx.lang, port = this.ctx.core.aspect < 1, snd = this.ctx.snd, P = this._pathLjus(e, f.len); s.kind = 'ljus';
    const v = clamp(Math.round(u.dag || 0), 0, Math.floor(N / DAY)), day = v - 1, z0 = P.z(e.full), y0 = P.y(e.full) - 0.17, e0 = Math.atan2(y0, z0), T = { x: 0, z: 0, R: Math.hypot(y0, z0), el: e0, up: P.pitch(e.full) * RAD + e0, yaw: 0, lit: 0, fov: P.fov(e.full) };
    const asp0 = this.ctx.core.aspect, half = Math.tan((P.fov(e.full) * RAD) / 2) * asp0 * (asp0 < 1.6 ? Math.min(1.6 / asp0, 1.75) : 1); // halva bildbredden på en meters håll
    const vw = globalThis.innerWidth || 1440, fri = port ? 1 : clamp(1 - (Math.max(vw * 0.024, 12) + 350) / vw, 0.55, 0.85), mitt = port ? 0.5 : (0.05 + fri) / 2; // spelarens panel täcker bildens högra kant i liggande format: dygnet får platsen till vänster om den
    if (day >= 0) { let sx = 0, sz = 0, n = 0, r = 0, dj = 0; const a = day * DAY, b = Math.min(N, a + DAY); for (let i = a; i < b; i++) { sx += L.X[i]; sz += L.Z[i]; n++; } sx /= n; sz /= n; const kk = smooth((v - 2) / 14), yw = Math.atan2(sx, sz) * kk, cy = Math.cos(yw), sy = Math.sin(yw); for (let i = a; i < b; i++) { const dx = L.X[i] - sx, dz = L.Z[i] - sz; r = Math.max(r, Math.abs(dx * cy - dz * sy)); dj = Math.max(dj, dx * sy + dz * cy); } Object.assign(T, { x: sx * lerp(0.3, 1, kk), z: sz * lerp(0.3, 1, kk), R: clamp((r * 1.12) / (half * (port ? 1 : Math.min(1, (fri - 0.05) * 1.12))) + dj * 0.8 + 5, 12, 2400), el: 15.5 * RAD, up: 6.6 * RAD, yaw: yw, lit: 1 }); }
    const X = this.trip || (this.trip = { w: -1e9 }), dt = w - X.w, k = dt < 0 || dt > 0.5 || X.x === undefined ? 1 : 1 - Math.exp(-dt * 3.4); let dy = T.yaw - (X.yaw || 0); dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (k === 1) Object.assign(X, T); else { for (const q of ['x', 'z', 'R', 'el', 'up', 'lit', 'fov']) X[q] += (T[q] - X[q]) * k; X.yaw += dy * k; } X.w = w;
    const rest = Math.hypot(T.x - X.x, T.z - X.z), lit = X.lit; this._night(s, 1 - 0.80 * lit, 1 - 0.90 * lit, 1 - 0.88 * lit); s.amp = [0.85, 0.48, 0.30]; s.swell = 0.22; s.puff = 0.85; s.fine = 0.35; s.streak = [260, 16]; s.ev = [-9, -6, -4, 9]; s.cold = 2.6; s.warm = 1.62; s.lamps = 'all'; s.far = true; s.halo = [0.75, lerp(1, 1.5, lit), lerp(3.4, 1.5, lit)]; s.mist[3] = lerp(0.40, 0.34 / Math.max(1, X.R / 90), lit); s.mistW[3] = lerp(0.55, 0.80, lit); s.fog = 0.00017 / Math.max(1, X.R / 220); s.day = [day, lit, 0.27, 1.75];
    const th = X.yaw + (orb.yaw || 0), ph = clamp(X.el + (orb.pitch || 0), 0.03, 1.45), Rn = (X.R + Math.min(rest * 0.5, 260)), R = Math.max(1.6, Rn * Math.exp(orb.dolly || 0)), cam = this.camera; cam.aspect = this.ctx.core.aspect;
    const pitch = Math.min(-ph + X.up * clamp((R - 2) / Math.max(1, X.R - 2), 0, 1.3) * (1 - smooth((ph - X.el) / 0.8)), 0.01), pos = [X.x + Math.sin(th) * Math.cos(ph) * R, Math.max(0.5, 0.17 + Math.sin(ph) * R), X.z + Math.cos(th) * Math.cos(ph) * R];
    aim(cam, { p: pos, l: [pos[0] - Math.sin(th) * Math.cos(pitch) * 10, pos[1] + Math.sin(pitch) * 10, pos[2] - Math.cos(th) * Math.cos(pitch) * 10], f: X.fov, r: 0 }, { hand: 0.01, w, seed: 3 }); { const pm = cam.projectionMatrix; pm.elements[8] = (1 - 2 * mitt) * smooth(lit); cam.projectionMatrixInverse.copy(pm).invert(); }
    // närmaste ljus under pekaren. När en dag är vald går bara den dagens ljus att peka på, annars säger etiketten en annan dag än rubriken
    const i0 = day >= 0 ? day * DAY : 0, i1 = day >= 0 ? Math.min(N, i0 + DAY) : N, Wx = day >= 0 ? 1e4 : 420;
    const px = u.px ?? (this.ctx.pointer.on ? this.ctx.pointer.x : -1), py = u.py ?? this.ctx.pointer.y; let best = -2, bd = (port ? 0.06 : 0.045) * (day >= 0 ? 1.5 : 1), bx = 0, by = 0; const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, asp = cam.aspect;
    if (px >= 0) for (let i = -1; i < i1; i++) { if (i === 0) i = i0; const x = i < 0 ? 0 : L.X[i], z = i < 0 ? 0 : L.Z[i], W = m[3] * x + m[7] * 0.17 + m[11] * z + m[15]; if (W < 0.5 || W > Wx) continue; const sx = ((m[0] * x + m[4] * 0.17 + m[8] * z + m[12]) / W) * 0.5 + 0.5, sy = 0.5 - ((m[1] * x + m[5] * 0.17 + m[9] * z + m[13]) / W) * 0.5, d = Math.hypot((sx - px) * asp, sy - py) - 0.10 / W; if (d < bd) { bd = d; best = i; bx = sx; by = sy; } }
    if (best >= 0) s.pick = best; else if (best === -1) s.cold = 4.2;
    if (best !== this.last && w - (this.rang || 0) > 0.07) { if (best >= 0) snd?.bell(392 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][Math.floor((best % DAY) / 4)] / 12), { gain: 0.10, pan: bx * 1.4 - 0.7, sec: 1.6 }); else if (best === -1) snd?.sure(0.10); this.last = best; this.rang = w; } // en liten klocka per ljus: låg på natten, hög på kvällen
    if (best > -2) { const top = this.ctx.overlay.project([best < 0 ? 0 : L.X[best], 0.42, best < 0 ? 0 : L.Z[best]], cam), hL = port ? 5 : 5.6, warm = best >= 0, right = !port && top.x + (warm ? 0.29 : 0.17) > fri, d = whenOf(Math.max(0, best));
      const fs = port ? 1.7 : 1.5, wl = (warm ? 34 : 19) * 0.52 * fs * 0.01 * (port ? 2 : 1), sky = '<i style="position:absolute;z-index:-1;inset:-1.3em -2.4em -1em;background:radial-gradient(closest-side,rgba(6,5,9,.64),rgba(6,5,9,.50) 46%,rgba(6,5,9,.18) 78%,rgba(6,5,9,0))"></i>'; // en mjuk oval utan kanter, så att ljusen bakom tonar bort i stället för att klippas
      put('pt', { cls: `lab ${warm ? 'warm' : 'cold'} ${port ? 'c' : right ? 'r' : 'l'}`, html: sky + (warm ? `${dateText(d, lang)}, ${lang === 'en' ? '' : 'kl. '}${clockText(d, lang)}<br><span style="opacity:.82;font-weight:400">${tr({ sv: 'ljus nummer', en: 'light number' })} ${this.ctx.num(best + 1)}</span>` : tr({ sv: 'AI:n, 45 minuter', en: 'The AI, 45 minutes' })), x: port ? clamp(top.x, 0.03 + wl / 2, 0.97 - wl / 2) : top.x + (right ? -0.001 : 0.001), y: top.y - 0.006 - hL * this._u(), ax: port ? '-50%' : right ? '-100%' : '0%', ay: port ? '-100%' : '0%', a: 1, style: `font-size:calc(var(--u)*${fs});padding:${port ? '.1em .4em .3em' : '.12em .7em .2em'};text-shadow:0 0 .3em rgba(6,5,9,.9),0 0 .8em rgba(6,5,9,.8),0 0 1.8em rgba(6,5,9,.6)` });
      put('pl', { html: `<i style="display:block;width:max(1px,calc(var(--u)*.075));height:100%;background:linear-gradient(to top,rgba(255,255,255,0),${warm ? 'rgba(255,215,154,.9)' : 'rgba(188,211,236,.9)'} 30%)"></i>`, x: top.x, y: top.y - 0.006, ay: '-100%', a: 1, style: `height:calc(var(--u)*${hL})` }); }
    const uh = this._u(), yh = this.ctx.overlay.project([pos[0] - Math.sin(th) * 1e4, pos[1], pos[2] - Math.cos(th) * 1e4], cam).y, sk = smooth((0.235 - yh) / 0.10); // vrids blicken nedåt hamnar texten över ljusen: då får den en mjuk skugga bakom sig
    put('sk', { html: '<i style="display:block;width:100%;height:100%;background:linear-gradient(to bottom,rgba(6,5,9,.90),rgba(6,5,9,.86) 34%,rgba(6,5,9,.70) 58%,rgba(6,5,9,.36) 78%,rgba(6,5,9,.10) 92%,rgba(6,5,9,0))"></i>', x: 0.5, y: 0, ay: '0%', w: port ? 56 : 130, a: sk * (1 - 0.7 * lit), style: `height:calc(var(--u)*${port ? 40 : 25})` });
    // samma text på samma plats som i filmen, eller dygnets datum
    if (day < 0) { put('n', { cls: 'num warm', text: this.ctx.num(N), x: 0.5, y: 0.125, a: 1 }); put('n2', { cls: 'cap', text: tr({ sv: 'varje ljus är 45 minuter', en: 'each light is 45 minutes' }), x: 0.5, y: 0.125 + 4.95 * uh, a: 0.92 }); }
    else { put('eh', { cls: 'head warm', text: dateText(whenOf(day * DAY), lang).split(' ').slice(1).join(' '), x: 0.5, y: 0.105, a: 1 }); put('es', { cls: 'cap', text: tr({ sv: '32 ljus är ett dygn', en: '32 lights are one day' }), x: 0.5, y: 0.105 + 4.3 * uh, a: 0.92 }); }
    if (day >= 0 || best >= 0) put('en', { cls: 'src', text: tr({ sv: 'Räknat från den 3 september 2013, ett antaget startdatum', en: 'Counted from 3 September 2013, an assumed start date' }), x: 0.5, y: (day < 0 ? 0.125 + 6.86 * uh : 0.105 + 6.5 * uh) + (port ? 0.55 * uh : 0), a: 0.85 });
    this._postNight(1); this.post.exposure = lerp(this.post.exposure, 1.7, lit);
  }

  // ================================================================ igen
  // Markörens plats och storlek i filmens allra första bild, som andel av bildens höjd. I tystnaden före svaret står den på exakt samma ställe.
  _first() { const a = this.ctx.core.aspect, T = tanF(F0, a), len = this.ctx.director?.shots.find((x) => x.id === 'ord')?.len ?? 22.16, d = Z0 + V0 * (len - 2.5), em = Math.min(1.46, (2 * (Z0 + 3.2) * T * a * 0.86) / this.font.ask.w); return { y: 0.5 - Math.tan(Math.atan2(1.30 + 0.31 * em - H0, d) - P0 * RAD) / (2 * T), r: (0.25 * em) / (d * T) }; }
  // När rösten börjar på "All the others": den andra meningen i repliken b, ur undertexternas tider. Vågen följer rösten på båda språken.
  _andra(e, seg) {
    const l = this.ctx.lang === 'sv' ? 'sv' : 'en', k = l + e.answer; if (this.dA?.k === k) return this.dA.t; const t0 = this.tl.scenes.find((x) => x.id === 'igen')?.start ?? 0, m = (this.tl.cc?.[l] || []).filter((x) => x[0] > t0 + e.answer - 0.5 && x[0] < t0 + e.words), b = seg?.b || { t0: e.answer, t1: e.answer + 6.1 };
    this.dA = { k, t: m.length > 1 ? m[1][0] - t0 : lerp(b.t0, (l === 'en' && b.t1en) || b.t1, l === 'en' ? 0.485 : 0.452) }; return this.dA.t;
  }
  _pathIgen(e, len, port, A) {
    const key = JSON.stringify([e, len, port, A]); if (this.paths.igen?.key === key) return this.paths.igen; const q = e.quiet, still = q + 2.7, c = e.credits;
    return (this.paths.igen = { key, still,
      z: curve([[0, ZS + 10.1], [q - 0.6, ZS + 0.62], [still, ZS], [c + 0.4, ZS], [c + 5, ZS - 0.95], [len, ZS - 3.0]], -0.26, -0.40),
      y: curve([[0, 5.0], [7, 4.5], [e.words - 2, 1.32], [e.four + 2, 1.12], [still, 1.08], [len, 1.08]]),
      hz: curve([[0, port ? 0.541 : 0.57], [1.6, port ? 0.541 : 0.57], [8.8, 0.385], [e.words - 2, 0.54], [e.four + 0.5, 0.575], [q, 0.575], [still, HZ], [c + 0.6, HZ], [c + (port ? 3.7 : 4.4), port ? 0.69 : 0.655], [len, port ? 0.695 : 0.66]]), // horisontens plats i bilden
      fov: curve([[0, 29], [e.words, 23.5], [len, 23.5]]),
      day: curve([[0, 0], [e.dawn, 0.05], [e.answer - 1, 0.50], [A + 0.5, 0.54], [A + 4.2, 1.50], [e.four, 2.0], [q, 2.6], [still + 1, 3.0], [c, 3.0], [len - 2.5, 4], [len + 2, 4]]),
    });
  }
  igen(t, w, f, s) {
    const e = f.ev, len = f.len, put = this.put, F = this.font, asp = this.ctx.core.aspect, port = asp < 1, uh = this._u(); s.kind = 'igen';
    // Scenen före slutar på det sista ljuset vid bokomslagets målade horisont. Havet öppnar med ett ljus på samma ställe, sedan sänks blicken.
    // I tystnaden före svaret står kameran helt still. Den börjar röra sig igen när solen går upp.
    const A = this._andra(e, f.seg), c = this._pathIgen(e, len, port, A), z = c.z(t), T = tanF(c.fov(t), asp), rest = 1 - bump(t, c.still - 1.5, c.still, e.credits + 0.4, e.credits + 3);
    // orden hänger på ett plan i luften. Läge och storlek räknas ur filmens första bild, sedda från platsen där kameran står still
    const D = 36.5, A0 = this._first(), T1 = tanF(23.5, asp), em = A0.r * 4 * D * T1, y1 = c.y(e.know) + D * Math.tan(Math.atan((HZ - 0.5) * 2 * T1) + Math.atan((0.5 - A0.y) * 2 * T1)), yb = y1 - 0.31 * em, P = this.phrase.know, W = F.know.w * em, dotX = CX - W / 2 + ((F.know.adv[P.length - 1] + F.know.adv[P.length]) / 2) * em, dotY = yb + 0.055 * em, sunAz = Math.atan2(dotX - CX, D) / RAD; s.panZ = ZS - D;
    // det sista kornet på bokomslaget står på en bestämd plats i bilden (GRY i spiken.js). Blicken börjar vriden så att punkten tänds exakt där, och rätas sedan ut så långsamt att det inte märks
    const vrid = (1 - ramp(t, 1.2, 9.5)) * (sunAz - Math.atan(((port ? 0.6912 : 0.6238) - 0.5) * 2 * T * asp) / RAD); this._aim([CX, c.y(t), z], vrid, Math.atan((c.hz(t) - 0.5) * 2 * T) / RAD, c.fov(t), f, w, 0.004 * rest);
    // himlen
    const d = clamp(c.day(t), 0, 4), i = Math.min(3, Math.floor(d)), q = d - i, up = clamp((t - e.credits) / (len - e.credits)), br = ramp(t, e.credits + 0.2, e.credits + 3.2), spark = ramp(t, e.credits + 0.35, e.credits + 1.3), sunEl = lerp(-0.62, 1.32, 1 - Math.pow(1 - up, 1.35));
    s.sky = { side: lerp(0.60, 0.44, clamp(d / 3)), a: mixS(DAWN[i].a, DAWN[i + 1].a, q), b: mixS(DAWN[i].b, DAWN[i + 1].b, q) }; s.star = 0.42 * (1 - ramp(d, 0.25, 1.1));
    // när ljusen slocknar tar de värmen med sig ur luften: blå timme runt den enda lyktan. Vågen ger den tillbaka.
    const ny = t >= A - 0.05, slut = e.answer + 0.70, ensam = bump(t, e.answer + 0.5, e.answer + 1.5, A - 0.1, A + 0.9), alla = ny ? ramp(t, A + 1.1, A + 2.4) : 1 - ramp(t, e.answer + 0.02, e.answer + 0.45); if (alla < 1) { const m = mix3([0.52, 0.66, 0.92], [1, 1, 1], alla); for (const r of ['a', 'b']) s.sky[r] = s.sky[r].map((x) => x.map((v, j) => v * m[j])); s.star *= 1 + 0.7 * (1 - alla); }
    // gryningens första ljus: en punkt vid horisonten, där solen sedan går upp. Den löses upp i himlen när dagen kommer.
    const p1 = 1 - ramp(t, e.dawn, e.dawn + 4.2), open = 1 - ramp(t, e.dawn + 4.4, e.dawn + 9);
    s.sun = [sunAz, t < e.credits - 1 ? lerp(-0.62, 0.22, open) : sunEl];
    if (t < e.dawn + 6) { s.sunC = [1.0, 0.60, 0.27]; s.disc = 0.0014; s.beam = [0.17 * p1, 9 * p1, 0.012 * p1]; s.aur = [0.045 * p1, 0.016 * ramp(t, 0.5, e.dawn + 1) * open, 0]; s.sunG = [0.105, 0.060, 0.026].map((x) => x * p1); s.front = lerp(170, 24, ramp(t, -0.6, 3.0)); }
    else { s.sunC = [1.0, 0.50, 0.155].map((x) => x * lerp(0.55, 1.35, br)); s.disc = 0.0090; s.beam = [spark * lerp(0.75, 1.1, br), 30, spark * lerp(0.34, 0.25, br)]; s.aur = [1.1 * br, 0.016 * open + 0.10 * smooth((d - 1) / 2) + 0.55 * br, 0.10 * smooth((d - 1) / 2) - 0.065 * br]; s.sunG = [0.70, 0.340, 0.100].map((x) => x * br); s.front = Math.min(9000, c.y(t) / (0.150 * Math.pow(clamp((t - e.credits - 0.35) / 4.6), 1.45) + 1e-5)); }
    s.cloud = [0.75, 0.9 * ramp(d, 0.05, 0.8) + 0.5 * br, 0.75]; { const d2 = d < 3 ? d / 6 : (d - 2) / 2, high = clamp((c.y(t) - 1.4) / 3.6); s.fog = 0.00055; s.deep = [0.0016 + 0.004 * clamp(d - 3), 0.0050 + 0.008 * d2, 0.0090 + 0.010 * d2]; s.mist = [0.90, 0.90, 0.93, lerp(0.42, 2.6, high) * lerp(0.22, 1, ramp(t, 1.4, 6.5))]; s.mistW = [0.05 * (1 - d2), 0.022 * (1 - d2), 0.006, 0.85]; s.band = [1, 0.46, 0.14, 0.022 * (1 - 0.6 * d2)]; s.glow = [0.030 * (1 - d2), 0.013 * (1 - d2), 0.004 * (1 - d2), 0.02];
    // vattnet blir blankt i tystnaden. Med solen kommer en bris som krusar det igen.
      const still = bump(t, e.quiet, c.still + 0.4, e.credits + 0.6, e.credits + 4); s.amp = [lerp(0.44, 0.046, still), lerp(0.17, 0.011, still), lerp(lerp(0.11, 0.24, ramp(t, e.credits, e.credits + 4)), 0.007, still)]; s.swell = lerp(0.07, 0.010, still); s.sharp = lerp(0.9, 0.42, still); s.puff = 0.9; s.fine = 0.45 * (1 - 0.9 * still); s.streak = [240, 20];
    // ljusen: de tänds från horisonten och in mot oss, och brinner sedan blekare för varje minut
      // "45 minuter räcker för att få ett svar": en by går in från horisonten och släcker alla ljus utom AI:ns. "All the others": vågen från ljus går en gång till, nu på två sekunder, och gryningen följer med den ut.
      s.ev = ny ? [A - 0.05, A + 0.08, A + 2.12, t] : [3.3, 3.1, 0.1, t]; if (!ny && t > e.answer - 1) s.ut = [e.answer, slut, slut + 0.30, t];
      s.mork = bump(t, e.answer, e.answer + 0.3, A + 2.6, A + 3); if (ny && t < A + 3) s.lit = Math.max(1, reach((t - A) / 2.04)); else if (!ny && t > e.answer) s.lit = Math.max(1, reach(1 - (t - e.answer) / 0.70)); if (alla < 1) { for (let j = 0; j < 3; j++) s.glow[j] *= alla; s.band[3] *= alla; }
      const see = bump(t, e.answer - 0.3, e.answer + 1.6, e.words + 1, e.words + 5), k = smooth(d / 2.2); s.lamps = 'all'; s.far = false; s.warm = lerp(1.45, 1.05, k) * (1 - 0.18 * see); s.cold = (lerp(1.25, 1.15, k) + 0.95 * see + 0.10 * ensam) * ramp(t, 2.2, 3.4); s.halo = [lerp(0.75, 0.48, d2) * (1 + 1.4 * ensam), lerp(1, 0.62, d2) * (1 + 1.5 * ensam), lerp(1.3, 0.6, d2)]; { const L = ramp(t, 0.1, 2.6); for (let j = 0; j < 3; j++) { s.mistW[j] *= L; s.glow[j] *= L; } s.band[3] *= L; }
      const am = mix3(s.sky.a[2], s.sky.b[2], 0.3); const bl = s.mork * (1 - alla); s.amb = am.map((x, j) => x * 0.62 * (1 + 0.95 * bl) + [0.017, 0.010, 0.009][j] * bl); s.sunB = [1.0, 0.41, 0.105].map((x) => x * br); }
    s.sub = 0.66 * bump(t, e.dawn - 0.3, e.dawn + 1.2, e.quiet - 0.2, e.quiet + 1.2); // ljusen längst ned i mitten dämpas så länge undertexten står där
    this._errata(t, w, e, port, uh, z, { em, x: CX, y: y1 }, f.seg?.d?.t0 ?? e.four + 1.3);
    // svaret, medan rösten säger det. Sedan står allt still tills punkten blir solen.
    const [n, since] = this._typed(P, t, e.know, e.know + 0.85), adv = F.know.adv[n] * em, sol = t > e.credits, x0 = CX - (W / 2) * ramp5(t, e.know - 0.35, e.know + 0.95), wipe = clamp((t - e.credits - 0.5) / 1.7), gone = ramp(t, e.credits + 1.9, e.credits + 2.4);
    if (n && gone < 1) s.quads.push(this._line('know', x0, yb, em, WARMW, lerp(2.9, 3.6, ramp(t, e.credits, e.credits + 1)) * (1 - gone), { from: x0 - 2.4 + wipe * (W + 3.4), edge: sol ? x0 + F.know.adv[P.length - 1] * em + 0.005 * em : x0 + adv + 0.02 * em, hot: 1.4 * Math.exp(-Math.max(0, since) * 9) * (t < e.know + 1.2 ? 1 : 0) }));
    if (t > c.still && !sol) Object.assign(s.cur, { box: [x0 + adv + (n ? 0.10 * em : 0), y1, 0.034 * em, 0.5 * em], a: s.cur.a * (1 - ramp(t, e.credits - 0.18, e.credits - 0.04)) });
    if (sol) { // punkten tänds, sjunker till horisonten och blir solens första strimma. Allra sist står markören ensam i mitten, som i filmens början.
      const g = ramp(t, e.credits, e.credits + 0.9), sink = inOutCubic((t - e.credits - 0.1) / 1.0), hy = this._onPlane(0.5, c.hz(t), s.panZ)[1], back = ramp(t, len - 1.3, len - 0.6);
      if (back > 0) { const [X, Y] = this._onPlane(0.5, A0.y, s.panZ), m = 2 * (z - s.panZ) * tanF(c.fov(t), asp); s.cur = { box: [X, Y, 0.068 * A0.r * m, A0.r * m], c: [1.0, 0.58, 0.22], a: 7 * back * (0.03 + 0.97 * this._blink(w)) }; s.air = 0.02; s.near = 0.12; }
      else { s.cur = { box: [dotX, lerp(dotY, hy, sink), 0.058 * em, 0.058 * em], c: [1.0, 0.62, 0.28], a: lerp(3.4, 16, g) * (1 - ramp(t, e.credits + 0.95, e.credits + 1.5)) }; s.round = 1; s.air = 0.10 * g; s.near = 0.35 * g; } }
    this._credits(t, e, len, port, uh);
    Object.assign(this.post, { exposure: lerp(1.45, 1.0, smooth(d / 2.4)) * lerp(1, 0.66, ramp(t, e.credits + 0.6, e.credits + 5)), bloom: lerp(0.12, 0.15, br), knee: 0.9, radius: 0.78, contrast: 1.12, saturation: lerp(1.16, 1.24, br), vignette: 0.30, grain: lerp(0.022, 0.015, clamp(d / 3)), ca: 0.05 });
  }
  // Rättelselistan. Rubriken kommer på four, och hans fyra rader på en gång när rösten säger att de fanns (d0). Den femte skriver markören, och den sjätte får ingen siffra.
  _errata(t, w, e, port, uh, z, C, d0) {
    const s = this.s, put = this.put, L = ERRATA[this.ctx.lang] || ERRATA.en, asp = this.ctx.core.aspect, M = this._mat(), col = M.col, size = port ? Math.min(2.05, 44.5 / (col + M.wide)) : 2.0, lx = port ? 0.06 : 0.5 - ((col + M.wide) * size * uh) / asp / 2, y0 = port ? 0.115 : 0.105, lh = size * (port ? 1.72 : 1.66) * uh, y = (j) => y0 + (port ? 4.4 : 3.7) * uh + j * lh;
    const out = 1 - ramp(t, e.quiet + 0.4, e.quiet + 2.0), a = ramp(t, e.four, e.four + 0.9) * out, r0 = Math.max(e.four, d0 - 0.15), ar = ramp(t, r0, r0 + 0.7) * out, st = `font-size:calc(var(--u)*${size.toFixed(3)});font-weight:500`, row = (p, x) => `<span style="display:inline-block;width:${col.toFixed(2)}em;opacity:.74">${p}</span>${x}`;
    if (a > 0) put('rh', { cls: 'head l', text: 'Errata', x: lx, y: y0, ax: '0%', a, style: `font-size:calc(var(--u)*${port ? 4.4 : 3.4})` }); if (ar > 0) for (let j = 0; j < 4; j++) put('r' + j, { cls: 'cap l', html: row(...L[j]), x: lx, y: y(j), ax: '0%', a: ar, style: st });
    if (t < e.fifth - 0.35 || t > e.credits) return;
    // rad fem skrivs på 1,7 sekunder, rad sex är bara ett p och en punkt
    const [p5, x5] = L[4], p6 = L[5][0], n5 = t < e.fifth ? 0 : Math.min(p5.length + x5.length, Math.floor(((t - e.fifth) / 1.7) * (p5.length + x5.length)) + 1), n6 = t < e.sixth ? 0 : t < e.sixth + 0.12 ? 1 : 2;
    if (n5 && out > 0) put('r4', { cls: 'cap l', html: row(p5.slice(0, n5), x5.slice(0, Math.max(0, n5 - p5.length))), x: lx, y: y(4), ax: '0%', a: out, style: st }); if (n6 && out > 0) put('r5', { cls: 'cap l', html: row(p6.slice(0, n6), ''), x: lx, y: y(5), ax: '0%', a: out, style: st });
    const j = t < e.sixth ? 4 : 5, ex = j === 5 ? M.p6[n6] + 0.16 : n5 < p5.length ? M.p5[n5] + (n5 ? 0.07 : 0) : col + M.x5[n5 - p5.length] + (n5 > p5.length ? 0.07 : 0), g = ramp5(t, e.quiet + 0.7, e.quiet + 2.7), [X, Y] = this._onPlane(lx + (ex * size * uh) / asp, y(j), s.panZ), mpp = 2 * (z - s.panZ) * tanF(this.paths.igen.fov(t), asp), hr = size * uh * mpp * 0.47;
    const busy = (t > e.fifth - 0.05 && t < e.fifth + 1.95) || (t > e.sixth - 0.05 && t < e.sixth + 0.4) || (t > e.know - 0.35 && t < e.know + 1.2), on = busy ? 1 : 0.03 + 0.97 * this._blink(w);
    s.cur = { box: [lerp(X, C.x, g), lerp(Y, C.y, g), lerp(hr * 0.085, 0.034 * C.em, g), lerp(hr, 0.5 * C.em, g)], c: [1.0, 0.58, 0.22], a: 3.8 * on * ramp(t, e.fifth - 0.3, e.fifth - 0.1) }; s.air = 0.014; s.near = 0.05; s.curM = g;
  }
  // bredder i listan, mätta i samma typsnitt som texten sätts i. Enhet: em.
  _mat() {
    const l = this.ctx.lang; if (this.mat?.l === l) return this.mat; const L = ERRATA[l] || ERRATA.en, el = document.createElement('span'); el.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;font:500 200px/1 var(--sans)'; document.body.appendChild(el);
    const m = (x) => { el.textContent = x; return el.getBoundingClientRect().width / 200; }, adv = (x) => Array.from({ length: x.length + 1 }, (_, i) => m(x.slice(0, i))); this.mat = { l, col: Math.max(...L.map((r) => m(r[0]))) + 1.1, wide: Math.max(...L.map((r) => m(r[1]))), p5: adv(L[4][0]), x5: adv(L[4][1]), p6: adv(L[5][0]) }; el.remove(); return this.mat;
  }
  // Eftertexterna: tre spalter högt upp, där himlen är mörk. På en smal skärm en enda spalt. Namn, datum och korta satser bryts aldrig.
  _credits(t, e, len, port, uh) {
    if (t < e.credits + 1) return; const l = this.ctx.lang, B = this.credits[l] || this.credits.en, nc = port ? 1 : 3, cs = port ? 1.62 : 1.42;
    if (this.cred?.k !== l + nc) { const nw = (x) => `<span style="white-space:nowrap">${x}</span>`, fast = /\d+ (?:december|December) \d{4}\.?|M\/S Birka Stockholm|\d+ \d+(?= )|m\.fl\.|\p{Lu}[\p{L}-]+(?: \p{Lu}\.)? \p{Lu}[\p{L}-]+[,.]?/gu;
      const html = B.map((b, j) => `<div style="margin:0 0 ${port ? .72 : .95}em">${b.map((x, m) => (m === 0 && j < B.length - 1 ? `<div style="font-weight:600;color:var(--warm)">${x}</div>` : x.replace(/([a-zåäö\d.]{3}\.) (?=\p{Lu})/gu, '$1\n').split('\n').map((y) => `<div style="text-wrap:balance">${y.replace(fast, nw)}</div>`).join(''))).join('')}</div>`);
      this.cred = { k: l + nc, col: Array.from({ length: nc }, (_, c) => html.filter((_, j) => Math.min(nc - 1, Math.floor((j * nc) / B.length)) === c).join('')) }; }
    const ca = 1 - ramp(t, len - 1.35, len - 0.55), c0 = e.credits + (port ? 2.3 : 1.7); this.cred.col.forEach((html, c) => this.put('c' + c, { cls: 'src wrap l', html, x: port ? 0.07 : [0.062, 0.372, 0.682][c], y: port ? 0.045 : 0.085, ax: '0%', ay: '0%', w: port ? 43 : 27.5, a: ramp(t, c0 + c * 0.3, c0 + 1 + c * 0.3) * ca, style: `font-size:calc(var(--u)*${cs});font-weight:500;line-height:${port ? 1.3 : 1.42}` }));
  }

  static explore = { ljus: { at: 'full', title: { sv: 'Fem år, 45 minuter i taget', en: 'Five years, 45 minutes at a time' }, hint: { sv: 'Peka på ett ljus, så ser du dag och klockslag. Rulla för att komma närmare.', en: 'Point at a light to see its day and time. Scroll to move closer.' },
    controls: [{ key: 'dag', type: 'range', min: 0, max: Math.floor(N / DAY), step: 1, value: 0, unit: '', label: { sv: 'Gå till dag', en: 'Go to day' }, format: (v, ctx) => (v < 1 ? ctx.tr({ sv: 'alla', en: 'all' }) : dateText(whenOf((v - 1) * DAY), ctx.lang).split(' ').slice(1).join(' ')) }] } };
}
