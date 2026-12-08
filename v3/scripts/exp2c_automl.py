#!/usr/bin/env python3
"""
Experiment 2C: True AutoML Baselines (AutoGluon-Tabular + TPOT) on Real M/S Birka Data
Runs inside isolated uv virtual environments on the Colab VM so main environment
packages (PyTorch/CUDA/LightGBM/CatBoost) are never downgraded.
"""

import argparse
import json
import os
import subprocess
import time
from pathlib import Path


AG_WORKER = r'''
import json, shutil, time, sys
from pathlib import Path
import numpy as np
import pandas as pd
import torch
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from autogluon.tabular import TabularPredictor

data_path, out_dir = sys.argv[1], Path(sys.argv[2])
df = pd.read_parquet(data_path).sort_values("timestamp").reset_index(drop=True)
n_gpus = 1 if torch.cuda.is_available() else 0
print(f"[AutoGluon] CUDA available={torch.cuda.is_available()}, n_gpus={n_gpus}", flush=True)

def get_cols(line, fset):
    aes, mes = (["ae1", "ae3"], ["me1", "me3"]) if line == "13" else (["ae2", "ae4"], ["me2", "me4"])
    engs = aes + mes
    f1 = [f"{e}_{v}" for v in ["rpm", "frp"] for e in engs]
    if fset == "F1_rpm_frp": return f1
    f2 = f1 + [f"{e}_exh_t" for e in engs]
    if fset == "F2_ecos_3var": return f2
    return f2 + [f"{e}_tc_rpm" for e in mes] + [f"{e}_pca" for e in aes]

rows = []
leaderboards = {}

for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
    for fset in ["F1_rpm_frp", "F2_ecos_3var", "F3_ecos_4var_proxy"]:
        cols = get_cols(line, fset)
        for split_mode in ["Random_75_25", "Chrono_80_20"]:
            sub = df[cols + [target]].copy()
            if split_mode == "Random_75_25":
                tr_df, te_df = train_test_split(sub, train_size=0.75, test_size=0.25, random_state=42)
            else:
                cut = int(0.80 * len(sub))
                tr_df, te_df = sub.iloc[:cut].copy(), sub.iloc[cut:].copy()

            t0 = time.time()
            ag_path = f"/tmp/ag_{line}_{fset}_{split_mode}"
            shutil.rmtree(ag_path, ignore_errors=True)
            pred = TabularPredictor(label=target, problem_type="regression", eval_metric="mean_squared_error", path=ag_path, verbosity=0)
            pred.fit(tr_df, presets="high_quality", dynamic_stacking=False, time_limit=60, num_gpus=n_gpus)
            tt = time.time() - t0
            yp = pred.predict(te_df.drop(columns=[target])).to_numpy()
            yt = te_df[target].to_numpy()
            mse = float(mean_squared_error(yt, yp))
            lb = pred.leaderboard(te_df, silent=True)
            key = f"line{line}_{fset}_{split_mode}"
            leaderboards[key] = lb.head(10)[["model", "score_test", "score_val", "fit_time"]].to_dict(orient="records")
            rows.append({
                "tool": "autogluon",
                "fuel_line": line,
                "feature_set": fset,
                "split_mode": split_mode,
                "mse": mse,
                "rmse": float(np.sqrt(mse)),
                "mae": float(mean_absolute_error(yt, yp)),
                "r2": float(r2_score(yt, yp)),
                "train_time": float(tt),
                "best_detail": str(pred.model_best),
            })
            shutil.rmtree(ag_path, ignore_errors=True)
            pd.DataFrame(rows).to_csv(out_dir / "exp2_autogluon_results.csv", index=False)
            (out_dir / "exp2_autogluon_leaderboards.json").write_text(json.dumps(leaderboards, indent=2))
            print(f"[AutoGluon] {key}: MSE={mse:.6f}, R2={rows[-1]['r2']:.5f}, best={pred.model_best}", flush=True)
'''


