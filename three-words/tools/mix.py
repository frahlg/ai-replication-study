"""Blandar röst, musik, effekter och framräknade klanger till färdigt ljud.

    bash tools/mix.sh            (allt: först effekterna, sedan sv, en och bed samtidigt)
    bash tools/mix.sh musik      (bara musiken eller nivåerna har ändrats)

Skriver work/mix/<namn>.wav (för filmen) och app/audio/<namn>.mp3 (för webben).
Alla tider kommer från app/data/timeline.json, så ljudet följer med när pauserna ändras.
"""
import os, json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from score import score
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly

ROOT = Path(__file__).resolve().parent.parent
TL = json.loads((ROOT / os.environ.get("TL", "app/data/timeline.json")).read_text()); SR = 48000; N = int((TL["duration"] + 1.0) * SR)
SC = {s["id"]: s for s in TL["scenes"]}; T = lambda sid, ev, d=0.0: SC[sid]["start"] + (SC[sid]["ev"][ev] if isinstance(ev, str) else ev) + d
G = lambda sid, k, e="t0", d=0.0: SC[sid]["start"] + SC[sid]["seg"][k][e] + d
START = lambda sid: SC[sid]["start"]; END = lambda sid: SC[sid]["end"]
CFG = json.loads((ROOT / "tools/mix.json").read_text())
db = lambda x: 10 ** (x / 20); rng = np.random.default_rng(5)
_cache = {}
def load(p):
    p = str(p)
    if p not in _cache:
        b = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout; _cache[p] = np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
    return _cache[p]
def hp(x, f, o=2): return sosfilt(butter(o, f, "hp", fs=SR, output="sos"), x, axis=0)
def lp(x, f, o=2): return sosfilt(butter(o, f, "lp", fs=SR, output="sos"), x, axis=0)
def pan(x, p):
    if x.ndim == 1: a = (p + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.2
    return x * np.array([min(1, 1 - p), min(1, 1 + p)])
def add(bus, x, t, gain=0.0, p=0.0, fi=0.0, fo=0.0):
    x = pan(x, p) if (x.ndim == 1 or p) else x; x = x * db(gain); n = len(x)
    if fi: k = min(n, int(fi * SR)); x = x.copy(); x[:k] *= np.linspace(0, 1, k)[:, None] ** 1.5
    if fo: k = min(n, int(fo * SR)); x = x.copy(); x[n - k:] *= np.linspace(1, 0, k)[:, None] ** 1.5
    i = int(round(t * SR)); a = max(0, -i); b = min(n, N - i)
    if b > a: bus[i + a:i + b] += x[a:b]
def curve(keys):  # [(tid, dB)] -> förstärkning per sampel, mjukt mellan punkterna
    t = np.array([k[0] for k in keys]); g = np.array([k[1] for k in keys], float); return db(np.interp(np.arange(N) / SR, t, g))[:, None]
def rir(sec, bright=6000, pre=0.012, seed=1):
    r = np.random.default_rng(seed); n = int(sec * SR); e = np.exp(-6.9 * np.arange(n) / n)[:, None]; x = r.normal(size=(n, 2)) * e; x = lp(x, bright, 1); x = np.vstack([np.zeros((int(pre * SR), 2)), x]); return x / np.sqrt((x ** 2).sum(0)).max()
HALL, ROOM = rir(3.4, 5200, .025), rir(.35, 7500, .006, 2)
def verb(x, ir, wet): y = np.stack([fftconvolve(x[:, i], ir[:, i]) for i in (0, 1)], 1); y[:len(x)] = y[:len(x)] * wet + x; y[len(x):] *= wet; return y

# ---------- framräknade klanger ----------
def bell(f, sec=2.6, parts=((1, 1, 1), (2.0, .42, .72), (2.76, .30, .5), (5.4, .13, .28), (8.9, .05, .16)), att=.004):
    n = int(sec * SR); t = np.arange(n) / SR; x = sum(a * np.sin(2 * np.pi * f * m * t + i) * np.exp(-t * 6.2 / (sec * d)) for i, (m, a, d) in enumerate(parts)); return x * np.minimum(1, t / att) * .3
def sure():  # den säkra tonen: helt ren, alltid likadan
    n = int(2.2 * SR); t = np.arange(n) / SR; e = np.minimum(1, t / .006) * np.exp(-t * 2.3); return (np.sin(2 * np.pi * 783.99 * t) + .5 * np.sin(2 * np.pi * 1174.66 * t) + .12 * np.sin(2 * np.pi * 1567.98 * t)) * e * .3
def sub(f0=62, f1=30, sec=1.3):
    n = int(sec * SR); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t * 7); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.2) * np.minimum(1, t / .003)
