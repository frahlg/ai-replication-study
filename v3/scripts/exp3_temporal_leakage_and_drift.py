#!/usr/bin/env python3
"""
Experiment 3: Temporal Leakage & Concept Drift Shock on Real M/S Birka Stockholm Data
- 5 Validation Regimes: Random_75_25, Day_Blocked_5Fold, TimeSeriesSplit_5Fold,
  Leave_One_Month_Out (LOMO), Forward_Chaining_Monthly
- Monthly residual drift & December 2014 ECA sulfur transition diagnostics
- Daily 15-min volume sum vs 319-day mass flow meter ground truth verification
"""

import argparse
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
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, TimeSeriesSplit, train_test_split
from sklearn.preprocessing import PolynomialFeatures, StandardScaler


class TabResNetBlock(nn.Module):
    def __init__(self, d: int, dropout: float = 0.1):
        super().__init__()
        self.block = nn.Sequential(
            nn.BatchNorm1d(d),
            nn.SiLU(),
            nn.Dropout(dropout),
            nn.Linear(d, d),
            nn.BatchNorm1d(d),
            nn.SiLU(),
            nn.Dropout(dropout),
            nn.Linear(d, d),
        )

    def forward(self, x):
        return x + self.block(x)


class TabResNet(nn.Module):
    def __init__(self, in_dim: int, d: int = 128, n_blocks: int = 3, dropout: float = 0.1):
        super().__init__()
        self.in_proj = nn.Linear(in_dim, d)
        self.blocks = nn.ModuleList([TabResNetBlock(d, dropout) for _ in range(n_blocks)])
        self.head = nn.Sequential(nn.BatchNorm1d(d), nn.SiLU(), nn.Linear(d, 1))

    def forward(self, x):
        h = self.in_proj(x)
        for blk in self.blocks:
            h = blk(h)
        return self.head(h).squeeze(-1)


def fit_predict_model(model_name: str, X_tr, y_tr, X_te, seed: int = 42):
    if model_name == "linear":
        m = LinearRegression().fit(X_tr, y_tr)
        return m.predict(X_te)
    elif model_name == "ridge_poly_2":
        poly = PolynomialFeatures(degree=2, include_bias=False)
        sc = StandardScaler()
        Xtrp = sc.fit_transform(poly.fit_transform(X_tr))
        Xtep = sc.transform(poly.transform(X_te))
        return Ridge(alpha=1.0).fit(Xtrp, y_tr).predict(Xtep)
    elif model_name == "extra_trees":
        return ExtraTreesRegressor(n_estimators=120, n_jobs=-1, random_state=seed).fit(X_tr, y_tr).predict(X_te)
    elif model_name == "lightgbm":
        return LGBMRegressor(n_estimators=500, learning_rate=0.04, num_leaves=63, n_jobs=-1, random_state=seed, verbose=-1).fit(X_tr, y_tr).predict(X_te)
    elif model_name == "catboost":
        return CatBoostRegressor(iterations=1000, learning_rate=0.05, depth=6, task_type="GPU", random_seed=seed, verbose=0).fit(X_tr, y_tr).predict(X_te)
    elif model_name == "pytorch_tabresnet":
        torch.manual_seed(seed)
        np.random.seed(seed)
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        sc = StandardScaler()
        Xtrs = sc.fit_transform(X_tr).astype(np.float32)
        Xtes = sc.transform(X_te).astype(np.float32)
        Xsub, Xval, ysub, yval = train_test_split(Xtrs, y_tr.astype(np.float32), test_size=0.1, random_state=seed)
        model = TabResNet(X_tr.shape[1], d=128, n_blocks=3).to(device)
        opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
        epochs = 35
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
        loss_fn = nn.MSELoss()
        dl = torch.utils.data.DataLoader(
            torch.utils.data.TensorDataset(torch.from_numpy(Xsub), torch.from_numpy(ysub)),
            batch_size=1024,
            shuffle=True,
        )
        Xv, yv = torch.from_numpy(Xval).to(device), torch.from_numpy(yval).to(device)
        best_loss, best_state = float("inf"), None
        for _ in range(epochs):
            model.train()
            for xb, yb in dl:
                xb, yb = xb.to(device), yb.to(device)
                opt.zero_grad()
                loss = loss_fn(model(xb), yb)
                loss.backward()
                opt.step()
            sched.step()
            model.eval()
            with torch.no_grad():
                vl = float(loss_fn(model(Xv), yv).item())
                if vl < best_loss:
                    best_loss = vl
                    best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
        model.load_state_dict(best_state)
        model.eval()
        with torch.no_grad():
            preds = [model(torch.from_numpy(Xtes[i:i+2048]).to(device)).cpu().numpy() for i in range(0, len(Xtes), 2048)]
        return np.concatenate(preds)
    raise ValueError(model_name)


