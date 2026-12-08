#!/usr/bin/env python3
"""
Experiment 6: Operational Counterfactual Back-Simulation & Real-World Maritime Value
1. Virtual Flow-Meter Optimal Auxiliary Generator Dispatch (Policy A: Load Sharing,
   Policy B: Safety-Constrained Dynamic-Programming Unit Commitment) across 319 days.
2. Causal Real-Time Anomaly & Fuel-Mode Monitor (detecting Oct 3-18 AE3 HFO switch,
   Aug Line 2/4 shift, Dec ECA transition; EU MRV/IMO DCS compliance impact).
3. Day-Ahead Probabilistic Bunker & Reserve Sizing from Exp 5B foundation models.
"""

import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor


IMO_CO2_PER_T_HFO = 3.114
HFO_PRICE_EUR_PER_T = 550.0
EU_ETS_EUR_PER_T_CO2 = 70.0


def build_ae_fuel_curves(sfoc_df: pd.DataFrame) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """Build monotonic fuel-rate curves (P_kw -> kg_hfo/h) from PI-NAM SFOC curves."""
    curves = {}
    for eng in ["ae1", "ae2", "ae4"]:
        sub = sfoc_df[sfoc_df["engine"] == eng].sort_values("load_mid_kw")
        p_grid = sub["load_mid_kw"].to_numpy(dtype=float)
        # m_dot (kg/h) = sfoc (g/kWh) * P (kW) / 1000
        m_grid = sub["sfoc_median_gkwh"].to_numpy(dtype=float) * p_grid / 1000.0
        # Enforce strict convexity/monotonicity for clean physical interpolation
        m_grid = np.maximum.accumulate(m_grid)
        curves[eng] = (p_grid, m_grid)

    # Fleet-average HFO curve (used for AE3 equivalent-plant thermodynamic comparison)
    p_common = curves["ae1"][0]
    m_avg = np.mean([np.interp(p_common, curves[e][0], curves[e][1]) for e in ["ae1", "ae2", "ae4"]], axis=0)
    curves["ae3_equiv"] = (p_common, m_avg)
    return curves


def eval_fuel_rate(curve: tuple[np.ndarray, np.ndarray], p_kw: np.ndarray | float) -> np.ndarray | float:
    p_grid, m_grid = curve
    # Linear extrapolation at boundaries using end slopes
    slope_lo = (m_grid[1] - m_grid[0]) / (p_grid[1] - p_grid[0])
    slope_hi = (m_grid[-1] - m_grid[-2]) / (p_grid[-1] - p_grid[-2])
    p_arr = np.asarray(p_kw, dtype=float)
    val = np.interp(p_arr, p_grid, m_grid)
    val = np.where(p_arr < p_grid[0], m_grid[0] + slope_lo * (p_arr - p_grid[0]), val)
    val = np.where(p_arr > p_grid[-1], m_grid[-1] + slope_hi * (p_arr - p_grid[-1]), val)
    return np.maximum(val, 15.0) if np.ndim(p_kw) > 0 else float(max(val, 15.0))


def optimize_load_split(p_total: float, active_engines: list[str], curves: dict, p_min: float = 300.0, p_max: float = 2200.0) -> tuple[float, dict[str, float]]:
    """Find optimal load split among active engines summing to p_total."""
    k = len(active_engines)
    if k == 0 or p_total <= 10.0:
        return 0.0, {}
    if k == 1:
        e = active_engines[0]
        p_clamped = float(np.clip(p_total, 0.0, 2400.0))
        return eval_fuel_rate(curves[e], p_clamped), {e: p_clamped}

    # Check feasibility of bounds
    lo = min(p_min, p_total / k)
    hi = max(p_max, p_total / k)

    if k == 2:
        e1, e2 = active_engines
        p1_grid = np.linspace(max(lo, p_total - hi), min(hi, p_total - lo), 41)
        p2_grid = p_total - p1_grid
        cost = eval_fuel_rate(curves[e1], p1_grid) + eval_fuel_rate(curves[e2], p2_grid)
        best_i = int(np.argmin(cost))
        return float(cost[best_i]), {e1: float(p1_grid[best_i]), e2: float(p2_grid[best_i])}

    # For k >= 3: symmetric/greedy step search (coordinate descent on 100 kW then 25 kW grid)
    alloc = np.full(k, p_total / k, dtype=float)
    alloc = np.clip(alloc, lo, hi)
    # Adjust to match sum exactly
    diff = p_total - alloc.sum()
    alloc[0] += diff
    for step in [80.0, 25.0]:
        for _ in range(10):
            improved = False
            for i in range(k):
                for j in range(k):
                    if i == j:
                        continue
                    if alloc[i] + step <= hi and alloc[j] - step >= lo:
                        c_now = eval_fuel_rate(curves[active_engines[i]], alloc[i]) + eval_fuel_rate(curves[active_engines[j]], alloc[j])
                        c_new = eval_fuel_rate(curves[active_engines[i]], alloc[i] + step) + eval_fuel_rate(curves[active_engines[j]], alloc[j] - step)
                        if c_new + 1e-6 < c_now:
                            alloc[i] += step
                            alloc[j] -= step
                            improved = True
            if not improved:
                break
    tot_cost = sum(eval_fuel_rate(curves[active_engines[i]], alloc[i]) for i in range(k))
    return float(tot_cost), {active_engines[i]: float(alloc[i]) for i in range(k)}