def bang(big=True):
    a, b = load(ROOT / "work/sfx/bang.mp3"), load(ROOT / "work/sfx/bang2.mp3"); f = lambda x: x[max(0, int(np.argmax(np.abs(x).max(1) > .25 * np.abs(x).max())) - 40):]; a, b = f(a), f(b); n = int(3.2 * SR); y = np.zeros((n, 2)); a = a / np.abs(a).max(); b = b / np.abs(b).max(); y[:min(n, len(a))] += a[:n] * .75; y[:min(n, len(b))] += b[:n] * .6; s = sub(); y[:len(s)] += s[:, None] * .85; k = int(.012 * SR); y[:k] += rng.normal(size=(k, 2)) * np.linspace(.5, 0, k)[:, None]; return np.tanh(y * 1.25) * .9

_anch = {}
def anchor(name):  # var i filen ljudet börjar, slår till, är starkast, slår till sist och tar slut (sekunder)
    if name not in _anch:
        m = np.abs(load(ROOT / f"work/sfx/{name}.mp3")).max(1); k = SR // 200; e = np.sqrt((m[:len(m) // k * k].reshape(-1, k) ** 2).mean(1)); w = np.convolve(e, np.ones(60) / 60, "same"); M = e.max()
        _anch[name] = dict(start=np.argmax(e > .08 * M) / 200, hit=np.argmax(e > .6 * M) / 200, peak=np.argmax(w) / 200, last=(len(e) - 1 - np.argmax(e[::-1] > .5 * M)) / 200, end=(len(e) - 1 - np.argmax(e[::-1] > .08 * M)) / 200)
    return _anch[name]
def sfx(bus, name, t, gain=-8, p=0.0, sec=None, fi=.005, fo=.05, al="start", norm=True, ir=None, wet=0.0, flt=None):
    """al säger vilken punkt i ljudet som ska ligga på tiden t: start klipper bort tystnaden före, övriga låter upptakten höras innan."""
    x = load(ROOT / f"work/sfx/{name}.mp3"); A = anchor(name)
    if al == "start": x = x[max(0, int((A["start"] - .012) * SR)):]
    else: t = t - A[al]
    if norm: x = x / (np.abs(x).max() + 1e-9)
    if sec: x = x[:int(sec * SR)]
    if flt: x = flt(x)
    if ir is not None: x = verb(x, ir, wet)
    add(bus, x, t, gain, p, fi, fo)
def bed(bus, name, a, b, gain=-26, fi=1.0, fo=1.0):  # slinga med given medelnivå (dB RMS)
    x = load(ROOT / f"work/sfx/{name}.mp3"); x = x / np.sqrt((x ** 2).mean() + 1e-12); n = int((b - a) * SR); k = int(.5 * SR); L = len(x) - k; y = np.zeros((n + len(x), 2)); w = np.linspace(0, 1, k)[:, None]
    for i in range(0, n, L): z = x.copy(); z[:k] *= np.sqrt(w); z[-k:] *= np.sqrt(1 - w); y[i:i + len(x)] += z
    add(bus, y[:n], a, gain, 0, fi, fo)

def piano(f, sec=5.0):  # ett filtpiano, omstämt till exakt ton
    best = min((abs(np.log2(f / f0)), n, f0) for n, f0 in CFG["piano"].items()); x = load(ROOT / f"work/sfx/{best[1]}.mp3"); A = anchor(best[1]); x = x[max(0, int((A["start"] - .01) * SR)):]; r = f / best[2]; n = int(len(x) / r) - 2; q = np.arange(n) * r; i = q.astype(int); w = (q - i)[:, None]; y = x[i] * (1 - w) + x[i + 1] * w; y = y / (np.abs(y).max() + 1e-9); y = y[:int(sec * SR)].copy(); k = min(len(y), int(1.2 * SR)); y[-k:] *= np.linspace(1, 0, k)[:, None]; return y
def motif(bus, times, freqs, gain=-14, wet=.45):
    for t, f in zip(times, freqs): add(bus, verb(piano(f), HALL, wet), t, gain); gain += .7
G4, D5, C5, B4 = 392.0, 587.33, 523.25, 493.88
_keys = {}
def klick(bus, t, gain=-25, p=0.0, i=0):  # ett tangentklick, plockat ur inspelningen av någon som skriver
    if not _keys:
        k = load(ROOT / "work/sfx/keys.mp3"); e = np.convolve(np.abs(k).max(1), np.ones(240) / 240, "same"); on = []; last = -9999
        for j in np.flatnonzero((e[1:] > .16 * e.max()) & (e[:-1] <= .16 * e.max())):
            if j - last > .09 * SR: on.append(j); last = j
        _keys.update(k=k, on=on)
    k, on = _keys["k"], _keys["on"]; o = on[(i * 5) % max(1, len(on))]; g = k[max(0, o - 90):o + int(.085 * SR)]; add(bus, g / (np.abs(g).max() + 1e-9), t, gain, p, 0, .02)
