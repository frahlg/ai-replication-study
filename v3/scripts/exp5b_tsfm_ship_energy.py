#!/usr/bin/env python3
"""
Experiment 5B: Zero-Shot Time-Series Foundation Models (Chronos-2 & TimesFM 2.5)
for Holistic Whole-Ship Energy Forecasting across 20 Held-Out 24-Hour Voyages
"""

import argparse
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from chronos import Chronos2Pipeline
from lightgbm import LGBMRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
import timesfm


def pinball_loss(y_true: np.ndarray, y_pred: np.ndarray, q: float) -> float:
    err = y_true - y_pred
    return float(np.mean(np.maximum(q * err, (q - 1.0) * err)))


def compute_forecast_metrics(yt: np.ndarray, p50: np.ndarray, p10: np.ndarray | None, p90: np.ndarray | None) -> dict:
    mse = float(mean_squared_error(yt, p50))
    out = {
        "rmse": float(np.sqrt(mse)),
        "mae": float(mean_absolute_error(yt, p50)),
        "r2": float(r2_score(yt, p50)) if np.var(yt) > 1e-12 else np.nan,
        "daily_sum_true": float(np.sum(yt) * 0.25),
        "daily_sum_pred": float(np.sum(p50) * 0.25),
        "daily_sum_abs_err": float(abs(np.sum(p50) - np.sum(yt)) * 0.25),
    }
    if p10 is not None and p90 is not None:
        out["picp_80"] = float(np.mean((yt >= p10) & (yt <= p90)))
        out["pi_width_mean"] = float(np.mean(p90 - p10))
        out["pinball_mean"] = float(
            (pinball_loss(yt, p10, 0.1) + pinball_loss(yt, p50, 0.5) + pinball_loss(yt, p90, 0.9)) / 3.0
        )
    else:
        out["picp_80"] = np.nan
        out["pi_width_mean"] = np.nan
        out["pinball_mean"] = pinball_loss(yt, p50, 0.5)
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-path", type=str, default="/content/v3_data/birka_real_dataset.parquet")
    parser.add_argument("--out-dir", type=str, default="/content/v3_results")
    args, _ = parser.parse_known_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    t_start = time.time()

    df = pd.read_parquet(args.data_path).sort_values("timestamp").reset_index(drop=True)
    df["fo_total"] = df["fo_booster_13"] + df["fo_booster_24"]
    df["me_rpm_sum"] = df[[f"me{i}_rpm" for i in range(1, 5)]].sum(axis=1)
    df["me_frp_sum"] = df[[f"me{i}_frp" for i in range(1, 5)]].sum(axis=1)
    df["ae_rpm_sum"] = df[[f"ae{i}_rpm" for i in range(1, 5)]].sum(axis=1)
    df["ae_frp_sum"] = df[[f"ae{i}_frp" for i in range(1, 5)]].sum(axis=1)
    hours = df["timestamp"].dt.hour + df["timestamp"].dt.minute / 60.0
    df["hour_sin"] = np.sin(2.0 * np.pi * hours / 24.0)
    df["hour_cos"] = np.cos(2.0 * np.pi * hours / 24.0)

    # Identify full 96-step days with >= 672 context rows before them
    day_counts = df.groupby("date").agg(start_idx=("timestamp", lambda s: s.index[0]), n=("timestamp", "count")).reset_index()
    valid_days = day_counts[(day_counts["n"] == 96) & (day_counts["start_idx"] >= 672)].reset_index(drop=True)
    sel_idx = np.unique(np.linspace(0, len(valid_days) - 1, 20, dtype=int))
    selected_days = list(valid_days.loc[sel_idx, "date"])
    if "2014-04-06" not in selected_days:
        selected_days[3] = "2014-04-06"
    selected_days = sorted(selected_days)
    print(f"Selected {len(selected_days)} held-out 24h voyages: {selected_days[:5]} ... {selected_days[-3:]}", flush=True)

    # Load Chronos-2 & TimesFM 2.5 once
    print("Loading amazon/chronos-2 ...", flush=True)
    chronos_pipe = Chronos2Pipeline.from_pretrained("amazon/chronos-2", device_map="cuda")

    print("Loading google/timesfm-2.5-200m-pytorch ...", flush=True)
    tfm = timesfm.TimesFM_2p5_200M_torch.from_pretrained("google/timesfm-2.5-200m-pytorch")
    tfm.compile(
        timesfm.ForecastConfig(
            max_context=1024,
            max_horizon=128,
            normalize_inputs=True,
            use_continuous_quantile_head=True,
            fix_quantile_crossing=True,
        )
    )

    # Probe TimesFM quantile indices once on a quick sample
    pf_chk, qf_chk = tfm.forecast(horizon=96, inputs=[df["fo_total"].iloc[:672].to_numpy(dtype=np.float32)])
    print(f"TimesFM quantile check: pf[0,:3]={pf_chk[0,:3]}, qf[0,:3,:]={qf_chk[0,:3,:]}", flush=True)

    channels = {
        "fo_total": ["me_rpm_sum", "me_frp_sum", "ae_rpm_sum", "ae_frp_sum", "ship_speed", "t_atm", "hour_sin", "hour_cos"],
        "p_aux": ["ship_speed", "t_atm", "t_sea_water_imputed", "hour_sin", "hour_cos"],
        "ship_speed": ["t_atm", "t_sea_water_imputed", "hour_sin", "hour_cos"],
    }

    metric_rows = []
    trace_dict = None
    xreg_available = True

    for day in selected_days:
        start_i = int(valid_days.loc[valid_days["date"] == day, "start_idx"].iloc[0])
        ctx_start = start_i - 672
        ctx_df_raw = df.iloc[ctx_start:start_i].copy()
        fut_df_raw = df.iloc[start_i:start_i + 96].copy()

        if day == "2014-04-06":
            trace_dict = {"timestamp": fut_df_raw["timestamp"].astype(str).to_numpy()}

        for ch, cov_cols in channels.items():
            yt = fut_df_raw[ch].to_numpy(dtype=float)
            if day == "2014-04-06":
                trace_dict[f"{ch}_true"] = yt

            # 1. Seasonal Naive 24h
            p_naive = df.iloc[start_i - 96 : start_i][ch].to_numpy(dtype=float)
            metric_rows.append({"date": day, "channel": ch, "model": "Seasonal_Naive_24h", **compute_forecast_metrics(yt, p_naive, None, None)})
            if day == "2014-04-06":
                trace_dict[f"{ch}_naive24h"] = p_naive

            # 2. Causal LightGBM Lag+Covariate (trained strictly on < start_i)
            t0 = time.time()
            hist = df.iloc[:start_i + 96].copy()
            hist["lag_96"] = hist[ch].shift(96)
            hist["lag_192"] = hist[ch].shift(192)
            hist["lag_672"] = hist[ch].shift(672)
            lgb_feats = ["lag_96", "lag_192", "lag_672"] + cov_cols
            tr_hist = hist.iloc[672:start_i].dropna(subset=lgb_feats + [ch])
            te_hist = hist.iloc[start_i:start_i + 96]
            lgb_p50 = LGBMRegressor(n_estimators=400, learning_rate=0.04, num_leaves=31, random_state=42, n_jobs=-1, verbose=-1).fit(tr_hist[lgb_feats], tr_hist[ch]).predict(te_hist[lgb_feats])
            lgb_p10 = LGBMRegressor(objective="quantile", alpha=0.1, n_estimators=300, learning_rate=0.04, random_state=42, n_jobs=-1, verbose=-1).fit(tr_hist[lgb_feats], tr_hist[ch]).predict(te_hist[lgb_feats])
            lgb_p90 = LGBMRegressor(objective="quantile", alpha=0.9, n_estimators=300, learning_rate=0.04, random_state=42, n_jobs=-1, verbose=-1).fit(tr_hist[lgb_feats], tr_hist[ch]).predict(te_hist[lgb_feats])
            metric_rows.append({"date": day, "channel": ch, "model": "LightGBM_Lag_Cov", **compute_forecast_metrics(yt, lgb_p50, lgb_p10, lgb_p90)})
            if day == "2014-04-06":
                trace_dict[f"{ch}_lgb_p50"] = lgb_p50
                trace_dict[f"{ch}_lgb_p10"] = lgb_p10
                trace_dict[f"{ch}_lgb_p90"] = lgb_p90

            # 3. Chronos-2 Zero-Shot Univariate
            c_ctx_u = ctx_df_raw[["timestamp", ch]].copy()
            c_ctx_u["item_id"] = ch
            pred_cu = chronos_pipe.predict_df(
                c_ctx_u,
                id_column="item_id",
                timestamp_column="timestamp",
                target=ch,
                prediction_length=96,
                quantile_levels=[0.1, 0.5, 0.9],
            )
            cu_p50 = pred_cu["0.5"].to_numpy(dtype=float)
            cu_p10 = pred_cu["0.1"].to_numpy(dtype=float)
            cu_p90 = pred_cu["0.9"].to_numpy(dtype=float)
            metric_rows.append({"date": day, "channel": ch, "model": "Chronos2_ZeroShot_Univ", **compute_forecast_metrics(yt, cu_p50, cu_p10, cu_p90)})
            if day == "2014-04-06":
                trace_dict[f"{ch}_chronos2_univ_p50"] = cu_p50
                trace_dict[f"{ch}_chronos2_univ_p10"] = cu_p10
                trace_dict[f"{ch}_chronos2_univ_p90"] = cu_p90

            # 4. Chronos-2 Zero-Shot With Operational Covariates
            c_ctx_c = ctx_df_raw[["timestamp", ch] + cov_cols].copy()
            c_ctx_c["item_id"] = ch
            c_fut_c = fut_df_raw[["timestamp"] + cov_cols].copy()
            c_fut_c["item_id"] = ch
            pred_cc = chronos_pipe.predict_df(
                c_ctx_c,
                future_df=c_fut_c,
                id_column="item_id",
                timestamp_column="timestamp",
                target=ch,
                prediction_length=96,
                quantile_levels=[0.1, 0.5, 0.9],
            )
            cc_p50 = pred_cc["0.5"].to_numpy(dtype=float)
            cc_p10 = pred_cc["0.1"].to_numpy(dtype=float)
            cc_p90 = pred_cc["0.9"].to_numpy(dtype=float)
            metric_rows.append({"date": day, "channel": ch, "model": "Chronos2_ZeroShot_Cov", **compute_forecast_metrics(yt, cc_p50, cc_p10, cc_p90)})
            if day == "2014-04-06":
                trace_dict[f"{ch}_chronos2_cov_p50"] = cc_p50
                trace_dict[f"{ch}_chronos2_cov_p10"] = cc_p10
                trace_dict[f"{ch}_chronos2_cov_p90"] = cc_p90

            # 5. TimesFM 2.5 Zero-Shot Univariate
            pf, qf = tfm.forecast(horizon=96, inputs=[ctx_df_raw[ch].to_numpy(dtype=np.float32)])
            # qf shape (1, 96, 10): index 0=point, 1=q10, 5=q50, 9=q90
            tf_p50 = qf[0, :, 5].astype(float)
            tf_p10 = qf[0, :, 1].astype(float)
            tf_p90 = qf[0, :, 9].astype(float)
            metric_rows.append({"date": day, "channel": ch, "model": "TimesFM25_ZeroShot_Univ", **compute_forecast_metrics(yt, tf_p50, tf_p10, tf_p90)})
            if day == "2014-04-06":
                trace_dict[f"{ch}_timesfm_p50"] = tf_p50
                trace_dict[f"{ch}_timesfm_p10"] = tf_p10
                trace_dict[f"{ch}_timesfm_p90"] = tf_p90

            # 6. TimesFM 2.5 + XReg Covariates (optional if JAX/xreg deps present)
            if xreg_available:
                try:
                    dyn_covs = {
                        c: [np.concatenate([ctx_df_raw[c].to_numpy(dtype=np.float32), fut_df_raw[c].to_numpy(dtype=np.float32)])]
                        for c in cov_cols
                    }
                    xreg_out = tfm.forecast_with_covariates(
                        inputs=[ctx_df_raw[ch].to_numpy(dtype=np.float32)],
                        dynamic_numerical_covariates=dyn_covs,
                        xreg_mode="xreg + timesfm",
                        ridge=1.0,
                    )
                    xf_p50 = np.asarray(xreg_out[0][0], dtype=float)[:96]
                    metric_rows.append({"date": day, "channel": ch, "model": "TimesFM25_ZeroShot_XReg", **compute_forecast_metrics(yt, xf_p50, None, None)})
                    if day == "2014-04-06":
                        trace_dict[f"{ch}_timesfm_xreg"] = xf_p50
                except Exception as e:
                    print(f"  TimesFM XReg unavailable ({type(e).__name__}: {str(e)[:120]}), skipping XReg", flush=True)
                    xreg_available = False

        print(f"  [Voyage {day}] done", flush=True)

    df_m = pd.DataFrame(metric_rows)
    df_m.to_csv(out_dir / "exp5b_tsfm_voyage_metrics.csv", index=False)
    if trace_dict is not None:
        pd.DataFrame(trace_dict).to_csv(out_dir / "exp5b_voyage_20140406_trace.csv", index=False)

    print("\n=== Exp 5B Summary across 20 Held-Out 24h Voyages ===", flush=True)
    print(df_m.groupby(["channel", "model"])[["rmse", "mae", "r2", "picp_80", "pinball_mean", "daily_sum_abs_err"]].mean().to_string(), flush=True)
    print(f"\nExp 5B complete in {time.time() - t_start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
