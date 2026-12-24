// M/S Birka Stockholm, 177 m lång och 28 m bred, efter måtten i docs/SHIP.md. Origo i vattenlinjen midskepps, +x förut, +y upp, +z styrbord. Allt i meter.
//
// BRUKSANVISNING
//   const skepp = new Ship(ctx, { detail: 'full' | 'far', sky });     // sky: scenens egna SKY_UNIFORMS(), samma som havet får. Då ligger hon i samma ljus och samma dis.
//   scene.add(skepp.group);                                          // flytta, vrid och gunga gruppen fritt. Den går att spegla med Mirror.
//   i update:  skepp.setTime(w);                                      // flagga, radar, vattenglitter. Världens tid.
//              skepp.lights(0..1);                                    // alla lampor och fönster. 1 från början.
//              skepp.sleep(0..1);                                     // hytterna släcks en i taget. 0 kväll, 1 bara korridorer, däck och några envisa.
//              skepp.day(0..1);                                       // 0 natt, 1 dag: glaset speglar himlen, lamporna bleknar. Utan sky byter den också himmel.
//   skepp.funnelTop          Vector3 i gruppens eget system: där röken går ut. skepp.group.localToWorld(skepp.funnelTop.clone()) ger världen.
//   skepp.skrovlampa(0..1)   lamporna över sidoportarna (DIM.sidoport), över namnet i aktern och på sidostyckena. Släpljus längs plåten i närbilden. 1 från början.
//   skepp.u                  uniforms, om något måste ställas: uFog (samma som havets fogDens), uSol (solens eller månens styrka mot henne), uBryggR (sjökortsbordets röda sken).
//   skepp.dispose()
// detail 'far' är för avstånd över cirka 400 m: en tredjedel så många trianglar, inga möbler. Samma ljus och samma fönster.
// Hon räknar sitt ljus själv ur himlen (sSun, sSunCol och färgerna i sky). Vanliga three-lampor biter inte på henne, och ingen reflektionskarta behövs.
// 3 ritanrop: kroppen, räckena och lamporna. En skuggkarta (ett ritanrop till) ritas om bara när ljuset vrider sig i förhållande till skrovet.
// Två skepp i samma film delar geometri och bakade volymer. De släpps när det sista har fått dispose().
//
// REN FORM
//   hullSection(x)           -> h(y), halva bredden vid höjden y. h.y0 är botten och h.y1 skrovets överkant. hullSection(x, y) ger talet direkt.
//   shipShell({ detail })    -> BufferGeometry: skrov, däck, överbyggnad, skorsten, mast. position, normal, uv (meter), part (0 skrov, 1 överbyggnad, 2 skorsten, 3 mast, 4 roder och axlar).
//   shipLines({ steg })      -> BufferGeometry för LineSegments: spant var steg:e meter och däckens konturer. part: 0 spant, 1 däck.
//   propGeometry(blad)       -> propeller med radien 1, axel längs x. Sätt den vid DIM.prop och skala med r.
//   DIM                      -> mått och platser, se nedan.
import * as THREE from 'three';
import { SKY, SKY_UNIFORMS, setSky, mixSky } from './sky.js';
import { DK, H2, Form, halv, topp, backen, sidan, kropp, skal, konturer, propellerblad } from './ship-form.js';
import { kroppMat, rackeMat, lampMesh, skeppU, volymer, Skugga } from './ship-ljus.js';
export { brusTextur, namnTextur } from './ship-ljus.js';

export const DIM = {
  L: 177, B: 28, T: 6.5, H: 43, deck: DK,                                                 // H: skorstensrörens topp. deck: golvets höjd, däck 0 till 12
  engineRoom: { x0: -44, x1: -12, y0: -5.2, y1: 5.3 },                                    // maskinrummet, rakt under skorstenen
  funnel: { x: -38.3, z: 0, y: 42.6 },                                                      // mitt i de åtta rörens mynningar
  prop: [{ x: -77.8, y: -4.1, z: -5.6, r: 2.15 }, { x: -77.8, y: -4.1, z: 5.6, r: 2.15 }],
  sidoport: { x: -27.4, y: 3.96, z: 14, lampa: 5.83 },                                      // porten i skrovsidan, med lampa över. Finns på båda sidor
  bridge: { x: 58, y: 22.8, z: 0 }, mast: { x: 19.5, y: 42, z: 0 }, glastak: { x0: -14.6, x1: 14.3, y0: 28.2, y1: 31.2 }, torn: { x: 23.5, z: -15, y0: 8.5, y1: 27 }, batar: { x0: -21.4, x1: 1.9, y0: 8.5, y1: 15 }, // torn: glastornet på babord sida
};

