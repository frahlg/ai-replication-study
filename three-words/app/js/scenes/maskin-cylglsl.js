// Cylinderns shaders: ytorna, dropparna, och strålgången genom ljus, dimma och eld.
import * as THREE from 'three';
import { Pass } from '../engine/core.js';
import { COMMON, HASH, NOISE, BLACKBODY } from '../engine/glsl.js';
import { FORM } from './maskin-cylform.js';
export const NL = 16;

// Honing: två fina rispmönster i kryss. R och G är de två riktningarna, B fläckar, A slump.
export function honTexture(ctx) {
  return ctx.shared('maskin:hon', () => {
    const N = ctx.q.tex >= 1 ? 1024 : 512, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false }); rt.texture.anisotropy = 16;
    const p = new Pass(/* glsl */`${HASH}
      float ph(vec2 i, vec2 per){ i = mod(i, per); return hash12(i + 11.7); }
      // linjebrus som går att upprepa fast linjerna ligger snett: gitterpunkterna viks tillbaka längs rutans egna steg
      float lh(vec2 i, float n, float t, float s){ float k = floor(i.y/n); i.y -= k*n; i.x = mod(i.x + t*2.*k, 5.); return hash12(i*vec2(1.7, 1.) + s*7.31 + 3.3); }
      float ln(vec2 p, float n, float t, float s){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(lh(i,n,t,s), lh(i+vec2(1,0),n,t,s), f.x), mix(lh(i+vec2(0,1),n,t,s), lh(i+vec2(1,1),n,t,s), f.x), f.y); }
      float pn(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(ph(i,per), ph(i+vec2(1,0),per), f.x), mix(ph(i+vec2(0,1),per), ph(i+vec2(1,1),per), f.x), f.y); }
      // linjer längs riktningen d (heltal, så att mönstret går att upprepa)
      float linjer(vec2 u, vec2 d, float n, float s){ return ln(vec2(dot(u, d), dot(u, vec2(-d.y, d.x))*n), n, d.y, s); }
      float fam(vec2 u, vec2 d){ float a = linjer(u, d, 34., 1.), b = linjer(u, d, 80., 7.), c = linjer(u, d, 170., 3.); float djup = smoothstep(.72, .96, linjer(u, d, 22., 13.))*.9; return clamp(a*.30 + b*.32 + c*.34 + djup*.5 - .12, 0., 1.); }
      void main(){ vec2 u = vUv; o = vec4(fam(u, vec2(2., 1.)), fam(u, vec2(2., -1.)), pn(u*7., vec2(7.))*.6 + pn(u*19., vec2(19.))*.4, hash12(gl_FragCoord.xy)); }`);
    p.render(ctx.r, rt); p.dispose(); return rt.texture;
  });
}

