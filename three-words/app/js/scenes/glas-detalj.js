// Det som gör att man känner igen henne, och det som visar vad som är inne i skrovet: kölens linje, vattenlinjen, tankarnas väggar,
// de åtta blanka rören, BIRKA i guld vid masten, namnet på skorstenen, livbåtarna och ljusslingan. Mått efter docs/SHIP.md.
import * as THREE from 'three';
import { hullSection } from '../lib/ship.js';
import { drawTexture } from '../lib/studio.js';
import { lerp } from '../engine/math.js';
import { GLAS } from './glas-ljus.js';

// sorternas nummer i linjernas skuggare, efter skalets delar 0 till 4, propellrarna 5 och 6, spant 7, däck 8 och motorer 9
export const SLAG = { kol: 10, vatten: 11, tank: 12, ror: 13, mynning: 14, ord: 15 };
// bränsletankarna. Skrovet smalnar förut, och tankarna med det: [mitt, halva längden, avstånd från mittlinjen, halva bredden]
export const TANK = []; for (const [x, bx, z, bz] of [[2, 7.4, 5.6, 4.6], [19, 7.4, 4.2, 3.4], [35, 6.5, 2.6, 1.7]]) for (const s of [1, -1]) TANK.push({ x, y: -4.85, z: z * s, bx, by: 1.15, bz });
// de åtta avgasrören: mynningens x och z, och radien. De fyra bakre hör till huvudmotorerna, de fyra främre till hjälpmotorerna
export const ROR = [[-39.72, -1.28, .57], [-39.5, -.36, .33], [-39.5, .38, .33], [-39.72, 1.24, .52], [-36.93, -1.12, .52], [-36.93, -.05, .38], [-36.93, .82, .37], [-36.93, 1.75, .45]];
export const RORY = { fot: 38.6, topp: 42.62, k: .567 };                       // rörens fot och topp, och hur många meter de lutar akterut per meter uppåt

const N0 = [0, 0, 0];
// lägsta punkten på skrovet vid x, och främsta punkten på höjden y: de sitter i mittlinjen
const botten = (x) => { let a = -6.7, b = .3; if (hullSection(x, b) <= 0) return .3; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (hullSection(x, m) > 0) b = m; else a = m; } return b; };
const framme = (y) => { let a = 58, b = 90; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (hullSection(m, y) > 0) a = m; else b = m; } return a; };

