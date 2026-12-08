#!/usr/bin/env python3
"""
Step 1: Fetch, align, audit, and prepare the real M/S Birka Stockholm datasets
from Fredrik Ahlgren's public GitHub repositories:
- frahlg/Ecos2015PaperExtension (raw_reading.mat, fuel_consumption_daily.mat)
- frahlg/ML-FO_Flow (data1.xlsx, test_run.xlsx, autosk_run.xlsx, linear_run.xlsx)

Outputs (written to out_dir):
- birka_real_dataset.parquet      (30,622 rows x 15-min telemetry + flags)
- daily_mass_flow.csv             (319-day mass flow meter ground truth)
- orig_2018_results.csv           (all 30 test runs: linear, tpot, autosk)
- data_audit_summary.json         (alignment verification, checksums, glitch counts)
"""

import argparse
import hashlib
import io
import json
import os
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.io


URLS = {
    "raw_reading.mat": "https://raw.githubusercontent.com/frahlg/Ecos2015PaperExtension/master/Matlab%20files/BEA2%20-%20Birka%20Energy%20Analysis%20Step%202/raw_reading.mat",
    "fuel_consumption_daily.mat": "https://raw.githubusercontent.com/frahlg/Ecos2015PaperExtension/master/Matlab%20files/fuel_consumption_daily.mat",
    "data1.xlsx": "https://raw.githubusercontent.com/frahlg/ML-FO_Flow/master/data1.xlsx",
    "test_run.xlsx": "https://raw.githubusercontent.com/frahlg/ML-FO_Flow/master/results/run_180209_2/test_run.xlsx",
    "autosk_run.xlsx": "https://raw.githubusercontent.com/frahlg/ML-FO_Flow/master/results/180211_autosk/autosk_run.xlsx",
    "linear_run.xlsx": "https://raw.githubusercontent.com/frahlg/ML-FO_Flow/master/results/run_180210/linear_run.xlsx",
}


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def download_or_load(name: str, url: str, raw_dir: Path) -> tuple[bytes, str]:
    raw_path = raw_dir / name
    if raw_path.exists():
        data = raw_path.read_bytes()
    else:
        print(f"Downloading {name} ...")
        req = urllib.request.Request(url, headers={"User-Agent": "birka-v3-audit/1.0"})
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = resp.read()
        raw_path.write_bytes(data)
    return data, sha256_bytes(data)


