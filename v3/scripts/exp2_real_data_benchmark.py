#!/usr/bin/env python3
"""
Experiment 2: True Empirical Replication & Multi-Era Model Benchmark on Real M/S Birka Stockholm Data
- Part A: 14 Exact ECOS 2018 Feature Subsets (7 subsets x 2 fuel lines, seed=42)
- Part B: Multi-Era Model Benchmark (14 models x 4 feature sets x 2 fuel lines x 5 seeds) on T4 GPU
- Part C: Clean-Physics Check (filtering 37 sensor-glitch rows)
"""

import argparse
import itertools
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from catboost import CatBoostRegressor
from lightgbm import LGBMRegressor
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from xgboost import XGBRegressor


class PyTorchMLP(nn.Module):
    def __init__(self, in_dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, 256),
            nn.BatchNorm1d(256),
            nn.SiLU(),
            nn.Linear(256, 128),
            nn.BatchNorm1d(128),
            nn.SiLU(),
            nn.Linear(128, 64),
            nn.BatchNorm1d(64),
            nn.SiLU(),
            nn.Linear(64, 1),
        )

    def forward(self, x):
        return self.net(x).squeeze(-1)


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
    """Gorishniy et al. (2021) Tabular ResNet."""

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


class FTTransformer(nn.Module):
    """Feature Tokenizer + Transformer (Gorishniy et al. 2021) for tabular regression."""

    def __init__(self, n_features: int, d_token: int = 32, n_heads: int = 4, n_layers: int = 2, dropout: float = 0.1):
        super().__init__()
        self.weight = nn.Parameter(torch.randn(n_features, d_token) * 0.02)
        self.bias = nn.Parameter(torch.zeros(n_features, d_token))
        self.cls_token = nn.Parameter(torch.randn(1, 1, d_token) * 0.02)
        enc_layer = nn.TransformerEncoderLayer(
            d_model=d_token,
            nhead=n_heads,
            dim_feedforward=d_token * 4,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(enc_layer, num_layers=n_layers)
        self.head = nn.Sequential(nn.LayerNorm(d_token), nn.SiLU(), nn.Linear(d_token, 1))

    def forward(self, x):
        # x: (B, F) -> tokens: (B, F, d_token)
        tokens = x.unsqueeze(-1) * self.weight.unsqueeze(0) + self.bias.unsqueeze(0)
        cls = self.cls_token.expand(x.size(0), -1, -1)
        seq = torch.cat([cls, tokens], dim=1)
        out = self.encoder(seq)
        return self.head(out[:, 0]).squeeze(-1)


def fit_pytorch_model(model_cls, X_tr, y_tr, X_te, seed=42, epochs=70, batch_size=512, lr=2e-3):
    torch.manual_seed(seed)
    np.random.seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    scaler = StandardScaler()
    X_tr_s = scaler.fit_transform(X_tr).astype(np.float32)
    X_te_s = scaler.transform(X_te).astype(np.float32)

    X_sub, X_val, y_sub, y_val = train_test_split(
        X_tr_s, y_tr.astype(np.float32), test_size=0.1, random_state=seed
    )

    model = model_cls(X_tr.shape[1]).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.MSELoss()

    ds = torch.utils.data.TensorDataset(torch.from_numpy(X_sub), torch.from_numpy(y_sub))
    dl = torch.utils.data.DataLoader(ds, batch_size=batch_size, shuffle=True)
    Xv = torch.from_numpy(X_val).to(device)
    yv = torch.from_numpy(y_val).to(device)

    best_loss = float("inf")
    best_state = None
    t0 = time.time()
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
    train_time = time.time() - t0
    model.load_state_dict(best_state)
    model.eval()
    with torch.no_grad():
        preds = []
        for i in range(0, len(X_te_s), 2048):
            preds.append(model(torch.from_numpy(X_te_s[i:i+2048]).to(device)).cpu().numpy())
    return np.concatenate(preds), train_time


def get_line_feature_sets(line: str) -> dict[str, list[str]]:
    if line == "13":
        aes, mes = ["ae1", "ae3"], ["me1", "me3"]
    else:
        aes, mes = ["ae2", "ae4"], ["me2", "me4"]
    engines = aes + mes

    f1 = [f"{e}_{v}" for v in ["rpm", "frp"] for e in engines]
    f2 = f1 + [f"{e}_exh_t" for e in engines]
    f3 = f2 + [f"{e}_tc_rpm" for e in mes] + [f"{e}_pca" for e in aes]
    f4 = (
        f3
        + [f"{e}_pca" for e in mes]
        + [f"{e}_tca" for e in engines]
        + [f"{e}_exh_atc" for e in engines]
        + [f"{e}_power_el" for e in aes]
        + ["ship_speed", "t_sea_water_imputed", "flag_t_sea_water_nan", "t_atm", "t_er", "p_boiler_1", "p_boiler_2"]
    )
    return {
        "F1_rpm_frp": f1,
        "F2_ecos_3var": f2,
        "F3_ecos_4var_proxy": f3,
        "F4_full_telemetry": f4,
    }


def eval_metrics(y_true, y_pred, train_time) -> dict:
    mse = float(mean_squared_error(y_true, y_pred))
    return {
        "mse": mse,
        "rmse": float(np.sqrt(mse)),
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "r2": float(r2_score(y_true, y_pred)),
        "r2_swapped": float(r2_score(y_pred, y_true)),
        "train_time": float(train_time),
    }


def run_part_a_ecos14(df: pd.DataFrame, out_dir: Path):
    print("\n=== PART A: 14 Exact ECOS 2018 Feature Subsets (seed=42) ===")
    base_feats = ["rpm", "frp", "exh_t"]
    subsets = []
    for r in range(1, 4):
        for comb in itertools.combinations(base_feats, r):
            subsets.append(list(comb))

    rows = []
    # Map (line, subset) -> ECOS 2018 test_no
    ecos_map = {
        ("13", ("rpm",)): 0,
        ("13", ("frp",)): 1,
        ("13", ("exh_t",)): 2,
        ("13", ("rpm", "frp")): 4,
        ("13", ("rpm", "exh_t")): 5,
        ("13", ("frp", "exh_t")): 7,
        ("13", ("rpm", "frp", "exh_t")): 10,
        ("24", ("rpm",)): 15,
        ("24", ("frp",)): 16,
        ("24", ("exh_t",)): 17,
        ("24", ("rpm", "frp")): 19,
        ("24", ("rpm", "exh_t")): 20,
        ("24", ("frp", "exh_t")): 22,
        ("24", ("rpm", "frp", "exh_t")): 25,
    }

    for line, engines, target in [
        ("13", ["ae1", "ae3", "me1", "me3"], "fo_booster_13"),
        ("24", ["ae2", "ae4", "me2", "me4"], "fo_booster_24"),
    ]:
        y = df[target].to_numpy()
        for sub in subsets:
            cols = [f"{e}_{v}" for v in sub for e in engines]
            X = df[cols].to_numpy()
            X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=42)
            test_no = ecos_map[(line, tuple(sub))]
            desc = "+".join(sub)

            models = {
                "linear": lambda: _fit_sk(LinearRegression(), X_tr, y_tr, X_te),
                "ridge_poly_2": lambda: _fit_poly(X_tr, y_tr, X_te, degree=2),
                "extra_trees": lambda: _fit_sk(ExtraTreesRegressor(n_estimators=200, n_jobs=-1, random_state=42), X_tr, y_tr, X_te),
                "lightgbm": lambda: _fit_sk(LGBMRegressor(n_estimators=1000, learning_rate=0.03, num_leaves=63, n_jobs=-1, random_state=42, verbose=-1), X_tr, y_tr, X_te),
                "catboost": lambda: _fit_sk(CatBoostRegressor(iterations=2000, learning_rate=0.05, depth=6, task_type="GPU", random_seed=42, verbose=0), X_tr, y_tr, X_te),
                "pytorch_tabresnet": lambda: fit_pytorch_model(lambda d: TabResNet(d, d=128, n_blocks=3), X_tr, y_tr, X_te, seed=42),
            }
            for mname, fn in models.items():
                yp, tt = fn()
                m = eval_metrics(y_te, yp, tt)
                rows.append({"test_no": test_no, "fuel_line": line, "features": desc, "n_features": len(cols), "model": mname, **m})
            print(f"  Test {test_no:2d} ({line} {desc:16s}): linear MSE={rows[-6]['mse']:.5f} (r2_swap={rows[-6]['r2_swapped']:.4f}), lgb MSE={rows[-3]['mse']:.5f}, cat MSE={rows[-2]['mse']:.5f}", flush=True)

    df_ecos = pd.DataFrame(rows)
    df_ecos.to_csv(out_dir / "exp2_ecos_14tests.csv", index=False)
    return df_ecos


