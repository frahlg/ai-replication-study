// Landskapet: ett år av riktiga mätvärden som pelare av basalt. Tre scener i samma sten:
// aret (året reser sig, och 29 toppar når 21 knop), halet (fallet förbi absoluta nollpunkten), ai (det riktiga året bredvid det påhittade).
import { Aret } from './landskap/aret.js';
import { Halet } from './landskap/halet.js';
import { Ai } from './landskap/ai.js';
import { Air, water } from './landskap/luft.js';
import { year, cellData, yearField, datum } from './landskap/data.js';

export default class {
  static explore = {
    aret: { at: 'chimesEnd', title: { sv: 'Ett år, kvart för kvart', en: 'One year, fifteen minutes at a time' }, hint: { sv: 'Höj och sänk glaset. Peka på en pelare för att se vilken kvart den är.', en: 'Raise or lower the glass. Point at a pillar to see the date, the time and the speed.' },
      controls: [{ key: 'knop', type: 'range', min: 0, max: 22, step: .5, value: 21, unit: { sv: 'knop', en: 'knots' }, label: { sv: 'Glasskivans höjd', en: 'Height of the glass' } }, { key: 'dygn', type: 'range', min: 0, max: 319, step: 1, value: 0, unit: '', label: { sv: 'Gå till dag', en: 'Go to day' }, format: (v, ctx) => (v < 1 ? ctx.tr({ sv: 'alla', en: 'all' }) : datum(v, ctx.lang)) }] },
    halet: { at: 'still', title: { sv: 'Dra i termometern', en: 'Drag the thermometer' }, hint: { sv: 'Du kan inte dra den under −273,15. Givarens siffra kan.', en: 'You cannot drag it below −273.15. The sensor’s number goes there anyway.' },
      controls: [{ key: 'grad', type: 'range', min: -1006, max: 183, step: 1, value: 143, unit: '°C', label: { sv: 'Temperatur', en: 'Temperature' } }] },
  };
  constructor(ctx) { this.ctx = ctx; this.s = { aret: new Aret(ctx), halet: new Halet(ctx), ai: new Ai(ctx) }; this._use('aret'); }
  async load() {
    const ctx = this.ctx, Y = await year(ctx), sh = this.sh = { Y, tData: cellData(Y) }; sh.F = yearField(ctx, Y, {}); sh.air = new Air(ctx, sh.F.L); sh.sea = water(ctx, sh.F.L); sh.hal = this.s.halet;
    for (const s of Object.values(this.s)) await s.load(sh);
  }
  _use(id) { const s = this.s[id] || this.s.aret; this.cur = s; this.scene = s.scene; this.camera = s.camera; this.post = s.post; }
  update(t, w, f) { this._use(f.id); this.cur.update(t, w, f); this.camera = this.cur.camera; }
  render(rt, w, f) { this.cur.render(rt, w, f); }
  dispose() { for (const s of Object.values(this.s)) s.dispose?.(); const { F, air, sea, tData } = this.sh; F.dispose(); air.dispose(); sea.geometry.dispose(); sea.material.dispose(); tData.dispose(); }
}
