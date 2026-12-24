"""Skapar app/data/*.json ur fartygets logg. Inget påhittat: allt är kvartsvärden ur filen, eller räknat på dem.

    uv run --no-project --with pandas --with pyarrow --with numpy python -I tools/data.py

Loggen och AI:ns generator ligger i ai-replication-study. Ligger den här mappen någon annanstans: sätt REPO till det repot.
"""
import base64, json, os, sys
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app/data"
REPO = Path(os.environ.get("REPO", ROOT.parent)); REAL = REPO / "v3/data/birka_real_dataset.parquet"
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def dump(name, o):
    p = OUT / f"{name}.json"; p.write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":"))); print(f"{name}.json {p.stat().st_size/1024:.0f} kB")

d = pd.read_parquet(REAL); d["timestamp"] = pd.to_datetime(d["timestamp"]); d = d.sort_values("timestamp").set_index("timestamp")
E = ["me1", "me2", "me3", "me4", "ae1", "ae2", "ae3", "ae4"]
d["fuel"] = d.fo_booster_13.fillna(0) + d.fo_booster_24.fillna(0)

# ---------- året: rader från kl 12 till kl 12, så att natten hamnar i mitten ----------
def grid(s, start, days, fill=np.nan):
    ix = pd.date_range(start, periods=days * 96, freq="15min"); return s.reindex(ix, fill_value=fill).to_numpy().reshape(days, 96)
start = pd.Timestamp("2014-01-31 12:00"); days = 320
sp = grid(d.ship_speed, start, days); fu = grid(d.fuel, start, days)
on = sum((grid(d[f"{e}_rpm"], start, days) > (100 if e[0] == "m" else 300)).astype(int) << i for i, e in enumerate(E))
has = ~np.isnan(sp)
u8 = lambda a, k: np.where(np.isnan(a), 255, np.clip(np.round(a * k), 0, 254)).astype(np.uint8)
fast = np.argwhere(np.nan_to_num(sp) >= 21.0)
hd = (pd.Timestamp("2014-04-06") - start).days
print("rader med värde", has.sum(), "≥21 knop", len(fast), "max", np.nanmax(sp).round(2), "bränsle max", np.nanmax(fu).round(2))
night = np.array([(np.nan_to_num(on[i, 48:72], nan=1) & 15 == 0).sum() >= 4 for i in range(days)]); print("nätter med minst en timme helt av (00-06):", night.sum())
dump("year", {"start": start.isoformat(), "days": days, "n": 96, "speedK": 10, "fuelK": 100, "speed": b64(u8(sp, 10)), "fuel": b64(u8(fu, 100)), "on": b64(on.astype(np.uint8)),
              "fast": fast.tolist(), "hero": [hd, 48], "hole": [(pd.Timestamp("2014-12-02") - start).days, 95],
              "note": "speed = värde/speedK knop, fuel = värde/fuelK m3/h, 255 saknas. Rad r, kvart q: tiden är start + r dygn + q*15 min. on: bit 0-3 huvudmotor 1-4, bit 4-7 hjälpmotor 1-4"})

# ---------- AI:ns påhittade år ----------
sys.path.insert(0, str(REPO / "experiments")); from data_generator import ShipEngineDataGenerator
ai = ShipEngineDataGenerator(seed=42).generate_dataset(n_samples=30000); ai.index = pd.to_datetime(ai.index)          # samma rader som AI:n räknade på i januari
print("AI-kolumner", list(ai.columns)[:40])
fc = ["fo_booster_13", "fo_booster_24"]
aif = ai[fc].sum(axis=1) if len(fc) > 1 else ai[fc[0]]; print("bränslekolumn", fc, aif.describe().round(3).to_dict())
ag = grid(aif, start, days); ah = pd.Series(aif.values, index=aif.index).groupby(aif.index.hour).mean(); rh = d.fuel.groupby(d.index.hour).mean()
print("AI per timme min/max", ah.min().round(3), ah.max().round(3), " verkligt", rh.min().round(3), rh.max().round(3))
dump("ai", {"start": start.isoformat(), "days": days, "n": 96, "fuelK": 60, "fuel": b64(u8(ag, 60)), "hourReal": rh.round(3).tolist(), "hourAI": ah.round(3).tolist()})

# ---------- dygnet 6 april 2014, med kvällen före och morgonen efter ----------
h = d.loc["2014-04-05 18:00":"2014-04-07 06:00"]
dump("hero", {"start": "2014-04-05T18:00:00", "i0": 24, "speed": h.ship_speed.round(2).tolist(), "fo13": h.fo_booster_13.round(3).tolist(), "fo24": h.fo_booster_24.round(3).tolist(),
              "rpm": {e: h[f"{e}_rpm"].fillna(0).round(0).astype(int).tolist() for e in E}, "power": {e: h[f"{e}_power_el"].fillna(0).round(0).astype(int).tolist() for e in E[4:]}})

# ---------- den omöjliga siffran ----------
c = [x for x in d.columns if x.startswith("ae1_exh_t")]; raw = [x for x in c if x.endswith("_raw")]; col = (raw or c)[0]
o = d.loc["2014-12-02 06:00":"2014-12-02 20:00"]; print("givare", col, o[col].min())
dump("hole", {"start": "2014-12-02T06:00:00", "t": [x.strftime("%H:%M") for x in o.index], "exh": o[col].round(1).tolist(), "rpm": o.ae1_rpm.round(0).tolist(), "column": col})

# ---------- energi och exergi på ett år (artikel VI, fig 17 och 18) ----------
dump("flows", {"unit": "GWh", "energy": {"fuel": 109, "me": 63, "ae": 41, "boiler": 5, "prop": 26, "el": 15, "reused": 15, "exhaust": 29, "cooling": 19, "other": 5},
               "exergy": {"fuel": 115, "exhaust": 8.5, "cooling": 5.5}, "leak": {"energy": 48, "exergy": 14}})
