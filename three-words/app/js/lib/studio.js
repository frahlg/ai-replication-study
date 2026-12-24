// Ljus för fysiska material: en liten påhittad studio blir reflektionskarta (PMREM). Och text som textur.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { RoundedBoxGeometry };

// boxes: [{ p:[x,y,z], s:[bredd, höjd], c:0xffffff eller [r,g,b], k: styrka, l:[siktpunkt], r: rundning 0..1 }]. bg: bakgrundens färg [r,g,b] eller funktion(y -1..1) -> [r,g,b]
export function studioEnv(ctx, key, { boxes = [], bg = [0.02, 0.02, 0.025], sigma = 0.02 } = {}) {
  return ctx.shared('env:' + key, () => {
    const s = new THREE.Scene(), f = typeof bg === 'function' ? bg : () => bg;
    const g = new THREE.SphereGeometry(60, 48, 32), n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(f(g.attributes.position.getY(i) / 60), i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    for (const b of boxes) { const c = Array.isArray(b.c) ? new THREE.Color(...b.c) : new THREE.Color(b.c ?? 0xffffff), m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { c: { value: c.multiplyScalar(b.k ?? 5) }, r: { value: b.r ?? 0.25 } }, vertexShader: 'varying vec2 u; void main(){ u = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float r; void main(){ vec2 q = smoothstep(vec2(1.), vec2(1.-r), abs(u)); gl_FragColor = vec4(c, q.x*q.y); }' });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(...b.s), m); q.position.set(...b.p); q.lookAt(...(b.l || [0, 0, 0])); s.add(q); }
    const pm = new THREE.PMREMGenerator(ctx.r), prev = ctx.r.getRenderTarget(), t = pm.fromScene(s, sigma, 0.1, 100).texture; ctx.r.setRenderTarget(prev); pm.dispose(); return t;
  });
}
// reflektionskarta av en himmel (se sky.js): envFromSky(ctx, 'natt', dome.mesh)
export function envFromMesh(ctx, key, mesh, sigma = 0) { return ctx.shared('env:' + key, () => { const s = new THREE.Scene(), par = mesh.parent; s.add(mesh); const pm = new THREE.PMREMGenerator(ctx.r), prev = ctx.r.getRenderTarget(), t = pm.fromScene(s, sigma, 0.1, 1000).texture; ctx.r.setRenderTarget(prev); if (par) par.add(mesh); pm.dispose(); return t; }); }

// Text eller etikett som textur. draw(g, w, h) ritar på en 2D-duk. Typsnitten är inlästa när scenerna laddas: 'EB Garamond' och 'Barlow'.
export function drawTexture(w, h, draw, { srgb = true, mips = true, flipY = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 8; t.flipY = flipY; t.needsUpdate = true; return t;
}
// base64 -> typad matris (för data/*.json)
export function unpack(b64, Type = Uint8Array) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return Type === Uint8Array ? u : new Type(u.buffer); }
