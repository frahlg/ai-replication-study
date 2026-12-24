// Himmel. En GLSL-funktion sky(dir, rough) som både himlakupolen och havets speglingar använder.
// Färgerna är valda för hand per ljusläge (natt, gryning, dag, skymning) och kan blandas mjukt.
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';

const c = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k); // hex i sRGB, sparas linjärt
// sun: riktning mot sol eller måne, som [azimut, höjd] i grader (0 = norr/−z, 90 = öst/+x)
export const SKY = {
  night:  { zen: c('#060a15', .5), mid: c('#0c1526', .65), hor: c('#1b2838', .8), horSun: c('#2b3a4b', 1.0), sun: [205, 24], sunCol: c('#cfe0ff', 1.0), halo: .10, stars: 1, cloud: .34, cloudLit: c('#24344f', .9), cloudDark: c('#070c18', .6), moon: 1, haze: .8 },
  deep:   { zen: c('#02040a', .5), mid: c('#040914', .6), hor: c('#0a1424', .7), horSun: c('#101c30', .8), sun: [205, 30], sunCol: c('#b9cdf2', .5), halo: .05, stars: 1.2, cloud: .2, cloudLit: c('#131c2c', .8), cloudDark: c('#04070e', .5), moon: 0, haze: .8 },
  dawn:   { zen: c('#4d6a9c', .55), mid: c('#c39bb0', .75), hor: c('#f0b7a0', 1.0), horSun: c('#ffc58a', 1.9), sun: [118, 5], sunCol: c('#ffb27a', 9), halo: .55, stars: 0, cloud: .56, cloudLit: c('#ffb6a0', 1.35), cloudDark: c('#7d7ba0', .62), moon: 0, haze: 1 },
  blue:   { zen: c('#16294f', .6), mid: c('#3c5682', .7), hor: c('#8d96ad', .8), horSun: c('#e2a890', 1.1), sun: [112, -2], sunCol: c('#ff9a66', 1.2), halo: .35, stars: .25, cloud: .5, cloudLit: c('#b78e9b', .8), cloudDark: c('#2c3a5c', .55), moon: 0, haze: 1 },
  day:    { zen: c('#2f63ad', .9), mid: c('#7fa9d6', 1.1), hor: c('#cfdfe9', 1.35), horSun: c('#f2ead6', 1.6), sun: [150, 34], sunCol: c('#fff1d6', 14), halo: .25, stars: 0, cloud: .5, cloudLit: c('#ffffff', 1.5), cloudDark: c('#8fa3b8', .95), moon: 0, haze: 1 },
};
export const dirOf = ([az, el]) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
export function mixSky(a, b, u) {
  const o = {}; const A = typeof a === 'string' ? SKY[a] : a, B = typeof b === 'string' ? SKY[b] : b;
  for (const k in A) { const x = A[k], y = B[k]; o[k] = x.isColor ? x.clone().lerp(y, u) : Array.isArray(x) ? x.map((v, i) => v + (y[i] - v) * u) : x + (y - x) * u; }
  return o;
}

export const SKY_UNIFORMS = () => ({
  sZen: { value: new THREE.Color() }, sMid: { value: new THREE.Color() }, sHor: { value: new THREE.Color() }, sHorSun: { value: new THREE.Color() },
  sSun: { value: new THREE.Vector3(0, 1, 0) }, sSunCol: { value: new THREE.Color() }, sHalo: { value: 0 }, sStars: { value: 0 }, sCloud: { value: 0 }, sCloudLit: { value: new THREE.Color() }, sCloudDark: { value: new THREE.Color() }, sMoon: { value: 0 }, sTime: { value: 0 }, sHaze: { value: 1 },
});
export function setSky(u, st, w = 0) {
  if (typeof st === 'string') st = SKY[st];
  u.sZen.value.copy(st.zen); u.sMid.value.copy(st.mid); u.sHor.value.copy(st.hor); u.sHorSun.value.copy(st.horSun); u.sSun.value.copy(dirOf(st.sun)); u.sSunCol.value.copy(st.sunCol);
  u.sHalo.value = st.halo; u.sStars.value = st.stars; u.sCloud.value = st.cloud; u.sCloudLit.value.copy(st.cloudLit); u.sCloudDark.value.copy(st.cloudDark); u.sMoon.value = st.moon; u.sHaze.value = st.haze; u.sTime.value = w;
}