def skriv(bus, txt, a, b, gain, r):  # en rad skrivs mellan a och b, ett klick per tecken
    for i, c in enumerate(txt): klick(bus, a + (b - a) * (i + .25 * r.uniform(-1, 1)) / len(txt), gain + r.uniform(-3, 1) + (2 if c == " " else 0), r.uniform(-.12, .12), i)
def kvallen(fx, am):  # notan: åtta glas ställs ner i mörkret, lampan tänds, sällskapet pratar. När frågan är ställd slocknar lampan, och lysrören i salen tänds
    r = np.random.default_rng(8); S, w = START("notan"), T("notan", "who"); x = load(ROOT / "work/sfx/glasses_down.mp3"); h = int(anchor("glasses_down")["hit"] * SR); x = x[max(0, h - int(.03 * SR)):h + int(.42 * SR)]; x = x / np.abs(x).max()
    def glas(t, gain, p, f):  # ett glas ställs ner. f: storleken, stora glas låter mörkare
        n = int(len(x) / f) - 2; q = np.arange(n) * f; i = q.astype(int); z = x[i] * (1 - (q - i)[:, None]) + x[i + 1] * (q - i)[:, None]; add(fx, z, t, gain, p, 0, .12)
    stor = [1, 0, 1, 0, 0, 1, 0, 1]
    for k, b in enumerate(stor): glas(S - .52 + .105 * k + r.uniform(-.016, .016), -21 + r.uniform(-2, 1) + 2 * b, -.5 + k / 7, (.90 if b else 1.16) * r.uniform(.97, 1.03))
    sfx(fx, "spotlight", S + .10, -21, al="hit", flt=lambda z: hp(z, 260)); bed(am, "pub", S - .05, w + .03, -38, 1.0, .10); bed(am, "beer_fizz", S + .2, S + 8, -45, .8, 5)
    a, b = G("notan", "b") + .9, w - 1.1
    for k in range(13): j = r.integers(0, 8); glas(a + (b - a) * (k + r.uniform(.1, .9)) / 13, -33 + r.uniform(-3, 2), -.5 + j / 7, (.90 if stor[j] else 1.16) * r.uniform(.96, 1.04))
    sfx(fx, "spotlight", w - .08, -17, al="hit", flt=lambda z: hp(z, 160)); sfx(fx, "tubes_on", w + .16, -17, fo=1.2, ir=HALL, wet=.35)