// alla streck som inte finns som veck i skalet: [från, till, normal, sort, vikt]
export function streck() {
  const S = [], bana = (P, n, k, w) => { for (let i = 0; i < P.length - 1; i++) S.push([P[i], P[i + 1], n, k, w]); };
  // kölen: en obruten linje från akterns underkant, längs botten, runt bulben och upp till vattenytan
  { const P = []; for (let x = -86.6; x < 71; x += x < -78 ? .8 : 2.2) P.push([x, botten(x), 0]); for (let y = -6.35; y < .3; y += .24) P.push([framme(y), y, 0]); bana(P, N0, SLAG.kol, 1); }
  // vattenlinjen: där havet möter glaset
  for (const s of [1, -1]) { const P = []; for (let x = -86.7; x < 72.6; x += x < -80 || x > 64 ? .7 : 2.4) P.push([x, .05, s * hullSection(x, 0)]); P.push([72.6, .05, 0]); bana(P, [0, 0, s], SLAG.vatten, 1); }
  // tankarnas väggar, som följer skrovet
  for (const T of TANK) { const s = Math.sign(T.z), c = []; for (const y of [-6.15, -3.45]) for (const [x, ut] of [[T.x - T.bx - .3, 0], [T.x + T.bx + 1.4, 0], [T.x + T.bx + 1.4, 1], [T.x - T.bx - .3, 1]]) { const h = hullSection(x, y) * .96, zu = Math.min(Math.abs(T.z) + T.bz + .3, h), zi = Math.min(Math.abs(T.z) - T.bz - .15, zu * .4); c.push([x, y, s * (ut ? zu : zi)]); }
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) S.push([c[i], c[j], N0, SLAG.tank, 1]); }
  // rören: ett streck med rörets egen bredd, som skuggas runt, och en ring i mynningen
  for (const [x, z, r] of ROR) { const L = RORY.topp - RORY.fot, b = [x, RORY.topp, z], a = [x + RORY.k * L, RORY.fot, z], d = [-.4933, .8699], e = [.8699, .4933], p = (v) => [b[0] + e[0] * Math.cos(v) * r, b[1] + e[1] * Math.cos(v) * r, z + Math.sin(v) * r]; S.push([a, b, N0, SLAG.ror, 2 * r]); for (let i = 0; i < 18; i++) S.push([p((i / 18) * Math.PI * 2), p(((i + 1) / 18) * Math.PI * 2), N0, SLAG.mynning, 1.5]); void d; }
  // BIRKA vid masten, i guld: bokstäver av plåt, en meter höga, en rad åt varje håll
  for (const s of [1, -1]) { let u = 0; for (const q of 'BIRKA') { for (const [x0, y0, x1, y1] of BOKSTAV[q]) S.push([[(s > 0 ? 19.2 : 29.7) + s * (u + x0) * 1.08, 31.45 + y0 * 1.08, 3.55 * s], [(s > 0 ? 19.2 : 29.7) + s * (u + x1) * 1.08, 31.45 + y1 * 1.08, 3.55 * s], [0, 0, s], SLAG.ord, .19]); u += q === 'I' ? .42 : .86; } }
  return S;
}
const BOKSTAV = { B: [[0, 0, 0, 1], [0, 0, .5, 0], [0, .52, .5, .52], [0, 1, .5, 1], [.55, .06, .55, .46], [.5, .58, .5, .94]], I: [[.1, 0, .1, 1]], R: [[0, 0, 0, 1], [0, 1, .5, 1], [0, .5, .5, .5], [.52, .56, .52, .94], [.2, .5, .58, 0]], K: [[0, 0, 0, 1], [.04, .42, .56, 1], [.18, .56, .58, 0]], A: [[0, 0, .3, 1], [.6, 0, .3, 1], [.12, .33, .48, .33]] };
// strecken i skalet som ritas bättre här: masttextens lådor och rörens kanter
export const dold = (e) => { const x = (e.a[0] + e.b[0]) / 2, y = (e.a[1] + e.b[1]) / 2, z = Math.abs(e.a[2] + e.b[2]) / 2; return (e.part === 3 && x > 18.8 && x < 30.2 && y > 31.2 && y < 32.7 && z > 3.3 && z < 3.7) || (e.part === 2 && y > 40.7) || (e.part === 1 && BAT.some((b) => Math.abs(x - b) < 5) && y > 11.1 && y < 14.9 && z > 11.2); };

// ljusslingan: från stäven över masten och skorstenen till aktern, en lampa var 1,75 meter
export function slinga() { const o = []; for (const [a, b, hang] of [[[88.2, 14.1], [20.2, 41], 1.6], [[19.7, 41], [-32.4, 40], 3.6], [[-41.3, 40.4], [-73.1, 26.8], 1.2]]) { const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.75); for (let i = 1; i < n; i++) { const u = i / n; o.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u) - hang * 4 * u * (1 - u), 0]); } } return o; }

