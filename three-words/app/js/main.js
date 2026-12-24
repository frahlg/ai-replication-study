// Spelaren. Tre sätt att se filmen: som film (rösten berättar), som presentation (du berättar, bilden väntar på dig)
// och som utforskare (tiden står still, du vrider och drar). Samma scener, samma klocka.
import * as THREE from 'three';
import { Core, POST } from './engine/core.js';
import { Director } from './engine/director.js';
import { Overlay } from './engine/overlay.js';
import { makeContext } from './engine/context.js';
import { makeSound } from './engine/sound.js';
import { forvarm } from './engine/forvarm.js';
import { clamp } from './engine/math.js';
import { MODULES, MOD, buildShots, buildHolds } from './shots.js';
import { skillnad } from './skillnad.js';

const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search), TOOL = Q.has('tool'), B = document.body;
const get = (k) => { try { return localStorage.getItem('treord.' + k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem('treord.' + k, v); } catch { /* privat läge */ } };
let lang = Q.get('lang') || get('lang') || 'en'; if (lang !== 'sv') lang = 'en'; // engelska är huvudspråket, svenskan ligger ett klick bort
const T = {
  loading: { sv: (a, b) => `Laddar scen ${a} av ${b}`, en: (a, b) => `Loading scene ${a} of ${b}` }, soon: { sv: (a, b) => `Börjar strax. Laddar scen ${a} av ${b}`, en: (a, b) => `Starting soon. Loading scene ${a} of ${b}` }, ready: { sv: (m) => `${m} minuter. Ha gärna ljudet på.`, en: (m) => `${m} minutes. Best with sound on.` },
  nogl: { sv: 'Din webbläsare kan inte visa 3D-grafiken. Prova en nyare Chrome, Edge eller Safari på en dator.', en: 'Your browser cannot show the 3D graphics. Try a recent Chrome, Edge or Safari on a computer.' },
  tapp: { sv: 'Grafikminnet tog slut. Nu går filmen i ett lättare läge.', en: 'The graphics ran out of memory. The film now runs in a lighter mode.' }, tapp2: { sv: 'Grafiken stannade igen. Stäng andra flikar och ladda om sidan.', en: 'The graphics stopped again. Close other tabs and reload the page.' }, fran: { sv: (x) => `Fortsätt från ${x}`, en: (x) => `Continue from ${x}` },
  chapters: { sv: 'Kapitel', en: 'Chapters' }, explore: { sv: 'Utforska', en: 'Explore' }, back: { sv: 'Tillbaka till filmen', en: 'Back to the film' }, exploreList: { sv: 'Välj något att utforska', en: 'Pick something to explore' },
  keys: { sv: 'Högerpil: nästa. Vänsterpil: tillbaka. N: göm det här. K: kapitel. D: bilden från 2018 bredvid. Esc: avsluta.', en: 'Right arrow: next. Left arrow: back. N: hide this. K: chapters. D: the 2018 slide beside it. Esc: leave.' },
  keysP: { sv: 'P: talarvy i eget fönster.', en: 'P: speaker view in its own window.' }, nu: { sv: 'Säg', en: 'Say' }, sedan: { sv: 'Sedan', en: 'Next' }, talar: { sv: 'Talarvy', en: 'Speaker view' },
  byter: { sv: 'Byter till svenska', en: 'Switching to English' }, drag: { sv: 'Dra i bilden för att vrida.', en: 'Drag the picture to look around.' }, again: { sv: 'Spela filmen igen', en: 'Play the film again' }, play: { sv: 'Spela filmen', en: 'Play the film' },
};
const tr = (x) => x?.[lang] ?? x?.en ?? x?.sv ?? '';

const fonts = Promise.all(['300 40px Barlow', '400 40px Barlow', '500 40px Barlow', '600 40px Barlow', '400 40px "EB Garamond"', '500 40px "EB Garamond"', '600 40px "EB Garamond"', 'italic 400 40px "EB Garamond"'].map((f) => document.fonts.load(f, 'Åäö0').catch(() => 0)));
const js = async (f) => (await fetch(f)).json(), fil = (f) => window.FIL?.(f) || f; // i enfilsversionen ligger filerna inbakade
const D18 = await js('data/2018.json'), tl = await js('data/timeline.json'), shots = buildShots(tl), DUR = tl.duration, SC = tl.scenes, scene = (id) => SC.find((s) => s.id === id), sceneAt = (t) => SC.find((s) => t >= s.start && t < s.end) || SC[SC.length - 1];

let holds = buildHolds(tl, lang);

// ---------- bild ----------
const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
const TAPP = (() => { try { const k = 'treord.tappad', x = JSON.parse(sessionStorage.getItem(k)); sessionStorage.removeItem(k); return x; } catch { return null; } })(); // grafikkortet gav upp nyss: då börjar vi om i lättare läge, på samma ställe
const quality = Q.get('q') || (phone || TAPP ? 'low' : 'high');
let core; try { core = new Core($('c'), { quality, preserve: TOOL }); } catch (e) { $('info').textContent = tr(T.nogl); document.querySelector('.go').hidden = true; throw e; }
const overlay = new Overlay($('overlay')), ctx = await makeContext(core, overlay, { lang });
let dprMax = TOOL ? 1 : Number(Q.get('dpr')) || Math.min(devicePixelRatio || 1, phone || TAPP ? 1 : 1.5, Math.sqrt(5.5e6 / (innerWidth * innerHeight))), dpr = dprMax; // högst 5,5 miljoner punkter, annars tar stora skärmar för mycket minne
const dprOf = {}; let ned = 1; const want = (id) => (Q.has('dpr') ? dprMax : clamp(Math.min(dprMax, dprOf[id] ?? dprMax) * ned, .55, dprMax)); // upplösning per scen: mäts vid laddningen
const visa = TOOL ? 0 : Math.min(devicePixelRatio || 1, Number(Q.get('visa')) || 2); const size = () => { core.setSize(innerWidth, innerHeight, dpr, Math.max(dpr, visa)); overlay.size(innerWidth, innerHeight); }; size(); addEventListener('resize', size);
const DA = skillnad({ data: D18, file: fil, lang: () => lang, name: (id) => tr(scene(id)?.name), stage: [$('c'), $('overlay')], before: $('overlay') }); // hans bild från 2018 bredvid scenen

// en scen som inte går att ladda får inte stoppa filmen
class Blank { constructor() { this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(); this.post = { ...POST }; } update() {} }
const mods = Object.fromEntries(Object.entries(MODULES).map(([k, f]) => [k, async () => { try { return await f(); } catch (e) { console.error(`Scenen ${k} gick inte att ladda:`, e); return { default: Blank }; } }]));
const dir = new Director(core, ctx, shots, mods);
await fonts;

// ---------- undertexter ----------
const CC = Object.fromEntries(['sv', 'en'].map((l) => [l, tl.cc[l].map(([a, b, text]) => ({ a, b, text }))])); // görs av tools/undertexter.py: en mening i taget, när den sägs
let ccOn = get('cc') !== '0', ccNow = null;
const showCC = (t, on = ccOn) => { const c = on ? CC[lang].find((x) => t >= x.a - .06 && t < x.b) : null, s = c ? c.text : ''; if (s !== ccNow) { $('cc').textContent = s; ccNow = s; } };

// ---------- verktygsläge: filmen renderas ruta för ruta ----------
if (TOOL) {
  B.className = 'tool'; for (const id of ['start', 'top', 'ctl']) $(id).remove();
  const cc = Q.get('cc') === '1'; window.FILM = { ready: false, core, ctx, dir, DA, duration: DUR, shots, start: (id) => scene(id)?.start ?? 0, render: async (t, { n = 1, fps = 30 } = {}) => { await dir.prepareAt(t); showCC(t, cc); dir.drawFilm(t, t, { n, fps }); return dir.at(t).map((s) => s.id); } };
  await dir.prepareAt(Number(Q.get('from') || 0)); window.FILM.ready = true;
} else {

// ---------- ljud ----------
const A = { film: new Audio(), bed: new Audio() }, snd = (ctx.snd = makeSound()); A.film.preload = 'auto'; A.bed.preload = 'none';
const file = fil;
const src = (el, f) => { if (el.dataset.f !== f) { el.dataset.f = f; el.src = file(f); } };
let muted = false; const AMB = { ord: 'sea_night', ljus: 'sea_night', fartyg: 'ship_night', maskin: 'engine_room', cylinder: 'engine_room', glas: 'stream', bad: 'bath', aret: 'valley', vatskor: 'wood_hall', vaxjo: 'wood_hall', notan: 'void', skarm: 'home_night', halet: 'void', ai: 'void', mars: 'observatory', tillbaka: 'bath', spiken: 'wood_hall', igen: 'sea_dawn' };
const amb = (id, vol) => { snd.on = S.mode === 'explore' || S.mode === 'present'; snd.amb(vol > 0 ? AMB[id] : null, vol); };

// ---------- tillstånd ----------
const S = { mode: 'start', t: 0, w: 0, playing: false, hold: null, ex: null, seen: 0, fran: TAPP?.t > 2 ? TAPP.t : 0 }; // hold: index i holds som vi spelar fram till
const track = () => (S.mode === 'present' ? A.bed : A.film);
let est = 0, lastNow = performance.now(), tw = 0;
function play() { S.playing = true; B.classList.add('playing'); if (S.da) { est = S.t; A.film.pause(); A.bed.pause(); amb(sceneAt(S.t).id, .8); return; } const a = track(); src(a, S.mode === 'present' ? 'audio/bed.mp3' : `audio/mix-${lang}.mp3`); a.muted = muted; if (Math.abs(a.currentTime - S.t) > .12) a.currentTime = S.t; est = S.t; a.play().catch(() => { S.noAudio = true; }); amb('', 0); }
function pause(ambient = false) { S.playing = false; B.classList.remove('playing'); A.film.pause(); A.bed.pause(); amb(sceneAt(S.t).id, ambient ? .8 : 0); }
function seek(t) { S.t = est = clamp(t, 0, DUR - .05); S.w = S.t; const a = track(); if (a.dataset.f && a.readyState) a.currentTime = S.t; if (S.mode === 'explore') leaveExplore(false); wake(); }
function mode(m) { S.mode = m; B.className = B.className.replace(/\b(start|film|present|explore)\b/g, '').trim() + ' ' + m; wake(); }

function film(from = 0) { hideAll(); slutaJamfora(); mode('film'); S.hold = null; seek(from); play(); }
function present(i = 0) { hideAll(); slutaJamfora(); mode('present'); S.hold = i; seek(i ? holds[i - 1].t : 0); play(); $('notes').hidden = get('notes') === '0'; notes(); }
// 2018 mot i dag: ett stopp per scen. Scenen lever, rösten är tyst, och hans bild står bredvid.
const par = () => SC.filter((s) => D18.par[s.id]).map((s) => ({ t: s.start + (D18.par[s.id].sek ?? (s.end - s.start) * .6), scene: s.id }));
function jamfor(i = 0) { hideAll(); S.da = true; B.classList.add('jmf'); holds = par(); mode('present'); S.hold = clamp(i, 0, holds.length - 1); const h = holds[S.hold]; seek(Math.max(scene(h.scene).start + .05, h.t - 4)); play(); if (!DA.on()) DA.go(.5); DA.nr = [S.hold + 1, holds.length]; DA.text(); }
function slutaJamfora() { if (!S.da) return; S.da = false; B.classList.remove('jmf'); holds = buildHolds(tl, lang); }
function step(d) { if (S.da) return S.hold + d >= holds.length ? tillStart() : jamfor(S.hold + d); // framåt: spela till nästa hållpunkt. bakåt: börja om på tanken innan
  let i = S.hold ?? 0; if (d > 0) { if (S.playing && S.t < holds[i].t - .05) { S.t = est = holds[i].t - .02; A.bed.currentTime = S.t; } else i = Math.min(holds.length - 1, i + 1); S.hold = i; if (!S.playing) play(); }
  else { i = Math.max(0, S.playing ? i - 1 : i); S.hold = i; seek(i ? holds[i - 1].t : 0); play(); } notes(); }
function notes() { if (S.mode !== 'present' || S.da) return; const h = holds[S.hold], s = scene(h.scene).seg[h.seg], nx = holds[S.hold + 1], n = nx && scene(nx.scene).seg[nx.seg]; $('notes').innerHTML = ''; const p = document.createElement('div'); p.textContent = s[lang] || s.sv; const q = document.createElement('small'); q.textContent = n ? (lang === 'sv' ? 'Sedan: ' : 'Next: ') + (n[lang] || n.sv) : ''; const k = document.createElement('small'); k.textContent = tr(T.keys) + (OWN ? ' ' + tr(T.keysP) : ''); $('notes').append(p, q); if (S.hold < 2) $('notes').append(k); /* tangenterna visas bara i början */ talare(s, n); }

// talarvyn: ett eget fönster på din egen skärm med repliken, nästa replik och tiden, medan publiken ser filmen
const OWN = (() => { try { return window.top === window; } catch { return false; } })(); let tv = null, tv0 = 0;
function openTalare() { if (!OWN) return; tv = window.open('', 'talare', 'width=980,height=640'); if (!tv) return; tv0 ||= Date.now(); const d = tv.document; d.documentElement.lang = lang; d.head.innerHTML = `<title>${tr(T.talar)}</title><style>body{margin:0;background:#0c0e12;color:#e9edf3;font:400 34px/1.38 Barlow,system-ui,sans-serif;padding:34px 42px;display:grid;grid-template-rows:auto 1fr auto;gap:22px;min-height:100vh;box-sizing:border-box}header{display:flex;justify-content:space-between;font-size:22px;color:#9fb0c6;font-variant-numeric:tabular-nums}small{display:block;font-size:19px;color:#8fa0b6;margin-bottom:6px}#n{font-size:23px;color:#b9c5d6;border-top:1px solid #2a313c;padding-top:18px}</style>`; d.body.innerHTML = '<header><span id="k"></span><span id="u"></span></header><main id="s"></main><div id="n"></div>'; tv.onkeydown = (e) => { const k = e.key.toLowerCase(); if ([' ', 'arrowright', 'pagedown', 'enter'].includes(k)) { e.preventDefault(); step(1); } else if (['arrowleft', 'pageup'].includes(k)) { e.preventDefault(); step(-1); } }; notes(); }
function talare(s, n) { if (!tv || tv.closed) return; const d = tv.document, put = (id, h, t) => { const e = d.getElementById(id); e.innerHTML = ''; if (h) { const m = d.createElement('small'); m.textContent = h; e.append(m); } e.append(t || ''); }; const h = holds[S.hold]; put('k', '', `${tr(scene(h.scene).name)}, ${S.hold + 1} / ${holds.length}`); put('s', tr(T.nu), s[lang] || s.sv); put('n', n ? tr(T.sedan) : '', n ? n[lang] || n.sv : ''); }
setInterval(() => { if (tv && !tv.closed) { const e = tv.document.getElementById('u'), x = (Date.now() - tv0) / 1000; if (e) e.textContent = `${tr({ sv: 'Tid', en: 'Time' })} ${fmt(x)}, ${tr({ sv: 'klockan', en: 'clock' })} ${new Date().toLocaleTimeString(lang === 'sv' ? 'sv-SE' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}`; } }, 500);

// ---------- utforska ----------
const exDef = (id) => dir.obj(MOD[id])?.constructor.explore?.[id];
function explore(id) { const d = exDef(id); if (!d) return; hideAll(); if (DA.on()) DA.go(0, true); if (S.mode !== 'explore') S.ret = { mode: S.mode, t: S.t }; pause(); mode('explore'); const s = scene(id), at = typeof d.at === 'number' ? d.at : (d.at in s.ev ? s.ev[d.at] : s.seg[d.at] ? s.seg[d.at].t1 : (s.end - s.start) / 2); S.t = est = s.start + at; S.w = S.t; S.ex = id; Object.assign(ctx.orbit, { yaw: 0, pitch: 0, dolly: 0 }); amb(id, .8); panel(id, d); }
function leaveExplore(back = true) { if (back && S.da) { S.ex = S.ret = null; return jamfor(S.hold); } S.ex = null; $('panel').hidden = true; const r = S.ret || { mode: 'start', t: 0 }; S.ret = null; if (back) { mode(r.mode === 'start' ? 'film' : r.mode); S.t = est = r.t; S.w = r.t; amb('', 0); if (r.mode === 'start') { mode('start'); } } else if (S.mode === 'explore') mode('film'); }
function panel(id, d) { const P = $('panel'); P.hidden = false; P.innerHTML = ''; const h = document.createElement('h2'); h.textContent = tr(d.title); const p = document.createElement('p'); p.textContent = id === 'mars' ? tr(d.hint) : `${tr(d.hint)} ${tr(T.drag)}`; /* på Mars säger hinten redan hur man vrider */ const x = document.createElement('button'); x.className = 'x'; x.setAttribute('aria-label', tr(T.back)); x.innerHTML = '<svg viewBox="0 0 20 20"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="1.8"/></svg>'; x.onclick = () => leaveExplore(); P.append(x, h, p);
  for (const c of d.controls || []) { if (ctx.user[c.key] === undefined) ctx.user[c.key] = c.value; const lab = document.createElement('label');
    if (c.type === 'range') { const o = document.createElement('output'), i = document.createElement('input'), fmt = (v) => (c.format ? c.format(v, ctx) : ctx.num(v, c.step < 1 ? 1 : 0) + (c.unit ? ' ' + tr(typeof c.unit === 'object' ? c.unit : { sv: c.unit, en: c.unit }) : '')); Object.assign(i, { type: 'range', min: c.min, max: c.max, step: c.step ?? 1, value: ctx.user[c.key] }); o.textContent = fmt(ctx.user[c.key]); i.oninput = () => { ctx.user[c.key] = Number(i.value); o.textContent = fmt(ctx.user[c.key]); }; lab.append(tr(c.label), o, i); P.append(lab); }
    else if (c.type === 'toggle') { const b = document.createElement('button'); b.className = 'b'; b.textContent = tr(c.label); b.setAttribute('aria-pressed', !!ctx.user[c.key]); b.onclick = () => { ctx.user[c.key] = !ctx.user[c.key]; b.setAttribute('aria-pressed', ctx.user[c.key]); }; P.append(b); }
    else if (c.type === 'choice') { const w = document.createElement('div'); c.options.forEach((op) => { const b = document.createElement('button'); b.className = 'b'; b.textContent = tr(op.label); b.setAttribute('aria-pressed', ctx.user[c.key] === op.value); b.onclick = () => { ctx.user[c.key] = op.value; [...w.children].forEach((y) => y.setAttribute('aria-pressed', y === b)); }; w.append(b); }); P.append(w); }
    else if (c.type === 'button') { const b = document.createElement('button'); b.className = 'b'; b.textContent = tr(c.label); b.onclick = () => { ctx.user[c.key] = (ctx.user[c.key] || 0) + 1; ctx.user[c.key + 'At'] = S.w; }; P.append(b); } } }

// ---------- kapitel ----------
function chapters(only = false) { pauseIf(); const C = $('chap'); C.hidden = false; C.innerHTML = ''; const h = document.createElement('h2'); h.textContent = tr(only ? T.exploreList : T.chapters); const x = document.createElement('button'); x.className = 'x'; x.setAttribute('aria-label', 'Esc'); x.innerHTML = '<svg viewBox="0 0 20 20"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="1.8"/></svg>'; x.onclick = () => { C.hidden = true; resumeIf(); }; const ol = document.createElement('ol');
  for (const s of SC) { const d = exDef(s.id); if (only && !d) continue; const li = document.createElement('li'), b = document.createElement('button'), im = new Image(); im.src = file(`img/${s.id}.jpg`); im.alt = ''; im.loading = 'lazy'; const t = document.createElement('b'), n = document.createElement('span'); t.textContent = only ? tr(d.title) : tr(s.name); n.textContent = only ? tr(s.name) : fmt(s.start); b.append(im, t, n); b.onclick = () => { C.hidden = true; S.res = false; if (only) explore(s.id); else if (S.da) jamfor(holds.findIndex((q) => q.scene === s.id)); else if (S.mode === 'present') present(holds.findIndex((q) => q.scene === s.id)); else film(s.start + .01); }; li.append(b); ol.append(li); }
  C.append(x, h, ol); x.focus(); }
const pauseIf = () => { S.res = S.playing; if (S.playing) pause(); }, resumeIf = () => { if (S.res) play(); S.res = false; };
function tillStart() { pause(); hideAll(); slutaJamfora(); DA.go(0, true); S.t = S.w = est = 0; mode('start'); }
function hideAll() { $('chap').hidden = true; $('panel').hidden = true; $('notes').hidden = true; }

// ---------- knappar ----------
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function toggle() { if (S.mode === 'explore') return leaveExplore(); if (S.mode === 'present') return step(1); if (S.playing) pause(); else { if (S.t > DUR - 1) seek(0); play(); } wake(); }
// Man får trycka direkt. Är scenerna inte laddade ännu så ställs valet i kö, och ljudet låses upp medan klicket gäller.
const when = (id, fn, a, f) => { $(id).onclick = () => { if (S.ready) return fn(); if (S.ko) return; S.ko = fn; $(id).classList.add('vald'); B.classList.add('koad'); info(); if (a) { src(a, f()); a.muted = true; a.play().then(() => { if (!S.playing) { a.pause(); a.currentTime = 0; } a.muted = muted; }).catch(() => { a.muted = muted; }); } }; };
when('play', () => { const t = S.fran || 0; S.fran = 0; film(t); }, A.film, () => `audio/mix-${lang}.mp3`); when('present', () => present(0), A.bed, () => 'audio/bed.mp3'); when('explore', () => chapters(true)); when('diff', () => jamfor(0)); $('pp').onclick = toggle; $('bk').onclick = () => chapters(); $('bx').onclick = () => (S.mode === 'explore' ? leaveExplore() : explore(sceneAt(S.t).id));
$('bd').onclick = () => { if (S.mode === 'explore' || S.mode === 'start') return; if (S.da) { const t = S.t; film(t); return DA.go(0); } DA.toggle(); wake(); }; DA.onchange = (on) => $('bd').setAttribute('aria-pressed', on); DA.nasta = () => step(1);
$('bc').onclick = () => { ccOn = !ccOn; put('cc', ccOn ? '1' : '0'); labels(); }; $('bm').onclick = () => { muted = !muted; for (const a of Object.values(A)) a.muted = muted; snd.mute(muted); labels(); };
$('bf').onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else (document.documentElement.requestFullscreen?.() || Promise.resolve()).catch?.(() => 0); };
// Språkbyte. Texten ovanpå byts direkt. Text som är målad i scenerna (etiketter, papper, tavlor) byggs om, och under tiden står filmen still.
$('lang').onclick = () => { if (S.playing) { S.efter = true; pause(); } lang = ctx.lang = lang === 'sv' ? 'en' : 'sv'; put('lang', lang); ccNow = null; labels(); { const h = S.hold == null ? null : holds[S.hold]; if (!S.da) { holds = buildHolds(tl, lang); if (h) S.hold = Math.max(0, holds.findIndex((x) => x.t >= h.t - .5)); } } if (A.film.dataset.f) src(A.film, `audio/mix-${lang}.mp3`); if (S.ex) panel(S.ex, exDef(S.ex)); notes(); if (S.ready) sprakbyte(); };
async function sprakbyte() { S.byter = true; S.ready = false; B.classList.remove('ready'); $('bar').style.width = '0%'; const t0 = performance.now(); let n = 0; info(); $('cc').textContent = ''; await new Promise((r) => setTimeout(r, 30));
  for (let kv; (kv = dir.gamla(S.mode === 'start' ? 0 : S.t)).length; ) { info(); if (S.mode !== 'start') $('cc').textContent = tr(T.byter); await idle(); try { await dir.byggOm(kv[0]); await varm(kv[0], [.3, .85]); } catch (e) { console.error('Scenen gick inte att bygga om:', kv[0], e); dir.inst.get(kv[0]).lang = lang; } n++; $('bar').style.width = (n / (n + kv.length - 1)) * 100 + '%'; }
  if (S.mode === 'film' && A.film.dataset.f && A.film.readyState < 1) await Promise.race([new Promise((r) => A.film.addEventListener('loadedmetadata', r, { once: true })), new Promise((r) => setTimeout(r, 4000))]);
  S.byter = false; S.bytt = [n, Math.round(performance.now() - t0)]; ccNow = null; $('cc').textContent = ''; S.ready = true; B.classList.add('ready'); labels(); const ko = S.ko; S.ko = null; B.classList.remove('koad'); for (const e of document.querySelectorAll('.go .vald')) e.classList.remove('vald'); if (ko) { S.efter = false; ko(); } else if (S.efter) { S.efter = false; play(); } }
const order = [...new Set(shots.map((s) => s.mod))]; let k = 0; const info = () => { $('info').textContent = S.ready ? tr(T.ready)(Math.round(DUR / 60)) : S.byter ? tr(T.byter) : tr(S.ko ? T.soon : T.loading)(Math.min(k + 1, order.length), order.length); };
function labels() { document.documentElement.lang = lang; document.title = lang === 'sv' ? 'Tre ord' : 'Three Words'; for (const e of document.querySelectorAll('[data-asv]')) e.setAttribute('aria-label', e.dataset[`a${lang}`]); for (const e of document.querySelectorAll('[data-sv]')) e.textContent = e.dataset[lang]; $('lang').firstElementChild.textContent = lang === 'sv' ? 'English' : 'Svenska'; $('lang').title = lang === 'sv' ? 'English' : 'Svenska'; $('bc').setAttribute('aria-pressed', ccOn); $('bm').classList.toggle('off', muted); info(); DA.text(); if (S.seen) $('play').lastElementChild.textContent = tr(T.again); if (S.fran) $('play').lastElementChild.textContent = tr(T.fran)(fmt(S.fran)); if (TAPP && S.ready && !S.seen) $('info').textContent = tr(T.tapp); }
const bar = $('tl'), at = (e) => { const r = bar.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * DUR; };
bar.onpointerdown = (e) => { bar.setPointerCapture(e.pointerId); const t = at(e); if (S.da) jamfor(holds.findIndex((h) => h.scene === sceneAt(t).id)); else if (S.mode === 'present') { const i = holds.findIndex((h) => h.t > t); present(Math.max(0, i)); } else { if (S.mode === 'explore') leaveExplore(false); seek(t); } }; bar.onpointermove = (e) => { const t = at(e), s = sceneAt(t); $('tt').textContent = `${tr(s.name)}, ${fmt(t)}`; $('tt').style.left = clamp((t / DUR) * 100, 6, 94) + '%'; if (e.buttons && S.mode === 'film') seek(t); };
$('tk').innerHTML = SC.slice(1).map((s) => `<i style="left:${((s.start / DUR) * 100).toFixed(3)}%"></i>`).join('');

let wakeT = 0; function wake() { B.classList.add('ui'); wakeT = performance.now(); } for (const ev of ['pointermove', 'pointerdown', 'keydown']) addEventListener(ev, wake, { passive: true });
const cv = $('c'); let drag = null;
cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, m: 0 }; cv.setPointerCapture(e.pointerId); ctx.pointer.x = e.clientX / innerWidth; ctx.pointer.y = e.clientY / innerHeight; ctx.pointer.on = true; ctx.pointer.down = true; };
addEventListener('pointermove', (e) => { ctx.pointer.x = e.clientX / innerWidth; ctx.pointer.y = e.clientY / innerHeight; ctx.pointer.on = true; if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.m += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (S.mode === 'explore' && !ctx.user.noOrbit) { ctx.orbit.yaw -= dx * .004; ctx.orbit.pitch = clamp(ctx.orbit.pitch - dy * .003, -.9, .9); } });
addEventListener('pointerup', () => { ctx.pointer.down = false; if (drag && drag.m < 8 && S.ready) { if (S.mode === 'film') toggle(); else if (S.mode === 'present') step(1); else if (S.mode === 'explore') ctx.user.click = (ctx.user.click || 0) + 1; } drag = null; });
cv.addEventListener('wheel', (e) => { if (S.mode === 'explore') { ctx.orbit.dolly = clamp(ctx.orbit.dolly + e.deltaY * .0008, -1.1, .9); e.preventDefault(); } }, { passive: false });
addEventListener('keydown', (e) => { if ((!S.ready && e.key !== 'Enter') || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(), inp = e.target.matches?.('input'), btn = e.target.matches?.('button');
  if (k === 'escape') { if (!$('chap').hidden) { $('chap').hidden = true; resumeIf(); } else if (S.mode === 'explore') leaveExplore(); else if (S.da) tillStart(); else if (DA.mal > 0) DA.go(0); else if (S.mode !== 'start') tillStart(); return; } if (!$('chap').hidden || inp) return;
  if (S.mode === 'start') { if (k === 'enter' && !btn) $('play').click(); return; }
  if ((k === ' ' || k === 'enter') && btn) return; if (k === ' ' || k === 'enter') { e.preventDefault(); toggle(); } else if (['arrowright', 'pagedown'].includes(k)) { e.preventDefault(); if (S.mode === 'present') step(1); else if (S.mode === 'film') seek(S.t + 5); } else if (['arrowleft', 'pageup'].includes(k)) { e.preventDefault(); if (S.mode === 'present') step(-1); else if (S.mode === 'film') seek(S.t - 5); }
  else if (k === 'c' || k === 't') $('bc').click(); else if (k === 'f') $('bf').click(); else if (k === 'm') $('bm').click(); else if (k === 'k') chapters(); else if (k === 'd' || k === '2') $('bd').click(); else if (k === 'e' || k === 'u') $('bx').click(); else if (k === 'p' && S.mode === 'present') openTalare(); else if (k === 'n' && S.mode === 'present') { const n = $('notes'); n.hidden = !n.hidden; put('notes', n.hidden ? '0' : '1'); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.playing) pause(); });

// ---------- om grafikkortet ger upp ----------
$('c').addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (S.lost) return; const t = S.mode === 'explore' ? S.ret?.t || 0 : S.t; S.lost = S.busy = true; pause(); let ok = false; try { sessionStorage.setItem('treord.tappad', JSON.stringify({ t })); ok = !TAPP && !!sessionStorage.getItem('treord.tappad'); } catch { /* inget minne att spara i: då säger vi det i stället */ }
  if (ok) location.reload(); else { hideAll(); mode('start'); $('info').textContent = tr(T.tapp2); } });

