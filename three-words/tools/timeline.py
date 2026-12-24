"""Bygger tidslinjen av manuset och de valda tagningarna.

    python3 tools/timeline.py            skriver app/data/timeline.json och skriver ut en tabell

Varje replik får samma starttid på svenska och engelska, så att bilden är exakt likadan på båda språken.
Tiderna i en scen är lokala (0 = scenens början). gap i script.json är tystnaden före repliken.
Engelskan är huvudspråk. Händelser som ska träffa ett visst ord fästs vid det engelska ordet med W(replik, ord).
"""
import json, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / os.environ.get("MANUS", "app/data/script.json")).read_text())   # MANUS och TL_UT: prova ett annat manus utan att röra filmen
LANGS = ["sv", "en"]
pick = {}
for l in LANGS:
    f = ROOT / f"work/voice/{l}/pick.json"
    pick[l] = json.loads(f.read_text()) if f.exists() else {}


def take(lang, sid):
    sd = pick[lang].get(sid)
    f = ROOT / f"work/voice/{lang}/{sid}-s{sd}.json"
    if sd is None or not f.exists():
        return None
    m = json.loads(f.read_text())
    segs = {g["id"]: {**g, "file": f"work/voice/{lang}/{sid}-s{sd}.mp3"} for g in m["segs"]}
    for k in list(segs):                    # en replik kan ha en egen tagning, scen_replik i pick.json. Så är filmens sista ord inlästa: långsammare, för sig.
        e = pick[lang].get(f"{sid}_{k}"); q = ROOT / f"work/voice/{lang}/{sid}_{k}-s{e}.json"
        if e is not None and q.exists():
            segs[k] = {**json.loads(q.read_text())["segs"][0], "id": k, "file": f"work/voice/{lang}/{sid}_{k}-s{e}.mp3"}
    return {"segs": segs}


# Händelser som både bilden och ljudet ska träffa exakt. Lokala tider, alltid räknade från replikerna.
A = lambda g, k, d=0.0: g[k]["t0"] + d
B = lambda g, k, d=0.0: g[k]["t1"] + d
M = lambda g, k, d=0.0: max(g[k]["t1"], g[k]["t1en"]) + d   # när rösten är klar på båda språken
EN = {}                                     # engelska ord med tider, fylls på scen för scen


def W(k, ord_, d=0.0, nr=1):
    """Lokal tid då det engelska ordet sägs i replik k. nr väljer vilken förekomst."""
    for w, t in EN.get(k, []):
        if w.lower().strip(".,?!") == ord_.lower():
            nr -= 1
            if not nr:
                return t + d
    raise KeyError(f"ordet {ord_!r} finns inte i replik {k}: {[w for w, _ in EN.get(k, [])]}")


