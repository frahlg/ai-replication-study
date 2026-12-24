// Labb för fartyget. Varje bild är tio sekunder lång: t = 10 · nummer + tid i bilden. Hundratalet byter ljus: 0 natt, 100 gryning, 200 dag, 300 skymning.
//   0 låg sida  1 trekvart för  2 trekvart akter  3 rakt från sidan  4 skrovet nära  5 fönster och båtar  6 bryggan  7 aktern  8 skorstenen  9 sover (sleep 0 till 1)
//   400 uppifrån  410 fören nära  420 långt bort (natt)  430 babord bog  440 babord akter uppifrån  450 babord akter.
//   --set '{"vy":3,"ljus":2}' väljer vy och ljus fritt. '{"kam":[px,py,pz,lx,ly,lz,fov]}' ställer kameran, '{"sol":[36,44]}' solens väderstreck och höjd i grader (eller en riktning med tre tal), '{"rit":1}' (eller -1) rak sidovy utan hav.
import * as THREE from 'three'; import { POST } from '../engine/core.js'; import { aim } from '../engine/rig.js'; import { ramp } from '../engine/math.js'; import { SKY, SKY_UNIFORMS, setSky, SkyDome } from '../lib/sky.js'; import { OceanSim, OceanSurface, Mirror } from '../lib/ocean.js'; import { Ship } from '../lib/ship.js';

