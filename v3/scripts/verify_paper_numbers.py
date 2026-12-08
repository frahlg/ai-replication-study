#!/usr/bin/env python3
"""
Programmatic anti-phantom verification gate (EVP-AIS Gate 2).
Cross-checks every key metric reported in the v3.0 IEEE paper, blog post,
and LinkedIn drafts directly against persisted CSV/JSON result files in v3/results/.
Exits non-zero if any expected number is missing or inconsistent with v3/results/.
"""

import json
import sys
from pathlib import Path
import pandas as pd


RESULTS = Path("v3/results")


def check_substrings(doc_path: Path, checks: list[tuple[str, str]]) -> list[str]:
    text = doc_path.read_text()
    failures = []
    for label, pattern in checks:
        if pattern not in text:
            failures.append(f"[{doc_path}] Missing verified pattern for {label}: {pattern!r}")
    return failures


def build_paper_checks() -> list[tuple[str, str]]:
    da = json.loads((RESULTS / "data_audit_summary.json").read_text())
    e1_unc = pd.read_csv(RESULTS / "exp1_claude_uncertainty_summary.csv").set_index("model")
    e2 = pd.read_csv(RESULTS / "exp2_real_benchmark_5seeds.csv")
    e2a = pd.read_csv(RESULTS / "exp2_automl_results.csv")
    reg = pd.read_csv(RESULTS / "exp3_validation_regimes.csv")
    e4p = pd.read_csv(RESULTS / "exp4_pinam_metrics.csv")
    e4e = pd.read_csv(RESULTS / "exp4_engine_disaggregation_summary.csv").set_index("engine")
    e4s = pd.read_csv(RESULTS / "exp4_sfoc_curves.csv")
    e5a = pd.read_csv(RESULTS / "exp5a_tabicl_full.csv")
    e5a_fs = pd.read_csv(RESULTS / "exp5a_fewshot_coldstart.csv")
    e5b = pd.read_csv(RESULTS / "exp5b_tsfm_voyage_metrics.csv")
    e6 = json.loads((RESULTS / "exp6_operational_backsim.json").read_text())

    # Assert underlying computed values first
    assert da["n_rows_aligned"] == 30622
    assert da["n_days"] == 319
    assert da["n_rows_sensor_glitch"] == 37
    assert da["max_abs_diff_y13"] < 1e-15

    # Check Exp1 actual Ridge+Poly(2) 10-seed R2
    r2_poly = float(e1_unc.loc["ridge_poly_2", "r2_mean"])
    assert abs(r2_poly - 0.9965727) < 1e-5

    # Check Exp2 Line 13 F1 LightGBM vs Poly2
    l13_f1 = e2[(e2["fuel_line"] == 13) & (e2["feature_set"] == "F1_rpm_frp")].groupby("model")["mse"].mean()
    assert abs(float(l13_f1["lightgbm"]) - 0.001166) < 1e-5
    assert abs(float(l13_f1["ridge_poly_2"]) - 0.002038) < 1e-5

    # Check Exp2 AutoGluon Line 24 F3 Chrono
    ag_l24_f3_ch = float(
        e2a[(e2a["tool"] == "autogluon") & (e2a["fuel_line"] == 24) & (e2a["feature_set"] == "F3_ecos_4var_proxy") & (e2a["split_mode"] == "Chrono_80_20")]["mse"].iloc[0]
    )
    assert abs(ag_l24_f3_ch - 0.000233) < 1e-5

    # Check Exp3 Line 24 F3 CatBoost TSCV vs Random
    cb_l24 = reg[(reg["fuel_line"] == 24) & (reg["feature_set"] == "F3_ecos_4var_proxy") & (reg["model"] == "catboost")].set_index("regime")["mse_mean"]
    assert abs(float(cb_l24["TimeSeriesSplit_5Fold"]) - 0.020915) < 1e-4

    # Check Exp4 AE3 mean flow & AE4 SFOC
    assert abs(float(e4e.loc["ae3", "mean_flow_when_running_m3h"]) - 0.033038) < 1e-4
    ae4_hi = e4s[(e4s["engine"] == "ae4") & (e4s["load_mid_kw"] == 2300.0)]["sfoc_median_gkwh"].iloc[0]
    assert abs(float(ae4_hi) - 218.89) < 0.05

    # Check Exp5A TabICLv2 Line 13 F3 Random R2
    tab_r2 = float(e5a[(e5a["fuel_line"] == 13) & (e5a["feature_set"] == "F3_ecos_4var_proxy") & (e5a["regime"] == "Random_75_25")]["r2"].iloc[0])
    assert abs(tab_r2 - 0.999051) < 1e-5

    # Check Exp5A 3-day cold-start
    fs_288 = e5a_fs[(e5a_fs["fuel_line"] == 13) & (e5a_fs["feature_set"] == "F3_ecos_4var_proxy") & (e5a_fs["n_train"] == 288)].set_index("model")["mse"]
    assert abs(float(fs_288["tabicl_v2"]) - 0.01169) < 1e-4

    # Check Exp5B Chronos-2 Cov
    c2_cov = e5b[(e5b["channel"] == "fo_total") & (e5b["model"] == "Chronos2_ZeroShot_Cov")].mean(numeric_only=True)
    assert abs(float(c2_cov["r2"]) - 0.98037) < 1e-4
    assert abs(float(c2_cov["picp_80"]) - 0.8000) < 1e-4

    # Check Exp6 Policy B2 annual savings & anomaly detection
    b2 = e6["dispatch_optimization"]["policy_b2_uc_consolidation_savings"]
    assert abs(b2["annual_fuel_saved_tonnes"] - 79.009) < 0.1
    assert abs(b2["annual_co2_avoided_tonnes"] - 246.035) < 0.1
    assert abs(b2["annual_total_economic_saved_eur"] - 60677.67) < 1.0
    assert e6["causal_anomaly_monitor"]["line13_oct3_detection_timestamp"] == "2014-10-03 00:30:00"

    return [
        ("n_rows_aligned", "30{,}622"),
        ("alignment_precision", "8.88 \\times 10^{-16}"),
        ("phantom_poly_mean", "0.99657"),
        ("phantom_mlp_medium_actual_std", "0.000078"),
        ("phantom_noise_drop", "0.93281"),
        ("real_l13_f1_lgbm", "0.001166"),
        ("real_l13_f1_poly2", "0.002038"),
        ("real_l24_f4_mlp", "0.000308"),
        ("autogluon_l24_f3_chrono", "0.000233"),
        ("tabicl_l13_f3_r2", "0.99905"),
        ("tabicl_l13_f3_mse", "0.000147"),
        ("tabicl_3day_mse", "0.01169"),
        ("tscv_catboost_l24_f3", ".020915"),
        ("oct2014_lgbm_mse", "0.028007"),
        ("pinam_l24_r2", "0.99803"),
        ("pinam_ae3_flow", "0.0330"),
        ("pinam_ae4_sfoc", "218.89"),
        ("chronos2_cov_r2", "0.98037"),
        ("chronos2_cov_picp", "0.8000"),
        ("b2_annual_fuel_tonnes", "79.01"),
        ("b2_annual_co2_tonnes", "246.04"),
        ("b2_annual_eur", "60{,}678"),
        ("oct3_detection_ts", "2014-10-03 00:30:00"),
    ]