// ---------- bildslingan ----------
let acc = 0, cnt = 0, slow = 0, good = 0, lastScene = '', lastSid = ''; const res = (id) => { const d = want(id); if (Math.abs(d - dpr) > .03) { dpr = d; size(); } };
function loop(now) {
  requestAnimationFrame(loop); if (now - lastNow < 12) return; const dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
  if (S.playing) { const a = track(); est += dt; if (!S.noAudio && !S.da && a.readyState > 1 && !a.paused) { const e = a.currentTime - est; if (Math.abs(e) > .2) est = a.currentTime; else est += e * .06; } else if (!S.noAudio && !S.da && a.readyState < 2) est -= dt; S.t = est; S.w += dt;
    if (S.mode === 'present' && S.t >= holds[S.hold].t) { S.t = est = holds[S.hold].t; pause(true); } if (S.t >= DUR - .05) { S.t = DUR - .05; pause(); S.seen = 1; hideAll(); setTimeout(() => { S.t = S.w = est = 0; mode('start'); labels(); }, 400); } }
  else S.w += dt;
  if (Math.abs(S.w - S.t) < .3 && S.playing) S.w = S.t;
  if (!S.busy) { const t0 = performance.now(); const start = S.mode === 'start'; // en scen som går sönder får inte stoppa klockan
    try { dir.draw(start ? Math.min(1.2, S.w * .1) : S.t, S.w, { orbit: ctx.orbit, explore: S.mode === 'explore', film: false }); } catch (e) { const k = String(e.message); if (!S.err?.has(k)) { (S.err ||= new Set()).add(k); console.error('Bildrutan gick inte att rita:', e); } } void t0; }
  if (S.mode === 'start' && DA.on()) DA.go(0, true); DA.scene(sceneAt(S.t).id); DA.tick(dt);
  if (!S.byter) showCC(S.t, ccOn && S.mode === 'film');
  const sid = S.mode === 'start' ? 'ord' : S.ex || sceneAt(S.t).id; if (sid !== lastSid) { lastSid = sid; if (good > 6) { ned = Math.min(1.5, ned * 1.12); good = 0; } acc = cnt = slow = 0; res(sid); }
  acc += dt; cnt++; if (acc > 1) { const f = acc / cnt; acc = cnt = 0; slow = f > .0225 ? slow + 1 : 0; good = f < .0185 ? good + 1 : 0; if (slow > 1 && dpr > .56 && S.ready) { ned *= .86; slow = 0; res(sid); } }
  if (S.mode !== 'start') { $('tp').style.width = (S.t / DUR) * 100 + '%'; const tid = fmt(S.t); if (tid !== S.tid) { S.tid = tid; $('tm').innerHTML = `${tid}<span> / ${fmt(DUR)}</span>`; } bar.setAttribute('aria-valuemax', Math.round(DUR)); bar.setAttribute('aria-valuenow', Math.round(S.t)); const id = S.ex || sceneAt(S.t).id, lab = S.mode === 'explore' ? T.back : T.explore, key = id + S.mode + lang; if (key !== lastScene) { lastScene = key; $('bx').textContent = tr(lab); $('bx').hidden = S.mode !== 'explore' && !exDef(id); $('bd').hidden = S.mode === 'explore'; } if (now - wakeT > 2600 && S.mode !== 'explore' && !document.activeElement?.matches?.(':focus-visible')) B.classList.remove('ui'); }
}

