// Utforskarläget: hela söndagen den 6 april 2014, kvart för kvart ur fartygets egen logg (data/hero.json).
// Klockan flyttar solen, farten gör kölvattnet och huvudmotorerna röken. Talen är loggens egna. Bilden glider mellan dem.
import * as THREE from 'three';
import { POST, mixPost } from '../engine/core.js';
import { clamp, lerp, ramp } from '../engine/math.js';
import { aim } from '../engine/rig.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { SKY, mixSky, dirOf } from '../lib/sky.js';
import { Land } from './fartyg-land.js';

const RAD = Math.PI / 180, V = (value) => ({ value });
export const klocka = (min, sv) => { const m = Math.floor(min + 1e-6), h = Math.floor(m / 60) % 24; return String(h).padStart(2, '0') + (sv ? '.' : ':') + String(m % 60).padStart(2, '0'); };
export const exploreDygn = { at: 13, title: { sv: 'Ett dygn i april', en: 'One day in April' }, hint: { sv: 'Flytta klockan. Varje punkt är en kvart. Ju högre den ligger, desto fortare gick hon.', en: 'Move the clock. Each dot is a quarter of an hour. The higher it sits, the faster she went.' },
  controls: [{ key: 'fartygTid', type: 'range', min: 0, max: 23.75, step: .25, value: 1, label: { sv: 'Klockan', en: 'Time' }, format: (v, c) => klocka(v * 60, c.lang === 'sv') }] };

// Solens riktiga bana den dagen vid 59,8° nord. Hon stävar ungefär åt öster till Mariehamn och åt väster hem.
const sol = (h, kurs) => { const H = (h - 12.73) * 15 * RAD, d = 6.5 * RAD, la = 59.8 * RAD; const el = Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(H)), az = 180 + Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(d) * Math.cos(la)) / RAD; return [90 + az - kurs, el / RAD]; };
const kurs = (h) => 65 + 180 * ramp(h, 6.2, 6.7) + 180 * ramp(h, 17.4, 17.9);
const LAGE = [[4.3, 'driver'], [6.6, 'ut'], [7.9, 'mariehamn'], [15.6, 'hem'], [17.9, 'stockholm'], [25, 'ut']];
const ORD = { driver: { sv: 'Driver', en: 'Drifting' }, ut: { sv: 'På väg till Mariehamn', en: 'Under way to Mariehamn' }, mariehamn: { sv: 'Mariehamn', en: 'Mariehamn' }, hem: { sv: 'På väg till Stockholm', en: 'Under way to Stockholm' }, stockholm: { sv: 'Stockholm', en: 'Stockholm' } };

// Röken: mjuka tussar som stiger ur skorstenen och blåser akteröver. Läget är en sluten formel av tiden. Tunn och brungrå som på fotot från 2013: samma mängd sot glesnar när plymen vidgas.
const ROK_V = /* glsl */`precision highp float; in float iI; uniform float uT, uV, uN; uniform vec3 uTopp, sSun; out vec2 vP; out float vA, vS, vAld; out vec3 vL; ${HASH}
void main(){ float T = 24., ph = uT/T + iI/uN, k = floor(ph), a = (ph - k)*T; vec3 h = hash33(vec3(iI*.37 + 1.3, mod(k, 97.)*1.7, 4.1)); float g = a - 1.1*(1. - exp(-a/1.1)); float r = .85 + .72*pow(a, .92);
  vec3 p = uTopp + vec3(-uV*g, 8.*(1. - exp(-a/2.4)) + .22*a, .55*g) + (h - .5)*vec3(1., .9, 1.)*r*1.1; vec4 q = viewMatrix*modelMatrix*vec4(p, 1.); float vr = h.x*6.28 + a*.08*(h.y - .5); mat2 R = mat2(cos(vr), sin(vr), -sin(vr), cos(vr)); vP = position.xy; q.xy += R*position.xy*r;
  vec3 Lv = mat3(viewMatrix)*normalize(sSun); vL = vec3(transpose(R)*Lv.xy, Lv.z); vS = h.z*41. + h.x*17.; vAld = a; vA = smoothstep(0., .3, a)*pow(.85/r, 1.3)*(1. - smoothstep(.35, 1., a/T))*96./uN; gl_Position = projectionMatrix*q; }`;