// ---------- livbåtarna ----------
const BAT = [-16.18, -4.14], BATY = 11.25;
function batform(nu = 30, nv = 14) { // 9,6 meter lång, köl i y = 0. Samma form som i fartygsmodellen
  const p = [], q = [], I = [], a = 4.8, form = (sd, u0, v0) => { const u = Math.sin((u0 - .5) * 3.08) / Math.sin(1.54), U = Math.min(1, Math.abs(u)), fl = Math.pow(Math.max(0, 1 - Math.pow(U, u > 0 ? 2.5 : 3.6)), .62), spr = .3 * u * u; let y, z; if (v0 < .42) { const v = v0 / .42; y = v * 1.55 + spr * v + (1 - v) * .5 * Math.pow(U, 5); z = 1.82 * fl * Math.sqrt(v); } else { const t = ((v0 - .42) / .58) * Math.PI / 2, cap = Math.pow(Math.max(0, 1 - Math.pow(U, u > 0 ? 3.4 : 4.4)), .62); y = 1.55 + spr + 1.42 * cap * Math.pow(Math.sin(t), .82); z = 1.76 * fl * Math.pow(Math.max(0, Math.cos(t)), .62); } return [u * a * (v0 < .42 ? 1 - (1 - v0 / .42) * .1 * U * U * U : 1), y, z * sd]; };
  for (const x0 of BAT) for (const s of [1, -1]) for (const sd of [1, -1]) { const o = p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const c = form(sd, i / nu, j / nv); p.push(c[0] + x0, c[1] + BATY, c[2] + 13.45 * s); q.push(j / nv); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = o + j * (nu + 1) + i; sd > 0 ? I.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1) : I.push(k, k + nu + 2, k + 1, k, k + nu + 1, k + nu + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('hojd', new THREE.Float32BufferAttribute(q, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// livbåtarna och namnet på skorstenen: två små ytor med egna skuggare
export function detaljer(ctx, u) {
  const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, lagg = (geo, mat, ord) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ord; return m; };
  const bat = lagg(batform(), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.FrontSide, ...blend,
    vertexShader: /* glsl */`in float hojd; out vec3 vP, vN; out float vH; void main(){ vP = position; vN = normal; vH = hojd; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }`,
    fragmentShader: /* glsl */`precision highp float; in vec3 vP, vN; in float vH; out vec4 o; ${GLAS} uniform vec4 uEl;
      void main(){ if(under(gl_FragCoord.xy) > .5) discard; vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float nv = max(dot(N, V), .02), s = V.z*sign(vP.z), nara = smoothstep(-.05, .12, s); // båtarna på andra sidan skyms nästan helt av fartyget
        float tak = smoothstep(.42 - .02, .42 + .02, vH), list = exp(-sq((vH - .42)/.022)); vec3 yta = mix(vec3(.62, .60, .56), vec3(.88, .27, .070), tak);
        vec3 him = mix(uVatten*.8 + sHor*.25, sMid*1.5 + sHor*.9, N.y*.5 + .5) + KVALL*.35*sat(-N.z*.4 + .6); vec3 lj = him*1.55 + stromljus(vP)*.75 + vec3(1., .62, .30)*.16*uEl.x*sat(N.y*.7 + .6);
        vec3 c = yta*(lj*(.55 + .55*nv) + vec3(.17, .15, .14)) + kvallshimmel(reflect(-V, N))*(.04 + .96*pow(1. - nv, 5.))*.9 + yta*pow(1. - nv, 3.)*.10; c = mix(c, vec3(.03, .035, .05), list*.6);
        float a = .74*mix(.13, 1., nara); o = vec4(c*a, a); }` }), 335);
  // bokstäverna är etsade i glaset: de fångar ljuset och lyser matt, starkare när elen har nått upp dit
  const tex = drawTexture(1024, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'left'; g.font = '600 200px Barlow'; const m = g.measureText('BIRKA CRUISES'), b = m.actualBoundingBoxLeft + m.actualBoundingBoxRight; g.save(); g.translate(12, 12); g.scale((w - 24) / b, 150 / m.actualBoundingBoxAscent); g.fillText('BIRKA CRUISES', m.actualBoundingBoxLeft, m.actualBoundingBoxAscent); g.restore(); g.lineWidth = 17; g.lineCap = 'round'; g.globalAlpha = .8; g.beginPath(); for (let i = 0; i <= 50; i++) { const x = 190 + (i / 50) * 640, y = 215 - 13 * Math.sin((i / 50) * Math.PI * 2); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }, { srgb: false });
  const x0 = -38.9, x1 = -31.3, y1 = 36.08, y0 = y1 - (x1 - x0) / 4, pos = [], uv = [], I = []; for (const s of [1, -1]) { const o = pos.length / 3, X = s > 0 ? [x0, x1] : [x1, x0]; pos.push(X[0], y0, 4.38 * s, X[1], y0, 4.38 * s, X[1], y1, 4.38 * s, X[0], y1, 4.38 * s); uv.push(0, 0, 1, 0, 1, 1, 0, 1); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I);
  const skylt = lagg(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...u, uText: { value: tex } }, side: THREE.FrontSide, ...blend,
    vertexShader: 'out vec2 vU; out vec3 vP; void main(){ vU = uv; vP = position; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: /* glsl */`precision highp float; in vec2 vU; in vec3 vP; out vec4 o; ${GLAS} uniform sampler2D uText; uniform vec4 uEl;
      void main(){ if(under(gl_FragCoord.xy) > .5) discard; float t = texture(uText, vU, -.5).r; float lyser = smoothstep(.55, 1., uEl.x); vec3 c = mix(vec3(.30, .42, .60), vec3(.95, .93, .88), lyser)*.95 + stromljus(vP)*.25; float vag = step(vU.y, .28); c = mix(c, mix(vec3(.30, .62, 1.), vec3(.80, .86, .22), smoothstep(.40, .62, vU.x))*.8, vag*.8); o = vec4(c*t, t*.9); }` }), 355); // bokstäverna sitter utanpå: kornen inne i skorstenen går bakom dem
  return { mesh: [bat, skylt], dispose() { bat.geometry.dispose(); bat.material.dispose(); g.dispose(); skylt.material.dispose(); tex.dispose(); } };
}
