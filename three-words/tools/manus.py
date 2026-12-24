"""Skriver det läsbara manuset, docs/MANUS.md, ur tidslinjen. Engelskan först.   python3 tools/manus.py"""
import json
from pathlib import Path
R = Path(__file__).resolve().parent.parent
tl = json.loads((R / "app/data/timeline.json").read_text()); ti = json.loads((R / "app/data/script.json").read_text())["title"]
m = lambda t: f"{int(t // 60)}:{int(t % 60):02d}"
o = [f"# {ti['en']} · {ti['sv']}: the script", "", f"Running time {m(tl['duration'])}. English is the main version, Swedish the second. Both are read by Fredrik's own voice clone.", "Speltid och tider är desamma på båda språken."]
for s in tl["scenes"]:
    o += ["", f"## {s['name']['en']} · {s['name']['sv']} ({m(s['start'])})", "", "| Time | English | Svenska |", "|---|---|---|"]
    o += [f"| {m(s['start'] + g['t0'])} | {g['en'] or '(silence)'} | {g['sv'] or '(tyst)'} |" for g in s["seg"].values()]
(R / "docs/MANUS.md").write_text("\n".join(o) + "\n"); print("docs/MANUS.md", len(o), "rader")
