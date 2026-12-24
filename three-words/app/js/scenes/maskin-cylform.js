// Cylinderns form, i meter. y = 0 är lockets undersida (branddäcket), cylindern ligger under. Samma mått i JS och i shadern.
import { Verkstad } from './maskin-bygge.js';
export const BORR = .23, SLAG = .58, VEV = .29, STAKE = 1.25, FRI = .15; // frigången vid övre dödläget är förstorad, annars ryms inte kameran
export const VD = .125, RI = .0815, RA = .0765; // ventilernas avstånd från mitten, insug och avgas
export const VENT = [[45, 0], [135, 0], [225, 1], [315, 1]].map(([a, ut]) => ({ x: Math.cos((a * Math.PI) / 180) * VD, z: Math.sin((a * Math.PI) / 180) * VD, ut, r: ut ? RA : RI }));
export const SPETS = [0, -.030, 0], NJET = 10, LUT = 23 * Math.PI / 180, JLEN = .190;
// kolvens läge: avstånd från övre dödläget vid vevvinkeln g (grader)
export const kolv = (g) => { const a = (g * Math.PI) / 180, s = Math.sin(a) * VEV / STAKE; return VEV * (1 - Math.cos(a)) + STAKE * (1 - Math.sqrt(1 - s * s)); };
const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
export const krona = (r) => -.040 * ss(.203, .150, r) + .026 * (1 - ss(0, .120, r)); // skålens profil från kanten räknat
export const FORM = /* glsl */`
#define R0 .23
#define VD .125
#define NJ 10
const vec3 SP = vec3(0., -.030, 0.); const float LUT = ${LUT.toFixed(5)}, JL = ${JLEN.toFixed(3)};
uniform float yK; uniform vec2 lyft;
const vec4 VE[4] = vec4[4](${VENT.map((v) => `vec4(${v.x.toFixed(5)}, ${v.z.toFixed(5)}, ${v.r.toFixed(4)}, ${v.ut.toFixed(1)})`).join(', ')});
float krona(float r){ return -.040*smoothstep(.203, .150, r) + .026*(1. - smoothstep(0., .120, r)); }
// närmaste stråle: vik ihop varvet till en tiondel. Ger längs, tvärs och strålens nummer.
vec3 jetFold(vec3 p){ vec3 q = p - SP; float a = atan(q.z, q.x), k = floor(a/(TAU/float(NJ))), m = (k + .5)*TAU/float(NJ); float r = length(q.xz), da = a - m; vec2 h = vec2(r*cos(da), r*sin(da)); float c = cos(LUT), s = sin(LUT); return vec3(h.x*c - q.y*s, length(vec2(h.x*s + q.y*c, h.y)), k); }
`;
// sorter: 1 foder, 2 krona, 3 däck, 4 ventiltallrik, 5 säte och skaft, 6 spridare, 7 kanal. aux: 1 krona, 2–5 ventil
export function cylform() {
  const V = new Verkstad(1 << 16, 8), m = (k, c = 0x808080, r = .4) => { V.m('stål', { c, r, v: 0 }); V.s[2] = k; };
  m(1); { const p = []; for (let i = 0; i <= 40; i++) p.push([BORR, .0006 - i * .021]); V.lathe(p, 160, { lim: .9 }); }
  m(2); V.aux = 1; { const p = []; for (let i = 0; i <= 72; i++) { const r = .2285 * (1 - i / 72); p.push([r, krona(r)]); } V.lathe([[.2285, -.09], ...p], 160, { lim: .985 }); } V.aux = 0;
  // branddäcket: skiva med fem hål. Byggs som ringar runt varje ventil, resten täcks av ett tätt nät som shadern klipper i.
  m(3); { const p = []; for (let i = 0; i <= 24; i++) p.push([.012 + (BORR + .004 - .012) * (i / 24), 0]); V.lathe(p, 160, { lim: .9 }); }
  VENT.forEach((v, i) => { const r = v.r; V.push(v.x, 0, v.z); m(5, 0x9a958c, .3); V.lathe([[r + .010, .0004], [r + .009, -.0006], [r + .0015, -.0006], [r - .0055, .0075], [r - .0085, .013], [r - .011, .020]].reverse(), 72, { lim: .8 }); m(7); V.lathe([[r - .011, .020], [r - .014, .032], [r - .012, .055], [r - .008, .09], [r - .006, .16]].reverse(), 48, { lim: .5 }); V.lathe([[0, .165], [r - .006, .16]], 32); m(5, 0x8a8680, .35); V.cyl(0, .06, 0, .022, .09, 'y', 24, .004);
    V.aux = 2 + i; m(4); { const p = [[.0001, -.0015], [r * .3, -.0014], [r * .3, -.0014], [r * .52, -.0009], [r * .55, -.0022], [r * .93, -.0020], [r * .972, -.0012], [r - .0008, .0012]]; V.lathe(p, 96, { lim: .97 }); } m(5, 0x9c968c, .22); V.lathe([[r - .0008, .0012], [r - .0004, .0040], [r - .0060, .0100]], 96, { lim: .8 }); m(4, 0x808080, .4); { const p = []; for (let j = 0; j <= 14; j++) { const u = j / 14; p.push([.0125 + (r - .0060 - .0125) * Math.pow(1 - u, 2.6), .0100 + u * .052]); } p.push([.0125, .16]); V.lathe(p, 48, { lim: .6 }); } V.aux = 0; V.pop(); });
  m(6, 0xa8a49c, .26); V.lathe([[.0001, -.0355], [.0045, -.0350], [.0085, -.0325], [.0105, -.0285], [.0110, -.0240], [.0112, -.0100], [.0165, -.0075], [.0230, -.0055], [.0245, -.0040], [.0245, .001]], 64, { lim: .82 }); m(5, 0x77736c, .4); V.lathe([[.0245, -.0012], [.0300, -.0010], [.0305, .0005]], 64);
  for (let j = 0; j < NJET; j++) { const a = ((j + .5) / NJET) * Math.PI * 2, y = -.0300; V.push(Math.cos(a) * .0102, y, Math.sin(a) * .0102, 0, -a, 0); m(5, 0x0a0a0a, .9); V.push(0, 0, 0, 0, 0, -Math.PI / 2 - LUT); V.lathe([[.0012, .0006], [.0001, .0007]], 10); V.pop(); V.pop(); }
  return V.geometry();
}