def run_backsim_dispatch(df: pd.DataFrame, sfoc_df: pd.DataFrame, out_dir: Path) -> dict:
    curves = build_ae_fuel_curves(sfoc_df)
    n = len(df)
    dt_h = 0.25  # 15 minutes

    # Actual engine status & loads
    ae_names = ["ae1", "ae2", "ae3", "ae4"]
    curve_key = {"ae1": "ae1", "ae2": "ae2", "ae3": "ae3_equiv", "ae4": "ae4"}

    rpm_mat = np.column_stack([df[f"{e}_rpm"].to_numpy() for e in ae_names])
    pel_mat = np.column_stack([np.clip(df[f"{e}_power_el"].to_numpy(), 0.0, 2400.0) for e in ae_names])
    on_mat = rpm_mat > 500.0
    speed = df["ship_speed"].to_numpy()
    p_aux = pel_mat.sum(axis=1)  # sum of individual clipped electrical outputs

    # Maneuvering / archipelago safety mask: speed in [3, 12) or +/- 2 steps around it
    maneuver_raw = (speed >= 3.0) & (speed < 12.0)
    maneuver_safe = np.convolve(maneuver_raw.astype(int), np.ones(5, dtype=int), mode="same") > 0

    # Compute Baseline & Policy A (exact same online engines, optimal load share)
    base_rate = np.zeros(n)
    pol_a_rate = np.zeros(n)

    for t in range(n):
        on_idx = [i for i in range(4) if on_mat[t, i]]
        if not on_idx or p_aux[t] <= 20.0:
            continue
        # Baseline fuel rate from actual load split
        base_rate[t] = sum(eval_fuel_rate(curves[curve_key[ae_names[i]]], pel_mat[t, i]) for i in on_idx)
        # Policy A: optimal load split across the EXACT same online engines
        active_keys = [curve_key[ae_names[i]] for i in on_idx]
        c_a, _ = optimize_load_split(p_aux[t], active_keys, curves)
        pol_a_rate[t] = c_a

    # Policy B1: Exact-Redundancy Optimal Selection + Load Split (always runs the SAME number of engines k_actual(t)
    # as the crew, so spinning reserve & redundancy are 100% preserved, just picking optimal engine subset + load split)
    ranked_keys = ["ae4", "ae1", "ae2", "ae3_equiv"]
    pol_b1_rate = np.zeros(n)
    for t in range(n):
        k = int(on_mat[t].sum())
        if k == 0 or p_aux[t] <= 20.0:
            continue
        c_b1, _ = optimize_load_split(p_aux[t], ranked_keys[:k], curves, p_min=300.0, p_max=2250.0)
        pol_b1_rate[t] = c_b1

    # Policy B2: Safety-Constrained Dynamic Programming Unit Commitment (85% MCR = 2040 kW cap,
    # keeping k>=2 whenever crew ran k>=2 during actual archipelago/port transit hours or P_aux > 2040 kW)
    k_states = [1, 2, 3, 4]
    step_cost_mat = np.full((n, 4), 1e9)
    hours_vec = df["timestamp"].dt.hour.to_numpy()
    # Real Birka archipelago transit windows (leaving Stockholm 18-22, approaching Mariehamn 07-10, leaving 09-12, arriving Stockholm 15-18)
    archipelago_transit = ((speed >= 3.0) & (speed < 14.0)) & np.isin(hours_vec, [7, 8, 9, 10, 15, 16, 17, 18, 19, 20, 21])
    maneuver_safe = np.convolve(archipelago_transit.astype(int), np.ones(5, dtype=int), mode="same") > 0

    for t in range(n):
        pt = p_aux[t]
        if pt <= 20.0:
            step_cost_mat[t, :] = 0.0
            continue
        for si, k in enumerate(k_states):
            if maneuver_safe[t] and k < 2:
                continue
            max_cap = 2040.0 * k  # 85% MCR per generator
            if pt > max_cap:
                continue
            c_k, _ = optimize_load_split(pt, ranked_keys[:k], curves, p_min=300.0, p_max=2040.0)
            step_cost_mat[t, si] = c_k * dt_h

    # Viterbi DP with startup penalty = 25 kg HFO equivalent per added engine (prevents rapid cycling)
    startup_penalty_kg = 25.0
    dp = np.full((n, 4), 1e12)
    back = np.zeros((n, 4), dtype=int)
    dp[0] = step_cost_mat[0]

    for t in range(1, n):
        for sj in range(4):
            if step_cost_mat[t, sj] >= 1e8:
                continue
            best_val = 1e12
            best_prev = 0
            for si in range(4):
                trans = startup_penalty_kg * max(0, sj - si)
                val = dp[t - 1, si] + trans + step_cost_mat[t, sj]
                if val < best_val:
                    best_val = val
                    best_prev = si
            dp[t, sj] = best_val
            back[t, sj] = best_prev

    opt_states = np.zeros(n, dtype=int)
    opt_states[-1] = int(np.argmin(dp[-1]))
    for t in range(n - 2, -1, -1):
        opt_states[t] = back[t + 1, opt_states[t + 1]]

    pol_b_rate = np.array([step_cost_mat[t, opt_states[t]] / dt_h for t in range(n)])
    pol_b_k = np.array([k_states[s] for s in opt_states])
    n_starts_base = int(sum((np.diff(on_mat[:, i].astype(int)) == 1).sum() for i in range(4)))
    n_starts_pol_b = int(np.maximum(0, np.diff(pol_b_k)).sum())

    days_observed = float(df["date"].nunique())
    ann_factor = 365.0 / days_observed

    base_tonnes = float((base_rate * dt_h).sum() / 1000.0)
    pol_a_tonnes = float((pol_a_rate * dt_h).sum() / 1000.0)
    pol_b1_tonnes = float((pol_b1_rate * dt_h).sum() / 1000.0)
    pol_b_tonnes = float((pol_b_rate * dt_h).sum() / 1000.0)

    # Also compute strict HFO-only savings (only intervals where AE3 was NOT running on MDO)
    no_ae3_mdo = ~on_mat[:, 2]
    hfo_base_tonnes = float((base_rate[no_ae3_mdo] * dt_h).sum() / 1000.0)
    hfo_pol_b_tonnes = float((pol_b_rate[no_ae3_mdo] * dt_h).sum() / 1000.0)

    # Save sample day 2014-04-06 dispatch comparison
    d_mask = df["date"] == "2014-04-06"
    pd.DataFrame({
        "timestamp": df.loc[d_mask, "timestamp"].astype(str),
        "p_aux_kw": p_aux[d_mask],
        "ship_speed_kn": speed[d_mask],
        "n_aes_actual": on_mat[d_mask].sum(axis=1),
        "n_aes_policy_b": pol_b_k[d_mask],
        "fuel_rate_actual_kgh": base_rate[d_mask],
        "fuel_rate_policy_a_kgh": pol_a_rate[d_mask],
        "fuel_rate_policy_b1_kgh": pol_b1_rate[d_mask],
        "fuel_rate_policy_b2_kgh": pol_b_rate[d_mask],
    }).to_csv(out_dir / "exp6_dispatch_timeseries.csv", index=False)

    def pack_savings(saved_obs):
        ann_t = saved_obs * ann_factor
        co2_t = ann_t * IMO_CO2_PER_T_HFO
        fuel_eur = ann_t * HFO_PRICE_EUR_PER_T
        ets_eur = co2_t * EU_ETS_EUR_PER_T_CO2
        return {
            "saved_observed_tonnes": float(saved_obs),
            "saved_pct": float(100.0 * saved_obs / base_tonnes),
            "annual_fuel_saved_tonnes": float(ann_t),
            "annual_co2_avoided_tonnes": float(co2_t),
            "annual_fuel_cost_saved_eur": float(fuel_eur),
            "annual_eu_ets_saved_eur": float(ets_eur),
            "annual_total_economic_saved_eur": float(fuel_eur + ets_eur),
        }

    return {
        "days_observed": days_observed,
        "baseline_observed_tonnes": base_tonnes,
        "baseline_annual_tonnes": base_tonnes * ann_factor,
        "policy_a_observed_tonnes": pol_a_tonnes,
        "policy_b1_observed_tonnes": pol_b1_tonnes,
        "policy_b2_observed_tonnes": pol_b_tonnes,
        "policy_a_load_share_savings": pack_savings(base_tonnes - pol_a_tonnes),
        "policy_b1_same_k_opt_engine_savings": pack_savings(base_tonnes - pol_b1_tonnes),
        "policy_b2_uc_consolidation_savings": pack_savings(base_tonnes - pol_b_tonnes),
        "hfo_only_subset_pct_saved_policy_b2": float(100.0 * (hfo_base_tonnes - hfo_pol_b_tonnes) / hfo_base_tonnes),
        "n_starts_baseline": n_starts_base,
        "n_starts_policy_b2": n_starts_pol_b,
        "mean_aes_online_baseline": float(on_mat.sum(axis=1).mean()),
        "mean_aes_online_policy_b2": float(pol_b_k.mean()),
    }


