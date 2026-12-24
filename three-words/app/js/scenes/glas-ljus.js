// Gemensamt för glasfartyget: uniforms och GLSL som alla delar läser. Meter, +x förut, +y upp, +z styrbord, y = 0 är vattenytan.
import * as THREE from 'three';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { SKY_GLSL } from '../lib/sky.js';

export const NL = 7; // strömmarnas eget ljus på glaset: tankar, maskinrum, skorsten, plym, axlar, moln om styrbord, moln om babord
const V = (value) => ({ value }), v3 = (...a) => new THREE.Vector3(...a), arr = (n, f) => Array.from({ length: n }, f);
export const glasU = (sky) => ({ ...sky,
  uW: V(0), uT: V(0), uPix: V(1000), uRes: V(new THREE.Vector2(1280, 720)), uFw: V(v3(0, 0, -1)), uRi: V(v3(1, 0, 0)), uUp: V(v3(0, 1, 0)), uTan: V(new THREE.Vector2(.5, .28)), uCam: V(v3()),
  uLens: V(new THREE.Vector4(0, 0, 0, 0)),                                     // kamerans höjd över ytan delat med rutans avstånd, vågornas höjd i rutan, 1 när linsen är delad
  uLa: V(arr(NL, () => new THREE.Vector4(0, 0, 0, 10))), uLb: V(arr(NL, () => v3(1, 0, 0))), uLc: V(arr(NL, () => v3())),
  uKall: V(1), uGlas: V(1), uSpegel: V(0), uSida: V(1),                        // linjernas styrka, skivornas styrka, 1 när spegelbilden ritas, 1 när hon ses rakt från sidan med linsen i vattnet
  uGas: V(0), uFart: V(1),                                                     // hur mycket som går genom rören, och hur fort hon går
  uVatten: V(v3(.020, .070, .125)), uDjup: V(v3(.004, .014, .034)),            // havets ljus nära ytan och längre ned
});

export const GLAS_KROPP = /* glsl */`
#define NL ${NL}
uniform float uW, uT, uPix, uKall, uGlas, uSpegel, uSida, uGas, uFart; uniform vec2 uRes, uTan; uniform vec3 uFw, uRi, uUp, uCam, uVatten, uDjup; uniform vec4 uLens; uniform vec4 uLa[NL]; uniform vec3 uLb[NL], uLc[NL];
const vec3 KALL = vec3(.62, .80, 1.), VARM = vec3(1., .60, .27), KVALL = vec3(.30, .125, .060), GULD = vec3(1., .52, .075);
// linsen står halvt under vatten i början. Positivt värde: bildpunkten ser in i vattnet direkt. Måttet är bildpunkter från vattenlinjen
float linsvag(float s){ return sin(s*7.1 + uW*.62)*.50 + sin(s*15.7 - uW*.93 + 1.3)*.30 + sin(s*34. + uW*1.45 + 4.)*.13 + sin(s*71. - uW*2.2)*.05; }
float under(vec2 px){ if(uLens.z < .5) return -1e4; vec2 n = px/uRes*2. - 1.; float dy = uFw.y + uRi.y*n.x*uTan.x + uUp.y*n.y*uTan.y; return (uLens.y*linsvag(n.x*uTan.x) - uLens.x - dy)/uTan.y*uRes.y*.5; }
// kvällshimlen som glaset speglar och bryter: glöden där solen gick ned, och mitt emot den ett svalt blått band ovanför jordens skugga
vec3 kvallshimmel(vec3 d){ float y = max(d.y, 0.), m = dot(normalize(d.xz + 1e-5), normalize(sSun.xz + 1e-5)); return skyGrad(vec3(d.x, y, d.z)) + KVALL*exp(-y*30.)*pow(sat(m), 9.) + vec3(.050, .092, .150)*exp(-sq((y - .12)/.07))*sat(.15 - m); }
// ljuset från strömmarna, som faller på glaset
vec3 stromljus(vec3 P){ vec3 s = vec3(0.); for(int i = 0; i < NL; i++){ vec3 a = uLa[i].xyz, ab = uLb[i] - a, q = P - a; vec3 d = q - ab*sat(dot(q, ab)/max(dot(ab, ab), 1e-3)); s += uLc[i]/(1. + dot(d, d)/(uLa[i].w*uLa[i].w)); } return s; }
// samma ljus spritt i vattnet: närmaste avståndet mellan blicken och varje ström
vec3 vattensken(vec3 rd){ vec3 s = vec3(0.); for(int i = 0; i < NL; i++){ if(i == 2 || i == 3 || i == 6) continue; vec3 a = uLa[i].xyz, u = uLb[i] - a, w = uCam - a; float b = dot(u, rd), c = dot(u, u), d = dot(u, w), e = dot(rd, w), D = max(c - b*b, 1e-3); float m = sat((d - b*e)/D), l = max(m*b - e, 0.); vec3 q = uCam + rd*l - a - u*m; vec3 r = uLa[i].w*vec3(.85, 1.15, 1.35); float q2 = dot(q, q); s += uLc[i]*(1./(1. + q2/(r*r)) + .13/(1. + q2/(r*r*20.))); } return s; } // rött slocknar först i vatten
// vattnet: ljust och blått vid ytan, dovare nedåt. rd är blickens riktning
vec3 vattenfarg(vec3 rd){ float n = max(-rd.y, 0.); float s = sq(dot(normalize(rd.xz + 1e-5), normalize(sSun.xz + 1e-5))*.5 + .5); return mix(uDjup, uVatten*(.75 + .8*s), 1./(1. + n*n*9. + n*2.6)); }
`;
export const GLAS = COMMON + HASH + NOISE + SKY_GLSL + GLAS_KROPP;
