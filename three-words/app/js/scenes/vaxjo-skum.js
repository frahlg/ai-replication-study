// Skummet i "vaxjo": kransen längs glaset, flaken, kölvattnet och bubblorna. Bubblorna är packade klot i alla storlekar,
// de stora först och de små i mellanrummen, som i riktigt skum. Ytan är en karta över tjockleken, i meter.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth, TAU } from '../engine/math.js';
import { G, HUVUD, RUM, OLET, SOL, V } from './vaxjo-ljus.js';

// rutten över ölet, från Stockholm till Finland. Som på en karta: Stockholm till vänster, Finland långt bort till höger
export const RUTT = { a: [-0.0140, 0.0200], b: [0.0070, 0.0095], c: [0.0258, -0.0140] };
export const ruttP = (u) => { const v = 1 - u, { a, b, c } = RUTT; return [v * v * a[0] + 2 * v * u * b[0] + u * u * c[0], v * v * a[1] + 2 * v * u * b[1] + u * u * c[1]]; };
export const ruttD = (u) => { const v = 1 - u, { a, b, c } = RUTT, x = 2 * v * (b[0] - a[0]) + 2 * u * (c[0] - b[0]), z = 2 * v * (b[1] - a[1]) + 2 * u * (c[1] - b[1]), l = Math.hypot(x, z); return [x / l, z / l]; };
// båglängden: jämn fart längs kurvan
const NB = 200, BAG = (() => { const s = [0]; let p = ruttP(0); for (let i = 1; i <= NB; i++) { const q = ruttP(i / NB); s.push(s[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; } return s; })();
export const RL = BAG[NB];
export const ruttU = (s) => { const t = s * RL; if (t <= 0) return t / RL; if (t >= RL) return 1 + (t - RL) / RL; let i = 0; while (BAG[i + 1] < t) i++; return (i + (t - BAG[i]) / (BAG[i + 1] - BAG[i])) / NB; };

// ---------- brus i JS ----------
const hh = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j); return lerp(lerp(hh(i, j), hh(i + 1, j), u), lerp(hh(i, j + 1), hh(i + 1, j + 1), u), v); };
const fb = (x, y, o = 4) => { let a = 0.5, s = 0; for (let k = 0; k < o; k++) { s += a * vn(x, y); x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; a *= 0.5; } return s; };

