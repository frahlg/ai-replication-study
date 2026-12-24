// Studions golv och vägg: målad skiva med rollerspår, skav och en blöt fläck. Speglar svagt, skarpare nära föremålets fot.
import * as THREE from 'three';
import { LJUS } from './ljus.js';

export function floorMaterial(U, S) {
  const V = (value) => ({ value });
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...S, tM: V(null), tMD: V(null), mVP: V(new THREE.Matrix4()), iMVP: V(new THREE.Matrix4()), uMOn: V(0), uJit: V(0), uWet: V(1) },
    vertexShader: 'out vec3 vP, vN; out vec2 vUv; void main(){ vP = position; vN = normal; vUv = uv; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
    fragmentShader: /* glsl */`in vec3 vP, vN; in vec2 vUv; out vec4 o; ${LJUS} uniform sampler2D tM, tMD, tSh; uniform mat4 mVP, iMVP, shVP; uniform float uMOn, uJit, uSh, uWet;
      float shadow(vec3 P){ if(uSh < .5) return 1.; vec4 q = shVP*vec4(P + vec3(0., .001, 0.), 1.); q.xyz = q.xyz/q.w*.5 + .5; if(any(lessThan(q.xyz, vec3(0.))) || any(greaterThan(q.xyz, vec3(1.)))) return 1.; float s = 0.; vec2 e = 1.15/vec2(textureSize(tSh, 0)); for(int j = -1; j <= 1; j++) for(int i = -1; i <= 1; i++) s += step(q.z - .0006, texture(tSh, q.xy + vec2(i, j)*e).r); return s/9.; }
      void main(){ vec4 b0 = texture(B0, vUv), b1 = texture(B1, vUv); vec3 N = normalize(vN), V = normalize(camP - vP); float dist = length(camP - vP); vec2 fp = vP.y < .002 ? vP.xz : vec2(vP.x, vUv.y*LT_);
        vec4 n0 = texture(tNoise, fp*.23), n1 = texture(tNoise, fp*.85 + .37), n2 = texture(tNoise, mat2(.8,.6,-.6,.8)*fp*2.6);
        vec3 alb = FLOOR*(1. + .16*(n0.r - .5) + .09*(n1.g - .5) + .05*(n2.r - .5)); float sc = n2.b*.55 + n1.b*.45; float wear = smoothstep(.38, .78, n0.g); alb *= 1. - sc*.17*(.35 + wear); alb = mix(alb, alb*vec3(.90,.875,.845), smoothstep(.55, .85, n1.r)*.5);
        float near = exp(-dot(vP.xz - vec2(.2,.5), vP.xz - vec2(.2,.5))*.12); float ro = .36 + .16*(n1.r - .5) + .12*(n2.g - .5) + sc*.12;
        // några droppar som stänkt över kanten
        vec2 wp = (vP.xz - vec2(-.02, .60)); float wet = 0.;
        vec2 dc = fp*9.; vec2 di = floor(dc); vec3 dh = hash32(di + 7.); float dr = length(fract(dc) - .25 - dh.xy*.5) - .10*dh.z; float drop = (1. - smoothstep(-.012, .012, dr))*step(.80, hash12(di*1.7 + 3.))*(1. - smoothstep(.30, .85, length(wp*vec2(.8, 1.1))))*step(vP.y, .001); wet = drop*uWet;
        N = normalize(N + vec3(n2.r - .5, 0., n2.g - .5)*.030*(1. - wet)); alb *= 1. - .34*wet; ro = mix(ro, .03, wet);
        // batterierna skymmer golvet mellan sig och lyser på det
        vec2 fu = fieldUV(vP.xz), sf = vec2(0.); float occ = 1.; vec3 gl = vec3(0.); if(uField > .5 && vP.y < .01 && all(greaterThan(fu, vec2(.004))) && all(lessThan(fu, vec2(.996)))){ vec4 s0 = textureLod(tState, fu, 0.), s1 = textureLod(tState, fu, 1.6), s2 = textureLod(tState, fu, 2.8); occ = (1. - .72*s0.r)*(1. - .42*s1.r)*(1. - .30*s2.r); vec2 kt = min(fu, 1. - fu)*FT_; float kf = smoothstep(.2, 4.4, min(kt.x, kt.y)); occ = mix(1., occ, kf); gl = lBatt*(s1.g*.016 + s2.g*.020)*(1. - .7*s0.r)*kf; sf = s1.rg; }
        float fw = 1., fb = 1., fs = 1.; if(uField > .5 && vP.y < .01){ vec2 cc = vec2(-99.); vec3 lb = normalize(P_LAMP - vP); fw = batSh(vP, D_WIN, cc, 1.); fb = batSh(vP, lb, cc, 1.); fs = batSh(vP, D_SPOT, cc, 1.); }
        float sh = fb; vec3 E = (lAmb*b0.r + lSoft*b0.g + lBath*b1.r)*occ + lWin*b0.b*fw + lSpot*b0.a*spotMask(vP)*fs + lBulb*b1.g*fb + lKey*b1.a*keyMask(vP) + gl + cycW(vP);
        vec3 R = reflect(-V, N); float nv = sat(dot(N, V)); float F = .04 + (max(1. - ro*1.15, .04) - .04)*pow(1. - nv, 5.); F = mix(F, .02 + .98*pow(1. - nv, 5.), wet);
        vec3 sp = envR(vP + N*.002, R, ro, vP.y < .01 ? sat(b0.r*1.35) : 0.)*mix(1., sat(b0.r + .15), .8);
        if(uMOn > .5 && vP.y < .02){ vec3 p = vP; vec4 q = mVP*vec4(p, 1.); vec2 uv = q.xy/q.w*.5 + .5; // spegelbilden, suddigare ju högre upp det speglade sitter
          vec4 acc = vec4(0.); float a0 = hash12(gl_FragCoord.xy + uJit*71.)*TAU; float d0 = texture(tMD, uv).r; vec4 w0 = iMVP*vec4(vec3(uv, d0)*2. - 1., 1.); float hh = d0 >= .99999 ? .35 : clamp(length(w0.xyz/w0.w - vP), 0., 2.5); 
          float rad = ro*ro*hh*.95/max(dist, .3) + .0006; float lod = clamp(log2(rad*float(textureSize(tM, 0).y)*.55), 0., 6.); const int K = 9; for(int i = 0; i < K; i++){ float f = sqrt((float(i) + .5)/float(K)), an = float(i)*2.39996 + a0; vec2 d = vec2(cos(an), sin(an))*f*rad*vec2(.75, 1.6); acc += textureLod(tM, uv + d + N.xz*vec2(.10, .16)*(1. - .5*wet), lod); } acc /= float(K); vec3 rc = dec(acc.rgb/max(acc.a, .001)); sp = mix(sp, rc, sat(acc.a)); }
        vec3 col = alb*E + sp*F; vec3 l = P_LAMP - vP; float d2 = dot(l, l); l /= sqrt(d2); col += lBulb*1.9/d2*specL(N, V, l, max(ro, .06), vec3(.04))*sh*sat(b1.g*6.); col += lSpot*spotMask(vP)*specL(N, V, D_SPOT, max(ro, .08), vec3(.04))*sat(b0.a*1.6); col += lWin*specL(N, V, D_WIN, max(ro, .10), vec3(.04))*sat(b0.b*2.4);
        if(sf.x > .02){ float far = smoothstep(.45, .95, sf.x)*farK(PITCH*uPxr/dist, V.y); if(far > .001) col = mix(col, farC((lAmb*b0.r + lSoft*b0.g)*.8 + lWin*b0.b + lSpot*b0.a*spotMask(vP) + lBulb*b1.g + lBath*b1.r, envR(vP + vec3(0.,.05,0.), vec3(-V.x, V.y + .02, -V.z), .35, 1.), 1. - smoothstep(.02, .3, sf.y/sf.x), lBatt*sf.y/sf.x), far); }
        o = vec4(enc(col), .10); }` });
}
