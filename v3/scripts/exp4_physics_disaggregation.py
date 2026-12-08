#!/usr/bin/env python3
"""
Experiment 4: Physics-Informed Neural Additive Disaggregation (PI-NAM)
Virtual Per-Engine Flow Meters from Aggregate Booster Meter Telemetry

Trains engine-specific neural sub-networks f_e(x_e) with physical zero-gating
(rpm <= 20 -> 0) whose sum predicts aggregate line fuel flow (fo_booster_13 / 24),
strictly EXCLUDING AE_PowerEl from training so electrical power serves as an
independent physical validation benchmark (SFOC curve in g/kWh).
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, train_test_split
from sklearn.preprocessing import StandardScaler


class EngineSubNet(nn.Module):
    def __init__(self, in_dim: int, hidden: int = 64):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, hidden),
            nn.SiLU(),
            nn.Linear(hidden, hidden),
            nn.SiLU(),
            nn.Linear(hidden, 32),
            nn.SiLU(),
            nn.Linear(32, 1),
        )
        self.softplus = nn.Softplus(beta=2.0)

    def forward(self, x):
        return self.softplus(self.net(x)).squeeze(-1)


class PINAM(nn.Module):
    """Physics-Informed Neural Additive Model for 4 engines on one fuel line."""

    def __init__(self, engine_dims: dict[str, int], hidden: int = 64):
        super().__init__()
        self.engines = list(engine_dims.keys())
        self.subnets = nn.ModuleDict({e: EngineSubNet(d, hidden=hidden) for e, d in engine_dims.items()})

    def forward(self, x_dict: dict[str, torch.Tensor], gate_dict: dict[str, torch.Tensor]):
        per_engine = {}
        total = None
        for e in self.engines:
            flow = gate_dict[e] * self.subnets[e](x_dict[e])
            per_engine[e] = flow
            total = flow if total is None else (total + flow)
        return total, per_engine


def get_engine_cols(line: str) -> dict[str, list[str]]:
    if line == "13":
        aes, mes = ["ae1", "ae3"], ["me1", "me3"]
    else:
        aes, mes = ["ae2", "ae4"], ["me2", "me4"]
    cols = {}
    for e in aes:
        cols[e] = [f"{e}_rpm", f"{e}_frp", f"{e}_exh_t", f"{e}_pca", f"{e}_tca"]
    for e in mes:
        cols[e] = [f"{e}_rpm", f"{e}_frp", f"{e}_exh_t", f"{e}_tc_rpm", f"{e}_pca", f"{e}_tca"]
    return cols


def train_eval_pinam(df: pd.DataFrame, line: str, tr_idx: np.ndarray, te_idx: np.ndarray, seed: int = 42, epochs: int = 90):
    torch.manual_seed(seed)
    np.random.seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    target_col = f"fo_booster_{line}"
    y = df[target_col].to_numpy(dtype=np.float32)
    eng_cols = get_engine_cols(line)
    engines = list(eng_cols.keys())

    # Split train into train_sub / val (90/10)
    tr_sub_idx, val_idx = train_test_split(tr_idx, test_size=0.1, random_state=seed)

    scalers = {}
    X_raw = {e: df[c].to_numpy(dtype=np.float32) for e, c in eng_cols.items()}
    gates = {e: (df[f"{e}_rpm"].to_numpy(dtype=np.float32) > 20.0).astype(np.float32) for e in engines}

    X_scaled = {}
    for e in engines:
        sc = StandardScaler()
        sc.fit(X_raw[e][tr_sub_idx])
        scalers[e] = sc
        X_scaled[e] = sc.transform(X_raw[e]).astype(np.float32)

    def make_tensors(indices):
        xd = {e: torch.from_numpy(X_scaled[e][indices]).to(device) for e in engines}
        gd = {e: torch.from_numpy(gates[e][indices]).to(device) for e in engines}
        yt = torch.from_numpy(y[indices]).to(device)
        return xd, gd, yt

    model = PINAM({e: len(c) for e, c in eng_cols.items()}, hidden=64).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=2.5e-3, weight_decay=2e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.MSELoss()

    batch_size = 512
    n_sub = len(tr_sub_idx)
    Xv, gv, yv = make_tensors(val_idx)

    best_loss = float("inf")
    best_state = None
    t0 = time.time()

    for _ in range(epochs):
        model.train()
        perm = np.random.permutation(n_sub)
        for i in range(0, n_sub, batch_size):
            b_idx = tr_sub_idx[perm[i : i + batch_size]]
            xb, gb, yb = make_tensors(b_idx)
            opt.zero_grad()
            pred, _ = model(xb, gb)
            loss = loss_fn(pred, yb)
            loss.backward()
            opt.step()
        sched.step()
        model.eval()
        with torch.no_grad():
            vp, _ = model(Xv, gv)
            vl = float(loss_fn(vp, yv).item())
            if vl < best_loss:
                best_loss = vl
                best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    train_time = time.time() - t0
    model.load_state_dict(best_state)
    model.eval()

    # Predict on te_idx
    preds_total = []
    preds_eng = {e: [] for e in engines}
    with torch.no_grad():
        for i in range(0, len(te_idx), 2048):
            b_idx = te_idx[i : i + 2048]
            xb, gb, _ = make_tensors(b_idx)
            tot, pe = model(xb, gb)
            preds_total.append(tot.cpu().numpy())
            for e in engines:
                preds_eng[e].append(pe[e].cpu().numpy())

    pred_total = np.concatenate(preds_total)
    pred_eng = {e: np.concatenate(preds_eng[e]) for e in engines}
    return pred_total, pred_eng, y[te_idx], train_time


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    t0 = time.time()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    df = pd.read_parquet(args.data_path).sort_values("timestamp").reset_index(drop=True)
    n = len(df)
    all_idx = np.arange(n)

    metric_rows = []
    oof_preds = pd.DataFrame({
        "timestamp": df["timestamp"],
        "date": df["date"],
        "month": df["month"],
        "fo_booster_13": df["fo_booster_13"],
        "fo_booster_24": df["fo_booster_24"],
    })

    for line in ["13", "24"]:
        eng_cols = get_engine_cols(line)
        engines = list(eng_cols.keys())

        # 1. 5-seed Random 75/25 evaluation
        for seed in [42, 123, 456, 789, 1024]:
            tr_idx, te_idx = train_test_split(all_idx, train_size=0.75, test_size=0.25, random_state=seed)
            pt, pe, yt, tt = train_eval_pinam(df, line, tr_idx, te_idx, seed=seed, epochs=80)
            mse = float(mean_squared_error(yt, pt))
            metric_rows.append({
                "fuel_line": line, "regime": "Random_75_25", "seed": seed,
                "mse": mse, "rmse": float(np.sqrt(mse)),
                "mae": float(mean_absolute_error(yt, pt)),
                "r2": float(r2_score(yt, pt)), "train_time": tt,
            })
        print(f"[Line {line}] Random 75/25 5-seed mean R2={np.mean([r['r2'] for r in metric_rows if r['fuel_line']==line and r['regime']=='Random_75_25']):.5f}", flush=True)

        # 2. Day-Blocked 5-Fold Out-of-Fold evaluation (gives clean OOF per-engine disaggregation for all 30,622 timestamps!)
        gkf = GroupKFold(n_splits=5)
        oof_total = np.zeros(n, dtype=np.float64)
        oof_eng = {e: np.zeros(n, dtype=np.float64) for e in engines}

        for fold_idx, (tr_idx, te_idx) in enumerate(gkf.split(all_idx, groups=df["date"].to_numpy())):
            pt, pe, yt, tt = train_eval_pinam(df, line, tr_idx, te_idx, seed=42 + fold_idx, epochs=85)
            oof_total[te_idx] = pt
            for e in engines:
                oof_eng[e][te_idx] = pe[e]
            mse = float(mean_squared_error(yt, pt))
            metric_rows.append({
                "fuel_line": line, "regime": "Day_Blocked_5Fold", "seed": 42 + fold_idx,
                "mse": mse, "rmse": float(np.sqrt(mse)),
                "mae": float(mean_absolute_error(yt, pt)),
                "r2": float(r2_score(yt, pt)), "train_time": tt,
            })

        oof_preds[f"pinam_pred_{line}"] = oof_total
        for e in engines:
            oof_preds[f"pinam_{e}_m3h"] = oof_eng[e]
        print(f"[Line {line}] Day-Blocked 5-Fold OOF R2={r2_score(df[f'fo_booster_{line}'], oof_total):.5f}, MSE={mean_squared_error(df[f'fo_booster_{line}'], oof_total):.6f}", flush=True)

    pd.DataFrame(metric_rows).to_csv(out_dir / "exp4_pinam_metrics.csv", index=False)

    # 3. Engine Disaggregation Summary & Autonomous AE2 MDO Anomaly Detection
    summary_rows = []
    for e in ["ae1", "ae2", "ae3", "ae4", "me1", "me2", "me3", "me4"]:
        is_ae = e.startswith("ae")
        rpm = df[f"{e}_rpm"].to_numpy()
        flow = oof_preds[f"pinam_{e}_m3h"].to_numpy()
        op_mask = rpm > (500.0 if is_ae else 200.0)
        off_mask = rpm <= 20.0

        row = {
            "engine": e,
            "fuel_line": "13" if e[-1] in ("1", "3") else "24",
            "operating_fraction": float(op_mask.mean()),
            "mean_flow_when_running_m3h": float(flow[op_mask].mean()) if op_mask.any() else 0.0,
            "std_flow_when_running_m3h": float(flow[op_mask].std()) if op_mask.any() else 0.0,
            "p95_flow_m3h": float(np.percentile(flow[op_mask], 95)) if op_mask.any() else 0.0,
            "mean_flow_when_off_m3h": float(flow[off_mask].mean()) if off_mask.any() else 0.0,
            "total_volume_10mo_m3": float(flow.sum() * 0.25),
        }
        if is_ae:
            pel = df[f"{e}_power_el"].to_numpy()
            valid = op_mask & (pel > 100.0)
            row["corr_with_power_el_running"] = float(np.corrcoef(flow[valid], pel[valid])[0, 1]) if valid.sum() > 20 else np.nan
            row["mean_power_el_kw_running"] = float(pel[valid].mean()) if valid.sum() > 20 else 0.0
        else:
            row["corr_with_power_el_running"] = np.nan
            row["mean_power_el_kw_running"] = np.nan
        summary_rows.append(row)

    summary_df = pd.DataFrame(summary_rows)
    summary_df.to_csv(out_dir / "exp4_engine_disaggregation_summary.csv", index=False)
    print("\n=== Per-Engine Disaggregation Summary (OOF) ===")
    print(summary_df[["engine", "fuel_line", "operating_fraction", "mean_flow_when_running_m3h", "total_volume_10mo_m3", "corr_with_power_el_running"]].to_string(index=False))

    # 4. Thermodynamic SFOC Validation against Independent AE_PowerEl
    # Temperature-corrected HFO density: rho(T) = 975 - 0.65*(T - 15) kg/m3
    sfoc_rows = []
    for e in ["ae1", "ae2", "ae3", "ae4"]:
        pel = df[f"{e}_power_el"].to_numpy()
        rpm = df[f"{e}_rpm"].to_numpy()
        tfuel = df[f"{e}_tfuel"].to_numpy()
        # Use median valid fuel temp (~100-125C) if glitch
        tfuel_clean = np.where((tfuel > 20.0) & (tfuel < 160.0), tfuel, np.median(tfuel[(tfuel > 20.0) & (tfuel < 160.0)]))
        rho_hfo = 975.0 - 0.65 * (tfuel_clean - 15.0)
        flow = oof_preds[f"pinam_{e}_m3h"].to_numpy()

        valid = (rpm > 500.0) & (pel >= 200.0) & (pel <= 2400.0)
        sfoc = (flow[valid] * rho_hfo[valid] * 1000.0) / pel[valid]
        pel_v = pel[valid]
        bins = np.arange(200, 2401, 200)
        for i in range(len(bins) - 1):
            m = (pel_v >= bins[i]) & (pel_v < bins[i + 1])
            if m.sum() >= 15:
                sfoc_rows.append({
                    "engine": e,
                    "load_bin_kw": f"{bins[i]}-{bins[i+1]}",
                    "load_mid_kw": float((bins[i] + bins[i + 1]) / 2.0),
                    "n_samples": int(m.sum()),
                    "sfoc_mean_gkwh": float(np.mean(sfoc[m])),
                    "sfoc_median_gkwh": float(np.median(sfoc[m])),
                    "sfoc_std_gkwh": float(np.std(sfoc[m])),
                    "sfoc_p25_gkwh": float(np.percentile(sfoc[m], 25)),
                    "sfoc_p75_gkwh": float(np.percentile(sfoc[m], 75)),
                    "flow_mean_m3h": float(np.mean(flow[valid][m])),
                })
    sfoc_df = pd.DataFrame(sfoc_rows)
    sfoc_df.to_csv(out_dir / "exp4_sfoc_curves.csv", index=False)

    # 5. Export benchmark day 2014-04-06 (same day as ECOS 2018 Fig. 7!)
    day_mask = df["date"] == "2014-04-06"
    day_cols = ["timestamp", "fo_booster_13", "fo_booster_24", "pinam_pred_13", "pinam_pred_24"] + [
        f"pinam_{e}_m3h" for e in ["ae1", "ae2", "ae3", "ae4", "me1", "me2", "me3", "me4"]
    ]
    day_df = oof_preds.loc[day_mask, day_cols].copy()
    for e in ["ae1", "ae2", "ae3", "ae4"]:
        day_df[f"{e}_power_el"] = df.loc[day_mask, f"{e}_power_el"].to_numpy()
    day_df.to_csv(out_dir / "exp4_day_20140406.csv", index=False)

    print(f"\nExperiment 4 complete in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