// skummets kant: hur långt innanför kanten punkten ligger, i meter (negativt utanför), och hur tjockt det får bli
const RI0 = G.RI; const FLAK = [[-0.0165, -0.0205, 0.0058, 0.0036, 0.4], [0.0262, 0.0130, 0.0036, 0.0026, -0.7], [0.0020, -0.0262, 0.0042, 0.0022, 0.1], [0.0120, -0.0190, 0.0022, 0.0015, 0.5], [-0.0245, -0.0085, 0.0032, 0.0024, 0.9], [0.0010, -0.0135, 0.0019, 0.0013, 0.2], [0.0075, 0.0265, 0.0034, 0.0020, -0.2], [0.0215, -0.0015, 0.0015, 0.0011, 0.8]];
export const OFLAK = [-0.0098, 0.0058]; // flaket som ön kommer upp genom
const flak = (x, z, [cx, cz, a, b, v]) => { const dx = x - cx, dz = z - cz, c = Math.cos(v), s = Math.sin(v), u = (dx * c + dz * s) / a, w = (-dx * s + dz * c) / b; return (1 - Math.hypot(u, w)) * Math.min(a, b); };
export function kant(x, z) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x), g = (a, w) => { let d = th - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.exp(-(d * d) / (w * w)); };
  const nz = fb(x * 330 + 40, z * 330 + 40, 5) - 0.47, nf = fb(x * 1300 + 9, z * 1300 + 3, 3) - 0.44;
  // kransen, med en udde vid Stockholm (nära till vänster) och en vid Finland (långt bort till höger)
  const bred = 0.0036 + 0.0013 * Math.sin(2 * th + 0.6) + 0.0009 * Math.sin(5 * th + 2.1) + 0.0118 * g(2.60, 0.27) + 0.0040 * g(2.15, 0.35) + 0.0074 * g(-0.42, 0.20) + 0.0022 * g(-2.2, 0.4);
  let f = bred - (RI0 - r); f += nz * 0.0060 + nf * 0.0012; let h = 0.0013 + 0.0006 * smooth((f - 0.001) / 0.004) + nz * 0.0016 + 0.0016 * Math.exp(-(RI0 - r) / 0.0016);
  let b = -1; for (const k of FLAK) b = Math.max(b, flak(x, z, k)); b += nz * 0.0046 + nf * 0.0011; if (b > f) { f = b; h = 0.0009 + nz * 0.0012; }
  return [f, Math.max(0.0005, h)];
}
const tjock = (f, h, w = 0.0013) => { const u = clamp(f / w); return h * Math.sqrt(1 - (1 - u) * (1 - u)); };
export const skumH = (x, z) => { const [f, h] = kant(x, z); return f > 0 ? tjock(f, h) : 0; };
const oflak = (x, z) => { const f = flak(x, z, [OFLAK[0], OFLAK[1], 0.0098, 0.0076, 0.35]) + (fb(x * 420 + 7, z * 420 + 70, 5) - 0.47) * 0.0070 + (fb(x * 1300, z * 1300, 2) - 0.37) * 0.0012; return f > 0 ? tjock(f, 0.0011 + (fb(x * 600, z * 600, 3) - 0.44) * 0.0016) : 0; };
const KARTA = { N: 0, a: null, b: null };                       // samma karta i minnet, för att lägga ut bubblorna
export function skumKarta(N) {
  const d = new Uint16Array(N * N * 4), F = THREE.DataUtils.toHalfFloat, c = (2 * G.SR) / N, A = new Float32Array(N * N), B = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -G.SR + (i + 0.5) * c, z = -G.SR + (j + 0.5) * c, k = j * N + i, o = k * 4; d[o + 3] = 15360; if (Math.hypot(x, z) > G.SR * 1.02) { d[o] = F((A[k] = 0.003)); continue; } d[o] = F((A[k] = skumH(x, z))); if (Math.hypot(x - OFLAK[0], z - OFLAK[1]) < 0.0155) d[o + 1] = F((B[k] = oflak(x, z))); d[o + 2] = F(fb(x * 230 + 31, z * 230 + 17, 4)); }
  Object.assign(KARTA, { N, a: A, b: B }); const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const las = (A, x, z) => { const { N } = KARTA, i = clamp(Math.floor(((x + G.SR) / (2 * G.SR)) * N), 0, N - 1), j = clamp(Math.floor(((z + G.SR) / (2 * G.SR)) * N), 0, N - 1); return A[j * N + i]; };

// ---------- bubblor packade på en sömlös ruta, 14 mm. rg: normal, b: höjd, a: bubblans storlek ----------
export const RUTA = 0.014;
export function bubbelTex(N) {
  const R = rng(41), LL = RUTA, M = 28, cel = LL / M, grid = Array.from({ length: M * M }, () => []), alla = [], runt = (d) => d - LL * Math.round(d / LL);
  for (const [antal, lo, hi, tat] of [[30, 0.00072, 0.00105, 0.9], [130, 0.00042, 0.0007, 0.86], [900, 0.00022, 0.0004, 0.84], [5200, 0.00011, 0.00021, 0.82], [15000, 0.00006, 0.0001, 0.8]]) for (let i = 0, f = 0; i < antal && f < antal * 5; f++) {
    const x = R() * LL, z = R() * LL, r = lo + (hi - lo) * R() * R(), n = Math.ceil((r + 0.00105) / cel), ci = Math.floor(x / cel), cj = Math.floor(z / cel); let ok = true;
    for (let a = -n; a <= n && ok; a++) for (let b = -n; b <= n && ok; b++) for (const q of grid[((cj + b + M * 4) % M) * M + ((ci + a + M * 4) % M)]) { const s = (q[2] + r) * tat; if (runt(q[0] - x) ** 2 + runt(q[1] - z) ** 2 < s * s) { ok = false; break; } }
    if (!ok) continue; const q = [x, z, r]; grid[cj * M + ci].push(q); alla.push(q); i++;
  }
  const d = new Uint8Array(N * N * 4), H = new Float32Array(N * N).fill(-1), k = N / LL; for (let i = 0; i < N * N; i++) { d[i * 4] = d[i * 4 + 1] = 128; }
  for (const [x, z, r] of alla) { const zc = -0.42 * r, i0 = Math.floor((x - r) * k), i1 = Math.ceil((x + r) * k), j0 = Math.floor((z - r) * k), j1 = Math.ceil((z + r) * k); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + 0.5) / k - x, dz = (j + 0.5) / k - z, q = r * r - dx * dx - dz * dz; if (q <= 0) continue; const h = Math.sqrt(q) + zc, o = ((j + N) % N) * N + ((i + N) % N); if (h <= H[o]) continue; H[o] = h; d[o * 4] = 128 + Math.round((dx / r) * 126); d[o * 4 + 1] = 128 + Math.round((dz / r) * 126); d[o * 4 + 2] = clamp(h / 0.0006 * 255, 0, 255); d[o * 4 + 3] = clamp(Math.sqrt(r / 0.00105) * 255, 0, 255); } }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// ljuset på små saker i glaset: strålkastaren med skugga, scenens två färger, ölets återsken och lyktorna
