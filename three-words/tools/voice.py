"""Berättarrösten: en tagning per scen och frö, i Fredriks egen röstklon.

    uv run --no-project --with python-dotenv --with elevenlabs python tools/voice.py takes sv [scen ...] [--seeds 7,11]
    uv run --no-project --with python-dotenv --with elevenlabs --with num2words python tools/voice.py check en [scen ...]

takes  gör work/voice/<språk>/<scen>-s<frö>.mp3 + .json (ord med tider). En tagning som finns görs inte om.
check  låter Scribe lyssna av varje tagning, räknar hörda ord, mäter tempot och väljer en tagning per scen.
       Valet skrivs till work/voice/<språk>/pick.json. "seed" i script.json (per språk) går före.
Nyckeln läses ur en .env och skrivs aldrig ut.
"""
import base64, concurrent.futures as cf, json, os, re, subprocess, sys, urllib.request
from pathlib import Path
from nyckel import nyckel

ROOT = Path(__file__).resolve().parent.parent
KEY = nyckel()
VOICE = os.environ["ROST_ID"]          # id för en egen röst i ElevenLabs
MODEL = "eleven_v4"
SETTINGS = {"stability": 0.45, "similarity_boost": 0.9, "speed": float(os.environ.get("SPEED", "1.0"))}
SPEC = json.loads((ROOT / os.environ.get("MANUS", "app/data/script.json")).read_text())  # MANUS och ROST_UT: ett annat manus, till exempel klippets
DIR = json.loads((ROOT / "tools/direction.json").read_text())

args = sys.argv[1:]
cmd, lang = args[0], args[1]
seeds = [7, 11]
if "--seeds" in args:
    i = args.index("--seeds"); seeds = [int(x) for x in args[i + 1].split(",")]; del args[i:i + 2]
want = args[2:] or [s["id"] for s in SPEC["scenes"]]
OUT = ROOT / os.environ.get("ROST_UT", "work/voice") / lang
OUT.mkdir(parents=True, exist_ok=True)


def say(x):
    return x.get("say_" + lang) or (x.get("say") if lang == "sv" else None) or x[lang]


def build(scene):
    """Texten till en scen, med teckenspann för varje replik."""
    d = DIR.get(scene["id"], {})
    t, spans = f"[{d.get('tag', DIR['_tag'])}] ", []
    for x in scene["seg"]:
        s = say(x)
        if not s:
            continue
        if spans:
            t += "\n\n"
        tag = d.get("seg", {}).get(x["id"])
        if tag:
            t += f"[{tag}] "
        a = len(t); t += s; spans.append([x["id"], a, len(t)])
    return t, spans


def takes_one(job):
    scene, seed, prev, nxt = job
    stem = OUT / f"{scene['id']}-s{seed}"
    text, spans = build(scene)
    if stem.with_suffix(".mp3").exists():
        old = json.loads(stem.with_suffix(".json").read_text())
        if old["text"] == text and old.get("settings") == SETTINGS:
            return f"finns {stem.name}", 0
    body = {"text": text, "model_id": MODEL, "language_code": lang, "seed": seed, "voice_settings": SETTINGS}
    if prev: body["previous_text"] = prev
    if nxt: body["next_text"] = nxt
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}/with-timestamps?output_format=mp3_44100_192",
        data=json.dumps(body).encode(), headers={"xi-api-key": KEY, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=240) as r:
        cost = int(r.headers.get("character-cost") or 0); j = json.loads(r.read())
    stem.with_suffix(".mp3").write_bytes(base64.b64decode(j["audio_base64"]))
    al = j.get("alignment") or {}
    ch, st, en = al.get("characters", []), al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", [])
    segs = []
    if "".join(ch) == text:
        for sid, a, b in spans:
            ws = [[m.group(0), round(st[a + m.start()], 3), round(en[a + m.end() - 1], 3)] for m in re.finditer(r"[\wåäöÅÄÖé:'’-]+", text[a:b])]
            segs.append({"id": sid, "t0": ws[0][1], "t1": ws[-1][2], "words": ws})
    stem.with_suffix(".json").write_text(json.dumps({"scene": scene["id"], "seed": seed, "text": text, "settings": SETTINGS, "cost": cost, "segs": segs}, ensure_ascii=False, indent=1))
    return f"ny {stem.name} kostnad {cost} {'' if segs else 'SAKNAR TIDER'}", cost


def strip(t):
    return re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", " ", t)).strip()


def tal(m):
    """45, 62,000 och 13th blir ord, så att lyssnarens siffror kan jämföras med manusets ord."""
    from num2words import num2words
    n, ord_ = int(m.group(1).replace(",", "")), m.group(2)
    if ord_:
        return num2words(n, to="ordinal", lang="en")
    return num2words(n, to="year", lang="en") if 1100 <= n <= 2099 and "," not in m.group(1) else num2words(n, lang="en").replace(" and ", " ")


