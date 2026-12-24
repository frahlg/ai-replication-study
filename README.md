# When AI Replicates Science

**Version 3.0 (December 2026): Empirical Forensic Audit, Foundation-Model Ship Energy Twins & Operational Back-Simulation** *(by Fredrik Ahlgren & Gemini 4 Neon via Google Colab Tesla T4)*

[![v3.0 Paper](https://img.shields.io/badge/v3.0%20Paper-IEEE%20PDF-red)](paper/v3_empirical_audit_study.pdf)
[![v3.0 Blog](https://img.shields.io/badge/v3.0%20Blog-Audit%20%26%20Discovery-brightgreen)](blog/v3-meta-study-blog-post.md)
[![v3.0 LinkedIn](https://img.shields.io/badge/v3.0%20LinkedIn-EN%20%26%20SV-blue)](blog/v3-linkedin-post.md)
[![Original](https://img.shields.io/badge/Original-ECOS%202018-green)](paper/original_ahlgren_thern_2018.pdf)
[![v2.0 Paper](https://img.shields.io/badge/v2.0%20Archive-Claude%20Opus%204.5-lightgrey)](paper/ai_replication_study.pdf)

> **v3.0 Headline Summary:** Auditing the January 2026 Claude Opus 4.5 study against the recovered primary M/S *Birka Stockholm* telemetry (`n = 30,622`, bit-exact `8.88e-16` match between `raw_reading.mat` and `data1.xlsx`) exposes a synthetic **"Polynomial Mirage"**, **"Phantom Tables III & IV"** (4/6 claimed means outside 10-seed `[min, max]`, noise drop `22×` understated), an inverted `r2_score` bug and AE2/AE3 p. 4 misstatement in ECOS 2018, and `9×–34×` out-of-time tree collapse. Extending Fredrik Ahlgren's PhD-era deep-learning ship energy vision with **2026 Foundation Models (`TabICLv2` `R² = 0.99905`, zero-shot `Chronos-2` `R² = 0.9804`, `TimesFM 2.5`)**, **PI-NAM virtual per-engine flow meters** (`AE4` SFOC `218.89 ± 1.37 g/kWh`), and a **319-day counterfactual back-simulation** unlocks **79.0 t/yr HFO**, **246.0 t/yr CO₂**, and **EUR 60,678/yr** in verified operational savings plus **0.5 h** causal fault detection.

- **v3.0 IEEE Paper:** [`paper/v3_empirical_audit_study.pdf`](paper/v3_empirical_audit_study.pdf) ([TeX source](paper/v3_empirical_audit_study.tex))
- **v3.0 Blog & LinkedIn (EN/SV):** [`blog/v3-meta-study-blog-post.md`](blog/v3-meta-study-blog-post.md) · [`blog/v3-linkedin-post.md`](blog/v3-linkedin-post.md)
- **v3.0 Code, Data, Checksums & Colab Logs:** [`v3/scripts/`](v3/scripts/) · [`v3/results/provenance_manifest.json`](v3/results/provenance_manifest.json) · [`v3/notebooks/colab_execution_log.ipynb`](v3/notebooks/colab_execution_log.ipynb) · [`v3/figures/`](v3/figures/)
- **v3.0 Automated Number Verification:** `uv run --with pandas python v3/scripts/verify_paper_numbers.py`
- **Three Words:** [`three-words/`](three-words/) tells the thesis behind the paper as a ten-minute 3D film that also runs live in the browser

---

## Historical Version 2.0 Archive (January 2026 — Claude Opus 4.5, Preserved Unmodified)

**A meta-study on AI-driven scientific replication: Claude Code autonomously reproducing machine learning research**

[![Paper](https://img.shields.io/badge/Paper-IEEE%20Format-blue)](paper/ai_replication_study.pdf)
[![Original](https://img.shields.io/badge/Original-ECOS%202018-green)](paper/original_ahlgren_thern_2018.pdf)
[![Blog Post](https://img.shields.io/badge/Blog-Read%20More-orange)](blog/meta-study-blog-post.md)

---

## What Is This?

I asked Claude Code to replicate one of my old academic papers. This repository documents what happened.

**Original Paper:** [Auto Machine Learning for predicting Ship Fuel Consumption](paper/original_ahlgren_thern_2018.pdf) (Ahlgren & Thern, ECOS 2018)

**Result:** The AI successfully replicated the results, then found that a 1970s technique (polynomial features + Ridge regression) beats the 2018 AutoML approach.

This isn't just about ship fuel. It's about what happens to engineering research when AI can systematically verify and critique published work.

---

## Key Findings

| Discovery | Original (2018) | AI Replication (2026) |
|-----------|-----------------|----------------------|
| Best R² (AutoML-style) | 0.992 | 0.9924 |
| Best R² (All methods) | — | **0.9966** |
| Best method | TPOT (AutoML) | Ridge + Polynomial features |
| Time to replicate | — | 21 minutes |

**The uncomfortable findings:**
- Simple polynomial features (1970s technique) beat complex AutoML
- Neural networks worked but were never tried in the original
- Modern gradient boosting (LightGBM, etc.) provides zero improvement over 2018 methods
- Random train/test splits inflated results by ~0.5% vs proper time-series CV

---

## Repository Structure

```
ai-replication-study/
├── paper/
│   ├── original_ahlgren_thern_2018.pdf   # Original ECOS 2018 paper
│   ├── ai_replication_study.tex          # Meta-study (IEEE format)
│   └── ai_replication_study.pdf          # Compiled paper (5 pages)
├── blog/
│   └── meta-study-blog-post.md           # Narrative blog post
├── experiments/
│   ├── data_generator.py                 # Physics-informed synthetic data
│   ├── run_replication.py                # Original methodology replication
│   └── modern_methods.py                 # Extended comparison (14 methods)
├── results/
│   ├── replication_results.csv           # 90 experiments (15 combos × 6 models)
│   ├── modern_methods_results.csv        # Modern methods comparison
│   ├── comparison_report.txt             # Summary vs original
│   └── critical_analysis.txt             # AI-generated critique
├── figures/
│   ├── method_comparison.png             # Model performance boxplot
│   ├── feature_complexity.png            # R² vs feature count
│   └── results_heatmap.png               # Full results matrix
└── pyproject.toml                        # Python dependencies (uv)
```

---

## Quick Start

```bash
# Clone the repository
git clone https://github.com/frahlg/ai-replication-study.git
cd ai-replication-study

# Install dependencies (requires uv)
uv sync

# Run the original replication
cd experiments
uv run python run_replication.py

# Run modern methods comparison
uv run python modern_methods.py
```

---

## The Meta-Question

> **What happens to engineering research when AI can autonomously replicate studies?**

This project explores:

1. **Accelerated verification** — 21 minutes vs days/weeks for human replication
2. **Documentation standards** — AI exposes gaps humans miss
3. **Living methodology** — Historical results get continuous modern context
4. **Critique as feature** — AI naturally tests alternatives and finds weaknesses

---

## Methods Tested

### 2018-Era (Available when original was written)
- Linear Regression, Ridge, ElasticNet
- Random Forest, Gradient Boosting, Extra Trees
- XGBoost
- MLP Neural Networks
- Polynomial Feature Engineering

### Modern (Post-2018)
- LightGBM
- HistGradientBoosting
- Larger neural architectures

**Finding:** Modern methods provide negligible improvement. For tabular data, the field has matured.

---

## Original Paper

**Citation:**
```
Ahlgren, F., Thern, M. (2018). Auto Machine Learning for predicting Ship Fuel Consumption.
ECOS 2018 - 31st International Conference on Efficiency, Cost, Optimization,
Simulation and Environmental Impact of Energy Systems. Guimarães, Portugal.
```

**Abstract:** The paper applied TPOT (a genetic algorithm-based AutoML tool) to predict fuel oil consumption on a Baltic Sea cruise ship using engine sensor data (RPM, fuel rack position, exhaust temperature, turbocharger RPM). Achieved R² = 0.992.

**Original code:** [github.com/frahlg/ML-dyn](https://github.com/frahlg/ML-dyn)

---

## Meta-Study Paper

The [full IEEE-formatted paper](paper/ai_replication_study.pdf) (5 pages) documents:

- Methodology for AI-driven replication
- Comprehensive results across 14 methods
- Critical analysis of original and replication
- Discussion of implications for engineering research
- 12 academic references

---

## Blog Post

For a narrative version, read the [blog post](blog/meta-study-blog-post.md):

> "I asked an AI to replicate one of my old papers. What happened next made me rethink how engineering research works."

---

## The Self-Critique

Watching an AI dissect my own paper forced uncomfortable reflection:

- **We were seduced by novelty.** TPOT was exciting in 2018. We framed the problem as "model selection" because that's what the tool did.
- **We didn't try obvious alternatives.** Neural networks and polynomial features existed. We didn't test them.
- **We validated incorrectly.** Random splits for time-series data is a known anti-pattern.

This is how research actually works. We make choices—some good, some expedient, some wrong. Normally, nobody checks.

AI replication checks.

---

## Requirements

- Python 3.10+
- [uv](https://github.com/astral-sh/uv) for dependency management
- LaTeX (tectonic) for paper compilation

---

## License

MIT License — See [LICENSE](LICENSE) for details.

The folder `three-words/` has its own terms: see [`three-words/LICENSE.md`](three-words/LICENSE.md).

---

## Authors

- **Claude Code** (Anthropic) — Autonomous experiments and analysis
- **Fredrik Ahlgren** — Human supervision and original research

*The original 2018 research was conducted with Marcus Thern at Lund University.*

---

## Citation

If you use this work:

```bibtex
@misc{ai_replication_2026,
  title={When AI Replicates Science: A Meta-Study on LLM Agents Reproducing ML Research},
  author={Claude Code and Ahlgren, Fredrik},
  year={2026},
  howpublished={\url{https://github.com/frahlg/ai-replication-study}},
  note={AI-driven replication study conducted by Claude Code (Anthropic)}
}
```
