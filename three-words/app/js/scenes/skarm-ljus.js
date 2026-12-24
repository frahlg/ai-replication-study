// Riktigt ljus i ett litet rum. När scenen laddas spårar grafikkortet strålar genom rummets trianglar och sparar två saker
// för varje punkt på varje yta: hur stor del av varje lampa punkten ser, och ljuset som har studsat mellan väggarna.
// Sedan kan lamporna ändra färg och styrka fritt i varje bildruta, utan extra kostnad och utan brus.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH } from '../engine/glsl.js';

// Lampor: fem rektanglar (skärmens vänstra och högra halva, hallfönstret, skrivbordslampan, himlen i ytterdörrens springa), ett klot
// (nattlampan) och solen genom ytterdörren. Rc mitt, Ru och Rv halva sidorna. Framsidan är Ru × Rv.
export const LIGHT_GLSL = /* glsl */`
uniform vec3 Rc[5], Ru[5], Rv[5]; uniform vec4 Ns; uniform vec3 oS; uniform vec4 oK;
vec3 eInt(vec3 a, vec3 b){ float c = clamp(dot(a,b), -.99999, .99999); return cross(a,b)*(acos(c)/sqrt(1.-c*c)); }
// bestrålning från en rektangel med luminans 1, oskymd
float rectE(vec3 p, vec3 n, vec3 c, vec3 u, vec3 v){ vec3 d = c-p; if(dot(d, cross(u,v)) > 0.) return 0.;
  vec3 a1 = normalize(d-u-v), a2 = normalize(d+u-v), a3 = normalize(d+u+v), a4 = normalize(d-u+v);
  vec3 f = eInt(a2,a1) + eInt(a3,a2) + eInt(a4,a3) + eInt(a1,a4); return max(dot(f, n), 0.)*.5; }
float ballE(vec3 p, vec3 n, vec4 s){ vec3 d = s.xyz-p; float r2 = max(dot(d,d), s.w*s.w); float c = dot(n, d)/sqrt(r2), k = s.w/sqrt(r2); return PI*k*k*sat((c + k*.6)/(1.+k*.6)); }
// solen genom ytterdörren: förbi bladets kant, innanför karmen och under överkanten. oS: mot solen. oK: de två kanternas läge tvärs över ljuset, överkanten, väggen
float kilV(vec3 p){ float s = (oK.w-p.x)/oS.x; if(s < 0.) return 0.; float a = dot(p.xz, vec2(-oS.z, oS.x))/length(oS.xz), e = .003 + s*.006; return clamp((a-oK.x)/e+.5,0.,1.)*clamp((oK.y-a)/e+.5,0.,1.)*clamp((oK.z-p.y-s*oS.y)/e+.5,0.,1.); }
`;

