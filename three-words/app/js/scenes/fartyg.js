// Fartyget: natten till den 6 april 2014. Oskärpans skivor drar ihop sig till fönstren på M/S Birka Stockholm, som ligger stilla och driver.
// Kameran går framåt hela tiden: från låringen, längs babords sida, ned till den våta plåten där scenen maskin tar vid.
import * as THREE from 'three';
import { POST, mixPost } from '../engine/core.js';
import { clamp, lerp, ramp, ramp5, smooth } from '../engine/math.js';
import { rail, aim } from '../engine/rig.js';
import { SKY, dirOf } from '../lib/sky.js';
import { Ship } from '../lib/ship.js';
import { Hav } from './fartyg-hav.js';
import { Oskarpa, valjLjus } from './fartyg-oskarpa.js';
import { stralkastare } from './fartyg-stralk.js';
import { Plat, PLATS } from './fartyg-plat.js';
import { Dygn, exploreDygn, klocka } from './fartyg-dygn.js';

const NATT = { ...SKY.night, sun: [106.5, 7], cloud: .30, stars: .55, halo: .22, haze: 1 };
const SLAP = dirOf([80, 13]); // månljuset på henne: snett längs sidan, så att plåten får liv
const RMAX = .104; // skivornas radie i öppningen, andel av bildens höjd. Samma som ljus slutar med
const POST_IN = { ...POST, exposure: 1.6, bloom: .12, knee: .85, contrast: 1.14, saturation: 1.10, vignette: .34, grain: .024, ca: .05 }, POST_UT = { ...POST, exposure: 1.6, bloom: .11, contrast: 1.12, saturation: 1.06, vignette: .30 };
const SKUGGA = 'text-shadow:0 0 .5em rgba(8,7,5,.45),0 0 1.6em rgba(8,7,5,.40)', SKUGGA_SMAL = 'text-shadow:0 0 .3em rgba(8,7,5,.75),0 0 1em rgba(8,7,5,.65),0 0 2.2em rgba(8,7,5,.6)';

// Klockan går från 01:00 till 04:14 medan kameran seglar in. Månen stod 6,7 grader högt klockan ett och gick ner strax efter två.
const klockslag = (t, e, len) => lerp(60, 254, smooth(clamp((t - e.date - 1.3) / (len - 1.1 - e.date - 1.3))));