// Virvlar: ett divergensfritt fält (rotationen av ett brus). RGB är förskjutningen, A mjukt brus. Går att upprepa åt alla håll.
export function virvel3D(ctx) {
  return ctx.shared('maskin:virvel', () => {
    const N = 64, C = 8, rt = new THREE.WebGLRenderTarget(N * C, N * C, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const p = new Pass(/* glsl */`
      vec3 gh(vec3 p, float per){ p = mod(p, per); p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1. + 2.*fract(sin(p)*43758.5453); }
      float gn(vec3 p, float per){ vec3 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.); float r = 0.; for(int k=0;k<8;k++){ vec3 c = vec3(k&1, (k>>1)&1, k>>2); vec3 w = mix(1.-u, u, c); r += w.x*w.y*w.z*dot(gh(i+c, per), f-c); } return r; }
      float fb(vec3 u){ return gn(u*4., 4.) + .42*gn(u*8. + 5.3, 8.) + .16*gn(u*16. + 9.1, 16.); }
      vec3 P(vec3 u){ return vec3(fb(u), fb(u + vec3(.31,.17,.53)), fb(u + vec3(.71,.43,.29))); }
      void main(){ vec2 q = vUv*vec2(${C}.); vec2 c = floor(q); vec3 u = vec3(fract(q), (c.x + c.y*${C}. + .5)/${N}.); float e = 1./96.; vec3 dx = P(u + vec3(e,0,0)) - P(u - vec3(e,0,0)), dy = P(u + vec3(0,e,0)) - P(u - vec3(0,e,0)), dz = P(u + vec3(0,0,e)) - P(u - vec3(0,0,e));
        vec3 r = vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x)/(2.*e); o = vec4(clamp(r*.055 + .5, 0., 1.), clamp(fb(u + .5)*.62 + .5, 0., 1.)); }`);
    p.render(ctx.r, rt); p.dispose(); const px = new Uint8Array(N * C * N * C * 4), prev = ctx.r.getRenderTarget(); ctx.r.readRenderTargetPixels(rt, 0, 0, N * C, N * C, px); ctx.r.setRenderTarget(prev); rt.dispose();
    const D = new Uint8Array(N * N * N * 4), W = N * C * 4; for (let z = 0; z < N; z++) { const cx = z % C, cy = (z / C) | 0; for (let y = 0; y < N; y++) { const o = (cy * N + y) * W + cx * N * 4; D.set(px.subarray(o, o + N * 4), (z * N + y) * N * 4); } }
    const t = new THREE.Data3DTexture(D, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  });
}

// ---------- gemensamt: ljusen, springan i ventilerna, vad man ser åt ett visst håll inne i cylindern ----------
const LJUS = /* glsl */`
#define NL ${NL}
uniform vec4 lP[NL]; uniform vec3 lC[NL]; uniform int nL; uniform vec3 cIn, cKr, cLuft; uniform vec4 jet; uniform vec3 cJet; // jet: utslag, dimma, droppstorlek, glans
// Ljuset genom de öppna ventilerna: ihåliga käglor mellan säte och tallrik. S är höjden på lampan i kanalen.
float kagla(vec3 p, vec4 v, float h, float S, float w){ float dy = p.y - S; vec2 d = p.xz - v.xy; float r0 = length(d)*(-S/dy), r1 = length(d)*((-h - S)/dy); return smoothstep(v.z - .003 + w, v.z - .023 - w, r0)*smoothstep(v.z - .012 - w, v.z + .012 + w, r1); }
vec3 insug(vec3 p, vec3 N, bool yta, float w){ vec3 c = vec3(0.); if(lyft.x < .0005 || cIn.b <= .0001) return c; for(int i=0;i<2;i++) for(int j=0;j<3;j++){ float S = .060 + .021*float(j); vec4 v = VE[i]; if(p.y > -lyft.x) continue; float k = kagla(p, v, lyft.x, S, w)*smoothstep(0., .002 + w, -lyft.x - p.y); vec3 L = vec3(v.x, S, v.y) - p; float d2 = dot(L,L); if(yta) k *= max(dot(N, L)/sqrt(d2), 0.); c += cIn*k/(d2 + .01)*.3333; } return c; }
float strale(vec3 ro, vec3 rd, vec3 A, vec3 D, float L, out float s){ // närmaste avstånd mellan en stråle och en bit linje
  vec3 w = ro - A; float b = dot(rd, D), d = dot(rd, w), e = dot(D, w), den = 1. - b*b; s = clamp((e - b*d)/max(den, 1e-4), 0., L); float t = max(dot(A + D*s - ro, rd), 0.); return length(ro + rd*t - A - D*s); }
uniform vec3 cR; uniform int nR; // ringens ljus, och hur många av punktljusen som hör till den
float ringM(vec2 q){ float c = dot(normalize(q + 1e-5), vec2(-.985, -.174)); return .13 + 1.22*pow(clamp(.5 + .5*c, 1e-4, 1.), 2.1); }
vec3 ringE(vec3 H, vec3 N, float vagg, float mj){ float h = abs(H.y + .0075) + .002 + mj, x = R0 - length(H.xz); return vagg > .5 ? cR*(2.4*ringM(-H.xz) + .8)*exp(-h*1.6) : cR*min(1.38*h/(h*h + x*x + 1e-4), 11.)*ringM(H.xz); }
vec3 ringD(vec3 H, float mj, float d){ float w = .0024; return cR*ringM(H.xz)*75.*smoothstep(w + mj, max(w - mj, 0.)*.6, d)*w/(w + mj*.8); }
vec3 ringL(vec3 H, float mj){ return ringD(H, mj, abs(H.y + .0075)); }
vec3 miljo(vec3 P, vec3 D, float mjuk){
  float a = dot(D.xz,D.xz), b = dot(P.xz,D.xz), c = dot(P.xz,P.xz) - R0*R0; float tv = (-b + sqrt(max(b*b - a*c, 0.)))/max(a, 1e-5); float ty = abs(D.y) < 1e-4 ? 1e3 : ((D.y > 0. ? 0. : yK - .024) - P.y)/D.y; if(ty < 0.) ty = 1e3; bool vagg = tv < ty; float t = min(tv, ty); vec3 H = P + D*t, N = vagg ? vec3(-H.x, 0., -H.z)/R0 : vec3(0., D.y > 0. ? -1. : 1., 0.); vec3 alb = vagg ? vec3(.30,.285,.26) : D.y > 0. ? vec3(.12,.105,.09) : vec3(.20,.18,.16);
  vec3 E = insug(H, N, true, .012 + mjuk*t*.45) + ringE(H, N, vagg ? 1. : 0., mjuk*t), sken = ringL(P + D*tv, mjuk*tv); // ringen räknas mot väggens förlängning, så att skenet inte klipps vid taket
  for(int i=nR;i<nL;i++){ vec3 L = lP[i].xyz - H; float d2 = dot(L,L) + sq(lP[i].w) + 1e-4; E += lC[i]*max(dot(N, L), 0.)/(d2*sqrt(d2)); vec3 l = lP[i].xyz - P; float tb = dot(l, D); if(lP[i].w > 0. && tb > 0. && tb < t + .02){ float h = length(l - D*tb), w = lP[i].w + mjuk*tb; sken += lC[i]*smoothstep(w, w*.55, h)/(PI*w*w)*.55; } }
  if(!vagg && D.y > 0.){ float v = 0.; for(int i=0;i<4;i++) v = max(v, smoothstep(VE[i].z + .012, VE[i].z - .002, length(H.xz - VE[i].xy))*(.55 + .45*float(i&1))); alb *= .55 + 1.1*v; }
  vec3 col = alb*(E + cLuft*.16)/PI*1.4; if(!vagg && D.y < 0.) col += cKr*(.4 + .6*smoothstep(.2, .1, length(H.xz)));
#ifndef LAG
  if(cJet.r + cJet.b > .0005 && jet.x > .01){ float g = 0.; for(int j=0;j<NJ;j++){ float an = (float(j)+.5)*TAU/float(NJ); vec3 dj = vec3(cos(an)*cos(LUT), -sin(LUT), sin(an)*cos(LUT)); float s, h = strale(P, D, SP, dj, JL*jet.x, s); float w = .0025 + .075*s + mjuk*.12; g += smoothstep(w*1.6, 0., h)*(.35 + .65*smoothstep(JL, .0, s))*.004/w; } col = mix(col, cJet, min(g*2.2, .85)); }
#endif
  return col + sken; }
`;

// ---------- ytorna ----------
export const YTA_VS = /* glsl */`${COMMON}${FORM}
in vec4 aCol, aSrf; out vec3 vP, vN, vQ; out vec4 vC; flat out ivec2 vK;
void main(){ vec3 p = position; int aux = int(aSrf.w*255.+.5); vQ = position; if(aux == 1) p.y += yK; else if(aux >= 2 && aux <= 5) p.y -= aux <= 3 ? lyft.x : lyft.y; vP = p; vN = normal; vC = aCol; vK = ivec2(int(aSrf.z*255.+.5), aux); gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`;
export const YTA_FS = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
in vec3 vP, vN, vQ; in vec4 vC; flat in ivec2 vK; out vec4 o; ${COMMON}${HASH}${NOISE}${BLACKBODY}${FORM}${LJUS}
uniform sampler2D tHon, tG; uniform float uW, sot, olja; uniform vec4 heta; uniform vec3 cUt;
const float RO[8] = float[8](-1.75, -.62, -.21, -.05, .05, .21, .62, 1.75), RV[8] = float[8](.390, .119, .046, .0165, .0165, .046, .119, .390); // vinkel från punkten, och andel av varvet (delat med ungefär ett)
float ani(vec3 H, vec3 N, vec3 T, vec3 B, float ax, float ay){ float x = dot(H,T)/ax, y = dot(H,B)/ay, z = dot(H,N); float d = x*x + y*y + z*z; return 1./(PI*ax*ay*d*d); }
float spar(float x, float f, float s, float fw){ return mix(.5, vnoise(vec2(x*f, s)), smoothstep(.75, .25, fw*f)); } // svarvspår, tonas ut när de blir finare än bildpunkten
float smi(float nl, float nv, float a){ return .5/(mix(2.*nl*nv, nl + nv, a) + 1e-4); }
void main(){ int k = vK.x, aux = vK.y; vec3 P = vP, N = normalize(vN), NG = N, V = cameraPosition - P; float dist = length(V); V /= dist; float r = length(vQ.xz), an = atan(vQ.z, vQ.x);
  float tack = 1.; if(k == 3){ if(r < .029) discard; float sd = 1.; for(int i=0;i<4;i++) sd = min(sd, length(P.xz - VE[i].xy) - VE[i].z - .0092); tack = clamp(sd/max(fwidth(sd), 1e-6) + .5, 0., 1.); if(tack <= .02) discard; }
  vec3 alb = pow(vC.rgb, vec3(2.2)), F0 = alb, emit = vec3(0.), T = normalize(cross(vec3(0.,1.,0.), N) + vec3(1e-4,0.,0.)), B = cross(N, T); float metal = 1., ax = .3, ay = .3, coat = 0., cr = .05, tva = 0., wA = .5, wB = .5; float slip = 1.; vec3 cN = N, TB = T, BB = B; vec4 gr = texture(tG, vQ.xz*3.1), gf = texture(tG, vQ.xz*11.);
  if(k == 1){ // fodret: korsvis honing, oljefilm, den blanka ringen överst
    vec2 uv = vec2(an*R0, P.y); vec2 q = uv*17.; vec4 h = texture(tHon, q), h2 = texture(tHon, q*.31 + .37); float hA = h.r*.62 + h2.r*.55, hB = h.g*.62 + h2.g*.55; vec3 t0 = vec3(-N.z, 0., N.x), up = vec3(0.,1.,0.); float ha = .47; T = t0*cos(ha) + up*sin(ha); B = -t0*sin(ha) + up*cos(ha); TB = t0*cos(ha) - up*sin(ha); BB = t0*sin(ha) + up*cos(ha); tva = 1.;
    float ring = smoothstep(-.0462, -.0458, P.y); float slit = texture(tG, vec2(uv.x*1.4, uv.y*.35)).r; ax = .075; ay = mix(.42, .16, ring); wA = .12 + 1.05*sq(hA); wB = .12 + 1.05*sq(hB); slip = .18 + 1.25*(sq(hA) + sq(hB)); F0 = mix(vec3(.50,.485,.46), vec3(.56,.54,.51), ring)*(.82 + .3*slit); float sp = smoothstep(.0014, .0002, abs(P.y + .046)); F0 *= 1. - .85*sp;
    float vand = smoothstep(.05, .0, abs(P.y + .075))*.25; F0 *= 1. - vand; F0 *= mix(1., .35, sot*smoothstep(-.10, -.01, P.y)*(.5 + .8*slit));
    float ol = texture(tG, vec2(uv.x*2.1, uv.y*.55) + .2).a; coat = olja*(.55 + .75*smoothstep(.25, .65, ol))*(1. - .4*ring); vec2 g = vec2(vnoise(uv*vec2(46., 9.) + 3.), vnoise(uv*vec2(46., 9.) + 3. + vec2(.35, 0.))); vec2 g2 = vec2(vnoise(uv*vec2(160., 40.)), vnoise(uv*vec2(160., 40.) + vec2(.35, 0.))); cN = normalize(N + t0*((g.y - g.x)*.34 + (g2.y - g2.x)*.045)); cr = .055; N = normalize(N + (B*(hA - .5) + BB*(hB - .5))*.10); float gl = smoothstep(.0030, .0022, abs(P.y + .0075)); emit = ringL(P, 0.)*(.8 + .4*gf.r); F0 *= 1. - .7*gl; coat *= 1. - gl; }
  else if(k == 2){ // kronan: svarvat stål under hårt svart sot, och tio ljusa kronblad där strålarna bränt rent
    float rr = length(P.xz); vec4 gx = texture(tG, vQ.xz*29. + .3); vec3 t0 = vec3(-P.z, 0., P.x)/max(rr, 1e-4); T = t0; B = cross(N, T); float fw = fwidth(rr), sv = spar(rr, 2300., 1., fw)*.40 + spar(rr, 820., 5., fw)*.35 + spar(rr, 310., 9., fw)*.25; N = normalize(N + B*(sv - .5)*.42 + T*(gx.g - .5)*.05); ax = .070; ay = .24; F0 = vec3(.31,.30,.285); float kant = smoothstep(.196, .203, rr);
    float u = smoothstep(.20, .02, rr) + (gr.r - .5)*.35; vec3 anl = mix(vec3(.47,.42,.37), vec3(.47,.33,.36), smoothstep(.25, .5, u)); anl = mix(anl, vec3(.22,.30,.50), smoothstep(.45, .72, u)); anl = mix(anl, vec3(.36,.42,.46), smoothstep(.75, 1., u)); F0 = mix(F0, anl, .55*(1.-kant));
    float anp = atan(P.z, P.x); vec4 gs = textureGrad(tG, vec2(anp*.96, rr*.55), dFdx(vec2(anp*.96, rr*.55))*step(length(dFdx(vec2(anp, 0.))), 1.), dFdy(vec2(anp*.96, rr*.55))*step(length(dFdy(vec2(anp, 0.))), 1.));
    float ja = abs(fract(atan(P.z, P.x)/TAU*float(NJ)) - .5)*2., d = ja*PI/float(NJ)*rr, hw = .003 + .125*max(rr - .035, 0.); float pm = (hw - d)/.009 + (gr.r - .5)*2.2 + (gf.r - .5)*1.9 + (gx.r - .5)*1.1; float ask = smoothstep(-.6, .9, pm)*smoothstep(.034, .062, rr + (gf.r - .5)*.03)*smoothstep(.190, .166, rr + (gs.r - .5)*.07); ask *= .22 + .78*smoothstep(.34, .60, gs.r*.62 + gx.r*.24 + gf.r*.14 + .16*sat(1. - d/max(hw, 1e-4)));
    float fl = gs.r*.50 + gx.r*.30 + gf.r*.20, so = (1. - ask*.90)*mix(.62, 1., smoothstep(.30, .66, fl))*smoothstep(.020, .050, rr + (gr.r - .5)*.02)*(1. - .85*kant); so *= 1. - .45*smoothstep(.55, .85, gf.b); so = sat(so*sot/.7);
    F0 *= 1. - .35*ask*gx.r*(1. - kant); F0 = mix(F0, vec3(.066,.057,.050), so*.90); metal = 1. - .70*so; ay = mix(ay, .50, so); ax = mix(ax, .30, so); coat = olja*(.30*so*smoothstep(.44, .62, gx.r)*smoothstep(.40, .60, gr.r) + .9*kant); cr = .05; cN = normalize(NG + B*(sv - .5)*.035);
    emit = cKr*(.35 + .65*smoothstep(.21, .10, rr))*(.45 + 1.0*ask*gx.r + .4*gr.r); }
  else if(k == 3){ // branddäcket: planfräst, sotigt
    vec2 q = P.xz; float fr = vnoise(vec2(q.x*30. + q.y*4., q.y*900.)); T = vec3(1.,0.,0.); B = vec3(0.,0.,1.); N = normalize(N + B*(fr - .5)*.12); ax = .16; ay = .38; F0 = vec3(.40,.385,.36); float so = clamp(.25 + smoothstep(.35, .75, gr.r)*.6 + smoothstep(.09, .03, r)*.4, 0., 1.)*sot; F0 *= 1. - .80*so; ax = mix(ax, .5, so); ay = mix(ay, .6, so); metal = 1. - .45*so; }
  else if(k == 4){ // ventiltallrikarna: svarvade, ljus aska på avgas, brunt sot på insug
    bool ut = aux >= 4; vec2 c = VE[aux-2].xy; vec2 q = P.xz - c; float rr = length(q); vec3 t0 = vec3(-q.y, 0., q.x)/max(rr, 1e-4); T = t0; B = cross(N, T); float fw = fwidth(rr), sv = spar(rr, 1900., float(aux)*7., fw)*.6 + spar(rr, 600., float(aux)*3., fw)*.4; N = normalize(N + B*(sv - .5)*.14); ax = .10; ay = .32; F0 = ut ? vec3(.50,.45,.385) : vec3(.44,.43,.41); float aq = atan(q.y, q.x), fl = texture(tG, q*5. + float(aux)*.31).r*.55 + texture(tG, vec2(aq*.64 + float(aux), rr*1.1)).r*.30 + texture(tG, q*23.).r*.15, so = clamp(smoothstep(.40, .64, fl)*.85 + .15, 0., 1.)*sot; vec3 bel = ut ? vec3(.155,.120,.088)*(.45 + 1.1*texture(tG, q*37. + .4).r) : vec3(.050,.040,.032); F0 = mix(F0, bel, so*.75); metal = 1. - .38*so; ax = mix(ax, .40, so); ay = mix(ay, .50, so); if(ut) emit = blackbody(1500.)*heta.x*smoothstep(-.050, .010, P.y - rr*.2)*(.6 + .8*fl); }
  else if(k == 5){ F0 = alb*(.8 + .4*gf.r); ax = .16; ay = .26; F0 *= 1. - .5*sot*gr.r; if(heta.x > 0.){ int vi = length(P.xz - VE[2].xy) < length(P.xz - VE[3].xy) ? 2 : 3; vec2 q = P.xz - VE[vi].xy; float rr = length(q), a = atan(q.y, q.x), ra = vnoise(vec2(a*9., rr*20.))*.6 + vnoise(vec2(a*31., rr*30. + 7.))*.4; float inne = smoothstep(VE[vi].z + .016, VE[vi].z - .006, rr); F0 = mix(F0, F0*vec3(.50,.40,.30), inne*(.4 + .8*ra)); emit = blackbody(1250. + 500.*ra)*heta.x*inne*smoothstep(-.012, .010, P.y)*(.25 + 1.1*ra*ra); } }
  else if(k == 6){ float so = sot*smoothstep(-.014, -.032, vQ.y)*(.45 + .8*gf.r); F0 = alb*(1. - .80*sat(so)); ax = mix(.14, .5, so); ay = mix(.24, .6, so); emit = blackbody(1100.)*heta.y; }
  else if(k == 7){ metal = .3; F0 = vec3(.10,.085,.07)*(.6 + .8*gr.r); ax = ay = .6; if(vC.r > 0.) emit = (length(P.xz - VE[0].xy) < .09 || length(P.xz - VE[1].xy) < .09) ? cIn*.55*smoothstep(-.01, .12, P.y) : cUt*smoothstep(-.02, .10, P.y); }
  float nv = max(dot(N,V), .02); vec3 dA = alb*0. + F0*(1.-metal), S = vec3(0.), Df = vec3(0.), C = vec3(0.); vec3 E = insug(P, N, true, 0.);
  for(int i=0;i<nL + 2;i++){ vec3 L, c; float rad; if(i < nR){ if(cR.r <= .00001) continue; float a = atan(P.z, P.x) + RO[i]; vec2 q = vec2(cos(a), sin(a)); L = vec3(q.x*.2235, -.0075, q.y*.2235) - P; c = cR*ringM(q)*RV[i]*1.35; rad = .004 + .10*RV[i]; } else if(i < nL){ L = lP[i].xyz - P; c = lC[i]; rad = abs(lP[i].w); } else { if(cIn.b <= .0001) break; vec4 v = VE[i - nL]; vec2 h = normalize(-v.xy*.7 + (P.xz - v.xy)); L = vec3(v.x + h.x*v.z, -lyft.x*.6, v.y + h.y*v.z) - P; c = cIn*lyft.x*5.0; rad = .012; }
    float d2 = dot(L,L), d = sqrt(d2); L /= d; float nl = dot(N, L); c /= d2 + rad*rad + 2e-4; if(nl > 0.){ Df += c*nl; vec3 H = normalize(L + V); float e = rad/(d + .01)*.7, F = pow(1. - max(dot(V,H), 0.), 5.); float x = ani(H, N, T, B, ax + e, ay + e)*(ax/(ax+e)); if(tva > .5) x = x*wA + ani(H, N, TB, BB, ax + e, ay + e)*(ax/(ax+e))*wB; S += c*nl*x/(1. + x*.022)*smi(nl, nv, .5*(ax+ay))*(F0*metal + .04*(1.-metal) + (1.-F0)*F*.5); }
    if(coat > .01){ float ncl = dot(cN, L); if(ncl > 0.){ vec3 H = normalize(L + V); float a = cr + e0(rad, d); float nh = max(dot(cN,H), 0.), dd = (nh*a*a - nh)*nh + 1.; C += c*ncl*min(a*a/(PI*dd*dd), 400.)*cr*cr/(a*a)*.25/max(ncl*max(dot(cN,V),.05), .02)*(.04 + .96*pow(1.-max(dot(V,H),0.),5.)); } } }
  vec3 R = reflect(-V, k == 1 ? N : normalize(mix(NG, N, .22))), Rc = reflect(-V, cN); float Fv = pow(1. - nv, 5.); vec3 col = dA/PI*(Df + E + cLuft*.12) + S + F0*metal*(E*.25*slip + cLuft*.05)/PI + emit; float gl = .5*(ax + ay);
  vec3 env = miljo(P + N*.0008, R, .05 + gl*.5); col += env*(F0*metal + .04 + (1.-F0)*Fv*.6)*mix(.95, .35, sat(gl*1.6));
  if(coat > .01){ float Fc = (.04 + .96*pow(1. - max(dot(cN,V), 0.), 5.))*coat; vec3 ec = miljo(P + N*.0008, Rc, k == 2 ? .075 : .022); col = col*(1. - Fc) + ec*Fc + C*coat; }
  o = vec4(min(max(col, 0.), vec3(80.)), tack); }`.replace('float smi(', 'float e0(float rad, float d){ return min(rad/(d + .01)*.5, .4); }\nfloat smi(');

// ---------- dropparna: ellipsoider som bryter ljuset ----------
export const DROPP_VS = /* glsl */`${COMMON}${HASH}${FORM}
in vec4 iA, iB; uniform vec4 jet; uniform mat4 cW; uniform float uW, pxh, bort; out vec3 vW; flat out vec3 vCe, vAx; flat out vec3 vR; out vec2 vU;
void main(){ float an = (iA.x + .5)*TAU/float(NJ); vec3 d = vec3(cos(an)*cos(LUT), -sin(LUT), sin(an)*cos(LUT)), u = vec3(-sin(an), 0., cos(an)), v = cross(d, u); float E = jet.x, s = iA.y*E; vec2 of = iA.zw*(.0012 + .132*s*JL/JL*JL); float till = smoothstep(0., .04, E - iA.y*.0);
  vec3 c = SP + d*(JL*s) + (u*of.x + v*of.y); c += vec3(sin(uW*.23 + iB.z*40.), sin(uW*.19 + iB.z*77.), sin(uW*.21 + iB.z*13.))*.00012*jet.w; vec3 ax = normalize(d + u*(iB.w - .5)*.5*step(.004, iA.y) + v*(fract(iB.w*7.3) - .5)*.5*step(.004, iA.y) + (u*iA.z + v*iA.w)*.12);
  float R = iB.x*jet.z*till, st = iB.y; if(bort > 0.) R *= 1. - smoothstep(0., .5, bort*1.5 - iB.z*.5); vec3 cv = (viewMatrix*vec4(c, 1.)).xyz; float mn = -cv.z*pxh*.85, vis = 1.; if(R < mn){ vis = sq(R/mn)*1.0; R = mn; } vec3 av = mat3(viewMatrix)*ax, dc = normalize(cv); vec3 ap = av - dc*dot(av, dc); float al = length(ap); vec3 e1 = al > .001 ? ap/al : normalize(cross(dc, vec3(0., 1., 0.1))), e2 = cross(dc, e1); float hl = length(vec2(st*al, 1.))*R*1.10, hw = R*1.10; float dd = length(cv); hl *= 1. + hl/dd; hw *= 1. + hw/dd; vec2 q = position.xy; vec3 pv = cv + e1*q.x*hl + e2*q.y*hw;
  vU = q; vCe = c; vAx = ax; vR = vec3(R, st, vis); vW = (cW*vec4(pv, 1.)).xyz; gl_Position = projectionMatrix*vec4(pv, 1.); if(E < .003 || iB.x*jet.z <= 0. || -cv.z < .012 || R <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`;
export const DROPP_FS = /* glsl */`precision highp float; precision highp int; in vec3 vW; flat in vec3 vCe, vAx, vR; in vec2 vU; out vec4 o; ${COMMON}${HASH}${FORM}
#define LAG
${BLACKBODY}${LJUS} uniform vec3 cStr; uniform float glod, pxh;
// till ellipsoidens enhetsrum: krymp längs axeln
vec3 kr(vec3 v){ return v + vAx*dot(v, vAx)*(1./vR.y - 1.); }
void main(){ vec3 ro = cameraPosition, rd = normalize(vW - ro); vec3 a = kr(ro - vCe)/vR.x, b = kr(rd)/vR.x; float A = dot(b,b), B = dot(a,b), C = dot(a,a) - 1., D = B*B - A*C; float kant = D/A*0. + (1. - (dot(a,a) - B*B/A)); float al = clamp(kant/max(fwidth(kant), 1e-4) + .5, 0., 1.)*vR.z; 
#ifdef ATC
  if(al < .06) discard;
#else
  if(al < .5) discard;
#endif
  float t = (-B - sqrt(max(D, 0.)))/A; vec3 p = a + b*t; vec3 n = normalize(kr(p)), P = vCe + (p + vAx*dot(p, vAx)*(vR.y - 1.))*vR.x; if(dot(n, rd) > 0.) n = -n;
  // hur mycket normalen hinner vrida sig över en bildpunkt: så mjuka måste speglingarna vara för att inte bli lösa prickar
  float dl = min(length(vCe - ro)*pxh/vR.x, 2.), fot = min(dl/sqrt(max(kant, 0.) + 2.*dl), 1.), s2 = sq(fot)*.16, n1 = 260./(1. + 260.*s2), n3 = 900./(1. + 900.*s2);
  float F = .035 + .965*pow(1. - max(dot(-rd, n), 0.), 5.); vec3 T = refract(rd, n, 1./1.46); vec3 b2 = kr(T)/vR.x; float t2 = -2.*dot(p, b2)/dot(b2,b2); vec3 p2 = p + b2*t2, n2 = normalize(kr(p2)); vec3 T2 = refract(T, -n2, 1.46); float tir = step(dot(T2,T2), .1); if(tir > .5) T2 = reflect(T, -n2); vec3 P2 = vCe + (p2 + vAx*dot(p2, vAx)*(vR.y - 1.))*vR.x;
  float vag = length(P2 - P); vec3 abso = exp(-vec3(2., 17., 66.)*(vag*1.1 + .0006)); vec3 c = miljo(P2, T2, max(.035, fot*.62))*abso*(1. - F)*1.7; vec3 Rr = reflect(rd, n); c += miljo(P, Rr, max(.020, fot*.85))*F*1.6;
  // glimtar från ringens närmaste del: rakt genom droppen med lite färgspridning, på ytan, och ljuset som fastnar i kanten
  vec2 rj = normalize(P.xz + 1e-5); vec3 pS = vec3(rj.x*(R0 - .004), -.0075, rj.y*(R0 - .004)); vec3 l = normalize(pS - P); float d2 = dot(pS - P, pS - P) + .003; vec3 cs = cStr*ringM(rj)/d2; float vd = max(dot(-rd, n), 0.); vec3 g = vec3(dot(T2, l), dot(normalize(T2 + n2*.030), l), dot(normalize(T2 + n2*.068), l)); g = max(g, 0.);
  c += cs*(pow(g, vec3(n1))*4.2*n1/260.*abso + pow(max(dot(Rr, l), 0.), n3)*46.*n3/900.*F + pow(g, vec3(5.))*.075*abso + pow(g, vec3(2.6))*vec3(.080, .037, .008)*smoothstep(.0004, .0034, vag)*(1. - F) + pow(1. - vd, 4.)*.034*vec3(.93, .97, 1.));
  // antänd: små droppar är glöd rakt igenom, stora har en tunn låga runt sig som drar åt strålens håll
  if(glod > 0.){ float h = hash13(vCe*911.), stor = smoothstep(2., 6.5, 1./dl), fl = .5 + .5*sin(n.x*3.1 + h*40. + 1.7*sin(n.y*2.7 + h*23.))*sin(n.z*3.7 + h*71.), vak = .5 + .5*dot(n, vAx), m = mix(.05 + 1.1*pow(vd, 4.), (.05 + 1.1*pow(1. - vd, 2.) + .85*vak*vak*vak*vak)*(.12 + 1.35*fl*fl), stor);
    c = c*(1. - glod*mix(.70, .45, stor)) + blackbody(1450. + 1000.*h*h + stor*300.*(fl - .3))*glod*(.03 + mix(17., 10., stor)*pow(h, 6.))*m; }
  o = vec4(min(c, vec3(60.)), al); }`;

// ---------- strålgången ----------
export const VOL = (N) => /* glsl */`precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; ${COMMON}${HASH}${BLACKBODY}${FORM}${LJUS}
uniform sampler2D tZ; uniform sampler3D tN3, tVi; uniform mat4 pI, cW; uniform vec3 cP, cStr; uniform float jit, uW, dam, dall, NF; uniform int nS; uniform float drag; uniform vec4 eld, eld2, eld3, tomt; uniform float tomK; uniform vec4 vag; uniform vec4 karn; float gTom = 0.; bool gTomt = false; // tomt: en plats i bilden där elden glesnar, så att texten får mörk botten
float ig(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
vec4 br(vec3 p){ return textureLod(tN3, p, 0.); }
const float cL = cos(LUT), sL = sin(LUT); vec2 kon(vec3 p){ float r = length(p.xz), y = p.y - SP.y; return vec2(r*cL - y*sL, abs(r*sL + y*cL)); } // längs strålen, och avstånd till konen
// eld: x tid sedan tändningen, y hur långt flammorna nått, z fyllnad 0..1, w styrka. eld2: x blå, y sot, z virveltid, w drag mot avgasventilen. eld3: x hetta, y täthet, z turbulens, w slump för varje smäll
vec3 vi(vec3 p){ return textureLod(tVi, p, 0.).xyz*2. - 1.; }
void eldF(vec3 p, float tk, out vec3 S, out float ab){ S = vec3(0.); ab = 0.; float r = length(p.xz), tt = eld2.z; vec2 kn = kon(p); float vr = r/R0, w = .011 + .225*max(kn.x, 0.), st = -9.;
  if(eld.y > .001 && kn.y < 1.9*w){ vec3 j = jetFold(p); w = .011 + .225*max(j.x, 0.); float fr = eld.y*.262, wc = w*1.1, s1 = length(vec2(max(j.x - (fr - wc), 0.)/wc, j.y/w)); st = min((1.02 - s1)*1.25, (j.x - .026)/.022); }
  float fi = eld.z*2.5 - 1.55 + .85*vr*vr*min(eld.z*6., 1.), vw = 0.; if(vag.w > 0.){ vec3 dr = (length(p - SP) - vag.xyz)/vec3(.022, .028, .034); vw = dot(exp(-dr*dr), vec3(1., .8, .6))*vag.w; } // tryckvågen från de tre senaste smällarna
  float form = max(st, fi) + .06*vw - 2.8*exp(-sq(tk/(.060 - .010*eld2.w))) - gTom; gTomt = form < -1.7; if(form < -.95) return;
  // mönstret växer utåt från spridaren som i en explosion, vrider sig sakta och dras med mot ventilen
  vec3 q = (p - SP)/(1. + eld.x*.85); q -= normalize(p - SP + 1e-5)*vw*.010; q.xz = rot2(tt*.13)*q.xz; q.y = q.y*(1. - .5*eld2.w) - tt*.030; q += eld3.w;
  if(eld2.w > 0.){ for(int i=2;i<4;i++){ vec3 d = p - vec3(VE[i].x, .02, VE[i].y); float l = length(d) + .02; q += d/l*eld2.w*.008/(l + .10); } q.y -= drag; }
  vec3 q2 = q + vi(q*3.1 + vec3(0., 0., tt*.012))*.060, q3 = q2 + vi(q2*8.3 + vec3(tt*.03, 0., 0.))*.020; vec4 n1 = br(q3*3.3), n2 = br(q3*10.5); { float nd = smoothstep(.045, .15, tk); n2 = mix(vec4(.5), n2, .35 + .65*nd); n1 = mix(vec4(.5), n1, .80 + .20*nd); } // nära linsen är elden oskarp
  float tu = (n1.r - .5)*1.35 + (n1.g - .5)*.62 + (n2.r - .5)*.42 + (n2.g - .5)*.16; float d = form + tu*1.7*eld3.z; if(d <= 0.) return;
  float ka = smoothstep(0., 1.05, d + (n2.r - .5)*.5), kant = smoothstep(0., .16, d); float topp = mix(1960., 2720., eld3.x); float T = mix(1330., topp, pow(ka, .8)); float sot = eld2.y*smoothstep(.25, 1.1, d)*smoothstep(.62, .38, n1.r + (n2.r - .5)*.4); T -= 520.*sot + 260.*(.5 - n2.r)*eld2.y;
  if(karn.x > 0.){ float kr = exp(-sq(kn.y/(w*karn.w)))*smoothstep(.010, .045, kn.x)*smoothstep(.250, .085, kn.x); T += karn.x*(560.*kr*ka + karn.y*(n1.b - .5) - karn.z*smoothstep(.30, 1.05, vr) - 560.*smoothstep(.24, .07, vUv.y)*exp(-sq((vUv.x - .5)/.36))); } // het kärna längs strålarna, svalare gas mot fodret och nederst i bild, där undertexten står
  T = clamp(T, 850., 2750.); S = blackbody(T)*pow(T/2000., 6.5)*eld.w*(1. + .07*vw); ab = kant*eld3.y*(.35 + .9*ka + 1.4*sot); }
// avgasen: in genom springan och upp i kanalen, i långa slingor längs strömmen
uniform float strom, strom2, stromT, tat; void stromF(vec3 p, float tk, out vec3 S, out float ab){ S = vec3(0.); ab = 0.; int i = dot(p.xz, VE[2].xy) > dot(p.xz, VE[3].xy) ? 2 : 3; vec3 d = p - vec3(VE[i].x, 0., VE[i].y); float rr = length(d.xz), R = VE[i].z; if(rr > R + .07 || p.y < -.11) return; float h = lyft.y;
  float inne = smoothstep(R - .004, R - .026, rr)*smoothstep(-.020, .016, p.y), spalt = exp(-sq((rr - R + .012)/.017))*exp(-sq((p.y + h*.42)/(h*.36 + .003)))*mix(.55, 1., strom2), mot = exp(-sq((rr - R - .012)/.040))*exp(-sq((p.y + h*.9)/.036))*.35*strom2; float k = max(max(inne, spalt), mot)*(1. - (1. - strom2)*exp(-sq(tk/.045))); if(k < .01) return; float tt = stromT;
  float a = atan(d.z, d.x); vec3 qa = vec3(d.x*7.5, p.y*1.1 - tt, d.z*7.5), qb = vec3(cos(a)*1.3, rr*1.6 + tt, sin(a)*1.3) + p.y*1.4; vec3 q = mix(qb, qa, smoothstep(-.01, .02, p.y)); q += vi(q*.8)*.13; vec4 n = br(q); float f = n.r*.55 + n.g*.45 + (n.b - .5)*.25; float T = 1380. + 1500.*smoothstep(.28, .72, f) + 260.*smoothstep(.0, .12, p.y); T = min(T, 2750.);
  S = blackbody(T)*pow(T/2000., 6.5)*strom*2.6; ab = k*(9. + 26.*smoothstep(.26, .66, f))*tat; }
void main(){ float zb = texture(tZ, vUv).r; vec4 q = pI*vec4(vUv*2.-1., zb*2.-1., 1.); vec3 pv = q.xyz/q.w; vec3 W = (cW*vec4(pv, 1.)).xyz, D = W - cP; float L = length(D); D /= L; o0 = vec4(0., 0., 0., 1.); o1 = vec4(-pv.z, -pv.z, 0., 0.);
  { vec2 e = (vUv - tomt.xy)*tomt.zw; gTom = tomK*exp(-dot(e, e)*dot(e, e)); } float n = fract(ig(gl_FragCoord.xy) + jit + NF); // mönstret jämnas ut av filtret i sammansättningen, som är exakt tre rutor brett
  vec3 c = vec3(0.); float Tr = 1.; vec2 hz = vec2(0.); float zm = 0., zw = 1e-4; const int N = ${N}; float sol = cIn.b > .0001 ? sat(1. - eld.w*3.) : 0., t0 = .010, NS = float(nS); L = min(L, 1.1);
  for(int i=0;i<N;i++){ if(i >= nS) break; float u0 = float(i)/NS, u1 = float(i+1)/NS; u0 = mix(u0, u0*u0, .45); u1 = mix(u1, u1*u1, .45); float ds = (u1-u0)*(L-t0), t = t0 + (u0 + (u1-u0)*n)*(L-t0); vec3 p = cP + D*t; vec3 em = vec3(0.); float ab = 0.; if(p.y > .16){ if(strom > .001){ c += Tr*blackbody(2500.)*strom*2.4*strom2; Tr *= 1. - strom2; } break; } if(gTomt && (i & 1) == 1 && jet.y <= .001 && sol <= 0.){ gTomt = false; continue; }
    if(sol > 0.){ vec4 b = br(p*2.2 + vec3(uW*.012, uW*.02, 0.)); float dm = b.r*.65 + br(p*7.1 - vec3(0., uW*.05, 0.)).g*.35; em += insug(p, vec3(0.), false, 0.)*dam*sol*(.06 + 1.5*smoothstep(.34, .72, dm))*.62*smoothstep(.015, .15, t); ab += .05; }
    if(cLuft.r > .0005 && eld.w <= 0.){ float yc = yK*.60 - .010, kr = exp(-dot(p.xz, p.xz)/.0125 - sq((p.y - yc)/(.030 - yK*.24))), sl = 0.; if(kr > .03){ vec3 qa = p + vi(p*2.4 + vec3(0., -uW*.06, uW*.02))*.075; qa += vi(qa*6.5 + vec3(uW*.03, -uW*.10, 0.))*.020; vec4 b = br(qa*vec3(4.2, 2.6, 4.2) + vec3(0., -uW*.16, 0.)); sl = smoothstep(.42, .74, b.g*.55 + b.r*.35 + .08); }
      float inre = kr*kr*kr; em += cLuft*(.006 + kr*(.55 + 1.9*sl) + inre*(8.5 + 21.*sl*sl))*mix(vec3(1.), vec3(1., 2.15, 4.4), sat(inre*.85 + sl*kr*.35))*smoothstep(-.002, -.03, p.y); } // luften glöder: en lugn kärna med ljusa slöjor
    if(jet.y > .001){ vec2 kn = kon(p); float fr = jet.x*JL; if(kn.x > -.002 && kn.x < fr*1.08 + .010 && kn.y < 2.2*(.0016 + .118*max(kn.x, 0.))){ vec3 j = jetFold(p); float w = .0016 + .118*max(j.x, 0.); float h = j.y/w; if(h < 2.2 && j.x > 0.){ vec4 b = br(p*vec3(9.) + 1.7); float b2 = br(p*31. + b.xyz*.5).g; float dn = (exp(-h*h*1.5) + 1.6*exp(-h*h*9.))*smoothstep(fr*1.08 + .004, fr*.86, j.x + (b.g - .5)*.05)*smoothstep(.10, .62, b2*.75 + b.g*.5 - .16*h); dn *= (.0018/(w*w*22. + .0009) + .30)*jet.y; vec2 rj = normalize(p.xz + 1e-5); vec3 l = vec3(rj.x*(R0 - .004), -.0075, rj.y*(R0 - .004)) - p; float d2 = dot(l,l) + .003; l /= sqrt(d2); float mu = dot(D, l), g = .72, ph = (1.-g*g)/pow(1.+g*g-2.*g*mu, 1.5)*.0796 + .035; float sk = exp(-dn*.55); vec3 lb = vec3(-rj.x*(R0 - .004), -.0075, -rj.y*(R0 - .004)) - p; float db = dot(lb,lb) + .003, mb = dot(D, lb)/sqrt(db), pb = (1.-g*g)/pow(1.+g*g-2.*g*mb, 1.5)*.0796; em += dn*(cStr*(ringM(rj)*(ph*1.7 + .13)/d2 + ringM(-rj)*pb*3.4/db)*vec3(.95,.975,1.)*sk + cLuft*2.4 + cKr*.25); ab += dn*7.; } } }
    if(eld.w > 0.){ vec3 e; float a; eldF(p, t, e, a); em += e*a*2.6; ab += a; em += eld.w*vec3(.055,.014,.0022)*smoothstep(.0, .05, t); }
    if(strom > .001){ vec3 e; float a; stromF(p, t, e, a); em += e*a; ab += a; }
    vec2 kb = eld2.x > .001 ? kon(p) : vec2(0., 9.); if(kb.y < 1.8*(.004 + .088*max(kb.x, 0.))){ vec3 j = jetFold(p); float w = .004 + .088*max(j.x, 0.), h = j.y/w; vec3 qb = p + vi(p*6. + eld2.z*.02)*.014; float b2 = br(qb*7.).g; float k = exp(-sq((h - 1.)/.30))*smoothstep(.055, .12, j.x)*smoothstep(.235, .17, j.x)*smoothstep(.50, .72, b2); em += vec3(.045,.19,1.)*k*eld2.x*20.; ab += k*2.; }
    float dT = exp(-ab*ds); c += Tr*em*(ab > .001 ? (1.-dT)/ab : ds); float dA = Tr*(1.-dT); zm += t*dA; zw += dA; Tr *= dT; if(Tr < .012) break; }
  if(dall > 0.){ vec3 p = cP + D*min(L, .30); vec4 a = br(p*3.6 + vec3(0., -uW*.16, 0.)), b = br(p*8.5 + vec3(uW*.03, -uW*.30, 0.)); hz = (a.rg - .5)*.8 + (b.rg - .5)*1.0; hz *= dall*smoothstep(.02, .25, L); }
  float fz = dot(D, -vec3(cW[2].xyz)); o0 = vec4(c, Tr); o1 = vec4(-pv.z, zm/zw*fz, hz); }`;
export const COMP = /* glsl */`uniform sampler2D tS, tZ, tV0, tV1; uniform mat4 pI; uniform float near, far, slojd; uniform vec2 px;
void main(){ vec2 hs = vec2(textureSize(tV1, 0)); vec2 hz = texture(tV1, vUv).zw; vec2 u = clamp(vUv + hz*.0030, .001, .999); vec3 s = texture(tS, u).rgb; float zb = texture(tZ, vUv).r; vec4 q = pI*vec4(0., 0., zb*2.-1., 1.); float z = -q.z/q.w;
  vec2 g = vUv*hs, c0 = floor(g - .5) + .5; vec4 v = vec4(0.); float tw = 0., zf = 0.; ivec2 mx = ivec2(hs) - 1; for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){ vec2 cc = c0 + vec2(x, y); vec2 bw = clamp(2. - abs(cc - g), 0., 1.); ivec2 c = clamp(ivec2(cc), ivec2(0), mx); vec4 a = texelFetch(tV0, c, 0); vec2 b = texelFetch(tV1, c, 0).xy; float w = (bw.x*bw.y + 1e-4)/(1. + 30.*abs(b.x - z)/z); v += a*w; zf += b.y*w; tw += w; } v /= tw; zf /= tw;
  o = vec4(s*v.a + v.rgb, 1.); float zz = mix(z, min(z, zf), smoothstep(.75, .35, v.a)); zz = clamp(zz, near*1.001, far*.999); gl_FragDepth = (far - near*far/zz)/(far - near); }`;
