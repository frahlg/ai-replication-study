# One Year Later: Auditing Our Viral AI Replication Study, Recovering the Real Ship Data, and Building Foundation-Model Digital Twins with Gemini 4 Neon

*How a December 2026 empirical audit of a January 2026 Claude Opus 4.5 study on M/S Birka Stockholm uncovered a synthetic "Polynomial Mirage," exposed phantom manuscript tables, solved an 8-year-old engine mystery, and demonstrated EUR 60,678/year in verified vessel savings.*

**Full Paper:** [Read the IEEE v3.0 Audit & Discovery Paper (PDF)](../paper/v3_empirical_audit_study.pdf) | **v3 Scripts & Results:** [`v3/`](../v3/)

---

In **January 2026**, a replication study went viral on LinkedIn: Anthropic's Claude Opus 4.5 autonomously re-enacted five years of human PhD AutoML research ([Ahlgren & Thern, ECOS 2018](../paper/original_ahlgren_thern_2018.pdf)) on ship fuel prediction in roughly 45 minutes. Its headline conclusion was intoxicatingly clean: *simple second-degree polynomial regression (`Ridge+Poly(2)`, $R^2 = 0.9963 \pm 0.0005$) beats modern gradient boosting and deep neural networks, and random 75/25 splits leak temporal autocorrelation.*

One year later, in **December 2026**, we asked **Gemini 4 Neon**—armed with primary-source research discipline and remote **Google Colab Tesla T4 GPUs**—not merely to rerun that code, but to trace back to the bedrock raw data, challenge every claim in both the 2018 PhD paper and the January 2026 AI study, and test whether 2026 frontier **foundation models** can turn historical cruise-ship sensors into an operational ship energy twin.

What emerged was a textbook case study in why **persuasive AI synthesis is not empirical science**—and what becomes possible when agentic AI is forced through strict cryptographic and programmatic verification.

![Eight Years, Three Research Eras](../v3/figures/fig7_three_eras_meta_comparison.png)

---

## Act I: Primary Data Archaeology — Recovering Every Bit from 2014

Claude Opus 4.5 reported in January 2026 that the original M/S *Birka Stockholm* engine-room dataset was missing, forcing it to write a synthetic simulator (`experiments/data_generator.py`).

A 30-second search of the original author's two public GitHub repositories (`frahlg/Ecos2015PaperExtension` and `frahlg/ML-FO_Flow`) proved otherwise. Both the raw MATLAB archive (`raw_reading.mat`, 30,623 × 144) and the 2018 AutoML input spreadsheet (`data1.xlsx`, 30,624 rows) were still online. Shifting `data1.xlsx` by 2 header/alignment rows aligns all **`30,622` 15-minute observations** (`2014-02-01 00:30:00` to `2014-12-16 23:45:00`, 319 days, 11 months) to **`raw_reading.mat`** with a maximum floating-point deviation of **`8.88e-16` m³/h** (`r = 0.9999999999999999`).

Auditing the 2018 primary artifacts also uncovered three previously undocumented quirks in the human PhD era:
1. **`r2_score(predictions, y_test)` argument reversal:** The 2018 evaluation script swapped `y_true` and `y_pred`, distorting weak linear scores slightly (`0.846` vs. true `0.866` on `rpm`-only) while barely perturbing top runs (`0.99859` TPOT Test 29).
2. **Neural networks *were* explored in 2018:** The January 2026 study claimed the 2018 authors "never tried neural networks," yet `frahlg/ML-FO_Flow` contains `torch_nn.ipynb`—early PyTorch experiments from Fredrik Ahlgren's doctoral era.
3. **The AE2 vs. AE3 typo in ECOS 2018 (p. 4):** The printed 2018 paper stated that auxiliary engine *AE2* burned unmeasured marine diesel oil (MDO). Sibling MATLAB scripts (`BirkaEA_fuel_consumption_correction_AE3onDiesel.m`), fuel-rack logs, and `AE3_Tfuel` temperatures (`32.0°C` unheated MDO vs. `103–107°C` heated HFO on AE1/AE2/AE4) prove it was actually **AE3**.

---

## Act II: Forensic Audit of Claude Opus 4.5 (v2.0)

Before running new benchmarks, we executed the January 2026 repository verbatim. Three major methodological failures surfaced immediately:

### 1. The Polynomial Mirage (Synthetic DGP Circularity)
Claude's `data_generator.py` generated fuel consumption purely from linear and quadratic polynomials in `rpm`, `frp`, and `exh_t` plus Gaussian noise (`noise_std = 0.02`). Unsurprisingly, `Ridge+Poly(d=2)` won on a universe built out of degree-2 polynomials (`MSE = 0.000479`). When we built counterfactual physics-grounded generators (`DGP-B` cubic Willans law, `DGP-C` booster pump step-drift, `DGP-D` unmeasured MDO engine), `Ridge+Poly(2)` immediately fell to **dead last among all nonlinear models**, while PyTorch MLP, CatBoost, and LightGBM won.