export default class Fartyg {
  static prov = { fartyg: [.4, 5.5, 27.5] };
  static explore = { fartyg: exploreDygn };
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(34, 16 / 9, .1, 60000); this.post = { ...POST_IN }; }
  async load() {
    const c = this.ctx; this.hav = new Hav(c); this.hav.add(this.scene); this.sol = { value: new THREE.Vector3() }; this.ship = new Ship(c, { detail: 'full', sky: { ...this.hav.sky, sSun: this.sol } }); this.scene.add(this.ship.group); stralkastare(this.ship);
    this.plat = new Plat(c); this.ship.group.add(this.plat.mesh); this.osk = new Oskarpa(c); this.osk.ljus(valjLjus(this.ship, dirOf(NATT.sun).multiplyScalar(4000).toArray())); this.dygn = new Dygn(this, await c.json('hero'));
  }
  // Banan: läget i meter och riktningen som gir och lutning i grader (gir 0 är rakt föröver, 90 rakt mot babords sida). Vinklarna gör att vridningen mot plåten blir jämn.
  bana(t, f, smal) {
    const { x, y, ut } = PLATS, z = this.plat.z, n = f.len; this._R ||= rail([{ t: -1.6, p: [-168, 6.6, -105], l: [33.4, 2.7, 0], f: 34 }, { t: 5, p: [-153, 6.4, -96], l: [33.5, 3, 0], f: 34 }, { t: 12, p: [-132, 6, -82.5], l: [32.2, 4.2, 0], f: 34.5 }, { t: 18, p: [-99, 5.4, -60], l: [29.4, 6.3, 0], f: 37 }, { t: 21.5, p: [-71, 4.5, -44], l: [30.5, 6.2, 0], f: 37.8 }, { t: 24.5, p: [-46, 3.1, -31], l: [46, 5.8, 0], f: 39 }, { t: 27.5, p: [x - 4.4, 1.7, -z - 7.9], l: [73, 4.4, 0], f: 40 }, { t: n - 1.2, p: [x - .62, 1.02, -z - ut - 1.15], l: [87, 1.2, 0], f: 40 }, { t: n, p: [x, y, -z - ut], l: [90, 0, 0], f: 40 }]);
    const K = this._R(t), g = (K.l[0] + smal * 5.5 * (1 - ramp(t, 14, 27))) * Math.PI / 180, l = K.l[1] * Math.PI / 180, D = 40; return { ...K, l: [K.p[0] + D * Math.cos(l) * Math.cos(g), K.p[1] + D * Math.sin(l), K.p[2] + D * Math.cos(l) * Math.sin(g)] };
  }
  update(t, w, f) {
    const { ctx: c, camera: cam, ship, hav } = this, e = f.ev; cam.aspect = c.core.aspect; this.plat.mesh.visible = !f.explore; if (f.explore) { this.R1 = 0; return this.dygn.update(w, f); } this.dygn.av(); const slut = ramp(t, f.len - 4.6, f.len - .6), fokus = ramp(t, .5, e.sharp + .3);
    // hav och himmel. Månen kommer fram ur slöjan medan skärpan ställs in
    const mh = 7 - (klockslag(t, e, f.len) - 60) / 10, man = ramp(mh, -1.2, 5); hav.sim.amp = [.7, lerp(.3, .16, slut), .6]; hav.update({ ...NATT, sun: [106.5, Math.max(mh, -1.5)], sunCol: this._mk ||= NATT.sunCol.clone() }, w); hav.sky.sSunCol.value.multiplyScalar(lerp(.30, 1, man));
    this.sol.value.copy(SLAP); ship.u.uSol.value = 2.2 * lerp(.5, 1, fokus) * lerp(.62, 1, man) / lerp(.30, 1, man); ship.u.uLyft.value = 1; hav.g.uMoln.value.set(0, lerp(.35, 1, fokus), ramp(mh, -.6, .4), fokus); hav.sea.u.glit.value = .21 * lerp(.02, 1, ramp(t, 1.7, e.sharp + .6)) * ramp(mh, .1, 2.6);
    ship.setTime(w).lights(1.2).day(0).sleep(ramp(t, e.sleep - .1, e.hull + 1.6));
    const g = ship.group, gu = 1 - slut; g.position.set(0, .08 * gu * Math.sin(w * .52), 0); g.rotation.set(.0035 * gu * Math.sin(w * .41 + 1), 0, .0012 * gu * Math.sin(w * .33)); g.updateMatrixWorld(true);
    const u = hav.sea.u; u.shipOn.value = 1; u.shipSpeed.value = 0; u.shipM.value.copy(g.matrixWorld).invert(); u.fogDens.value = ship.u.uFog.value = .00032;
    hav.g.uMist.value.set(.0016, 3.2, 0, 0); const k = .0032 * lerp(1, .5, ramp(t, e.sleep, e.hull + 1.6)); hav.ljus(0, [-68, 17, -14.5], 3.5, [50, 17, -14.5], [1, .70, .40], k); hav.ljus(1, [-66, 27, -11], 3, [34, 27, -11], [1, .76, .48], k * .7); hav.ljus(2, [-46, 34, 0], 3.5, [-20, 32, 0], [1, .78, .52], k * 1.2); hav.ljus(3, [-80, 11, 0], 3.5, [-74, 25, 0], [1, .72, .42], k * .7);
    aim(cam, this.bana(t, f, clamp((1.5 - cam.aspect) / .8)), { hand: lerp(.05, .006, slut), w, seed: 5, orbit: f.orbit, floor: .8, aspectFit: lerp(2.3, 1.35, ramp(t, 16, f.len - .5)) });
    this.R1 = RMAX * (1 - ramp5(t, .1, e.sharp + .15)); this.post = { ...mixPost(POST_IN, POST_UT, slut) }; this.plat.update(w, cam, g, 1 / this.post.exposure, ramp(t, 24, 26));
    this.sp = { kropp: .5, lampor: 22, tand: 1.2 }; this.text(t, f);
  }
  text(t, f) {
    if (f.rewind) return; const { overlay: o, tr, lang } = this.ctx, e = f.ev, A = this.camera.aspect, smal = A < 1, x = smal ? .08 : .065, sty = smal ? SKUGGA_SMAL : SKUGGA;
    const n = ramp(t, e.name, e.name + .5) * (1 - ramp(t, e.date - .9, e.date - .35)), ny = smal ? .105 : .150; o.put('fartyg.namn', { text: 'M/S Birka Stockholm', cls: 'head', x, y: ny, ax: '0%', a: n, words: { t: t - e.name, step: .10, dur: .7 }, style: sty });
    const ry = ny + (smal ? .080 * A : .078), rad = (id, txt, dx, t0, cls) => o.put('fartyg.' + id, { text: txt, cls, x: x + dx, y: ry, ax: '0%', a: ramp(t, t0, t0 + .6) * (1 - ramp(t, e.date - .9, e.date - .35)), style: sty });
    rad('langd', '177 m', .002, e.name + 1.0, 'cap jmf-dold'); rad('folk', tr({ sv: '1 800 passagerare', en: '1,800 passengers' }), smal ? .150 : .058, e.name + 1.7, 'cap');
    const y = smal ? .197 : .43, kl = ramp(t, e.date, e.date + .6), min = klockslag(t, e, f.len), byt = ramp(t, e.off, e.off + .5), dy = smal ? .084 * A : .072;
    o.put('fartyg.tid', { text: klocka(min, lang === 'sv'), cls: 'num m', x, y, ax: '0%', a: kl * (1 - ramp(t, smal ? 23.4 : 25.0, smal ? 24.0 : 25.6) * (1 - ramp(t, f.len - 2.05, f.len - 1.55))) * (1 - ramp(t, f.len, f.len + .22)), style: sty }); o.put('fartyg.datum', { text: tr({ sv: 'Söndag 6 april 2014', en: 'Sunday 6 April 2014' }), cls: 'cap', x: x + .003, y: y + dy, ax: '0%', a: ramp(t, e.date + .3, e.date + .9) * (1 - ramp(t, e.off - .45, e.off - .05)), style: sty });
    o.put('fartyg.nasta', { html: tr({ sv: `Nästa stopp:${smal ? '<br>' : ' '}Mariehamn, Finland, cirka 06.45`, en: `Next stop:${smal ? '<br>' : ' '}Mariehamn, Finland, about 06:45` }), cls: 'cap l', x: x + .003, y: y + dy + (smal ? .016 : 0), ax: '0%', a: ramp(t, e.sleep + 4.6, e.sleep + 5.2) * (1 - ramp(t, f.len - .5, f.len)), style: sty });
    o.put('fartyg.motor', { text: tr({ sv: 'Huvudmotorer i gång: 0 av 4', en: 'Main engines running: 0 of 4' }), cls: 'cap', x: x + .003, y: y + dy, ax: '0%', a: byt * (1 - ramp(t, e.sleep - .6, e.sleep)), style: sty });
  }
  render(rt, w, f) {
    const { r } = this.ctx, { hav, ship, scene, camera: cam } = this, dolda = [this.plat.mesh, this.dygn.land.grupp].filter((o) => o.visible); // plåten och landet speglas inte
    dolda.forEach((o) => { o.visible = false; }); hav.mirror(scene, cam, w, f, { ship, ...this.sp }); dolda.forEach((o) => { o.visible = true; });
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(scene, cam);
    const R0 = RMAX * rt.height, R = this.R1 * rt.height; if (R > .6) { this.osk.blur(rt, R, { topp: 1.2 * clamp(R / R0 * 2), jit: f.jit || 0 }); this.osk.skivor(rt, cam, R, R0, 1, w); }
  }
  dispose() { this.ship.dispose(); this.hav.dispose(); this.plat.dispose(); this.osk.dispose(); this.dygn.dispose(); }
}
