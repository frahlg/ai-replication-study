"""Ljudeffekter. uv run --no-project --with python-dotenv --with elevenlabs python tools/sfx.py [namn ...]"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from nyckel import nyckel
from elevenlabs import ElevenLabs

OUT = Path(__file__).resolve().parent.parent / "work/sfx"; OUT.mkdir(parents=True, exist_ok=True)
# namn: (text, längd i sekunder, slinga, hur noga texten följs)
F = {
    "keys": ("Someone typing slowly on a soft quiet laptop keyboard, about twenty separate gentle key presses, very close microphone, dry, no room", 6, 0, .7),
    "enter": ("One single confident press of the return key on a quiet laptop keyboard, close, dry", 1, 0, .8),
    "sea_night": ("Calm black sea at night, small slow waves lapping, very quiet, no birds, no wind gusts, wide stereo", 20, 1, .6),
    "lantern": ("One small paper lantern being lit, a match flame catches softly, tiny warm whoosh, close, quiet", 2, 0, .7),
    "lights_wave": ("Thousands of tiny glass lanterns lighting up one after another in a wave that rushes away to the horizon, delicate shimmering crystal sparkle, beautiful swell", 8, 0, .6),
    "ship_night": ("Outside a big passenger ship drifting with engines off at night, faint distant generator hum, small waves tapping against the steel hull, deep calm", 20, 1, .6),
    "hull": ("Passing slowly through thick steel ship plating, deep metallic groan and resonance, low rumble, then opening into a large hall", 4, 0, .6),
    "engine_room": ("Large ship engine room at standby, ventilation fans, a drip of water, low electric hum, warm big metal hall", 16, 1, .6),
    "engine_start": ("Huge marine diesel engine starting with a blast of compressed air, first slow heavy thumps of the cylinders, then it settles into a deep steady run", 9, 0, .7),
    "engine_run": ("Deep steady run of two very large marine diesel engines heard inside the engine room, heavy rhythmic thumping, turbocharger whistle", 12, 1, .7),
    "compress": ("Air being squeezed very hard inside a steel cylinder, rising pressure, tightening metallic whine that stops suddenly", 4, 0, .7),
    "spray": ("Extremely short high pressure fuel injection hiss that freezes in mid air into a faint glassy ringing", 3, 0, .7),
    "bang": ("One single enormous combustion explosion inside a closed steel cylinder, very deep powerful thump, short, metallic ring out, no echo tail", 3, 0, .8),
    "bang2": ("One single heavy cannon-like thud from inside a thick steel chamber, deep sub bass impact with a hard attack", 2.5, 0, .8),
    "exhaust": ("Roaring hot exhaust gas rushing upwards through a big funnel, powerful whoosh that opens into wide air", 4, 0, .6),
    "stream": ("A soft glowing stream of countless tiny grains flowing, like warm fine sand and water, gentle and continuous, stereo", 14, 1, .6),
    "bath": ("Quiet tiled room with a full hot bathtub, soft steam, an occasional drop falling into the water", 14, 1, .6),
    "power_out": ("Electricity goes out in a building: a heavy breaker clunk, lights and hum power down to silence", 2.5, 0, .8),
    "batteries": ("Thousands of small metal batteries rolling in like a wave over a hard studio floor and snapping upright into neat rows, satisfying rattling, ends with one clean click", 5, 0, .7),
    "bulb": ("An old light bulb is switched on, soft click and a faint warm filament hum", 1.5, 0, .8),
    "phone": ("A phone being connected to a charger, one short soft neutral tone", 1, 0, .7),
    "batteries_off": ("Thousands of tiny lights switching off in a wave, soft descending ticks fading to silence", 3, 0, .7),
    "bottle": ("A glass bottle filled with liquid is set down gently on enamel, one clear clink, the liquid sloshes a little", 2, 0, .8),
    "stone_row": ("A row of stone columns rising out of the ground one after another, grinding basalt, heavy, close", 3.5, 0, .7),
    "stone_wave": ("Hundreds of rows of stone columns rising from the ground in a fast wave that rushes away to the horizon, deep rumbling, majestic", 7, 0, .7),
    "valley": ("Dawn wind in a stone valley, soft mist, very quiet, wide", 16, 1, .5),
    "glass_plane": ("An enormous thin sheet of glass is lowered slowly through the air, faint singing resonance, ends with a very soft touch", 4, 0, .6),
    "boil": ("Liquid in a small glass flask coming to a boil, fine bubbles against glass, laboratory, close", 5, 0, .7),
    "turbine": ("A tiny precise metal turbine wheel spins up quickly to a light smooth whirr", 3, 0, .7),
    "flasks": ("Over a hundred glass flasks lighting up in a dark hall, soft glass resonances spreading outwards", 3, 0, .6),
    "sign": ("One flat metal sign clacks into place, dry, short", 1, 0, .8),
    "fill": ("Eight glass tubes filling with liquid at the same time, rising pitch, stops cleanly", 3, 0, .7),
    "cube": ("A heavy solid block closes shut with a deep soft airtight thud, then dead silence", 2, 0, .7),
    "home_night": ("A quiet home at night heard from a hallway, somebody typing now and then on a keyboard behind a half open door, faint computer fan, a clock ticking softly", 18, 1, .6),
    "screen_in": ("Flying into a glowing computer screen, soft airy electronic whoosh, rows of data rushing past", 3.5, 0, .6),
    "engine_stop": ("A big diesel engine being shut down, the last slow heavy strokes, a sigh of air, then hot metal ticking as it cools", 6, 0, .7),
    "fall": ("Falling faster and faster down a deep stone shaft, rushing cold wind, ice crackling on the walls", 5, 0, .6),
    "freeze": ("Everything freezes in one instant, ice crystals forming quickly, then absolute stillness", 2.5, 0, .7),
    "crack": ("Something small slips through a hole in a very thin sheet of ice and continues falling into an empty void", 3, 0, .6),
    "void": ("Endless empty digital void, extremely low cold hum, almost nothing", 12, 1, .5),
    "observatory": ("Inside an old wooden observatory at night, slow brass clockwork drive of a telescope, quiet", 14, 1, .6),
    "pencil": ("A sharp pencil drawing long straight lines along a ruler on thick paper, several strokes, close", 5, 0, .8),
    "focus": ("A precise mechanical lens focusing ring being turned slowly, then a small click", 2.5, 0, .7),
    "probe": ("A small space probe gliding past in silence, thin faint radio telemetry chirps", 4, 0, .6),
    "rewind": ("Everything is pulled backwards at great speed, reversed whoosh, reversed voices and stones and wind, sucked in and stops dead", 5.2, 0, .6),
    "brush": ("A wet watercolour brush painting on thick rough paper, water drops, close and soft", 5, 0, .7),
    "paper": ("A heavy hardcover book is lifted and turned, thick paper, soft cloth cover, close", 2, 0, .7),
    "wood_hall": ("Inside a large old wooden hall in winter, soft wind outside, creaking beams, a few candles burning, very quiet", 16, 1, .6),
    "nail": ("One single hard hammer blow on a big iron nail into thick old wood, close, powerful, natural wooden room echo", 2.5, 0, .8),
    "applause": ("A small theatre audience of about eighty people bursts into short warm happy applause, starts at once, a few cheers, then fades quickly, heard from the stage", 4, 0, .7),
    "beer_fizz": ("Extreme close up of a full glass of lager beer, fine bubbles rising and a soft crackling foam, very close microphone, quiet", 12, 1, .7),
    "toy_ship": ("A tiny toy passenger ship crossing a small bowl of liquid, faint small propeller purr, then one very small cute ship horn toot", 4, 0, .7),
    "party_tiny": ("A tiny dance band playing a cheerful Scandinavian accordion foxtrot, heard small and thin from far away across water, a few people laughing", 7, 0, .7),
    "oil_glug": ("Thick black oil slowly glugging out of a glass bottle, two deep glugs, close", 3, 0, .7),
    "oil_back": ("Thick liquid quickly sucked back up into a glass bottle, rising glug and one small satisfying pop at the end", 1.5, 0, .7),
    "spotlight": ("A theatre spotlight is switched on, one heavy soft electrical clunk and a faint hum, empty stage, close", 1.5, 0, .8),
    "pub": ("Inside a small cosy restaurant in the evening, a few friends talk and laugh softly at a table a little further away, no clear words, a glass touches a glass now and then, warm and quiet", 14, 1, .6),
    "glasses_down": ("Eight full beer glasses are put down one after another on a thick wooden table in the dark, soft dull thumps in a loose quick rhythm, close, warm small room", 2, 0, .7),
    "tubes_on": ("Old fluorescent tubes flicker on one after another in a large cold empty hall, a few soft glassy tinks, then a faint electric hum, long distant echo", 3, 0, .7),
    "projector": ("An office projector is switched on, soft fan and one click", 2, 0, .7),
    "projector_fan": ("An office projector running in a quiet wooden hall, soft steady fan noise, no other sound, very even", 12, 1, .6),
    "projector_off": ("An office projector is switched off, one soft click, the fan slows down and stops", 2, 0, .7),
    "timber_creak": ("One heavy old oak timber from a wooden sailing ship creaks slowly once, deep and dry, very close, in a quiet hall", 3, 0, .7),
    "piano_g": ("One single soft note on an old felt piano, the G above middle C, played once and left to ring until it dies away, very close microphone, warm, no other notes", 6, 0, .8),
    "piano_d": ("One single soft note on an old felt piano, the high D above middle C, played once and left to ring until it dies away, very close microphone, warm, no other notes", 6, 0, .8),
    "sea_dawn": ("Open calm sea at sunrise, soft small waves, a few distant seabirds far away, gentle and wide", 20, 1, .6),
}
key = nyckel(); client = ElevenLabs(api_key=key, timeout=240)
def one(n):
    t, d, loop, pi = F[n]; f = OUT / f"{n}.mp3"
    if f.exists(): return
    try: a = b"".join(client.text_to_sound_effects.convert(text=t, model_id="eleven_text_to_sound_v3", duration_seconds=d, loop=bool(loop), prompt_influence=pi, output_format="mp3_44100_192")); f.write_bytes(a); return f"{n} {len(a)//1024} kB"
    except Exception as e: return f"FEL {n}: {str(e)[:220]}"
names = sys.argv[1:] or list(F)
with ThreadPoolExecutor(5) as ex:
    for r in ex.map(one, names):
        if r: print(r, flush=True)