const V = (a, b, f) => ({ a: { p: a.slice(0, 3), l: a.slice(3) }, b: { p: b.slice(0, 3), l: b.slice(3) }, f });
const VY = [
  V([-66, 5.5, 76, -4, 14, 0], [-52, 5.5, 74, 6, 14, 0], 46), V([152, 10, 92, 26, 15, 0], [140, 10, 86, 25, 15, 0], 34), V([-160, 15, 96, -26, 16, 0], [-148, 14, 92, -24, 16, 0], 34), V([0, 15, 330, 0, 19, 0], [8, 15, 326, 2, 19, 0], 33),
  V([-32.2, 2.7, 21.2, -26.2, 3.7, 14], [-30.4, 2.3, 18.9, -26, 3.0, 14], 42), V([4, 15.5, 44, -10, 14.2, 12], [1, 15.5, 41, -11, 14.2, 12], 38), V([98, 25, 38, 54, 21.5, 2], [93, 25, 36, 54, 21.5, 2], 34), V([-130, 19, 30, -77, 15.5, 0], [-126, 19, 28, -77, 15.5, 0], 42),
  V([4, 43, 46, -33, 34.5, 0], [1, 42.5, 44, -33, 34.5, 0], 36), V([-40, 6, 100, 2, 15, 0], [-26, 6, 96, 6, 15, 0], 42), V([100, 92, 122, 0, 15, 0], [92, 88, 120, 0, 15, 0], 38), V([122, 6, 26, 74, 12, 2], [118, 6, 25, 74, 12, 2], 40), V([260, 7, 640, 0, 20, 0], [250, 7, 630, 0, 20, 0], 24),
  V([232, 14, -62, 30, 19.5, 0], [226, 14, -60, 30, 19.5, 0], 21), V([-150, 58, -118, -18, 15, 0], [-146, 57, -115, -18, 15, 0], 44), V([-170, 12, -92, -36, 17, 0], [-164, 12, -90, -36, 17, 0], 36),
];
const LJUS = [{ sky: 'night', dag: 0, exp: 1.6 }, { sky: 'dawn', dag: 0.75, exp: 0.8 }, { sky: 'day', dag: 1, exp: 0.95, kon: 1.32 }, { sky: 'blue', dag: 0.25, exp: 1.15 }];
export default class {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 60000); this.post = { ...POST }; }
  async load() {
    const r = this.ctx.r, q = this.ctx.q; this.sky = SKY_UNIFORMS(); this.dome = new SkyDome(this.sky); this.scene.add(this.dome.mesh);
    this.sim = new OceanSim(r, { N: q.fft, wind: 4.2 }); this.sea = new OceanSurface(this.sim, this.sky, { q: q.ocean }); this.scene.add(this.sea.mesh); this.ship = new Ship(this.ctx, { detail: this.ctx.user.detail || 'full', sky: this.ctx.user.egen ? null : this.sky }); this.scene.add(this.ship.group); this.mir = new Mirror(4, 4);
  }
  update(t, w, f) {
    const c = this.ctx, T = Math.max(0, t), h = Math.floor(T / 100); let lj = LJUS[h % 4], n = Math.min(VY.length - 1, (h >= 4 ? 10 : 0) + Math.floor((T % 100) / 10)); n = c.user.vy ?? n; const vy = VY[n]; if (c.user.ljus !== undefined) lj = LJUS[c.user.ljus];
    const rit = c.user.rit, s = ramp(T % 10, 0, 10), k = rit ? [0.773, 16.95, 4000 * rit, 0.773, 16.95, 0, 0.76857] : c.user.kam; if (rit) { this.camera.near = 3000; this.camera.far = 5000; } const bred = Math.max(1, 1.25 / c.core.aspect); this.camera.aspect = c.core.aspect; aim(this.camera, k ? { p: k.slice(0, 3), l: k.slice(3, 6), f: k[6] || 40, r: 0 } : { p: vy.a.p.map((x, i) => x + (vy.b.p[i] - x) * s), l: vy.a.l.map((x, i) => x + (vy.b.l[i] - x) * s), f: Math.min(80, vy.f * bred), r: 0 }, { orbit: f.orbit, floor: 1 });
    if (rit) { this.camera.fov = 0.76857; this.camera.updateProjectionMatrix(); } const st = { ...SKY[lj.sky] }; if (c.user.sol) { const [a, b, z] = c.user.sol; st.sun = z === undefined ? [a, b] : [Math.atan2(a, -z) * 57.2958, Math.atan2(b, Math.hypot(a, z)) * 57.2958]; } setSky(this.sky, st, w); this.post.exposure = c.user.exp ?? lj.exp; this.post.contrast = lj.kon ?? POST.contrast; const e = f.explore;
    this.ship.setTime(w).lights(e ? (c.user.ljusstyrka ?? 1) : c.user.lights ?? 1).sleep(e ? (c.user.somn ?? 0) : n === 9 ? ramp(T % 10, 1, 8) : c.user.sleep ?? 0).day(lj.dag); if (c.user.port !== undefined) this.ship.group.rotation.y = Math.PI;
    this.sim.update(w + 40); this.fr = f; const u = this.sea.u; u.res.value.set(c.core.w, c.core.h); this.ship.group.visible = !c.user.utan; if (rit) this.ship.u.uFog.value = 0; this.ship.group.updateMatrixWorld(true); u.shipOn.value = 1; u.shipSpeed.value = c.user.fart ?? 0; u.shipM.value.copy(this.ship.group.matrixWorld).invert();
  }
  render(rt, w) {
    const r = this.ctx.r, c = this.ctx.core, q = this.ctx.q.mirror; this.mir.size(c.w * q, c.h * q); this.dome.mesh.visible = this.sea.mesh.visible = false; this.mir.render(r, this.scene, this.camera); this.dome.mesh.visible = this.sea.mesh.visible = !this.ctx.user.rit; this.sea.update(this.camera, w, this.fr, this.mir);
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.camera);
  }
  dispose() { this.ship.dispose(); }
  static explore = { lab: { at: null, title: { sv: 'Fartyget', en: 'The ship' }, hint: { sv: 'Dra för att gå runt henne', en: 'Drag to walk around her' }, controls: [{ key: 'somn', type: 'range', min: 0, max: 1, step: 0.01, value: 0, label: { sv: 'Hytterna somnar', en: 'Cabins fall asleep' } }, { key: 'ljusstyrka', type: 'range', min: 0, max: 1, step: 0.01, value: 1, label: { sv: 'Lampor', en: 'Lights' } }] } };
}
