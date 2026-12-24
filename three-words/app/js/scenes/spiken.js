// Spiken: havet blir en akvarell, akvarellen ett bokomslag, boken spikas upp på ett spant, och felen börjar glöda.
// Ordning: hav (0) -> pensel -> papper -> bok i vinterljus -> spantet -> spiken -> fyra korn -> Lucia -> 64 bilder -> listan -> det femte kornet -> horisonten, där igen tar vid.
import * as THREE from 'three';
import { POST, hdrTarget } from '../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth, smoother, fbm1, noise1, mix3 } from '../engine/math.js';
import { rail, aim } from '../engine/rig.js';
import { RUM, BALK, BOK, FASTE, DUKEN, ljusU } from './spiken-ljus.js';
import { balkTex, traVagg, omslag, andraOmslag, bild2018, MALNING } from './spiken-ytor.js';
import { balken, vaggen, duken, andra, boken, spiken, gamlaSpikar, fonstret, utsikt, lagor, flisor, damm, LJUSEN } from './spiken-ting.js';
import { Luft } from './spiken-luft.js';
import { Malning } from './spiken-malning.js';

const SPL = 0.200, INNE = 0.108;                                 // spikens längd, och hur långt den slås in
const DUKST = [0.0045, -0.3000, 0.1500, 0.1125, 0.026];           // på stående skärm hänger duken under boken i stället
// Felen på omslaget: x, y, storlek. De fyra första stod på Fredriks egen lista och tänds vid grains. Det femte är badkaret: det ligger på den målade horisonten till höger om fören och tänds vid bath
const KORN = [[-0.0520, 0.0310, 0.0021], [0.0590, 0.0235, 0.0023], [-0.0340, -0.0395, 0.0020], [0.0400, -0.0645, 0.0022], [0.0455, -0.0166, 0.0021]], SIST = KORN[4];
const GRY = { bred: [0.6260, 0.5650], hog: [0.6950, 0.5375] };       // där igen tänder sin horisont, i bildens mått
// Felen och deras texter
const STAR = { sv: 'Står', en: 'It says' }, SKA = { sv: 'Ska stå', en: 'It should say' }, SYNS = { sv: 'Visar', en: 'It shows' }, SKV = { sv: 'Ska visa', en: 'It should show' }, LISTAN = { sv: 'Stod på listan 2018', en: 'On the list in 2018' };
const FEL = [
  { etikett: LISTAN, var: { sv: 'Sidan 55, rad 17', en: 'Page 55, line 17' }, sida: { sv: 'Sidan 55', en: 'Page 55' }, a: [STAR, { sv: 'Svavelgränsen i hela världen blir 0,1 % 2020.', en: 'The global sulphur cap will be 0.1% in 2020.' }], b: [SKA, { sv: '0,5 %.', en: '0.5%.' }] },
  { etikett: LISTAN, var: { sv: 'Sidan 29, figur 5.3', en: 'Page 29, figure 5.3' }, sida: { sv: 'Sidan 29', en: 'Page 29' }, a: [SYNS, { sv: 'Samma diagram som figur 5.11.', en: 'The same diagram as figure 5.11.' }], b: [SKV, { sv: 'Figur 17 på sidan 19 i artikel VI.', en: 'Figure 17 on page 19 of paper VI.' }] },
  { etikett: LISTAN, var: { sv: 'Sidan 33, figur 5.6', en: 'Page 33, figure 5.6' }, sida: { sv: 'Sidan 33', en: 'Page 33' }, a: [SYNS, { sv: 'Alla punkter utom nummer 5.', en: 'Every point except number 5.' }], b: [SKV, { sv: 'Nummer 5 också.', en: 'Number 5 as well.' }], not: { sv: 'När vi letade igen 2026 missade vi det.', en: 'When we looked again in 2026, we missed it.' } },
  { etikett: LISTAN, var: { sv: 'Figur 5.3 och 5.11', en: 'Figures 5.3 and 5.11' }, sida: { sv: 'Figur 5.3 och 5.11', en: 'Figures 5.3 and 5.11' }, a: [STAR, { sv: '64 GWh förstörs i hjälpmotorernas cylindrar. Men bara 43 går in.', en: '64 GWh is destroyed in the cylinders of the auxiliary engines. But only 43 goes in.' }], b: [SKA, { sv: 'Siffrorna i bilagan till artikel VI.', en: 'The numbers in the supplement to paper VI.' }] },
  { etikett: { sv: 'Stod inte på listan', en: 'Not on the list' }, var: { sv: 'Sidan 52, badkaret', en: 'Page 52, the bathtub' }, sida: { sv: 'Sidan 52', en: 'Page 52' }, a: [STAR, { sv: 'Badet motsvarar 0,69 kg diesel.', en: 'The bath equals 0.69 kg of diesel.' }], b: [SKA, { sv: 'Cirka 1,4 kg.', en: 'About 1.4 kg.' }], not: { sv: 'Vi hittade det 2026, när vi gjorde filmen.', en: 'We found it in 2026, while making this film.' } }];
const MOLN = 0.10;                                               // så lite sol släpper molnet igenom strax före rib
const _e = new THREE.Euler(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const kurva = (k) => (t) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const u = smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])), a = k[i - 1][1], b = k[i][1]; return Array.isArray(a) ? mix3(a, b, u) : lerp(a, b, u); } return k[k.length - 1][1]; };