def effects():
    fx, am = np.zeros((N, 2)), np.zeros((N, 2)); H = dict(ir=HALL); r = np.random.default_rng(11)
    # ord
    bed(am, "sea_night", 0, END("ljus") + 1, -37, 1.5, 2)
    skriv(fx, "Replicate this paper.", T("ord", "type"), T("ord", "typed"), -25, r)
    sfx(fx, "enter", T("ord", "enter"), -19, al="hit"); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .35), T("ord", "ai"), -15)
    t = np.arange(int((T("ord", "done") - T("ord", "clock")) * SR)) / SR; sw = np.sin(2 * np.pi * np.cumsum(196 * 2 ** (2 * t / t[-1])) / SR) * np.minimum(1, t / .3) * np.minimum(1, (t[-1] - t) / .05) * .12; add(fx, verb(np.stack([sw] * 2, 1), HALL, .4), T("ord", "clock"), -14)
    # ljus: ett ljus, några till, sedan tusentals små klockor som väller ut
    sfx(fx, "lantern", T("ljus", "first"), -14, al="hit"); penta = 392 * 2 ** (np.array([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28]) / 12)
    a, b = T("ljus", "wave"), T("ljus", "full")
    for i in range(520):
        u = (i / 520) ** .62; f = penta[r.integers(0, 4 + int(8 * u))] * r.choice([1, 2]); add(fx, bell(f, 1.5 + r.uniform(0, 1.4), att=.006), a - 1.2 + (b - a + 2.2) * u + r.uniform(-.1, .1), -37 + 5 * np.sin(np.pi * min(1, u * 1.05)) + r.uniform(-7, 0), r.uniform(-1, 1) * (.25 + .75 * u))
    sfx(fx, "lights_wave", b - .5, -17, fi=1.2, fo=2, al="peak"); add(fx, bell(1567.98, 3.2), T("ljus", "ai"), -25)
    # fartyg
    bed(am, "ship_night", START("fartyg") - .8, T("maskin", "cut") + .4, -31, 2, .8)
    sfx(fx, "hull", T("maskin", "cut", .25), -10, fi=.1, fo=1, al="peak")
    # maskin
    bed(am, "engine_room", START("maskin") + 1.4, T("cylinder", "spray"), -27, 2.5, 1.8)
    sfx(fx, "engine_start", T("maskin", "me3"), -7, -.25, sec=7.5, fo=2.5); sfx(fx, "engine_start", T("maskin", "me4"), -9, .3, sec=6.5, fo=2.5)
    # cylinder: tystnad, smäll, och sedan tätare och tätare tills det blir en ton
    sfx(fx, "compress", T("cylinder", "spray"), -13, fi=.8, fo=.03, sec=3.4, al="last"); sfx(fx, "spray", T("cylinder", "spray"), -9, sec=1.5, fo=.9, al="hit")
    BG = bang(); add(fx, verb(BG, HALL, .35), T("cylinder", "bang"), -.5); sfx(fx, "exhaust", T("cylinder", "bang") + .12, -20, sec=1.5, fo=1.2)
    a, b = T("cylinder", "run"), T("cylinder", "full"); x, i = a, 0; grain = lp(BG[:int(.32 * SR)], 3200) * np.exp(-np.arange(int(.32 * SR)) / SR * 9)[:, None]
    while x < b + 1.6:
        u = min(1, (x - a) / (b - a)); rate = 1.3 * (100 / 1.3) ** u; L = int(min(.32, 2.6 / rate) * SR); g = grain[:L].copy(); g[-min(L, 200):] *= np.linspace(1, 0, min(L, 200))[:, None]; add(fx, g, x, -4 - 12.5 * u ** 1.3 - (max(0, x - b) * 9)); x += 1 / rate; i += 1
    n = int(5.5 * SR); t = np.arange(n) / SR; to = (np.sin(2 * np.pi * 98 * t) + .5 * np.sin(2 * np.pi * 196 * t) + .2 * np.sin(2 * np.pi * 49 * t)) * np.minimum(1, t / 1.5) * np.minimum(1, (5.5 - t) / 2.5) * .2; add(fx, to, b - 1.4, -7)
    sfx(fx, "exhaust", T("cylinder", "valve"), -8, sec=4, fo=2)
    # glas
    bed(am, "stream", T("glas", "fuel") - .4, START("bad") + 1, -31, 1.5, 1.5); sfx(fx, "exhaust", T("glas", "funnel"), -19, fi=.6, fo=2, flt=lambda z: lp(z, 1800))
    # bad
    bed(am, "bath", START("bad") - .4, END("bad") + .6, -36, 1.5, 1.5); sfx(fx, "power_out", T("bad", "dark"), -9, al="hit"); sfx(fx, "batteries", T("bad", "equal", -.15), -9, fo=.4, al="last"); sfx(fx, "bulb", T("bad", "lamp"), -13); sfx(fx, "phone", T("bad", "phone"), -20); sfx(fx, "batteries_off", T("bad", "drop"), -14); sfx(fx, "bottle", T("bad", "bottle"), -11, .15, al="hit"); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .3), T("bad", "label"), -29)
    # aret
    bed(am, "valley", START("aret") - .3, END("aret") + .8, -33, 2, 2); sfx(fx, "stone_row", T("aret", "day"), -10, fo=.8); sfx(fx, "stone_wave", T("aret", "year"), -7, fo=2.2); sfx(fx, "glass_plane", T("aret", "plane"), -13, fi=.4, fo=.8)
    a, b = T("aret", "chimes"), T("aret", "chimesEnd"); sc = 392 * 2 ** (np.array([0, 4, 7, 12, 16, 19, 24, 28, 31, 36]) / 12)
    for i in range(29): add(fx, verb(np.stack([bell(sc[min(9, int(i * 10 / 29) + (i % 3 == 1))], 2.8)] * 2, 1), HALL, .5), a + (b - a) * i / 28, -17 + 2 * (i == 28), -.7 + 1.4 * i / 28)
    # vatskor och notan
    bed(am, "wood_hall", START("vatskor") - .4, END("vatskor") + .4, -43, 1.5, .8); bed(am, "wood_hall", T("notan", "who"), END("notan") + .4, -43, .3, 1.5); kvallen(fx, am); sfx(fx, "boil", T("vatskor", "boil") - .6, -13, fo=1.5); sfx(fx, "turbine", T("vatskor", "steam"), -15, fo=.8); sfx(fx, "flasks", T("vatskor", "bottles"), -13, fo=1)
    a, b = T("vatskor", "search"), T("vatskor", "winner")
    for i in range(111): u = i / 111; add(fx, bell(1318 * 2 ** (-u * 1.6 + r.uniform(-.3, .3)), .5), a + (b - a) * u, -31 + r.uniform(-4, 2), r.uniform(-.8, .8))
    add(fx, verb(np.stack([bell(392, 3.4)] * 2, 1), HALL, .5), T("vatskor", "winner"), -15); sfx(fx, "sign", T("vatskor", "signs"), -12, -.2, al="hit"); sfx(fx, "sign", T("vatskor", "signs") + .55, -11, .2, al="hit")
    a, b = T("vatskor", "real"), T("vatskor", "p16"); t = np.arange(int((b - a) * SR)) / SR; f = 440 * 2 ** (-(t / t[-1]) * 5.5 / 12); add(fx, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t / .4) * np.minimum(1, (t[-1] - t) / .3) * .1, a, -13)
    sfx(fx, "fill", T("notan", "own"), -14, fo=.5); st = [0, 1, 2, 4, 7, 12, 20, 35, 60, 100, 180, 320, 600, 1200, 2500, 6000]; a, b = T("notan", "guess"), T("notan", "fit")
    for i in range(16):  # varje försök är en sträng som stäms närmare rätt ton
        x = a + (b - a) * (i / 15) ** .72; off = (1 - i / 15) ** 1.6; n = int(.9 * SR); t = np.arange(n) / SR; s = sum(np.sin(2 * np.pi * 196 * m * 2 ** (off * d) * t) * np.exp(-t * (3 + m)) / m for m, d in ((1, .55), (2, -.38), (3, .22))); add(fx, verb(np.stack([s * .22 * np.minimum(1, t / .003)] * 2, 1), HALL, .25), x, -13 - 3 * off, -.5 + i / 15)
    sfx(fx, "cube", T("notan", "box") + .9, -8, al="hit"); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .3), T("notan", "number"), -19); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .3), T("notan", "number2"), -19)
    # vaxjo: en tom scen, ett glas öl, en liten båt. Dansbandet hörs litet och långt borta, applåden är publikens
    if "vaxjo" in SC:
        V = lambda e, d=0.0: T("vaxjo", e, d)
        sfx(fx, "spotlight", V("spot"), -11, al="hit", ir=HALL, wet=.18); bed(am, "beer_fizz", V("ned", -.6), V("slut", .2), -37, 2, .3); sfx(fx, "toy_ship", V("seglar"), -20, -.25, fi=.3, fo=.6)
        sfx(fx, "oil_glug", V("seglar", 1.1), -21, .3, fo=.4); sfx(fx, "paper", V("finland"), -24, -.2, sec=1.2, fo=.5, al="hit"); sfx(fx, "party_tiny", V("dans", -.3), -19, .15, sec=V("applad") - V("dans") + .2, fi=.5, fo=.5, flt=lambda z: hp(lp(z, 4200), 260))
        sfx(fx, "oil_back", V("spar", -.3), -15, .3, fo=.1); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .3), V("spar", .75), -20); sfx(fx, "applause", V("applad"), -4, sec=V("slut") - V("applad") + 1.1, fo=.9, ir=HALL, wet=.12); sfx(fx, "spotlight", V("slut"), -14, al="hit", ir=HALL, wet=.18)
    # skarm
    bed(am, "home_night", START("skarm") - .2, T("skarm", "through") + 1.2, -31, 1.5, 1.6); sfx(fx, "screen_in", T("skarm", "through") + 1.2, -13, fi=.3, fo=.6, al="peak")
    # halet
    sfx(fx, "engine_stop", T("halet", "off") - 1.2, -11, fo=1.5); sfx(fx, "fall", T("halet", "fall"), -9, fi=.8, sec=T("halet", "zero") - T("halet", "fall") + .15, fo=.12); sfx(fx, "freeze", T("halet", "zero"), -10, fo=.6, al="hit"); sfx(fx, "crack", T("halet", "crack"), -11, fo=.8); bed(am, "void", T("halet", "crack") + .6, END("ai") + .3, -39, 2, 1.5); add(fx, verb(np.stack([sure()] * 2, 1), HALL, .3), T("halet", "bottom"), -13)
    x = T("halet", "sensor") + 1.7
    while x < END("halet") - .6: add(fx, sure(), x, -31); x += 1.7
    # ai
    for i in range(int((T("ai", "real") - T("ai", "gen") + 5) / .125)): add(fx, bell([783.99, 1174.66, 1567.98, 1174.66][i % 4], .16), T("ai", "gen") - 4 + i * .125, -39 + min(8, i * .12), -.4 + .8 * (i % 2))
    if "higher" in SC["ai"]["ev"]:          # siffran från filmens början kommer tillbaka, säker som sist. Den riktiga tänds som ett ljus
        add(fx, verb(np.stack([sure()] * 2, 1), HALL, .35), T("ai", "back"), -21); sfx(fx, "lantern", T("ai", "higher"), -19, al="hit"); add(fx, verb(np.stack([bell(784, 3.0)] * 2, 1), HALL, .45), T("ai", "higher"), -16)
    # mars
    bed(am, "observatory", START("mars") - .3, START("tillbaka") + 6, -36, 1.5, 3); sfx(fx, "pencil", T("mars", "lines"), -15, fo=.5); sfx(fx, "probe", T("mars", "probe") + 1.2, -20, fo=.8, al="peak"); sfx(fx, "focus", T("mars", "focus"), -14)
    # spiken
    sfx(fx, "bottle", T("tillbaka", "two"), -10, .2, al="hit"); sfx(fx, "paper", T("tillbaka", "page"), -17, al="hit"); bed(am, "bath", T("tillbaka", "land"), T("tillbaka", "silent"), -42, .5, .1); bed(am, "bath", T("tillbaka", "page"), END("tillbaka") + 1, -40, 2, 1)
    sfx(fx, "brush", T("spiken", "paint") - .4, -14, fi=.3, fo=1); sfx(fx, "paper", T("spiken", "cover"), -14, al="hit"); bed(am, "wood_hall", T("spiken", "cover"), END("spiken") + 1, -37, 1.5, 1.5)
    sfx(fx, "nail", T("spiken", "nail"), -1.5, al="hit"); add(fx, verb(BG, HALL, .4), T("spiken", "nail"), -6); sfx(fx, "timber_creak", T("spiken", "rib"), -17, ir=HALL, wet=.2)
    P = lambda e, d=0.0: T("spiken", e, d)          # fyra korn i samma ton, ett för varje fel på listan. Badkaret får en egen, lite falsk
    for i in range(4): add(fx, verb(np.stack([bell(784, 2.2)] * 2, 1), HALL, .4), P("grains", i * .34), -25, -.3 + .2 * i)
    sfx(fx, "projector", P("slide"), -19); bed(am, "projector_fan", P("slide", .5), P("slideOut", .5), -43, 1.2, .5); sfx(fx, "projector_off", P("slideOut"), -23, fo=.4)
    for i in range(64): klick(fx, P("grid", i / 64), -24 + r.uniform(-3, 2), -.6 + 1.2 * (i % 8) / 7, i)          # sextiofyra bilder, sextiofyra tryck på tangenten
    sfx(fx, "enter", P("two"), -21, al="hit"); add(fx, verb(np.stack([bell(698.46, 3.2)] * 2, 1), HALL, .5), P("bath"), -21); bed(am, "bath", P("bath", -.5), P("open"), -39, 1.0, 1.6)
    # igen: havet blir tyst efter frågan, och kommer tillbaka med solen
    I = lambda e, d=0.0: T("igen", e, d); bed(am, "sea_dawn", START("igen") - .8, I("quiet", 2.4), -31, 3, 3.4); bed(am, "sea_dawn", I("quiet"), I("credits", 1.5), -48, 2, 2.5); bed(am, "sea_dawn", I("credits", -1.2), END("igen"), -32, 4, 5)
    skriv(fx, "p. 52 0.69 kg of diesel, should be 1.4 kg", I("fifth"), I("fifth", 1.7), -30, r); skriv(fx, "p.", I("sixth"), I("sixth", .2), -27, r); skriv(fx, "I don't know.", I("know"), I("know", .85), -27, r)
    if CFG.get("piano"):
        a = T("ljus", "title"); motif(fx, [a, a + .55, a + 1.15], [G4, D5, C5], -15)          # Tre ord: frågan står öppen
        a = T("igen", "words"); motif(fx, [a, a + .5, a + 1.05], [G4, D5, C5], -17)
        add(fx, verb(piano(G4), HALL, .5), T("igen", "quiet"), -18)                           # en enda ton, och den får klinga ut
        a = T("igen", "know", 1.35); motif(fx, [a, a + .42, a + .95], [G4, D5, B4], -13)      # Jag vet inte: samma tre toner, nu hemma
    return fx, am