EV = {
    "ord": lambda g, n: {"type": A(g, "b", -.05), "typed": B(g, "b", -.1), "enter": B(g, "b", .35), "papers": A(g, "d", .3), "clock": A(g, "e"), "done": B(g, "e", .1), "mine": A(g, "f", -.4), "ai": A(g, "f", .7), "point": n - 1.5},
    "ljus": lambda g, n: {"first": .35, "wave": A(g, "b", -.2), "full": A(g, "c", 3.4), "ai": A(g, "d", -.1), "go": A(g, "e", .2), "title": B(g, "e", .7), "titleOut": n - 1.5},
    "fartyg": lambda g, n: {"sharp": A(g, "a", 1.0), "name": A(g, "b"), "date": A(g, "c"), "off": A(g, "d"), "sleep": A(g, "e", 1.2), "hull": A(g, "f", 1.0)},
    "maskin": lambda g, n: {"cut": .5, "inside": A(g, "a", 3.0), "me3": A(g, "b", 1.4), "me4": A(g, "b", 2.6), "enter": A(g, "c", .5)},
    "cylinder": lambda g, n: {"spray": B(g, "a", 2.2), "hold": B(g, "a", 3.0), "bang": A(g, "b", -2.4), "run": A(g, "b", -.6), "full": B(g, "b", -.4), "valve": A(g, "c")},
    "glas": lambda g, n: {"fuel": A(g, "a", .3), "speed": A(g, "b", .4), "el": A(g, "b", 2.0), "heat": W("b", "hot", -.1), "funnel": A(g, "c", .6), "sea": A(g, "c", 2.2), "half": A(g, "d", .4)},
    "bad": lambda g, n: {"dark": A(g, "b", 1.4), "tub": A(g, "b", 4.2), "pour": A(g, "b", 6.2), "equal": A(g, "c", .3), "lamp": A(g, "d", 1.3), "phone": A(g, "d", 2.5), "drop": A(g, "e", 1.5), "left": B(g, "e", -.8), "luke": A(g, "f", 2.4), "bottle": A(g, "g", 2.9), "label": A(g, "g", 3.4), "hold": B(g, "g")},
    "aret": lambda g, n: {"day": A(g, "b", -.3), "year": A(g, "c", .4), "yearDone": A(g, "d", -.8), "valley": A(g, "d", .4), "plane": A(g, "e", -.3), "planeDown": B(g, "e", .3), "chimes": B(g, "e", .7), "chimesEnd": A(g, "f", -.4), "hours": A(g, "f", 1.0)},
    "vatskor": lambda g, n: {"boil": A(g, "a", 1.6), "steam": A(g, "a", 3.2), "bottles": A(g, "b", -.2), "search": A(g, "b", 1.2), "winner": A(g, "b", 3.2), "signs": A(g, "c", .4), "p22": W("d", "twenty-two", -.1), "real": W("d", "way", -.25), "p16": W("d", "sixteen", -.1), "less": A(g, "e", .2)},
    "vaxjo": lambda g, n: {"spot": .45, "titel": 1.0, "ned": A(g, "a", 1.2), "seglar": W("a", "passengers", -.2), "finland": W("a", "Finland", -.1), "o": W("b", "island", -.2), "dans": W("b", "dance"), "spar": W("b", "save"), "applad": B(g, "b", .2), "slut": n - 1.3},
    "notan": lambda g, n: {"cyl": A(g, "b", -.2), "meters": A(g, "b", 1.6), "who": B(g, "b", -.7), "guess": A(g, "c", .6), "again": B(g, "c", -1.4), "fit": A(g, "d", -.4), "own": A(g, "d", 1.2), "box": A(g, "e", -.2), "number": B(g, "e", -2.6), "number2": B(g, "e", -.8)},
    "skarm": lambda g, n: {"offer": A(g, "a"), "stay": A(g, "a", 4.0), "home": A(g, "b", -.6), "through": n - 3.0},
    "halet": lambda g, n: {"off": A(g, "a", 2.8), "fall": B(g, "a", .2), "zero": A(g, "b", 1.0), "still": B(g, "b", .2), "crack": A(g, "c", -2.6), "bottom": A(g, "c", -.1), "sensor": A(g, "d", -.2)},
    "ai": lambda g, n: {"wild": A(g, "a", .4), "gen": A(g, "b", 4.6), "real": A(g, "c", .2), "fake": A(g, "d", .2), "nonight": A(g, "e"), "open": A(g, "f"), "back": A(g, "g", -.35), "notmine": W("g", "not", -.05), "higher": W("g", "mine", -.05, 2), "globe": n - 2.2},
    "mars": lambda g, n: {"globe": .4, "lines": A(g, "b", 1.6), "probe": A(g, "c", .4), "focus": A(g, "c", 1.6), "none": B(g, "c", -1.4), "points": A(g, "d", .1), "drawn": A(g, "d", 2.4)},
    "tillbaka": lambda g, n: {"rewind": B(g, "b", .25), "land": A(g, "c", -.6), "wrong": A(g, "d"), "silent": B(g, "d", .1), "two": A(g, "e", .7), "page": A(g, "f", .4), "found": A(g, "g")},
    "spiken": lambda g, n: {"sea": .6, "paint": 2.4, "paper": 4.6, "cover": 6.4, "wall": A(g, "a", -.6), "rib": A(g, "a2", -.2), "nailUp": M(g, "a2", .2), "nail": A(g, "b", -1.2), "grains": A(g, "b", 2.0), "date": A(g, "c", -.9), "slide": W("c", "thesis"), "grid": W("c", "sixty-four"), "two": M(g, "c", .1), "errata": W("c3", "list"), "pan": M(g, "c3", .1), "bath": W("c4", "bathtub"), "slideOut": M(g, "c4", .3), "open": A(g, "d")},
    "igen": lambda g, n: {"dawn": A(g, "a"), "answer": A(g, "b"), "words": W("c", "three", -.1, 2), "four": M(g, "c", .3), "fifth": A(g, "d2", .1), "sixth": A(g, "d3"), "quiet": M(g, "d3", .2), "know": A(g, "e"), "credits": M(g, "e", 3.6)},
}
# Musiken, ljuden och bilden är gjorda mot de här starttiderna. Finns låset så ligger allt kvar, och en ny tagning måste få plats.
LF = ROOT / "work/timeline-lock.json"
LOCK = {x["id"]: x for x in json.loads(LF.read_text())["scenes"]} if LF.exists() else {}
trangt = []
out, T, lost = {"scenes": [], "vo": {l: [] for l in LANGS}}, 0.0, {l: 0.0 for l in LANGS}
for s in SPEC["scenes"]:
    tk = {l: take(l, s["id"]) for l in LANGS}
    LK = LOCK.get(s["id"])                  # en scen som saknas i låset läggs ut fritt efter gap. De andra ligger kvar på sina tider.
    t, segs = s["lead"], {}
    for i, x in enumerate(s["seg"]):
        t = LK["seg"][x["id"]]["t0"] if LK and x["id"] in LK["seg"] else t + x["gap"]   # en ny rad i en låst scen läggs efter gap
        d = {}
        for l in LANGS:
            g = tk[l] and tk[l]["segs"].get(x["id"])
            if g:
                d[l] = g["t1"] - g["t0"]
            elif x[l]:
                d[l] = len(x[l].split()) / 2.8
            else:
                d[l] = 0.0
        L = max(d["sv"], d["en"])          # pausen efter repliken räknas från det språk som är klart sist
        seg = {"t0": round(t, 3), "t1": round(t + d["sv"], 3), "t1en": round(t + d["en"], 3), "sv": x["sv"], "en": x["en"]}
        segs[x["id"]] = seg
        for l in LANGS:
            g = tk[l] and tk[l]["segs"].get(x["id"])
            if g:
                out["vo"][l].append({"scene": s["id"], "id": x["id"], "t": round(T + t, 3), "file": g["file"], "a": g["t0"], "b": g["t1"], "text": x[l],
                                     "words": [[w, round(a - g["t0"], 3), round(b - g["t0"], 3)] for w, a, b in g["words"]]})
        lost["sv"] += L - d["sv"]
        if LK and x["id"] in LK["seg"] and all(z["id"] in LK["seg"] for z in s["seg"][i + 1:i + 2]):
            nx = LK["seg"].get(s["seg"][i + 1]["id"], {}).get("t0") if i + 1 < len(s["seg"]) else None
            slot = (nx if nx is not None else LK["end"] - LK["start"]) - t
            trangt += [f"{s['id']}.{x['id']} {l}: {d[l]:.2f} s av {slot:.2f}" for l in LANGS if d[l] > slot - 0.2]
        t += L
    n = LK["end"] - LK["start"] if LK and all(x["id"] in LK["seg"] for x in s["seg"]) else t + s["tail"]
    EN.clear(); EN.update({v["id"]: [(w, round(v["t"] - T + a_, 3)) for w, a_, _ in v["words"]] for v in out["vo"]["en"] if v["scene"] == s["id"]})
    out["scenes"].append({"id": s["id"], "name": s["name"], "start": round(T, 3), "end": round(T + n, 3), "seg": segs, "ev": {k: round(v, 3) for k, v in EV[s["id"]](segs, n).items()}})
    T += n
out["duration"] = round(T, 3)
_g = ROOT / "app/data/timeline.json"; out["cc"] = json.loads(_g.read_text()).get("cc") if _g.exists() else None  # undertexterna: kör tools/lyssna.py och tools/undertexter.py när rösten eller tiderna har ändrats
(ROOT / os.environ.get("TL_UT", "app/data/timeline.json")).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
for s in out["scenes"]:
    print(f"{s['id']:9s} {s['start']:6.1f}–{s['end']:6.1f}  {s['end'] - s['start']:5.1f} s   " + "  ".join(f"{k}:{v['t0']:.1f}-{v['t1']:.1f}" for k, v in s["seg"].items()) + "\n" + " " * 38 + "  ".join(f"{k} {v:.1f}" for k, v in s["ev"].items()))
print("TRÅNGT (mindre än 0,2 s luft):", trangt or "inget", "| fria scener:", [x["id"] for x in SPEC["scenes"] if x["id"] not in LOCK] or "inga, allt är låst")
print(f"längd {T // 60:.0f}:{T % 60:04.1f}   svenskan väntar på engelskan sammanlagt {lost['sv']:.1f} s")
