import * as THREE from 'three'; import { POST } from '../engine/core.js'; import { rail, aim } from '../engine/rig.js'; import { SKY, SKY_UNIFORMS, setSky, SkyDome, mixSky } from '../lib/sky.js'; import { OceanSim, OceanSurface } from '../lib/ocean.js';
const LOOK = ['night', 'dawn', 'blue', 'day', 'deep'];
export default class {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 60000); this.post = { ...POST }; }
  async load() { const r = this.ctx.r; this.sky = SKY_UNIFORMS(); this.dome = new SkyDome(this.sky); this.scene.add(this.dome.mesh); this.sim = new OceanSim(r, { N: this.ctx.q.fft }); this.sea = new OceanSurface(this.sim, this.sky, { q: this.ctx.q.ocean }); this.scene.add(this.sea.mesh); }
  update(t, w) { // t: 0-99 → utseende nr floor(t/20), kamerahöjd efter t%20
    const k = Math.floor(t / 20), v = Math.floor((t % 20) / 5), st = SKY[LOOK[k % 5]]; setSky(this.sky, st, w); this.camera.aspect = this.ctx.core.aspect;
    const s = st.sun[0] * Math.PI / 180, d = [Math.sin(s), -Math.cos(s)]; const cam = [{ y: 3, p: 0, f: 42 }, { y: 14, p: -0.06, f: 40 }, { y: 90, p: -0.35, f: 40 }, { y: 3.2, p: 0.02, f: 30, side: 1.2 }][v]; const a = cam.side || 0.12, c = Math.cos(a), si = Math.sin(a), dx = d[0] * c - d[1] * si, dz = d[0] * si + d[1] * c;
    aim(this.camera, { p: [0, cam.y, 0], l: [dx * 100, cam.y + 100 * cam.p + 3, dz * 100], f: cam.f, r: 0 }); this.sim.update(w + 40); this.sea.update(this.camera, w); this.dome.mesh.position.set(0, 0, 0); this.sea.u.res.value.set(this.ctx.core.w, this.ctx.core.h); this.post.exposure = { night: 1.5, deep: 1.6, dawn: .8, blue: 1.1, day: .75 }[LOOK[k % 5]]; }
}
