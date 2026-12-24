"""Kör om inlärningen för filmen: en modell som bara får se summan på två bränslemätare, och ska räkna ut vad varje motor drar.
Samma idé som artikel III. Sparar hur linjen ser ut efter varje försök, för 6 april 2014.

    uv run --no-project --with pandas --with pyarrow --with numpy python -I tools/train.py
"""
import json, os
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parent.parent
d = pd.read_parquet(Path(os.environ.get("REPO", ROOT.parent)) / "v3/data/birka_real_dataset.parquet"); d["timestamp"] = pd.to_datetime(d["timestamp"]); d = d.sort_values("timestamp").set_index("timestamp")
G = {"13": ["me1", "me3", "ae1", "ae3"], "24": ["me2", "me4", "ae2", "ae4"]}
cols = lambda e: d.reindex(columns=[f"{e}_rpm", f"{e}_frp", f"{e}_exh_t", f"{e}_tc_rpm" if e[0] == "m" else f"{e}_exh_atc"]).astype(float).ffill().fillna(0).to_numpy()
X = {e: cols(e) for g in G.values() for e in g}
S = {k: np.maximum(np.concatenate([X[e] for e in X if e.startswith(k)]).std(0), 1e-6) for k in ("me", "ae")}; M = {k: np.concatenate([X[e] for e in X if e.startswith(k)]).mean(0) for k in ("me", "ae")}
run = {e: (X[e][:, 0] > (100 if e[0] == "m" else 300)).astype(float) for e in X}
Z = {e: np.clip((X[e] - M[e[:2]]) / S[e[:2]], -4, 4) for e in X}
Y = {"13": d.fo_booster_13.fillna(0).to_numpy(), "24": d.fo_booster_24.fillna(0).to_numpy()}
ok = d[["fo_booster_13", "fo_booster_24"]].notna().all(axis=1).to_numpy() & (d.ship_speed.notna()).to_numpy()
day = (d.index >= "2014-04-06") & (d.index < "2014-04-07"); tr = np.flatnonzero(ok & ~day)   # dygnet vi visar är inte med i inlärningen
r = np.random.default_rng(7); H = 24
P = {k: [r.normal(0, .7, (4, H)), r.normal(0, .5, H), r.normal(0, .5, (H, H)), r.normal(0, .3, H), r.normal(0, .55, (H, 1)), np.array([-.2])] for k in ("me", "ae")}
def fwd(k, x):
    p = P[k]; a = np.tanh(x @ p[0] + p[1]); b = np.tanh(a @ p[2] + p[3]); z = (b @ p[4] + p[5])[:, 0]; return np.logaddexp(0, z), (x, a, b, z)
def back(k, c, g):
    x, a, b, z = c; p = P[k]; gz = (g / (1 + np.exp(-z)))[:, None]; g4 = b.T @ gz; g5 = gz.sum(0); gb = gz @ p[4].T * (1 - b * b); g2 = a.T @ gb; g3 = gb.sum(0); ga = gb @ p[2].T * (1 - a * a); return [x.T @ ga, ga.sum(0), g2, g3, g4, g5]
def pred(ix):
    out, per = {}, {}
    for m, es in G.items():
        s = 0
        for e in es: per[e] = fwd(e[:2], Z[e][ix])[0] * run[e][ix]; s = s + per[e]
        out[m] = s
    return out, per
m1 = {k: [np.zeros_like(x) for x in P[k]] for k in P}; m2 = {k: [np.zeros_like(x) for x in P[k]] for k in P}
di = np.flatnonzero(day); keep = [0, 1, 2, 4, 7, 12, 20, 35, 60, 100, 180, 320, 600, 1200, 2500, 6000]; stages = []; var = np.concatenate([Y[m][tr] for m in Y]).var()
for it in range(6001):
    if it in keep:
        o, per = pred(di); e = np.concatenate([o[m] - Y[m][di] for m in Y]); stages.append({"it": it, "p13": o["13"].round(3).tolist(), "p24": o["24"].round(3).tolist(), "rmse": round(float(np.sqrt((e ** 2).mean())), 4)})
    b = r.choice(tr, 512, replace=False); g = {k: [np.zeros_like(x) for x in P[k]] for k in P}
    for m, es in G.items():
        cs = [(e, *fwd(e[:2], Z[e][b])) for e in es]; err = sum(f * run[e][b] for e, f, _ in cs) - Y[m][b]
        for e, f, c in cs:
            for i, q in enumerate(back(e[:2], c, 2 * err * run[e][b] / len(b))): g[e[:2]][i] += q
    lr = 4e-3 * (1 if it < 3000 else .2)
    for k in P:
        for i in range(6):
            m1[k][i] = .9 * m1[k][i] + .1 * g[k][i]; m2[k][i] = .999 * m2[k][i] + .001 * g[k][i] ** 2; P[k][i] -= lr * m1[k][i] / (1 - .9 ** (it + 1)) / (np.sqrt(m2[k][i] / (1 - .999 ** (it + 1))) + 1e-8)
o, per = pred(tr); r2 = 1 - np.mean(np.concatenate([(o[m] - Y[m][tr]) ** 2 for m in Y])) / var; o, per = pred(di)
print("R2 på allt utom dygnet:", r2.round(4)); print([(s["it"], s["rmse"]) for s in stages]); print({e: per[e].max().round(3) for e in per}, {e: per[e].mean().round(3) for e in per})
out = {"start": "2014-04-06T00:00:00", "m13": Y["13"][di].round(3).tolist(), "m24": Y["24"][di].round(3).tolist(), "stages": stages, "engines": {e: per[e].round(3).tolist() for e in per}, "r2": round(float(r2), 4), "note": "m13/m24 = vad de två mätarna visade (m3/h). stages = modellens gissning efter it försök. engines = modellens bränsle per motor till sist."}
p = ROOT / "app/data/learn.json"; p.write_text(json.dumps(out, separators=(",", ":"))); print(p.stat().st_size // 1024, "kB")
