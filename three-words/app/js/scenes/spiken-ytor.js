// Ytorna: spantet från ett gammalt örlogsfartyg, plankväggen bakom, bokens omslag, andras omslag och Fredriks riktiga bilder från 2018. Allt görs när scenen laddas.
import * as THREE from 'three';
import { Pass, hdrTarget } from '../engine/core.js';
import { COMMON, HASH, NOISE } from '../engine/glsl.js';
import { drawTexture } from '../lib/studio.js';
import { rng } from '../engine/math.js';
import { RUM_GLSL, PLANKOR, SPRICKOR, GAMLA, ANDRA, BALK, BOK } from './spiken-ljus.js';

const n = (x) => Number(x).toFixed(5), vk = (a) => `vec${a.length}(${a.map(n).join(', ')})`, lista = (typ, namn, L) => `const ${typ} ${namn}[${L.length}] = ${typ}[${L.length}](${L.map(vk).join(', ')});`;
const HUVUD = /* glsl */`precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; ${COMMON}${HASH}${NOISE}${RUM_GLSL}`;

// ---------------------------------------------------------------- balken
// Ek från 1850-talet, nästan svart. Ytan är utvikt: vänster sida, framsida, höger sida. Sidorna får färre punkter.
const RUTT = [[0.104, 0.222], [-0.060, -0.262], [0.012, 0.395]], BULT = [-0.1225, -0.016];      // trädymlingar, och en avrostad bult
const EK = /* glsl */`${HUVUD}
${lista('vec4', 'SP', SPRICKOR)} ${lista('vec4', 'GA', GAMLA.map((g) => [g[0], g[1], g[2], g[5] / 1000]))} ${lista('vec2', 'GL', GAMLA.map((g) => [g[3], g[4]]))} ${lista('vec2', 'TN', RUTT)} ${lista('vec4', 'AV', ANDRA.map((a) => [a.mx, a.my, Math.cos(a.v), Math.sin(a.v)]))} ${lista('vec3', 'AH', ANDRA.map((a) => [a.b / 2, a.h / 2, a.t]))}
// pappersrester som sitter kvar under spikarna: mitt, halva storleken
${lista('vec4', 'RA', [[-0.137, 0.047, 0.0125, 0.0095], [0.124, 0.083, 0.0095, 0.0120], [-0.121, -0.103, 0.0110, 0.0080], [0.132, -0.187, 0.0085, 0.0105], [0.070, 0.163, 0.0105, 0.0070], [-0.142, -0.241, 0.0120, 0.0110]])}
float utv(float u){ return u < .15 ? BX0 + (u - .15)/.15*.2 : u > .85 ? BX1 + (u - .85)/.15*.2 : mix(BX0, BX1, (u - .15)/.7); }
float annan(vec2 p, int i){ vec2 d = p - AV[i].xy; d = vec2(d.x*AV[i].z + d.y*AV[i].w, d.y*AV[i].z - d.x*AV[i].w); vec2 a = abs(d) - AH[i].xy; return length(max(a, 0.)) + min(max(a.x, a.y), 0.); }
void main(){ float x = utv(vUv.x), y = mix(${n(BALK.y0)}, ${n(BALK.y1)}, vUv.y); vec2 p = vec2(x, y); bool fram = x > BX0 && x < BX1; float ka = min(abs(x - BX0), abs(x - BX1));
  // yxans spår: grunda skålar som skär varandra, med slitna åsar emellan
  float d1 = 9., d2 = 9., mj = 0.; for(int j = -1; j <= 1; j++){ float r = floor(y/.088) + float(j), gx = x/.066 + .5*mod(r, 2.); for(int i = -1; i <= 1; i++){ float k = floor(gx) + float(i); vec2 o = hash22(vec2(k, r) + 5.1), d = vec2((gx - k - .5 - (o.x - .5)*.66)*.066, y - (r + .5 + (o.y - .5)*.60)*.088); float h = dot(d*vec2(1., .74), d*vec2(1., .74))*900. + 1.15*o.x*o.y; mj += exp(-h*7.); if(h < d1){ d2 = d1; d1 = h; } else d2 = min(d2, h); } } float as = smoothstep(.55, .0, d2 - d1); d1 = -log(mj)/7.;
  // veden: årsringar, fibrer, märgstrålar
  float xw = x + .016*(vnoise(vec2(y*2.1, 3.)) - .5) + .005*(vnoise(vec2(y*7.3, 9.)) - .5), r = length(vec2(xw + .012*sin(y*2.3 + .6), .040 + .055*(y + .2))) + .0007*(fbm(vec2(xw*46., y*5.)) - .5), rq = r/.0036 + 1.5*vnoise(vec2(r*150., 1.)), f = fract(rq), sen = smoothstep(.28, .86, f)*(1. - smoothstep(.92, 1., f))*(.6 + .5*hash11(floor(rq)));
  float f1 = vnoise(vec2(x*2300., y*46.)), f2 = vnoise(vec2(x*880. + 7., y*17.)), f3 = vnoise(vec2(x*270. + 3., y*5.5)), stor = fbm(p*vec2(8., 2.7) + 3.), nott = smoothstep(.36, .70, fbm(p*vec2(10., 3.6) + 21.)), stral = smoothstep(.84, .93, vnoise(vec2(x*610., y*88.) + 40.));
  float H = d1*(fram ? 1.9 : .5) + (fram ? 1. : 2.)*(.10*(f1 - .5) + .18*(f2 - .5) + .38*(f3 - .5)) - .14*sen + 1.5*(fbm(p*vec2(16., 5.) + 9.) - .5);
  vec3 c = mix(vec3(.0300, .0208, .0148), vec3(.0125, .0084, .0062), sen); c *= .58 + .84*stor; c *= .78 + .42*f1; c *= .80 + .38*f2; c = mix(c, vec3(.0560, .0440, .0335)*(.7 + .6*f2), sat(as*.62 + .25)*nott*.72); c += vec3(.0105, .0080, .0055)*stral*(1. - sen);
  float slit = nott*(.35 + .65*as); { float e = exp(-sq(ka/.0055))*smoothstep(.25, .6, vnoise(vec2(y*31., 2.))); c = mix(c, vec3(.066, .054, .043)*(.6 + .7*f1), e*.6); slit = max(slit, e*.8); }
  // torksprickor längs fibrerna: några djupa, många hårfina
  float spk = 0., lapp = 0.; for(int i = 0; i < SP.length(); i++){ vec4 a = SP[i]; float yy = (y - a.y)/a.z; if(abs(yy) > 1.) continue; float cx = a.x + (vnoise(vec2(y*5.5 + a.x*90., 1.)) - .5)*.013 + (vnoise(vec2(y*38., a.x*70.)) - .5)*.0026 + (vnoise(vec2(y*210., 4.)) - .5)*.0007, w = a.w*.0005*pow(1. - yy*yy, .6)*(.35 + vnoise(vec2(y*15., a.x*33.))), d = abs(x - cx); spk = max(spk, 1. - smoothstep(w*.75, w + .0003, d)); lapp = max(lapp, exp(-max(d - w, 0.)/.0030)*smoothstep(1., .8, abs(yy))); }
  for(int i = -1; i <= 1; i++){ float k = floor(x/.0105) + float(i); vec3 h = hash31(k*3.71 + 1.3), h2 = hash31(k*1.93 + 8.7); if(h.x > .72) continue; float cy = mix(${n(BALK.y0)}, ${n(BALK.y1)}, h.y), L = .025 + (fram ? .15 : .30)*h.z*h.z, yy = (y - cy)/L; if(abs(yy) > 1.) continue; float cx = (k + h2.x)*.0105 + (vnoise(vec2(y*9. + h2.y*30., k)) - .5)*.0050 + (vnoise(vec2(y*70., k)) - .5)*.0009, w = (.00012 + (fram ? .00050 : .0011)*h2.z*h2.z)*sqrt(1. - yy*yy); spk = max(spk, (1. - smoothstep(w*.55, w*1.4 + .00016, abs(x - cx)))*.9); }
  H -= 7.*spk + .9*lapp*lapp; c *= 1. - .30*lapp;
  float rough = mix(.86, .50, slit) + .06*sen, hal = 0., sot = 0., rin = 0., kant = 0., rost = 0.;
  if(fram){
    // spikhål. En ruta på 20 mm har högst ett. Järnet har svartnat eken runt om och runnit nedåt
    const float C = .0200; vec2 g = floor(p/C); for(int j = -1; j <= 4; j++) for(int i = -1; i <= 1; i++){ vec2 m = g + vec2(i, j); vec3 a = hash32(m + 3.7), b = hash32(m*1.7 + 41.); vec2 o = (m + .12 + .76*a.xy)*C; float sko = smoothstep(.30, .74, fbm(o*vec2(7.5, 6.) + 17.)), tat = (.10 + .62*exp(-sq((o.y - .03)/.30)))*(.25 + 1.05*sko); if(a.z > tat) continue; vec2 d = p - o; float R = .00036 + .00050*b.y + .0016*pow(b.x, 4.);
      vec2 dr = rot2(b.y*3.)*d; float rr = b.z > .55 ? pow(pow(abs(dr.x), 3.6) + pow(abs(dr.y), 3.6), 1./3.6) : length(d*vec2(1., .9)); rr += (vnoise(p*2600.) - .5)*.00035; hal = max(hal, smoothstep(R*1.10, R*.62, rr)*(.42 + .58*smoothstep(.0004, .0014, R))); kant = max(kant, exp(-sq((rr - R*1.3)/(R*.55)))*(.4 + .6*b.x)); sot = max(sot, exp(-max(rr - R, 0.)/(.0010 + .0034*b.z*b.x))*(.30 + .6*b.x)); rost = max(rost, exp(-max(rr - R, 0.)/.0016)*step(.62, b.y));
      float dn = -d.y; if(dn > 0.){ float L = .012 + .060*b.z*b.x, wx = R*(.8 + .5*dn/L) + .0003; rin = max(rin, exp(-sq((d.x + (vnoise(vec2(dn*160., m.x)) - .5)*.0016)/wx))*exp(-dn/L)*smoothstep(0., .001, dn)*(.30 + .6*b.x)); } }
    H += .22*kant*(1. - hal); H -= 5.5*hal; c = mix(c, vec3(.074, .060, .046), .28*kant*(1. - hal)); c *= 1. - .66*sot; c = mix(c, vec3(.0045, .0046, .0062), sat(rin*.70)); c = mix(c, vec3(.075, .026, .0095), .60*rost*(1. - hal));
    // trädymlingar: runda proppar av ek, med sin egen ändved
    for(int i = 0; i < TN.length(); i++){ vec2 d = p - TN[i]; float l = length(d*vec2(1., .96)) + (vnoise(p*230.) - .5)*.0008, R = .0158, inn = smoothstep(R, R - .0006, l), q = l/.0021 + 1.1*vnoise(d*260. + 4.); vec3 e = vec3(.0440, .0300, .0195)*(.55 + .55*smoothstep(.2, .8, fract(q)))*(.7 + .6*vnoise(p*900.)); float rad = smoothstep(.00055, .0001, abs(dot(d, normalize(vec2(.8, .6 + float(i)*.5)))))*smoothstep(R, .002, l); c = mix(c, e*(1. - .75*rad), inn); H = mix(H, .9 - .8*sq(l/R) + .35*(fract(q) - .5) - 2.2*rad + float(i)*.5, inn); float sp = exp(-sq((l - R)/.00085)); c *= 1. - .88*sp; H -= 3.4*sp; slit *= 1. - inn; }
    // bulten: en rostig bricka som har runnit längs hela sidan
    { vec2 d = p - ${vk(BULT)}; float l = length(d) + (vnoise(p*300.) - .5)*.0016 + (vnoise(p*90.) - .5)*.0022, R = .0122, inn = smoothstep(R, R - .0007, l); vec3 e = mix(vec3(.105, .036, .0125), vec3(.030, .0135, .0085), smoothstep(.35, .70, fbm(p*210.)))*(.6 + .7*vnoise(p*1500.)); float dn = -d.y, rn = dn > 0. ? exp(-sq((d.x + (vnoise(vec2(dn*70., 5.)) - .5)*.0050)/(.0085 + .010*dn)))*exp(-dn/.105)*smoothstep(0., .012, dn)*(.55 + .6*vnoise(vec2(d.x*900., dn*22.))) : 0.; c = mix(c, vec3(.052, .0185, .0074), sat(rn*.85)); c = mix(c, vec3(.040, .0150, .0066), .7*exp(-max(l - R, 0.)/.0040)); c = mix(c, e, inn); H = mix(H - 1.2*exp(-sq((l - R)/.0013)), 1.5 + 1.1*sqrt(sat(1. - sq(l/R))) - .9*smoothstep(.0052, .0048, l) + .5*(fbm(p*260.) - .5), inn); rough = mix(rough, .80, inn); slit *= 1. - inn; }
  }
  // gamla spikar: rost, rinning och spikens slagskugga i solen
  float sk = 1.; if(fram) for(int i = 0; i < GA.length(); i++){ vec3 a = vec3(GA[i].xy, 0.), t = normalize(vec3(GL[i], 1.)), b = a + t*GA[i].z; vec2 d = p - a.xy; float l = length(d); c = mix(c, vec3(.080, .0275, .0100), .62*exp(-l/.0038)); c = mix(c, vec3(.0410, .0150, .0066), .62*exp(-sq((d.x + (vnoise(vec2(d.y*130., float(i))) - .5)*.0022)/(.0013 - d.y*.012*step(d.y, 0.))))*exp(d.y/.034)*step(d.y, 0.)); H -= 1.1*exp(-sq(l/.0024));
    vec3 P = vec3(p, 0.), ba = b - a, oa = P - a; float bb = dot(ba, ba), bl = dot(ba, SL), bo = dot(ba, oa), lo = dot(SL, oa); float u = clamp((bo - lo*bl)/max(bb - bl*bl, 1e-9), 0., 1.), s = max(dot(ba*u - oa, SL), 0.); u = clamp(dot(oa + SL*s, ba)/bb, 0., 1.); float dd = length(oa + SL*s - ba*u), rr = mix(GA[i].w*.62, GA[i].w*1.9, smoothstep(.80, .92, u)); sk *= mix(1., smoothstep(-.0009, .0011, dd - rr), step(.0001, s)); }
  // pappersrester
  if(fram) for(int i = 0; i < RA.length(); i++){ vec3 a = hash31(float(i)*9.1 + 2.); vec2 d = rot2((a.x - .5)*1.3)*(p - RA[i].xy)/RA[i].zw; if(dot(d, d) > 9.) continue; vec2 w = vec2(fbm(d*3.1 + a.xy*20.), fbm(d*3.1 + a.yz*20. + 7.)) - .5, dd = d + w*.80 + (vec2(vnoise(p*1500.), vnoise(p*1500. + 9.)) - .5)*.07; float s = max(max(abs(dd.x), abs(dd.y)) - .92, dot(dd, normalize(a.xy - .5)) - .62), m = smoothstep(.02, -.02, s), rv = smoothstep(-.26, -.02, s); vec3 pc = mix(vec3(.255, .188, .108), vec3(.355, .290, .195), rv)*(.62 + .55*fbm(d*2.2 + a.z*9.)); pc *= 1. - .55*exp(-dot(d*RA[i].zw, d*RA[i].zw)/sq(.0022)); c = mix(c, pc, m); H = mix(H, H*.25 + .7 + 1.1*sq(max(abs(d.x), abs(d.y)))*a.z, m); c *= 1. - .5*(1. - m)*smoothstep(.16, 0., s); rough = mix(rough, .84, m); spk *= 1. - m; hal *= 1. - m; }
  float djup = max(hal, spk*.95); c *= mix(1., .06, djup);
  // de andra avhandlingarna: skugga i solen och mörker tätt intill
  for(int i = 0; i < AV.length(); i++){ float s = annan(p, i); c *= 1. - .62*exp(-max(s, 0.)/.0075)*step(-.02, s); for(int k = 0; k < 5; k++){ float z = .0015 + AH[i].z*(float(k) + .5)/5.; sk = min(sk, smoothstep(-.0003 - z*.02, .0006 + z*.05, annan(p + SL.xy/SL.z*z, i))); } }
  o0 = vec4(sqrt(clamp(c, 0., 1.)), sk); o1 = vec4(H*.1, rough, 0., 1.); }`;                                         // höjden sparas i centimeter

