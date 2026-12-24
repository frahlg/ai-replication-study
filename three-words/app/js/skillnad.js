// 2018 | i dag: hans riktiga bild från disputationen bredvid samma sak som levande scen.
// Ett enda tal styr allt. p = 0: bara i dag. p = 0,5: båda, lika höga. p = 1: bara 2018.
const S43 = 4 / 3, mix = (a, b, u) => a + (b - a) * u, ram = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

export function layout(p, W, H) {
  let A, B, C; const port = W / H < 1.05;
  if (port) { // stående: 2018 överst, scenen under, förskjuten så att dess mitt hamnar mitt i det som är kvar
    const w = Math.min(W - 24, H * .38 * S43), h = w / S43, x = (W - w) / 2, y = Math.max(92, H * .115), rest = y + h + 92, dy = (rest + H) / 2 - H / 2;
    A = { b: [x, -h - 60, w, h], s: [0, 0, 1, 0] }; B = { b: [x, y, w, h], s: [0, dy, 1, rest - dy] }; C = { b: [x, (H - h) / 2 - 20, w, h], s: [0, H + 30, 1, 0] };
  } else {
    const m = W * .034, g = W * .028, a = W / H, h = Math.min(H * .7, (W - 2 * m - g) / (S43 + a)), w = h * S43, x = (W - w - g - h * a) / 2, y = (H - h) / 2 - H * .03, hs = Math.min(H * .7, (W * .9) / S43), ws = hs * S43;
    A = { b: [-w - 40, y, w, h], s: [0, 0, 1, 0] }; B = { b: [x, y, w, h], s: [x + w + g, y, h / H, 0] }; C = { b: [(W - ws) / 2, (H - hs) / 2 - H * .02, ws, hs], s: [W + 40, y, h / H, 0] };
  }
  const [P, Q, u] = p < .5 ? [A, B, p * 2] : [B, C, p * 2 - 1], f = (k) => P[k].map((v, i) => mix(v, Q[k][i], u)); return { bild: f('b'), scen: f('s'), port };
}