export const SKY_GLSL = /* glsl */`
uniform vec3 sZen, sMid, sHor, sHorSun, sSun, sSunCol, sCloudLit, sCloudDark; uniform float sHalo, sStars, sCloud, sMoon, sTime, sHaze;
vec3 skyGrad(vec3 d){ float y = max(d.y, 0.); vec2 h = normalize(d.xz + 1e-5), sh = normalize(sSun.xz + 1e-5); float side = clamp(dot(h, sh)*.5 + .5, 0., 1.);
  vec3 hor = mix(sHor, sHorSun, pow(side, 3.5));
  vec3 col = mix(sZen, sMid, exp(-y*3.4)); col = mix(col, hor, exp(-y*9.5)*.95);
  float g = max(dot(d, normalize(sSun)), 0.); col += sSunCol*sHalo*(pow(g, 6.)*.05 + pow(g, 48.)*.10 + pow(g, 400.)*.25);
  return col; }
float cloudField(vec2 p, int oct){ float a = .5, s = 0.; for(int i=0;i<6;i++){ if(i>=oct) break; s += a*vnoise(p); p = M2*p + vec2(1.7,-2.3); a *= .5; } return s; }
vec3 skyClouds(vec3 d, vec3 col, int oct){ if(sCloud <= .001 || d.y < .004) return col;
  vec2 p = d.xz/(d.y + .16)*1.15 + vec2(sTime*.0035, sTime*.0016); p.x *= .62;
  float n = cloudField(p + 2.*vec2(cloudField(p*.6+4.,3), 0.), oct); float cov = 1. - sCloud; float m = smoothstep(cov, cov + .26, n);
  vec2 ld = normalize(sSun.xz+1e-5)*.16; float n2 = cloudField(p + ld + 2.*vec2(cloudField(p*.6+4.,3), 0.), max(oct-1,2));
  float lit = sat(.5 + (n - n2)*3.2); float g = max(dot(d, normalize(sSun)), 0.);
  vec3 cc = mix(sCloudDark, sCloudLit, lit*(.45 + .55*(1.-m*.6))) + sSunCol*pow(g, 10.)*.05*(1.-m);
  float fade = smoothstep(.004, .10, d.y); return mix(col, cc, m*.82*fade); }
vec3 skyStars(vec3 d){ vec3 s = vec3(0.); if(sStars <= .001 || d.y < 0.) return s;
  for(int k=0;k<2;k++){ float sc = k==0 ? 110. : 230.; vec3 q = d*sc; vec3 id = floor(q); vec3 h = hash33(id + float(k)*17.); vec3 f = fract(q) - .5 - (h-.5)*.6; float r = length(f);
    float mag = pow(hash13(id*1.7+3.1), k==0 ? 90. : 46.); float tw = .8 + .2*sin(sTime*(1.5+h.x*3.) + h.y*40.); s += mag*tw*exp(-r*r*(k==0?150.:70.))*mix(vec3(.75,.85,1.), vec3(1.,.88,.7), h.z)*(k==0?4.2:1.1); }
  float band = exp(-sq(dot(d, normalize(vec3(.55,.35,.75)))*3.2)); s += vec3(.5,.6,.85)*band*.007*(.4+1.2*fbm(d.xz*7./(d.y+.4)));
  return s*sStars*smoothstep(.0, .22, d.y); }
vec3 skyMoon(vec3 d){ if(sMoon <= .001) return vec3(0.); vec3 L = normalize(sSun); float g = dot(d, L); float r = acos(clamp(g,-1.,1.))/.0105; if(r > 14.) return vec3(0.);
  vec3 t = normalize(cross(L, vec3(0,1,0))), b = cross(t, L); vec2 p = vec2(dot(d,t), dot(d,b))/.0105; float m = smoothstep(1.02, .97, r); float mar = .72 + .5*fbm(p*2.1+5.) - .25*smoothstep(.45,.7,vnoise(p*1.5+2.));
  return (vec3(1.,.96,.88)*m*mar*7. + vec3(.55,.7,1.)*.16*exp(-r*.55))*sMoon; }
// full himmel. rough 0 = kupolen, >0 = för speglingar (billigare och mjukare, utan skiva)
vec3 sky(vec3 d, float rough){ vec3 col = skyGrad(d); if(rough <= 0.){ col += skyStars(d); col = skyClouds(d, col, 6); col += skyMoon(d)*(1.-smoothstep(.2,.9,sCloud)*.4); if(sMoon < .5){ float g = dot(d, normalize(sSun)); col += sSunCol*smoothstep(.99990,.99996,g)*step(0., sSun.y+.004); } } else col = skyClouds(d, col, rough > .3 ? 2 : 4); return col; }
`;

export class SkyDome {
  constructor(uniforms) {
    this.u = uniforms;
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms,
      vertexShader: `out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `precision highp float; in vec3 vD; out vec4 o; ${COMMON}${HASH}${NOISE}${SKY_GLSL} void main(){ vec3 d = normalize(vD); vec3 q = d; q.y = max(q.y, 0.); vec3 col = sky(normalize(q), 0.); o = vec4(col, 1.); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1000;
  }
}