const karta = (r, kod, W, H, wrapT) => {
  const rt = hdrTarget(W, H, { type: THREE.UnsignedByteType, mips: true, min: THREE.LinearMipmapLinearFilter, wrap: THREE.MirroredRepeatWrapping, count: 2 }), [a, b] = rt.textures; b.type = THREE.HalfFloatType; b.format = THREE.RGFormat; const an = Math.min(12, r.capabilities.getMaxAnisotropy()); a.anisotropy = b.anisotropy = an;
  const p = new Pass(kod, {}, { raw: true }); p.render(r, rt); p.dispose(); return { rt, farg: a, hojd: b, dispose: () => rt.dispose() };
};
export const balkTex = (r, W) => karta(r, EK, W, Math.round((W * 0.7 * (BALK.y1 - BALK.y0)) / (BALK.x1 - BALK.x0)));

// ---------------------------------------------------------------- väggen bakom
// Stående furuplankor. Den ligger mest i balkens skugga. Årsringarna är snitt genom en lätt sned stam: den hårda sommarveden står kvar, den mjuka är bortnött.
export const VAGG = { x0: -0.47, y0: -0.66, s: 1.32 };        // den del av väggen som har egen teckning. Utanför speglas den.
const TRA = /* glsl */`${HUVUD}
const float E[13] = float[13](${PLANKOR.map(n).join(', ')});
float kn(float i, float y){ return (vnoise(vec2(y*4.7 + i*13.7, i*3.1)) - .5)*.0030; }
void main(){ vec2 p = vec2(${n(VAGG.x0)}, ${n(VAGG.y0)}) + vUv*${n(VAGG.s)}; int k = 0; for(int i = 0; i < 12; i++) if(p.x > E[i] + kn(float(i), p.y)) k = i; float fk = float(k);
  float eL = p.x - E[k] - kn(fk, p.y), eR = E[k+1] + kn(fk + 1., p.y) - p.x, bw = E[k+1] - E[k]; vec2 q = vec2(p.x - .5*(E[k] + E[k+1]), p.y); vec3 h = hash31(fk*7.31 + 2.13), h2 = hash31(fk*3.77 + 11.9);
  float y = q.y + h.x*9., x = q.x + (h.y - .5)*.085 + .013*sin(y*2.3 + h.z*9.) + .008*(vnoise(vec2(y*3.1, h.x*40.)) - .5), kv = 0., kvn = 0.;
  for(int i = 0; i < 3; i++){ vec3 c = hash31(fk*31.7 + float(i)*17.3 + 5.1); if(c.z > .52) continue; vec2 d = (q - vec2((c.x - .5)*bw*.72, ${n(VAGG.y0)} + (float(i) + c.y)*.44))*vec2(1., .74); float R = .0042 + .0085*c.z, rr = length(d); x -= d.x*min(R*R*1.9/(rr*rr + 1e-7), 1.)*smoothstep(7.*R, 2.*R, rr); kv = max(kv, smoothstep(R*1.08, R*.86, rr + (vnoise(d*900.) - .5)*.0010)); kvn = max(kvn, exp(-sq(max(rr - R, 0.)/(R*.9)))); if(rr < R*1.1) x = rr*2.1 + .3; }
  float cz = .016 + .060*h.z + (h2.x > .5 ? 1. : -1.)*.052*(q.y + (h2.y - .5)*.6), r = length(vec2(x, cz)) + .0011*(fbm(vec2(x*46., y*5.)) - .5) + .0004*(vnoise(vec2(x*420., y*16.)) - .5);
  float rq = r/.0031 + 1.6*vnoise(vec2(r*170., h.x*9.)), f = fract(rq), sen = smoothstep(.25, .86, f)*(1. - smoothstep(.91, 1., f)), mjuk = smoothstep(.0, .22, f)*(1. - smoothstep(.30, .75, f)); sen *= .62 + .5*hash22(vec2(floor(rq), fk)).x;
  float fib = vnoise(vec2(q.x*2300., y*52.)), fi2 = vnoise(vec2(q.x*900. + 7., y*21.)), stor = fbm(p*vec2(9., 4.) + h.xy*7.), nott = smoothstep(.36, .72, fbm(p*vec2(6., 3.4) + 31.));
  float spr_ = 0.; for(int i = 0; i < 4; i++){ vec3 c = hash31(fk*19.1 + float(i)*7.7 + 3.3), c2 = hash31(fk*5.3 + float(i)*3.1 + 8.1); float cx = (c.x - .5)*bw*.84 + (vnoise(vec2(y*7. + c.x*30., c.y*9.)) - .5)*.0065 + (vnoise(vec2(y*60., c.y*19.)) - .5)*.0009, L = .035 + .20*c.z*c.z, yy = abs(q.y - ${n(VAGG.y0)} - c.y*1.32)/L; if(yy > 1.) continue; float w = (.00016 + .00065*c2.x*c2.x)*sqrt(1. - yy); spr_ = max(spr_, 1. - smoothstep(w*.55, w*1.5 + .00012, abs(q.x - cx))); }
  float H = (h.x - .5)*2.4 + q.x/bw*(h.y - .5)*2.2 - sq(q.x/bw)*2.4*(h.z - .35) + .30*(fbm(vec2(p.x*34., p.y*7.) + 9.) - .5)*2.; H += .23*(sen - .35)*(1. - .55*nott) + .05*(fib - .5) + .07*(fi2 - .5) + kv*.35;
  float e = min(eL, eR), gw = .0005 + .0011*hash11(fk + (eL < eR ? 0. : 1.)*1. + 4.); H -= 1.5*exp(-max(e - gw, 0.)/.0011); float gap = 1. - smoothstep(gw*.6, gw + .0004, e); H -= 9.*gap + 2.6*spr_;
  vec3 c = mix(vec3(.094, .0485, .0240), vec3(.0250, .0112, .0058), sat(sen*.98)); c = mix(c, vec3(.128, .0720, .0385), mjuk*.38); c *= mix(vec3(.62, .58, .56), vec3(1.34, 1.24, 1.12), h2.z); c *= (.80 + .34*fib)*(.84 + .30*fi2); c = mix(c, vec3(.018, .0080, .0045), kv*.80); c *= 1. - .34*kvn*(1. - kv);
  c = mix(c, vec3(luma(c))*vec3(1.14, 1.00, .86), .16 + .26*smoothstep(.45, .85, stor)); c *= (.62 + .72*stor)*mix(.86, 1.14, nott)*mix(1., .10, max(gap, spr_*.9)); c *= .74 + .26*smoothstep(0., .0042, e - gw);
  c = pow(max(c, 0.), vec3(1.02, 1.07, 1.11))*.86; o0 = vec4(sqrt(clamp(c, 0., 1.)), 1.); o1 = vec4(H*.1, .62 - .16*nott + .10*sen, 0., 1.); }`;