export function hullSection(x, y) {
  const f = (h) => (h > topp(x) + 1e-6 ? 0 : halv(x, h)); if (y !== undefined) return f(y);
  f.y1 = topp(x); f.y0 = f.y1; for (let h = -DIM.T; h < f.y1; h += 0.05) if (halv(x, h + 1e-3) > 0) { f.y0 = h; break; } return f;
}
export function shipShell({ detail = 'full' } = {}) { return skal({ detail }).geo({ smal: true }); }
export function propGeometry(blad = 4) { const F = new Form(); propellerblad(F, 1, blad); return F.geo({ smal: true }); }
export function shipLines({ steg = 4 } = {}) {
  const p = [], d = [], seg = (a, b, k) => { p.push(...a, ...b); d.push(k, k); };
  for (let x = -84; x <= 86; x += steg) { const h = hullSection(x), n = 26; let q = null; for (let i = 0; i <= n; i++) { const y = h.y0 + (h.y1 - h.y0) * Math.pow(i / n, 1.35), z = halv(x, y), c = [x, y, z]; if (q) for (const s of [1, -1]) seg([q[0], q[1], q[2] * s], [c[0], c[1], c[2] * s], 0); q = c; } if (x > -72 && x < 56) for (const s of [1, -1]) seg([x, topp(x), sidan(x) * s], [x, DK[10], sidan(x) * s], 0); }
  for (const [y, K] of konturer()) for (let i = 0; i < K.length - 1; i++) seg([K[i][0], y, K[i][1]], [K[i + 1][0], y, K[i + 1][1]], 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(d), 1)); return g;
}

// Geometri och bakade volymer delas mellan alla scener som har henne, och släpps när den sista är klar.
const grund = (ctx, full) => {
  const g = ctx.shared('ship:grund:' + (full ? 'full' : 'far'), () => ({ n: 0, d: null }));
  if (!g.d) { const { F, A, L } = kropp({ detail: full ? 'full' : 'far' }), kg = F.geo(), voxel = { ultra: 0.6, high: 0.6, med: 0.8, low: 1.1 }[ctx.q.name] ?? 0.6; g.d = { kg, ag: A.c ? A.geo() : null, L, voxel, vol: volymer(ctx.r, kg, L, voxel, ctx.q.name === 'low' ? 48 : 96) }; }
  g.n++; return g;
};

export class Ship {
  constructor(ctx, { detail = 'full', sky = null } = {}) {
    this.ctx = ctx; const full = detail !== 'far', g = (this._g = grund(ctx, full)), { kg, ag, L, voxel, vol } = g.d;
    this.sky = sky || SKY_UNIFORMS(); this.egen = !sky; const U = (this.u = skeppU(ctx, this.sky, vol, voxel)); this.group = new THREE.Group(); this.group.name = 'Birka Stockholm';
    const sk = ctx.q.shadow || 2048; this.skugga = new Skugga(kg, Math.min(6144, sk * 2), Math.min(1536, sk / 2)); this._i = new THREE.Matrix4(); this._w = 0;
    this.kropp = new THREE.Mesh(kg, kroppMat(U, full ? {} : { FAR: 1 })); this.kropp.frustumCulled = false; const delar = [this.kropp];
    if (ag) { this.racken = new THREE.Mesh(ag, rackeMat(U)); this.racken.frustumCulled = false; this.racken.renderOrder = 8; delar.push(this.racken); }
    this.lampor = lampMesh(U, L); delar.push(this.lampor); for (const m of delar) { m.onBeforeRender = (r, s, cam) => this._fore(r, cam, m); this.group.add(m); }
    L.filter((l) => l.skrov).slice(0, 8).forEach((l, i) => U.uSkrovL.value[i].set(l.p[0], l.p[1], l.p[2], l.skrov)); this.funnelTop = new THREE.Vector3(DIM.funnel.x, DIM.funnel.y, DIM.funnel.z); if (this.egen) this.day(0);
  }
  // läget i fartygets eget system räknas när hon ritas, så att det stämmer för varje kamera (även spegelns)
  _fore(r, cam, m) { const U = this.u, i = this._i.copy(m.matrixWorld).invert(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(i); const e = m.matrixWorld.elements, k = 1 / Math.hypot(e[0], e[1], e[2]); U.uRot.value.set(e[0] * k, e[4] * k, e[8] * k, e[1] * k, e[5] * k, e[9] * k, e[2] * k, e[6] * k, e[10] * k); U.uSolL.value.copy(U.sSun.value).transformDirection(i); const rt = r.getRenderTarget(); U.uPix.value = (rt ? rt.height : r.domElement.height) / 2; if (U.uSolL.value.y > -0.06) this.skugga.update(r, U.uSolL.value, U); else U.uShOn.value = 0; m.material.uniformsNeedUpdate = true; }
  setTime(w) { this._w = w; this.u.uT.value = w % 3600; if (this.egen) this.u.sTime.value = w; return this; }
  lights(x) { this.u.uTand.value = x; return this; }
  sleep(x) { this.u.uSomn.value = x; return this; }
  skrovlampa(x) { this.u.uSkrovE.value = x; return this; }
  day(x) { this.u.uDag.value = x; if (this.egen) setSky(this.sky, x <= 0 ? SKY.night : x >= 1 ? SKY.day : mixSky('night', 'day', x), this._w); return this; }
  dispose() { this.skugga.dispose(); this.kropp.material.dispose(); this.racken?.material.dispose(); this.lampor.material.dispose(); this.lampor.geometry.dispose(); this.group.removeFromParent(); const g = this._g; if (--g.n <= 0 && g.d) { g.d.kg.dispose(); g.d.ag?.dispose(); g.d.vol.dispose(); g.d = null; g.n = 0; } }
}
export { H2, topp as sheer, backen as foredeck };