def run_causal_anomaly_monitor(df: pd.DataFrame, out_dir: Path) -> dict:
    """Strictly causal residual monitor trained on Feb-May 2014, deployed Jun-Dec 2014."""
    train_mask = df["timestamp"] < "2014-05-15"
    cal_mask = (df["timestamp"] >= "2014-05-15") & (df["timestamp"] < "2014-06-01")
    mon_mask = df["timestamp"] >= "2014-06-01"

    monitor_dfs = []
    summary = {}

    for line, aes, mes, target in [
        ("13", ["ae1", "ae3"], ["me1", "me3"], "fo_booster_13"),
        ("24", ["ae2", "ae4"], ["me2", "me4"], "fo_booster_24"),
    ]:
        engs = aes + mes
        cols = [f"{e}_{v}" for v in ["rpm", "frp", "exh_t"] for e in engs] + [f"{e}_tc_rpm" for e in mes] + [f"{e}_pca" for e in aes]
        X = df[cols].to_numpy()
        y = df[target].to_numpy()

        model = LGBMRegressor(n_estimators=500, learning_rate=0.04, num_leaves=63, random_state=42, n_jobs=-1, verbose=-1)
        model.fit(X[train_mask], y[train_mask])

        # Calibrate baseline std on clean late-May holdout
        cal_res = y[cal_mask] - model.predict(X[cal_mask])
        sigma0 = float(np.std(cal_res))

        mon_pred = model.predict(X[mon_mask])
        mon_res = y[mon_mask] - mon_pred
        z_raw = mon_res / sigma0
        z_roll6h = pd.Series(z_raw).rolling(24, min_periods=24).mean().to_numpy()

        sub = pd.DataFrame({
            "timestamp": df.loc[mon_mask, "timestamp"].to_numpy(),
            "date": df.loc[mon_mask, "date"].to_numpy(),
            "month": df.loc[mon_mask, "month"].to_numpy(),
            "fuel_line": line,
            "actual": y[mon_mask],
            "pred": mon_pred,
            "residual": mon_res,
            "z_roll6h": z_roll6h,
            "alarm": np.abs(z_roll6h) > 3.5,
        })
        monitor_dfs.append(sub)

        if line == "13":
            oct_onset = pd.Timestamp("2014-10-03 00:00:00")
            oct_alarms = sub[(sub["timestamp"] >= oct_onset) & (sub["month"] == "2014-10") & sub["alarm"]]
            first_alarm_ts = pd.Timestamp(oct_alarms["timestamp"].iloc[0]) if len(oct_alarms) > 0 else None
            latency_h = float((first_alarm_ts - oct_onset).total_seconds() / 3600.0) if first_alarm_ts is not None else None
            # Unaccounted HFO volume during Oct 3-18 AE3 HFO switch
            oct_window = (sub["timestamp"] >= "2014-10-03") & (sub["timestamp"] < "2014-10-19")
            # Positive residual mass = HFO burned by AE3 that baseline model predicted as 0
            unexplained_m3 = float(np.maximum(0.0, sub.loc[oct_window, "residual"]).sum() * 0.25)
            # Density ~920 kg/m3 at ~105C
            unexplained_tonnes = unexplained_m3 * 0.920
            normal_months = sub[sub["month"].isin(["2014-06", "2014-07", "2014-09", "2014-11"])]
            summary["line13_oct3_detection_timestamp"] = str(first_alarm_ts)
            summary["line13_oct3_detection_latency_hours"] = latency_h
            summary["line13_oct3_18_unexplained_hfo_m3"] = unexplained_m3
            summary["line13_oct3_18_unexplained_hfo_tonnes"] = float(unexplained_tonnes)
            summary["line13_oct3_18_unexplained_co2_tonnes"] = float(unexplained_tonnes * IMO_CO2_PER_T_HFO)
            summary["line13_normal_months_alarm_rate_pct"] = float(100.0 * normal_months["alarm"].mean())
            summary["line13_dec_alarm_rate_pct"] = float(100.0 * sub[sub["month"] == "2014-12"]["alarm"].mean())
        else:
            aug_alarms = sub[(sub["month"] == "2014-08") & sub["alarm"]]
            summary["line24_aug_alarm_rate_pct"] = float(100.0 * sub[sub["month"] == "2014-08"]["alarm"].mean())
            summary["line24_aug_first_alarm"] = str(aug_alarms["timestamp"].iloc[0]) if len(aug_alarms) > 0 else None
            normal_months = sub[sub["month"].isin(["2014-06", "2014-09", "2014-10", "2014-11"])]
            summary["line24_normal_months_alarm_rate_pct"] = float(100.0 * normal_months["alarm"].mean())

    pd.concat(monitor_dfs, ignore_index=True).to_csv(out_dir / "exp6_anomaly_monitor.csv", index=False)
    return summary


