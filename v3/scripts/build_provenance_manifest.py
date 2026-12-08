#!/usr/bin/env python3
"""
Build cryptographic provenance manifest (SHA-256, byte sizes, CSV/JSON summaries)
for all v3.0 primary datasets, scripts, Colab execution logs, and experiment results.
"""

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_entry(path: Path) -> dict:
    entry = {
        "path": str(path),
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
    }
    if path.suffix == ".csv":
        try:
            df = pd.read_csv(path)
            entry["rows"] = int(len(df))
            entry["columns"] = list(df.columns)
        except Exception as e:
            entry["inspect_error"] = str(e)
    elif path.suffix == ".json":
        try:
            obj = json.loads(path.read_text())
            if isinstance(obj, dict):
                entry["keys"] = list(obj.keys())
            elif isinstance(obj, list):
                entry["items"] = len(obj)
        except Exception as e:
            entry["inspect_error"] = str(e)
    elif path.suffix == ".parquet":
        try:
            df = pd.read_parquet(path)
            entry["rows"] = int(len(df))
            entry["cols"] = int(df.shape[1])
        except Exception as e:
            entry["inspect_error"] = str(e)
    elif path.suffix == ".ipynb":
        try:
            nb = json.loads(path.read_text())
            entry["n_cells"] = len(nb.get("cells", []))
        except Exception as e:
            entry["inspect_error"] = str(e)
    return entry


def main():
    targets = []
    for folder in [Path("v3/data"), Path("v3/scripts"), Path("v3/results"), Path("v3/notebooks")]:
        if folder.exists():
            for p in sorted(folder.rglob("*")):
                if p.is_file() and p.name != "provenance_manifest.json" and "__pycache__" not in p.parts:
                    targets.append(p)

    manifest = {
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "total_files": len(targets),
        "files": [inspect_entry(p) for p in targets],
    }
    out = Path("v3/results/provenance_manifest.json")
    out.write_text(json.dumps(manifest, indent=2))
    print(f"Wrote {out} covering {len(targets)} files.")


if __name__ == "__main__":
    main()
