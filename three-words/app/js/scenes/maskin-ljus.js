// Ljus och material i maskinrummet: en enda shader för allt (sorten ligger i hörnen), och passen runt den.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE, BLACKBODY } from '../engine/glsl.js';
import { drawTexture } from '../lib/studio.js';

export const NT = 24; // rörlampor: 0–11 över motor 3 och 4, 12–21 nattljus, 22 bordslampan, 23 kontrollrummet
const TILE = /* glsl */`
float ph(vec2 i, vec2 per){ i = mod(i, per); return hash12(i + 17.13); }
float pn(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(ph(i,per), ph(i+vec2(1,0),per), f.x), mix(ph(i+vec2(0,1),per), ph(i+vec2(1,1),per), f.x), f.y); }
float pf(vec2 u, float b, int n){ float a = .5, s = 0., t = 0.; for(int i=0;i<n;i++){ s += a*pn(u*b + float(i)*3.7, vec2(b)); t += a; b *= 2.; a *= .55; } return s/t; }`;

// Smuts, repor och rinnmärken i en upprepningsbar textur: R fläckar, G korn, B repor, A rinningar
export function grungeTexture(ctx) {
  return ctx.shared('maskin:grunge', () => {
    const N = ctx.q.tex >= 1 ? 1024 : 512, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false }); rt.texture.anisotropy = 8;
    const p = new Pass(/* glsl */`${HASH}${TILE}
      float rep(vec2 u, vec2 d, float n, float s){ vec2 q = vec2(dot(u, d), dot(u, vec2(-d.y, d.x))); float per = 512.; float l = pn(q*vec2(n, 3.) + s, vec2(per)); return smoothstep(.86, .99, l)*smoothstep(.35, .7, pn(q*vec2(n*.12, 5.) + s*3., vec2(per))); }
      void main(){ vec2 u = vUv; vec2 w = vec2(pf(u, 4., 4), pf(u+.37, 4., 4)) - .5;
        float r = pf(u + w*.10, 5., 6), g = pf(u, 48., 4); float b = 0.;
        b = max(b, rep(u, vec2(1., 0.), 230., 1.)); b = max(b, rep(u, vec2(3., 1.), 70., 7.)); b = max(b, rep(u, vec2(1., 2.), 90., 13.)); b = max(b, rep(u, vec2(-2., 5.), 40., 23.)); b = max(b, rep(u, vec2(4., -3.), 45., 31.));
        float a = pn(vec2(u.x*46. + w.x*.6, u.y*3.), vec2(46., 3.))*.55 + pn(vec2(u.x*120. + w.x, u.y*5.), vec2(120., 5.))*.45; a *= .55 + .9*pn(u*vec2(9., 4.) + 5., vec2(9., 4.));
        o = vec4(r, g, b, a); }`);
    p.render(ctx.r, rt); p.dispose(); return rt.texture;
  });
}
// Upprepningsbart brus i 3D: R grovt, G mellan, B fint, A celler. Används av diset i rummet och av elden i cylindern.
export function brus3D(ctx) {
  return ctx.shared('maskin:brus3d', () => {
    const N = 96, C = 12, R = 8, rt = new THREE.WebGLRenderTarget(N * C, N * R, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const p = new Pass(/* glsl */`
      vec3 gh(vec3 p, float per){ p = mod(p, per); p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1. + 2.*fract(sin(p)*43758.5453); }
      float gn(vec3 p, float per){ vec3 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.); float r = 0.; for(int k=0;k<8;k++){ vec3 c = vec3(k&1, (k>>1)&1, k>>2); vec3 w = mix(1.-u, u, c); r += w.x*w.y*w.z*dot(gh(i+c, per), f-c); } return r; }
      float fb(vec3 u, float b, int n){ float a = .5, s = 0.; for(int i=0;i<n;i++){ s += a*gn(u*b + float(i)*5.3, b); b *= 2.; a *= .5; } return s; }
      float wo(vec3 p, float per){ vec3 i = floor(p), f = fract(p); float d = 9.; for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 g = vec3(x,y,z), h = gh(i+g, per)*.5+.5; vec3 r = g + h - f; d = min(d, dot(r,r)); } return sqrt(d); }
      void main(){ vec2 q = vUv*vec2(${C}., ${R}.); vec2 c = floor(q); vec3 u = vec3(fract(q), (c.x + c.y*${C}. + .5)/${N}.);
        o = vec4(fb(u, 4., 4)*1.15+.5, fb(u+.31, 9., 3)*1.15+.5, fb(u+.67, 20., 2)*1.2+.5, clamp(wo(u*8., 8.)*.65 + wo(u*17., 17.)*.35, 0., 1.)); }`);
    p.render(ctx.r, rt); p.dispose(); const px = new Uint8Array(N * C * N * R * 4), prev = ctx.r.getRenderTarget(); ctx.r.readRenderTargetPixels(rt, 0, 0, N * C, N * R, px); ctx.r.setRenderTarget(prev); rt.dispose();
    const D = new Uint8Array(N * N * N * 4), W = N * C * 4; for (let z = 0; z < N; z++) { const cx = z % C, cy = (z / C) | 0; for (let y = 0; y < N; y++) { const o = (cy * N + y) * W + cx * N * 4; D.set(px.subarray(o, o + N * 4), (z * N + y) * N * 4); } }
    const t = new THREE.Data3DTexture(D, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  });
}
// Mönsterdurk: linsformade upphöjningar i kryss. RGB normal, A höjd. En ruta är 12 × 12 cm.
export function durkTexture(ctx) {
  return ctx.shared('maskin:durk', () => {
    const N = 512, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false }); rt.texture.anisotropy = 16;
    const p = new Pass(/* glsl */`${HASH}${TILE}
      float lins(vec2 p, float a){ p = rot2(a)*p; p /= vec2(.40, .095); float d = length(p); return smoothstep(1., .55, d); }
      float H(vec2 u){ vec2 q = u*4.; float h = 0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c = floor(q) + vec2(i, j); vec2 f = q - c - .5; float s = mod(c.x + c.y, 2.) < .5 ? .7854 : -.7854; h = max(h, lins(f, s)); } return h + (pf(u, 32., 3)-.5)*.05; }
      void main(){ float e = 1./${N}.; float h = H(vUv); vec2 g = vec2(H(vUv+vec2(e,0)) - H(vUv-vec2(e,0)), H(vUv+vec2(0,e)) - H(vUv-vec2(0,e)))/(2.*e); vec3 n = normalize(vec3(-g*.0135, 1.)); o = vec4(n*.5+.5, h); }`);
    p.render(ctx.r, rt); p.dispose(); return rt.texture;
  });
}
// Skyltar: motornummer, cylindernummer, säkerhetsskyltar. Rutnät om 8 × 8.
export function dekalTexture(ctx) {
  return ctx.shared('maskin:dekal', () => drawTexture(1024, 1024, (g, W) => {
    const s = W / 8; g.clearRect(0, 0, W, W); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) { const x = (i * 2 + 1) * s, y = W - s; g.fillStyle = '#e9e8df'; g.beginPath(); g.arc(x, y, s * .92, 0, 7); g.fill(); g.lineWidth = s * .06; g.strokeStyle = '#2b3a3a'; g.beginPath(); g.arc(x, y, s * .84, 0, 7); g.stroke(); g.fillStyle = '#1d2a2b'; g.font = `600 ${s * 1.35}px Barlow`; g.fillText(String(i + 1), x, y + s * .06); }
    const Y = W - 5.5 * s; g.fillStyle = '#f2f1ea'; g.fillRect(s * .04, Y - s * .46, s * .92, s * .92); g.fillStyle = '#1b1d1d'; g.font = `600 ${s * .2}px Barlow`; g.fillText('STÄNG', s * .5, Y - s * .16); g.fillText('DÖRREN', s * .5, Y + s * .1);
    g.fillStyle = '#1656a0'; g.beginPath(); g.arc(1.5 * s, Y, s * .46, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = s * .07; g.beginPath(); g.arc(1.5 * s, Y - s * .02, s * .2, Math.PI, 0); g.stroke(); g.fillStyle = '#fff'; for (const q of [-1, 1]) { g.beginPath(); g.ellipse(1.5 * s + q * s * .2, Y + s * .05, s * .065, s * .12, 0, 0, 7); g.fill(); }
    g.fillStyle = '#0e7a4a'; g.fillRect(2.04 * s, Y - s * .46, s * .92, s * .92); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(2.2 * s, Y); g.lineTo(2.55 * s, Y - s * .28); g.lineTo(2.55 * s, Y - s * .1); g.lineTo(2.82 * s, Y - s * .1); g.lineTo(2.82 * s, Y + s * .1); g.lineTo(2.55 * s, Y + s * .1); g.lineTo(2.55 * s, Y + s * .28); g.fill();
    g.fillStyle = '#b3160e'; g.fillRect(3.04 * s, Y - s * .46, s * .92, s * .92); g.fillStyle = '#fff'; g.beginPath(); g.arc(3.5 * s, Y + s * .05, s * .2, 0, 7); g.fill(); g.fillRect(3.42 * s, Y - s * .34, s * .16, s * .2);
    for (let i = 0; i < 6; i++) { const x = (i + .5) * s, y = s * .5; g.fillStyle = '#e9e8df'; g.fillRect(x - s * .42, y - s * .42, s * .84, s * .84); g.fillStyle = '#1d2a2b'; g.font = `600 ${s * .7}px Barlow`; g.fillText(String(i + 1), x, y + s * .04); }
  }));
}

