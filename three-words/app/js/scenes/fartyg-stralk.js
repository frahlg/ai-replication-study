// Strålkastarna på skorstenen och masten. Fartygets lampor sitter redan där. Här får de kasta riktiga käglor uppåt, som på fotona från Stadsgården om natten.
// Flaggan halas vid solnedgången. Då är stången bar, som på samma foton.
import * as THREE from 'three';

const N = 14, KROK = 'vec3 c = belys(Y, P, Ng, V);', DEKL = 'void main(){ vec3 P = vP, V = uCam - P;';
const GLSL = /* glsl */`uniform vec4 uStr[${N}]; uniform vec3 uStrM[${N}]; uniform float uFlagg;
vec3 stralk(vec3 a, vec3 n, vec3 P){ if(P.y < 31.6 || uTand <= 0.) return vec3(0.); float e = 0.; for(int i=0;i<${N};i++){ if(uStr[i].w <= 0.) continue; vec3 l = uStr[i].xyz - P; float d2 = dot(l, l); l /= sqrt(d2); float b = max(dot(-l, uStrM[i]), 0.); b *= b; e += uStr[i].w*b*b*b*max(dot(n, l), 0.)/(d2 + .5); } if(P.x < 0.) e *= smoothstep(40.2, 38.8, P.y); return a*e*vec3(1., .85, .63)*uTand*(1. - uDag); }
`;

export function stralkastare(ship) {
  const m = ship.kropp.material, s = m.fragmentShader; if (!s.includes(KROK) || !s.includes(DEKL)) return console.warn('fartyg: hittade inte platsen för strålkastarna'), (ship.flagga = { value: 1 });
  const ip = ship.lampor.geometry.attributes.iP, pos = Array.from({ length: N }, () => new THREE.Vector4()), mal = Array.from({ length: N }, () => new THREE.Vector3(0, 1, 0)); let n = 0;
  for (let i = 0; i < ip.count && n < N; i++) {
    const x = ip.getX(i), y = ip.getY(i), z = ip.getZ(i), sk = x > -42 && x < -20 && y > 32 && y < 36, ma = x > 26 && x < 29.5 && y > 31 && y < 34; if (!sk && !ma) continue;
    pos[n].set(x, y, z, ma ? 420 : x > -23 ? 105 : 52); mal[n].set(...(ma ? [21, 37.5, 0] : x > -23 ? [-30.5, 38.6, z * .3] : [x * .4 - 19.6, 38.6, Math.sign(z) * 2.7])).sub(new THREE.Vector3(x, y, z)).normalize(); n++; }
  m.uniforms = { ...m.uniforms, uStr: { value: pos }, uStrM: { value: mal }, uFlagg: (ship.flagga = { value: 0 }) }; m.fragmentShader = s.replace(DEKL, GLSL + DEKL.replace('{', '{ if(vK.x == 7 && uFlagg < .5) discard;')).replace(KROK, KROK + ' c += stralk(Y.a, Y.n, P);'); m.needsUpdate = true; return ship.flagga;
}