const ROK_F = /* glsl */`precision highp float; in vec2 vP; in float vA, vS, vAld; in vec3 vL; out vec4 o; uniform float uA, uLamp; uniform vec3 sMid, sHor, sSunCol; ${COMMON}${HASH}${NOISE}
void main(){ float r = length(vP); if(r > 1.) discard; float n = fbm(vP*1.5 + vS + vec2(0., vAld*.05)); float d = smoothstep(1., .1, r + (n - .45)*.75); float al = clamp(vA*uA*d, 0., 1.); if(al < .002) discard;
  vec3 N = normalize(vec3(vP + (n - .5)*.9, .35 + sqrt(max(1. - r*r, 0.)))); float l = max(dot(N, vL)*.6 + .4, 0.); vec3 c = vec3(.088, .080, .069)*(sMid*1.1 + sHor*.9 + sSunCol*(.05 + .24*l)) + vec3(1., .74, .46)*uLamp*exp(-vAld*.9); o = vec4(c*al, al); }`;

export class Dygn {
  constructor(host, hero) {
    this.h = host; this.d = hero; const { ship, hav } = host, N = { ultra: 120, high: 96, med: 72, low: 48 }[host.ctx.q.name] || 96;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iI', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N }, (_, i) => i), 1)); g.instanceCount = N;
    this.u = { uT: V(0), uV: V(0), uN: V(N), uA: V(0), uLamp: V(0), uTopp: V(ship.funnelTop) };
    this.rok = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...hav.sky, ...this.u }, vertexShader: ROK_V, fragmentShader: ROK_F, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }));
    this.rok.frustumCulled = false; this.rok.renderOrder = 9; ship.group.add(this.rok); this.land = new Land(hav); host.scene.add(this.land.grupp); this.av();
  }
  av() { const cam = this.h.camera; if (cam.view?.enabled) cam.clearViewOffset(); this.rok.visible = false; this.land.grupp.visible = false; this.w = null; this.h.hav.g.uMoln.value.x = 0; this.h.hav.u.uDagh.value = 0; if (this.h.ship.flagga) this.h.ship.flagga.value = 0; } // filmen tar över igen
  // loggens rad för kvarten i, och ett mjukt värde mellan två kvartar
  rad(i) { const d = this.d, k = d.i0 + clamp(i, 0, 95), n = [1, 2, 3, 4].filter((m) => d.rpm['me' + m][k] > 100).length; return { fart: d.speed[k], bransle: d.fo13[k] + d.fo24[k], motorer: n }; }
  mjuk(h) { const x = clamp(h * 4, 0, 95), i = Math.floor(x), a = this.rad(i), b = this.rad(i + 1), u = x - i; return { fart: lerp(a.fart, b.fart, u), motorer: lerp(a.motorer, b.motorer, u) }; }
  update(w, f) {
    const { ctx: c, camera: cam, ship, hav } = this.h, mal = clamp(Number(c.user.fartygTid ?? 1), 0, 23.75), dt = this.w === null ? 9 : w - this.w; this.w = w;
    // utforskaren har ett minne: klockan, farten och vägen glider mjukt efter reglaget. Första bilden börjar framme.
    if (dt < 0 || dt > .5) { this.t = mal; this.v = this.mjuk(mal).fart; this.m = this.mjuk(mal).motorer; this.s = 0; } else { this.t += (mal - this.t) * (1 - Math.exp(-dt / .28)); const q = this.mjuk(this.t), k = 1 - Math.exp(-dt / .8); this.v += (q.fart - this.v) * k; this.m += (q.motorer - this.m) * k; }
    const h = this.t, ms = this.v * .5144; this.s += ms * clamp(dt, 0, .1);
    const [saz, el] = sol(h, kurs(h)), mv = h < 12 ? 6.7 - (h - 1) * 6 : 34 - (h - 21.5) * 6.5, natt = 1 - ramp(el, -13, -7), dag = ramp(el, -5, 7), man = natt * ramp(mv, -1, 5);
    // himlen: natt, blå timme, gryning, dag, blandade efter solens höjd
    const S = [[-13, { ...SKY.night, cloud: .30, stars: .55, halo: .22, haze: 1 }], [-6, mixSky(SKY.night, SKY.blue, .62)], [-1.5, mixSky('blue', 'dawn', .16)], [3, mixSky('blue', 'dawn', .72)], [9, mixSky('dawn', 'day', .62)], [18, 'day']]; let i = 0; while (i < S.length - 2 && el > S[i + 1][0]) i++;
    const st = mixSky(S[i][1], S[i + 1][1], clamp((el - S[i][0]) / (S[i + 1][0] - S[i][0]))); st.sun = natt > 0 ? [h < 12 ? 106.5 : 300, Math.max(mv, 1)] : [saz, Math.max(el, -3)]; if (natt > 0) st.sunCol = st.sunCol.clone().multiplyScalar(Math.max(man, .02)); st.cloud = lerp(st.cloud, .42, dag); st.moon = 0; if (natt > 0) for (const n of ['zen', 'mid', 'hor']) st[n] = st[n].clone().multiplyScalar(lerp(1, 1.6, natt)); // uppifrån är vattnet mörkare än i filmen, så himlen får lysa lite mer
    const hamn = ramp(h, 6.62, 6.74) * (1 - ramp(h, 7.86, 7.98)) + ramp(h, 15.62, 15.74) * (1 - ramp(h, 17.86, 17.98)), la = 1 - .72 * hamn; hav.sim.amp = [lerp(.7, 1.0, dag) * la, .5 * la, .7 * (1 - .4 * hamn)]; hav.update(st, w); hav.g.uMoln.value.set(0, man, man * (h < 12 ? 1 : 0), natt); hav.u.uDagh.value = ramp(el, -13, -7); hav.sea.u.glit.value = lerp(.24, .8, dag); ship.u.uLyft.value = 1 - dag;
    this.h.sol.value.copy(natt > .5 ? dirOf([h < 12 ? 80 : 300, 16]) : dirOf([saz, Math.max(el, 1.5)])); ship.u.uSol.value = natt > .5 ? 2.2 * Math.max(man, .25) : 1;
    ship.flagga.value = h >= 8 && el > 0 ? 1 : 0; ship.setTime(w).lights(lerp(1.2, .5, dag)).day(dag).sleep(h < 12 ? ramp(h, -1, 3.2) * (1 - ramp(h, 5.4, 7.5)) : ramp(h, 23, 27));
    const g = ship.group; g.position.set(this.s, .08 * Math.sin(w * .52), 0); g.rotation.set(.004 * Math.sin(w * .41 + 1), 0, .0016 * Math.sin(w * .33)); g.updateMatrixWorld(true);
    const u = hav.sea.u; u.shipOn.value = 1; u.shipSpeed.value = ms; u.shipM.value.copy(g.matrixWorld).invert(); const fog = lerp(.00032, .00007, ramp(el, -12, 6)); u.fogDens.value = fog; ship.u.uFog.value = fog; hav.g.uMist.value.set(lerp(.0016, .0003, dag), 3.2, 0, 0);
    const k = .0032 * (1 - dag), X = this.s; hav.ljus(0, [X - 68, 17, -14.5], 3.5, [X + 50, 17, -14.5], [1, .70, .40], k); hav.ljus(1, [X - 66, 27, -11], 3, [X + 34, 27, -11], [1, .76, .48], k * .7); hav.ljus(2, [X - 46, 34, 0], 3.5, [X - 20, 32, 0], [1, .78, .52], k * 1.2); hav.ljus(3, [X - 80, 11, 0], 3.5, [X - 74, 25, 0], [1, .72, .42], k * .7);
    this.rok.visible = this.m > .02; this.u.uT.value = w; this.u.uV.value = ms; this.u.uA.value = lerp(.66, 1.1, dag) * clamp(this.m / 2, 0, 1.6); this.u.uLamp.value = .05 * (1 - dag);
    // kameran: snett akterifrån, så att kölvattnet kommer mot oss. Hon står till vänster om panelen, på mobilen ovanför den
    const ob = f.orbit, as = cam.aspect, smal = as < 1; cam.setViewOffset(as, 1, smal ? 0 : .135 * as, smal ? .06 : -.015, as, 1); // linsförskjutning: motivet flyttar sig, perspektivet står kvar
    const sv = .035 * Math.sin(w * .06); aim(cam, { p: [X - 232, 50, -176], l: [X - 8, 9, 2], f: smal ? 40 : 27 }, { hand: .25, w, seed: 5, orbit: { yaw: lerp(ob?.yaw || 0, clamp(ob?.yaw || 0, -.26, .26), hamn) + sv, pitch: ob?.pitch || 0, dolly: ob?.dolly || 0 }, floor: 2.5, aspectFit: 1.6 });
    // land: öar på väg in, staden och kajen när hon ligger still
    this.land.grupp.visible = true; this.land.update(X, cam, { land: ramp(h, 5.9, 6.6) * (1 - ramp(h, 8.0, 8.7)) + ramp(h, 14.4, 15.4) * (1 - ramp(h, 18.2, 19.2)), stad: ramp(h, 15.5, 15.7) * (1 - ramp(h, 17.95, 18.15)), kaj: hamn, sida: h > 12 ? -1 : 1, dis: lerp(.0006, .00022, dag) });
    this.post = { ...mixPost({ ...POST, exposure: 1.8, bloom: .11, knee: .85, contrast: 1.13, saturation: 1.08, vignette: .30, grain: .02 }, { ...POST, exposure: .70, bloom: .06, contrast: 1.13, saturation: 1.14, vignette: .20, grain: .012 }, ramp(el, -9, 9)) };
    this.h.sp = { kropp: lerp(.5, 1, dag), lampor: lerp(22, 1.5, dag), tand: lerp(1.2, .5, dag) }; this.h.post = this.post; this.text(mal, smal);
  }
  text(h, smal) {
    const { overlay: o, tr, lang, num } = this.h.ctx, q = this.rad(Math.round(h * 4)), id = LAGE.find((l) => h < l[0])[1], mats = q.bransle > .1, liter = num(Math.round(q.bransle * 100) * 10), put = (k, v) => o.put('fartyg.x' + k, { ax: '0%', ...v });
    const x = smal ? .07 : .055, x2 = smal ? .50 : .275, x3 = smal ? .07 : .505, A = this.h.camera.aspect, y = smal ? .040 + .080 * A : .115, yb = smal ? y + .082 * A : .183, ys = smal ? y + .011 * A : .1285, enhet = (t) => `<span class="unit">${tr(t)}</span>`;
    put('tid', { text: klocka(h * 60, lang === 'sv'), cls: 'num m', x, y }); put('lage', { text: tr(ORD[id]), cls: 'cap', x: x + .002, y: yb });
    put('fart', { html: num(q.fart, 1) + enhet({ sv: 'knop', en: 'knots' }), cls: 'num s', x: x2, y: ys }); put('motor', { text: tr({ sv: `Huvudmotorer i gång: ${q.motorer} av 4`, en: `Main engines running: ${q.motorer} of 4` }), cls: 'cap', x: smal ? x + .002 : x2, y: smal ? yb + .052 * A : yb });
    // vid kajen i Stockholm går hjälpmotorn på en olja som mätarna inte ser. Då säger vi det i stället för noll
    const brist = tr({ sv: 'Bränslet mäts inte här', en: 'Fuel is not metered here' }); if (smal) put('olja', { text: mats ? tr({ sv: `Bränsle: ${liter} liter i timmen`, en: `Fuel: ${liter} litres an hour` }) : brist, cls: 'cap', x: x3 + .002, y: yb + .104 * A }); else { if (mats) put('liter', { html: liter + enhet({ sv: 'liter i timmen', en: 'litres an hour' }), cls: 'num s', x: x3, y: ys }); put('olja', { text: mats ? tr({ sv: 'Bränsle', en: 'Fuel' }) : brist, cls: 'cap', x: x3, y: yb }); }
    this.kurva(h, smal, x, put, tr);
  }
  // dygnets 96 kvartar som varma punkter. Höjden är farten, den ljusa är nu
  kurva(h, smal, x, put, tr) {
    const nu = Math.round(h * 4), B = smal ? .86 : .60, y = smal ? .625 : .845; let s = ''; for (let i = 0; i < 96; i++) { const v = this.rad(i).fart, X = 5 + i * 10, Y = 104 - v * 6; s += i === nu ? '' : `<circle cx="${X}" cy="${Y.toFixed(1)}" r="${smal ? 4 : 3.3}" opacity="${i < nu ? 1 : .55}"/>`; }
    const X = 5 + nu * 10, Y = 104 - this.rad(nu).fart * 6; s += `<line x1="${X}" x2="${X}" y1="${(Y + 9).toFixed(1)}" y2="116" stroke="currentColor" stroke-width="${smal ? 2 : 1.2}" opacity=".55"/><circle cx="${X}" cy="${Y.toFixed(1)}" r="${smal ? 11 : 8}" fill="#fff6e4"/>`;
    put('kurva', { html: `<div style="position:absolute;inset:-70% -7% -60%;background:radial-gradient(closest-side,rgba(5,10,18,.40),rgba(5,10,18,.22) 60%,transparent)"></div><svg viewBox="0 0 960 120" style="position:relative;display:block;width:100%;overflow:visible;filter:drop-shadow(0 0 3px rgba(4,8,14,.75))" fill="currentColor">${s}</svg>`, cls: 'warm', x, y, ay: '-100%', w: `${B * 100}vw` });
    [[8.5, { sv: 'Driver', en: 'Drifting' }], [29, { sv: 'Mariehamn', en: 'Mariehamn' }], [67, { sv: 'Stockholm', en: 'Stockholm' }]].forEach(([i, t], k) => put('plats' + k, { text: tr(t), cls: 'lab', ax: '-50%', ay: '0%', x: x + B * (5 + i * 10) / 960, y: y + (smal ? .006 : .010) }));
  }
  dispose() { this.rok.geometry.dispose(); this.rok.material.dispose(); this.land.dispose(); }
}