export const LJUSA = /* glsl */`
uniform sampler2DShadow uSkug; uniform mat4 uSkM; uniform float uSkOn, uSkB;
float skugg(vec3 p, vec3 n){ if(uSkOn < .01) return 1.; vec3 q = (uSkM*vec4(p + n*.00022, 1.)).xyz; if(any(lessThan(q, vec3(0.))) || any(greaterThan(q, vec3(1.)))) return 1.; float s = 0.; const vec2 o[5] = vec2[5](vec2(0.), vec2(.9, .3), vec2(-.3, .9), vec2(-.9, -.3), vec2(.3, -.9)); for(int i = 0; i < 5; i++) s += texture(uSkug, vec3(q.xy + o[i]*.0022, q.z)); return mix(1., s*.2, uSkOn); }
vec3 omgiv(vec3 n){ return ORA*(.030 + .125*sq(sat(dot(n, vec3(-.88, .12, -.46))*.55 + .45)))*uRu + BLA*(.030 + .135*sq(sat(dot(n, vec3(.28, .14, -.95))*.55 + .45)))*uRu + uE*uSp*vec3(.020, .018, .016)*(1. + .6*n.y); }
vec3 lyktljus(vec3 p, vec3 n, float w){ vec3 c = vec3(0.); for(int i = 0; i < 3; i++){ vec3 v = uLa[i].xyz - p; float q = dot(v, v); c += vec3(1., .47, .145)*uLa[i].w*sat((dot(v, n)/sqrt(q) + w)/(1. + w))/(q + 5e-6); } return c; }
vec3 belystS(vec3 p, vec3 n, float w, vec3 s){ vec3 c = uE*uSp*s*sat((dot(n, L) + w)/(1. + w)); c += omgiv(n) + vec3(.62, .25, .035)*uE.r*uSp*.11*sat(.55 - .6*n.y)*exp(-max(p.y, 0.)/.006); return c + lyktljus(p, n, w); }
vec3 belyst(vec3 p, vec3 n, float w){ return belystS(p, n, w, vec3(skugg(p, n))); }
// skum sprider ljuset i sidled: en smal skugga fylls varmt från sidorna. Åtta prov över ett par millimeter
vec3 belystM(vec3 p, vec3 n, float w){ float s = skugg(p, n), b = 0.; if(uSkB < .5 || uSkOn < .01) return belystS(p, n, w, vec3(s)); vec3 q = (uSkM*vec4(p + L*.0008, 1.)).xyz; for(int i = 0; i < 8; i++){ float a = float(i)*2.39996 + .5; vec2 k = vec2(cos(a), sin(a))*.0020*sqrt((float(i) + .5)/8.); b += texture(uSkug, q + uSkM[0].xyz*k.x + uSkM[2].xyz*k.y); } return belystS(p, n, w, s + (mix(1., b*.125, uSkOn) - s)*vec3(.35, .28, .20)); }
`;
export const BUBBEL = /* glsl */`uniform sampler2D uBt; const float BT = 1./${RUTA.toFixed(4)};
// två vridna lager av samma ruta, så att ingen upprepning syns. fin: 0 grovt, 1 fint skum
vec4 bub(vec2 q, float fin, out mat2 R){ float m = texture(uBr, q*19.).r; float a = m > .5 ? .7 : 2.3; R = rot2(a); float s = fin > .5 ? 2.1 : 1.; vec4 t = texture(uBt, R*q*BT*s + (m > .5 ? .31 : .77)); return vec4(t.rg*2.004 - 1.004, t.b/s, t.a/sqrt(s)); }
vec4 bubL(vec2 q, float fin, float l){ float m = textureLod(uBr, q*19., 0.).r; mat2 R = rot2(m > .5 ? .7 : 2.3); float s = fin > .5 ? 2.1 : 1.; vec4 t = textureLod(uBt, R*q*BT*s + (m > .5 ? .31 : .77), l); return vec4(t.rg*2.004 - 1.004, t.b/s, t.a/sqrt(s)); }
`;
const FRAG = /* glsl */`${HUVUD}${RUM}${OLET}${LJUSA}${BUBBEL}
in vec3 vW; in float vH; out vec4 o; uniform float uKr;
void main(){ vec2 q = vW.xz; float e = 1.3e-4, h = vH; vec2 g; if(uKr > .5){ vec3 n0 = normalize(cross(dFdy(vW), dFdx(vW))); if(n0.y < 0.) n0 = -n0; g = -n0.xz/max(n0.y, .25); } else { h = max(skumF(q, 0.), uHuv > 0. ? hatt(q, textureLod(uSk, q/(2.*SR) + .5, 0.).b) : 0.); if(uHuv > 0.) g = vec2(skumT(q + vec2(e, 0.), 0.) - skumT(q - vec2(e, 0.), 0.), skumT(q + vec2(0., e), 0.) - skumT(q - vec2(0., e), 0.))/(2.*e); else g = vec2(skumF(q + vec2(e, 0.), 0.) - skumF(q - vec2(e, 0.), 0.), skumF(q + vec2(0., e), 0.) - skumF(q - vec2(0., e), 0.))/(2.*e); g *= min(1., 2.2/max(length(g), 1e-3)); }
  vec3 V = normalize(vW - cameraPosition), n = normalize(vec3(-g.x, 1., -g.y)), w = pow(abs(n), vec3(3.)); w /= w.x + w.y + w.z; mat2 R; vec4 b = bub(q, 0., R); vec3 nf = vec3(transpose(R)*b.xy, 0.).xzy*w.y; float hz = b.z*w.y, st = b.a*w.y; if(w.x > .08){ vec4 t = bub(vW.yz + 3.1, 0., R); vec2 k = transpose(R)*t.xy; nf += vec3(0., k.x, k.y)*w.x; hz += t.z*w.x; st += t.a*w.x; } if(w.z > .08){ vec4 t = bub(vW.xy + 7.7, 0., R); vec2 k = transpose(R)*t.xy; nf += vec3(k.x, k.y, 0.)*w.z; hz += t.z*w.z; st += t.a*w.z; }
  if(h < .00012 + .00022*(1. - hz*2.)) discard; nf = normalize(n + nf*.95); float sto = st*st, kn = sat(1. - length(nf - n));
  vec3 dif = belystM(vW, normalize(mix(n, nf, .5)), .5); float tj = smoothstep(.0002, .0014, h); vec3 alb = mix(vec3(.86, .50, .17), vec3(.95, .87, .72), tj*smoothstep(.02, .30, hz)); alb *= mix(1., .72, smoothstep(.2, .7, sto)*kn);
  vec3 c = alb*dif*.88; float F = .03 + .97*pow(1. - sat(-dot(V, nf)), 5.); vec3 r = reflect(V, nf); float sh = skugg(vW, n), px = fwidth(q.x) + fwidth(q.y), sk = mix(190., 24., sat(px/(.0006*sto + .00006))); c += uE*uSp*sh*pow(sat(dot(r, L)), sk)*(sk + 8.)*.008*(.25 + sto);
  c += (ORA*pow(sat(dot(r, normalize(vec3(-.86, .16, -.48)))), 9.)*.9 + BLA*pow(sat(dot(r, normalize(vec3(.30, .16, -.94)))), 9.)*1.1)*uRu*F; o = vec4(dimpa(c, 1./gl_FragCoord.w), 1.); }`;

