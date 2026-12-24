// Fartyget i glas. Kanterna plockas ur modellen (alla veck skarpare än 35 grader) och ritas som tunna band som glimmar mot himlen,
// ytorna som tunna glasskivor som bryter kvällshimlen, spant och däck som svagare linjer, och ventilerna som ringar som tänds när elen når dem.
// Under ytan är skrovet en bubbla av luft: ljusare och mindre blått än havet runt om.
import * as THREE from 'three';
import { shipShell, shipLines, propGeometry, hullSection, DIM } from '../lib/ship.js';
import { rng, clamp } from '../engine/math.js';
import { GLAS } from './glas-ljus.js';
import { SLAG, streck, dold, slinga, detaljer } from './glas-detalj.js';

// unika kanter där två ytor möts i vinkel, eller där en yta tar slut
function veck(g, cosv = .82) {
  const P = g.attributes.position.array, I = g.index.array, pt = g.attributes.part?.array, nv = P.length / 3, id = new Int32Array(nv), H = new Map(); let n = 0;
  for (let i = 0; i < nv; i++) { const k = Math.round((P[i * 3] + 100) * 500) * 4.2e10 + Math.round((P[i * 3 + 1] + 20) * 500) * 5e4 + Math.round((P[i * 3 + 2] + 40) * 500); let v = H.get(k); if (v === undefined) H.set(k, (v = n++)); id[i] = v; }
  const E = new Map(), L = [], fn = [0, 0, 0];
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-9) continue; fn[0] = x / l; fn[1] = y / l; fn[2] = z / l;
    for (let k = 0; k < 3; k++) { const p = I[f + k], q = I[f + (k + 1) % 3], i = id[p], j = id[q]; if (i === j) continue; const key = i < j ? i * 1048576 + j : j * 1048576 + i, e = E.get(key);
      if (e === undefined) { E.set(key, L.length); L.push({ p, q, n: [...fn], m: 1, c: 1 }); } else { const o = L[e]; o.m = Math.min(o.m, o.n[0] * fn[0] + o.n[1] * fn[1] + o.n[2] * fn[2]); if (o.c === 1) for (let d = 0; d < 3; d++) o.n[d] += fn[d]; o.c++; } }
  }
  return L.filter((e) => e.c === 1 || e.m < cosv).map((e) => ({ a: [P[e.p * 3], P[e.p * 3 + 1], P[e.p * 3 + 2]], b: [P[e.q * 3], P[e.q * 3 + 1], P[e.q * 3 + 2]], n: e.n, part: pt ? pt[e.p] : 0, skarp: e.c === 1 || e.m < .5 ? 1 : 0 }));
}

// ta bort trianglar utan yta: deras normal går inte att räkna och de blir svarta prickar
function rensa(g) { const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array, o = []; for (let f = 0; f < I.length; f += 3) { const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3, u = [0, 1, 2].map((d) => P[b + d] - P[a + d]), v = [0, 1, 2].map((d) => P[c + d] - P[a + d]), n = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); if (n < 1e-5) continue; if ([a, b, c].some((i) => !(Math.hypot(N[i], N[i + 1], N[i + 2]) > .1))) continue; o.push(I[f], I[f + 1], I[f + 2]); } g.setIndex(o); return g; }

// linjemodell av en motor: tråg, block, sex cylindrar, turbo. Längs x, mitt i origo, y = 0 är vevaxeln
function motorlinjer(L, H, B, cyl) {
  const u = [], box = (x0, x1, y0, y1, b) => { const c = [[x0, y0, -b], [x1, y0, -b], [x1, y0, b], [x0, y0, b], [x0, y1, -b], [x1, y1, -b], [x1, y1, b], [x0, y1, b]]; for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) u.push([c[i], c[j]]); };
  box(-L / 2, L / 2, -H * .32, 0, B * .42); box(-L / 2 + .15, L / 2 - .15, 0, H * .42, B * .5); const d = (L - .9) / cyl; for (let k = 0; k < cyl; k++) { const x = -L / 2 + .45 + d * (k + .5); box(x - d * .40, x + d * .40, H * .42, H * .68, B * .27); }
  const ring = (x, y, r) => { for (let i = 0; i < 16; i++) { const p = (i / 16) * 6.2832, q = ((i + 1) / 16) * 6.2832; u.push([[x, y + Math.cos(p) * r, Math.sin(p) * r], [x, y + Math.cos(q) * r, Math.sin(q) * r]]); } }; ring(-L / 2 - .25, 0, H * .27); ring(L / 2 + .3, H * .55, H * .16); ring(L / 2 + .75, H * .55, H * .16); return u;
}
export const MOTOR = [ // fyra huvudmotorer akterut vid växlarna, fyra hjälpmotorer för om dem, två pannor
  ...[-8.4, -3.1, 3.1, 8.4].map((z, i) => ({ k: 'me', i, x: -35.5, y: -2.6, z, L: 8.3, H: 4.4, B: 3.0 })), ...[-8.6, -3.2, 3.2, 8.6].map((z, i) => ({ k: 'ae', i, x: -20.6, y: -2.9, z, L: 6.0, H: 3.2, B: 2.3 })), ...[-5.6, 5.6].map((z, i) => ({ k: 'pa', i, x: -28, y: 2.6, z, L: 3.2, H: 3.2, B: 2.4 }))];