export function skillnad({ data, file, lang, name, stage, before }) {
  const el = document.createElement('section'); el.id = 'da'; el.hidden = true;
  el.innerHTML = '<div class="bild"><img alt=""><img alt=""><p></p></div><div class="lab v"><b></b><span></span></div><div class="lab h"><b></b><span></span></div><p class="rad"></p><div class="nx"><button><span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h13M11 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button></div><div class="dra"><i></i></div>'; before.after(el);
  const q = (s) => el.querySelector(s), bild = q('.bild'), im = [...el.querySelectorAll('img')], tom = q('.bild p'), v = q('.v'), h = q('.h'), rad = q('.rad'), dra = q('.dra'), nx = q('.nx'), T = (x) => x?.[lang()] ?? x?.en ?? '';
  const D = { p: 0, mal: 0, id: null, el, onchange: null }; let fran = 0, tid = 1, sida = 0, W = 0, H = 0;
  const url = (nr) => file(`img/2018/${String(nr).padStart(2, '0')}.jpg`);
  D.text = () => { const d = data.par[D.id]; if (!d) return; const sv = lang() === 'sv'; v.children[0].textContent = sv ? '13 december 2018' : '13 December 2018'; v.children[1].textContent = d.nr ? (sv ? `bild ${d.nr} av ${data.antal}` : `slide ${d.nr} of ${data.antal}`) : ''; h.children[0].textContent = sv ? 'I dag' : 'Today'; h.children[1].textContent = name(D.id); tom.textContent = d.nr ? '' : T(d); rad.textContent = d.nr ? T(d) : ''; if (D.nr) nx.querySelector('span').textContent = D.nr[0] < D.nr[1] ? (sv ? `Nästa, ${D.nr[0]} av ${D.nr[1]}` : `Next, ${D.nr[0]} of ${D.nr[1]}`) : sv ? 'Klart' : 'Done'; };
  D.scene = (id) => { if (id === D.id || !data.par[id]) return; D.id = id; if (!D.on()) return; vis(); };
  let varv = 0;
  function vis() { const d = data.par[D.id], ny = 1 - sida, nu = ++varv; if (!d) return; if (d.nr) { const u = url(d.nr); im[ny].onload = () => { if (nu !== varv) return; /* en senare bild har redan tagit över */ im[ny].classList.add('pa'); im[1 - ny].classList.remove('pa'); }; if (im[ny].dataset.u === u && im[ny].complete) im[ny].onload(); else { im[ny].dataset.u = u; im[ny].src = u; } sida = ny; } else im.forEach((i) => i.classList.remove('pa')); D.text(); }
  D.on = () => D.mal > 0 || D.p > 0;
  D.set = (p, w = innerWidth, hh = innerHeight) => { D.p = p; W = w; H = hh; const on = p > 0; if (el.hidden === on) { el.hidden = !on; document.body.classList.toggle('da', on); if (on) vis(); }
    if (!on) { for (const e of stage) { e.style.transform = ''; e.style.clipPath = ''; } return; }
    const L = layout(p, W, H), [x, y, bw, bh] = L.bild, [sx, sy, k, clip] = L.scen; for (const e of stage) { e.style.transformOrigin = '0 0'; e.style.transform = `translate(${sx.toFixed(2)}px,${sy.toFixed(2)}px) scale(${k.toFixed(5)})`; e.style.clipPath = clip > .5 ? `inset(${clip.toFixed(1)}px 0 0 0)` : ''; }
    Object.assign(bild.style, { transform: `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`, width: `${bw.toFixed(2)}px`, height: `${bh.toFixed(2)}px`, fontSize: `${(bh * .062).toFixed(2)}px` });
    const o = ram(.2, .5, p), oh = o * (1 - ram(.5, .75, p)); Object.assign(v.style, { transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-100%)`, width: `${bw}px`, opacity: o }); Object.assign(rad.style, { transform: `translate(${x.toFixed(1)}px,${(y + bh).toFixed(1)}px)`, width: `${bw}px`, opacity: o });
    Object.assign(h.style, L.port ? { transform: `translate(${x.toFixed(1)}px,${(y + bh + 48).toFixed(1)}px)`, width: `${bw}px`, opacity: oh } : { transform: `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translateY(-100%)`, width: `${(W * k).toFixed(1)}px`, opacity: oh });
    Object.assign(nx.style, L.port ? { transform: `translate(${x.toFixed(1)}px,${(y + bh + 38).toFixed(1)}px)`, width: `${bw}px`, opacity: oh } : { transform: `translate(${sx.toFixed(1)}px,${(sy + H * k).toFixed(1)}px)`, width: `${(W * k).toFixed(1)}px`, opacity: oh });
    Object.assign(dra.style, L.port ? { display: 'none' } : { display: '', transform: `translate(${((x + bw + sx) / 2 - 22).toFixed(1)}px,${y.toFixed(1)}px)`, height: `${bh}px`, opacity: oh }); };
  D.go = (m, direkt = false) => { D.mal = m; fran = D.p; tid = direkt ? 1 : 0; if (direkt) D.set(m); else if (m > 0 && D.p === 0) D.set(.0001); D.onchange?.(m > 0); };
  D.toggle = () => D.go(D.mal > 0 ? 0 : .5);
  D.tick = (dt) => { if (tid < 1) { tid = Math.min(1, tid + dt / .95); const u = tid < .5 ? 4 * tid ** 3 : 1 - (-2 * tid + 2) ** 3 / 2; D.set(mix(fran, D.mal, u)); } else if (D.p > 0 && (W !== innerWidth || H !== innerHeight)) D.set(D.p); };
  nx.firstElementChild.onclick = () => D.nasta?.();
  let g = null; dra.onpointerdown = (e) => { g = { x: e.clientX, p: D.p }; dra.setPointerCapture(e.pointerId); tid = 1; e.stopPropagation(); }; dra.onpointermove = (e) => { if (g) D.set(Math.min(1, Math.max(.001, g.p + (e.clientX - g.x) / (innerWidth * .9)))); };
  dra.onpointerup = dra.onpointercancel = () => { if (!g) return; g = null; D.go(D.p < .28 ? 0 : D.p > .72 ? 1 : .5); };
  return D;
}