export function skumMat(U, krage, hatt) {
  const u = { ...U, uKr: V(krage ? 1 : 0) }; return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.DoubleSide, defines: krage ? { KRAGE: 1 } : hatt ? { HATT: 1 } : {}, vertexShader: /* glsl */`${HUVUD}${RUM}${OLET}${BUBBEL} out vec3 vW; out float vH; void main(){ vec3 p = position; float h;
    #ifdef KRAGE
      float d = p.x, a = p.y; vec2 dir = vec2(cos(a), sin(a)); float R = uOR*(1. + .10*sin(a*3. + 1.) + .06*sin(a*7.)), oppen = smoothstep(.10, .30, abs(a - 1.36)); p.xz = uO.xy + dir*(R + d)*vec2(1., .74); float nn = textureLod(uBr, p.xz*23., 0.).g; float w = .0015*(.6 + .8*nn); h = uO.z*oppen*.0010*(.30 + 1.1*nn)*sqrt(max(0., 1. - sq(d/w)));
      if(length(p.xz) > Ri(0.) - .0008) h = 0.;
    #elif defined(HATT)
      h = hatt(p.xz, textureLod(uSk, p.xz/(2.*SR) + .5, 0.).b);
    #else
      h = max(skumF(p.xz, 0.), hatt(p.xz, textureLod(uSk, p.xz/(2.*SR) + .5, 0.).b));
    #endif
      vec4 b = bubL(p.xz, 0., 2.); p.y = h > 5e-5 ? h + (b.z - .25)*.00040*smoothstep(0., .0006, h) : -.0005; float r = length(p.xz); vH = h; vW = p; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`, fragmentShader: FRAG });
}
// rutnät över glaset, bara där det finns skum
export function skumMesh(U, N) {
  const c = (2 * G.SR) / N, id = new Int32Array((N + 1) * (N + 1)).fill(-1), P = [], I = [], bra = (i, j) => { const x = -G.SR + i * c, z = -G.SR + j * c; if (Math.hypot(x, z) > G.RI - 0.0001) return false; return kant(x, z)[0] > -c * 1.5 || Math.hypot(x - OFLAK[0], z - OFLAK[1]) < 0.0145; }, B = new Uint8Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) B[j * (N + 1) + i] = bra(i, j) ? 1 : 0;
  const v = (i, j) => { const k = j * (N + 1) + i; if (id[k] < 0) { id[k] = P.length / 3; P.push(-G.SR + i * c, 0, -G.SR + j * c); } return id[k]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; if (B[k] && B[k + 1] && B[k + N + 1] && B[k + N + 2]) { const a = v(i, j), b = v(i + 1, j), d = v(i, j + 1), e = v(i + 1, j + 1); I.push(a, d, b, b, d, e); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); const m = new THREE.Mesh(g, skumMat(U, false)); m.frustumCulled = false; return m;
}
// skumhatten: täcker hela ytan i vidbilden och sjunker undan när kameran kommer
export function hattMesh(U, N) {
  const P = [], I = [], A = Math.round(N * 1.6); for (let j = 0; j <= N; j++) for (let i = 0; i < A; i++) { const r = (j / N) * (G.RI + 0.0002), a = (i / A) * TAU; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } for (let j = 0; j < N; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + ((i + 1) % A), c = a + A, d = b + A; I.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); const m = new THREE.Mesh(g, skumMat(U, false, true)); m.frustumCulled = false; return m;
}
export function krageMesh(U, q) {
  const A = q ? 420 : 200, D = q ? 34 : 16, P = [], I = []; for (let j = 0; j <= D; j++) for (let i = 0; i <= A; i++) P.push((j / D - 0.5) * 0.0062, (i / A) * TAU, 0); for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); const m = new THREE.Mesh(g, skumMat(U, true)); m.frustumCulled = false; return m;
}