def _fit_sk(est, X_tr, y_tr, X_te):
    t0 = time.time()
    est.fit(X_tr, y_tr)
    tt = time.time() - t0
    return est.predict(X_te), tt


def _fit_poly(X_tr, y_tr, X_te, degree=2):
    t0 = time.time()
    poly = PolynomialFeatures(degree=degree, include_bias=False)
    sc = StandardScaler()
    Xtrp = sc.fit_transform(poly.fit_transform(X_tr))
    Xtep = sc.transform(poly.transform(X_te))
    m = Ridge(alpha=1.0).fit(Xtrp, y_tr)
    tt = time.time() - t0
    return m.predict(Xtep), tt


def run_benchmark_suite(df: pd.DataFrame, feature_sets: dict, seeds: list[int], out_path: Path, include_all_eras: bool = True):
    rows = []
    for line, target in [("13", "fo_booster_13"), ("24", "fo_booster_24")]:
        fsets = feature_sets[line]
        y = df[target].to_numpy()
        for fset_name, cols in fsets.items():
            X = df[cols].to_numpy()
            for seed in seeds:
                X_tr, X_te, y_tr, y_te = train_test_split(X, y, train_size=0.75, test_size=0.25, random_state=seed)
                suite = [
                    ("linear", "1970s", lambda: _fit_sk(LinearRegression(), X_tr, y_tr, X_te)),
                    ("ridge", "1970s", lambda: _fit_sk(Ridge(alpha=1.0), X_tr, y_tr, X_te)),
                    ("ridge_poly_2", "1970s", lambda: _fit_poly(X_tr, y_tr, X_te, degree=2)),
                ]
                if fset_name in ("F1_rpm_frp", "F2_ecos_3var") and include_all_eras:
                    suite.append(("ridge_poly_3", "1970s", lambda: _fit_poly(X_tr, y_tr, X_te, degree=3)))

                if include_all_eras:
                    suite.extend([
                        ("random_forest", "2018", lambda: _fit_sk(RandomForestRegressor(n_estimators=100, n_jobs=-1, random_state=seed), X_tr, y_tr, X_te)),
                        ("extra_trees", "2018", lambda: _fit_sk(ExtraTreesRegressor(n_estimators=150, n_jobs=-1, random_state=seed), X_tr, y_tr, X_te)),
                        ("gradient_boosting", "2018", lambda: _fit_sk(GradientBoostingRegressor(n_estimators=100, max_depth=5, random_state=seed), X_tr, y_tr, X_te)),
                        ("xgboost", "2018", lambda: _fit_sk(XGBRegressor(n_estimators=600, max_depth=6, learning_rate=0.05, tree_method="hist", device="cuda", random_state=seed), X_tr, y_tr, X_te)),
                        ("hist_gradient_boosting", "modern", lambda: _fit_sk(HistGradientBoostingRegressor(max_iter=400, random_state=seed), X_tr, y_tr, X_te)),
                        ("lightgbm", "modern", lambda: _fit_sk(LGBMRegressor(n_estimators=800, learning_rate=0.03, num_leaves=63, n_jobs=-1, random_state=seed, verbose=-1), X_tr, y_tr, X_te)),
                        ("catboost", "modern", lambda: _fit_sk(CatBoostRegressor(iterations=1500, learning_rate=0.05, depth=6, task_type="GPU", random_seed=seed, verbose=0), X_tr, y_tr, X_te)),
                        ("pytorch_mlp", "gpu_dl", lambda: fit_pytorch_model(PyTorchMLP, X_tr, y_tr, X_te, seed=seed, epochs=60)),
                        ("pytorch_tabresnet", "gpu_dl", lambda: fit_pytorch_model(lambda d: TabResNet(d, d=128, n_blocks=3), X_tr, y_tr, X_te, seed=seed, epochs=60)),
                        ("pytorch_ft_transformer", "gpu_dl", lambda: fit_pytorch_model(lambda d: FTTransformer(d, d_token=32, n_heads=4, n_layers=2), X_tr, y_tr, X_te, seed=seed, epochs=50, lr=1e-3)),
                    ])
                else:
                    suite.extend([
                        ("extra_trees", "2018", lambda: _fit_sk(ExtraTreesRegressor(n_estimators=200, n_jobs=-1, random_state=seed), X_tr, y_tr, X_te)),
                        ("lightgbm", "modern", lambda: _fit_sk(LGBMRegressor(n_estimators=1000, learning_rate=0.03, num_leaves=63, n_jobs=-1, random_state=seed, verbose=-1), X_tr, y_tr, X_te)),
                        ("catboost", "modern", lambda: _fit_sk(CatBoostRegressor(iterations=2000, learning_rate=0.05, depth=6, task_type="GPU", random_seed=seed, verbose=0), X_tr, y_tr, X_te)),
                        ("pytorch_tabresnet", "gpu_dl", lambda: fit_pytorch_model(lambda d: TabResNet(d, d=128, n_blocks=3), X_tr, y_tr, X_te, seed=seed, epochs=70)),
                    ])

                for mname, era, fn in suite:
                    yp, tt = fn()
                    m = eval_metrics(y_te, yp, tt)
                    rows.append({
                        "fuel_line": line,
                        "feature_set": fset_name,
                        "n_features": len(cols),
                        "seed": seed,
                        "model": mname,
                        "era": era,
                        **m,
                    })
                print(f"  [Line {line} | {fset_name} | seed={seed}] completed {len(suite)} models", flush=True)

    res_df = pd.DataFrame(rows)
    res_df.to_csv(out_path, index=False)
    return res_df


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    t0 = time.time()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    df = pd.read_parquet(args.data_path)
    print(f"Loaded real Birka dataset: {df.shape}")

    run_part_a_ecos14(df, out_dir)

    seeds = [42, 123, 456, 789, 1024]
    fsets = {"13": get_line_feature_sets("13"), "24": get_line_feature_sets("24")}

    print("\n=== PART B: Multi-Era Real Benchmark (5 seeds x 4 feature sets x 2 lines) ===")
    res_df = run_benchmark_suite(df, fsets, seeds, out_dir / "exp2_real_benchmark_5seeds.csv", include_all_eras=True)
    print("\nMean MSE & R2 on F1 (rpm+frp) across 5 seeds:")
    print(res_df[res_df["feature_set"] == "F1_rpm_frp"].groupby(["fuel_line", "model"])[["mse", "r2"]].mean().sort_values(["fuel_line", "mse"]))

    print("\n=== PART C: Clean-Physics Check (filtering 37 sensor-glitch rows, F2) ===")
    df_clean = df[~df["flag_sensor_glitch"]].reset_index(drop=True)
    fsets_clean = {
        "13": {"F2_ecos_3var": fsets["13"]["F2_ecos_3var"]},
        "24": {"F2_ecos_3var": fsets["24"]["F2_ecos_3var"]},
    }
    run_benchmark_suite(df_clean, fsets_clean, seeds, out_dir / "exp2_clean_physics_check.csv", include_all_eras=False)

    print(f"\nExperiment 2 complete in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