// ---------- gemensam hörnshader ----------
export const VERT = /* glsl */`
in vec4 aCol, aSrf; out vec3 vP, vN, vO; out vec4 vC; flat out vec4 vS; flat out int vE; uniform vec4 eng[4]; uniform float uW;
const float eldf[6] = float[6](0., .6667, .3333, .8333, .1667, .5);
void main(){ vec3 p = position, n = normal; vO = p; vC = aCol; vS = aSrf; vE = -1; vec4 wp;
#ifdef USE_INSTANCING
  int e = gl_InstanceID; vE = e; vec4 E = eng[e]; float a = floor(aSrf.w*255. + .5);
  if(a >= 1. && a <= 6.){ int k = int(a) - 1; float c = fract(E.y/(2.*TAU) - eldf[k]); float s = exp(-c*14.); p.y += E.x*(s*.0075 + sin(uW*83. + a*2.1)*.0011); p.x += E.x*sin(uW*71. + a*4.)*.0012; }
  else if(a >= 11. && a <= 16.){ int k = int(a) - 11; float c = fract(E.y/(2.*TAU) - eldf[k] + .10); p.y += E.x*.030*smoothstep(0., .07, c)*(1.-smoothstep(.13, .24, c)); }
  else if(a >= 21. && a <= 26.){ float r = E.x*(.42 + .05*sin(uW*9. + a)); vec2 q = p.yz - vec2(2.50, 1.02); q = rot2(r)*q; p.yz = q + vec2(2.50, 1.02); }
  else if(a == 30.){ vec2 q = p.yz - vec2(.55, 0.); mat2 R = rot2(E.y); p.yz = R*q + vec2(.55, 0.); n.yz = R*n.yz; }
  vec2 q = p.yz - vec2(-.2, 0.); mat2 J = rot2(E.z); p.yz = J*q + vec2(-.2, 0.); n.yz = J*n.yz; p += E.w*vec3(sin(uW*61.), sin(uW*77. + 1.), sin(uW*69. + 2.))*vec3(.6, 1., .6);
  wp = instanceMatrix*vec4(p, 1.); vN = mat3(instanceMatrix)*n; vO.z += float(e)*7.3;
#else
  wp = vec4(p, 1.); vN = n;
#endif
  vP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`;

// snittet genom skrovet: allt innanför en cylinder längs z är borta. Kvar syns snittytan, som först glöder.
const SNITT = /* glsl */`
uniform vec3 kR; uniform vec2 kX, kH; float snittR(float z){ return z > 14.20 ? kR.x : z > 13.02 ? kR.y : kR.z; }`;
export const DEPTH_FRAG = /* glsl */`precision highp float; in vec3 vP; flat in vec4 vS; flat in int vE; out vec4 o; uniform vec4 uK;
#ifdef SNITT
${SNITT}
#endif
void main(){
#ifdef SNITT
  if(length(vP.xy - kX) < snittR(vP.z)) discard;
#endif
#ifdef KARNA
  if(vE == 2 || vE < 0){ float r = length(vP.xz - uK.xy); if((r < uK.z || (vE == 2 && vP.y < 2.44 && r < .232)) && vP.y > 1.8 && int(vS.z*255.+.5) < 13) discard; }
#endif
  o = vec4(1.); }`;