// ---------- skummets översta lager: packade klot i alla storlekar, ett litet klot per bubbla. iP: läge och radie, iD: sort (0 fast, 2 kring ön, 3 på öns flak), vinkel, slump, slump ----------
export function skumKlot(U, k, y) {
  const R = rng(23), P = [], D = [], cel = 0.0007, M = Math.ceil((2 * G.SR) / cel), grid = Array.from({ length: M * M }, () => null), S = G.SR;
  for (const [antal, lo, hi, tat, tunn] of [[26, 0.0008, 0.0012, 0.92], [190, 0.00048, 0.0008, 0.88], [1500, 0.00028, 0.00048, 0.85], [3200, 0.00016, 0.00030, 0.80, 0.0008], [6200, 0.00017, 0.00028, 0.84], [4200, 0.00011, 0.00018, 0.76, 0.0007], [11500, 0.00011, 0.00017, 0.84]]) for (let i = 0, f = 0; i < antal * k && f < antal * k * 14; f++) {
    const an = R() * TAU, q = Math.sqrt(R()) * (G.RI - 0.0003), x = Math.cos(an) * q, z = Math.sin(an) * q, ha = las(KARTA.a, x, z), hb = las(KARTA.b, x, z), h = Math.max(ha, hb); if (h < 0.00008 || (tunn && h > tunn)) continue; const r = lo + (hi - lo) * R() * R(); if (r > 0.00030 + h * 0.55 && R() > 0.12) continue; if (G.RI - q < r * 0.8) continue;
    const n = Math.ceil((r + hi * 1.5) / cel), ci = Math.floor((x + S) / cel), cj = Math.floor((z + S) / cel); let ok = true; const m = Math.min(3, n); for (let a = -m; a <= m && ok; a++) for (let b = -m; b <= m && ok; b++) { const l = grid[clamp(cj + b, 0, M - 1) * M + clamp(ci + a, 0, M - 1)]; if (l) for (const o of l) { const s = (o[2] + r) * tat; if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < s * s) { ok = false; break; } } }
    if (!ok) continue; const o = [x, z, r], c = cj * M + ci; (grid[c] ??= []).push(o); P.push(x, Math.max(h - r * 0.30, 0), z, r); D.push(hb > ha ? 3 : 0, 0, R(), R()); i++; }
  for (let i = 0; i < 4600 * k; i++) { const u = (R() * 2 - 1) * (R() < 0.12 ? 1.5 : 1.12); P.push((i * 0.61803) % 1 * TAU, u, 0, Math.exp(lerp(Math.log(0.00012), Math.log(0.00060), R() * R() * R()))); D.push(2, 0, R(), R()); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = P.length / 4; g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(new Float32Array(D), 4));
  const me = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, uDj: y.uDj, uDjVP: y.uDjVP }, vertexShader: /* glsl */`${HUVUD}${RUM}${OLET} in vec4 iP, iD; out vec3 vC, vX, vY, vZ; out vec2 vQ; out float vR, vV; flat out vec2 vS;
    void main(){ vec3 c = iP.xyz; float r = iP.w; if(iD.x > 1.5 && iD.x < 2.5){ float a = iP.x, R = uOR*(1. + .10*sin(a*3. + 1.) + .06*sin(a*7.)), u = iP.y, nn = textureLod(uBr, (uO.xy + vec2(cos(a), sin(a)*.74)*(R + u*.0014))*23., 0.).g, d = u*.0015*(.6 + .8*nn); c = vec3(uO.x + cos(a)*(R + d), 0., uO.y + sin(a)*(R + d)*.74); c.y = uO.z*.0011*(.35 + 1.1*nn)*sqrt(max(0., 1. - u*u)) + r*.12; r *= uO.z*smoothstep(.10, .24, abs(a - 1.36)); if(length(c.xz) > Ri(0.) - r) r = 0.; }
      if(iD.x > 2.5){ vec2 v = c.xz - uO.xy; float t = 1. - uO.w; c.xz += v*t*.9; c.y *= uO.w; r *= uO.w*smoothstep(0., .2, uO.w); } if(iD.x < .5) { float d = length((c.xz - uO.xy)/vec2(1., .74)); r *= mix(1., smoothstep(uOR - .0022, uOR - .0006, d), uO.z); }
      vS = iD.zw; vC = c; vR = r; vZ = normalize(cameraPosition - c); vX = normalize(cross(vec3(0., 1., 0.), vZ)); vY = cross(vZ, vX); vQ = position.xy*1.02; vec4 v = viewMatrix*vec4(c, 1.); vV = v.z; v.xy += vQ*r; v.z += r; gl_Position = r < 1e-6 ? vec4(2., 2., 2., 1.) : projectionMatrix*v; }`, fragmentShader: /* glsl */`${HUVUD}${RUM}${OLET}${LJUSA}${BUBBEL} in vec3 vC, vX, vY, vZ; in vec2 vQ; in float vR, vV; flat in vec2 vS; out vec4 o; uniform mat4 projectionMatrix, uDjVP; uniform sampler2D uDj;
    void main(){ float q2 = dot(vQ, vQ); if(q2 > 1.) discard; float nz = sqrt(1. - q2), z = vV + nz*vR; gl_FragDepth = ((projectionMatrix[2][2]*z + projectionMatrix[3][2])/-z)*.5 + .5; vec3 X = normalize(vX), Y = normalize(vY), Z = normalize(vZ), n = X*vQ.x + Y*vQ.y + Z*nz, W = vC + n*vR; if(W.y < -.00004) discard;
      float stor = smoothstep(.00016, .00055, vR), spr = smoothstep(-.55, .50, n.y*.8 + nz*.5 - .25), kant = 1. - nz; vec3 dif = belystM(W, normalize(vec3(0., .75, 0.) + n), .55);
      // väggen är ljusast i kanten. En stor bubbla är klar i mitten, och där syns våtare skum under
      vec3 alb = mix(vec3(.84, .47, .15), vec3(.97, .895, .755), spr)*(.90 + .16*vS.x); if(stor > .02){ vec3 g = normalize(-Z - n*.18); float t = (W.y - (vC.y - vR*.35))/max(-g.y, .12); vec2 u = (W + g*min(t, vR*2.6)).xz; mat2 R; vec4 b = bub(u*1.3, 0., R); vec3 in1 = mix(vec3(.52, .25, .06), vec3(.93, .80, .58), smoothstep(.04, .34, b.z)); alb = mix(alb, mix(in1, vec3(1.04, .98, .86), smoothstep(.24, .92, kant)), stor*.92); } vec3 c = alb*dif*.90;
      // en ensam bubbla vid kanten är klar: ölet syns igenom, och bara väggen lyser
      float ens = 1. - smoothstep(.00020, .00058, vC.y + vR*.3 + (vS.y - .5)*.00016); if(ens > .01){ vec4 sp = uDjVP*vec4(W.x - n.x*vR*.8, 0., W.z - n.z*vR*.8, 1.), sd = texture(uDj, sp.xy/sp.w*.5 + .5); float rand = smoothstep(.26, .94, kant); c = mix(c, sd.rgb/max(sd.a, .002)*mix(.92, .55, rand) + dif*vec3(.96, .86, .68)*(.10 + .66*rand), ens*.88); }
      vec3 V = -Z, r = reflect(V, n), r2 = reflect(V, normalize(vec3(-n.x, n.y, -n.z)*.9 + Z*.35)); float px = fwidth(vQ.x) + fwidth(vQ.y), sk = mix(520., 14., sat(px*1.1)), F = .03 + .97*pow(kant, 4.), sh = skugg(W, n); c += uE*uSp*sh*(min(pow(sat(dot(r, L)), sk)*(sk + 8.)*.020, 5.)*mix(.35, 1., stor) + pow(sat(dot(r2, L)), 22.)*.30*stor);
      c += (ORA*pow(sat(dot(r, normalize(vec3(-.86, .16, -.48)))), 7.)*1.1 + BLA*pow(sat(dot(r, normalize(vec3(.30, .16, -.94)))), 7.)*1.3)*uRu*F; o = vec4(dimpa(c, -vV), 1.); }` })); me.frustumCulled = false; return me;
}