export const traVagg = (r, size) => karta(r, TRA, size, size);

// ---------------------------------------------------------------- omslaget
// kapitäler ritade för hand: versaler i två storlekar, så att de ser likadana ut i alla webbläsare
function kapital(g, text, x, y, px, { al = 'left', sp = 0.045, k = 0.79, vikt = 500, fam = '"EB Garamond", Georgia, serif' } = {}) {
  const bit = [...text].map((c) => { const u = c.toUpperCase(), liten = c !== u; const s = liten ? px * k : px; g.font = `${vikt} ${s}px ${fam}`; return { u, s, w: g.measureText(u).width + (c === ' ' ? px * 0.02 : px * sp) }; });
  const w = bit.reduce((s, b) => s + b.w, 0) - px * sp; let cx = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const b of bit) { g.font = `${vikt} ${b.s}px ${fam}`; g.fillText(b.u, cx, y); cx += b.w; } return w;
}
export const MALNING = { w: 0.1480, h: 0.08325, y: -0.0125 };  // målningens ruta på omslaget
export const RAND = { y: -0.0810, h: 0.0165 };                  // den gula randen
// R: svart tryck. G: gul rand. B: fritt. Själva målningen ligger i en egen textur.
export function omslag(H = 2880) {
  const W = Math.round((H * BOK[0]) / BOK[1]), mm = H / 240;
  return drawTexture(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const X = (x) => (x + 85) * mm, Y = (y) => (120 - y) * mm; g.globalCompositeOperation = 'lighter';
    g.fillStyle = '#00ff00'; g.fillRect(0, Y(RAND.y * 1000 + (RAND.h * 1000) / 2), W, RAND.h * 1000 * mm); g.fillStyle = '#ff0000';
    kapital(g, 'Fredrik Ahlgren', W / 2, Y(88.6), 8.8 * mm, { al: 'center', sp: 0.075, vikt: 600 });
    const rad = ['Reducing ships\u2019', 'fuel consumption', 'and emissions by', 'learning from data']; rad.forEach((s, i) => kapital(g, s, W / 2, Y(74.0 - i * 12.2), 13.2 * mm, { al: 'center', sp: 0.035, vikt: 600 }));
    kapital(g, 'Linnaeus University Dissertations', X(-74), Y(RAND.y * 1000 - 2.0), 6.3 * mm, { sp: 0.035, vikt: 600 }); kapital(g, 'No 339/2018', X(74), Y(RAND.y * 1000 - 2.0), 6.3 * mm, { al: 'right', sp: 0.035, vikt: 600 });
  }, { srgb: false });
}
// Tre äldre omslag bredvid varandra. Texten är bara grå rader: de ritas pyttesmå och förstoras, så det finns ingenting att läsa.
export function andraOmslag() {
  const w = 72, h = 105, W = 512, H = 768, R = rng(41), liten = document.createElement('canvas'); liten.width = w; liten.height = h; const l = liten.getContext('2d'), rad = (x, y, b, a, t = 1.6) => { l.fillStyle = `rgba(38,30,24,${a})`; for (let q = x; q < x + b;) { const o = 2 + 5 * R(); l.fillRect(q, y, Math.min(o, x + b - q), t); q += o + 0.9; } };
  return drawTexture(W * 3, H, (g) => { [
    () => { l.fillStyle = '#d9c9a4'; l.fillRect(0, 0, w, h); l.fillStyle = '#c9a11c'; l.fillRect(0, h - 17, w, 11); l.strokeStyle = 'rgba(52,44,40,.55)'; l.lineWidth = 1.7; l.beginPath(); l.moveTo(22, 14); l.lineTo(40, 48); l.moveTo(26, 38); l.lineTo(54, 26); l.stroke(); l.beginPath(); l.arc(33, 26, 11, 0, 7); l.stroke(); for (let i = 0; i < 4; i++) rad(12, 56 + i * 5, 40 + 8 * R(), 0.42); rad(12, 80, 24, 0.3); },
    () => { l.fillStyle = '#c6c2b4'; l.fillRect(0, 0, w, h); l.fillStyle = '#3d5160'; l.fillRect(0, 0, w, 34); l.fillStyle = '#6d8088'; l.fillRect(0, 21, w, 13); for (let i = 0; i < 3; i++) rad(9, 44 + i * 6, 44 + 9 * R(), 0.46, 2.1); for (let i = 0; i < 2; i++) rad(9, 72 + i * 4, 26, 0.28, 1.2); },
    () => { l.fillStyle = '#e0d5bd'; l.fillRect(0, 0, w, h); for (let i = 0; i < 3; i++) rad(15, 17 + i * 5, 40, 0.4); for (let i = 0; i < 6; i++) { l.strokeStyle = 'rgba(70,66,60,.4)'; l.lineWidth = 1.1; l.beginPath(); l.moveTo(34 + i * 4, 88); l.quadraticCurveTo(38 + i * 3, 62, 30 + i * 6, 44 + 9 * R()); l.stroke(); } rad(15, 95, 30, 0.3, 1.2); },
  ].forEach((rita, i) => { rita(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(liten, i * W, 0, W, H); }); });
}

// ---------------------------------------------------------------- Fredriks riktiga bilder
// Alla 64 i ett rutnät (suddiga med flit), och bild två som den var. I enfilsversionen ligger de inbakade.
export async function bild2018(namn) {
  const f = `img/2018/${namn}.jpg`, im = new Image(); im.src = globalThis.FIL?.(f) || f; await im.decode();
  const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16; t.needsUpdate = true; return t;
}
