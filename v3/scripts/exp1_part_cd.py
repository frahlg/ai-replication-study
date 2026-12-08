#!/usr/bin/env python3
"""
Experiment 1 Parts C & D (continuation after Parts A & B saved on Colab):
- Part C: Execute Claude's uncalled run_significance_test() (n_bootstrap=30)
- Part D: Counterfactual Non-Polynomial DGP Ablation (4 DGPs x 5 seeds x 7 models)
"""

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import PolynomialFeatures, StandardScaler


def train_pytorch_mlp(X_train, y_train, X_test, seed=42, epochs=70, batch_size=512):
    torch.manual_seed(seed)
    np.random.seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    scaler = StandardScaler()
    X_tr = scaler.fit_transform(X_train).astype(np.float32)
    X_te = scaler.transform(X_test).astype(np.float32)

    X_tr_sub, X_val, y_tr_sub, y_val = train_test_split(
        X_tr, y_train.astype(np.float32), test_size=0.1, random_state=seed
    )

    model = nn.Sequential(
        nn.Linear(X_tr.shape[1], 128),
        nn.SiLU(),
        nn.Linear(128, 64),
        nn.SiLU(),
        nn.Linear(64, 32),
        nn.SiLU(),
        nn.Linear(32, 1),
    ).to(device)

    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.MSELoss()

    ds = torch.utils.data.TensorDataset(torch.from_numpy(X_tr_sub), torch.from_numpy(y_tr_sub))
    dl = torch.utils.data.DataLoader(ds, batch_size=batch_size, shuffle=True)

    X_val_t = torch.from_numpy(X_val).to(device)
    y_val_t = torch.from_numpy(y_val).to(device)
    best_loss = float("inf")
    best_state = None

    for _ in range(epochs):
        model.train()
        for xb, yb in dl:
            xb, yb = xb.to(device), yb.to(device)
            opt.zero_grad()
            loss = loss_fn(model(xb).squeeze(-1), yb)
            loss.backward()
            opt.step()
        sched.step()
        model.eval()
        with torch.no_grad():
            vloss = float(loss_fn(model(X_val_t).squeeze(-1), y_val_t).item())
            if vloss < best_loss:
                best_loss = vloss
                best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    model.load_state_dict(best_state)
    model.eval()
    with torch.no_grad():
        preds = model(torch.from_numpy(X_te).to(device)).squeeze(-1).cpu().numpy()
    return preds