// ---------- laddning: startbilden först, sedan resten, medan vattnet redan rör sig ----------
const FV = {}, startbild = new Promise((r) => (FV.syns = () => { FV.bild ??= Math.round(performance.now()); r(); })); if (!/Apple/.test(navigator.vendor)) forvarm(core.r.getContext(), () => js(fil(`data/shaders-${core.q === 'low' ? 'low' : 'high'}.json`)), startbild).then((n) => { FV.n = n; FV.ms = Math.round(performance.now()); }).catch(() => 0); // Safari bygger ändå ett program i taget. Allt fungerar även utan listan
labels(); wake(); await dir.prepare('ljushav'); requestAnimationFrame((n) => { lastNow = n; loop(n); requestAnimationFrame(() => setTimeout(FV.syns)); }); await Promise.race([startbild, new Promise((r) => setTimeout(r, 4000))]);
const say = () => { $('bar').style.width = (k / order.length) * 100 + '%'; info(); }; say();
const MAL = 12.5, COST = {}, LADD = {}; // högst så många ms per bild
const idle = () => new Promise((r) => setTimeout(r, 6)), quiet = { begin() {}, end() {}, put() {}, project: overlay.project.bind(overlay), w: 1, h: 1 };
const prov = (m, s) => (dir.obj(m)?.constructor.prov?.[s.id] || []).map((t) => t / s.len); // en modul får peka ut egna dyra ögonblick: static prov = { scen: [sekund, …] }
// rita några rutor i förväg till en yta som inte syns, så att alla shaders är byggda innan filmen kommer dit
async function varm(m, us) {
  for (const s of shots.filter((s) => s.mod === m && !s.rewind && !s.live)) for (const u of [...us, ...prov(m, s)]) { await idle(); S.busy = true; ctx.overlay = quiet; try { const o = dir.obj(m), [lt, lw, f] = dir._frame(s, s.t0 + u * s.len, s.t0 + u * s.len, {}); o.update(lt, lw, f); if (o.render) o.render(core.B, lw, f); else { core.r.setRenderTarget(core.B); core.r.clear(); core.r.render(o.scene, o.camera); } core.r.setRenderTarget(null); } catch (e) { console.error(m, s.id, e); } ctx.overlay = overlay; S.busy = false; }
}
for (const m of order) { await idle(); const t0 = performance.now(); await dir.prepare(m); const t1 = performance.now();
  await varm(m, [.04, .3, .6, .85, .97]);
  if (!Q.has('dpr')) { // hur dyr är scenen på den här datorn? rita den på riktigt, och måla över med startbilden innan webbläsaren hinner visa den
    const gl = core.r.getContext(), px = new Uint8Array(4), ms = (t) => { const a = performance.now(); dir.draw(t, t, {}); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
    for (const s of shots.filter((s) => s.mod === m && !s.rewind && !s.live)) { await idle(); S.busy = true; ctx.overlay = quiet; let c = 0; try { ms(s.t0 + .3 * s.len); const U = [.3, .6, .85, .95, ...prov(m, s)], v = U.map((u) => ms(s.t0 + u * s.len)), w = v.indexOf(Math.max(...v)); c = Math.min(v[w], ms(s.t0 + U[w] * s.len), ms(s.t0 + U[w] * s.len)); /* scenens dyraste ställe, lägsta av tre prov: en upptagen dator ska inte göra filmen mjuk */ } catch (e) { console.error(m, s.id, e); } ctx.overlay = overlay; dir.draw(Math.min(1.2, S.w * .1), S.w, {}); S.busy = false; if (c) dprOf[s.id] = clamp(dpr * Math.sqrt(MAL / Math.max(c, 1)), .55, dprMax); COST[s.id] = +c.toFixed(1); } }
  LADD[m] = [Math.round(t1 - t0), Math.round(performance.now() - t1)]; k++; say(); }
src(A.film, `audio/mix-${lang}.mp3`); await sprakbyte(); // bytte någon språk medan scenerna laddades så byggs de som behöver det om här
window.TREORD = { FV, S, DA, dir, core, COST, LADD, dprOf, film, present, explore, jamfor, seek, pause, play, step }; void tw;
}