SILENCE = [(T("cylinder", "spray", .9), T("cylinder", "bang", -.004), .5), (T("halet", "still", -.1), T("halet", "crack", -.02), .25), (T("tillbaka", "wrong", .75), T("tillbaka", "two", -.02), .12)]
def hush(x, floor=0.0):
    g = np.ones(N); t = np.arange(N) / SR
    for a, b, f in SILENCE: g = np.minimum(g, np.where((t >= a) & (t < b), np.maximum(floor, 1 - (t - a) / f), 1)); 
    return x * g[:, None]

def rewind(mix):  # ljudet av filmen baklänges: samma ljud, tjugo gånger så fort
    a, b = START("aret") + 8, START("tillbaka") + 5; x = mix[int(a * SR):int(b * SR)][::-1]; d = T("tillbaka", "land") - T("tillbaka", "rewind"); k = max(1, int(len(x) / (d * SR))); w = np.hanning(2 * k + 1); w /= w.sum(); y = np.stack([fftconvolve(x[:, i], w, "same") for i in (0, 1)], 1)[::k][:int(d * SR)]; y = np.tanh(y / (np.sqrt((y ** 2).mean()) * 3.2 + 1e-9)) * .5; t = np.linspace(0, 1, len(y))[:, None]; return y * np.minimum(1, t * 6) * (.35 + .65 * t)