def get_feature_cols(line: str, fset: str) -> list[str]:
    aes, mes = (["ae1", "ae3"], ["me1", "me3"]) if line == "13" else (["ae2", "ae4"], ["me2", "me4"])
    engines = aes + mes
    f1 = [f"{e}_{v}" for v in ["rpm", "frp"] for e in engines]
    if fset == "F1_rpm_frp":
        return f1
    f2 = f1 + [f"{e}_exh_t" for e in engines]
    if fset == "F2_ecos_3var":
        return f2
    f3 = f2 + [f"{e}_tc_rpm" for e in mes] + [f"{e}_pca" for e in aes]
    if fset == "F3_ecos_4var_proxy":
        return f3
    raise ValueError(fset)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--daily-path", type=str, default="/content/v3_data/daily_mass_flow.csv")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    t0 = time.time()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    df = pd.read_parquet(args.data_path)
    df = df.sort_values("timestamp").reset_index(drop=True)
    months_sorted = sorted(df["month"].unique())
    print(f"Loaded dataset: {df.shape}, months={months_sorted}")

    models = ["linear", "ridge_poly_2", "extra_trees", "lightgbm", "catboost", "pytorch_tabresnet"]
    fsets = ["F1_rpm_frp", "F2_ecos_3var", "F3_ecos_4var_proxy"]

    regime_rows = []
    drift_rows = []

    for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
        y = df[target].to_numpy()
        dates = df["date"].to_numpy()
        months = df["month"].to_numpy()

        for fset in fsets:
            cols = get_feature_cols(line, fset)
            X = df[cols].to_numpy()
            print(f"\n=== Line {line} | {fset} ({len(cols)} cols) ===")

            for mname in models:
                # 1. Random 75/25 (5 seeds)
                r_mses, r_maes, r_r2s = [], [], []
                for s in [42, 123, 456, 789, 1024]:
                    X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=s)
                    yp = fit_predict_model(mname, X_tr, y_tr, X_te, seed=s)
                    r_mses.append(mean_squared_error(y_te, yp))
                    r_maes.append(mean_absolute_error(y_te, yp))
                    r_r2s.append(r2_score(y_te, yp))
                regime_rows.append({
                    "fuel_line": line, "feature_set": fset, "model": mname, "regime": "Random_75_25",
                    "mse_mean": float(np.mean(r_mses)), "mse_std": float(np.std(r_mses)),
                    "rmse_mean": float(np.sqrt(np.mean(r_mses))), "mae_mean": float(np.mean(r_maes)),
                    "r2_mean": float(np.mean(r_r2s)), "r2_std": float(np.std(r_r2s)),
                })

                # 2. Day-Blocked 5-Fold CV
                gkf = GroupKFold(n_splits=5)
                f_mses, f_maes, f_r2s = [], [], []
                for fold_idx, (tr, te) in enumerate(gkf.split(X, y, groups=dates)):
                    yp = fit_predict_model(mname, X[tr], y[tr], X[te], seed=42)
                    f_mses.append(mean_squared_error(y[te], yp))
                    f_maes.append(mean_absolute_error(y[te], yp))
                    f_r2s.append(r2_score(y[te], yp))
                regime_rows.append({
                    "fuel_line": line, "feature_set": fset, "model": mname, "regime": "Day_Blocked_5Fold",
                    "mse_mean": float(np.mean(f_mses)), "mse_std": float(np.std(f_mses)),
                    "rmse_mean": float(np.sqrt(np.mean(f_mses))), "mae_mean": float(np.mean(f_maes)),
                    "r2_mean": float(np.mean(f_r2s)), "r2_std": float(np.std(f_r2s)),
                })

                # 3. TimeSeriesSplit 5-Fold
                tscv = TimeSeriesSplit(n_splits=5)
                t_mses, t_maes, t_r2s = [], [], []
                for tr, te in tscv.split(X):
                    yp = fit_predict_model(mname, X[tr], y[tr], X[te], seed=42)
                    t_mses.append(mean_squared_error(y[te], yp))
                    t_maes.append(mean_absolute_error(y[te], yp))
                    t_r2s.append(r2_score(y[te], yp))
                regime_rows.append({
                    "fuel_line": line, "feature_set": fset, "model": mname, "regime": "TimeSeriesSplit_5Fold",
                    "mse_mean": float(np.mean(t_mses)), "mse_std": float(np.std(t_mses)),
                    "rmse_mean": float(np.sqrt(np.mean(t_mses))), "mae_mean": float(np.mean(t_maes)),
                    "r2_mean": float(np.mean(t_r2s)), "r2_std": float(np.std(t_r2s)),
                })

                # 4. Leave-One-Month-Out (11 months)
                l_mses, l_maes, l_r2s = [], [], []
                for m_str in months_sorted:
                    te_mask = months == m_str
                    tr_mask = ~te_mask
                    yp = fit_predict_model(mname, X[tr_mask], y[tr_mask], X[te_mask], seed=42)
                    mse_m = float(mean_squared_error(y[te_mask], yp))
                    mae_m = float(mean_absolute_error(y[te_mask], yp))
                    r2_m = float(r2_score(y[te_mask], yp))
                    bias_m = float(np.mean(yp - y[te_mask]))
                    l_mses.append(mse_m)
                    l_maes.append(mae_m)
                    l_r2s.append(r2_m)
                    drift_rows.append({
                        "fuel_line": line, "feature_set": fset, "model": mname,
                        "eval_type": "LOMO", "month": m_str, "n_test": int(te_mask.sum()),
                        "mse": mse_m, "rmse": float(np.sqrt(mse_m)), "mae": mae_m, "r2": r2_m, "bias": bias_m,
                        "actual_mean": float(y[te_mask].mean()), "pred_mean": float(yp.mean()),
                    })
                regime_rows.append({
                    "fuel_line": line, "feature_set": fset, "model": mname, "regime": "Leave_One_Month_Out",
                    "mse_mean": float(np.mean(l_mses)), "mse_std": float(np.std(l_mses)),
                    "rmse_mean": float(np.sqrt(np.mean(l_mses))), "mae_mean": float(np.mean(l_maes)),
                    "r2_mean": float(np.mean(l_r2s)), "r2_std": float(np.std(l_r2s)),
                })

                # 5. Forward Chaining Monthly (train on months 0..k-1, test on month k for k=2..10)
                fc_mses, fc_maes, fc_r2s = [], [], []
                for k in range(2, len(months_sorted)):
                    tr_months = set(months_sorted[:k])
                    te_month = months_sorted[k]
                    tr_mask = np.isin(months, list(tr_months))
                    te_mask = months == te_month
                    yp = fit_predict_model(mname, X[tr_mask], y[tr_mask], X[te_mask], seed=42)
                    mse_m = float(mean_squared_error(y[te_mask], yp))
                    mae_m = float(mean_absolute_error(y[te_mask], yp))
                    r2_m = float(r2_score(y[te_mask], yp))
                    bias_m = float(np.mean(yp - y[te_mask]))
                    fc_mses.append(mse_m)
                    fc_maes.append(mae_m)
                    fc_r2s.append(r2_m)
                    drift_rows.append({
                        "fuel_line": line, "feature_set": fset, "model": mname,
                        "eval_type": "Forward_Chaining", "month": te_month, "n_test": int(te_mask.sum()),
                        "mse": mse_m, "rmse": float(np.sqrt(mse_m)), "mae": mae_m, "r2": r2_m, "bias": bias_m,
                        "actual_mean": float(y[te_mask].mean()), "pred_mean": float(yp.mean()),
                    })
                regime_rows.append({
                    "fuel_line": line, "feature_set": fset, "model": mname, "regime": "Forward_Chaining_Monthly",
                    "mse_mean": float(np.mean(fc_mses)), "mse_std": float(np.std(fc_mses)),
                    "rmse_mean": float(np.sqrt(np.mean(fc_mses))), "mae_mean": float(np.mean(fc_maes)),
                    "r2_mean": float(np.mean(fc_r2s)), "r2_std": float(np.std(fc_r2s)),
                })
                print(f"  {mname:18s}: Rand MSE={np.mean(r_mses):.5f} | DayBlk={np.mean(f_mses):.5f} | TSCV={np.mean(t_mses):.5f} | LOMO={np.mean(l_mses):.5f} | Fwd={np.mean(fc_mses):.5f}", flush=True)

            # Checkpoint after each feature set
            reg_df_chk = pd.DataFrame(regime_rows)
            rand_ref_chk = reg_df_chk[reg_df_chk["regime"] == "Random_75_25"][["fuel_line", "feature_set", "model", "mse_mean"]].rename(columns={"mse_mean": "random_mse"})
            reg_df_chk = reg_df_chk.merge(rand_ref_chk, on=["fuel_line", "feature_set", "model"], how="left")
            reg_df_chk["mse_inflation_vs_random"] = reg_df_chk["mse_mean"] / reg_df_chk["random_mse"]
            reg_df_chk.to_csv(out_dir / "exp3_validation_regimes.csv", index=False)
            pd.DataFrame(drift_rows).to_csv(out_dir / "exp3_monthly_drift.csv", index=False)

    reg_df = pd.DataFrame(regime_rows)
    # Add leakage inflation factor vs Random_75_25
    rand_ref = reg_df[reg_df["regime"] == "Random_75_25"][["fuel_line", "feature_set", "model", "mse_mean"]].rename(
        columns={"mse_mean": "random_mse"}
    )
    reg_df = reg_df.merge(rand_ref, on=["fuel_line", "feature_set", "model"], how="left")
    reg_df["mse_inflation_vs_random"] = reg_df["mse_mean"] / reg_df["random_mse"]
    reg_df.to_csv(out_dir / "exp3_validation_regimes.csv", index=False)

    drift_df = pd.DataFrame(drift_rows)
    drift_df.to_csv(out_dir / "exp3_monthly_drift.csv", index=False)

    # Part B: Daily volume vs mass flow meter ground truth
    daily_path = Path(args.daily_path)
    if daily_path.exists():
        dm = pd.read_csv(daily_path)
        daily_vol = (
            df.groupby("date")
            .agg(
                vol_13_m3_day=("fo_booster_13", lambda s: float(s.sum() * 0.25)),
                vol_24_m3_day=("fo_booster_24", lambda s: float(s.sum() * 0.25)),
                n_samples=("fo_booster_13", "count"),
            )
            .reset_index()
        )
        daily_vol["month"] = daily_vol["date"].str.slice(0, 7)
        if len(dm) == len(daily_vol):
            for c in dm.columns:
                daily_vol[f"mat_{c}"] = dm[c].to_numpy()
        daily_vol.to_csv(out_dir / "exp3_daily_massflow_check.csv", index=False)
        print("Saved exp3_daily_massflow_check.csv")

    print(f"\nExperiment 3 complete in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
