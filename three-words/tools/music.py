"""Filmmusiken: ett partitur för hela filmen, en sats per scen, i samma tonart.

    uv run --no-project --with python-dotenv --with elevenlabs python tools/music.py score <version>     hela filmen i ett svep
    uv run --no-project --with python-dotenv --with elevenlabs python tools/music.py cue <scen> <version>  bara en sats (för omtagning)
"""
import json, re, sys
from pathlib import Path
from nyckel import nyckel
from elevenlabs import ElevenLabs

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "work/music"; OUT.mkdir(parents=True, exist_ok=True)
TL = json.loads((ROOT / "app/data/timeline.json").read_text())
BASE = ["cinematic minimalist film score", "instrumental", "felt piano", "solo cello", "warm string ensemble", "deep analog drone", "key of G minor", "slow, 66 bpm", "intimate, awe-struck, spacious"]
NEG = ["vocals", "spoken word", "narration", "singing", "choir words", "drum kit", "epic trailer percussion", "EDM", "cheesy", "abrupt ending"]
S = {
    "ord": ("[Intro]\nAlmost silence. One held low G. A few single felt piano notes, far apart, long reverb.", ["very sparse", "dark", "quiet", "expectant"], ["melody", "busy"]),
    "ljus": ("[Swell]\nOne long wave. Piano notes multiply like lights being lit one by one, strings grow from nothing to a wide glowing chord, then open and warm.", ["swelling strings", "shimmering piano arpeggio", "vast", "wonder"], ["percussion"]),
    "fartyg": ("[Nocturne]\nCalm night at sea. Slow rocking piano in six eight, a low cello line, lots of air.", ["nocturne", "gentle 6/8", "cello melody", "moonlit"], ["busy", "loud"]),
    "maskin": ("[Descent]\nGoing down into the engine room. Low metallic heartbeat pulse, bowed metal, rising tension.", ["low pulse", "bowed metal", "sub bass", "tension"], ["melody", "bright"]),
    "cylinder": ("[Held breath, then drive]\nOne thin high string harmonic, holding its breath. Then a deep relentless pulse that keeps getting faster until it is one single low note.", ["suspended high harmonic", "accelerating low pulse", "power"], ["melody", "cheerful"]),
    "glas": ("[Release]\nEverything flows. Running arpeggios like light in water, glass harmonica, strings that rise.", ["flowing arpeggios", "glass harmonica", "luminous", "major colours"], ["dark", "percussion"]),
    "bad": ("[Curious waltz]\nPlayful and curious small waltz, pizzicato strings, marimba and celesta. Towards the end it slows and becomes thin, lukewarm and a little uneasy.", ["pizzicato strings", "marimba", "celesta", "light waltz", "wry humour"], ["epic", "heavy"]),
    "aret": ("[Landscape]\nA grand slow landscape at dawn. Low horns and wide strings rise like stone, then the music thins to one high shimmering tremolo with much empty space, and ends warm.", ["majestic slow strings", "low french horns", "dawn", "vast landscape"], ["marching drums", "fast"]),
    "vatskor": ("[Clever]\nLight, clever, quietly comic. Plucked strings and vibraphone with short pauses. Then calmer and more serious.", ["pizzicato", "vibraphone", "dry wit", "nimble"], ["epic", "sad"]),
    "notan": ("[Trying again]\nOne small repeating pattern that tries again and again, each time closer, faster and faster, until all instruments lock into perfect unison. Then one bare cold note alone.", ["minimalist repeating pattern", "accelerating", "interlocking piano and strings", "resolve into unison"], ["ballad", "drums"]),
    "skarm": ("[Tender]\nSolo felt piano, close to the microphone, simple and tender, a father and his children, a little regret.", ["solo felt piano", "tender", "bare", "melancholy"], ["strings swell", "loud"]),
    "halet": ("[Fall]\nEndlessly falling strings, colder and colder. Then everything freezes to stillness. Then a dark empty void far below.", ["descending glissando strings", "cold", "vertigo", "dark ambient void"], ["melody", "warm"]),
    "ai": ("[Machine]\nCold, perfect and mechanical. A sequenced synthesizer pattern that never varies and never breathes, slightly beautiful, no human in it.", ["sequenced analog synthesizer", "precise", "cold", "hypnotic"], ["piano", "warm strings", "drums"]),
    "mars": ("[Red planet]\nLonely wonder. A bowed solo line far away over a very low drone, old observatory at night.", ["bowed vibraphone", "lonely solo line", "mysterious", "vast"], ["rhythm", "cheerful"]),
    "tillbaka": ("[Bare]\nReversed textures pull backwards, then almost nothing: a few honest single piano notes with long silences between them.", ["reversed textures", "bare solo piano", "long silences", "honest"], ["swell", "dramatic"]),
    "spiken": ("[Hymn]\nWarm slow hymn for strings and harmonium, December candlelight in an old wooden hall, solemn and human.", ["hymn-like strings", "harmonium", "candlelight", "solemn warmth"], ["vocals", "drums"]),
    "igen": ("[Outro]\nThe quiet piano notes from the opening return, now in G major. Dawn. Strings slowly fill with light, calm and grateful, ending on one long held note that fades away.", ["key of G major", "sunrise", "felt piano theme returns", "luminous strings", "peaceful resolution"], ["dark", "dramatic ending"]),
}
key = nyckel(); client = ElevenLabs(api_key=key, timeout=600)
def chunk(sid, first=False):
    sc = next(s for s in TL["scenes"] if s["id"] == sid); t, p, n = S[sid]
    label, desc = t.split("\n", 1); desc = [x.strip() for x in re.split(r"[.,]\s", desc.rstrip(".")) if x.strip()]   # beskrivningen blir stilord, aldrig sångtext
    return {"text": label.split("]")[0].split(",")[0] + "]\n[Instrumental]", "duration_ms": int(round((sc["end"] - sc["start"]) * 1000)), "positive_styles": (BASE + p[:2]) if first else (p + ["instrumental only", "film underscore"] + desc)[:14], "negative_styles": NEG[:6] + n, "context_adherence": "high"}
def run(plan, out):
    if out.exists(): print("finns", out.name); return
    a = b"".join(client.music.compose(composition_plan=plan, model_id="music_v2_5", output_format="mp3_48000_192")); out.write_bytes(a); print(out.name, len(a) // 1024, "kB")
if sys.argv[1] == "score": run({"chunks": [chunk(s["id"], i == 0) for i, s in enumerate(TL["scenes"])]}, OUT / f"score-{sys.argv[2]}.mp3")
else: run({"chunks": [chunk(sys.argv[2]) | {"positive_styles": ["cinematic film underscore", "instrumental only", "key of G minor"] + S[sys.argv[2]][1] + chunk(sys.argv[2])["positive_styles"][-6:]}]}, OUT / f"cue-{sys.argv[2]}-{sys.argv[3]}.mp3")
