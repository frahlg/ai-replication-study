// Ljud utanför filmen: skarvlösa rumsljud när bilden väntar på dig, och instrument som scenerna får spela på i utforskaren.
//
// Filmens eget ljud är en färdigblandad fil. Det här gäller bara när tiden står still. I film och i verktygsläge är allt tyst.
//   ctx.snd.play('bang', { gain, rate, pan })      ett ljud ur audio/fx/
//   ctx.snd.bell(hz, { gain, pan, sec })           en liten klocka
//   ctx.snd.train('bang', hz, gain)                samma ljud hz gånger i sekunden (kalla varje bildruta). Fort nog blir det en ton.
//   ctx.snd.string(hz, off, gain)                  en sträng som är off halvtoner falsk: 0 är rent (kalla när den ska knäppas)
//   ctx.snd.sure(gain)                             den säkra tonen: samma rena klang varje gång
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const SILENT = { on: false, play() {}, bell() {}, train() {}, string() {}, sure() {}, amb() {}, stop() {}, mute() {}, unlock() {} };

export function makeSound(base = './') {
  const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return SILENT;
  let ac = null, out = null, hall = null, now = null, loops = null, muted = false; const bufs = new Map(), trains = new Map();
  const start = () => { if (!ac) { ac = new Ctx(); out = ac.createGain(); out.gain.value = muted ? 0 : 1; const c = ac.createDynamicsCompressor(); c.threshold.value = -10; c.ratio.value = 6; out.connect(c).connect(ac.destination);
    hall = ac.createConvolver(); const n = ac.sampleRate * 2.6, b = ac.createBuffer(2, n, ac.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let y = 0; for (let i = 0; i < n; i++) { y += ((Math.random() * 2 - 1) - y) * .45; d[i] = y * Math.exp((-6.9 * i) / n); } } hall.buffer = b; const g = ac.createGain(); g.gain.value = .35; hall.connect(g).connect(out); }
    if (ac.state === 'suspended') ac.resume().catch(() => 0); return ac; };
  const buf = (f) => { if (!bufs.has(f)) { const o = { b: null, p: null }; bufs.set(f, o); o.p = fetch(base + f).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((a) => ac.decodeAudioData(a)).then((b) => (o.b = b)).catch(() => null); } return bufs.get(f); };
  const chain = (gain, pan, wet) => { const g = ac.createGain(); g.gain.value = gain; let e = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); e = p; } e.connect(out); if (wet) { const w = ac.createGain(); w.gain.value = wet; e.connect(w).connect(hall); } return g; };
  const S = {
    on: false, unlock: start, mute(m) { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : 1, ac.currentTime, .03); },
    play(name, { gain = .6, rate = 1, pan = 0, wet = .2, at = 0 } = {}) { if (!S.on || !start()) return; const o = buf(`audio/fx/${name}.mp3`), go = (b) => { if (!b) return; const s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(chain(gain, pan, wet)); s.start(ac.currentTime + at); }; if (o.b) go(o.b); else o.p.then((b) => S.on && go(b)); },
    bell(hz, { gain = .1, pan = 0, sec = 2.2, at = 0 } = {}) { if (!S.on || !start()) return; const t = ac.currentTime + at, g = chain(1, pan, .5); [[1, 1, 1], [2, .42, .72], [2.76, .3, .5], [5.4, .13, .28]].forEach(([m, a, d]) => { const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = hz * m; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(gain * a, t + .005); e.gain.exponentialRampToValueAtTime(1e-4, t + sec * d); o.connect(e).connect(g); o.start(t); o.stop(t + sec * d + .05); }); },
    string(hz, off = 0, gain = .16) { if (!S.on || !start()) return; const t = ac.currentTime, g = chain(1, 0, .4); [[1, .55], [2, -.38], [3, .22], [4, -.3]].forEach(([m, d]) => { const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = hz * m * 2 ** ((off * d) / 12); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(gain / m, t + .004); e.gain.exponentialRampToValueAtTime(1e-4, t + 2.4 / m); o.connect(e).connect(g); o.start(t); o.stop(t + 2.5); }); },
    sure(gain = .12) { if (!S.on || !start()) return; const t = ac.currentTime, g = chain(1, 0, .4); [[783.99, 1], [1174.66, .5], [1567.98, .12]].forEach(([f, a]) => { const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = f; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(gain * a, t + .006); e.gain.exponentialRampToValueAtTime(1e-4, t + 2); o.connect(e).connect(g); o.start(t); o.stop(t + 2.1); }); },
    train(name, hz, gain = .5) { if (!S.on || !start()) return; const o = buf(`audio/fx/${name}.mp3`); if (!o.b) return; let T = trains.get(name); const t = ac.currentTime; if (!T || T.next < t - .25) { T = { next: t + .03 }; trains.set(name, T); } if (hz <= .01) { T.next = t + .03; return; }
      while (T.next < t + .12) { const s = ac.createBufferSource(), e = ac.createGain(), L = Math.min(1.4, Math.max(.05, 2.6 / hz)); s.buffer = o.b; e.gain.setValueAtTime(gain * Math.min(1, 1.5 / Math.sqrt(Math.max(1, hz))), T.next); e.gain.setTargetAtTime(0, T.next + L * .45, L * .2); s.connect(e).connect(out); s.start(T.next); s.stop(T.next + L * 1.6); T.next += 1 / hz; } },
    async amb(name, vol = 1) { if (now?.name === name) { now.g.gain.setTargetAtTime(vol, ac.currentTime, .5); return; } const old = now; now = null; if (old) { old.g.gain.setTargetAtTime(0, ac.currentTime, .35); old.s?.stop(ac.currentTime + 2.2); } if (!name || !start()) return;
      const g = ac.createGain(); g.gain.value = 0; g.connect(out); const me = (now = { name, g, s: null }); loops = loops || (await fetch(base + 'audio/amb/loops.json').then((r) => r.json()).catch(() => ({}))); const b = await buf(`audio/amb/${name}.mp3`).p; if (!b || now !== me) return;
      const s = (me.s = ac.createBufferSource()); s.buffer = b; s.loop = true; const L = loops[name] || b.duration - .6; s.loopStart = .3; s.loopEnd = Math.min(b.duration - .05, .3 + L); s.connect(g); s.start(0, .3); g.gain.setTargetAtTime(vol, ac.currentTime, .6); },
    stop() { S.amb(null); trains.clear(); },
  };
  return S;
}