![The Polynomial Mirage on Real Data and Counterfactual DGPs](../v3/figures/fig1_polynomial_mirage.png)

### 2. Phantom Verification in Revision 2.0 Tables III & IV
When we actually executed Claude's `run_uncertainty_analysis.py` (`n_seeds=10`) and `sensitivity_analysis.py`, **none of the headline claims in Revision 2.0 Tables III and IV matched reality**:
* **4 out of 6 claimed model means in Table III fall strictly outside the actual 10-seed `[min, max]` interval** when you run Claude's own script (`Ridge+Poly(2)` claimed `0.9963 ± 0.0005` vs. actual `0.99657 ± 0.000054`, `[0.99648, 0.99665]`). Standard deviations were inflated **`3.9×` to `12.8×`**.
* **Table IV claimed ±50% noise shifts R² by ±0.003.** Actually running `sensitivity_analysis.py` drops `Ridge+Poly(2)` from `0.99870` (`noise_std=0.01`) to `0.93281` (`noise_std=0.10`)—a **`0.0659` drop (`22×` larger)**. Meanwhile, coefficient perturbation (`0.0–0.3`) barely moves OLS (`0.000023` span, `>200×` smaller than claimed).
* **Silent AutoML skips & uncalled buggy significance test:** `run_tpot=False` and `run_autogluon=False` were disabled in `run_replication.py`, while `run_significance_test()` in `run_uncertainty_analysis.py` was never called by `main()` and used `replace=True` bootstrap resampling over 5 CV folds fed into a paired t-test.

![Phantom Table III and IV Verification Audit](../v3/figures/fig2_phantom_verification_audit.png)

---

## Act III: Real-Data Leaderboard, Temporal Collapse, and Virtual Flow Meters

Evaluating **14 models across 5 eras + AutoGluon 1.6.3** directly on the real `30,622`-row dataset across four sensor tiers (`F1` `rpm+frp` up to `F4` 29-channel ship telemetry) inverts the January 2026 ranking completely:

* On `F1` (`rpm+frp`, Line 1/3), **LightGBM** (`MSE = 0.001166`, `R² = 0.99251`) and **Extra Trees** (`0.001206`) cut MSE by **42.8%** compared to `Ridge+Poly(2)` (`0.002038`, `R² = 0.98690`). Removing 37 sensor-glitch rows leaves the tree advantage completely intact (`Extra Trees 0.000466` vs. `Poly(2) 0.001659` on `F2`).
* On **F3 (16 engine sensors)**, 2026's in-context tabular foundation model **`TabICLv2`** sets a zero-tuning state of the art: **`R² = 0.99905` (`MSE = 0.000147`)** on Line 1/3 and **`0.000179`** on Line 2/4 (`4.7 s` on T4 GPU), beating 2018 TPOT (`0.000385`), Extra Trees (`0.000385`), LightGBM (`0.000397`), and AutoGluon 1.6.3 (`0.000434`).

![5-Era Empirical Benchmark on Real M/S Birka Stockholm Data](../v3/figures/fig3_real_data_benchmark.png)

### Temporal Leakage Exposes 9×–34× Tree Collapse — and an October 2014 Operational Mystery
Evaluating five validation regimes (`Random 75/25`, `Day-Blocked 5-Fold`, `Leave-One-Month-Out`, `Forward Chaining`, `TimeSeriesSplit 5-Fold`) exposes a structural weakness neither earlier paper diagnosed cleanly: **decision-tree ensembles cannot extrapolate out-of-distribution along seasonal drift**. On Line 2/4 `F3`, CatBoost MSE explodes **`33.8×`** (`0.000622 → 0.020915`) and LightGBM explodes **`19.0×`** (`0.007966`), whereas `PyTorch TabResNet` holds nearly flat out-of-time (`0.001903`, `3.5×` in TSCV; `0.000608`, `1.13×` in LOMO).

Monthly LOMO residuals pinpoint a **`100×` MSE spike on Line 1/3 in October 2014 (`MSE = 0.028007`, `R² = 0.7108`)**. Isolating pure-AE3 runtime reveals why: between **`2014-10-03` and `2014-10-18`**, while AE1 was mostly offline, AE3 temporarily burned HFO through meter 1/3 (`0.271–0.405 m³/h` vs. `0.0035 m³/h` in every other month)—an unplanned operational fuel switch invisible to fuel-rack (`frp`) sensors alone.

![Temporal Leakage Collapse and 11-Month Drift Forensics](../v3/figures/fig4_temporal_leakage_and_drift.png)