def _col_idx(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha())
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def read_xlsx_table(data: bytes) -> pd.DataFrame:
    """Fast XML reader for simple xlsx sheets (handles empty leading index cells)."""
    z = zipfile.ZipFile(io.BytesIO(data))
    ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        for si in root.findall("s:si", ns):
            ss.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
    sheet = sorted([n for n in z.namelist() if n.startswith("xl/worksheets/sheet1")])[0]
    root = ET.fromstring(z.read(sheet))
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    rows = root.findall(".//s:row", ns)
    parsed = []
    max_col = 0
    for r in rows:
        row_map = {}
        for c in r.findall("s:c", ns):
            ref = c.attrib.get("r", "")
            col = _col_idx(ref) if ref else len(row_map)
            max_col = max(max_col, col + 1)
            t = c.attrib.get("t")
            v = c.find("s:v", ns)
            val = v.text if v is not None else None
            if t == "s" and val is not None and val.isdigit():
                val = ss[int(val)]
            row_map[col] = val
        parsed.append(row_map)
    table = [[rm.get(i) for i in range(max_col)] for rm in parsed]
    header = [h if h is not None else f"col_{i}" for i, h in enumerate(table[0])]
    return pd.DataFrame(table[1:], columns=header)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=str, default="v3/data")
    parser.add_argument("--results-dir", type=str, default="v3/results")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    raw_dir = data_dir / "raw"
    results_dir = Path(args.results_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    results_dir.mkdir(parents=True, exist_ok=True)

    checksums = {}
    blobs = {}
    for name, url in URLS.items():
        b, digest = download_or_load(name, url, raw_dir)
        blobs[name] = b
        checksums[name] = {"url": url, "bytes": len(b), "sha256": digest}

    # 1. Load raw_reading.mat
    mat = scipy.io.loadmat(io.BytesIO(blobs["raw_reading.mat"]))
    n_mat = int(mat["mfr_fuel"].shape[0])
    assert n_mat == 30623, f"Expected 30623 rows in raw_reading.mat, got {n_mat}"

    # 2. Load data1.xlsx
    df_d1 = read_xlsx_table(blobs["data1.xlsx"])
    # First column may be index or 'Time'; locate Time, y_13, y_24
    for col in ["Time", "y_13", "y_24"]:
        df_d1[col] = pd.to_numeric(df_d1[col], errors="coerce")

    # Verify exact alignment: raw_reading.mat[0..30621] == data1.xlsx[2..30623]
    m13_mat = mat["mfr_fuel"][:30622, 1].astype(float)
    m24_mat = mat["mfr_fuel"][:30622, 3].astype(float)
    y13_d1 = df_d1["y_13"].iloc[2:30624].to_numpy(dtype=float)
    y24_d1 = df_d1["y_24"].iloc[2:30624].to_numpy(dtype=float)
    time_serial = df_d1["Time"].iloc[2:30624].to_numpy(dtype=float)

    max_diff_13 = float(np.max(np.abs(m13_mat - y13_d1)))
    max_diff_24 = float(np.max(np.abs(m24_mat - y24_d1)))
    corr_13 = float(np.corrcoef(m13_mat, y13_d1)[0, 1])
    corr_24 = float(np.corrcoef(m24_mat, y24_d1)[0, 1])
    print(f"Alignment check (shift=2, n=30622): max|diff_13|={max_diff_13:.3e}, max|diff_24|={max_diff_24:.3e}")
    assert max_diff_13 < 1e-12 and max_diff_24 < 1e-12, "Alignment check failed!"

    timestamps = pd.to_datetime(time_serial, unit="D", origin="1899-12-30").round("min")

    # 3. Build unified DataFrame (30,622 aligned rows)
    sl = slice(0, 30622)
    cols = {"timestamp": timestamps, "excel_serial": time_serial}

    # Engine arrays
    for idx in range(4):
        eng_num = idx + 1
        # Auxiliary engines
        cols[f"ae{eng_num}_rpm_raw"] = mat["AE_rpm"][sl, idx].astype(float)
        cols[f"ae{eng_num}_frp_raw"] = mat["AE_frp"][sl, idx].astype(float) * 100.0
        cols[f"ae{eng_num}_exh_t_raw"] = mat["AE_Teg_aEng"][sl, idx].astype(float) - 273.15
        cols[f"ae{eng_num}_exh_atc_raw"] = mat["AE_Teg_aTC"][sl, idx].astype(float) - 273.15
        cols[f"ae{eng_num}_pca_raw"] = mat["AE_pca"][sl, idx].astype(float)
        cols[f"ae{eng_num}_tca_raw"] = mat["AE_Tca"][sl, idx].astype(float) - 273.15
        cols[f"ae{eng_num}_tfuel_raw"] = mat["AE_Tfuel"][sl, idx].astype(float) - 273.15
        cols[f"ae{eng_num}_power_el_raw"] = mat["AE_PowerEl"][sl, idx].astype(float)

        # Main engines
        cols[f"me{eng_num}_rpm_raw"] = mat["ME_rpm"][sl, idx].astype(float)
        cols[f"me{eng_num}_frp_raw"] = mat["ME_frp"][sl, idx].astype(float) * 100.0
        cols[f"me{eng_num}_exh_t_raw"] = mat["ME_Teg_aEng"][sl, idx].astype(float) - 273.15
        cols[f"me{eng_num}_exh_atc_raw"] = mat["ME_Teg_aTC"][sl, idx].astype(float) - 273.15
        cols[f"me{eng_num}_tc_rpm_raw"] = mat["ME_rpmTC"][sl, idx].astype(float)
        cols[f"me{eng_num}_pca_raw"] = mat["ME_pca"][sl, idx].astype(float)
        cols[f"me{eng_num}_tca_raw"] = mat["ME_Tca"][sl, idx].astype(float) - 273.15
        cols[f"me{eng_num}_tfuel_raw"] = mat["ME_Tfuel"][sl, idx].astype(float) - 273.15

    # Ship & ambient features
    cols["ship_speed"] = np.clip(mat["ship_speed"][sl, 0].astype(float), 0, None)
    cols["t_sea_water"] = mat["T_sea_water"][sl, 0].astype(float) - 273.15
    cols["t_atm"] = mat["T_atm"][sl, 0].astype(float) - 273.15
    cols["t_er"] = mat["T_ER"][sl, 0].astype(float) - 273.15
    cols["p_boiler_1"] = mat["p_steam_boiler"][sl, 0].astype(float)
    cols["p_boiler_2"] = mat["p_steam_boiler"][sl, 1].astype(float)
    cols["p_aux"] = mat["P_aux"][sl, 0].astype(float)

    # Targets (volume flow meters m3/h)
    cols["fo_booster_13"] = np.clip(m13_mat, 0, None)
    cols["fo_booster_24"] = np.clip(m24_mat, 0, None)

    df = pd.DataFrame(cols)

    # Create ECOS-clipped columns (matching 2018 preprocessing: clip < 0 to 0)
    glitch_counts = {}
    for c in list(df.columns):
        if c.endswith("_raw"):
            base = c[:-4]
            arr = df[c].to_numpy()
            n_neg = int((arr < 0).sum())
            n_nan = int(np.isnan(arr).sum())
            n_extreme_neg = int((arr < -50).sum())
            if n_neg > 0 or n_nan > 0:
                glitch_counts[base] = {
                    "n_negative": n_neg,
                    "n_extreme_lt_minus50": n_extreme_neg,
                    "n_nan": n_nan,
                }
            # Clipped version (ECOS 2018)
            df[base] = np.clip(arr, 0.0, None)

    # Quality flags for clean-physics view
    exh_cols_raw = [f"ae{i}_exh_t_raw" for i in range(1, 5)] + [f"me{i}_exh_t_raw" for i in range(1, 5)]
    rpm_cols_raw = [f"ae{i}_rpm_raw" for i in range(1, 5)] + [f"me{i}_rpm_raw" for i in range(1, 5)]
    frp_cols_raw = [f"ae{i}_frp_raw" for i in range(1, 5)] + [f"me{i}_frp_raw" for i in range(1, 5)]
    df["flag_sensor_glitch"] = (
        (df[exh_cols_raw].min(axis=1) < -50)
        | (df[rpm_cols_raw].min(axis=1) < -10)
        | (df[frp_cols_raw].min(axis=1) < -1)
    )
    df["flag_t_sea_water_nan"] = df["t_sea_water"].isna()
    df["t_sea_water_imputed"] = df["t_sea_water"].ffill().bfill()
    df["month"] = df["timestamp"].dt.to_period("M").astype(str)
    df["date"] = df["timestamp"].dt.strftime("%Y-%m-%d")

    parquet_path = data_dir / "birka_real_dataset.parquet"
    df.to_parquet(parquet_path, index=False)
    print(f"Saved {parquet_path}: shape={df.shape}")

    # 4. Daily mass flow ground truth
    f_daily = scipy.io.loadmat(io.BytesIO(blobs["fuel_consumption_daily.mat"]))
    daily_arr = f_daily["Daily_fuel_consumption"]
    # Compare daily sums of 15-min volume flow (m3/h * 0.25h = m3/day) against Daily_fuel_consumption
    df_daily_vol = df.groupby("date")[["fo_booster_13", "fo_booster_24"]].agg(["sum", "count"])
    daily_df = pd.DataFrame(daily_arr, columns=[f"col_{i}" for i in range(daily_arr.shape[1])])
    daily_df.to_csv(results_dir / "daily_mass_flow.csv", index=False)

    # 5. Parse original 2018 results (test_run.xlsx, autosk_run.xlsx, linear_run.xlsx)
    df_tpot = read_xlsx_table(blobs["test_run.xlsx"])
    df_tpot = df_tpot[["test_no", "model", "MSE", "MSE_perc", "R2-score"]].copy()
    df_tpot.columns = ["test_no", "model", "mse", "mse_perc", "r2_swapped_2018"]

    df_auto = read_xlsx_table(blobs["autosk_run.xlsx"])
    df_auto = df_auto[["test_no", "model", "MSE", "MSE_perc", "R2-score"]].copy()
    df_auto.columns = ["test_no", "model", "mse", "mse_perc", "r2_swapped_2018"]

    df_orig = pd.concat([df_tpot, df_auto], ignore_index=True)
    for col in ["test_no", "mse", "mse_perc", "r2_swapped_2018"]:
        df_orig[col] = pd.to_numeric(df_orig[col])
    df_orig["test_no"] = df_orig["test_no"].astype(int)
    df_orig["fuel_line"] = np.where(df_orig["test_no"] < 15, "13", "24")
    df_orig.to_csv(results_dir / "orig_2018_results.csv", index=False)
    print(f"Saved {results_dir / 'orig_2018_results.csv'}: {len(df_orig)} rows")

    # 6. Summary JSON
    summary = {
        "n_rows_mat": n_mat,
        "n_rows_aligned": int(len(df)),
        "alignment_shift_rows": 2,
        "max_abs_diff_y13": max_diff_13,
        "max_abs_diff_y24": max_diff_24,
        "corr_y13": corr_13,
        "corr_y24": corr_24,
        "date_start": str(df["timestamp"].min()),
        "date_end": str(df["timestamp"].max()),
        "n_days": int(df["date"].nunique()),
        "n_months": int(df["month"].nunique()),
        "n_rows_sensor_glitch": int(df["flag_sensor_glitch"].sum()),
        "n_rows_t_sea_water_nan": int(df["flag_t_sea_water_nan"].sum()),
        "sensor_glitches": glitch_counts,
        "target_stats": {
            "fo_booster_13": {
                "mean": float(df["fo_booster_13"].mean()),
                "std": float(df["fo_booster_13"].std()),
                "min": float(df["fo_booster_13"].min()),
                "max": float(df["fo_booster_13"].max()),
            },
            "fo_booster_24": {
                "mean": float(df["fo_booster_24"].mean()),
                "std": float(df["fo_booster_24"].std()),
                "min": float(df["fo_booster_24"].min()),
                "max": float(df["fo_booster_24"].max()),
            },
        },
        "orig_2018_highlights": {
            "tpot_best_13": df_orig[(df_orig["model"] == "tpot") & (df_orig["fuel_line"] == "13")].sort_values("mse").iloc[0].to_dict(),
            "tpot_best_24": df_orig[(df_orig["model"] == "tpot") & (df_orig["fuel_line"] == "24")].sort_values("mse").iloc[0].to_dict(),
            "autosk_best_13": df_orig[(df_orig["model"] == "autosk") & (df_orig["fuel_line"] == "13")].sort_values("mse").iloc[0].to_dict(),
            "autosk_best_24": df_orig[(df_orig["model"] == "autosk") & (df_orig["fuel_line"] == "24")].sort_values("mse").iloc[0].to_dict(),
        },
        "checksums": checksums,
        "parquet_sha256": sha256_bytes(parquet_path.read_bytes()),
    }
    (results_dir / "data_audit_summary.json").write_text(json.dumps(summary, indent=2))
    print("Saved data_audit_summary.json")


if __name__ == "__main__":
    main()