// ventiler och fönster på långsidan, efter raderna i docs/SHIP.md: [höjd, x0, x1, steg, halv bredd, halv höjd, rundning]
const P = 2.47, RAD = [[4.1, -72, 61, P, .22, .22, .22, .5], [7.05, -64.6, 42.5, P, .52, .52, .52, 1], [10.1, -63.5, -31, P, .84, .90, .14, 1], [13.8, -62.6, -50.7, P, .92, .92, .14, 1], [13.8, 5.6, 21.3, P, .92, .92, .14, 1], [13.8, 35.1, 49.7, P, .92, .92, .14, 1], [17.4, -62, 49.2, P, .50, .50, .50, 1], [19.9, -62, 49.2, P, .50, .50, .50, 1], [23.35, -62, 49.2, P, .52, .52, .52, 1]];
const PAR = [-47, -42.3, -34.6, -29.9, -27.4, -22.6, -20.1, -15.3, -12.7, -7.9, -5.4, -.5, 1.9, 6.7, 9.3, 14.2, 21.6, 26.4]; // de rektangulära fönstren på h 19,9 sitter två och två
function fonster() {
  const R = rng(77), o = []; for (const [y, x0, x1, st, hx, hy, r, k] of RAD) for (let x = x0; x <= x1 + .01; x += st) for (const s of [1, -1]) { let a = [hx, hy, r]; if (y === 19.9 && PAR.some((p) => Math.abs(p - x) < 1.2)) a = [.95, .82, .06]; o.push([x, y, s * (hullSection(clamp(x, -80, 60), Math.min(y, 12)) + .03), ...a, R(), k]); }
  for (let x = -20; x <= 51; x += 3.5) for (const s of [1, -1]) o.push([x, 26, s * 13.3, 1.66, .92, .05, R(), .8]);                                                                   // salongsdäckets långa band
  for (const p of slinga()) o.push([...p, .085, .085, .085, R(), 3]); return o;                                                                                                       // ljusslingan: små runda lampor, sort 3
}