def onset(src, x, prev, most=.65):  # var ordet verkligen börjar. Tidsstämplarna kan ligga en tiondel för sent, och då försvann första ljudet ("Tre", "Men")
    k = SR // 100
    def e(a, b): z = src[int(a * SR):int(b * SR), 0]; return 20 * np.log10(np.sqrt((z[:len(z) // k * k].reshape(-1, k) ** 2).mean(1)) + 1e-7)
    lo = max(0.0, x["a"] - most, prev["b"] if prev else 0.0); th = np.percentile(e(x["a"], x["b"]), 80) - 30; q = e(lo, x["a"] + .03); i = len(q) - 1
    while i > 0 and max(q[i - 1], q[i]) > th: i -= 1
    return max(lo, lo + i / 100 - .02)
def voice(lang):
    v = np.zeros((N, 2)); vo = TL["vo"][lang]; files = {}
    for x in vo: files.setdefault(x["file"], []).append(x)
    for f, xs in files.items():
        src = load(ROOT / f)[:, :1].repeat(2, 1); src = hp(src, 75); pres = sosfilt(butter(1, [2600, 7000], "bp", fs=SR, output="sos"), src, axis=0); src = src + pres * .22
        for i, x in enumerate(xs):
            a = x["a"] - min(.09, (x["a"] - xs[i - 1]["b"]) / 2 if i else .09); b = x["b"] + min(.22, (xs[i + 1]["a"] - x["b"]) / 2 if i < len(xs) - 1 else .22)
            a = min(a, onset(src, x, xs[i - 1] if i else None)); s = src[max(0, int(a * SR)):int(b * SR)].copy(); core = s[int(.05 * SR):-int(.05 * SR)]; rms = np.sqrt((core ** 2).mean() + 1e-12); s *= db(-20.5 - 20 * np.log10(rms)) ** .8 * db(0)
            env = np.sqrt(np.maximum(sosfiltfilt(butter(1, 9, "lp", fs=SR, output="sos"), (s ** 2).mean(1)), 1e-12)); th = db(-17); s *= np.where(env > th, (th / env) ** .45, 1)[:, None]; add(v, s, x["t"] - (x["a"] - a), 0, 0, min(.03, x["a"] - a), min(.12, b - x["b"]))
    return verb(v, ROOM, .05)[:N]
def duck(v, depth, att=.12, rel=.55):  # sänk allt annat när någon talar
    e = np.abs(v).max(1); k = SR // 200; e = e[:len(e) // k * k].reshape(-1, k).max(1); on = (e > db(-42)).astype(float); y = np.zeros_like(on); c = 0.0; ca, cr = 1 - np.exp(-1 / (200 * att)), 1 - np.exp(-1 / (200 * rel)); ahead = int(.10 * 200); on = np.r_[on[ahead:], np.zeros(ahead)]
    for i, o in enumerate(on): c += (o - c) * (ca if o > c else cr); y[i] = c
    return db(-depth * np.interp(np.arange(N) / k, np.arange(len(y)), y))[:, None]
def fit(v, bus, lang, want):  # varje replik ska ligga minst så här många dB över det som låter samtidigt
    g = np.zeros(N // 240 + 1); t = np.arange(len(g)) / 200; rms = lambda z: 10 * np.log10((z ** 2).mean() + 1e-12)
    for x in TL["vo"][lang]:
        a, b = x["t"], x["t"] + x["b"] - x["a"]; i, j = int(a * SR), int(b * SR); e = want - (rms(v[i:j]) - rms(bus[i:j]))
        if e > 0: g = np.minimum(g, np.interp(t, [a - .4, a - .03, b + .05, b + .7], [0, -e, -e, 0]))
    return bus * db(np.interp(np.arange(N) / SR, t, g))[:, None]
def music():
    m = np.zeros((N, 2)); w = 3 * SR
    for c in score(T, START, END, G):
        x = load(ROOT / f"work/music/cues/{c['file']}.mp3"); b = len(x) / SR if c["to"] is None else c["to"]; x = x[int(c["frm"] * SR):int(b * SR)]; e = np.cumsum(np.r_[0, (x ** 2).mean(1)]); k = min(w, len(x)); lvl = 10 * np.log10(((e[k:] - e[:-k]) / k).max() + 1e-12); y = x * db(c["pk"] - lvl)
        if c.get("tejp"):  # bandspelarstopp: hastigheten faller från 1 till 0 på slutet
            n = int(c["tejp"] * SR); a = len(y) - n; u = np.arange(n) / n; pos = a + n * (u - u * u / 2); y[a:] = np.stack([np.interp(pos, np.arange(len(y)), y[:, i]) for i in (0, 1)], 1) * (1 - u ** 3)[:, None]
        if c["env"]: ks = sorted(c["env"]); y = y * db(np.interp(c["at"] + np.arange(len(y)) / SR, [q[0] for q in ks], [q[1] for q in ks]))[:, None]
        add(m, y, c["at"], 0, 0, c["fi"], c["fo"])
    return m
def truepeak(x):  # topp per sampel, även den som uppstår mellan samplen
    p = np.abs(x).max(1); B = SR // 2; pad = 64
    for i in range(0, len(x), B):
        if p[i:i + B].max(initial=0) < .45: continue
        a = max(0, i - pad); y = np.abs(resample_poly(x[a:i + B + pad], 4, 1, axis=0)).max(1); n = min(B, len(x) - i); o = (i - a) * 4; z = y[o:o + n * 4 + 4]; m = np.maximum.reduceat(z, np.arange(0, n * 4, 4))[:n]; p[i:i + n] = np.maximum(p[i:i + n], m); p[i:i + n - 1] = np.maximum(p[i:i + n - 1], m[1:])
    return p
def limit(x, ceil=.84):  # ser 4 ms framåt; medelvärdet av en minfiltrerad kurva kan aldrig släppa igenom en topp
    k = int(.004 * SR); g = np.minimum(1, ceil / np.maximum(maximum_filter1d(truepeak(x), 2 * k + 1), 1e-9)); return x * uniform_filter1d(g, 2 * k + 1)[:, None]
def write(name, x):
    d = ROOT / "work/mix"; d.mkdir(parents=True, exist_ok=True); (ROOT / "app/audio").mkdir(exist_ok=True); w = d / f"{name}.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", str(w)], input=x[:int(TL["duration"] * SR)].astype(np.float32).tobytes(), check=True)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(w), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr; I = float(r.split("I:")[-1].split("LUFS")[0]); pk = float(r.split("Peak:")[-1].split("dBFS")[0]); lra = r.split("LRA:")[-1].split("LU")[0].strip(); return w, I, pk, lra
STEMS = ROOT / "work/mix/stems"
def stems():
    STEMS.mkdir(parents=True, exist_ok=True); fx, am = effects(); np.save(STEMS / "fx.npy", hush(fx).astype(np.float32)); np.save(STEMS / "am.npy", hush(am).astype(np.float32))
def main(names):
    if names == ["fx"]: return stems()
    fx, am = (np.load(STEMS / f"{n}.npy").astype(np.float64) for n in ("fx", "am")); mu = hush(music())
    for name in names:
        v = voice(name) if name != "bed" else np.zeros((N, 2)); ref = v if name != "bed" else voice("sv") * 0
        d1, d2 = (duck(ref, CFG["duckMusic"]), duck(ref, CFG["duckFx"])) if name != "bed" else (1, 1); M, A = mu * d1, am * d2 + fx * (duck(ref, 2.5) if name != "bed" else 1)
        if name != "bed": M, A = fit(v, M, name, CFG["overMusic"]), fit(v, A, name, CFG["overFx"])
        x = M + A; rw = rewind(x); add(x, rw, T("tillbaka", "rewind"), -7, fo=.02); sfx(x, "rewind", T("tillbaka", "land"), -8, fo=.03, al="end")
        if name == "sv":  # nivåkurvor för granskning
            k = SR // 20; R = lambda z: np.sqrt((z[:len(z) // k * k].mean(1).reshape(-1, k) ** 2).mean(1)); np.savez(STEMS / "niva.npz", voice=R(v), music=R(M), fx=R(A), am=R(am * d2))
        x = x + v; w, I, pk, lra = write(name, limit(x)); k = db(CFG["lufs"] - I); x = limit(x * k); w, I2, pk, lra = write(name, x); out = ROOT / "app/audio" / (f"mix-{name}.mp3" if name != "bed" else "bed.mp3"); subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(w), "-c:a", "libmp3lame", "-b:a", CFG["mp3"], str(out)], check=True); print(f"{name}: {I2} LUFS, topp {pk} dB, dynamik {lra} LU, {out.stat().st_size / 1e6:.1f} MB")
if __name__ == "__main__": main([a for a in sys.argv[1:] if not a.startswith("--")] or ["sv", "en", "bed"])