// ---------- fria bubblor: kupor på ytan. iP: läge och radie, iD: sort (0 kant, 1 kölvatten, 2 kring ön), rutt-läge eller vinkel, slump, slump ----------
export function bubblor(U, k) {
  const R = rng(9), P = [], D = [], lagg = (x, y, z, r, s, a) => { P.push(x, y, z, r); D.push(s, a, R(), R()); }; const antal = Math.round(9000 * k); let f = 0;
  while (P.length / 4 < antal && f++ < antal * 40) { const a = R() * TAU, q = Math.sqrt(R()) * (G.RI - 0.0012), x = Math.cos(a) * q, z = Math.sin(a) * q, [e, h] = kant(x, z); if (e < -0.0016 || e > 0.0011) continue; const ut = e < 0, p = ut ? Math.exp(e / 0.00045) : 0.35; if (R() > p) continue; const r = Math.exp(lerp(Math.log(0.00010), Math.log(ut ? 0.00052 : 0.00062), R() * R())); lagg(x, ut ? 0 : tjock(e, h) - r * 0.35, z, r, 0, 0); }
  for (let i = 0; i < 260 * k; i++) { const a = R() * TAU, q = G.RI - 0.0016 - R() * 0.0035, x = Math.cos(a) * q, z = Math.sin(a) * q, [e, h] = kant(x, z); if (e < 0.0004) continue; const r = 0.0005 + 0.0011 * R() * R(); lagg(x, tjock(e, h) - r * 0.4, z, r, 0, 0); }
  for (let i = 0; i < 1500 * k; i++) { const s = R(), b = (R() + R() + R() - 1.5) / 1.5; lagg(s, b, 0, Math.exp(lerp(Math.log(0.00007), Math.log(0.00030), R() * R() * R())), 1, s); }
  for (let i = 0; i < 700 * k; i++) { const a = R() * TAU, d = (R() + R() - 1) * 0.0024; lagg(a, d, 0, Math.exp(lerp(Math.log(0.00010), Math.log(0.00034), R() * R())), 2, a); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = P.length / 4; g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(new Float32Array(D), 4));
  const u = { ...U, uRt: V([...RUTT.a, ...RUTT.b, ...RUTT.c]), uKv: V(new THREE.Vector4(0, 0, 0, 0)) };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: /* glsl */`${HUVUD}${RUM}${OLET}${KOLV} in vec4 iP, iD; out vec3 vC, vP; out float vR; flat out float vS;
    void main(){ vec3 c = iP.xyz; float r = iP.w; vS = iD.z; if(iD.x > .5 && iD.x < 1.5){ float s = iP.x; vec3 k = kolv(s, iP.y); c = vec3(k.x, 0., k.y); r *= k.z*smoothstep(0., .02, uKv.x - s)*step(iD.w, 1. - .80*sat((uKv.x - s)*1.5)); }
      if(iD.x > 1.5){ float a = iP.x, R = uOR*(1. + .10*sin(a*3. + 1.) + .06*sin(a*7.)) + iP.y; c = vec3(uO.x + cos(a)*R, .0002, uO.y + sin(a)*R*.74); r *= uO.z; if(length(c.xz) > Ri(0.) - .0012) r = 0.; }
      if(iD.x < .5){ float d = length((c.xz - uO.xy)/vec2(1., .74)); r *= mix(1., smoothstep(uOR - .001, uOR + .0006, d), uO.z); }
      vC = c; vR = r; vec3 z = normalize(cameraPosition - c), x = normalize(cross(vec3(0., 1., 0.), z)), y = cross(z, x); vP = c + (x*position.x + y*position.y)*r*1.12 + z*r*.6; gl_Position = r < 1e-5 ? vec4(2., 2., 2., 1.) : projectionMatrix*viewMatrix*vec4(vP, 1.); }`,
  fragmentShader: /* glsl */`${HUVUD}${RUM}${OLET}${LJUSA} in vec3 vC, vP; in float vR; flat in float vS; out vec4 o; uniform mat4 projectionMatrix;
    void main(){ vec3 V = normalize(vP - cameraPosition), m = cameraPosition - vC; float b = dot(m, V), c0 = dot(m, m) - vR*vR, D = b*b - c0; if(D < 0.) discard; D = sqrt(D); vec3 p1 = m + V*(-b - D), n1 = p1/vR, p2 = m + V*(-b + D), n2 = -p2/vR; if(p1.y < -vR*.1) discard; float c1 = sat(-dot(V, n1)); vec3 W = vC + p1; float sh = skugg(W, n1);
      float px = fwidth(vP.x) + fwidth(vP.y) + fwidth(vP.z), lit = smoothstep(.00004, .00013, vR)*(1. - .8*smoothstep(.45, 1.1, px/vR)); vec3 r1 = reflect(V, n1), r2 = reflect(V, n2); float F = .022 + .978*pow(1. - c1, 4.2), sk = mix(420., 30., sat(px/vR*1.3)); vec3 S = uE*uSp*sh;
      vec3 c = S*(pow(sat(dot(r1, L)), sk)*(sk + 8.)*.030 + pow(sat(dot(r2, L)), 40.)*.55) + (ORA*pow(sat(dot(r1, normalize(vec3(-.86, .16, -.48)))), 12.)*1.2 + BLA*pow(sat(dot(r1, normalize(vec3(.30, .16, -.94)))), 12.)*1.5)*uRu*(F*3. + .08);
      vec3 di = belyst(W, n1, .5); float ring = pow(1. - c1, 2.6), fot = smoothstep(.45, .02, n1.y)*smoothstep(-.1, .1, n1.y); vec3 vit = di*vec3(.95, .86, .70); float a = mix(.56, sat(F*.9 + ring*.62 + fot*.40 + .07), lit); c += vit*mix(.56, ring*.56 + fot*.38 + .05, lit); c += lyktljus(W, r1, 0.)*.02*F; o = vec4(dimpa(c, 1./gl_FragCoord.w), a); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 5; return me;
}
// kölvattnet: ett band av bubblor från Stockholm till fartyget. uKv: hur långt hon kommit, bandets svängning, fas, styrka
export const KOLV = /* glsl */`uniform vec2 uRt[3]; uniform vec4 uKv; vec2 rutt(float u){ float v = 1. - u; return v*v*uRt[0] + 2.*v*u*uRt[1] + u*u*uRt[2]; } vec2 ruttT(float u){ return normalize(2.*(1. - u)*(uRt[1] - uRt[0]) + 2.*u*(uRt[2] - uRt[1])); }
// s 0..1 längs rutten, b -1..1 tvärs. Ger läget och hur stor bubblan är där
vec3 kolv(float s, float b){ vec2 p = rutt(s), t = ruttT(s); float al = max(uKv.x - s, 0.), w = .00052 + .0023*pow(al, .6), k = s/max(uKv.x, .02), sv = uKv.y*sin(PI*sat(k))*sin(uKv.z) + uKv.y*.35*sin(TAU*sat(k))*sin(uKv.z*1.9 + 1.); return vec3(p + vec2(-t.y, t.x)*(b*w + sv), smoothstep(-.005, .01, uKv.x - s)); }
`;
export { SOL };