TPOT_WORKER = r'''
import inspect, time, sys
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from tpot import TPOTRegressor

data_path, out_dir = sys.argv[1], Path(sys.argv[2])
df = pd.read_parquet(data_path).sort_values("timestamp").reset_index(drop=True)

def get_cols(line, fset):
    aes, mes = (["ae1", "ae3"], ["me1", "me3"]) if line == "13" else (["ae2", "ae4"], ["me2", "me4"])
    engs = aes + mes
    f1 = [f"{e}_{v}" for v in ["rpm", "frp"] for e in engs]
    if fset == "F1_rpm_frp": return f1
    return f1 + [f"{e}_exh_t" for e in engs]

sig = inspect.signature(TPOTRegressor.__init__).parameters
print("TPOTRegressor params:", list(sig.keys()), flush=True)

rows = []
for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
    for fset in ["F1_rpm_frp", "F2_ecos_3var"]:
        cols = get_cols(line, fset)
        X = df[cols].to_numpy()
        y = df[target].to_numpy()
        X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=42)

        kwargs = {"random_state": 42, "n_jobs": 1}
        if "generations" in sig:
            kwargs["generations"] = 5
            kwargs["population_size"] = 25
            kwargs["max_time_mins"] = 2
            if "verbosity" in sig: kwargs["verbosity"] = 1
        else:
            # TPOT v1.x API
            if "max_time_mins" in sig: kwargs["max_time_mins"] = 2
            if "population_size" in sig: kwargs["population_size"] = 20
            if "generations" in sig: kwargs["generations"] = 5
            if "verbose" in sig: kwargs["verbose"] = 1

        t0 = time.time()
        tpot = TPOTRegressor(**kwargs)
        tpot.fit(X_tr, y_tr)
        tt = time.time() - t0
        yp = tpot.predict(X_te)
        mse = float(mean_squared_error(y_te, yp))
        best_pipe = str(getattr(tpot, "fitted_pipeline_", getattr(tpot, "best_pipeline_", "unknown")))
        rows.append({
            "tool": "tpot",
            "fuel_line": line,
            "feature_set": fset,
            "split_mode": "Random_75_25",
            "mse": mse,
            "rmse": float(np.sqrt(mse)),
            "mae": float(mean_absolute_error(y_te, yp)),
            "r2": float(r2_score(y_te, yp)),
            "train_time": float(tt),
            "best_detail": best_pipe[:300],
        })
        pd.DataFrame(rows).to_csv(out_dir / "exp2_tpot_results.csv", index=False)
        print(f"[TPOT] line{line}_{fset}: MSE={mse:.6f}, R2={rows[-1]['r2']:.5f}, time={tt:.1f}s", flush=True)
'''


def run_cmd(cmd):
    print("+", " ".join(cmd), flush=True)
    env = {**os.environ, "MPLBACKEND": "Agg"}
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1, env=env)
    tail = []
    assert proc.stdout is not None
    for line in proc.stdout:
        line_s = line.rstrip("\n")
        tail.append(line_s)
        if len(tail) > 80:
            tail.pop(0)
        if any(k in line_s for k in ["[AutoGluon]", "[TPOT]", "TPOTRegressor", "WARNING", "Error", "Exception", "Installed", "Resolved", "Built"]):
            print(line_s, flush=True)
    rc = proc.wait()
    if rc != 0:
        print("\n".join(tail[-40:]), flush=True)
        raise RuntimeError(f"Command failed ({rc}): {' '.join(cmd)}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    errors = {}

    # 1. AutoGluon in isolated Python 3.11 venv (with lightgbm, catboost, xgboost, torch)
    ag_venv = Path("/content/venv_ag")
    try:
        if not ag_venv.exists():
            run_cmd(["uv", "venv", "--python", "3.11", str(ag_venv)])
        run_cmd([
            "uv", "pip", "install", "--python", str(ag_venv / "bin/python"),
            "autogluon.tabular[lightgbm,catboost,xgboost]", "torch", "pyarrow", "scikit-learn"
        ])
        ag_script = Path("/tmp/ag_worker.py")
        ag_script.write_text(AG_WORKER)
        run_cmd([str(ag_venv / "bin/python"), str(ag_script), args.data_path, str(out_dir)])
    except Exception as e:
        errors["autogluon"] = str(e)
        print(f"[WARN] AutoGluon error: {e}", flush=True)

    # 2. TPOT in isolated Python 3.11 venv
    tpot_venv = Path("/content/venv_tpot")
    try:
        if not tpot_venv.exists():
            run_cmd(["uv", "venv", "--python", "3.11", str(tpot_venv)])
            run_cmd([
                "uv", "pip", "install", "--python", str(tpot_venv / "bin/python"),
                "tpot", "scikit-learn", "pandas", "pyarrow", "xgboost", "lightgbm"
            ])
        tpot_script = Path("/tmp/tpot_worker.py")
        tpot_script.write_text(TPOT_WORKER)
        run_cmd([str(tpot_venv / "bin/python"), str(tpot_script), args.data_path, str(out_dir)])
    except Exception as e:
        errors["tpot"] = str(e)
        print(f"[WARN] TPOT error: {e}", flush=True)

    # Merge into exp2_automl_results.csv
    import pandas as pd
    dfs = []
    for fn in ["exp2_autogluon_results.csv", "exp2_tpot_results.csv"]:
        p = out_dir / fn
        if p.exists():
            dfs.append(pd.read_csv(p))
    if dfs:
        pd.concat(dfs, ignore_index=True).to_csv(out_dir / "exp2_automl_results.csv", index=False)
    if errors:
        (out_dir / "exp2_automl_errors.json").write_text(json.dumps(errors, indent=2))
        if not dfs:
            raise RuntimeError(f"Both AutoML runners failed: {errors}")

    print(f"AutoML suite complete in {time.time() - t0:.1f}s (errors={list(errors.keys())})", flush=True)


if __name__ == "__main__":
    main()