def norm(s):
    if lang == "en":
        s = re.sub(r"\b(\d[\d,]*)(st|nd|rd|th)?\b", tal, s.replace("%", " percent"))
        s = re.sub(r"\bhundred and\b", "hundred", s.lower())
    return re.sub(r"[^a-zåäöé0-9 ]", "", s.lower().replace(":", "").replace("-", " ").replace("’", "").replace("'", "")).split()


def scribe(mp3):
    c = mp3.with_suffix(".scribe.json")
    if c.exists() and c.stat().st_mtime > mp3.stat().st_mtime:
        old = json.loads(c.read_text())
        if lang == "sv" or (old and "p" in old[0]):
            return old
    from elevenlabs.client import ElevenLabs
    with open(mp3, "rb") as f:
        r = ElevenLabs(api_key=KEY).speech_to_text.convert(file=f, model_id="scribe_v2", language_code=lang, timestamps_granularity="word", tag_audio_events=True)
    # p = hur säker lyssnaren är på ordet (0 är helt säker, -1 är grumligt). Ett mått på hur tydligt det sägs.
    w = [{"w": x.text, "a": x.start, "b": x.end, "type": x.type, "p": round(float(getattr(x, "logprob", 0) or 0), 3)} for x in r.words if x.type in ("word", "audio_event")]
    c.write_text(json.dumps(w, ensure_ascii=False)); return w


scenes = SPEC["scenes"]
# så många sekunder har varje replik på sig, när tiderna är låsta
SLOT, LF = {}, ROOT / "work/timeline-lock.json"
if LF.exists():
    for x in json.loads(LF.read_text())["scenes"]:
        k = list(x["seg"]); st = [x["seg"][i]["t0"] for i in k] + [x["end"] - x["start"]]
        SLOT.update({(x["id"], i): st[j + 1] - st[j] for j, i in enumerate(k)})
if cmd == "takes":
    jobs = []
    for i, s in enumerate(scenes):
        if s["id"] not in want:
            continue
        prev = " ".join(say(x) for x in scenes[i - 1]["seg"] if say(x))[-280:] if i else None
        nxt = " ".join(say(x) for x in scenes[i + 1]["seg"] if say(x))[:200] if i + 1 < len(scenes) else None
        jobs += [(s, sd, prev, nxt) for sd in seeds]
    tot = 0
    with cf.ThreadPoolExecutor(4) as ex:
        for msg, c in ex.map(takes_one, jobs):
            tot += c; print(msg, flush=True)
    print("summa", tot)
else:
    pick = json.loads((OUT / "pick.json").read_text()) if (OUT / "pick.json").exists() else {}
    jobs = [(s, p) for s in scenes if s["id"] in want for p in sorted(OUT.glob(f"{s['id']}-s*.mp3"))]
    with cf.ThreadPoolExecutor(4) as ex:
        heard = list(ex.map(lambda j: scribe(j[1]), jobs))
    rows = {}
    for (s, p), sw in zip(jobs, heard):
        meta = json.loads(p.with_suffix(".json").read_text())
        if meta["text"] != build(s)[0]:
            continue
        w = norm(strip(meta["text"])); h = norm(" ".join(x["w"] for x in sw if x["type"] == "word"))
        miss = [x for x in w if x not in h]; extra = [x for x in h if x not in w]
        speech = sum(g["t1"] - g["t0"] for g in meta["segs"]); n = len(w)
        ev = [x["w"] for x in sw if x["type"] == "audio_event"]
        ps = [x.get("p", 0) for x in sw if x["type"] == "word"]; svag = sorted((x.get("p", 0), x["w"]) for x in sw if x["type"] == "word")[:3]
        mean = sum(ps) / max(len(ps), 1)
        lang_ut = [f"{g['id']} {g['t1'] - g['t0']:.2f}/{SLOT[(s['id'], g['id'])]:.2f}" for g in meta["segs"] if (s["id"], g["id"]) in SLOT and g["t1"] - g["t0"] > SLOT[(s["id"], g["id"])] - 0.25]
        rows.setdefault(s["id"], []).append((len(miss) + len(extra) + 2 * len(lang_ut) + len(ev), -round(mean, 3), meta["seed"], p.name))
        print(f"{p.name:18s} {n:3d} ord {speech:5.1f} s tal {n / max(speech, .1):4.2f} ord/s  tydlighet {mean:6.3f}  svagast {[f'{w} {q:.2f}' for q, w in svag]}  saknas {miss[:9]}  extra {extra[:9]} {ev} {'FÖR LÅNG ' + str(lang_ut) if lang_ut else ''}")
    for sid, r in rows.items():
        sd = DIR.get(sid, {}).get("seed_" + lang)
        best = next((x for x in r if x[2] == sd), None) or min(r)
        pick[sid] = best[2]
    (OUT / "pick.json").write_text(json.dumps(pick, indent=1))
    print("val", pick)