// ---------- ljus ----------
export const LJUS = /* glsl */`
#define NT ${NT}
uniform vec4 tA[NT], tB[NT]; uniform vec3 tC[NT];
uniform vec4 sP[4], sD[4]; uniform vec3 sC[4]; uniform mat4 sM[4]; uniform highp sampler2DShadow tSh; uniform float uSh;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
float skugga1(int i, vec3 P){ vec4 q = sM[i]*vec4(P, 1.); vec3 c = q.xyz/q.w; if(q.w <= 0. || abs(c.x) > .99 || abs(c.y) > .99) return 0.; vec2 uv = (c.xy*.5+.5)*.5 + vec2(i&1, i>>1)*.5; return texture(tSh, vec3(uv, c.z*.5+.5)); }
float skugga(int i, vec3 P, vec3 N, float ndl){ vec4 q = sM[i]*vec4(P + N*(.012 + .03*(1.-ndl)), 1.); vec3 c = q.xyz/q.w; if(q.w <= 0. || abs(c.x) > .985 || abs(c.y) > .985) return 0.; vec2 uv = (c.xy*.5+.5)*.5 + vec2(i&1, i>>1)*.5; float z = c.z*.5+.5 - .00004; float s = 0.;
  const vec2 pd[8] = vec2[8](vec2(-.33,-.25),vec2(.37,-.60),vec2(.91,.02),vec2(.31,.38),vec2(-.42,.72),vec2(-.88,.15),vec2(-.72,-.65),vec2(.55,.83)); for(int k=0;k<8;k++) s += texture(tSh, vec3(uv + pd[k]*uSh, z)); return s*.125; }
float kon(int i, vec3 L){ float c = dot(-L, sD[i].xyz); return smoothstep(sD[i].w, sP[i].w, c); }
`;
const BRDF = /* glsl */`
vec3 ggx(vec3 N, vec3 V, vec3 L, float a, vec3 F0){ vec3 H = normalize(V+L); float nv = max(dot(N,V), 1e-3), nl = max(dot(N,L), 0.), nh = max(dot(N,H), 0.), vh = max(dot(V,H), 0.); float a2 = a*a, d = (nh*a2-nh)*nh+1.; float D = a2/(PI*d*d), G = .5/(nl*sqrt(nv*nv*(1.-a2)+a2) + nv*sqrt(nl*nl*(1.-a2)+a2) + 1e-5); vec3 F = F0 + (1.-F0)*pow(1.-vh, 5.); return F*(D*G*nl); }
// linjeljus: diffus enligt Karis, blänk från den punkt på röret som ligger närmast spegelstrålen
void ror(vec3 A, vec3 B, float rad, vec3 C, vec3 P, vec3 N, vec3 V, vec3 R, float a, vec3 F0, inout vec3 dif, inout vec3 spe){ vec3 a0 = A-P, b0 = B-P; float la = length(a0), lb = length(b0), nl = max(.5*(dot(N,a0)/la + dot(N,b0)/lb), 0.); float up = max(dot(N, normalize(a0+b0)), 0.); nl = mix(nl, up, .5); float E = 2.*nl/(la*lb + dot(a0,b0) + .02); if(E <= 0.) return; dif += C*E;
  vec3 ld = b0-a0; float rl = dot(R,ld), t = clamp((dot(R,a0)*rl - dot(a0,ld))/(dot(ld,ld) - rl*rl + 1e-4), 0., 1.); vec3 L = a0 + ld*t; vec3 cr = dot(L,R)*R - L; L += cr*clamp(rad/(length(cr)+1e-4), 0., 1.); float d2 = dot(L,L); float d = sqrt(d2); float aw = clamp(a + .5*(rad + .3*length(ld))/d*.5, 0., 1.); spe += C*ggx(N, V, L/d, a, F0)*PI*sq(a/aw)*(1./(d2 + .02)); }`;

// Dis runt lamporna: sluten formel för spritt ljus längs strålen från t0 till L, så lamporna får mjuka gloror utan brus.
const DIS = /* glsl */`
vec3 disRor(vec3 O, vec3 D, float t0, float L, float s){ vec3 c = vec3(0.); for(int i=0;i<NT;i++){ if(tC[i].r + tC[i].g <= .001) continue; vec3 A = tA[i].xyz, U = tB[i].xyz - A; vec3 w0 = O - A; float b = dot(D,U), e = dot(U,U), d = dot(D,w0), f = dot(U,w0), den = e - b*b; float q = clamp((f - b*d)/(den + 1e-4), 0., 1.); vec3 Q = A + U*q - O; float tb = dot(Q,D), h = sqrt(max(dot(Q,Q) - tb*tb, 0.) + .012); c += tC[i]*(atan((L - tb)/h) + atan((tb - t0)/h))/h; } return c*s*.0796; }`;

// Fartygets sida i natten: vitt stål över en mörkblå rand, svetsar, rost, rinnande vatten och droppar
const PLAT = /* glsl */`
    vec2 q = P.xy; float bly = 5.36; float bla = smoothstep(.004, -.004, q.y - bly + (vnoise(q*vec2(14.,3.))-.5)*.004); alb = mix(vec3(.60,.62,.62), vec3(.012,.026,.070), bla); alb *= .88 + .2*g.r; rough = .34;
    vec3 n = vec3(0.,0.,1.); float bx = q.x*TAU/.8, by = q.y*TAU/2.4; n.xy += vec2(cos(bx), cos(by)*.4)*.012; vec2 sv = vec2(q.x - 9.92, q.y - 6.93); float sy = smoothstep(.011, 0., abs(sv.y)), sx = smoothstep(.010, 0., abs(sv.x)); float wv = sin(q.x*420.)*.5 + sin(q.y*420.)*.5; n.y += -sign(sv.y)*sy*.55*smoothstep(0.,.008,abs(sv.y)); n.x += -sign(sv.x)*sx*.55*smoothstep(0.,.008,abs(sv.x)); n.xy += (sx+sy)*wv*.10;
    float ro = smoothstep(.60, .86, texture(tG, vec2(q.x*.74, q.y*.060) + .13).a + .22*texture(tG, q*.8).r - .08); float under = smoothstep(6.95, 6.6, q.y)*smoothstep(4.6, 6.2, q.y); ro *= .25 + .75*under; float sk = smoothstep(.64, .74, texture(tG, q*1.1 + .4).r); ro = max(ro*.75, sk*.8*smoothstep(.050, .008, min(abs(sv.y), abs(sv.x)) + .05*(g2.r - .30))); alb = mix(alb, vec3(.16,.052,.018)*(.6 + .8*g2.g), ro*.50); rough = mix(rough, .7, ro);
    float vat = 0.; for(int l=0;l<2;l++){ float w = l == 0 ? .115 : .046; float c0 = floor(q.x/w); for(int d=-1;d<=1;d++){ float c = c0 + float(d), hh = hash12(vec2(c, 3. + float(l))); if(hh > (l == 0 ? .62 : .40)) continue; float cx = (c + .5 + (hash12(vec2(c, 9.))-.5)*.7)*w + (vnoise(vec2(q.y*1.7, c*7.3))-.5)*.05 + (vnoise(vec2(q.y*8., c*3.1))-.5)*.010; float s = (l == 0 ? .0052 : .0026)*(.55 + .9*vnoise(vec2(q.y*7. + uW*(.5 + hh), c))), x = (q.x - cx)/s; float h = exp(-x*x)*smoothstep(.18, .42, vnoise(vec2(q.y*1.1 + uW*.10, c*5.))); vat = max(vat, h); n.x += x*h*(l == 0 ? .85 : .7); } }
    for(int l=0;l<2;l++){ float k = l == 0 ? 34. : 90.; vec2 u = q*k + (l == 0 ? 0. : 13.); vec2 dc = floor(u), dh = hash22(dc); if(hash12(dc + 3.) > (l == 0 ? .30 : .42)) continue; vec2 df = fract(u) - .5 - (dh-.5)*(l == 0 ? .50 : .72); float dr = l == 0 ? .10 + .16*dh.x*dh.y : .08 + .07*dh.x; df.y *= .82; float r = length(df)/dr, dm = smoothstep(1., .8, r)*smoothstep(1.3, 3.2, dr/(k*max(length(fwidth(q))*.7, 1e-5))); n.xy += df/dr*dm*.95; vat = max(vat, dm*.9); }
    gVat = vec3(n.xy, vat); rough = mix(rough, .055, vat); alb *= 1. - .30*vat;`;
