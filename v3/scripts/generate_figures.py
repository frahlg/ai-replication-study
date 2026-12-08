#!/usr/bin/env python3
"""
Generate all 7 publication-quality (300 DPI) figures for v3.0 paper and blog.
Uses strictly verified experimental CSV/JSON outputs from v3/results/.
"""

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import numpy as np
import pandas as pd


RESULTS = Path("v3/results")
FIGURES = Path("v3/figures")
FIGURES.mkdir(parents=True, exist_ok=True)

# Colorblind-safe Okabe-Ito inspired palette
PALETTE = {
    "blue": "#0072B2",
    "orange": "#E69F00",
    "red": "#D55E00",
    "green": "#009E73",
    "purple": "#CC79A7",
    "sky": "#56B4E9",
    "yellow": "#F0E442",
    "dark": "#222222",
    "gray": "#777777",
}

plt.rcParams.update({
    "font.family": "sans-serif",
    "font.sans-serif": ["DejaVu Sans", "Arial", "Helvetica"],
    "font.size": 9.5,
    "axes.titlesize": 11,
    "axes.titleweight": "bold",
    "axes.labelsize": 9.5,
    "xtick.labelsize": 8.5,
    "ytick.labelsize": 8.5,
    "legend.fontsize": 8.2,
    "figure.titlesize": 12.5,
    "figure.titleweight": "bold",
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.grid": True,
    "grid.alpha": 0.3,
})


