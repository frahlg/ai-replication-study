// Två scener i en modul: "maskin" går genom skrovplåten ned i maskinrummet, "cylinder" är inne i cylindern.
import { Rum } from './maskin-rum.js';
import { Cyl } from './maskin-cyl.js';
import { lerp, ramp } from '../engine/math.js';

// Andel av filmens slutartid (0..1). När tiden står stilla i cylindern är slutaren kort: ingenting får släpa, fast kameran glider.
// När den glödande ringen far förbi och när kameran går genom locket är den halv, annars syns delbilderna som steg.
const slutare = (id, t, e) => {
  if (id === 'cylinder') { const { hold = 8.48, bang = 13.48 } = e; return 1 - .84 * ramp(t, hold - .15, hold + .15) * (1 - ramp(t, bang - .2, bang)); }
  const { cut = .5, inside = 4.4, enter = 13.14 } = e, at = (u) => lerp(cut, inside, u); return 1 - .6 * ramp(t, at(.44), at(.54)) * (1 - ramp(t, at(.72), at(.84))) - .5 * ramp(t, enter + .85, enter + 1.15);
};

export default class Maskin {
  static prov = { maskin: [11.9], cylinder: [13.66] }; // dyraste ögonblicken: lamporna tända, smällen. Spelaren värmer och mäter också här.
  static explore = { cylinder: { at: 'a', title: { sv: 'Dra veven', en: 'Turn the crank' }, hint: { sv: 'Två varv på veven är ett arbetsspel.', en: 'Two turns of the crank make one working cycle.' }, controls: [{ key: 'vev', type: 'range', min: 0, max: 720, step: 1, value: 352, unit: '°', label: { sv: 'Vevaxelns vinkel', en: 'Crank angle' } }] } };
  constructor(ctx, mod) { this.ctx = ctx; this.rum = new Rum(ctx); this.cyl = new Cyl(ctx); this.del = this.rum; this._pek(); }
  _pek() { this.scene = this.del.scene; this.camera = this.del.camera; this.post = this.del.post; }
  async load() { await this.rum.load(); await this.cyl.load(); }
  update(t, w, f) {
    if (f.film && f.jx !== undefined) { const dt = ((f.jit || 0) + .0625 - .5) / 60, d = dt * (1 - slutare(f.id, t - dt, f.ev || {})); t -= d; w -= d; } // delbildens plats i slutartiden (1/60 s, åtta delbilder)
    this.del = f.id === 'cylinder' ? this.cyl : this.rum; this.del.update(t, w, f); this._pek();
  }
  render(rt, w, f) { this.del.render(rt, w, f); }
  dispose() { this.rum.dispose(); this.cyl.dispose(); }
}
