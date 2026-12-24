"""Undertexterna: en mening i taget, och varje mening kommer när den sägs. Då avslöjar texten aldrig en poäng i förväg.
    uv run --no-project --with num2words python tools/undertexter.py      -> "cc" i app/data/timeline.json   ([från, till, text] per språk)
Orden får sina tider ur work/lyssna/mix-<språk>.json, som är Scribes avskrift av den färdiga mixen (tools/lyssna.py). Kör om efter ny röst eller ny mix, och sedan node tools/srt.mjs."""
import difflib, json, re
from pathlib import Path
from num2words import num2words
ROOT = Path(__file__).resolve().parent.parent; P = ROOT / "app/data/timeline.json"; T = json.loads(P.read_text()); S = json.loads((ROOT / "app/data/script.json").read_text())
def norm(s, lang):
    s = s.replace("’", "'").replace("%", " percent" if lang == "en" else " procent").replace("−", "minus ")
    def tal(m):
        n = int(re.sub(r"[^\d]", "", m.group(1))); return " " + num2words(n, lang=lang, to="ordinal" if m.group(2) else ("year" if lang == "en" and 1800 < n < 2100 and "," not in m.group(1) else "cardinal")) + " "
    s = re.sub(r"(\d[\d,\u202f]*)(st|nd|rd|th)?\b", tal, s.replace(" 0", "\u202f0") if lang == "sv" else s); return re.sub(r"[^a-zåäöé0-9 ]", "", re.sub(r"\bhundred and\b", "hundred", s.lower()).replace("-", " ").replace("'", "")).split()
KONJ = {"and", "but", "when", "which", "because", "with", "och", "men", "som", "när", "eller", "or"}
def dela(W, langst=84):  # W: ord med plats i repliken. Delar en för lång mening vid kommat eller bindeordet närmast mitten
    t = " ".join(w for _, w in W)
    if len(t) <= langst: return [W]
    mitt, n, best = len(t) / 2, 0, None
    for i, (_, w) in enumerate(W[:-1]):
        n += len(w) + 1; p = abs(n - mitt) - (18 if w.endswith(",") else 0) + (0 if w.endswith(",") or W[i + 1][1].lower() in KONJ else 60)
        if best is None or p < best[0]: best = (p, i + 1)
    return dela(W[:best[1]], langst) + dela(W[best[1]:], langst)
ut = {}
for lang in ("en", "sv"):
    H = [(n, x["a"], x["b"]) for x in json.loads((ROOT / f"work/lyssna/mix-{lang}.json").read_text()) if x["type"] == "word" for n in norm(x["w"], lang)]; C = []
    for s in T["scenes"]:
        for i, g in s["seg"].items():
            if not g.get(lang): continue
            a, b = s["start"] + g["t0"], s["start"] + (g["t1en"] if lang == "en" else g["t1"]); W = list(enumerate(re.sub(r"(\d) (\d{3})", "\\1\u202f\\2", g[lang]).split(" "))); tot = sum(len(w) + 1 for _, w in W); tid, n = {}, 0
            for k, w in W: tid[k] = [a + (b - a) * n / tot, a + (b - a) * (n + len(w)) / tot]; n += len(w) + 1
            v = [(q, k) for k, w in W for q in norm(w, lang)]; h = [x for x in H if a - .7 < (x[1] + x[2]) / 2 < b + .7]; satt = {}
            for m in difflib.SequenceMatcher(a=[q for q, _ in v], b=[q for q, _, _ in h], autojunk=False).get_matching_blocks():
                for d in range(m.size): k = v[m.a + d][1]; x = h[m.b + d]; r = satt.setdefault(k, [x[1], x[2]]); r[0] = min(r[0], x[1]); r[1] = max(r[1], x[2])
            tid.update(satt); men, cur = [], []
            for k, w in W:
                cur.append((k, w))
                if re.search(r"[.?!]$", w): men.append(cur); cur = []
            if cur: men.append(cur)
            for M in [d for m in men for d in dela(m)]: C.append([tid[M[0][0]][0], tid[M[-1][0]][1], " ".join(w for _, w in M).replace("'", "’"), s["id"], i])
    # en text som bara skulle synas ett ögonblick följer med nästa, om det är samma replik
    k = 0
    while k < len(C) - 1:
        if C[k + 1][0] - C[k][0] < .95 and C[k][3:] == C[k + 1][3:] and len(C[k][2] + C[k + 1][2]) < 84: C[k + 1] = [C[k][0], C[k + 1][1], C[k][2] + " " + C[k + 1][2], *C[k][3:]]; del C[k]
        else: k += 1
    R = []
    for k, (a, b, t, *_) in enumerate(C): nx = C[k + 1][0] if k < len(C) - 1 else 1e9; R.append([round(a, 2), round(min(nx - .03, max(b + .55, a + 1.1, a + len(t) / 19)), 2), t])
    ut[lang] = R; fort = [(t, round(len(t) / (b - a))) for a, b, t in R if len(t) / (b - a) > 21]; print(lang, len(R), "texter. Längst:", max(len(t) for *_, t in R), "tecken. Kortast tid:", min(round(b - a, 2) for a, b, _ in R), "s. Snabba (>21 tecken/s):", fort)
T["cc"] = ut; P.write_text(json.dumps(T, ensure_ascii=False, separators=(",", ":")))