def fig1_polynomial_mirage():
    syn = pd.read_csv(RESULTS / "exp1_claude_uncertainty_summary.csv")
    real = pd.read_csv(RESULTS / "exp2_real_benchmark_5seeds.csv")
    dgp = pd.read_csv(RESULTS / "exp1_counterfactual_dgp.csv")

    models = ["lightgbm", "extra_trees", "xgboost", "pytorch_tabresnet", "ridge_poly_2", "linear"]
    labels = ["LightGBM", "Extra Trees", "XGBoost", "TabResNet\n(PyTorch)", "Ridge + Poly(d=2)\n(Claude #1)", "Linear"]

    syn_map = syn.set_index("model")["mse_mean"].to_dict()
    real_f1_13 = real[(real["fuel_line"].astype(str) == "13") & (real["feature_set"] == "F1_rpm_frp")].groupby("model")["mse"].mean().to_dict()

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5.2))

    # Panel (a): Synthetic vs Real Inversion on F1 (rpm+frp)
    y_pos = np.arange(len(models))
    h = 0.36
    syn_vals = [syn_map.get(m, np.nan) for m in models]
    real_vals = [real_f1_13.get(m, np.nan) for m in models]

    # Note: pytorch_tabresnet wasn't in Claude's v2; show mlp_large for synthetic neural comparison
    syn_vals[3] = syn_map.get("mlp_large", np.nan)

    b1 = ax1.barh(y_pos - h/2, syn_vals, height=h, color=PALETTE["sky"], label="Claude v2 Synthetic DGP (10 seeds)")
    b2 = ax1.barh(y_pos + h/2, real_vals, height=h, color=PALETTE["red"], label="Real M/S Birka Line 1/3 (5 seeds)")
    ax1.set_yticks(y_pos)
    ax1.set_yticklabels(labels)
    ax1.invert_yaxis()
    ax1.set_xscale("log")
    ax1.set_xlabel("Test MSE (m³/h)² — Log Scale (Lower is Better)")
    ax1.set_title("(a) The Polynomial Mirage: Synthetic vs. Real Ranking Inversion")
    ax1.set_xlim(3e-4, 1.1e-2)
    for bar, v in zip(b1, syn_vals):
        if not np.isnan(v):
            ax1.text(v * 1.06, bar.get_y() + bar.get_height()/2, f"{v:.5f}", va="center", fontsize=7.5, color="#1f4e78")
    for bar, v in zip(b2, real_vals):
        if not np.isnan(v):
            ax1.text(v * 1.06, bar.get_y() + bar.get_height()/2, f"{v:.5f}", va="center", fontsize=7.5, color="#8b2500", fontweight="bold")
    ax1.legend(loc="upper right", frameon=True)

    # Panel (b): Counterfactual Non-Polynomial DGPs
    dgp_order = [
        "DGP-A_Claude_Quadratic",
        "DGP-B_Cubic_Thermodynamic",
        "DGP-C_Pump_Step_Drift",
        "DGP-D_Unmeasured_AE2_MDO",
    ]
    dgp_labels = [
        "DGP-A\nClaude Quadratic",
        "DGP-B\nCubic + Willans",
        "DGP-C\nPump Step-Drift",
        "DGP-D\nUnmeasured MDO",
    ]
    m_show = [("ridge_poly_2", "Ridge+Poly(2)", PALETTE["red"], "o-"),
              ("lightgbm", "LightGBM", PALETTE["blue"], "s-"),
              ("catboost", "CatBoost", PALETTE["orange"], "^-"),
              ("pytorch_mlp", "PyTorch MLP", PALETTE["green"], "D-")]
    x = np.arange(len(dgp_order))
    for mkey, mname, col, fmt in m_show:
        means = [dgp[(dgp["dgp"] == d) & (dgp["model"] == mkey)]["mse"].mean() for d in dgp_order]
        stds = [dgp[(dgp["dgp"] == d) & (dgp["model"] == mkey)]["mse"].std() for d in dgp_order]
        ax2.errorbar(x, means, yerr=stds, fmt=fmt, color=col, linewidth=2.2, markersize=7, capsize=4, label=mname)

    ax2.set_xticks(x)
    ax2.set_xticklabels(dgp_labels)
    ax2.set_ylabel("Test MSE (m³/h)²")
    ax2.set_title("(b) Counterfactual DGPs: Poly(d=2) Wins Only When Planted in DGP-A")
    ax2.set_ylim(0.00038, 0.00162)
    ax2.annotate("Poly(2) is Bayes-optimal\nby construction here", xy=(0, 0.00048), xytext=(0.45, 0.00112),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=8, color=PALETTE["red"], fontweight="bold")
    ax2.legend(loc="upper left", frameon=True)

    fig.suptitle("Experiment 1 & 2: Refuting the Polynomial Mirage on Real Ship Telemetry & Counterfactual DGPs", y=1.01)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig1_polynomial_mirage.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig2_phantom_verification_audit():
    seeds_df = pd.read_csv(RESULTS / "exp1_claude_uncertainty_all_seeds.csv")
    sens_df = pd.read_csv(RESULTS / "exp1_claude_sensitivity.csv")

    # Claude v2 LaTeX Table III claims
    claimed_t3 = {
        "ridge_poly_2": (0.9963, 0.0005),
        "mlp_large": (0.9958, 0.0012),
        "mlp_medium": (0.9955, 0.0010),
        "extra_trees": (0.9921, 0.0008),
        "random_forest": (0.9878, 0.0015),
        "linear": (0.9844, 0.0012),
    }
    models = list(claimed_t3.keys())
    nice_names = ["Ridge+Poly(2)", "MLP (Large)", "MLP (Medium)", "Extra Trees", "Random Forest", "Linear"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5.2))

    # Panel (a): Normalized difference from actual 10-seed mean (in actual std units or raw delta R2)
    y_pos = np.arange(len(models))
    for i, m in enumerate(models):
        vals = seeds_df[seeds_df["model"] == m]["r2"].to_numpy()
        act_mean, act_min, act_max = vals.mean(), vals.min(), vals.max()
        act_std = vals.std()
        cl_mean, cl_std = claimed_t3[m]

        # Plot actual min-max range and mean
        ax1.plot([act_min - act_mean, act_max - act_mean], [i - 0.14, i - 0.14], color=PALETTE["blue"], linewidth=4, solid_capstyle="round",
                 label="Actual 10-seed [min, max] & mean±std" if i == 0 else None)
        ax1.plot(0.0, i - 0.14, "o", color="white", markeredgecolor=PALETTE["blue"], markersize=7, markeredgewidth=2)

        # Plot Claude claimed mean ± std relative to actual mean
        ax1.errorbar(cl_mean - act_mean, i + 0.14, xerr=cl_std, fmt="s", color=PALETTE["red"], markersize=6, capsize=4, linewidth=1.8,
                     label="Claude v2.0 Table III claimed (mean ± std)" if i == 0 else None)

        ratio = cl_std / act_std
        ax1.text(max(cl_mean - act_mean + cl_std, act_max - act_mean) + 0.00012, i,
                 f"std ratio: {ratio:.1f}×", va="center", fontsize=8, color=PALETTE["dark"])

    ax1.axvline(0.0, color="black", linestyle="--", alpha=0.5, linewidth=1)
    ax1.set_yticks(y_pos)
    ax1.set_yticklabels(nice_names)
    ax1.invert_yaxis()
    ax1.set_xlabel("Δ R² Relative to Actual 10-Seed Executed Mean")
    ax1.set_ylim(6.6, -0.6)
    ax1.set_xlim(-0.0023, 0.0027)
    ax1.set_title("(a) Phantom Table III: Claimed vs. Actual Range", fontsize=10.2)
    ax1.legend(loc="lower left", frameon=True)

    # Panel (b): Noise sensitivity audit (Table IV)
    noise_sub = sens_df[sens_df["parameter"] == "noise_std"].copy()
    noise_sub["value"] = noise_sub["value"].astype(float)
    for m, lbl, col, fmt in [
        ("ridge_poly_2", "Ridge+Poly(2) [Actual]", PALETTE["blue"], "o-"),
        ("mlp_medium", "MLP Medium [Actual]", PALETTE["green"], "s-"),
        ("extra_trees", "Extra Trees [Actual]", PALETTE["orange"], "^-"),
        ("random_forest", "Random Forest [Actual]", PALETTE["purple"], "D-"),
    ]:
        sub = noise_sub[noise_sub["model"] == m].sort_values("value")
        ax2.plot(sub["value"], sub["r2"], fmt, color=col, linewidth=2.2, markersize=6, label=lbl)

    # Claude claimed ±0.003 band around baseline 0.99655
    base_r2 = float(noise_sub[(noise_sub["model"] == "ridge_poly_2") & (noise_sub["value"] == 0.02)]["r2"].iloc[0])
    ax2.axhspan(base_r2 - 0.003, base_r2 + 0.003, color=PALETTE["red"], alpha=0.18, label="Claude Table IV claimed range (±0.003)")
    ax2.set_xlabel("Generator Noise Standard Deviation (noise_std)")
    ax2.set_ylabel("Test R² Score")
    ax2.set_title("(b) Phantom Table IV: Noise Drop (0.066 vs. ±0.003)", fontsize=10.2)
    ax2.annotate("Actual drop: 0.9987 → 0.9328\n(22× larger than claimed ±0.003)",
                 xy=(0.10, 0.9328), xytext=(0.042, 0.942),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=8.2, color=PALETTE["red"], fontweight="bold")
    ax2.legend(loc="lower left", frameon=True)

    fig.suptitle("Experiment 1: Forensic Execution Audit of Claude Opus 4.5's Unexecuted Revision 2.0 Tables", y=1.01)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig2_phantom_verification_audit.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig3_real_data_benchmark():
    df_real = pd.read_csv(RESULTS / "exp2_real_benchmark_5seeds.csv")
    df_tab = pd.read_csv(RESULTS / "exp5a_tabicl_full.csv")
    automl_path = RESULTS / "exp2_automl_results.csv"
    df_auto = pd.read_csv(automl_path) if automl_path.exists() else None

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13.5, 5.6))

    # Panel (a): F3_ecos_4var_proxy leaderboard across 5 eras (Lines 13 & 24)
    f3 = df_real[df_real["feature_set"] == "F3_ecos_4var_proxy"].groupby(["fuel_line", "model"])["mse"].mean().reset_index()
    tab_f3 = df_tab[(df_tab["feature_set"] == "F3_ecos_4var_proxy") & (df_tab["regime"] == "Random_75_25")][["fuel_line", "model", "mse"]]
    combined = pd.concat([f3, tab_f3], ignore_index=True)

    if df_auto is not None:
        ag_f3 = df_auto[(df_auto["tool"] == "autogluon") & (df_auto["feature_set"] == "F3_ecos_4var_proxy") & (df_auto["split_mode"] == "Random_75_25")][["fuel_line", "tool", "mse"]].rename(columns={"tool": "model"})
        combined = pd.concat([combined, ag_f3], ignore_index=True)

    model_order = [
        ("tabicl_v2", "TabICLv2 (2026 FM)"),
        ("autogluon", "AutoGluon (AutoML)"),
        ("extra_trees", "Extra Trees (2018)"),
        ("lightgbm", "LightGBM (Modern)"),
        ("xgboost", "XGBoost (2018)"),
        ("hist_gradient_boosting", "HistGB (Modern)"),
        ("pytorch_tabresnet", "TabResNet (GPU DL)"),
        ("pytorch_mlp", "PyTorch MLP (GPU DL)"),
        ("random_forest", "Random Forest (2018)"),
        ("catboost", "CatBoost (GPU)"),
        ("ridge_poly_2", "Ridge+Poly(2) (1970s)"),
        ("linear", "Linear (1970s)"),
    ]
    present = [(k, lbl) for k, lbl in model_order if k in combined["model"].values]
    y_pos = np.arange(len(present))
    h = 0.36

    v13 = [combined[(combined["fuel_line"].astype(str) == "13") & (combined["model"] == k)]["mse"].mean() for k, _ in present]
    v24 = [combined[(combined["fuel_line"].astype(str) == "24") & (combined["model"] == k)]["mse"].mean() for k, _ in present]

    ax1.barh(y_pos - h/2, v13, height=h, color=PALETTE["blue"], label="Fuel Line 1/3 (with AE3 MDO)")
    ax1.barh(y_pos + h/2, v24, height=h, color=PALETTE["orange"], label="Fuel Line 2/4 (clean HFO)")
    ax1.set_yticks(y_pos)
    ax1.set_yticklabels([lbl for _, lbl in present])
    ax1.invert_yaxis()
    ax1.set_xscale("log")
    ax1.set_xlabel("Test MSE (m³/h)² — Log Scale (Random 75/25 Split)")
    ax1.set_title("(a) Multi-Era Real-Data Leaderboard (F3: 16 Engine Sensors)")
    ax1.set_xlim(1e-4, 1.5e-2)
    for idx, (a, b) in enumerate(zip(v13, v24)):
        if not np.isnan(a):
            ax1.text(a * 1.07, idx - h/2, f"{a:.5f}", va="center", fontsize=7.2, color="#004477")
        if not np.isnan(b):
            ax1.text(b * 1.07, idx + h/2, f"{b:.5f}", va="center", fontsize=7.2, color="#8a5a00")
    ax1.legend(loc="upper right", frameon=True)

    # Panel (b): Feature progression F1 -> F2 -> F3 -> F4 (Line 13)
    fsets = ["F1_rpm_frp", "F2_ecos_3var", "F3_ecos_4var_proxy", "F4_full_telemetry"]
    fset_labels = ["F1: rpm+frp\n(8 cols)", "F2: +exh_t\n(12 cols)", "F3: +TC/PCA\n(16 cols)", "F4: Full Ship\n(29 cols)"]
    x = np.arange(len(fsets))
    for mkey, mlbl, col, fmt in [
        ("ridge_poly_2", "Ridge+Poly(2)", PALETTE["red"], "o--"),
        ("lightgbm", "LightGBM", PALETTE["green"], "s-"),
        ("extra_trees", "Extra Trees", PALETTE["blue"], "^-"),
        ("pytorch_tabresnet", "TabResNet (GPU)", PALETTE["purple"], "D-"),
    ]:
        vals = [df_real[(df_real["fuel_line"].astype(str) == "13") & (df_real["feature_set"] == fs) & (df_real["model"] == mkey)]["mse"].mean() for fs in fsets]
        ax2.plot(x, vals, fmt, color=col, linewidth=2.2, markersize=7, label=mlbl)

    # Overlay TabICLv2 on F1-F3
    tab_x = [0, 1, 2]
    tab_vals = [df_tab[(df_tab["fuel_line"].astype(str) == "13") & (df_tab["feature_set"] == fsets[i]) & (df_tab["regime"] == "Random_75_25")]["mse"].mean() for i in tab_x]
    ax2.plot(tab_x, tab_vals, "*-", color=PALETTE["dark"], linewidth=2.4, markersize=11, label="TabICLv2 (2026 FM, R²=0.99905)")

    ax2.set_xticks(x)
    ax2.set_xticklabels(fset_labels)
    ax2.set_yscale("log")
    ax2.set_ylabel("Test MSE (m³/h)² — Line 1/3 (Log Scale)")
    ax2.set_title("(b) Telemetry Progression: Physical Sensors & Foundation Models")
    ax2.legend(loc="upper right", frameon=True)

    fig.suptitle("Experiment 2 & 5A: 5-Era Empirical Benchmark on Real M/S Birka Stockholm Data (30,622 Samples)", y=1.01)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig3_real_data_benchmark.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig4_temporal_leakage_and_drift():
    reg = pd.read_csv(RESULTS / "exp3_validation_regimes.csv")
    drift = pd.read_csv(RESULTS / "exp3_monthly_drift.csv")

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13.5, 5.3))

    # Panel (a): Validation regime collapse on Line 24 F3 & Line 13 F2
    reg_order = ["Random_75_25", "Day_Blocked_5Fold", "Leave_One_Month_Out", "Forward_Chaining_Monthly", "TimeSeriesSplit_5Fold"]
    reg_labels = ["Random\n75/25", "Day-Blocked\n5-Fold", "Leave-One-\nMonth-Out", "Forward\nChaining", "TimeSeries\nSplit 5-Fold"]
    x = np.arange(len(reg_order))

    sub = reg[(reg["fuel_line"].astype(str) == "24") & (reg["feature_set"] == "F3_ecos_4var_proxy")]
    for mkey, mlbl, col, fmt in [
        ("pytorch_tabresnet", "TabResNet (GPU DL)", PALETTE["green"], "D-"),
        ("ridge_poly_2", "Ridge+Poly(2)", PALETTE["orange"], "o--"),
        ("extra_trees", "Extra Trees", PALETTE["sky"], "^-"),
        ("lightgbm", "LightGBM", PALETTE["blue"], "s-"),
        ("catboost", "CatBoost", PALETTE["red"], "v-"),
    ]:
        vals = [sub[(sub["model"] == mkey) & (sub["regime"] == r)]["mse_mean"].iloc[0] for r in reg_order]
        ax1.plot(x, vals, fmt, color=col, linewidth=2.2, markersize=7, label=mlbl)

    ax1.set_xticks(x)
    ax1.set_xticklabels(reg_labels)
    ax1.set_yscale("log")
    ax1.set_ylabel("Out-of-Sample MSE (m³/h)² — Line 2/4 F3 (Log Scale)")
    ax1.set_title("(a) Temporal Leakage Shock: Tree Models Collapse 9×–34× Out-of-Time")
    ax1.annotate("CatBoost: 33.8× MSE\nLightGBM: 19.0× MSE", xy=(4, 0.0209), xytext=(2.4, 0.015),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=8, color=PALETTE["red"], fontweight="bold")
    ax1.annotate("TabResNet holds steady\n(0.00190 in TSCV)", xy=(4, 0.00190), xytext=(2.15, 0.00042),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["green"]), fontsize=8, color=PALETTE["green"], fontweight="bold")
    ax1.legend(loc="upper left", frameon=True)

    # Panel (b): 11-Month LOMO Drift Timeline (F2_ecos_3var, LightGBM)
    d_sub = drift[(drift["eval_type"] == "LOMO") & (drift["feature_set"] == "F2_ecos_3var") & (drift["model"] == "lightgbm")]
    d13 = d_sub[d_sub["fuel_line"].astype(str) == "13"].sort_values("month")
    d24 = d_sub[d_sub["fuel_line"].astype(str) == "24"].sort_values("month")

    xm = np.arange(len(d13))
    ax2.plot(xm, d13["mse"], "o-", color=PALETTE["blue"], linewidth=2.2, markersize=7, label="Fuel Line 1/3 (LOMO LightGBM)")
    ax2.plot(xm, d24["mse"], "s--", color=PALETTE["orange"], linewidth=2.2, markersize=6, label="Fuel Line 2/4 (LOMO LightGBM)")
    ax2.set_xticks(xm)
    ax2.set_xticklabels([m[2:] for m in d13["month"]], rotation=30)
    ax2.set_yscale("log")
    ax2.set_ylabel("Leave-One-Month-Out MSE (Log Scale)")
    ax2.set_title("(b) 11-Month Drift Forensics: Oct 3–18 AE3 Fuel Switch & Dec ECA Shift")

    ax2.set_ylim(1.5e-4, 5.5e-2)
    oct_idx = list(d13["month"]).index("2014-10")
    oct_mse = float(d13.iloc[oct_idx]["mse"])
    ax2.annotate(f"Oct 3–18: AE3 on HFO!\nMSE={oct_mse:.3f} (R²=0.711)\n100× spike",
                 xy=(oct_idx, oct_mse), xytext=(oct_idx - 4.4, oct_mse * 0.72),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=8, color=PALETTE["red"], fontweight="bold")

    aug_idx = list(d24["month"]).index("2014-08")
    aug_mse = float(d24.iloc[aug_idx]["mse"])
    ax2.annotate("Aug Line 2/4 shift\n(R²=0.973)", xy=(aug_idx, aug_mse), xytext=(aug_idx - 3.3, aug_mse * 1.4),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["orange"]), fontsize=8, color="#9a6300", fontweight="bold")

    dec_idx = list(d13["month"]).index("2014-12")
    dec_mse = float(d13.iloc[dec_idx]["mse"])
    ax2.annotate("Dec ECA\n0.1% S shift", xy=(dec_idx, dec_mse), xytext=(dec_idx - 1.8, dec_mse * 4.0),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["blue"]), fontsize=7.8, color=PALETTE["blue"], fontweight="bold")
    ax2.legend(loc="upper left", frameon=True)

    fig.suptitle("Experiment 3: Temporal Validation Inflation & Real-World Ship Concept Drift (Feb–Dec 2014)", y=1.01)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig4_temporal_leakage_and_drift.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig5_virtual_flow_meter_disaggregation():
    day_df = pd.read_csv(RESULTS / "exp4_day_20140406.csv")
    eng_df = pd.read_csv(RESULTS / "exp4_engine_disaggregation_summary.csv")
    sfoc_df = pd.read_csv(RESULTS / "exp4_sfoc_curves.csv")

    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(15.5, 4.9))

    # Panel (a): 24h stacked disaggregation on 2014-04-06 (Line 2/4, clean HFO)
    ts = pd.to_datetime(day_df["timestamp"])
    hrs = ts.dt.hour + ts.dt.minute / 60.0
    ax1.stackplot(
        hrs,
        day_df["pinam_ae2_m3h"],
        day_df["pinam_ae4_m3h"],
        day_df["pinam_me2_m3h"],
        day_df["pinam_me4_m3h"],
        labels=["AE2 (Virtual)", "AE4 (Virtual)", "ME2 (Virtual)", "ME4 (Virtual)"],
        colors=[PALETTE["sky"], PALETTE["green"], PALETTE["orange"], PALETTE["purple"]],
        alpha=0.82,
    )
    ax1.plot(hrs, day_df["fo_booster_24"], "k-", linewidth=1.8, label="Measured Total (Line 2/4)")
    ax1.set_xlim(0, 23.75)
    ax1.set_xticks([0, 6, 12, 18, 24])
    ax1.set_xlabel("Hour of Day (2014-04-06)")
    ax1.set_ylabel("Fuel Oil Flow (m³/h)")
    ax1.set_title("(a) Virtual Per-Engine Meters (24h Voyage)")
    ax1.set_ylim(0, 1.52)
    ax1.legend(loc="upper left", fontsize=7.4, frameon=True)

    # Panel (b): Autonomous AE3 MDO Anomaly Discovery
    aes = eng_df[eng_df["engine"].str.startswith("ae")].sort_values("engine")
    x = np.arange(len(aes))
    cols = [PALETTE["red"] if e == "ae3" else PALETTE["blue"] for e in aes["engine"]]
    bars = ax2.bar(x, aes["mean_flow_when_running_m3h"], color=cols, width=0.58)
    ax2.set_xticks(x)
    ax2.set_xticklabels([e.upper() for e in aes["engine"]])
    ax2.set_ylabel("PI-NAM Mean HFO Flow When Running (m³/h)")
    ax2.set_title("(b) Autonomous MDO Discovery: AE3 (Not AE2!)")
    ax2.set_ylim(0, 0.39)
    for bar, (_, r) in zip(bars, aes.iterrows()):
        corr_str = f"r = {r['corr_with_power_el_running']:.2f}"
        lbl = f"{r['mean_flow_when_running_m3h']:.3f}\n({corr_str})"
        ax2.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.012, lbl, ha="center", va="bottom",
                 fontsize=7.8, fontweight="bold" if r["engine"] == "ae3" else "normal",
                 color=PALETTE["red"] if r["engine"] == "ae3" else PALETTE["dark"])
    ax2.annotate("AE3 burns unmeasured MDO\n(ECOS 2018 p.4 misstated AE2!)",
                 xy=(2, 0.095), xytext=(1.92, 0.19), ha="center",
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=7.8, color=PALETTE["red"], fontweight="bold")

    # Panel (c): Independent Thermodynamic SFOC Validation vs unseen AE_PowerEl
    for eng, col, marker, lbl in [
        ("ae1", PALETTE["blue"], "o-", "AE1 (Line 1/3)"),
        ("ae2", PALETTE["orange"], "s-", "AE2 (Line 2/4)"),
        ("ae4", PALETTE["green"], "D-", "AE4 (Line 2/4)"),
    ]:
        sub = sfoc_df[(sfoc_df["engine"] == eng) & (sfoc_df["load_mid_kw"] >= 500)].sort_values("load_mid_kw")
        ax3.plot(sub["load_mid_kw"], sub["sfoc_median_gkwh"], marker, color=col, linewidth=2.0, markersize=5, label=lbl)
        if eng == "ae4":
            ax3.fill_between(sub["load_mid_kw"], sub["sfoc_p25_gkwh"], sub["sfoc_p75_gkwh"], color=col, alpha=0.18, label="AE4 IQR (25th–75th)")

    ax3.axhspan(210, 230, color=PALETTE["gray"], alpha=0.12, label="Wärtsilä Design SFOC Band")
    ax3.set_xlabel("Unseen Independent Electrical Load P_el (kW)")
    ax3.set_ylabel("Derived SFOC (g HFO / kWh)")
    ax3.set_title("(c) Independent Thermodynamic SFOC Validation")
    ax3.set_ylim(200, 325)
    ax3.legend(loc="upper right", fontsize=7.5, frameon=True)

    fig.suptitle("Experiment 4: PI-NAM Virtual Per-Engine Flow Meters, AE3 MDO Correction & Thermodynamic SFOC", y=1.02)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig5_virtual_flow_meter_disaggregation.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig6_foundation_ship_energy_model():
    fs_df = pd.read_csv(RESULTS / "exp5a_fewshot_coldstart.csv")
    tr_df = pd.read_csv(RESULTS / "exp5b_voyage_20140406_trace.csv")
    bs_json = json.loads((RESULTS / "exp6_operational_backsim.json").read_text())

    fig, (ax1, ax2, ax3) = plt.subplots(1, 3, figsize=(15.5, 4.9))

    # Panel (a): Few-shot cold-start onboarding (Line 13 F3)
    sub = fs_df[(fs_df["fuel_line"].astype(str) == "13") & (fs_df["feature_set"] == "F3_ecos_4var_proxy")]
    shots = [96, 288, 672, 2880, 8000]
    shot_lbls = ["1d\n(96)", "3d\n(288)", "1w\n(672)", "1mo\n(2.9k)", "3mo\n(8k)"]
    x = np.arange(len(shots))
    for mkey, mlbl, col, fmt in [
        ("tabicl_v2", "TabICLv2 (Zero-Tune FM)", PALETTE["red"], "*-"),
        ("pytorch_tabresnet", "TabResNet (GPU DL)", PALETTE["green"], "D-"),
        ("extra_trees", "Extra Trees", PALETTE["sky"], "^-"),
        ("lightgbm", "LightGBM", PALETTE["blue"], "s-"),
    ]:
        vals = [sub[(sub["model"] == mkey) & (sub["n_train"] == n)]["mse"].iloc[0] for n in shots]
        ax1.plot(x, vals, fmt, color=col, linewidth=2.2, markersize=8 if mkey == "tabicl_v2" else 6, label=mlbl)
    ax1.set_xticks(x)
    ax1.set_xticklabels(shot_lbls)
    ax1.set_yscale("log")
    ax1.set_ylim(8e-4, 2e-1)
    ax1.set_xlabel("Chronological Training Context Size (Samples)")
    ax1.set_ylabel("Future Summer Cruise MSE (May–Sep 2014)")
    ax1.set_title("(a) Cold-Start Ship Onboarding (Zero Tuning)")
    ax1.annotate("3 days: TabICL 4.3×–5.0×\nbetter than trees", xy=(1, 0.0117), xytext=(1.1, 0.0022),
                 arrowprops=dict(arrowstyle="->", color=PALETTE["red"]), fontsize=7.8, color=PALETTE["red"], fontweight="bold")
    ax1.legend(loc="upper right", fontsize=7.3, frameon=True)

    # Panel (b): Zero-shot Chronos-2 whole-ship fuel forecast on 2014-04-06
    ts = pd.to_datetime(tr_df["timestamp"])
    hrs = ts.dt.hour + ts.dt.minute / 60.0
    ax2.fill_between(hrs, tr_df["fo_total_chronos2_cov_p10"], tr_df["fo_total_chronos2_cov_p90"],
                     color=PALETTE["blue"], alpha=0.22, label="Chronos-2 Cov 80% PI (PICP=80.0%)")
    ax2.plot(hrs, tr_df["fo_total_true"], "k-", linewidth=2.0, label="Actual Ship Fuel (fo_total)")
    ax2.plot(hrs, tr_df["fo_total_chronos2_cov_p50"], "--", color=PALETTE["blue"], linewidth=1.8, label="Chronos-2 Cov p50 (R²=0.980)")
    ax2.plot(hrs, tr_df["fo_total_naive24h"], ":", color=PALETTE["gray"], linewidth=1.5, label="Seasonal Naive 24h (R²=0.288)")
    ax2.set_xlim(0, 23.75)
    ax2.set_xticks([0, 6, 12, 18, 24])
    ax2.set_xlabel("Hour of Day (Held-Out Voyage 2014-04-06)")
    ax2.set_ylabel("Whole-Ship Total HFO Flow (m³/h)")
    ax2.set_title("(b) Zero-Shot Probabilistic Ship Energy Forecast")
    ax2.set_ylim(-0.08, 2.35)
    ax2.legend(loc="upper left", fontsize=7.2, frameon=True)

    # Panel (c): Counterfactual Operational Back-Simulation Savings
    d_opt = bs_json["dispatch_optimization"]
    pols = [
        ("Policy A\nSame Engines\nLoad Share", d_opt["policy_a_load_share_savings"]),
        ("Policy B1\nSame Redundancy k\nOpt Engine+Load", d_opt["policy_b1_same_k_opt_engine_savings"]),
        ("Policy B2\nSafety-Constrained\nDP Consolidation", d_opt["policy_b2_uc_consolidation_savings"]),
    ]
    px = np.arange(len(pols))
    co2_vals = [p[1]["annual_co2_avoided_tonnes"] for p in pols]
    eur_vals = [p[1]["annual_total_economic_saved_eur"] / 1000.0 for p in pols]
    fuel_vals = [p[1]["annual_fuel_saved_tonnes"] for p in pols]

    w = 0.35
    b_co2 = ax3.bar(px - w/2, co2_vals, width=w, color=PALETTE["green"], label="CO₂ Avoided (t/year)")
    ax3_r = ax3.twinx()
    ax3_r.spines["top"].set_visible(False)
    b_eur = ax3_r.bar(px + w/2, eur_vals, width=w, color=PALETTE["orange"], label="Savings (k€/year, Fuel+ETS)")

    ax3.set_xticks(px)
    ax3.set_xticklabels([p[0] for p in pols], fontsize=8)
    ax3.set_ylabel("Annual CO₂ Avoided (tonnes / year)", color=PALETTE["green"])
    ax3_r.set_ylabel("Annual Economic Savings (kEUR / year)", color="#a66800")
    ax3.set_ylim(0, 300)
    ax3_r.set_ylim(0, 75)
    ax3.set_title("(c) 319-Day Operational Back-Simulation Impact")
    for bar, fv, cv in zip(b_co2, fuel_vals, co2_vals):
        ax3.text(bar.get_x() + bar.get_width()/2, cv + 5, f"{cv:.0f}t CO₂\n({fv:.0f}t HFO)", ha="center", va="bottom", fontsize=7.2, color="#00664b", fontweight="bold")
    for bar, ev in zip(b_eur, eur_vals):
        ax3_r.text(bar.get_x() + bar.get_width()/2, ev + 1.5, f"€{ev:.1f}k", ha="center", va="bottom", fontsize=7.5, color="#8a5a00", fontweight="bold")

    fig.suptitle("Experiment 5 & 6: 2026 Foundation Models & Real-World Maritime Operational Value", y=1.02)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig6_foundation_ship_energy_model.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def fig7_three_eras_meta_comparison():
    fig, ax = plt.subplots(figsize=(12.5, 5.0))
    ax.axis("off")

    eras = [
        {
            "title": "ACT I: 5-Year Human PhD\n(Ahlgren & Thern, ECOS 2018)",
            "color": "#DCEEF8",
            "edge": PALETTE["blue"],
            "items": [
                "• Real M/S Birka telemetry (30,622 × 15m)",
                "• 40h CPU training on Xeon (TPOT + AutoSklearn)",
                "• Best real R² = 0.99859 (TPOT Test 29)",
                "• Flaws found by audit:",
                "   - Swapped r2_score(y_pred, y_true) bug",
                "   - Random 75/25 split leaks time series",
                "   - Paper p.4 misstated AE2 vs AE3 on MDO",
            ],
        },
        {
            "title": "ACT II: AI Re-enactment\n(Claude Opus 4.5, Jan 2026)",
            "color": "#FDE8DC",
            "edge": PALETTE["red"],
            "items": [
                "• Claimed data missing → built synthetic DGP",
                "• Quadratic DGP → Poly(d=2) oracle mirage",
                "• Unexecuted Rev 2.0: phantom Table III/IV",
                "• Skipped TPOT & AutoGluon; uncalled sig test",
                "• Misquoted ECOS: '0.992', 'rpm+frp', 'no NNs'",
                "• Value: fast (~45m) conceptual critique",
                "• Risk: persuasive unverified artifacts",
            ],
        },
        {
            "title": "ACT III: Empirical Audit & Discovery\n(Gemini 4 Neon + Colab T4, Dec 2026)",
            "color": "#DFF5EA",
            "edge": PALETTE["green"],
            "items": [
                "• Recovered real data (8.88e-16 match to 2018)",
                "• 14-model × 5-era benchmark + AutoGluon 1.6",
                "• TabICLv2 record: R²=0.99905 (zero tuning)",
                "• Exposed 9×–34× tree temporal leakage collapse",
                "• PI-NAM virtual meters: AE3 MDO + ±1.4 g/kWh SFOC",
                "• Chronos-2 zero-shot: R²=0.980, 80.0% calibration",
                "• Back-sim: 79t HFO / 246t CO₂ / €60.7k saved/yr",
            ],
        },
    ]

    xs = [0.02, 0.365, 0.71]
    w = 0.27
    for x0, e in zip(xs, eras):
        box = matplotlib.patches.FancyBboxPatch(
            (x0, 0.06), w, 0.84,
            boxstyle="round,pad=0.012,rounding_size=0.025",
            facecolor=e["color"], edgecolor=e["edge"], linewidth=2.2,
            transform=ax.transAxes,
        )
        ax.add_patch(box)
        ax.text(x0 + w/2, 0.82, e["title"], ha="center", va="center", fontsize=10.0, fontweight="bold", color=e["edge"], transform=ax.transAxes)
        ax.plot([x0 + 0.015, x0 + w - 0.015], [0.73, 0.73], color=e["edge"], linewidth=1.2, alpha=0.6, transform=ax.transAxes)
        body = "\n".join(e["items"])
        ax.text(x0 + 0.012, 0.69, body, ha="left", va="top", fontsize=8.1, color=PALETTE["dark"], linespacing=1.55, transform=ax.transAxes)

    # Arrows between acts
    for xa, xb in [(0.305, 0.350), (0.650, 0.695)]:
        ax.annotate("", xy=(xb, 0.48), xytext=(xa, 0.48),
                    arrowprops=dict(arrowstyle="->", lw=2.5, color=PALETTE["dark"]), xycoords="axes fraction")

    fig.suptitle("Eight Years, Three Eras: From PhD AutoML to Unverified AI Re-enactment to Verified AI Science", fontsize=12.5, fontweight="bold", y=0.98)
    fig.tight_layout()
    fig.savefig(FIGURES / "fig7_three_eras_meta_comparison.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def main():
    print("Generating 7 publication figures in v3/figures/ ...")
    fig1_polynomial_mirage()
    fig2_phantom_verification_audit()
    fig3_real_data_benchmark()
    fig4_temporal_leakage_and_drift()
    fig5_virtual_flow_meter_disaggregation()
    fig6_foundation_ship_energy_model()
    fig7_three_eras_meta_comparison()
    print("All 7 figures generated successfully!")


if __name__ == "__main__":
    main()