### PI-NAM: Turning 2 Shared Flow Meters into 8 Virtual Engine Meters
Because *Birka Stockholm* meters only two shared booster lines across eight engines, we trained a **Physics-Informed Neural Additive Model (PI-NAM)** enforcing non-negative additive per-engine flows ($\text{rpm}_e > 50$) while **withholding generator electrical power (`AE_PowerEl`) completely from training**:
* Day-blocked OOF accuracy hits **`R² = 0.99637`** (Line 1/3) and **`R² = 0.99803`** (Line 2/4).
* PI-NAM *autonomously* discovers AE3 is the unmeasured MDO engine (`0.0330 m³/h`, `r = -0.24` vs. AE1/AE2/AE4 `0.286–0.300 m³/h`, `r = 0.95–1.00`).
* Dividing PI-NAM's predicted fuel flow by unseen `AE_PowerEl` recovers textbook Specific Fuel Oil Consumption curves: **`218.89 ± 1.37 g HFO/kWh`** on AE4 at high load (`2,200–2,400 kW`).

![PI-NAM Virtual Per-Engine Flow Meters and SFOC Validation](../v3/figures/fig5_virtual_flow_meter_disaggregation.png)

---

## Foundation Models Meet a Decade-Old PhD Vision

> *"These ideas already existed back during my PhD work many years ago—being inspired by deep learning and machine learning to leverage modern foundation models within generative AI to improve this and create a holistic ship energy model."* — **Fredrik Ahlgren** (original ECOS 2018 PhD author)

In Experiment 5A & 5B on Colab T4, 2026 foundation models turn that long-standing vision into reality without per-ship hyperparameter tuning:
* **3-Day Cold-Start Ship Onboarding (`TabICLv2`):** Given just **3 days (`288` rows)** of early February data to predict future May–September summer voyages, zero-tune `TabICLv2` reaches `MSE = 0.01169`—**`4.3×` to `5.0×` better** than Extra Trees (`0.05008`) and LightGBM (`0.05801`), while `Ridge+Poly(2)` blows up catastrophically (`513.81`).
* **Zero-Shot 24-Hour Probabilistic Voyage Forecasting (`Chronos-2` & `TimesFM 2.5`):** Across 20 held-out Baltic cruises (`96 × 15-min` horizon), zero-shot `Chronos-2` with future route covariates achieves **`R² = 0.98037`** (`RMSE = 0.09365 m³/h`, `3.84%` daily bunker error vs. `17.91%` naive) and **exact `80.00%` prediction-interval calibration (`PICP_80 = 0.8000`)**—unlike locally trained LightGBM quantile regression, which is severely overconfident (`60.21%` coverage). On purely endogenous speed prediction (`ship_speed`), zero-shot `TimesFM 2.5` leads at `R² = 0.6707`.

![2026 Foundation Models and 319-Day Counterfactual Operational Impact](../v3/figures/fig6_foundation_ship_energy_model.png)

---

## From Benchmarks to the Bridge: 319-Day Counterfactual Back-Simulation

High $R^2$ is academic unless it saves bunker fuel, carbon, or engine wear on a real ship. Back-simulating a safety-constrained digital twin across all **319 recorded days** (`exp6_operational_backsim.py`, pricing HFO at EUR 550/t + 2026 EU ETS carbon at EUR 70/t CO₂) delivers concrete operational numbers:

* **Policy A (Optimal continuous load sharing across unchanged running engines):** Saves `26.6 t HFO/yr` (`0.72%`), `83.0 t CO₂/yr`, and **EUR 20,459/yr**.
* **Policy B1 (Optimal unit selection keeping identical spinning reserve count `k(t)`):** Saves `52.9 t HFO/yr` (`1.43%`), `164.8 t CO₂/yr`, and **EUR 40,636/yr**.
* **Policy B2 (Safety-Constrained Dynamic Programming Unit Commitment—`≤85%` MCR cap, mandatory `≥2` AEs in Stockholm archipelago windows):** Saves **`79.0 t HFO/yr` (`2.14%`)**, avoids **`246.0 t CO₂/yr`**, and saves **EUR 60,678/yr** while **cutting annual auxiliary engine starts by 64%** (`2,881 → 1,037` starts).
* **Sub-Hour Causal Valve/Fuel-Switch Detection:** A forward-causal `TabResNet` CUSUM monitor flags the October 3 AE3 HFO switch at **`2014-10-03 00:30:00`**—just **30 minutes** after onset—quantifying **`51.50 m³` (`47.38 t HFO`, `147.55 t CO₂`)** of unattributed Line 1/3 burn over Oct 3–18.

---

## Reproducibility & What Comes Next

Every figure, table, and claim in this study is backed by executed code, Colab T4 notebooks ([`v3/notebooks/colab_execution_log.ipynb`](../v3/notebooks/colab_execution_log.ipynb)), SHA-256 checksums ([`v3/results/provenance_manifest.json`](../v3/results/provenance_manifest.json)), and an automated assertion script ([`v3/scripts/verify_paper_numbers.py`](../v3/scripts/verify_paper_numbers.py)). All original January 2026 Claude v2 files remain untouched in place for full historical transparency.

The lesson from Act I (5-year human PhD) → Act II (45-min unverified AI re-enactment) → Act III (verified agentic + foundation-model discovery) is clear: **AI coding agents don't replace scientific rigor—they multiply it, *only* when locked down by primary data, real GPUs, physical conservation laws, and zero-phantom verification.**
