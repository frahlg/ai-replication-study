// Delade GLSL-bitar. Klistras in i egna shaders med ${NOISE} och så vidare.
export const COMMON = /* glsl */`
#ifndef PI
#define PI 3.14159265359
#endif
#define TAU 6.28318530718
#define sat(x) clamp(x, 0.0, 1.0)
float sq(float x){ return x*x; }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;
// hash11 till hash33: Dave Hoskins, "Hash without Sine", MIT. Se app/vendor/shaders/LICENSE
export const HASH = /* glsl */`
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec2 hash21(float p){ vec3 p3 = fract(vec3(p) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash31(float p){ vec3 p3 = fract(vec3(p) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
vec3 hash32(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
`;
// ghash och gnoise3: Inigo Quilez, "Noise - gradient - 3D", MIT. Se app/vendor/shaders/LICENSE
export const NOISE = /* glsl */`
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1,0,0)), f.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), f.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), f.x), f.y), f.z); }
const mat2 M2 = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vnoise(p); p = M2*p + 3.7; a *= .5; } return s; }
float fbm3(vec3 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vnoise3(p); p = p*2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return s; }
// gradientbrus i 3D (Quilez)
vec3 ghash(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1. + 2.*fract(sin(p)*43758.5453123); }
float gnoise3(vec3 p){ vec3 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  return mix(mix(mix(dot(ghash(i), f), dot(ghash(i+vec3(1,0,0)), f-vec3(1,0,0)), u.x), mix(dot(ghash(i+vec3(0,1,0)), f-vec3(0,1,0)), dot(ghash(i+vec3(1,1,0)), f-vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(ghash(i+vec3(0,0,1)), f-vec3(0,0,1)), dot(ghash(i+vec3(1,0,1)), f-vec3(1,0,1)), u.x), mix(dot(ghash(i+vec3(0,1,1)), f-vec3(0,1,1)), dot(ghash(i+vec3(1,1,1)), f-vec3(1,1,1)), u.x), u.y), u.z); }
// virvelfält utan källor: partiklar som följer det klumpar sig inte
vec3 curl3(vec3 p){ const float e = .1; vec3 dx = vec3(e,0,0), dy = vec3(0,e,0), dz = vec3(0,0,e);
  #define G3(q) vec3(gnoise3(q), gnoise3(q+vec3(31.4,17.2,-9.1)), gnoise3(q+vec3(-7.7,41.3,23.9)))
  vec3 x0=G3(p-dx),x1=G3(p+dx),y0=G3(p-dy),y1=G3(p+dy),z0=G3(p-dz),z1=G3(p+dz);
  return vec3((y1.z-y0.z)-(z1.y-z0.y),(z1.x-z0.x)-(x1.z-x0.z),(x1.y-x0.y)-(y1.x-y0.x))/(2.*e); }
`;
export const BLACKBODY = /* glsl */`
// ungefärlig färg för glödande kropp, 800–12000 K, linjär RGB, ljusstyrka cirka 1
vec3 blackbody(float T){ float x = clamp(T, 800., 12000.)/1000.;
  float r = x < 6.6 ? 1. : 1.2929*pow(x-6., -.1332);
  float g = x < 6.6 ? clamp(.3901*log(x*10.) - .6318, 0., 1.) : 1.1299*pow(x*10.-60., -.0755);
  float b = x >= 6.6 ? 1. : (x <= 1.9 ? 0. : clamp(.5432*log(x*10.-10.) - 1.1963, 0., 1.));
  return pow(vec3(r,g,b), vec3(2.2)); }
`;
