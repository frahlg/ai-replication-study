"""Ljudslingor för presentationsläget och utforskaren. uv run --no-project --with numpy python tools/amb.py
Varje fil är slingan plus sina egna första sekunder igen, så att webbläsaren kan hoppa från L+0,3 till 0,3 utan skarv.
loops.json: namn -> slingans längd i sekunder."""
import json, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / "app/audio/amb"; OUT.mkdir(parents=True, exist_ok=True); SR = 44100
A = {"sea_night": -37, "ship_night": -34, "engine_room": -31, "stream": -33, "bath": -37, "valley": -34, "wood_hall": -39, "void": -39, "home_night": -34, "observatory": -37, "sea_dawn": -34}
def one(k):
    n, g = k; b = subprocess.run(["ffmpeg", "-v", "error", "-i", str(ROOT / f"work/sfx/{n}.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout; x = np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
    x = x / np.sqrt((x ** 2).mean() + 1e-12) * 10 ** (g / 20); f = int(1.2 * SR); L = len(x) - f; w = np.sqrt(np.linspace(0, 1, f))[:, None]; y = x[:L].copy(); y[:f] = x[:f] * w + x[L:] * np.sqrt(1 - w ** 2); y = np.vstack([y, y[:SR]])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k", str(OUT / f"{n}.mp3")], input=np.clip(y, -1, 1).astype(np.float32).tobytes(), check=True); return n, round(L / SR, 6)
with ThreadPoolExecutor(6) as ex: R = dict(ex.map(one, A.items()))
(OUT / "loops.json").write_text(json.dumps(R)); print(R, round(sum(p.stat().st_size for p in OUT.iterdir()) / 1e6, 2), "MB")
