// Kameraräls: nyckelpunkter i tid, mjuk Hermite-kurva mellan dem (jämn fart genom punkterna).
import * as THREE from 'three';
import { clamp, lerp, fbm1 } from './math.js';

// keys: [{ t, p:[x,y,z], l:[x,y,z], f: fov, r: rullning i radianer, stop: true om kameran ska stå still här }]
export function rail(keys) {
  const K = keys.map((k) => ({ f: 40, r: 0, stop: false, ...k })).sort((a, b) => a.t - b.t);
  const n = K.length;
  const vec = (k) => [...k.p, ...k.l, k.f, k.r];
  const V = K.map(vec), D = V[0].length;
  // tangenter: viktad differens över ojämna steg, noll där kameran ska stanna eller i ändarna
  const T = V.map((v, i) => {
    if (n < 2 || K[i].stop || i === 0 || i === n - 1) return new Array(D).fill(0);
    const h0 = K[i].t - K[i - 1].t, h1 = K[i + 1].t - K[i].t;
    return v.map((x, d) => { const a = (x - V[i - 1][d]) / h0, b = (V[i + 1][d] - x) / h1; return (a * h1 + b * h0) / (h0 + h1); });
  });
  return (t) => {
    let v;
    if (t <= K[0].t) v = V[0];
    else if (t >= K[n - 1].t) v = V[n - 1];
    else {
      let i = 0; while (t > K[i + 1].t) i++;
      const h = K[i + 1].t - K[i].t, u = (t - K[i].t) / h, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      v = V[i].map((a, d) => h00 * a + h10 * h * T[i][d] + h01 * V[i + 1][d] + h11 * h * T[i + 1][d]);
    }
    return { p: v.slice(0, 3), l: v.slice(3, 6), f: v[6], r: v[7] };
  };
}

const UP = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Spherical();

// Lägg kameran på plats. opt.hand = handhållen darrning (m), opt.w = världstid, opt.orbit = publikens vridning.
export function aim(cam, k, opt = {}) {
  const { hand = 0, w = 0, seed = 0, orbit = null, aspectFit = 0 } = opt;
  cam.position.set(k.p[0], k.p[1], k.p[2]);
  _f.set(k.l[0], k.l[1], k.l[2]);
  if (orbit && (orbit.yaw || orbit.pitch || orbit.dolly)) {
    _o.copy(cam.position).sub(_f); _s.setFromVector3(_o);
    _s.theta += orbit.yaw; _s.phi = clamp(_s.phi + orbit.pitch, 0.06, Math.PI - 0.06); _s.radius *= Math.exp(orbit.dolly || 0);
    _o.setFromSpherical(_s); cam.position.copy(_f).add(_o);
    if (opt.floor !== undefined) cam.position.y = Math.max(cam.position.y, opt.floor);
  }
  if (hand) {
    const s = w * 0.55;
    cam.position.x += fbm1(s, seed + 1) * hand; cam.position.y += fbm1(s, seed + 2) * hand * 0.8; cam.position.z += fbm1(s, seed + 3) * hand;
    _f.x += fbm1(s * 0.8, seed + 4) * hand * 1.4; _f.y += fbm1(s * 0.8, seed + 5) * hand;
  }
  cam.up.copy(UP); cam.lookAt(_f);
  if (k.r) { _q.setFromAxisAngle(_r.set(0, 0, 1), k.r); cam.quaternion.multiply(_q); }
  // på smala skärmar: öppna bildvinkeln så att motivet får plats på bredden
  let fov = k.f;
  if (cam.aspect < 1.6) { const want = 2 * Math.atan(Math.tan((k.f * Math.PI) / 360) * Math.min(1.6 / cam.aspect, aspectFit || 1.75)); fov = (want * 180) / Math.PI; }
  cam.fov = clamp(fov, 4, 110);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  return cam;
}
export { lerp };