export const FRAG = /* glsl */`precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
in vec3 vP, vN, vO; in vec4 vC; flat in vec4 vS; flat in int vE; out vec4 o;
${COMMON}${HASH}${NOISE}${BLACKBODY}${LJUS}${BRDF}
uniform sampler2D tG, tD, tDek, tAO, tVol, env0, env1; uniform float envM, uCap, uW, uDis, uUt; uniform vec2 iRes; uniform vec4 eng[4]; uniform vec3 amb, ringC[2]; uniform vec4 lys, uK; uniform float uKl; uniform float on[NT];
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH ${(1 / 768).toFixed(8)}
#define CUBEUV_TEXEL_HEIGHT ${(1 / 1024).toFixed(8)}
#define CUBEUV_MAX_MIP 8.0
${THREE.ShaderChunk.cube_uv_reflection_fragment}
#ifdef SNITT
${SNITT}
#endif
// smutstexturen projiceras från de två sidor som syns mest (inte alla tre)
vec3 gW; ivec2 gA; vec3 gX, gY; vec3 gVat = vec3(0.); float gTk = 1.;
vec2 plan(vec3 p, int a){ return a == 0 ? p.zy : a == 1 ? p.xz : p.xy; }
void triIn(vec3 n){ vec3 w = pow(abs(n), vec3(5.)); w /= w.x + w.y + w.z; int a = w.x > w.y ? (w.x > w.z ? 0 : 2) : (w.y > w.z ? 1 : 2), b = a == 0 ? (w.y > w.z ? 1 : 2) : a == 1 ? (w.x > w.z ? 0 : 2) : (w.x > w.y ? 0 : 1); gA = ivec2(a, b); float s = w[a] + w[b]; gW = vec3(w[a]/s, w[b]/s, 0.); }
vec4 tri(sampler2D T, vec3 p, float s){ vec4 r = textureGrad(T, plan(p, gA.x)*s, plan(gX, gA.x)*s, plan(gY, gA.x)*s); if(gW.y > .06) r = mix(r, textureGrad(T, plan(p, gA.y)*s, plan(gX, gA.y)*s, plan(gY, gA.y)*s), gW.y); return r; }
vec3 rumR(vec3 P, vec3 R){ vec3 a = (vec3(12.7, 12., 12.4) - P)/R, b = (vec3(-13.6, -.4, -12.4) - P)/R; vec3 m = max(a, b); float t = min(m.x, min(m.y, m.z)); return P + R*max(t, .01) - vec3(3.4, 4.6, -.6); }
vec3 omg(vec3 d, float r){ if(envM < .004) return textureCubeUV(env0, d, r).rgb; if(envM > .996) return textureCubeUV(env1, d, r).rgb; return mix(textureCubeUV(env0, d, r).rgb, textureCubeUV(env1, d, r).rgb, envM); }
void main(){ vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec3 P = vP, N = normalize(vN), alb = pow(vC.rgb, vec3(2.2)), emit = vec3(0.); float rough = vS.x, metal = vS.y, so = 1.; int kind = int(vS.z*255.+.5), aux = int(vS.w*255.+.5); bool snitt = false; gX = dFdx(vO); gY = dFdy(vO); vec3 Ng = normalize(cross(dFdx(vP), dFdy(vP)));
#ifdef SNITT
  vec2 kq = P.xy - kX; float kr = length(kq), kR0 = snittR(P.z); gTk = kR0 < .004 ? 1. : sat((kr - kR0)/max(fwidth(kr), 1e-5) + .5); if(gTk <= .004) discard;
  if(!gl_FrontFacing){ snitt = true; gTk = 1.; vec3 D = -V; vec2 oq = cameraPosition.xy - kX; float A = dot(D.xy,D.xy), B = dot(oq,D.xy), C = dot(oq,oq) - kR0*kR0; float t = (-B + sqrt(max(B*B - A*C, 0.)))/max(A, 1e-6); P = cameraPosition + D*t; dist = t; N = vec3(-normalize(P.xy - kX), 0.); kr = kR0; }
#else
  if(!gl_FrontFacing) N = -N;
#endif
#ifdef KARNA
  if(vE < 0 && kind < 13 && P.y > 3.2){ if(uK.z < .167) discard; } // kåpans egen kant syns först när hålet är fullt
  else if(vE == 2 || vE < 0){ vec2 q = P.xz - uK.xy; float r = length(q), r0 = vE == 2 && P.y < 2.44 ? .232 : uK.z; if(P.y > 1.8 && kind < 13){ gTk = sat((r - r0)/max(fwidth(r), 1e-5) + .5); if(gTk <= .004) discard; } }
#endif
  float kant = length(fwidth(vN))/max(length(fwidth(vP)), 1e-5); kant = smoothstep(45., 130., kant)*smoothstep(9., 2., dist); // fasade kanter: där slits lacken
  triIn(N); vec3 O = vO; vec4 g = tri(tG, O, .37), g2 = tri(tG, O + 3.1, 1.9);
  float upp = max(N.y, 0.), sid = 1. - abs(N.y);
#ifdef SNITT
  if(snitt){ float an = atan(P.y - kX.y, P.x - kX.x); alb = vec3(.50,.49,.47); rough = .30 + .2*g2.g; metal = 1.; if(kind == 11){ vec2 uq = vec2(an*(kr/.0016), P.z/.0011); float fi = vnoise(uq*vec2(.09, 1.)) * .5 + vnoise(uq*vec2(.31, .55) + 7.)*.5, tuss = vnoise(vec2(an*kr*70., P.z*95.)), kol = smoothstep(.020, .0, min(P.z - 12.865, 12.965 - P.z)); alb = mix(vec3(.40,.36,.25)*(.45 + .75*fi)*(.72 + .5*tuss), vec3(.030,.024,.018), kol*(.55 + .4*tuss)); metal = 0.; rough = 1.; N = normalize(N + vec3(0.,0.,1.)*(fi-.5)*1.2 + vec3(-N.y, N.x, 0.)*(tuss-.5)*.9); } else N = normalize(N + (vec3(0., 0., 1.))*(vnoise(vec2(an*190., 1.)) - .5)*.30 + vec3(0.,0.,1.)*(vnoise(vec2(an*21., 4.)) - .5)*.12); } else
#endif
  if(kind == 0){ // lack: damm uppåt, oljiga rinningar nedåt, slitna kanter
    alb *= .86 + .26*g.r; float rin = smoothstep(.40, .70, g.a)*smoothstep(.36, .60, g.r + .2*(g2.r - .5))*sid; alb = mix(alb, alb*vec3(.50,.42,.32), rin*.55); rough = mix(rough, .26, rin*.5); float damm = upp*smoothstep(.35, .75, g2.r)*.35; alb = mix(alb, vec3(.17,.155,.13), damm*.7); rough = mix(rough, .75, damm);
    float olja = smoothstep(.58, .72, g.r*.7 + g2.r*.3); alb *= mix(vec3(1.), vec3(.40,.32,.21), olja*.62); rough = mix(rough, .15, olja*.65); rough *= .86 + .30*g2.g; float sl = kant*smoothstep(.40, .62, g2.r + .25*g2.g); alb = mix(alb, vec3(.33,.33,.32), sl*.75); metal = mix(metal, .85, sl*.6); rough = mix(rough, .34, sl);
    if(dist < 7.){ vec3 e = vec3(tri(tG, O, 6.).g, tri(tG, O + .5, 6.).g, tri(tG, O + 1.7, 6.).g) - .5; N = normalize(N + e*.030*smoothstep(7., 1.5, dist)); } }
  else if(kind == 15){ // målade skott: svetsade plåtar med svaga bucklor, smala rinningar under sömmarna, smuts mot durken
    bool vagg = sid > .5; vec2 q = vagg ? vec2(abs(N.x) > abs(N.z) ? O.z : O.x, O.y + .37) : O.xz; vec2 L = vec2(2.80, 1.86), c = floor(q/L), f = q - c*L, dk = min(f, L - f); float px = max(length(fwidth(q))*.7, .0015), hh = hash12(c + 3.7), som = smoothstep(.007 + px, .004, min(dk.x, dk.y))*min(1., .009/px);
    vec3 T = vagg ? normalize(cross(vec3(0.,1.,0.), N)) : vec3(1.,0.,0.), B = vagg ? vec3(0.,1.,0.) : vec3(0.,0.,1.); vec2 bk = vec2(sin(f.x*TAU/.8 + hh*2.), sin(f.y*TAU/1.86 + hh*7.))*.016 + (vec2(g.r, tri(tG, O + 5.7, .37).r) - .5)*.07; N = normalize(N + T*(bk.x + som*.30*sign(f.x - L.x*.5)*step(dk.x, dk.y)) + B*(bk.y + som*.30*sign(f.y - L.y*.5)*step(dk.y, dk.x)));
    alb *= .90 + .12*hh + .16*(g.r - .5); float un = L.y - f.y, run = vagg ? smoothstep(.56, .80, texture(tG, vec2(q.x*.62 + hh, q.y*.05)).a)*exp(-un/.42)*smoothstep(0., .02, un) : 0., sm = smoothstep(.50, .74, g.r + .14*(g2.r - .5)), fot = vagg ? smoothstep(1.3, .0, O.y)*(.5 + .7*g.r) : 0.; alb *= mix(vec3(1.), vec3(.50,.41,.31), sat(run*.75 + sm*.24 + fot*.45 + som*.35)); rough = clamp(rough*(.80 + .35*g2.g) - .10*run, .2, .9); }
  else if(kind == 1){ rough = clamp(rough*(.75 + .55*g2.g) + g2.b*.16, .08, 1.); alb *= .86 + .2*g.r; float smuts = smoothstep(.50, .75, g.r + .1*g2.r); alb = mix(alb, alb*vec3(.42,.35,.27), smuts*.5); rough = mix(rough, .42, smuts*.5); }
  else if(kind == 2){ vec3 q = O*.8; vec2 e = vec2(.015, 0.); float h0 = tri(tG, q, 1.).r; vec3 gr = vec3(tri(tG, q + e.xyy, 1.).r, tri(tG, q + e.yxy, 1.).r, tri(tG, q + e.yyx, 1.).r) - h0; N = normalize(N - gr*.55*(1. - .4*g.r)); rough = clamp(rough*(.8 + .5*g2.g) + g2.b*.10, .1, 1.); alb *= .84 + .2*g.r; float sm = smoothstep(.42, .7, g.a)*sid; alb *= mix(vec3(1.), vec3(.58,.50,.40), sm*.45); }
  else if(kind == 3){ if(upp > .7){ vec2 u = O.xz*8.333; vec4 d = textureGrad(tD, u, gX.xz*8.333, gY.xz*8.333); vec3 n = d.xyz*2.-1.; float ln = clamp(length(n), .6, 1.); N = normalize(vec3(n.x, n.z, n.y)); float slit = smoothstep(.25, .9, d.a); alb = mix(alb*vec3(.43,.46,.45), alb*.92, slit*.75 + .06); metal = mix(.12, 1., slit*.8 + .08*g2.r); rough = mix(.52, .25, slit); rough = min(sqrt(rough*rough + (1.-ln)*.9), 1.); float ol = smoothstep(.54, .72, g.r + .14*(g2.r-.5)); alb *= mix(vec3(1.), vec3(.42,.35,.27), ol*.7); rough = mix(rough, .13, ol*.75*(1.-slit*.5)); alb *= .75 + .4*g2.r; } }
  else if(kind == 4){ alb *= .8 + .5*g2.g; rough = clamp(rough + (g2.r-.5)*.25, .2, 1.); }
  else if(kind == 5){ float s = 1.; if(aux >= 64 && aux < 64 + NT) s = on[aux-64]; else if(aux == 50) s = lys.x*(.75 + .35*smoothstep(-.5, .5, sin(vO.z*5.))); else if(aux == 51) s = lys.y; else if(aux == 61) s = 1.6; else if(aux == 62) s = vE >= 0 ? eng[vE].x*2.5 : 0.; else if(aux == 63) s = vE >= 0 ? (1.-eng[vE].x)*1.4 : 1.4; emit = alb*s; alb = mix(vec3(.75), alb, .5)*.8; rough = .35; }
  else if(kind == 6){ vec2 q = (vC.rg*255./240.)*2.-1.; float r = length(q), a = atan(q.x, q.y); float id = floor(vC.b*255.+.5); alb = vec3(.86,.86,.82); float px = fwidth(q.x)*1.2; float tk = abs(fract(a/.2356 + .5) - .5)*.2356*r; float big = mod(floor(a/.2356 + .5), 5.) == 0. ? 1. : 0.; alb = mix(alb, vec3(.05), smoothstep(.018 + px, .018, tk)*step(mix(.80,.70,big), r)*step(r, .92)*step(abs(a), 2.45)); alb = mix(alb, vec3(.6,.03,.02), step(.93, r)*step(r, .985)*step(1.5, a)*step(a, 2.4)*.9); float run = vE >= 0 ? eng[vE].x : .5; float na = mix(-2.35, -1.0 + 2.2*hash11(id*3.7 + float(vE)), run) + run*.05*sin(uW*23. + id*5.); vec2 nd = vec2(sin(na), cos(na)); float nl = abs(q.x*nd.y - q.y*nd.x), al = dot(q, nd); alb = mix(alb, vec3(.02), smoothstep(.035 + px, .03, nl)*step(-.18, al)*step(al, .74)); alb = mix(alb, vec3(.05), smoothstep(.10 + px, .10, r)); if(r > 1.) alb = vec3(.1); rough = .06; }
  else if(kind == 7){ float bl = vnoise(O.xz*26. + O.y*31.); alb *= .78 + .25*bl; rough = clamp(rough*(.8 + .5*bl), .15, 1.); }
#ifdef DEKAL
  else if(kind == 8){ vec4 d = texture(tDek, vC.rg*255./240.); if(d.a < .5) discard; alb = d.rgb*(.8 + .25*g2.r); }
#endif
  else if(kind == 9){ vec3 q = O*vec3(9.); float h = vnoise3(q)*.6 + vnoise3(q*2.7)*.4; vec3 gr = vec3(vnoise3(q + vec3(.3,0,0)), vnoise3(q + vec3(0,.3,0)), vnoise3(q + vec3(0,0,.3))) - vnoise3(q); N = normalize(N - gr*.8); alb *= .55 + .7*h; }
#ifdef KARNA
  else if(kind == 13){ // snittet genom locket: gjutjärn, vattenrum och kanaler
    float an = atan(P.z - uK.y, P.x - uK.x); vec2 q = vec2(an*uK.z, P.y); vec2 c = vec2(abs(mod(an + .785, 1.5708) - .785)*uK.z, P.y - 2.69); float hal = length(max(abs(c) - vec2(.055, .075), 0.)) - .035; vec2 c2 = vec2(abs(mod(an, 1.5708) - .785)*uK.z, P.y - 2.56); hal = min(hal, length(c2) - .030); hal = min(hal, length(vec2(c2.x, P.y - 2.86)) - .016); float inn = smoothstep(.004, -.004, hal), kn = smoothstep(.010, .0, abs(hal)); alb = mix(vec3(.46,.45,.43), vec3(.05,.045,.04), inn); metal = mix(1., .2, inn); rough = mix(.34 + .2*g2.g, .5, inn); N = normalize(N + vec3(0.,1.,0.)*(vnoise(vec2(q.x*8., q.y*900.))-.5)*.35 + vec3(0.,1.,0.)*sign(c.y)*kn*.6*(1.-inn)); }
  else if(kind == 14){ float an = atan(P.z - uK.y, P.x - uK.x)*.23; vec2 q = vec2(an, P.y); float syn = smoothstep(.9, .25, length(fwidth(q))*1100.); float a = vnoise(rot2(.6)*q*vec2(40., 1400.)), b = vnoise(rot2(-.6)*q*vec2(40., 1400.)); alb = vec3(.36,.35,.34)*(.8 + .3*g.r); metal = 1.; rough = mix(.40, .30, syn); N = normalize(N + vec3(0.,1.,0.)*(a - b)*.26*syn); }
#endif
#ifdef SNITT
  if(!snitt && kind == 10){ // bordläggningen utifrån: vått, vitt och mörkblått stål
${PLAT}
    N = normalize(n); }
  if(!snitt && kind == 12){ vec2 q = P.xy*36.; q.x += .5*mod(floor(q.y), 2.); float r = length(fract(q)-.5); float px = fwidth(q.y); alb *= mix(1., .06, smoothstep(.24+px, .24-px, r)*smoothstep(1., .4, px)); }
#endif
  // ---- ocklusion och dis, uppskalade med djupet som vakt
  float ao = 1.; vec4 vol = vec4(0.); if(uCap < .5){ vec2 hs = vec2(textureSize(tVol, 0)), q = gl_FragCoord.xy*iRes*hs - .5, fr = fract(q); ivec2 i0 = ivec2(floor(q)), mx = ivec2(hs) - 1; float z = 1./gl_FragCoord.w, tw = 1e-5; ao = 1e-5; for(int k=0;k<4;k++){ ivec2 d = ivec2(k&1, k>>1), c = clamp(i0 + d, ivec2(0), mx); vec4 v = texelFetch(tVol, c, 0); vec2 bw = mix(1.-fr, fr, vec2(d)); float w = (bw.x*bw.y + 1e-3)/(1. + 60.*abs(v.a - z)/z); vol.rgb += v.rgb*w; ao += texelFetch(tAO, c, 0).r*w; tw += w; } vol /= tw; ao /= tw; }
  if(kind == 0 || kind == 1 || kind == 3 || kind == 15){ float kav = smoothstep(.75, .25, ao); alb *= mix(vec3(1.), vec3(.42,.36,.29), kav*.7); } // smuts samlas i vrårna
  vec3 F0 = mix(vec3(.04), alb, metal), dc = alb*(1.-metal), R = reflect(-V, N); float nv = max(dot(N,V), 1e-3), a = max(rough*rough, .004); vec3 dif = vec3(0.), spe = vec3(0.);
  vec3 bent = P + N*.02; float nara = mix(ao, 1., .25);
  for(int i=0;i<NT;i++){ vec3 C = tC[i]; if(C.r + C.g <= .001) continue; vec3 mm = .5*(tA[i].xyz + tB[i].xyz) - P; float d2 = dot(mm,mm), rv = tB[i].w > 0. ? tB[i].w : 9.; if(d2 > rv*rv) continue; vec3 dd = vec3(0.), ss = vec3(0.); ror(tA[i].xyz, tB[i].xyz, tA[i].w, C, bent, N, V, R, a, F0, dd, ss); float fr = sq(1. - sq(d2/(rv*rv))); dif += dd*fr; spe += ss*fr; }
  dif *= nara; spe *= mix(ao*ao, 1., .3); float sg = dot(Ng, V) < 0. ? -1. : 1.;
  for(int i=0;i<4;i++){ if(sC[i].r <= .001) continue; vec3 L = sP[i].xyz - P; float d2 = dot(L,L), d = sqrt(d2); L /= d; float nl = dot(N,L); if(nl <= 0.) continue; float k = kon(i, L); if(k <= .002) continue; k *= skugga(i, P, Ng*sg, nl); if(k <= 0.) continue; vec3 E = sC[i]*k/d2; dif += E*nl; spe += E*ggx(N, V, L, max(a, .02), F0)*PI; }
#ifdef SNITT
  for(int i=0;i<2;i++){ vec3 c = ringC[i]; if(c.r <= .0005) continue; float zr = i == 0 ? 14.285 : 12.91, rr = i == 0 ? kR.x : kR.z; for(int j=0;j<6;j++){ float an = (float(j)+.5)/6.*TAU; vec3 L = vec3(kX + vec2(cos(an), sin(an))*rr*.97, zr) - P; float d2 = dot(L,L) + .012; L /= sqrt(d2); float nl = abs(dot(N,L)); dif += c*nl/d2; spe += c*ggx(N, V, L, max(a,.05), F0)*PI/d2; } }
  if(P.z > 14.27 && !snitt){ vec3 L = normalize(vec3(-.55, .62, .56)); float nl = max(dot(N,L), 0.), lj = mix(.22, 1.35, smoothstep(-2.4, 2.1, (P.y - 6.)*.75 - (P.x - 8.6)*.80 + .25)); float lins = gVat.z*max(dot(gVat.xy, vec2(.66,-.75)), 0.); dif += vec3(.52,.68,1.)*(nl + lins*2.1)*lj*uUt; spe += vec3(.52,.68,1.)*(ggx(N, V, L, max(a,.012), F0) + 1.6*gVat.z*ggx(N, V, normalize(vec3(-.80,.16,.58)), .07, F0))*PI*uUt*1.5*lj;
    { vec2 kq2 = P.xy*vec2(1.5, 2.6) + vec2(uW*.10, -uW*.05); kq2 += vec2(vnoise(kq2*.8 + uW*.16), vnoise(kq2*.8 + 9. - uW*.13))*1.5; float k1 = 1. - abs(2.*vnoise(kq2 + uW*.12) - 1.), k2 = 1. - abs(2.*vnoise(kq2*1.7 - uW*.10 + 4.) - 1.), ka = 1.25*pow(k1, 11.)*(.35 + .65*k2) + .55*pow(k2, 16.)*(.3 + .7*k1); vec3 Lu = normalize(vec3(.1, -.72, .68)); dif += vec3(.36,.60,.92)*(.05 + 1.05*ka)*max(dot(N, Lu), 0.)*smoothstep(7.4, 4.8, P.y)*uUt*.62; } // havet kastar upp ljus på sidan
    vec3 h = R; dif += vec3(.05,.075,.12)*uUt*(.6+.4*N.y); spe += (mix(vec3(.02,.03,.05), vec3(.20,.27,.40), smoothstep(-.1,.7,h.y)) + vec3(.40,.52,.80)*smoothstep(.05,.75,-h.x)*gVat.z)*uUt*(F0 + (1.-F0)*pow(1.-nv,5.))*.8; ao = 1.; }
#endif
#ifdef KARNA
  { vec3 L = vec3(uK.x, 3.23, uK.y) - P; float d2 = dot(L,L) + .02; L /= sqrt(d2); float nl = max(dot(N,L), 0.); vec3 c = vec3(1.,.44,.14)*uK.w; if(vE < 0){ dif += c*nl/d2; spe += c*ggx(N, V, L, max(a,.05), F0)*PI/d2; vec3 L2 = cameraPosition - P; float e2 = dot(L2,L2) + .03; L2 /= sqrt(e2); vec3 c2 = vec3(.62,.76,1.)*uKl; dif += c2*max(dot(N,L2),0.)/e2; spe += c2*ggx(N, V, L2, max(a,.05), F0)*PI/e2; } }
#endif
  float inne = 1.;
#ifdef SNITT
  inne = P.z > 14.27 && !snitt ? 0. : P.z > 13.0 ? .16*smoothstep(0., .6, kR.z) + .02 : 1.;
#endif
#ifdef KARNA
  if(kind >= 13) inne = .5*smoothstep(2.0, 3.0, P.y);
#endif
  vec3 eD = (uCap > 1.5 ? vec3(.0) : omg(N, 1.))*PI + amb, eS = uCap > 1.5 ? amb*.3 : omg(rumR(P, R), rough);
  vec4 c0 = vec4(-1,-.0275,-.572,.022), c1 = vec4(1,.0425,1.04,-.04); vec4 r4 = rough*c0 + c1; float a4 = min(r4.x*r4.x, exp2(-9.28*nv))*r4.x + r4.y; vec2 ab = vec2(-1.04,1.04)*a4 + r4.zw;
  so = clamp(pow(nv + ao, exp2(-16.*rough - 1.)) - 1. + ao, 0., 1.);
  vec3 col = dc/PI*(dif + eD*ao*ao*inne) + spe/PI + eS*(F0*ab.x + ab.y)*so*inne + emit;
#ifdef SNITT
  { float zz = P.z > 14.2 ? kH.x : kH.y; float dd = snitt ? 0. : max(kr - kR0, 0.); float T = zz*exp(-dd/(.045)); bool tunn = P.z > 14.2 || P.z < 13.02; if(tunn && kind != 11 && T > 700.){ float nz = .82 + .36*vnoise(vec2(atan(kq.y,kq.x)*60., P.z*300.)); T *= mix(1., nz, .25); col += blackbody(T)*pow(T/1500., 9.)*3.2; } if(tunn && kind == 11 && zz > 900.) col += blackbody(1300.)*.6*smoothstep(900., 1500., zz)*pow(g2.g, 3.); if(!snitt && tunn){ float sot = smoothstep(.16, .0, dd); col *= mix(1., .18, sot*smoothstep(.0,.2,kR0)); } }
#endif
#ifdef KARNA
  if(vE == 2 || vE < 0){ float r = max(length(P.xz - uK.xy) - uK.z, 0.), zz = uK.w > 0. ? 760. + 960.*pow(min(uK.w*3.4, 1.), .7) : 0.; if(vE == 2 && P.y > 3.225 && uK.z > .001) col *= mix(1., .10, smoothstep(.034, .004, r + .010*(g2.r - .5))); // lacken är bränd närmast snittet
    float T = zz*exp(-r/.036)*(vE < 0 ? smoothstep(3.12, 3.27, P.y)*.12 + .88 : 1.)*(.96 + .08*vnoise(vec2(atan(P.z - uK.y, P.x - uK.x)*40., P.y*160.))); if(P.y > (vE < 0 ? 3.2 : 3.225) && T > 700.) col += blackbody(T)*pow(T/1500., 9.)*3.; }
#endif
  if(uCap < .5){ float T = exp(-dist*uDis);
#ifdef SNITT
    if(P.z > 14.27) T = 1.;
#endif
    col = col*T + vol.rgb; }
  o = vec4(min(col, vec3(90.)), gTk); }`;