export class GlasSkepp {
  constructor(ctx, U) {
    this.ctx = ctx; this.U = { ...U, uBr: { value: 1.2 }, uProp: { value: 0 }, uEl: { value: new THREE.Vector4(0, 0, 0, 0) }, uDimma: { value: 1 } }; const u = this.U, shell = (this.shell = rensa(shipShell({ detail: 'full' }))); this.mesh = [];
    // ---- skivorna ----
    const skiva = (del) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: { UNDER: del },
      vertexShader: /* glsl */`in float part; out vec3 vP, vN, vVarm; out vec2 vU; out float vPart; ${GLAS} void main(){ vP = position; vVarm = stromljus(position); vN = normal; vPart = part; vU = uv; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }`,
      fragmentShader: /* glsl */`precision highp float; in vec3 vP, vN, vVarm; in vec2 vU; in float vPart; out vec4 o; ${GLAS} uniform float uDimma;
        void main(){ float un = under(gl_FragCoord.xy);
          #if UNDER == 1
          if(vP.y > .12) discard;
          #else
          if(vP.y < -.12) discard; if(un > .5) discard;
          #endif
          vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float nara = step(0., dot(N, V)); if(nara < .5) N = -N;
          // rutorna i en glasfasad sitter aldrig riktigt lika, och varje ruta buktar en aning. Det är det som gör att man ser att det är glas
          vec2 ru = vU/vec2(vPart < .5 ? 7.41 : 4.94, 2.95), id = floor(ru), fu = fract(ru) - .5; vec3 hp = hash32(id + vPart*31.) - .5; if(vPart < 1.5 && abs(N.y) < .5) N = normalize(N + vec3(N.z*(hp.x*.05 + fu.x*.05), hp.y*.075 + fu.y*.085, N.x*(hp.x*.05 + fu.x*.05))); float nv = max(dot(N, V), .015), f5 = pow(1. - nv, 5.), dack = smoothstep(.55, .9, abs(N.y));
          #if UNDER == 1
          // skrovet är en bubbla av luft i vattnet: ljust upptill, silvrigt i kanten där det rundar av mot kölen, och varmt där bränslet lyser
          float skrov = step(vPart, .5), djup = sat(-vP.y/6.5), kant = pow(1. - nv, 2.4); vec3 varm = vVarm, blek = mix(exp(vP.y*vec3(.150, .085, .060)), vec3(1.), uSida);
          vec3 luft = mix(vec3(.168, .232, .252), vec3(.100, .146, .164), djup)*(.90 + .20*(hp.z + .5)) + vec3(.20, .29, .33)*kant + varm*.085;
          vec3 c = luft*skrov*nara*mix(.42, 1., uSida)*(1. - .5*dack) + (vec3(.030, .085, .125)*(.25 + 1.2*pow(1. - nv, 2.)) + varm*.10)*(1. - skrov*nara)*mix(1., .55, uSida); float a = mix(.05 + .10*kant, mix(.22, .56, uSida), skrov*nara); o = vec4(c*blek, a)*uGlas;
          #else
          float F = .040 + .960*f5; F = 2.*F/(1. + F); F *= mix(1., .34, dack); vec3 R = reflect(-V, N), Rh = normalize(vec3(R.x, .012, R.z)); vec3 env = R.y > .0 ? kvallshimmel(R) : mix(kvallshimmel(Rh)*.55, uVatten, sat(-R.y*2.2));                                         // däcken är matta, de speglar mindre än rutorna
          float plan = smoothstep(.93, .985, abs(N.z)), tj = mix(.055, .030, plan)/max(nv, mix(.05, .17, dack)); vec3 tr = exp(-vec3(1.15, .55, .42)*tj);                                    // ljuset går längre väg genom glaset i kanten: där blir det mörkare och grönblått
          vec3 varm = vVarm; float glim = pow(sat(dot(R, normalize(sSun + vec3(0., .06, 0.)))), 220.), a = 1. - luma(tr)*(1. - F);
          vec3 c = env*F*1.35*(.75 + .5*(hp.z + .5)) + sHorSun*glim*F*9. + varm*(.006 + .30*F*(1. - .85*dack));
          // himlen genom glaset: varje ruta bryter den lite olika, så att horisonten hackar till i skarvarna och ljuset böjer av i bogen
          vec3 rd = -V, r2 = refract(rd, N, 1./1.17); float upp = smoothstep(-.012, .004, rd.y)*nara; if(upp > 0.) c += (kvallshimmel(r2) - kvallshimmel(rd))*(1. - a)*mix(.80, .26, plan)*upp;
          // ett svalt ljus snett bakom kameran speglas i sidans rutor. Varje ruta sitter lite olika, så ljuset bryts upp i skärvor som glider akterut när kameran går förbi
          if(uSida > .01 && nara > .5){ float b = dot(R, normalize(vec3(.055, .075, 1.))); c += vec3(.66, .82, 1.)*uSida*plan*(.95*exp((b - 1.)/2.6e-4) + .10*exp((b - 1.)/4.6e-3))*(.45 + 1.1*fract(hp.x*7.3 + .5)); }
          // varmt kantljus från glöden vid horisonten, där formen rundar av: bogen, skorstenstaket, bryggans vingar
          c += KVALL*2.2*pow(1. - nv, 5.)*pow(sat(dot(normalize(rd.xz), normalize(sSun.xz))), 9.)*(1. - dack)*max(step(1.5, vPart)*step(vPart, 2.5), smoothstep(30., 70., vP.x));
          // den mörkblå randen, infälld i glaset från aktern till stäven, bruten av livbåtsbukten
          float rand_ = smoothstep(11.60, 11.70, vP.y)*(1. - smoothstep(12.12, 12.22, vP.y))*step(abs(N.y), .5)*step(vPart, 1.5)*step(11.9, abs(vP.z) + step(56., vP.x)*12.)*(1. - step(-21.4, vP.x)*step(vP.x, 1.85)); c = mix(c, vec3(.020, .040, .30)*(.8 + 1.6*F) + varm*.05, rand_*mix(.15, .62, nara)); a = mix(a, .62, rand_*nara);
          o = vec4(c, a)*uGlas;
          #endif
          }` });
    const lagg = (geo, mat, ord) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ord; this.mesh.push(m); return m; };
    this.under = lagg(shell, skiva(1), 100); this.over = lagg(shell, skiva(0), 300);
    // ---- kanterna ----
    const S = [], N0 = [0, 0, 0], add = (a, b, n, k, w) => S.push([a, b, n, k, w]);
    for (const e of veck(shell)) { const l = Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]); if (l < .06 || dold(e)) continue; add(e.a, e.b, e.n, e.part, (l < .4 ? .5 : l < 1.4 ? .8 : 1) * (e.skarp ? 1 : .62)); }  // långa och skarpa kanter bär formen, små veck får stå tillbaka
    const sl = shipLines({ steg: 4 }), sp = sl.attributes.position.array, sk = sl.attributes.part.array; for (let i = 0; i < sk.length; i += 2) { const a = [sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]], b = [sp[i * 3 + 3], sp[i * 3 + 4], sp[i * 3 + 5]]; add(a, b, [0, 0, Math.sign(a[2] + b[2]) || 0], 7 + sk[i], sk[i] ? .8 : .55); }
    for (const s of [1, -1]) { let q = null; for (let y = s > 0 ? .2 : 1.9; y < 12.61; y += .62) { let a = 40, b = 95; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (hullSection(m * s, Math.min(y, 12.5)) > 0) a = m; else b = m; } const c = [a * s, y, 0]; if (q) add(q, c, N0, 0, 1.6); q = c; } } // stäven och akterspegeln: skrovets egen siluett, som inte har någon skarp kant i formen
    for (const m of MOTOR) for (const [a, b] of motorlinjer(m.L, m.H, m.B, m.k === 'pa' ? 2 : 6)) add(a.map((v, i) => v + [m.x, m.y, m.z][i]), b.map((v, i) => v + [m.x, m.y, m.z][i]), N0, 9, .9);
    for (const q of streck()) S.push(q);
    const pg = propGeometry(4), pv = veck(pg, .7); DIM.prop.forEach((q, i) => { for (const e of pv) add(e.a.map((v) => v * q.r), e.b.map((v) => v * q.r), N0, 5 + i, .9); });
    const n = S.length, A = new Float32Array(n * 3), B = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 3), R = rng(5); S.forEach(([a, b, nn, k, w], i) => { const l = Math.hypot(...nn) || 1; for (let d = 0; d < 3; d++) { A[i * 3 + d] = a[d]; B[i * 3 + d] = b[d]; N[i * 3 + d] = nn[d] / l; } K[i * 3] = k; K[i * 3 + 1] = w; K[i * 3 + 2] = R(); });
    const g = (this.kg = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, a] of [['iA', A], ['iB', B], ['iN', N], ['iK', K]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = n;
    const kant = (del) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: { UNDER: del },
      vertexShader: /* glsl */`in vec3 iA, iB, iN, iK; out float vS, vH, vA; out vec3 vP, vC; flat out float vK; ${GLAS} uniform float uBr, uProp; uniform vec4 uEl;
        void main(){ vec3 a = iA, b = iB; float k = iK.x; if(k > 4.5 && k < 6.5){ mat2 m = rot2(uProp*(k < 5.5 ? 1. : -1.)); vec3 c = vec3(${DIM.prop[0].x.toFixed(2)}, ${DIM.prop[0].y.toFixed(2)}, ${Math.abs(DIM.prop[0].z).toFixed(2)}*(k < 5.5 ? -1. : 1.)); a.yz = m*a.yz; b.yz = m*b.yz; a += c; b += c; }
          vec4 A = projectionMatrix*viewMatrix*vec4(a, 1.), B = projectionMatrix*viewMatrix*vec4(b, 1.); vK = k; vA = 0.; vS = vH = 0.; vP = a; vC = vec3(0.); if(A.w < .3 || B.w < .3){ gl_Position = vec4(2., 2., 2., 1.); return; }
          vec2 p = A.xy/A.w*uRes*.5, q = B.xy/B.w*uRes*.5, t = q - p; float L = length(t); t = L > 1e-3 ? t/L : vec2(1., 0.); vec4 P = mix(A, B, position.x); vP = mix(a, b, position.x);
          bool matt = abs(k - ${SLAG.ror}.) < .5 || k > ${SLAG.ord}. - .5;                                                                                                        // rör och bokstäver har sin verkliga bredd
          float w0 = (matt ? 1. : .045)*uPix/P.w*iK.y, w = max(w0, uBr); vH = w*.5; vS = position.y*(vH + 1.); P.xy += (vec2(-t.y, t.x)*vS + t*(position.x*2. - 1.)*(matt && k > 14.5 ? vH*.9 : .5))/uRes*2.*P.w; gl_Position = P;
          vec3 V = normalize(cameraPosition - vP), e = normalize(b - a); float vand = dot(iN, V), fram = dot(iN, iN) < .1 ? .8 : mix(mix(.30, .10, uSida), 1., smoothstep(-.12, .22, vand));                                                                               // den bortre sidan ska bara anas
          // en glaskant är en tunn stav: den blänker när vinkeln stämmer med kvällsljuset, annars syns himlen bakom i den, varm mot glöden och kall åt andra hållet
          vec3 h1 = normalize(normalize(sSun + vec3(0., .05, 0.)) + V), h2 = normalize(vec3(.2, 1., .3) + V); float s1 = pow(max(1. - sq(dot(e, h1)), 0.), 90.), s2 = pow(max(1. - sq(dot(e, h2)), 0.), 24.);
          float glod = pow(sat(dot(normalize(V.xz), -normalize(sSun.xz))), 7.)*exp(-max(vP.y, 0.)*.030)*(uLens.z > .5 || vP.y > 0. ? 1. : .3);
          float typ = k > 8.5 ? 1.1 : k > 7.5 ? .55 : k > 6.5 ? .26 : k > 4.5 ? 2.4 : k > 2.5 ? .8 : 1.;
          vC = KALL*(.066 + .10*s2) + KVALL*(.42*glod) + sHorSun*(.75*s1) + stromljus(vP)*.42; float vikt = matt ? 1. : iK.y;
          if(k > 9.5){ typ = 1.; float el = uEl.x;
            if(k < 10.5) { vC = vec3(.70, .90, 1.)*mix(.13, .40, uSida) + stromljus(vP)*.30; vikt = 1.6; }                                                                          // kölen
            else if(k < 11.5) { float sk = .55 + .75*vnoise(vec2(vP.x*.35 + uW*1.3, vP.z*.2 + uW*.4)); vC = (KALL*.42 + KVALL*.5*glod)*sk + stromljus(vP)*.35; vikt = 1.5; }            // vattenlinjen
            else if(k < 12.5) vC = vec3(.55, .62, .66)*.12 + stromljus(vP)*.55;                                                                                                   // tankarna
            else if(k < 13.5) vC = vec3(1.);
            else if(k < 14.5) vC = KALL*.22 + vec3(1., .66, .34)*1.9*uGas;                                                                                                        // mynningarna
            else { vC = GULD*mix(.42, 1.25, smoothstep(.45, .8, el)); fram = smoothstep(.0, .10, vand); } }
          vA = matt ? fram : vikt*typ*min(1., w0/uBr*.55 + .45)*smoothstep(.6, 4.5, L)*fram*(.72 + .5*iK.z); if(k > 9.5 && k < 11.5) vA = vikt*fram*min(1., w0/uBr*.55 + .55); }`,
      fragmentShader: /* glsl */`precision highp float; in float vS, vH, vA; in vec3 vP, vC; flat in float vK; out vec4 o; ${GLAS}
        void main(){ float un = under(gl_FragCoord.xy);
          #if UNDER == 1
          if(vP.y > .05) discard;
          #else
          if(vP.y < -.05 || un > .5) discard;
          #endif
          float m = 1. - smoothstep(vH - .5, vH + .5, abs(vS)), a = 0.; vec3 c = vC*vA*(vK > 12.5 ? 1. : uKall);
          #if UNDER == 1
          vec3 blek = exp(vP.y*vec3(.150, .085, .060)); c *= mix(vec3(1.35, 1.9, 2.2)*blek, vec3(1.35, 1.75, 1.9), uSida)*exp(-length(cameraPosition - vP)*step(0., un)*.0016);
          #else
          if(vK > 12.5 && vK < 13.5){ // blankt glasrör: ljusa kanter, en smal strimma av himlen, och varm gas inuti
            float q = clamp(vS/max(vH, .6), -1., 1.), nz = sqrt(1. - q*q); c = KALL*(.05 + .62*pow(abs(q), 5.)) + KALL*.75*exp(-sq((q + .45)/.13)) + KVALL*1.2*pow(sat(q), 3.) + vec3(1., .56, .22)*(.55*nz*uGas); a = .55; }
          if(vK > 14.5) a = .92;
          #endif
          o = vec4(c*m, a*m*vA); }` });
    this.kantU = lagg(g, kant(1), 110); this.kantO = lagg(g, kant(0), 330);
    // ---- ventilerna ----
    const F = fonster(), W = new Float32Array(F.length * 4), Z = new Float32Array(F.length * 4); F.forEach((f, i) => { W.set([f[0], f[1], f[2], f[6]], i * 4); Z.set([f[3], f[4], f[5], f[7]], i * 4); });
    const fg = (this.fg = new THREE.InstancedBufferGeometry()); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); fg.setAttribute('iW', new THREE.InstancedBufferAttribute(W, 4)); fg.setAttribute('iZ', new THREE.InstancedBufferAttribute(Z, 4)); fg.instanceCount = F.length;
    this.ruta = lagg(fg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */`in vec4 iW, iZ; out vec2 vQ; out vec3 vP; flat out vec4 vZ, vL, vM; ${GLAS} uniform vec4 uEl; uniform float uDimma;
        void main(){ vec3 p = iW.xyz; float d = max(dot(p - cameraPosition, uFw), .5), px = d/uPix, sl = step(2.5, iZ.w); vec2 h = iZ.xy + px*mix(1.6, 5., sl); vQ = position.xy*h; if(sl > .5) p += (uRi*vQ.x + uUp*vQ.y); else p.xy += vQ; vP = p; vZ = vec4(iZ.xyz, px);
          vec3 V = normalize(cameraPosition - iW.xyz); float fram = mix(smoothstep(-.03, .10, V.z*sign(iW.z)), 1., sl);
          float nar = mix(abs(iW.x + 8.)/62. + abs(iW.y - 9.)*.016 + iW.w*.22, .42 + abs(iW.x + 8.)/74., sl), pa = smoothstep(nar, nar + .10, uEl.x*1.75)*step(fract(iW.w*7.31), mix(.86, 2., sl)); // elen når hytterna från riseln och utåt, och slingan sist
          float T = fract(iW.w*13.7), bort = mix(.30, .10, uSida); vL = vec4(mix(vec3(1., .40, .11), vec3(1., .58, .26), T), mix(pa*iZ.w*(.22 + .95*pow(fract(iW.w*29.3), 2.2))*uDimma, pa*1.5*mix(.6, 1., uDimma), sl)*mix(bort, 1., fram)); vM = vec4(fract(iW.w*53.9), fract(iW.w*91.3), mix(bort, 1., fram), sl); gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`,
      fragmentShader: /* glsl */`precision highp float; in vec2 vQ; in vec3 vP; flat in vec4 vZ, vL, vM; out vec4 o; ${GLAS}
        void main(){ if(under(gl_FragCoord.xy) > .5) discard; float r = vZ.z, px = vZ.w; if(vM.w > .5){ float l = length(vQ); o = vec4(mix(vL.rgb, vec3(1., .74, .46), .5)*vL.a*(1.5*(1. - smoothstep(r, r + px*1.1, l)) + .16*exp(-sq(l/(px*2.2)))), 0.); return; }
          vec2 q = abs(vQ) - vZ.xy + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
          // lampan i hytten sitter i taket eller vid sängen: glaset är ljusast kring den och mjuknar av mot karmen
          float ring = (1. - smoothstep(.0, 1.1, abs(d + .035)/px - .25))*min(1., .055/px + .25)*vM.z, mjuk = min(vZ.x, vZ.y)*.42, fyll = smoothstep(-px*.6, max(px*.8, mjuk), -d); vec2 l0 = (vec2(vM.x - .5, .55 - .85*step(.62, vM.y)))*vZ.xy; float ld = length((vQ - l0)/vZ.xy), kr = exp(-ld*ld*1.7), lj = (.30 + 1.55*kr)*(1. - .75*step(.7, vZ.x)*(1. - smoothstep(.03, .03 + px, abs(abs(vQ.x) - vZ.x*.34))));
          vec3 c = KALL*.085*ring*uKall + stromljus(vP)*.25*ring + mix(vL.rgb, vec3(1., .72, .44), .55*kr)*vL.a*fyll*lj*1.25; o = vec4(c, 0.); }` }), 340);
    this.det = detaljer(ctx, u); this.mesh.push(...this.det.mesh);
  }
  dispose() { this.det.dispose(); this.shell.dispose(); this.kg.dispose(); this.fg.dispose(); this.mesh.forEach((m) => m.material.dispose()); }
}