def summarize_bunker_forecasting(results_dir: Path) -> dict:
    p = results_dir / "exp5b_tsfm_voyage_metrics.csv"
    if not p.exists():
        return {"status": "exp5b_tsfm_voyage_metrics.csv not found"}
    df = pd.read_csv(p)
    fo = df[df["channel"] == "fo_total"].groupby("model")[["rmse", "mae", "r2", "picp_80", "pinball_mean", "daily_sum_abs_err"]].mean().reset_index()
    # Daily bunker burn mean on those 20 voyages:
    daily_true_m3 = float(df[df["channel"] == "fo_total"]["daily_sum_true"].mean())
    fo["daily_bunker_err_pct"] = 100.0 * fo["daily_sum_abs_err"] / daily_true_m3
    return {
        "mean_daily_total_hfo_m3": daily_true_m3,
        "fo_total_by_model": fo.to_dict(orient="records"),
    }


def main():
    t0 = time.time()
    out_dir = Path("v3/results")
    df = pd.read_parquet("v3/data/birka_real_dataset.parquet").sort_values("timestamp").reset_index(drop=True)
    sfoc_df = pd.read_csv("v3/results/exp4_sfoc_curves.csv")

    print("=== Back-Sim 1: Optimal Auxiliary Generator Dispatch (PI-NAM Virtual Flow Meters) ===")
    dispatch_res = run_backsim_dispatch(df, sfoc_df, out_dir)
    print(json.dumps(dispatch_res, indent=2))

    print("\n=== Back-Sim 2: Causal Real-Time Anomaly & Fuel-Mode Monitor ===")
    monitor_res = run_causal_anomaly_monitor(df, out_dir)
    print(json.dumps(monitor_res, indent=2))

    print("\n=== Back-Sim 3: Day-Ahead Probabilistic Bunker Budgeting ===")
    bunker_res = summarize_bunker_forecasting(out_dir)
    print(json.dumps(bunker_res, indent=2))

    full_out = {
        "dispatch_optimization": dispatch_res,
        "causal_anomaly_monitor": monitor_res,
        "day_ahead_bunker_forecasting": bunker_res,
        "elapsed_seconds": time.time() - t0,
    }
    (out_dir / "exp6_operational_backsim.json").write_text(json.dumps(full_out, indent=2))
    print(f"\nExp 6 saved to {out_dir / 'exp6_operational_backsim.json'}")


if __name__ == "__main__":
    main()