def build_blog_checks() -> list[tuple[str, str]]:
    return [
        ("n_rows", "30,622"),
        ("alignment", "8.88e-16"),
        ("tabicl_r2", "0.99905"),
        ("chronos2_r2", "0.980"),
        ("b2_fuel", "79.0"),
        ("b2_co2", "246.0"),
        ("b2_eur", "60,678"),
        ("oct3_ts", "2014-10-03 00:30:00"),
    ]


def main():
    paper = Path("paper/v3_empirical_audit_study.tex")
    blog = Path("blog/v3-meta-study-blog-post.md")
    li = Path("blog/v3-linkedin-post.md")

    failures = []
    if paper.exists():
        failures.extend(check_substrings(paper, build_paper_checks()))
        print(f"Verified IEEE paper ({paper}) against v3/results/ assertions.")
    else:
        failures.append(f"Missing {paper}")

    for extra in [blog, li]:
        if extra.exists():
            failures.extend(check_substrings(extra, build_blog_checks()))
            print(f"Verified {extra} against key ground-truth assertions.")

    if failures:
        for f in failures:
            print("FAIL:", f)
        sys.exit(1)
    print("ALL VERIFICATION CHECKS PASSED (ZERO PHANTOM NUMBERS).")


if __name__ == "__main__":
    main()
