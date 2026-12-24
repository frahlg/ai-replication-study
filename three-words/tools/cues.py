"""Filmmusiken sats för sats. Alla satser utgår från samma tema, och varje vändning ligger på samma sekund som i bilden.

    uv run --no-project --with python-dotenv --with elevenlabs python tools/cues.py theme
    uv run --no-project --with python-dotenv --with elevenlabs python tools/cues.py <version> [sats ...]

Tiderna hämtas ur app/data/timeline.json. Kontot får göra två anrop åt gången.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from nyckel import nyckel
from elevenlabs import ElevenLabs

ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / "work/music/cues"; OUT.mkdir(parents=True, exist_ok=True)
TL = json.loads((ROOT / "app/data/timeline.json").read_text()); SC = {s["id"]: s for s in TL["scenes"]}
E = lambda sid, ev, d=0.0: SC[sid]["start"] + (SC[sid]["ev"][ev] if isinstance(ev, str) else ev) + d
S = lambda sid: SC[sid]["start"]; F = lambda sid: SC[sid]["end"]; Q = lambda sid, k, d=0.0: SC[sid]["start"] + SC[sid]["seg"][k]["t0"] + d
NO = ["vocals", "singing", "spoken word", "choir", "drum kit", "EDM", "cheesy"]
COMMON = ["instrumental film underscore", "modern minimalist cinematic score", "felt piano", "solo cello", "warm string ensemble", "key of G minor", "slow, 66 bpm", "great production quality, wide and deep"]
# sats: (start, slut, grund, [(sektion, från, stilar, undvik)]) med tider på filmens klocka.
# Pianot hör till människan: det bär 01, 02, 09, 13, 15 och 16. Resten av världen har andra instrument.
# TAIL: modellen tonar alltid ut mot slutet, så satser som ska bryta tvärt får några extra sekunder som klipps bort.
TAIL = {"01b-ljus": 0, "04-kraft": 0, "12-mars": 7, "12b-final": 5, "14-spiken": 0}
THEMED = {"02-fartyg", "09-skarm"}
CUES = {
 "01a-ord": (0, S("ljus") + 1.0, ["almost silent film underscore", "a single low sustained cello note on G", "a few lonely felt piano notes", "extremely sparse", "long silences", "night", "G minor", "intimate close recording"], [
    ("Intro", 0, ["one held low G", "one felt piano note at a time, seconds apart", "expectant", "pianissimo"], ["ostinato", "arpeggio", "repeating pattern", "melody", "loud"]),
    ("Waiting", E("ord", "clock"), ["one high soft note is added", "a quiet question", "still very sparse"], ["ostinato", "loud"])]),
 "01b-ljus": (S("ljus"), S("fartyg") + 2.5, ["cinematic orchestral film score", "large string orchestra", "harp and celesta", "wonder", "one long build", "G minor", "wide deep recording"], [
    ("Breath", 0, ["one warm soft low string chord out of the dark", "pianissimo", "slow"], ["piano ostinato", "drums"]),
    ("Swell", E("ljus", "wave"), ["enormous continuous crescendo", "thousands of tiny shimmering celesta and harp notes", "tremolo strings rising higher and higher", "getting louder and louder"], ["drums", "silence", "fade out"]),
    ("Climax", E("ljus", "full"), ["fortissimo", "vast glowing sustained major chord", "full orchestra with horns", "awe", "peak of the whole piece"], ["drums", "fade out"]),
    ("Release", E("ljus", "ai") + 1.5, ["suddenly soft", "a few high string notes left", "calm", "open space", "slow decay"], ["loud", "drums"])]),
 "02-fartyg": (S("fartyg"), S("maskin") + 1.5, COMMON[:7], [
    ("Nocturne", 0, ["nocturne at sea", "slow rocking piano in 6/8", "tender cello melody", "moonlit", "lots of air"], ["busy"]),
    ("Drifting", Q("fartyg", "d"), ["engines off", "drifting", "thinner", "single high strings", "sleep"], ["loud"]),
    ("Smile", Q("fartyg", "f"), ["small warm smile", "light pizzicato touch", "playful for a moment"], ["dramatic"])]),
 "03-maskin": (S("maskin"), E("cylinder", "spray") + 1.2, COMMON[:7], [
    ("Descent", 0, ["going down into an engine room", "low metallic heartbeat pulse", "bowed metal", "sub bass", "dark"], ["melody", "bright"]),
    ("Start", E("maskin", "me3") - 1, ["great engines wake", "pulse builds", "rising tension", "low strings ostinato"], []),
    ("Held breath", S("cylinder"), ["everything holds its breath", "one thin high string harmonic", "suspense", "almost still", "pressure rising slowly"], ["pulse", "drums"])]),
 "04-kraft": (E("cylinder", "bang"), S("bad") + 2.0, ["powerful cinematic orchestral score", "driving low strings", "low brass", "relentless ostinato", "huge", "G minor", "wide deep recording"], [
    ("Power", 0, ["relentless sixteenth note ostinato in cellos and basses", "faster and faster", "rising brass", "unstoppable machine", "forte growing to fortissimo"], ["piano", "calm", "cheerful"]),
    ("Peak", E("cylinder", "full"), ["one single overwhelming sustained low G in the whole orchestra", "fortissimo", "then opens"], ["piano", "melody"]),
    ("Flow", S("glas"), ["release", "running harp and marimba arpeggios like light in water", "glass harmonica", "luminous strings", "flowing sixteenth notes", "weightless", "G major"], ["dark", "drums", "brass"]),
    ("Loss", Q("glas", "d"), ["the flowing thins out", "bittersweet falling cello line", "warmth drifting away", "diminuendo"], ["loud"])]),
 "05-vals": (E("bad", "pour") - .6, S("aret") + 1.5, ["quirky light orchestral waltz", "pizzicato strings", "marimba", "celesta", "bassoon", "3/4 time", "wry humour", "dry close recording", "G minor"], [
    ("Waltz", 0, ["curious little waltz", "light and nimble", "plucked bass on the first beat", "playful melody in celesta"], ["epic", "heavy", "sad", "piano ballad", "sustained pads"]),
    ("Thin", Q("bad", "e"), ["the waltz thins out", "only a few plucked notes", "slightly disappointed", "slowing down"], ["epic", "loud"]),
    ("Lukewarm", Q("bad", "f"), ["slow tired waltz", "lukewarm", "a little uneasy", "single celesta notes", "one unresolved chord"], ["loud", "happy ending"])]),
 "06-landskap": (S("aret"), S("vatskor") + 1.2, ["majestic cinematic orchestral score", "low french horns", "wide string orchestra", "stone landscape at dawn", "slow", "G minor", "vast hall recording"], [
    ("Dawn", 0, ["mist", "very quiet low strings", "a distant horn asks one question"], ["loud", "piano"]),
    ("Row", E("aret", "day"), ["something rises from the ground", "french horn theme begins", "growing"], ["piano", "drums"]),
    ("Landscape", E("aret", "year"), ["huge crescendo to fortissimo", "majestic", "a vast landscape opens", "full strings and horns", "awe"], ["marching drums", "piano"]),
    ("Valley", E("aret", "yearDone") + .6, ["suddenly soft", "lullaby for strings", "night after night", "people sleeping", "tender"], ["loud", "drums"]),
    ("Glass", E("aret", "plane"), ["one high shimmering violin tremolo alone", "suspended", "empty space"], ["melody", "bass", "loud", "piano"]),
    ("Warm", E("aret", "hours"), ["warm wry close", "light pizzicato", "friendly horn"], ["epic"])]),
 "07-vatskor": (S("vatskor"), S("notan") + .8, ["light witty orchestral film score", "pizzicato strings", "vibraphone", "clarinet", "dry humour", "nimble", "G minor", "dry close recording"], [
    ("Clever", 0, ["clever little idea", "light plucked pattern", "clarinet joke"], ["epic", "sad", "heavy", "piano ballad"]),
    ("Search", E("vatskor", "bottles"), ["fast running pizzicato and marimba pattern", "searching faster and faster", "ends on one bright chord"], ["drum kit"]),
    ("Pause", E("vatskor", "winner") + .9, ["comic pause", "single dry plucks far apart", "deadpan bassoon"], ["loud", "strings pad"]),
    ("Honest", Q("vatskor", "d"), ["calmer", "slow descending cello line", "more serious", "soft strings"], ["comic"]),
    ("Warmth", Q("vatskor", "e"), ["quiet conviction", "simple warm string chords", "cello melody", "proud but soft"], ["loud", "drums"])]),
 "08-notan": (S("notan"), S("skarm") + 1.0, ["minimalist music for mallets and strings", "marimba and vibraphone patterns", "interlocking repeating figures", "curious detective mood", "steady pulse", "G minor", "crisp close recording"], [
    ("Puzzle", 0, ["quiet marimba pattern", "eight small voices enter one by one", "curious"], ["loud", "sad", "piano ballad"]),
    ("Trying", E("notan", "guess"), ["tries again and again", "faster and denser", "patterns slide closer to each other", "crescendo"], ["drum kit"]),
    ("Unison", E("notan", "fit"), ["everything locks into one perfect unison pattern", "bright satisfying resolution", "warm strings join"], []),
    ("Box", E("notan", "box"), ["suddenly bare", "one cold single marimba note repeated slowly", "empty", "nothing answers"], ["warm", "melody", "strings swell"])]),
 "09-skarm": (S("skarm"), E("skarm", "through") + 2.0, COMMON[:7], [
    ("Solo piano", 0, ["solo felt piano close to the microphone", "tender", "a father and his children", "simple theme"], ["strings", "loud", "bass"]),
    ("Regret", Q("skarm", "b"), ["quieter", "a little regret", "last notes hang in the air"], ["loud", "strings"])]),
 "10-halet": (S("halet"), E("halet", "still") + 1.0, ["cold dark ambient film score", "bowed metal and icy high strings", "deep cold drone", "december", "ominous", "very slow", "G minor", "huge empty space"], [
    ("Cooling", 0, ["cold still air", "one low bowed note slowly sinking", "ominous calm"], ["loud", "warm", "piano", "arpeggio"]),
    ("Fall", E("halet", "fall"), ["endless descending string glissando", "falling faster and faster", "vertigo", "crescendo"], ["melody", "piano"]),
    ("Frozen", E("halet", "zero"), ["everything frozen", "one ice-cold high violin harmonic", "motionless", "fading to nothing"], ["pulse", "bass", "melody", "piano"])]),
 "11-ai": (E("halet", "bottom"), S("mars") + 1.0, COMMON[:3] + ["key of G minor", "great production quality, wide and deep"], [
    ("Void", 0, ["dark empty void", "extremely low cold drone", "almost nothing"], ["melody", "warm", "piano"]),
    ("Machine", S("ai") + 1.0, ["sequenced analog synthesizer", "precise", "cold", "a pattern that never varies and never breathes", "hypnotic"], ["warm strings", "drums", "piano"]),
    ("Generation", E("ai", "gen"), ["the same machine pattern grows brighter", "perfect", "slightly beautiful", "building"], ["drums"]),
    ("Real", E("ai", "real") - .5, ["warm human strings for a moment", "breathing", "cello"], ["synthesizer"]),
    ("Fake", E("ai", "fake"), ["the cold machine pattern returns alone", "flat", "endless day", "nobody there"], ["warm", "strings"]),
    ("Irony", E("ai", "open"), ["pattern stops", "one lonely low note", "dry silence"], ["loud"])]),
 "12-mars": (S("mars"), E("tillbaka", "rewind") + .3, ["lonely atmospheric film score", "solo cello far away in a large room", "bowed vibraphone", "old observatory at night", "mysterious", "slow", "G minor"], [
    ("Wonder", 0, ["quiet wonder", "one long bowed vibraphone chord", "vast night sky"], ["rhythm", "cheerful", "piano arpeggio"]),
    ("Lines", E("mars", "lines"), ["delicate harp figures like drawn lines", "imagination", "a little too beautiful"], ["drums"]),
    ("Probe", E("mars", "probe"), ["bare", "cold space", "one slow falling interval", "disillusion"], ["melody", "rhythm"]),
    ("Truth", E("mars", "points"), ["quiet truth", "soft string chords", "solo cello"], ["loud"]),
    ("False ending", S("tillbaka"), ["proud triumphant finale", "full orchestra with brass", "crescendo to fortissimo", "grand final cadence in G major", "too sure of itself"], ["sad", "quiet", "fade out"])]),
 "12b-final": (S("tillbaka"), E("tillbaka", "rewind") + .1, ["triumphant orchestral finale", "full brass and strings", "grand victorious final cadence", "G major", "proud", "huge concert hall", "forte"], [
    ("Finale", 0, ["immediately loud and proud", "rising heroic horn melody", "broad string chords", "too sure of itself", "one long crescendo to a gigantic final chord"], ["sad", "quiet", "piano", "slow intro"]),
    ("Last chord", E("tillbaka", "rewind") - 3.2, ["fortissimo final major chord held", "timpani roll", "the very end of a film"], ["quiet", "fade out"])]),
 "13-tva": (E("tillbaka", "two") - .1, S("spiken") + 1.0, ["solo felt piano", "extremely sparse", "rubato", "very slow", "honest and humble", "long silences between single notes", "G minor", "close recording of an old upright piano"], [
    ("Bare", 0, ["one single note at a time", "long pauses", "searching", "pianissimo"], ["arpeggio", "ostinato", "repeating pattern", "strings", "loud", "drone"]),
    ("Together", E("tillbaka", "found"), ["a solo cello joins the piano", "two voices together", "careful hope", "warm"], ["loud", "epic"])]),
 "14-spiken": (S("spiken"), S("igen") + 2.5, ["scandinavian hymn-like film score", "string quartet and old harmonium", "winter light", "wooden hall", "slow", "human and solemn", "G major"], [
    ("Watercolour", 0, ["delicate harp and one solo violin", "watercolour on paper", "light"], ["loud", "piano ostinato"]),
    ("Hall", E("spiken", "wall"), ["slow four part hymn", "harmonium and strings", "candlelight in december", "solemn"], ["organ blast", "piano"]),
    ("Hymn", E("spiken", "nail") + .8, ["the hymn continues", "warm", "restrained", "viola melody"], ["loud", "drums"]),
    ("Opening", E("spiken", "open"), ["opens upwards", "strings rise towards light", "broad and hopeful", "crescendo"], ["drums", "sad"])]),
 "15-gryning": (S("igen"), E("igen", "quiet") + 1.6, ["felt piano and warm string orchestra", "sunrise over the sea", "G major", "grateful", "calm", "slow", "luminous", "wide recording"], [
    ("Return", 0, ["simple felt piano melody in G major", "a few soft string notes", "calm morning"], ["dark", "minor key", "busy"]),
    ("Light", Q("igen", "b"), ["strings slowly fill with light", "broad", "growing"], ["drums", "minor key"]),
    ("Theme", Q("igen", "c"), ["full warm string theme", "tender climax", "gratitude", "forte"], ["drums", "minor key"]),
    ("Question", E("igen", "four"), ["thins to one single open note", "a question", "unresolved", "fading to silence"], ["loud", "final chord"])]),
 "16-slut": (E("igen", "know") + 1.6, F("igen"), ["solo felt piano", "G major", "peaceful", "very slow", "open sea at sunrise", "close warm recording"], [
    ("Outro", 0, ["one calm phrase", "comes home", "a long held warm chord that fades away"], ["dramatic", "dark", "minor key", "ostinato"])]),
}
key = nyckel(); client = ElevenLabs(api_key=key, timeout=600)
THEME = OUT / "theme.json"
def plan(name):
    a, b, base, secs = CUES[name]; ch = []; ts = [a + 0 if i == 0 else s[1] for i, s in enumerate(secs)] + [b + TAIL.get(name, 0)]
    ref = json.loads(THEME.read_text()) if THEME.exists() else None
    for i, (lab, _, pos, neg) in enumerate(secs):
        d = int(round((ts[i + 1] - ts[i]) * 1000)); assert d >= 3000, (name, lab, d)
        c = {"text": f"[{lab}]\n[Instrumental]", "duration_ms": d, "positive_styles": (pos + base) if i == 0 else (pos + base[:3]), "negative_styles": NO + neg, "context_adherence": "medium" if i else "high"}
        if i == 0 and ref and name in THEMED: c["conditioning_ref"] = {"song_id": ref["song_id"], "range": {"start_ms": 0, "end_ms": 28000}}; c["condition_strength"] = "low"
        ch.append(c)
    return {"chunks": ch}
def one(a):
    name, v = a; f = OUT / f"{name}-{v}.mp3"
    if f.exists(): return f"finns {f.name}"
    try: b = b"".join(client.music.compose(composition_plan=plan(name), model_id="music_v2_5", output_format="mp3_48000_192")); f.write_bytes(b); return f"{f.name} {len(b)//1024} kB"
    except Exception as e: return f"FEL {name}: {str(e)[-420:]}"
if __name__ == "__main__":
    if sys.argv[1] == "theme":
        r = client.music.compose_detailed(composition_plan={"chunks": [{"text": "[Theme]\n[Instrumental]", "duration_ms": 30000, "positive_styles": ["solo felt piano theme", "simple unforgettable five note melody", "slow rocking left hand"] + COMMON, "negative_styles": NO, "context_adherence": "high"}]}, model_id="music_v2_5", store_for_inpainting=True, output_format="mp3_48000_192")
        (OUT / "theme.mp3").write_bytes(r.audio); THEME.write_text(json.dumps({"song_id": r.song_id})); print("tema klart, id finns:", bool(r.song_id), len(r.audio) // 1024, "kB")
    else:
        names = sys.argv[2:] or list(CUES)
        with ThreadPoolExecutor(2) as ex:
            for r in ex.map(one, [(n, sys.argv[1]) for n in names]): print(r, flush=True)