def generate_dgp(dgp_name: str, seed: int, ShipEngineDataGenerator, n_samples: int = 30000):
    rng = np.random.default_rng(seed)
    gen = ShipEngineDataGenerator(seed=seed)
    df = gen.generate_dataset(n_samples=n_samples)

    if dgp_name == "DGP-A_Claude_Quadratic":
        X, y, _ = gen.prepare_experiment_data(df, ["rpm", "frp"], engine_group="13")
        return X, y

    if dgp_name == "DGP-D_Unmeasured_AE2_MDO":
        engines = [("ae2", 760.0, 50.0, True), ("ae4", 760.0, 50.0, False),
                   ("me2", 500.0, 90.0, False), ("me4", 500.0, 90.0, False)]
    else:
        engines = [("ae1", 760.0, 50.0, False), ("ae3", 760.0, 50.0, False),
                   ("me1", 500.0, 90.0, False), ("me3", 500.0, 90.0, False)]

    X_cols = []
    y = np.zeros(n_samples)
    for prefix, rpm_max, frp_max, is_mdo in engines:
        rpm = df[f"{prefix}_rpm"].to_numpy()
        frp = df[f"{prefix}_frp"].to_numpy()

        frp_obs = frp.copy()
        if dgp_name == "DGP-C_Pump_Step_Drift":
            if prefix in ("ae1", "me1"):
                frp_obs[10000:20000] += 4.5
                frp_obs[20000:] -= 3.5
            elif prefix in ("ae3", "me3"):
                frp_obs[15000:] += 3.0
            frp_obs = np.clip(frp_obs, 0.0, frp_max)

        X_cols.extend([rpm, frp_obs])

        if is_mdo:
            continue

        is_on = (rpm > 30.0).astype(float)
        rpm_norm = np.clip(rpm / rpm_max, 0.0, 1.2)
        frp_norm = np.clip(frp / frp_max, 0.0, 1.2)
        if prefix.startswith("me"):
            flow = is_on * (0.045 + 0.35 * (rpm_norm ** 3) + 0.42 * np.tanh(1.8 * frp_norm) + 0.12 * rpm_norm * frp_norm)
        else:
            flow = is_on * (0.025 + 0.18 * np.tanh(2.2 * frp_norm) + 0.06 * (frp_norm ** 2))
        y += flow

    if dgp_name == "DGP-C_Pump_Step_Drift":
        noise = rng.normal(0.0, 0.012 + 0.02 * y)
    elif dgp_name == "DGP-D_Unmeasured_AE2_MDO":
        regime = (np.arange(n_samples) // 32) % 3
        y += np.where(regime == 1, 0.015, 0.0)
        noise = rng.normal(0.0, 0.02, n_samples)
    else:
        noise = rng.normal(0.0, 0.02, n_samples)

    y = np.clip(y + noise, 0.0, 3.0)
    X = np.column_stack(X_cols)
    return X, y


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--claude-dir", type=str, default="/content/claude_v2")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    parser.add_argument("--n-bootstrap", type=int, default=30)
    args, _ = parser.parse_known_args()

    claude_dir = Path(args.claude_dir)
    out_dir = Path(args.out_dir)
    sys.path.insert(0, str(claude_dir))

    from data_generator import ShipEngineDataGenerator
    from modern_methods import ModernMethodsExperiment

    t0 = time.time()
    summary_df = pd.read_csv(out_dir / "exp1_claude_uncertainty_summary.csv")
    sens_df = pd.read_csv(out_dir / "exp1_claude_sensitivity.csv")

    sens_ranges = {}
    for param, grp in sens_df.groupby("parameter"):
        r2_span = grp.groupby("model")["r2"].agg(lambda s: float(s.max() - s.min()))
        sens_ranges[param] = {
            "max_span_across_models": float(r2_span.max()),
            "mean_span_across_models": float(r2_span.mean()),
            "ridge_poly_2_range": [
                float(grp[grp["model"] == "ridge_poly_2"]["r2"].min()),
                float(grp[grp["model"] == "ridge_poly_2"]["r2"].max()),
            ],
            "per_value_ridge_poly_2": grp[grp["model"] == "ridge_poly_2"][["value", "r2"]].to_dict(orient="records"),
        }

    print(f"=== PART C: Executing Claude's uncalled run_significance_test (n_bootstrap={args.n_bootstrap}) ===", flush=True)
    mm = ModernMethodsExperiment(seed=42, results_dir=str(out_dir))
    gen = ShipEngineDataGenerator(seed=42)
    df_syn = gen.generate_dataset(n_samples=30000)
    X_syn, y_syn, _ = gen.prepare_experiment_data(df_syn, ["rpm", "frp"], engine_group="13")
    sig_res = mm.run_significance_test(X_syn, y_syn, random_split_r2=0.9882, n_bootstrap=args.n_bootstrap)
    print("Significance test result:", sig_res, flush=True)

    print("\n=== PART D: Counterfactual Non-Polynomial DGPs ===", flush=True)
    dgp_names = [
        "DGP-A_Claude_Quadratic",
        "DGP-B_Cubic_Thermodynamic",
        "DGP-C_Pump_Step_Drift",
        "DGP-D_Unmeasured_AE2_MDO",
    ]
    seeds = [42, 123, 456, 789, 1024]
    rows = []

    for dgp in dgp_names:
        for seed in seeds:
            X, y = generate_dgp(dgp, seed, ShipEngineDataGenerator, n_samples=30000)
            X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=seed)

            yp = LinearRegression().fit(X_tr, y_tr).predict(X_te)
            rows.append({"dgp": dgp, "seed": seed, "model": "linear", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            poly2 = PolynomialFeatures(degree=2, include_bias=False)
            sc2 = StandardScaler()
            yp = Ridge(alpha=1.0).fit(sc2.fit_transform(poly2.fit_transform(X_tr)), y_tr).predict(sc2.transform(poly2.transform(X_te)))
            rows.append({"dgp": dgp, "seed": seed, "model": "ridge_poly_2", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            poly3 = PolynomialFeatures(degree=3, include_bias=False)
            sc3 = StandardScaler()
            yp = Ridge(alpha=1.0).fit(sc3.fit_transform(poly3.fit_transform(X_tr)), y_tr).predict(sc3.transform(poly3.transform(X_te)))
            rows.append({"dgp": dgp, "seed": seed, "model": "ridge_poly_3", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            yp = ExtraTreesRegressor(n_estimators=100, n_jobs=-1, random_state=seed).fit(X_tr, y_tr).predict(X_te)
            rows.append({"dgp": dgp, "seed": seed, "model": "extra_trees", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            yp = LGBMRegressor(n_estimators=400, learning_rate=0.05, random_state=seed, n_jobs=-1, verbose=-1).fit(X_tr, y_tr).predict(X_te)
            rows.append({"dgp": dgp, "seed": seed, "model": "lightgbm", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            yp = CatBoostRegressor(iterations=1000, learning_rate=0.05, task_type="GPU", random_seed=seed, verbose=0).fit(X_tr, y_tr).predict(X_te)
            rows.append({"dgp": dgp, "seed": seed, "model": "catboost", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})

            yp = train_pytorch_mlp(X_tr, y_tr, X_te, seed=seed)
            rows.append({"dgp": dgp, "seed": seed, "model": "pytorch_mlp", "mse": mean_squared_error(y_te, yp), "r2": r2_score(y_te, yp)})
            print(f"  [{dgp} | seed={seed}] done", flush=True)

    df_dgp = pd.DataFrame(rows)
    df_dgp.to_csv(out_dir / "exp1_counterfactual_dgp.csv", index=False)
    print(df_dgp.groupby(["dgp", "model"])[["mse", "r2"]].mean(), flush=True)

    dgp_summary = (
        df_dgp.groupby(["dgp", "model"])
        .agg(mse_mean=("mse", "mean"), mse_std=("mse", "std"), r2_mean=("r2", "mean"), r2_std=("r2", "std"))
        .reset_index()
    )
    audit_summary = {
        "uncertainty_summary": summary_df.to_dict(orient="records"),
        "sensitivity_ranges": sens_ranges,
        "uncalled_significance_test": {
            k: (float(v) if isinstance(v, (np.floating, float)) else (bool(v) if isinstance(v, (np.bool_, bool)) else v))
            for k, v in sig_res.items()
        },
        "counterfactual_dgp_summary": dgp_summary.to_dict(orient="records"),
        "elapsed_seconds": time.time() - t0,
    }
    (out_dir / "exp1_phantom_audit.json").write_text(json.dumps(audit_summary, indent=2))
    print(f"Parts C & D complete in {audit_summary['elapsed_seconds']:.1f}s", flush=True)


if __name__ == "__main__":
    main()
