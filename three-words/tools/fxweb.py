"""Enstaka ljud till utforskaren: app/audio/fx/. uv run --no-project --with numpy --with scipy python tools/fxweb.py"""
import subprocess, sys; from pathlib import Path; import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.argv = ["mix.py"]
import mix as M
OUT = M.ROOT / "app/audio/fx"; OUT.mkdir(parents=True, exist_ok=True)
def w(n, x, sec=2.5, br="96k"):
    x = x[:int(sec * M.SR)].copy(); k = min(len(x), int(.25 * M.SR)); x[-k:] *= np.linspace(1, 0, k)[:, None]; x = x / np.abs(x).max() * .9
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(M.SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", br, str(OUT / f"{n}.mp3")], input=x.astype(np.float32).tobytes(), check=True)
w("bang", M.bang(), 1.6)
for n, s in {"lantern": 1.6, "bulb": 1.2, "bottle": 1.6, "sign": .8, "crack": 2.4, "paper": 1.6, "nail": 2.2, "stone_row": 2.4, "freeze": 2.0, "spotlight": 1.2, "applause": 3.4, "focus": 2.0, "enter": .7, "batteries": 3.5, "batteries_off": 2.6, "fill": 2.5, "cube": 1.8, "glass_plane": 3.0, "probe": 3.0, "pencil": 2.5, "exhaust": 3.0}.items():
    x = M.load(M.ROOT / f"work/sfx/{n}.mp3"); a = max(0, int((M.anchor(n)["start"] - .01) * M.SR)); w(n, x[a:], s)
print(round(sum(f.stat().st_size for f in OUT.iterdir()) / 1e6, 2), "MB", len(list(OUT.iterdir())), "ljud")