// ---------- pass ----------
export class Passen {
  constructor(ctx, ljus) {
    this.ctx = ctx; const V = (value) => ({ value }), q = ctx.q.name; this.div = q === 'ultra' ? 1.5 : 2; const steg = { ultra: 40, high: 22, med: 16, low: 10 }[q];
    const DEP = /* glsl */`uniform sampler2D tZ; uniform mat4 pI; float zv(vec2 u){ vec4 q = pI*vec4(0., 0., texture(tZ, u).r*2.-1., 1.); return -q.z/q.w; } vec3 vp(vec2 u){ vec4 q = pI*vec4(u*2.-1., texture(tZ, u).r*2.-1., 1.); return q.xyz/q.w; }`;
    // omgivningsocklusion, horisonter i skärmrymd (GTAO)
    this.ao = new Pass(/* glsl */`${DEP} uniform vec2 px; uniform float sk, jit; const int NS = ${q === 'ultra' ? 4 : 2}, NK = ${q === 'low' ? 3 : 5};
      float ig(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
      void main(){ vec3 P = vp(vUv); if(-P.z > 60.){ o = vec4(1.); return; } vec3 r = vp(vUv + vec2(px.x,0)) - P, l = P - vp(vUv - vec2(px.x,0)), u = vp(vUv + vec2(0,px.y)) - P, d = P - vp(vUv - vec2(0,px.y)); vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d; vec3 N = normalize(cross(dx, dy)), V = normalize(-P); if(dot(N,V) < 0.) N = -N;
        float R = .75, rs = clamp(R*sk/(-P.z), 3.*px.y, .28); float n1 = ig(gl_FragCoord.xy + jit*97.), n2 = fract(n1*7.13 + ig(gl_FragCoord.yx + 13.)); float vis = 0.;
        for(int s=0;s<NS;s++){ float ph = (float(s) + n1)*PI/float(NS); vec2 om = vec2(cos(ph), sin(ph)); vec3 dv = vec3(om, 0.), od = dv - dot(dv,V)*V, ax = normalize(cross(dv, V)); vec3 pn = N - ax*dot(N,ax); float pl = length(pn), sg = sign(dot(od, pn)), cn = clamp(dot(pn,V)/pl, 0., 1.), n = sg*acos(cn); float hh[2];
          for(int k=0;k<2;k++){ float si = k == 0 ? -1. : 1., ch = cos(n + si*PI*.5); for(int j=0;j<NK;j++){ float t = (float(j) + n2)/float(NK); t = t*t + .004; vec2 uv = vUv + om*si*t*rs*vec2(px.x/px.y, 1.); vec3 S = vp(uv) - P; float ln = length(S); float c = dot(S/ln, V), w = clamp(1.6 - 1.6*ln/R, 0., 1.); ch = max(ch, mix(cos(n + si*PI*.5), c, w)); } hh[k] = si*acos(clamp(ch,-1.,1.)); }
          float h0 = n + max(hh[0] - n, -PI*.5), h1 = n + min(hh[1] - n, PI*.5); vis += pl*((cn + 2.*h0*sin(n) - cos(2.*h0 - n)) + (cn + 2.*h1*sin(n) - cos(2.*h1 - n)))*.25; }
        vis /= float(NS); o = vec4(vec3(pow(clamp(vis, 0., 1.), 1.25)), 1.); }`, { tZ: V(null), pI: V(new THREE.Matrix4()), px: V(new THREE.Vector2()), sk: V(1), jit: V(0) });
    this.blur = new Pass(/* glsl */`${DEP} uniform sampler2D t; uniform vec2 d; uniform float rad; void main(){ float z = zv(vUv), tw = 1.; vec4 s = texture(t, vUv); float a0 = s.a; for(int i=-3;i<=3;i++){ if(i == 0) continue; vec2 u = vUv + d*float(i)*rad; float zz = zv(u); float w = exp(-float(i*i)*.13)*smoothstep(.06 + z*.02, 0., abs(zz - z)); s += texture(t, u)*w; tw += w; } o = vec4((s/tw).rgb, a0); }`, { tZ: V(null), pI: V(new THREE.Matrix4()), t: V(null), d: V(new THREE.Vector2()), rad: V(1) });
    // ljuset i diset: glöd runt rören i sluten form, och strålar från de fyra strålkastarna genom skuggkartorna. Djupet följer med i alfa.
    this.vol = new Pass(/* glsl */`${LJUS}${DIS}${DEP} uniform highp sampler3D tN3; uniform mat4 cW; uniform vec3 cP; uniform float jit, dis, disL, uW, zut; uniform vec4 puff[3];
      void main(){ vec3 p = vp(vUv); vec3 W = (cW*vec4(p, 1.)).xyz, D = W - cP; float L = length(D); D /= L; float t0 = 0.; o = vec4(0., 0., 0., -p.z); if(zut > 0. && cP.z > 12.8){ if(D.z >= -.001) return; t0 = (cP.z - 12.8)/-D.z; if(t0 >= L) return; } L = min(L, t0 + 32.); const int N = ${steg}; float n = fract(ign(gl_FragCoord.xy) + jit*.754877); vec3 c = disRor(cP, D, t0, L, disL);
        for(int i=0;i<N;i++){ float u0 = (float(i))/float(N), u1 = (float(i)+1.)/float(N); u0 *= sqrt(u0); u1 *= sqrt(u1); float ds = (u1-u0)*(L-t0), t = t0 + (u0 + (u1-u0)*n)*(L-t0); vec3 q = cP + D*t; float den = .25 + 1.5*textureLod(tN3, q*.085 + vec3(uW*.006, -uW*.004, uW*.005), 0.).r; for(int k=0;k<3;k++){ if(puff[k].w <= 0.) continue; vec3 r = q - puff[k].xyz; float rr = .30 + 1.5*(1.-exp(-puff[k].w*1.1)); float f = exp(-dot(r,r)/(rr*rr)*2.)*exp(-puff[k].w*1.3)*smoothstep(0.,.08,puff[k].w); if(f > .002) den += f*50.*smoothstep(.40,.70, textureLod(tN3, q*.45 - vec3(0., puff[k].w*.25, 0.), 0.).g); }
          for(int k=0;k<4;k++){ if(sC[k].r <= .001) continue; vec3 l = sP[k].xyz - q; float d2 = dot(l,l); l /= sqrt(d2); float kk = kon(k, l); if(kk <= .001) continue; kk *= skugga1(k, q); float mu = dot(D, l), g = .55; float ph = (1.-g*g)/pow(1.+g*g-2.*g*mu, 1.5)*.0796*.8 + .0159; c += sC[k]*disK[k]*kk*ph/d2*den*dis*ds*exp(-t*dis*.7); } }
        o.rgb = c; }`.replace('uniform vec4 puff[3];', 'uniform vec4 puff[3]; uniform float disK[4];'), { ...ljus, tN3: V(brus3D(ctx)), tZ: V(null), pI: V(new THREE.Matrix4()), cW: V(new THREE.Matrix4()), cP: V(new THREE.Vector3()), jit: V(0), dis: V(0.02), disL: V(.03), disK: V([1, 1, 1, 1]), uW: V(0), zut: V(1), puff: V([0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0))) });
  }
  size(w, h) { const W = Math.ceil(w / this.div), H = Math.ceil(h / this.div); if (this.w === W && this.h === H) return; this.w = W; this.h = H; this.dispose(); this.Z = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.Z.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.a = hdrTarget(W, H, { type: THREE.UnsignedByteType }); this.b = hdrTarget(W, H, { type: THREE.UnsignedByteType }); this.v = hdrTarget(W, H); this.v2 = hdrTarget(W, H); }
  // djupet är ritat till this.Z. Räkna ocklusion och strålar.
  run(cam, w, jit, zut) { const r = this.ctx.r, pI = cam.projectionMatrixInverse, W = this.w, H = this.h; for (const p of [this.ao, this.blur, this.vol]) { p.u.tZ.value = this.Z.depthTexture; p.u.pI.value.copy(pI); }
    const A = this.ao.u; A.px.value.set(1 / W, 1 / H); A.sk.value = cam.projectionMatrix.elements[5] * .5; A.jit.value = jit; this.ao.render(r, this.a); const B = this.blur.u; B.rad.value = 1; B.t.value = this.a.texture; B.d.value.set(1 / W, 0); this.blur.render(r, this.b); B.t.value = this.b.texture; B.d.value.set(0, 1 / H); this.blur.render(r, this.a);
    const U = this.vol.u; U.cW.value.copy(cam.matrixWorld); U.cP.value.setFromMatrixPosition(cam.matrixWorld); U.jit.value = jit; U.uW.value = w; U.zut.value = zut; this.vol.render(r, this.v); B.rad.value = 1.4; B.t.value = this.v.texture; B.d.value.set(1 / W, 0); this.blur.render(r, this.v2); B.t.value = this.v2.texture; B.d.value.set(0, 1 / H); this.blur.render(r, this.v); }
  dispose() { for (const k of ['Z', 'a', 'b', 'v', 'v2']) this[k]?.dispose(); }
}