const TRACE = /* glsl */`
uniform highp sampler2D tN, tT; const int BW = 1024;
vec4 nd(int i){ return texelFetch(tN, ivec2(i & 1023, i >> 10), 0); }
vec4 tr(int i){ return texelFetch(tT, ivec2(i & 1023, i >> 10), 0); }
bool bx(vec3 lo, vec3 hi, vec3 o, vec3 iv, float tm, out float tn){ vec3 a = (lo-o)*iv, b = (hi-o)*iv, mn = min(a,b), mx = max(a,b); tn = max(max(mn.x, mn.y), max(mn.z, 0.)); return tn <= min(min(mx.x, mx.y), min(mx.z, tm)); }
float tri(int i, vec3 o, vec3 d, out vec2 bc){ vec3 v0 = tr(i*3).xyz, e1 = tr(i*3+1).xyz, e2 = tr(i*3+2).xyz; vec3 p = cross(d, e2); float dt = dot(e1, p); if(abs(dt) < 1e-12) return -1.; float iv = 1./dt; vec3 s = o-v0; bc.x = dot(s,p)*iv; if(bc.x < 0. || bc.x > 1.) return -1.; vec3 q = cross(s, e1); bc.y = dot(d,q)*iv; if(bc.y < 0. || bc.x+bc.y > 1.) return -1.; return dot(e2, q)*iv; }
// closest: närmaste träff. annars räcker det att något är i vägen
int walk(vec3 o, vec3 d, inout float t, out vec2 bc, bool closest){ d += 1e-7; vec3 iv = 1./d; int st[30]; int sp = 0, cur = 0, hit = -1; bc = vec2(0.);
  for(int it=0; it<900; it++){
    if(cur >= 0){ int b = cur*4; vec4 a0 = nd(b), a1 = nd(b+1), b0 = nd(b+2), b1 = nd(b+3); float tl, t2; bool hl = bx(a0.xyz, a1.xyz, o, iv, t, tl), hr = bx(b0.xyz, b1.xyz, o, iv, t, t2); int L = int(a0.w), R = int(b0.w);
      if(hl && hr){ if(t2 < tl){ st[sp++] = L; cur = R; } else { st[sp++] = R; cur = L; } continue; } if(hl){ cur = L; continue; } if(hr){ cur = R; continue; } }
    else { int e = -cur-1, f = e >> 3, c = e & 7; for(int k=0;k<c;k++){ vec2 q; float x = tri(f+k, o, d, q); if(x > 1e-4 && x < t){ hit = f+k; t = x; bc = q; if(!closest) return hit; } } }
    if(sp == 0) break; cur = st[--sp]; }
  return hit; }
`;
const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv;\n${COMMON}${HASH}`;
const MRT = (n) => Array.from({ length: n }, (_, i) => `layout(location=${i}) out vec4 o${i};`).join(' ');

// Triangelträd (BVH). P: 9 tal per triangel. En nod rymmer båda barnens lådor: 4 texlar. Löv kodas som negativa tal.
function buildBVH(P, n) {
  const cen = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), ord = new Uint32Array(n);
  for (let i = 0; i < n; i++) { ord[i] = i; for (let a = 0; a < 3; a++) { const x = P[i * 9 + a], y = P[i * 9 + 3 + a], z = P[i * 9 + 6 + a]; lo[i * 3 + a] = Math.min(x, y, z); hi[i * 3 + a] = Math.max(x, y, z); cen[i * 3 + a] = (lo[i * 3 + a] + hi[i * 3 + a]) / 2; } }
  const nodes = new Float32Array(Math.max(1, n) * 16), B = 12, cnt = new Int32Array(B), bl = new Float32Array(B * 3), bh = new Float32Array(B * 3), rA = new Float32Array(B), rC = new Int32Array(B); let used = 0;
  const area = (l, h, o) => { const x = h[o] - l[o], y = h[o + 1] - l[o + 1], z = h[o + 2] - l[o + 2]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const bounds = (a, b, out, o) => { for (let k = 0; k < 3; k++) { let m = 1e9, M = -1e9; for (let i = a; i < b; i++) { const t = ord[i] * 3 + k; if (lo[t] < m) m = lo[t]; if (hi[t] > M) M = hi[t]; } out[o + k] = m - 1e-5; out[o + 4 + k] = M + 1e-5; } };
  const split = (a, b) => {
    let best = 1e18, ax = -1, at = 0; const cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const c = cen[ord[i] * 3 + k]; if (c < cl[k]) cl[k] = c; if (c > ch[k]) ch[k] = c; }
    for (let k = 0; k < 3; k++) { const w = ch[k] - cl[k]; if (w < 1e-6) continue; cnt.fill(0); bl.fill(1e9); bh.fill(-1e9); const s = B / w;
      for (let i = a; i < b; i++) { const t = ord[i], q = Math.min(B - 1, ((cen[t * 3 + k] - cl[k]) * s) | 0); cnt[q]++; for (let d = 0; d < 3; d++) { if (lo[t * 3 + d] < bl[q * 3 + d]) bl[q * 3 + d] = lo[t * 3 + d]; if (hi[t * 3 + d] > bh[q * 3 + d]) bh[q * 3 + d] = hi[t * 3 + d]; } }
      const l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9]; let c = 0;
      for (let q = B - 1; q > 0; q--) { c += cnt[q]; for (let d = 0; d < 3; d++) { l[d] = Math.min(l[d], bl[q * 3 + d]); h[d] = Math.max(h[d], bh[q * 3 + d]); } rA[q] = area(l, h, 0); rC[q] = c; }
      l.fill(1e9); h.fill(-1e9); c = 0;
      for (let q = 0; q < B - 1; q++) { c += cnt[q]; for (let d = 0; d < 3; d++) { l[d] = Math.min(l[d], bl[q * 3 + d]); h[d] = Math.max(h[d], bh[q * 3 + d]); } if (!c || !rC[q + 1]) continue; const cost = area(l, h, 0) * c + rA[q + 1] * rC[q + 1]; if (cost < best) { best = cost; ax = k; at = cl[k] + (q + 1) / s; } } }
    if (ax < 0) return (a + b) >> 1; let i = a, j = b - 1; while (i <= j) { if (cen[ord[i] * 3 + ax] < at) i++; else { const t = ord[i]; ord[i] = ord[j]; ord[j] = t; j--; } } return i === a || i === b ? (a + b) >> 1 : i; };
  const stack = [[used++, 0, n]];
  while (stack.length) { const [id, a, b] = stack.pop(), m = b - a <= 4 && id ? a : split(a, b), o = id * 16; [[a, m], [m, b]].forEach(([x, y], s) => { bounds(x, y, nodes, o + s * 8); let ref; if (y - x <= 4) ref = -(x * 8 + (y - x)) - 1; else { ref = used++; stack.push([ref, x, y]); } nodes[o + s * 8 + 3] = ref; }); }
  return { nodes: nodes.subarray(0, used * 16), ord, used };
}
const ftex = (a, w) => { const h = Math.max(1, Math.ceil(a.length / 4 / w)), d = new Float32Array(w * h * 4); d.set(a); const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
const tick = () => new Promise((r) => setTimeout(r));

// atlas: { w, h, pos, nrm, alb } (RGBA-flyttal per texel; pos.w = 1 om texeln används), tris: { P: 9 tal, uv: 6 tal, alb: 3 tal, mode } per triangel.
// mode 0: läs ljuset mjukt mellan hörnen (plana kartor), 1: närmaste hörn (nät med ljus per hörn), +2: tunn yta med två framsidor
export async function bakeLight(r, atlas, tris, light, vol, { direct = 64, gather = 48, bounces = 3 } = {}) {
  const { w, h } = atlas, n = tris.n, bv = buildBVH(tris.P, n), T = new Float32Array(n * 12), A = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) { const s = bv.ord[i], P = tris.P, k = s * 9; for (let a = 0; a < 3; a++) { T[i * 12 + a] = P[k + a]; T[i * 12 + 4 + a] = P[k + 3 + a] - P[k + a]; T[i * 12 + 8 + a] = P[k + 6 + a] - P[k + a]; A[i * 12 + 8 + a] = tris.alb[s * 3 + a]; }
    A[i * 12] = tris.uv[s * 6]; A[i * 12 + 1] = tris.uv[s * 6 + 1]; A[i * 12 + 2] = tris.uv[s * 6 + 2]; A[i * 12 + 3] = tris.uv[s * 6 + 3]; A[i * 12 + 4] = tris.uv[s * 6 + 4]; A[i * 12 + 5] = tris.uv[s * 6 + 5]; A[i * 12 + 6] = tris.mode[s]; }
  const tN = ftex(bv.nodes, 1024), tT = ftex(T, 1024), tA = ftex(A, 1024), full = (a, W, H) => { const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const tP = full(atlas.pos, w, h), tR = full(atlas.nrm, w, h), tC = full(atlas.alb, w, h), V = (value) => ({ value });
  const tg = (W, H, count, linear = false) => hdrTarget(W, H, { count, min: linear ? THREE.LinearFilter : THREE.NearestFilter, mag: linear ? THREE.LinearFilter : THREE.NearestFilter });
  const add = { blending: THREE.CustomBlending, transparent: true, raw: true }, one = (p) => { Object.assign(p.mat, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }); return p; };
  const LU = { Rc: V(light.Rc), Ru: V(light.Ru), Rv: V(light.Rv), Ns: V(light.Ns), oS: V(light.oS), oK: V(light.oK) };
  const NS = 16, k0 = Math.max(1, Math.round(direct / NS)), GS = 16;
  // hur mycket av varje lampa syns: strålar mot slumpade punkter på lampan
  const pV = one(new Pass(`${HEAD}${MRT(2)}${LIGHT_GLSL}${TRACE} uniform sampler2D tP, tR; uniform float k, off;
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec4 P = texelFetch(tP, q, 0); if(P.w < .5){ o0 = o1 = vec4(0.); return; } vec3 n = texelFetch(tR, q, 0).xyz; bool air = dot(n,n) < .1; vec3 p = P.xyz + n*.0016; vec4 R = vec4(0.); vec3 D = vec3(0.); vec2 bc;
      for(int i=0;i<7;i++){ float W = 1e-12, S = 0.; if(i == 6){ float a = dot(p.xz, vec2(-oS.z, oS.x))/length(oS.xz); if(p.z < .3 || a < oK.x-.05 || a > oK.y+.05) continue; } vec2 h = hash22(gl_FragCoord.xy + float(i)*37.);
        for(int s=0;s<${NS};s++){ vec2 x = fract(h + vec2(.7548776662, .5698402910)*(float(s)+off)); vec3 l; float cl = 1.;
          if(i < 5){ l = Rc[i] + Ru[i]*(x.x*2.-1.) + Rv[i]*(x.y*2.-1.); } else if(i == 6){ l = p + 9.*(oS + (vec3(x, hash12(x*91.))-.5)*.008); } else { float z = 1.-2.*x.x, a = TAU*x.y, rr = sqrt(1.-z*z); vec3 sd = vec3(cos(a)*rr, z, sin(a)*rr); sd *= sign(dot(sd, p-Ns.xyz)+1e-6); l = Ns.xyz + sd*Ns.w; }
          vec3 d = l-p; float r2 = dot(d,d), r = sqrt(r2); d /= r; if(i < 5) cl = max(dot(-d, normalize(cross(Ru[i], Rv[i]))), 0.); float cs = air ? 1. : max(dot(n,d), 0.) + .015; float g = cl*cs/r2; if(g < 1e-7) continue; W += g; float t = i == 6 ? (oK.w+.11-p.x)/d.x : r - .004; if(walk(p, d, t, bc, false) < 0) S += g; }
        S /= W; if(i < 3) R[i] = S; else if(i == 5) R.w = S; else if(i == 6) D.z = S; else D[i-3] = S; }
      o0 = R*k; o1 = vec4(D*k, k); }`, { tP: V(tP), tR: V(tR), tN: V(tN), tT: V(tT), k: V(1 / k0), off: V(0), ...LU }, add));
  const clear = (rt) => { const p = r.getRenderTarget(); r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(true, false, false); r.setRenderTarget(p); }, ac = r.autoClear; r.autoClear = false;
  const vis = tg(w, h, 2); clear(vis); for (let i = 0; i < k0; i++) { pV.u.off.value = i * NS; pV.render(r, vis); if (i % 2) await tick(); }
  // utstrålning per texel = färg/π · (direkt + studsat). Fyra ljus var för sig: skärm, nattlampa, fönster, skrivbordslampa. Ytterdörrens ligger i skärmens fjärde kanal, utan färg
  const pB = new Pass(`${HEAD}${MRT(4)}${LIGHT_GLSL} uniform sampler2D tP, tR, tC, v0, v1, i0, i1, i2, i3; uniform vec2 oL;
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec3 p = texelFetch(tP,q,0).xyz, n = texelFetch(tR,q,0).xyz, c = texelFetch(tC,q,0).rgb/PI; vec4 v = texelFetch(v0,q,0); vec3 vk = texelFetch(v1,q,0).xyz; float d = vk.x, eO = rectE(p,n,Rc[4],Ru[4],Rv[4])*vk.y*oL.x + max(dot(n,oS),0.)*vk.z*kilV(p)*oL.y; vec4 j0 = texelFetch(i0,q,0);
      float eS = rectE(p,n,Rc[0],Ru[0],Rv[0])*v.x + rectE(p,n,Rc[1],Ru[1],Rv[1])*v.y, eW = rectE(p,n,Rc[2],Ru[2],Rv[2])*v.z, eD = rectE(p,n,Rc[3],Ru[3],Rv[3])*d, eN = ballE(p,n,Ns)*v.w;
      o0 = vec4(c*(eS + j0.rgb), luma(c)*(eO + j0.a)); o1 = vec4(c*(eN + texelFetch(i1,q,0).rgb), 1.); o2 = vec4(c*(eW + texelFetch(i2,q,0).rgb), 1.); o3 = vec4(c*(eD + texelFetch(i3,q,0).rgb), 1.); }`, { tP: V(tP), tR: V(tR), tC: V(tC), v0: V(vis.textures[0]), v1: V(vis.textures[1]), i0: V(null), i1: V(null), i2: V(null), i3: V(null), oL: V(light.oL), ...LU }, { raw: true });
  const pG = one(new Pass(`${HEAD}${MRT(4)}${TRACE} uniform sampler2D tP, tR, tA, b0, b1, b2, b3; uniform vec2 sz; uniform float k, off;
    vec4 at(int i){ return texelFetch(tA, ivec2(i & 1023, i >> 10), 0); }
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec4 P = texelFetch(tP, q, 0); if(P.w < .5){ o0 = o1 = o2 = o3 = vec4(0.); return; } vec3 n = texelFetch(tR, q, 0).xyz, p = P.xyz + n*.0016; vec3 u = normalize(abs(n.y) < .9 ? cross(n, vec3(0,1,0)) : cross(n, vec3(1,0,0))), v = cross(n, u);
      vec2 h = hash22(gl_FragCoord.xy + 811.); vec4 S0 = vec4(0.); vec3 S1 = vec3(0.), S2 = S1, S3 = S1; float bad = 0.;
      for(int s=0;s<${GS};s++){ vec2 x = fract(h + vec2(.7548776662, .5698402910)*(float(s)+off)); float r = sqrt(x.x), a = TAU*x.y; vec3 d = u*(cos(a)*r) + v*(sin(a)*r) + n*sqrt(1.-x.x); float t = 40.; vec2 bc; int i = walk(p, d, t, bc, true); if(i < 0) continue;
        vec4 A = at(i*3), B = at(i*3+1); vec3 gn = cross(tr(i*3+1).xyz, tr(i*3+2).xyz); int m = int(B.z+.5); if(m < 2 && dot(gn, d) > 0.){ bad += 1.; continue; }
        float w0 = 1.-bc.x-bc.y; vec2 uv = (m & 1) == 0 ? A.xy*w0 + A.zw*bc.x + B.xy*bc.y : (w0 > bc.x && w0 > bc.y ? A.xy : bc.x > bc.y ? A.zw : B.xy); ivec2 g = ivec2(uv);
        S0 += texelFetch(b0, g, 0); S1 += texelFetch(b1, g, 0).rgb; S2 += texelFetch(b2, g, 0).rgb; S3 += texelFetch(b3, g, 0).rgb; }
      float c = PI/float(${GS})*k; o0 = S0*c; o1 = vec4(S1*c, bad/float(${GS})*k); o2 = vec4(S2*c, k); o3 = vec4(S3*c, k); }`, { tP: V(tP), tR: V(tR), tA: V(tA), tN: V(tN), tT: V(tT), b0: V(null), b1: V(null), b2: V(null), b3: V(null), sz: V(new THREE.Vector2(w, h)), k: V(1), off: V(0) }, add));
  const rad = tg(w, h, 4); let ind = tg(w, h, 4), tmp = tg(w, h, 4); clear(ind);
  for (let b = 0; b < bounces; b++) { for (let i = 0; i < 4; i++) pB.u['i' + i].value = ind.textures[i]; pB.render(r, rad); for (let i = 0; i < 4; i++) pG.u['b' + i].value = rad.textures[i];
    const m = Math.max(1, Math.round((b === bounces - 1 ? gather : gather / 3) / GS)); pG.u.k.value = 1 / m; clear(tmp); for (let i = 0; i < m; i++) { pG.u.off.value = i * GS + b * 97; pG.render(r, tmp); await tick(); } [ind, tmp] = [tmp, ind]; }
  // brusfilter: grannar i kartan som också är grannar i rummet, med samma lutning. Texlar inne i väggar och möbler räknas inte.
  const pF = (cnt, src) => new Pass(`${HEAD}${MRT(cnt)} uniform sampler2D tP, tR, bad, ${src.map((_, i) => 's' + i).join(', ')}; uniform float st, sg;
    void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec4 P = texelFetch(tP,q,0); ${src.map((_, i) => `vec4 a${i} = vec4(0.);`).join(' ')} float W = 1e-6; if(P.w > .5){ vec3 n = texelFetch(tR,q,0).xyz;
      for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ ivec2 g = q + ivec2(x,y)*int(st); vec4 Q = texelFetch(tP,g,0); if(Q.w < .5) continue; vec3 d = Q.xyz-P.xyz; float w = exp(-dot(d,d)/(sg*sg))*pow(max(dot(n, texelFetch(tR,g,0).xyz), 0.), 8.)*exp(-float(x*x+y*y)*.18)*(1.-smoothstep(.25,.6,texelFetch(bad,g,0).a)) + (x==0&&y==0 ? 1e-4 : 0.); W += w; ${src.map((_, i) => `a${i} += texelFetch(s${i},g,0)*w;`).join(' ')} } }
      ${src.map((_, i) => `o${i} = a${i}/W;`).join(' ')} }`, { tP: V(tP), tR: V(tR), bad: V(null), st: V(1), sg: V(0.1), ...Object.fromEntries(src.map((s, i) => ['s' + i, V(s)])) }, { raw: true });
  const badT = tg(w, h, 1); { const c = new Pass('uniform sampler2D t; void main(){ o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); }', { t: V(ind.textures[1]) }); c.render(r, badT); c.dispose(); }
  const f4 = pF(4, [0, 1, 2, 3]); f4.u.bad.value = badT.texture; let out = tg(w, h, 4, true), o2 = tg(w, h, 4, true), src = ind;
  for (const [st, sg] of [[1, 0.09], [2, 0.16], [3, 0.24]]) { for (let i = 0; i < 4; i++) f4.u['s' + i].value = src.textures[i]; f4.u.st.value = st; f4.u.sg.value = sg; f4.render(r, out); src = out; [out, o2] = [o2, out]; }
  const visF = tg(w, h, 2, true), f2 = pF(2, [0, 1]); f2.u.bad.value = badT.texture; f2.u.s0.value = vis.textures[0]; f2.u.s1.value = vis.textures[1]; f2.u.sg.value = 0.045; f2.render(r, visF);
  // luften: samma fråga för ett glest rutnät av punkter i rummet, för ljusstrålar i dammet
  let volT = null; if (vol) { const [nx, ny, nz] = vol.n, cols = vol.cols, W = nx * cols, H = ny * Math.ceil(nz / cols), vp = new Float32Array(W * H * 4), vn = new Float32Array(W * H * 4);
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const o = ((Math.floor(z / cols) * ny + y) * W + (z % cols) * nx + x) * 4; vp[o] = vol.lo[0] + (x + 0.5) / nx * (vol.hi[0] - vol.lo[0]); vp[o + 1] = vol.lo[1] + (y + 0.5) / ny * (vol.hi[1] - vol.lo[1]); vp[o + 2] = vol.lo[2] + (z + 0.5) / nz * (vol.hi[2] - vol.lo[2]); vp[o + 3] = 1; }
    const a = full(vp, W, H), b = full(vn, W, H); volT = tg(W, H, 2, true); clear(volT); pV.u.tP.value = a; pV.u.tR.value = b; for (let i = 0; i < k0; i++) { pV.u.off.value = i * NS; pV.render(r, volT); } a.dispose(); b.dispose(); }
  // solfläcken på golvet innanför ytterdörren, med cykelns skugga: en egen karta, tätare än ljuskartan. u tvärs över ljuset, v längs med det
  const F = light.flack, kil = hdrTarget(F.w, F.h, { mips: true, min: THREE.LinearMipmapLinearFilter }), pK = one(new Pass(`${HEAD} layout(location=0) out vec4 o0; ${LIGHT_GLSL}${TRACE} uniform vec4 fl; uniform float k, off;
    void main(){ vec2 f = vec2(-oS.z, oS.x)/length(oS.xz), g = vec2(-f.y, f.x), c = mix(fl.xz, fl.yw, vUv); vec3 p = vec3(0.); p.xz = f*c.x + g*c.y; p.y = .0006; float S = 0.; vec2 h = hash22(gl_FragCoord.xy + 5.), bc;
      for(int s=0;s<${NS};s++){ vec2 x = fract(h + vec2(.7548776662, .5698402910)*(float(s)+off)); float a = TAU*x.x, r = sqrt(x.y)*.0040; vec3 u = vec3(f.x, 0., f.y), v = cross(oS, u), d = normalize(oS + (u*cos(a) + v*sin(a))*r); float t = (oK.w+.11-p.x)/d.x; if(walk(p, d, t, bc, false) < 0) S += 1.; }
      o0 = vec4(S/float(${NS})*k); }`, { tN: V(tN), tT: V(tT), k: V(1 / k0), off: V(0), fl: V(F.r), ...LU }, add)); clear(kil); for (let i = 0; i < k0; i++) { pK.u.off.value = i * NS; pK.render(r, kil); } kil.texture.anisotropy = 8;
  r.autoClear = ac;
  [tN, tT, tA, tP, tR, tC, vis, rad, ind, tmp, badT, out === src ? o2 : out].forEach((x) => x.dispose()); [pV, pB, pG, pK, f4, f2].forEach((p) => p.dispose());
  return { vis: visF, ind: src, vol: volT, kil, stats: { tris: n, nodes: bv.used, w, h }, dispose() { visF.dispose(); src.dispose(); volT?.dispose(); kil.dispose(); } };
}
