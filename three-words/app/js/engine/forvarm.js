// Bygger all grafikkod (shaders) samtidigt i bakgrunden vid första besöket, medan vattnet på startsidan rör sig.
// Webbläsaren bygger annars ett program i taget, första gången det ritas, och då står sidan still. Den sparar det den har byggt,
// så när en scen ber om samma program finns det redan. Listan görs av tools/shaders.mjs. Stämmer den inte med koden byggs programmet som vanligt.
// Först det som startbilden behöver (forst stycken), resten när den syns.
export async function forvarm(gl, hamta, startbild) {
  const C = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR; if (!C || !window.DecompressionStream || window.INGEN_FORVARMNING) return 0;
  const { d, forst = 0 } = await hamta(), b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), { rader, kod, par } = JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
  const text = kod.map((L) => { let f = 0; return L.map((x) => rader[(f += x)]).join('\n'); }), vila = (ms) => new Promise((r) => setTimeout(r, ms)), kvar = [];
  for (let i = 0; i < par.length; i++) { if (gl.isContextLost()) return 0; const [v, f, a] = par[i], p = gl.createProgram(), S = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([typ, k]) => { const s = gl.createShader(typ); gl.shaderSource(s, text[k]); gl.compileShader(s); gl.attachShader(p, s); return s; });
    for (const [n, namn] of a) gl.bindAttribLocation(p, n, namn); gl.linkProgram(p); for (const s of S) gl.deleteShader(s); kvar.push(p); if (i === forst - 1) await startbild; else if (i % 12 === 11) await vila(0); }
  while (kvar.length) { if (gl.isContextLost()) return 0; if (gl.getProgramParameter(kvar[0], C)) { gl.deleteProgram(kvar.shift()); } else await vila(15); }
  return par.length;
}
