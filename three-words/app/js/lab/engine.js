// Prov av motorn: spegling, kölvatten, skärpedjup, akvarell. t 0-10 natt med låda, 10-20 gryning, 20-30 skärpedjup, 30-40 akvarell
import * as THREE from 'three'; import { POST } from '../engine/core.js'; import { aim } from '../engine/rig.js'; import { SKY, SKY_UNIFORMS, setSky, SkyDome } from '../lib/sky.js'; import { OceanSim, OceanSurface, Mirror } from '../lib/ocean.js';
export default class {
  constructor(ctx) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 60000); this.post = { ...POST }; }
  async load() { const r = this.ctx.r, q = this.ctx.q; this.sky = SKY_UNIFORMS(); this.dome = new SkyDome(this.sky); this.scene.add(this.dome.mesh); this.sim = new OceanSim(r, { N: q.fft, wind: 5 }); this.sea = new OceanSurface(this.sim, this.sky, { q: q.ocean }); this.scene.add(this.sea.mesh);
    this.obj = new THREE.Group(); this.scene.add(this.obj);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(177, 26, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.022, 0.028) })); hull.position.y = 11; this.obj.add(hull);
    const g = new THREE.BoxGeometry(1.6, 1.2, 28.4), n = 260, m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.1, 1.3) }), n), M = new THREE.Matrix4(); for (let i = 0; i < n; i++) { M.makeTranslation(-80 + (i % 52) * 3.1, 8 + Math.floor(i / 52) * 3, 0); m.setMatrixAt(i, M); } this.obj.add(m);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, .1, .1) })); flag.position.set(70, 29, 0); this.obj.add(flag); // röd kub i fören, så att en spegelvänd spegel syns
    this.mir = new Mirror(4, 4); this.ms = new THREE.Scene(); }
  update(t, w, f) { const k = Math.floor(t / 10); setSky(this.sky, SKY[k === 1 || k === 3 ? 'dawn' : 'night'], w); this.camera.aspect = this.ctx.core.aspect; const a = ((t % 10) / 10) * 1.4 - 0.5;
    aim(this.camera, { p: [Math.sin(a) * 260, 9, Math.cos(a) * 260], l: [0, 16, 0], f: 36, r: 0 }, { orbit: f.orbit }); this.sim.update(w + 40); this.fr = f;
    this.post.exposure = k === 1 || k === 3 ? .8 : 1.6; this.post.dof = k === 2 ? 40 : 0; this.post.focus = 40; this.post.paint = k === 3 ? 1 : 0; this.post.paintInk = k === 3 ? .8 : 0;
    const u = this.sea.u; u.res.value.set(this.ctx.core.w, this.ctx.core.h); u.shipOn.value = 1; u.shipSpeed.value = k === 1 ? 9 : 0; u.shipM.value.copy(this.obj.matrixWorld).invert(); }
  render(rt, w) { const r = this.ctx.r, c = this.ctx.core, q = this.ctx.q.mirror; this.mir.size(c.w * q, c.h * q); this.dome.mesh.visible = this.sea.mesh.visible = false; this.mir.render(r, this.scene, this.camera); this.dome.mesh.visible = this.sea.mesh.visible = true; this.sea.update(this.camera, w, this.fr, this.mir);
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.camera); }
}
