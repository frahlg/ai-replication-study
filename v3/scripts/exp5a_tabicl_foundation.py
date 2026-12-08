#!/usr/bin/env python3
"""
Experiment 5A: Tabular Foundation Model (TabICL) for Ship Energy Modeling
- Benchmark 1: Full-scale comparison on F1/F2/F3 (Random 75/25 + Day-Blocked 5-Fold)
- Benchmark 2: Few-Shot Cold-Start Ship Onboarding Curve (1 day -> 3 months)
- Benchmark 3: Rapid In-Context Drift Adaptation on the Oct 3-18 AE3 HFO Switch
"""

import argparse
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from lightgbm import LGBMRegressor
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, train_test_split
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from tabicl import TabICLRegressor


class TabResNetBlock(nn.Module):
    def __init__(self, d: int, dropout: float = 0.1):
        super().__init__()
        self.block = nn.Sequential(
            nn.BatchNorm1d(d), nn.SiLU(), nn.Dropout(dropout), nn.Linear(d, d),
            nn.BatchNorm1d(d), nn.SiLU(), nn.Dropout(dropout), nn.Linear(d, d),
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


def fit_tabresnet(X_tr, y_tr, X_te, seed=42, epochs=45):
    torch.manual_seed(seed)
    np.random.seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    sc = StandardScaler()
    Xtrs = sc.fit_transform(X_tr).astype(np.float32)
    Xtes = sc.transform(X_te).astype(np.float32)
    if len(Xtrs) < 50:
        Xsub, Xval, ysub, yval = Xtrs, Xtrs, y_tr.astype(np.float32), y_tr.astype(np.float32)
    else:
        Xsub, Xval, ysub, yval = train_test_split(Xtrs, y_tr.astype(np.float32), test_size=0.15, random_state=seed)
    model = TabResNet(X_tr.shape[1], d=128, n_blocks=3).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.MSELoss()
    bs = min(512, max(16, len(Xsub)))
    dl = torch.utils.data.DataLoader(
        torch.utils.data.TensorDataset(torch.from_numpy(Xsub), torch.from_numpy(ysub)),
        batch_size=bs, shuffle=True, drop_last=(len(Xsub) > bs),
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


def get_cols(line: str, fset: str) -> list[str]:
    aes, mes = (["ae1", "ae3"], ["me1", "me3"]) if line == "13" else (["ae2", "ae4"], ["me2", "me4"])
    engs = aes + mes
    f1 = [f"{e}_{v}" for v in ["rpm", "frp"] for e in engs]
    if fset == "F1_rpm_frp":
        return f1
    f2 = f1 + [f"{e}_exh_t" for e in engs]
    if fset == "F2_ecos_3var":
        return f2
    return f2 + [f"{e}_tc_rpm" for e in mes] + [f"{e}_pca" for e in aes]


def fit_tabicl_pred(X_tr, y_tr, X_te, max_ctx=12000, seed=42):
    # Subsample context if larger than max_ctx for T4 memory/speed safety
    if len(X_tr) > max_ctx:
        rng = np.random.default_rng(seed)
        idx = rng.choice(len(X_tr), size=max_ctx, replace=False)
        X_ctx, y_ctx = X_tr[idx], y_tr[idx]
    else:
        X_ctx, y_ctx = X_tr, y_tr
    reg = TabICLRegressor(n_estimators=4, random_state=seed, verbose=False)
    t0 = time.time()
    reg.fit(X_ctx, y_ctx)
    yp = reg.predict(X_te)
    return yp, time.time() - t0


def metrics(yt, yp, tt):
    mse = float(mean_squared_error(yt, yp))
    return {
        "mse": mse,
        "rmse": float(np.sqrt(mse)),
        "mae": float(mean_absolute_error(yt, yp)),
        "r2": float(r2_score(yt, yp)),
        "time_s": float(tt),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    df = pd.read_parquet(args.data_path).sort_values("timestamp").reset_index(drop=True)
    t_start = time.time()

    # 1. Full-scale comparison (Random 75/25 seed=42 + Day-Blocked 5-Fold on F2 & F3)
    print("=== 5A-1: TabICL Full-Scale Comparison ===", flush=True)
    full_rows = []
    for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
        y = df[target].to_numpy()
        dates = df["date"].to_numpy()
        for fset in ["F1_rpm_frp", "F2_ecos_3var", "F3_ecos_4var_proxy"]:
            cols = get_cols(line, fset)
            X = df[cols].to_numpy()
            X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=42)
            yp, tt = fit_tabicl_pred(X_tr, y_tr, X_te, max_ctx=12000, seed=42)
            m = metrics(y_te, yp, tt)
            full_rows.append({"fuel_line": line, "feature_set": fset, "regime": "Random_75_25", "fold": 0, "model": "tabicl_v2", **m})
            print(f"  [TabICL Rand75/25 | Line {line} | {fset}] MSE={m['mse']:.6f}, R2={m['r2']:.5f}, time={tt:.1f}s", flush=True)

            if fset in ("F2_ecos_3var", "F3_ecos_4var_proxy"):
                gkf = GroupKFold(n_splits=5)
                for fold_idx, (tr, te) in enumerate(gkf.split(X, y, groups=dates)):
                    yp, tt = fit_tabicl_pred(X[tr], y[tr], X[te], max_ctx=12000, seed=42 + fold_idx)
                    m = metrics(y[te], yp, tt)
                    full_rows.append({"fuel_line": line, "feature_set": fset, "regime": "Day_Blocked_5Fold", "fold": fold_idx, "model": "tabicl_v2", **m})
                fold_mses = [r["mse"] for r in full_rows if r["fuel_line"] == line and r["feature_set"] == fset and r["regime"] == "Day_Blocked_5Fold"]
                print(f"  [TabICL DayBlocked 5F | Line {line} | {fset}] Mean MSE={np.mean(fold_mses):.6f}", flush=True)
    pd.DataFrame(full_rows).to_csv(out_dir / "exp5a_tabicl_full.csv", index=False)

    # 2. Few-Shot Cold-Start Ship Onboarding Curve
    print("\n=== 5A-2: Few-Shot Cold-Start Onboarding Curve ===", flush=True)
    eval_mask = (df["timestamp"] >= "2014-05-01") & (df["timestamp"] < "2014-10-01")
    n_shots = [96, 288, 672, 2880, 8000]  # 1d, 3d, 1w, 1mo, ~3mo
    fs_rows = []

    for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
        y = df[target].to_numpy()
        for fset in ["F2_ecos_3var", "F3_ecos_4var_proxy"]:
            cols = get_cols(line, fset)
            X = df[cols].to_numpy()
            X_te, y_te = X[eval_mask], y[eval_mask]

            for n_tr in n_shots:
                # Take first n_tr chronological samples starting Feb 1
                X_tr, y_tr = X[:n_tr], y[:n_tr]

                # Ridge + Poly(d=2)
                t0 = time.time()
                poly = PolynomialFeatures(degree=2, include_bias=False)
                sc = StandardScaler()
                Xtrp = sc.fit_transform(poly.fit_transform(X_tr))
                Xtep = sc.transform(poly.transform(X_te))
                yp = Ridge(alpha=10.0).fit(Xtrp, y_tr).predict(Xtep)
                fs_rows.append({"fuel_line": line, "feature_set": fset, "n_train": n_tr, "model": "ridge_poly_2", **metrics(y_te, yp, time.time() - t0)})

                # ExtraTrees
                t0 = time.time()
                yp = ExtraTreesRegressor(n_estimators=150, n_jobs=-1, random_state=42).fit(X_tr, y_tr).predict(X_te)
                fs_rows.append({"fuel_line": line, "feature_set": fset, "n_train": n_tr, "model": "extra_trees", **metrics(y_te, yp, time.time() - t0)})

                # LightGBM
                t0 = time.time()
                yp = LGBMRegressor(n_estimators=300, learning_rate=0.05, min_child_samples=max(5, min(20, n_tr // 10)), n_jobs=-1, random_state=42, verbose=-1).fit(X_tr, y_tr).predict(X_te)
                fs_rows.append({"fuel_line": line, "feature_set": fset, "n_train": n_tr, "model": "lightgbm", **metrics(y_te, yp, time.time() - t0)})

                # PyTorch TabResNet
                t0 = time.time()
                yp = fit_tabresnet(X_tr, y_tr, X_te, seed=42, epochs=45)
                fs_rows.append({"fuel_line": line, "feature_set": fset, "n_train": n_tr, "model": "pytorch_tabresnet", **metrics(y_te, yp, time.time() - t0)})

                # TabICL Foundation Model (Zero-tuning In-Context Learning!)
                yp, tt = fit_tabicl_pred(X_tr, y_tr, X_te, max_ctx=12000, seed=42)
                fs_rows.append({"fuel_line": line, "feature_set": fset, "n_train": n_tr, "model": "tabicl_v2", **metrics(y_te, yp, tt)})

                print(f"  [ColdStart Line {line} | {fset} | N={n_tr:4d}] TabICL={fs_rows[-1]['mse']:.5f}, TabRes={fs_rows[-2]['mse']:.5f}, LGB={fs_rows[-3]['mse']:.5f}, ET={fs_rows[-4]['mse']:.5f}, Poly2={fs_rows[-5]['mse']:.5f}", flush=True)
    pd.DataFrame(fs_rows).to_csv(out_dir / "exp5a_fewshot_coldstart.csv", index=False)

    # 3. In-Context Drift Adaptation on Oct 3-18, 2014 AE3 HFO Switch (Line 13)
    print("\n=== 5A-3: Oct 2014 AE3 HFO Switch In-Context Adaptation (Line 13) ===", flush=True)
    pre_oct = df["timestamp"] < "2014-10-01"
    oct_adapt_1d = (df["timestamp"] >= "2014-10-04") & (df["timestamp"] < "2014-10-05")  # 96 samples (1 day of new mode)
    oct_adapt_2d = (df["timestamp"] >= "2014-10-03") & (df["timestamp"] < "2014-10-05")  # 192 samples (2 days)
    oct_eval = (df["timestamp"] >= "2014-10-05") & (df["timestamp"] <= "2014-10-18")     # 14 days of AE3 on HFO

    adapt_rows = []
    for fset in ["F2_ecos_3var", "F3_ecos_4var_proxy"]:
        cols = get_cols("13", fset)
        X = df[cols].to_numpy()
        y = df["fo_booster_13"].to_numpy()
        X_te, y_te = X[oct_eval], y[oct_eval]

        for mode_name, adapt_mask in [("0d_ZeroShot", None), ("1d_96rows", oct_adapt_1d), ("2d_192rows", oct_adapt_2d)]:
            if adapt_mask is None:
                X_tr, y_tr = X[pre_oct], y[pre_oct]
                X_icl, y_icl = X_tr, y_tr
            else:
                X_tr = np.vstack([X[pre_oct], X[adapt_mask]])
                y_tr = np.concatenate([y[pre_oct], y[adapt_mask]])
                # For TabICL, combine 4000 stratified pre-Oct samples + repeated/weighted or full new-regime context
                rng = np.random.default_rng(42)
                sub_idx = rng.choice(pre_oct.sum(), size=4000, replace=False)
                # Repeat new regime context 5x so in-context attention recognizes the shift alongside baseline physics
                X_icl = np.vstack([X[pre_oct][sub_idx], np.tile(X[adapt_mask], (5, 1))])
                y_icl = np.concatenate([y[pre_oct][sub_idx], np.tile(y[adapt_mask], 5)])

            # Standard models (unweighted retrain)
            t0 = time.time()
            yp = ExtraTreesRegressor(n_estimators=150, n_jobs=-1, random_state=42).fit(X_tr, y_tr).predict(X_te)
            adapt_rows.append({"feature_set": fset, "adaptation": mode_name, "model": "extra_trees", **metrics(y_te, yp, time.time() - t0)})

            t0 = time.time()
            yp = LGBMRegressor(n_estimators=600, learning_rate=0.04, n_jobs=-1, random_state=42, verbose=-1).fit(X_tr, y_tr).predict(X_te)
            adapt_rows.append({"feature_set": fset, "adaptation": mode_name, "model": "lightgbm", **metrics(y_te, yp, time.time() - t0)})

            # Also weighted LightGBM giving 20x weight to recent adaptation days
            if adapt_mask is not None:
                w = np.ones(len(y_tr))
                w[-adapt_mask.sum():] = 25.0
                t0 = time.time()
                yp = LGBMRegressor(n_estimators=600, learning_rate=0.04, n_jobs=-1, random_state=42, verbose=-1).fit(X_tr, y_tr, sample_weight=w).predict(X_te)
                adapt_rows.append({"feature_set": fset, "adaptation": mode_name, "model": "lightgbm_weighted", **metrics(y_te, yp, time.time() - t0)})

            yp, tt = fit_tabicl_pred(X_icl, y_icl, X_te, max_ctx=8000, seed=42)
            adapt_rows.append({"feature_set": fset, "adaptation": mode_name, "model": "tabicl_v2", **metrics(y_te, yp, tt)})

            # Pure local-only (ONLY the 1d/2d adaptation samples!)
            if adapt_mask is not None:
                yp_loc, tt_loc = fit_tabicl_pred(X[adapt_mask], y[adapt_mask], X_te, max_ctx=8000, seed=42)
                adapt_rows.append({"feature_set": fset, "adaptation": mode_name, "model": "tabicl_v2_new_regime_only", **metrics(y_te, yp_loc, tt_loc)})

            print(f"  [OctAdapt {fset} | {mode_name}] " + ", ".join(f"{r['model']}={r['mse']:.5f}(R2={r['r2']:.3f})" for r in adapt_rows[-4:]), flush=True)

    pd.DataFrame(adapt_rows).to_csv(out_dir / "exp5a_oct2014_adaptation.csv", index=False)
    print(f"\nExp 5A complete in {time.time() - t_start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
