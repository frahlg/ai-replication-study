"""Lyssningsprov på den färdiga mixen: hörs varje ord över musiken, och kommer det när det ska?
    uv run --no-project --with python-dotenv --with elevenlabs --with num2words python tools/lyssna.py en [fil]
Scribe skriver av hela mixen. Varje replik jämförs med manus: andel hörda ord, hur säker lyssnaren är, och hur långt från sin tid första ordet kommer."""
import difflib, json, os, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; lang = sys.argv[1]; fil = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / f"app/audio/mix-{lang}.mp3"
cache = ROOT / "work/lyssna" / (fil.stem + ".json"); cache.parent.mkdir(parents=True, exist_ok=True)
if not cache.exists() or cache.stat().st_mtime < fil.stat().st_mtime:
    from nyckel import nyckel; from elevenlabs.client import ElevenLabs
    with open(fil, "rb") as f: r = ElevenLabs(api_key=nyckel()).speech_to_text.convert(file=f, model_id="scribe_v2", language_code=lang, timestamps_granularity="word", tag_audio_events=True)
    cache.write_text(json.dumps([{"w": x.text, "a": x.start, "b": x.end, "type": x.type, "p": round(float(getattr(x, "logprob", 0) or 0), 3)} for x in r.words if x.type in ("word", "audio_event")], ensure_ascii=False))
W = json.loads(cache.read_text()); T = json.loads((ROOT / "app/data/timeline.json").read_text()); S = json.loads((ROOT / "app/data/script.json").read_text())
from num2words import num2words
def norm(s):
    s = s.replace("’", "'").replace("%", " percent" if lang == "en" else " procent").replace("−", "minus ")
    def tal(m):
        v = m.group(1).replace(",", "").replace("\u202f", "").replace(" ", "")
        try: n = int(v)
        except ValueError: return m.group(0)
        return " " + num2words(n, lang=lang, to="ordinal" if m.group(2) else ("year" if lang == "en" and 1900 < n < 2100 and "," not in m.group(1) else "cardinal")) + " "
    s = re.sub(r"\b(\d[\d,\u202f]*)(st|nd|rd|th)?\b", tal, s) if lang == "en" else re.sub(r"\b(\d[\d\u202f]*)()\b", tal, s)
    s = re.sub(r"\bhundred and\b", "hundred", s.lower()); return re.sub(r"[^a-zåäöé0-9 ]", "", s.replace("-", " ").replace("'", "")).split()
sag = {(s["id"], x["id"]): (x.get("say_" + lang) or (x.get("say") if lang == "sv" else None) or x[lang]) for s in S["scenes"] for x in s["seg"]}
hord = [(n, x) for x in W if x["type"] == "word" for n in norm(x["w"])]; tot = ok = 0; svaga = []
for s in T["scenes"]:
    for i, g in s["seg"].items():
        v = norm(sag.get((s["id"], i)) or g[lang] or ""); a = s["start"] + g["t0"]; b = s["start"] + (g.get("t1en") if lang == "en" else g["t1"]) if g.get("t1") else a + 4
        if not v: continue
        k = [(n, x) for n, x in hord if a - .6 < (x["a"] + x["b"]) / 2 < b + .6]; m = difflib.SequenceMatcher(a=v, b=[n for n, _ in k], autojunk=False).get_matching_blocks(); h = sum(q.size for q in m); tot += len(v); ok += h
        first = next((k[q.b][1]["a"] for q in m if q.size), None); p = [x["p"] for n, x in k]; lo = min(p) if p else 0
        if h < len(v) or lo < -.9 or (first is not None and abs(first - a) > .35): svaga.append((h / len(v), f"{s['id']}.{i:3} {a:6.1f} s  {h}/{len(v)}  start {'' if first is None else f'{first - a:+.2f}'}  lägst {lo:.2f}  MANUS: {' '.join(v)}  HÖRT: {' '.join(n for n, _ in k)}"))
print(f"{lang}: {ok} av {tot} ord hörda ({ok / tot * 100:.1f} %), {len(svaga)} repliker att titta på"); [print(r) for _, r in sorted(svaga)]
print("ljud den hör:", ", ".join(f"{x['a']:.0f} s {x['w']}" for x in W if x["type"] == "audio_event")[:900])