export default class {
  static explore = { spiken: { at: 'open', title: { sv: 'Spiken och felen', en: 'The nail and the mistakes' }, hint: { sv: 'Klicka på ett korn i papperet.', en: 'Click a glowing spot on the cover.' }, controls: [{ key: 'spNasta', type: 'button', label: { sv: 'Nästa fel', en: 'Next mistake' } }, { key: 'spSla', type: 'button', label: { sv: 'Slå i spiken igen', en: 'Strike the nail again' } }, { key: 'spDag', type: 'toggle', value: false, label: { sv: 'Dagsljus', en: 'Daylight' } }] } };
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.efter = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.02, 40); this.post = { ...POST }; this.U = ljusU();
  }
  async load() {
    const { ctx, U } = this, r = ctx.r, q = ctx.q.name, hi = q === 'high' || q === 'ultra', bilder = Promise.all(['alla', '02'].map(bild2018));
    this.ek = balkTex(r, { ultra: 1920, high: 1440, med: 1080, low: 768 }[q]); this.tra = traVagg(r, { ultra: 2048, high: 1536, med: 1024, low: 768 }[q]); this.tOms = omslag(hi ? 2880 : 1440); this.tAnd = andraOmslag(); this.b18 = await bilder;
    const s = this.scene, vit = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); vit.needsUpdate = true; this.vit = vit;
    this.balk = balken(U, this.ek); this.vagg = vaggen(U, this.tra); this.duk = duken(U, ...this.b18); this.andra = andra(U, this.tAnd); this.bok = boken(U, this.tOms); this.spik = spiken(U, SPL); this.gamla = gamlaSpikar(U); this.fon = fonstret(U); this.ut = utsikt(U); this.lag = lagor(U); this.flis = flisor(U); this.dam = damm(U, Math.round(900 * ctx.q.particles)); this.luft = new Luft(ctx, U);
    this.mal = new Malning(ctx); await this.mal.load();
    s.add(this.ut.grp, this.fon, this.vagg, this.balk, this.duk.grp, this.andra, this.gamla, this.bok.grp, this.spik, this.flis, this.lag); this.efter.add(this.luft.lagg, this.dam);
    // närmast först, så att det som är skymt aldrig behöver belysas
    [this.bok.grp, this.spik, this.flis, this.andra, this.gamla, this.balk, this.duk.grp, this.fon, this.vagg, this.ut.grp].forEach((g, i) => g.traverse((o) => { if (o.material && !o.material.transparent) o.renderOrder = i - 20; }));
    const b = this.bok.u; b.tMal.value = this.mal.mal.texture; b.tStr.value = this.mal.str.texture; b.tBly.value = this.mal.bly; b.tHav.value = vit; this.bok.fram.layers.enable(1); await this.varm();
  }
  // Rita några lägen på en pytteliten yta i förväg, så att grafikkortet har byggt sina program när filmen kommer hit
  async varm() {
    const { ctx } = this, r = ctx.r, sh = ctx.director?.shots.find((x) => x.as === 'spiken'), rt = hdrTarget(32, 18, { depth: true, samples: ctx.core.maxSamples }), e = sh?.ev; if (!e || !ctx.core.w) return rt.dispose();
    try { r.setRenderTarget(rt); const b = [this.scene, this.efter].map((s) => r.compileAsync(s, this.camera)); r.setRenderTarget(null); await Promise.all(b); } catch { /* byggs vid första bilden i stället */ }
    for (const t of [e.paint + 0.4, e.nail + 0.3, e.grid + 0.5, e.two + 1, e.bath + 1]) { const f = { id: 'spiken', len: sh.len, seg: sh.seg, ev: e, rewind: true }; this.update(t, t, f); this.render(rt, t, f); r.setRenderTarget(null); await new Promise((ok) => setTimeout(ok)); } rt.dispose();
  }

  // ------------------------------------------------------------ tidslinjen
  plan(f, port) {
    const e = f.ev, s = f.seg, key = JSON.stringify([e, f.len, port]); if (this.P?.key === key) return this.P; const L = f.len, kv = s.c.t0, D = port ? DUKST : DUKEN;
    // sol: ett moln drar för strax innan rib, sedan stryker ljuset uppifrån och ner längs balken. studs är samma ljus, utjämnat
    const sol = kurva([[e.paper, 0], [e.paper + 0.7, 0.85], [e.cover + 0.2, 0.80], [e.wall - 0.6, 0.42], [e.wall + 1.1, 1], [e.nail + 1.6, 1], [e.grains + 0.5, 0.16], [kv - 0.6, 0.08], [kv + 0.9, 0]]), moln = kurva([[e.rib - 2.3, 1], [e.rib - 0.5, MOLN]]), svep = kurva([[e.rib - 0.35, 0.66], [e.rib + 2.3, -0.80]]);
    const him = kurva([[e.paper, [1.7, 2.0, 2.4]], [e.cover, [1.3, 1.6, 2.0]], [e.wall, [1.15, 1.42, 1.85]], [e.nail + 1.6, [1.15, 1.42, 1.85]], [e.grains + 0.6, [0.55, 0.78, 1.25]], [kv + 1.2, [0.12, 0.24, 0.56]], [e.slideOut, [0.06, 0.13, 0.33]], [L + 1, [0.045, 0.10, 0.27]]]);
    const h1 = kurva([[e.grains - 1, [0.62, 1.00, 1.75]], [e.grains + 0.6, [0.36, 0.62, 1.20]], [kv + 1.2, [0.045, 0.115, 0.34]], [e.slideOut, [0.020, 0.055, 0.18]]]);
    const h2 = kurva([[e.grains - 1, [2.70, 2.55, 2.30]], [e.grains + 0.6, [1.25, 1.18, 1.15]], [kv + 1.2, [0.20, 0.24, 0.40]], [e.slideOut, [0.060, 0.095, 0.20]]]);
    const amb = kurva([[e.paper, [0.30, 0.29, 0.28]], [e.cover, [0.070, 0.065, 0.062]], [e.wall, [0.045, 0.042, 0.040]], [e.nail + 1.6, [0.040, 0.038, 0.036]], [kv + 1, [0.012, 0.014, 0.022]], [e.open, [0.0095, 0.0095, 0.0130]]]);
    const exp = kurva([[e.grains, 1], [kv + 0.8, 1.35], [e.slide - 0.1, 1.30], [e.slide + 0.6, 1.0], [e.slideOut, 1.0], [e.slideOut + 1.6, 1.36], [L, 1.50]]);
    const ljus = kurva([[e.slide, 1], [e.slide + 0.6, 0.72], [e.slideOut, 0.72], [e.slideOut + 1.4, 1.0], [s.d.t1, 0.92], [L + 1, 0.70]]);
    const pr = (t) => ramp(t, e.slide, e.slide + 0.09) * (1 - ramp(t, e.slideOut, e.slideOut + 1.2));
    const cam = rail((port ? [{ t: e.paper, p: [0, 0, 0.65], l: [0, 0, 0], stop: true }, { t: e.wall + 0.2, p: [0.0321, 0, 0.5991], l: [0.005, -0.040, 0], f: 31.9 }, { t: e.rib + 0.4, p: [0.2177, 0.0277, 0.5541], l: [-0.005, -0.010, 0.02], f: 34.3 }, { t: e.nailUp + 0.2, p: [0.342, 0.057, 0.4749], l: [-0.012, 0.040, 0.05], f: 35.7 }, { t: e.nail, p: [0.3477, 0.0581, 0.4668], l: [-0.010, 0.041, 0.05], f: 35.6 }, { t: e.grains + 0.4, p: [0.2704, 0.0108, 0.5084], l: [0.000, -0.025, 0.01], f: 31.6 }, { t: kv, p: [0.314, -0.0038, 0.4757], l: [-0.300, -0.050, 0.13], f: 35.6 }, { t: kv + 0.7, p: [0.3041, -0.0112, 0.4772], l: [-0.280, -0.060, 0.12], f: 36.2 },
      { t: e.slide + 0.3, p: [0.1, -0.15, 0.47], l: [-0.010, -0.235, 0], f: 43.1 }, { t: e.grid + 0.9, p: [0.02, -0.27, 0.468], l: [0.004, -0.300, 0.01], f: 45.6 }, { t: e.two + 1.8, p: [0.0045, -0.300, 0.448], l: [0.0045, -0.322, 0.026], f: 44.5, stop: true }, { t: e.pan + 0.05, p: [0.0045, -0.300, 0.447], l: [0.0045, -0.322, 0.026], f: 44.5, stop: true }, { t: e.bath - 0.15, p: [0.006, -0.200, 0.444], l: [0.001, -0.212, 0.013], f: 51.6 }, { t: e.slideOut + 0.9, p: [0.012, -0.150, 0.436], l: [0.001, -0.170, 0.013], f: 49.2 }, { t: e.open + 3.4, p: [0.055, -0.040, 0.340], l: [0.012, -0.034, 0.014] }, { t: s.d.t1 - 1.0, p: [0.062, -0.026, 0.190], l: [0.036, -0.022, 0.0145] }, { t: L + 2.5, p: [0.056, -0.0215, 0.118], l: [0.040, -0.0165, 0.0145], stop: true }]
      : [{ t: e.paper, p: [0, 0, 0.65], l: [0, 0, 0], stop: true }, { t: e.cover + 0.5, p: [0.004, -0.004, 0.612], l: [0, -0.006, 0] }, { t: e.wall + 0.2, p: [0.0502, 0, 0.6019], l: [0.010, -0.012, 0], f: 33.9 }, { t: e.rib + 0.4, p: [0.2361, 0.0151, 0.5525], l: [-0.008, 0.010, 0.02], f: 35.9 }, { t: e.nailUp + 0.2, p: [0.3982, 0.0436, 0.4359], l: [-0.048, 0.044, 0.05], f: 40.1 }, { t: e.nail, p: [0.4043, 0.0445, 0.4261], l: [-0.045, 0.045, 0.05], f: 40.1 }, { t: e.grains + 0.4, p: [0.3694, 0.0058, 0.4471], l: [-0.018, -0.016, 0.02], f: 34.9 }, { t: e.date + 0.5, p: [0.3671, -0.0019, 0.4413], l: [-0.128, -0.029, 0.084], f: 36.5 }, { t: kv + 0.5, p: [0.3633, -0.0027, 0.4392], l: [-0.112, -0.027, 0.076], f: 37.4 },
      { t: e.slide + 0.15, p: [0.367, 0, 0.437], l: [0.150, -0.006, -0.060], f: 37.1 }, { t: e.grid + 0.1, p: [0.366, 0.001, 0.436], l: [D[0] - 0.010, D[1] - 0.012, D[4]], f: 37.1 }, { t: e.two, p: [D[0], 0, 0.434], l: [D[0], D[1] - 0.012, D[4]], f: 36.4 }, { t: e.two + 1.8, p: [D[0], -0.004, 0.412], l: [D[0], D[1] - 0.0165, D[4]], f: 31.8, stop: true }, { t: e.pan + 0.05, p: [D[0], -0.004, 0.411], l: [D[0], D[1] - 0.0165, D[4]], f: 31.8, stop: true }, { t: e.bath - 0.15, p: [0.124, 0, 0.408], l: [0.176, -0.0085, D[4]], f: 41.5 }, { t: e.slideOut + 0.8, p: [0.120, -0.001, 0.399], l: [0.150, -0.010, -0.120], f: 40.3 },
      { t: e.open + 3.4, p: [0.128, -0.004, 0.290], l: [0.034, -0.010, 0.014], f: 35 }, { t: s.d.t1 - 1.0, p: [0.086, -0.0135, 0.150], l: [0.034, -0.0135, 0.0145] }, { t: L + 2.5, p: [0.058, -0.0165, 0.100], l: [0.034, -0.0135, 0.0145], stop: true }]).map((k) => ({ f: 34, ...k })));
    return (this.P = { key, sol, moln, svep, him, h1, h2, amb, exp, ljus, pr, cam });
  }
  // Sista bilden: vrid blicken tills det sista kornet ligger exakt där igen tänder sin horisont
  las(k, a, port) {
    if (a <= 0) return; const cam = this.camera, m = port ? GRY.hog : GRY.bred; let M = null;
    for (let i = 0; i < 4; i++) { aim(cam, k); _a.set(SIST[0], SIST[1], BOK[2] / 2).applyMatrix4(this.bok.grp.matrixWorld); const d = -_b.copy(_a).applyMatrix4(cam.matrixWorldInverse).z; _a.project(cam); const x = _a.x * 0.5 + 0.5, y = 0.5 - _a.y * 0.5, h = 2 * d * Math.tan((cam.fov * Math.PI) / 360); M ||= [lerp(x, m[0], a), lerp(y, m[1], a)]; k.l[0] += (x - M[0]) * h * cam.aspect; k.l[1] += (M[1] - y) * h; }
  }
  // bokens läge: först är den hela bilden, sedan lyfts den ut, vänds mot ljuset och landar mot balken
  bokpose(t, e, cam, tn) {
    const u = clamp((t - e.paper) / (e.cover - e.paper)), g = this.bok.grp, tf = 2 * Math.tan((cam.fov * Math.PI) / 360), d0 = Math.min(MALNING.w / 0.90 / (tf * cam.aspect), 0.205 / tf); this.d0 = d0;
    const z0 = 0.65 - d0 - BOK[2] / 2, tau = Math.max(0, t - e.cover), sl = Math.max(0, t - tn), fast = ramp(t, tn, tn + 0.03), z1 = BOK[2] / 2 + 0.0055 - 0.0043 * fast, k = smoother(u), b = Math.sin(Math.PI * Math.pow(u, 0.80)), b2 = Math.sin(Math.PI * Math.pow(u, 0.62)), sk = sl > 0 ? 0.00026 * Math.exp(-sl * 9) : 0;       // sk: en kort skälvning, mindre än en millimeter
    const vil = (1 - fast) * smooth(tau * 2); g.position.set(0.035 * b * (1 - u) + sk * Math.sin(sl * 150), lerp(-MALNING.y, 0, k) + 0.012 * b + vil * 0.0008 * Math.sin(t * 1.1) + sk * Math.cos(sl * 131), lerp(z0, z1, k) + (tau > 0 ? 0.0065 * Math.exp(-tau * 7) * Math.abs(Math.sin(tau * 15)) : 0));
    _e.set(-0.62 * b2 * (1 - 0.35 * u) + vil * 0.004 * Math.sin(t * 0.9), -0.60 * b + vil * 0.006 * Math.sin(t * 0.7 + 1), 0.10 * b * (1 - u) + vil * 0.003 * Math.sin(t * 0.8), 'YXZ'); g.quaternion.setFromEuler(_e);
    const f = this.bok.fl, a = Math.exp(-sl * 6), lyft = tau > 0 ? 0.004 * Math.exp(-tau * 6) * Math.sin(tau * 22) : 0; f.set((sl > 0 ? 0.0032 * a * Math.abs(Math.sin(sl * 17)) : 0) + Math.abs(lyft), sl > 0 ? 0.0045 * Math.exp(-sl * 9) : 0, sl > 0 ? 0.0014 * Math.exp(-sl * 5) * Math.sin(sl * 26) : 0.0022 * b, sl * 70); g.updateMatrixWorld(true);
    return z1;
  }
  // spiken svävar in med spetsen före, ställer sig an, står stilla, och slås in på trettio millisekunder
  spikpose(t, e, z1, tn, dra = 0) {
    const s = this.spik, s1 = ramp5(t, e.nailUp - 3.3, e.nailUp - 0.35), nara = ramp(t, e.nailUp - 0.55, e.nailUp), k = 1 - s1, sl = t - tn, fr = z1 + BOK[2] / 2, inn = (sl > 0 ? 1 - Math.exp(-sl * 130) : 0) * (1 - dra), dall = sl > 0 ? Math.exp(-sl * 14) * Math.sin(sl * 190) * 0.016 : 0, lev = (1 - inn) * 0.0022;
    _e.set(0.012 - k * 0.55 + lev * noise1(t * 0.9, 3) + dall, 0.016 + k * 0.95 + lev * noise1(t * 0.8, 4) + dall * 0.6, 0.55 + 2.6 * k, 'YXZ'); s.quaternion.setFromEuler(_e); s.position.set(FASTE[0] + 0.26 * k * k + 0.02 * k, FASTE[1] + 0.13 * k * k + 0.0009 * (1 - nara) * Math.sin(t * 1.7), fr + 0.010 * (1 - nara) + 0.24 * k * k - 0.0012 * nara * (1 - inn) - INNE * inn);
    s.visible = t > e.nailUp - 3.4; s.updateMatrixWorld(true); const n = _a.set(0, 0, 1).applyQuaternion(s.quaternion); this.U.uNa.value.set(...s.position, 0.001); _b.copy(s.position).addScaledVector(n, SPL); this.U.uNb.value.set(..._b, 0.005); if (!s.visible) { this.U.uNa.value.set(0, 9, 9, 0); this.U.uNb.value.set(0, 9, 9.2, 0); }
  }

  update(t, w, f) {
    const { ctx, U, camera: cam } = this, e = f.ev, s = f.seg, port = ctx.core.aspect < 1, P = this.plan(f, port), put = f.rewind ? () => {} : (k, v) => ctx.overlay.put('spiken.' + k, v), X = f.explore ? this.utforska(f, w, port, put) : (this.ex = null); if (X) t = X.t; this.t = t;
    const tn = X ? X.tn : e.nail, sl = t - tn, tl = X ? X.tl : t;                               // slagets tid, och ljusets tid
    const D = port ? DUKST : DUKEN, vd = this.duk.u.uVi.value; U.uDuk.value.set(D[0], D[1], D[2], D[3]); this.duk.grp.visible = !port || t > s.c.t0 + 0.5; U.uDz.value = this.duk.grp.visible ? D[4] : 0; { const o = this.andra.children[2]; o.visible = !(port && this.duk.grp.visible); o.material.uniforms.uSk.value = port ? 0.86 : 0; } // på mobilen ligger undertexten över det nedre häftet: det hänger i skugga där
    // kamera
    cam.aspect = ctx.core.aspect; const k = X ? X.k : P.cam(t), las = X ? 0 : ramp(t, s.d.t1 - 4.5, s.d.t1 + 0.5); aim(cam, k); this.bokpose(t, e, cam, tn); this.las(k, las, port);
    aim(cam, k, { hand: 0.0016 * ramp(t, e.cover, e.wall) * (1 - 0.6 * bump(t, e.nailUp - 1, e.nailUp, e.nail, e.nail + 0.5)) * (1 - 0.8 * bump(t, e.two, e.two + 1.6, e.pan, e.pan + 1)) * (1 - las), w, seed: 3, orbit: X ? X.orbit : null });
    // boken och spiken
    const z1 = this.bokpose(t, e, cam, tn), B = this.bok.u; this.spikpose(t, e, z1, tn, X ? X.dra : 0); U.uBi.value.copy(this.bok.grp.matrixWorld).invert(); B.uBx.value.set(1, 0, 0).transformDirection(this.bok.grp.matrixWorld); B.uSlag.value = sl > 0 || X ? 1 : 0; B.uSpr.value = this.balk.material.uniforms.uSpr.value = X && sl <= 0 ? 1 : sl > 0 ? 1 - Math.exp(-sl * 42) : 0; B.uPlan.value = 1 - ramp(t, e.paper + 0.1, e.paper + 0.75); B.uRes.value.set(ctx.core.w, ctx.core.h); B.uMal.value = t - e.paint; B.uFok.value.set(...(X ? X.fok : [0.012, 0.006, 0.66 * ramp(t, e.slideOut + 0.4, e.open + 1.6), 0.070]));
    // dagsljus
    const so = P.sol(tl), ml = P.moln(tl), sv = P.svep(tl), st = so * lerp(ml, 1, clamp((0.62 - sv) / 1.1)), h = P.him(tl); this.flis.u.uSl.value = this.dam.material.uniforms.uSl.value = this.luft.u.uSl.value = sl > 0 && sl < 8 ? sl : -1; this.flis.visible = sl > 0 && sl < 1.8; this.flis.u.uDt.value = f.film ? 0.0023 : 0.007; U.uSv.value.set(tl > e.rib - 0.4 ? MOLN : 1, sv, 0.15);
    U.uSol.value.set(8.4, 6.9, 4.9).multiplyScalar(so * (tl > e.rib - 0.4 ? 1 : ml)); U.uHim.value.set(...h); U.uAmb.value.set(...P.amb(tl)); this.ut.u.uH1.value.set(...P.h1(tl)); this.ut.u.uH2.value.set(...P.h2(tl)); this.ut.u.uSno.value = ramp(tl, s.c.t0 - 1.5, s.c.t0 + 1); U.uT.value = w % 3600; U.uJit.value = f.jit || 0;
    // de fem ljusen
    const lk = P.ljus(t) * (X ? X.ljus : 1), pap = _b.set(8.4, 6.9, 4.9).multiplyScalar(st * 0.33).add(_a.set(...h).multiplyScalar(0.07)); let ls = 0;
    LJUSEN.forEach(([x, z, hh], i) => { const a = e.date + [0, 0.5, 0.95, 1.35, 1.7][i], v = ramp(t, a, a + 0.5) * (1 + 0.35 * Math.exp(-Math.max(0, t - a) * 3) * ramp(t, a, a + 0.1)), fl = 1 + 0.07 * fbm1(w * 2.6, i * 7 + 1) + 0.05 * fbm1(w * 8.1, i * 7 + 3); this.lag.material.uniforms.uFla.value[i] = v; const q = 0.034 * v * fl * lk; U.uLj.value[i].set(x + 0.0012 * fbm1(w * 2, i), RUM.y0 + hh + 0.017, z, q); ls += (q * 0.45) / (x * x + z * z); });
    pap.add(_a.set(1, 0.52, 0.17).multiplyScalar(ls)); U.uPap.value.set(pap.x * 0.80, pap.y * 0.67, pap.z * 0.52); U.uHorn.value.set(0.42, 0.135, 0.030).multiplyScalar(ls).addScaledVector(_a.set(...h), 0.004 * st); U.uStu.value.set(0.34 * st + 0.05 * ls, 0.20 * st + 0.016 * ls, 0.105 * st + 0.004 * ls).multiplyScalar(0.8);
    // kornen: fyra vid grains, ett till vid bath. I slutet drar det sista ut sig längs den målade horisonten
    KORN.forEach(([x, y, r], i) => { const a = i < 4 ? e.grains + i * 0.34 : e.bath, v = X ? 1 : ramp(t, a, a + 0.8), g = X ? X.g[i] : i < 4 ? 1 - 0.45 * ramp(t, s.d.t1 - 4, s.d.t1) : 1 + 0.45 * ramp(t, s.d.t1 - 4, f.len); U.uKo.value[i].set(x, y, r, 1.9 * v * g * (0.90 + 0.10 * Math.sin(w * 0.9 + i * 1.9) + 0.45 * Math.exp(-Math.max(0, t - a - 0.4) * 2) * v)); }); B.uGry.value = X ? 0 : 0.9 * ramp(t, s.d.t1 - 2.5, f.len + 0.8);
    // projektorn. Vitt ljus, sedan 64 bilder, sedan bild två. Duken lyser tillbaka på rummet
    const pr = X ? 0 : P.pr(t), snitt = lerp(1, lerp(0.62, lerp(0.10, 0.90, ramp5(t, e.two + 0.4, e.two + 1.6)), ramp(t, e.two, e.two + 0.4)), ramp(t, e.grid, e.grid + 1)); vd.set(pr, X ? -1 : t - e.grid, X ? -1 : t - e.two, 0.2 + 3.4 * st); this.duk.u.uMo.value = (port ? 0.86 : 0.62) * (X ? X.mo : ramp(t, e.slideOut + 0.4, e.open + 0.9)); U.uPro.value.set(1, 1.02, 1.06).multiplyScalar(4.4 * pr); const lys = pr * snitt; U.uDl.value.set(3.4, 3.45, 3.55).multiplyScalar(lys); U.uAmb.value.add(_a.set(0.052, 0.053, 0.056).multiplyScalar(lys * (port ? 0.6 : 1))); this.luft.u.uKg.value = 0.0105 * lerp(0.3, 1, snitt);
    this.dam.material.uniforms.uPx.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / ctx.core.h;
    // bildens slutbehandling
    const foc = X ? [Math.max(0.05, -_a.set(...X.fp).applyMatrix4(cam.matrixWorldInverse).z), X.dof] : this.fokus(t, f, cam, D, port); Object.assign(this.post, POST, { exposure: P.exp(t) * (X ? X.exp : 1), saturation: 1.2, bloom: 0.085, vignette: 0.30, ca: 0.08, dof: foc[1], focus: foc[0], dofMax: 1.15 });
    this.dam.material.uniforms.uFo.value.set(foc[0], ctx.q.name === 'low' ? 0 : foc[1], 18.4 * (ctx.core.h / 1080), 0);
    if (!X) this.text(t, f, put, port);
  }
  // skärpan följer det som händer: boken, spikhuvudet, ljusen, duken, kornen
  fokus(t, f, cam, D, port) {
    const e = f.ev, s = f.seg, d = [D[0], D[1], D[4]], m = kurva([[e.cover, [0, 0, 0.02]], [e.nailUp - 1.2, [0, 0.04, 0.03]], [e.nailUp, [0, 0.10, 0.09]], [e.nail, [0, 0.10, 0.09]], [e.grains, [0, 0, 0.02]], [e.date + 0.2, [-0.05, 0, 0.02]], [e.date + 1.1, [-0.20, -0.04, 0.14]], [e.slide - 0.1, [-0.20, -0.04, 0.14]], [e.slide + 0.9, d], [e.pan + 0.4, d], [e.bath - 0.1, [0.04, -0.015, 0.014]]])(t);
    _a.set(...m); if (t < e.wall) _a.copy(this.bok.grp.position).setZ(this.bok.grp.position.z + 0.0065); _a.applyMatrix4(cam.matrixWorldInverse); return [Math.max(0.05, -_a.z), kurva([[e.paper, 0], [e.cover, 0.9], [e.nailUp, 0.42], [e.nail, 0.42], [e.grains, 0.8], [e.date + 1, 0.48], [e.slide, 0.48], [e.grid, 0.45], [e.pan, 0.30], [e.bath - 0.2, 0.10], [e.slideOut, 0.12], [e.open + 3, 0.34], [s.d.t1, 0.30], [f.len, 0.24]])(t)];
  }
  text(t, f, put, port) {
    const e = f.ev, tr = (x) => this.ctx.tr(x), vx = port ? 0.5 : this.ctx.overlay.project(_a.set(BALK.x0 - 0.018, 0.1, 0), this.camera).x, ax = port ? '-50%' : '-100%', style = port ? '' : 'text-align:right;font-size:calc(var(--u)*2.4)';      // texten står på den mörka väggen, tätt till vänster om balken
    const n = bump(t, e.rib + 0.15, e.rib + 0.75, e.rib + 2.5, e.rib + 3.0); if (n > 0) put('namn', { cls: 'quote', html: tr(port ? { sv: 'Norrköping, sjösatt 1858', en: 'Norrköping, launched 1858' } : { sv: 'Norrköping,<br>sjösatt 1858', en: 'Norrköping,<br>launched 1858' }), x: vx, y: port ? 0.80 : 0.22, ax, a: n, style });
    const a = bump(t, e.date + 0.35, e.date + 0.95, e.slide - 0.75, e.slide - 0.3); if (a > 0) put('dag', { cls: 'quote', html: tr({ sv: port ? 'Lucia, 13 december 2018' : 'Lucia,<br>13 december 2018', en: port ? '13 December 2018' : '13 December<br>2018' }), x: vx, y: port ? 0.80 : 0.22, ax, a, style });
  }
  // ------------------------------------------------------------ utforskaren: klicka på ett korn, eller slå i spiken igen
  utforska(f, w, port, put) {
    const { ctx } = this, u = ctx.user, e = f.ev, T0 = f.seg.d.t0 + 4.6, forst = !this.ex, tr = (x) => ctx.tr(x);
    const st = (this.ex ||= { w, klick: u.click || 0, nasta: u.spNasta || 0, sla: u.spSlaAt < w - 1 ? u.spSla : 0, slag: -1e3, fel: (u.spFel || 0) - 1, vald: -1e3, vis: -1, ta: 0, n: 0, d: 0, g: [1, 1, 1, 1, 1], x: null, v: null }), dw = clamp(w - st.w, 0, 0.1); st.w = w;
    const narma = (a, b, k) => (forst ? b : lerp(b, a, Math.exp(-dw * k))), o = f.orbit || { yaw: 0, pitch: 0, dolly: 0 }, plats = ([x, y]) => ctx.overlay.project(_a.set(x, y, BOK[2] / 2).applyMatrix4(this.bok.grp.matrixWorld), this.camera);
    const nara = () => { let b = -1, bd = port ? 0.11 : 0.085; KORN.forEach((k, i) => { const q = plats(k), d = Math.hypot((q.x - ctx.pointer.x) * ctx.core.aspect, q.y - ctx.pointer.y); if (q.vis && d < bd) { bd = d; b = i; } }); return b; };
    const valj = (i) => { st.fel = i === st.fel ? -1 : i; st.vald = w; if (st.fel >= 0) ctx.snd.bell(392 * 2 ** ([0, 4, 7, 12, 10][i] / 12), { gain: 0.1, sec: 2.6 }); };
    const ledig = w - st.slag > 2.8; if ((u.click || 0) !== st.klick) { st.klick = u.click || 0; const i = forst ? -1 : nara(); if (ledig && (i >= 0 || st.fel >= 0)) valj(i >= 0 ? i : st.fel); }
    if ((u.spNasta || 0) !== st.nasta) { st.nasta = u.spNasta || 0; if (ledig) { const i = (Math.max(st.fel, st.vis) + 1) % 5; st.fel = -1; valj(i); } }
    if ((u.spSla || 0) !== st.sla) { st.sla = u.spSla || 0; if (ledig) { st.slag = w; st.fel = -1; ctx.snd.play('nail', { gain: 0.8, at: 2 }); } }
    // slaget: spiken dras ut, väntar ett andetag, och slås in igen, i dagsljus
    const tau = w - st.slag, slar = tau < 5.4, tn = tau < 1.9 || tau > 60 ? T0 - 100 : T0 - (tau - 2), dra = tau < 1.9 ? smooth(tau / 1.3) : 0, hov = ctx.pointer.on && st.fel < 0 && !slar ? nara() : -1;
    // kameran far mjukt dit den ska, med en kritiskt dämpad fjäder
    const [gx, gy] = KORN[Math.max(0, st.fel)], [ox, oy] = (port ? [[0, -0.036], [0, -0.036], [0, -0.0375], [0, -0.0435], [0, -0.036]] : [[0, -0.0170], [0, -0.0060], [0, 0], [0.0125, 0], [0, -0.0030]])[Math.max(0, st.fel)], K = slar ? (port ? [0.36, -0.040, 0.54, -0.012, -0.085, 0.05] : [0.475, 0.052, 0.52, -0.030, 0.044, 0.05]) : st.fel >= 0 ? (port ? [gx * 0.6 + 0.02, gy + oy - 0.02, 0.215, gx * 0.6, gy + oy - 0.045, 0.014] : [gx + ox + 0.062, gy + oy + 0.004, 0.172, gx + ox + 0.045, gy + oy - 0.0085, 0.014]) : port ? [0.15, -0.058, 0.60, 0.005, -0.094, 0] : [0.41, 0.004, 0.47, 0.045, -0.004, 0];
    const mal = [...K, ...(slar ? [0, 0.10, 0.09] : st.fel >= 0 ? [gx, gy, 0.014] : [0, 0, 0.014])]; if (forst) { st.x = mal; st.v = mal.map(() => 0); } else { const om = 2.9, n = Math.max(1, Math.ceil(dw / 0.02)), h = dw / n; for (let k = 0; k < n; k++) mal.forEach((m, i) => { st.v[i] += (om * om * (m - st.x[i]) - 2 * om * st.v[i]) * h; st.x[i] += st.v[i] * h; }); }
    const [px, py, pz, lx, ly, lz] = st.x; if (w - st.vald < 1.4 || slar) { const k = Math.exp(-dw * 5); o.yaw *= k; o.pitch *= k; o.dolly *= k; }
    { const th = Math.atan2(px - lx, pz - lz), ph = Math.acos((py - ly) / Math.hypot(px - lx, py - ly, pz - lz)); o.dolly = clamp(o.dolly, -1, 0.28); const R = Math.hypot(px - lx, pz - lz) * Math.exp(o.dolly); o.yaw = clamp(o.yaw, Math.asin(clamp((-0.29 - lx) / R, -1, 1)) - th, Math.min(1.32, Math.acos(clamp((0.05 - lz) / R, -1, 1))) - th); o.pitch = clamp(o.pitch, 1.12 - ph, 1.95 - ph); if (st.fel >= 0) { o.yaw = clamp(o.yaw, -0.42, 0.42); o.pitch = clamp(o.pitch, -0.30, 0.30); o.dolly = clamp(o.dolly, -0.5, 0.2); } }
    st.n = narma(st.n, st.fel >= 0 ? 1 : 0, 2.6); st.d = narma(st.d, (u.spDag || slar) && st.fel < 0 ? 1 : 0, slar ? 2.4 : 1.3); st.g = st.g.map((g, i) => narma(g, st.fel >= 0 ? (i === st.fel ? 1.25 : port ? 0.05 : 0.12) : i === hov ? 1.8 : 1, 4));
    // texten: var det står, vad som står, vad som ska stå
    if (st.fel !== st.vis && (st.ta < 0.04 || forst)) st.vis = st.fel; st.ta = narma(st.ta, st.fel >= 0 && st.fel === st.vis && (forst || w - st.vald > 0.7) ? 1 : 0, st.fel === st.vis ? 4 : 11);
    if (st.vis >= 0 && st.ta > 0.01) { const F = FEL[st.vis]; put('fel', { cls: port ? 'wrap c' : 'wrap l', x: port ? 0.5 : 0.335, y: port ? 0.19 : 0.175, ax: port ? '-50%' : '0%', ay: '0%', w: port ? 42 : 35, a: st.ta, html: `<div class="lab" style="opacity:.84">${tr(F.etikett)}</div><div class="quote" style="margin:.1em 0 .7em">${tr(F.var)}</div><div class="lab" style="opacity:.84">${tr(F.a[0])}</div><div class="quote" style="margin:.1em 0 .7em">${tr(F.a[1])}</div><div class="lab warm">${tr(F.b[0])}</div><div class="quote warm" style="margin:.1em 0 .8em">${tr(F.b[1])}</div>${F.not ? `<div class="lab" style="opacity:.84">${tr(F.not)}</div>` : ''}` }); }
    if (hov >= 0) { const q = plats(KORN[hov]); put('hov', { cls: 'cap', text: tr(FEL[hov].sida), x: q.x, y: q.y + 0.055, a: 0.95 }); }
    const d = st.d, dag = d < 0.4 ? lerp(T0, f.seg.c.t0 + 1.3, d / 0.4) : lerp(f.seg.c.t0 + 1.3, e.nail + 1.5, (d - 0.4) / 0.6);
    return { t: T0, tn, tl: dag, k: { p: [px, py, pz], l: [lx, ly, lz], f: 34, r: 0 }, orbit: o, dra, fok: [st.x[6], st.x[7], st.n, 0.021], ljus: lerp(1, 0.46, st.n), g: st.g, fp: st.x.slice(6), dof: lerp(0.55, 0.35, st.n), exp: lerp(1, 0.80, d), mo: 1 - d };
  }

  render(rt, w, f) {
    const { ctx, U, camera: cam } = this, r = ctx.r, t = this.t, e = f.ev; U.camP.value.setFromMatrixPosition(cam.matrixWorld);
    if (t < e.paint + 2.3) { // havet, och papperet som målas ovanpå
      this.mal.levande(rt, t, w, f, e, this.mal.fov(this.d0, cam.fov)); if (t < e.paint - 0.5) return; this.bok.u.tHav.value = this.mal.kopia(rt); const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(rt); r.clearDepth(); cam.layers.set(1); r.render(this.scene, cam); cam.layers.set(0); r.autoClear = ac; return;
    } r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, cam);
    this.luft.render(rt, cam); const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(rt); r.render(this.efter, cam); r.autoClear = ac;
  }
  dispose() { for (const x of [this.ek, this.tra, this.tOms, this.tAnd, ...this.b18, this.ut.u.tG.value, this.luft, this.vit, this.mal]) x.dispose(); for (const s of [this.scene, this.efter]) s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
