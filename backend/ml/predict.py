"""Load the trained FraudShield pipeline and score transactions (ML Engineer agent).

Usage (from ``backend/``)::

    python -m ml.predict --sample fraud            # score a real held-out fraud row from sample_transactions.json
    python -m ml.predict --sample legit --index 3
    python -m ml.predict --json "{\"Time\": 0, \"V1\": -1.36, ..., \"Amount\": 149.62}"

Library use::

    from ml.predict import FraudPredictor
    predictor = FraudPredictor.load()               # backend/artifacts by default
    predictor.predict({"Time": 0.0, "V1": ..., "Amount": 12.5})   # -> [ {fraud_probability, ...} ]

Risk levels and confidence follow ``docs/architecture.md`` section 5 exactly.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping

import joblib
import numpy as np
import pandas as pd

from ml.config import ARTIFACTS_DIR, FEATURE_COLUMNS, METADATA_FILE, MODEL_FILE, SAMPLES_FILE

FRAUD = "FRAUD"
LEGITIMATE = "LEGITIMATE"
LOW_CUTOFF = 0.10
CRITICAL_CUTOFF = 0.90

__all__ = ["FRAUD", "LEGITIMATE", "FraudPredictor", "confidence", "load_samples", "main", "risk_level"]


def risk_level(p: float, t: float) -> str:
    """architecture.md section 5.

    LOW: p < 0.10 and p < t | MEDIUM: 0.10 <= p < t | HIGH: t <= p < 0.90 | CRITICAL: p >= 0.90 and p >= t
    """
    p, t = float(p), float(t)
    if p >= t:
        return "CRITICAL" if p >= CRITICAL_CUTOFF else "HIGH"
    return "LOW" if p < LOW_CUTOFF else "MEDIUM"


def confidence(p: float, is_fraud: bool) -> float:
    """``p`` if the prediction is FRAUD, else ``1 - p``."""
    p = float(p)
    return p if is_fraud else 1.0 - p


def _to_frame(features: Mapping[str, Any] | Iterable[Mapping[str, Any]] | pd.DataFrame) -> pd.DataFrame:
    """Validate input and return a float DataFrame with exactly ``FEATURE_COLUMNS``.

    * DataFrame: must contain all 30 columns; other columns (e.g. ``Class``) are ignored.
    * dict / list of dicts: must contain exactly the 30 keys (unknown keys are rejected).
    Raises ``ValueError`` for missing/unknown columns or non-finite values.
    """
    if isinstance(features, pd.DataFrame):
        frame = features
        missing = [c for c in FEATURE_COLUMNS if c not in frame.columns]
        if missing:
            raise ValueError(f"missing feature columns: {missing}")
    else:
        rows = [features] if isinstance(features, Mapping) else list(features)
        if not rows:
            raise ValueError("no transactions given")
        for i, row in enumerate(rows):
            if not isinstance(row, Mapping):
                raise ValueError(f"row {i} is not a mapping of feature -> value")
            missing = [c for c in FEATURE_COLUMNS if c not in row]
            unknown = [str(k) for k in row if k not in FEATURE_COLUMNS]
            if missing:
                raise ValueError(f"row {i}: missing features: {missing}")
            if unknown:
                raise ValueError(f"row {i}: unknown features: {unknown}")
        frame = pd.DataFrame(rows)
    if len(frame) == 0:
        raise ValueError("no transactions given")
    try:
        out = frame.loc[:, FEATURE_COLUMNS].astype("float64")
    except (TypeError, ValueError) as exc:
        raise ValueError(f"all features must be numeric: {exc}") from exc
    if not np.isfinite(out.to_numpy()).all():
        raise ValueError("features must be finite numbers (no NaN/inf)")
    return out.reset_index(drop=True)


@dataclass
class FraudPredictor:
    model: Any
    threshold: float
    model_name: str
    model_key: str | None = None
    metadata: dict | None = None

    @classmethod
    def load(cls, artifacts_dir: Path | str = ARTIFACTS_DIR) -> "FraudPredictor":
        """Load ``model.joblib`` + ``metadata.json``. Raises FileNotFoundError if not trained yet."""
        d = Path(artifacts_dir)
        model_path, meta_path = d / MODEL_FILE, d / METADATA_FILE
        if not model_path.is_file() or not meta_path.is_file():
            raise FileNotFoundError(
                f"No trained model in {d} (need {MODEL_FILE} and {METADATA_FILE}). "
                "Download the dataset and run: python -m ml.train"
            )
        metadata = json.loads(meta_path.read_text(encoding="utf-8"))
        threshold = float(metadata["threshold"])
        if not (math.isfinite(threshold) and 0.0 < threshold < 1.0):
            raise ValueError(f"metadata threshold must be in (0, 1), got {threshold}")
        cols = metadata.get("feature_columns")
        if cols is not None and list(cols) != FEATURE_COLUMNS:
            raise ValueError("metadata feature_columns do not match FEATURE_COLUMNS")
        model = joblib.load(model_path)
        if not hasattr(model, "predict_proba"):
            raise TypeError("model.joblib has no predict_proba method")
        return cls(model=model, threshold=threshold, model_name=str(metadata.get("model_name", "model")),
                   model_key=metadata.get("model_key"), metadata=metadata)

    def predict_proba(self, features) -> np.ndarray:
        X = _to_frame(features)
        p = np.asarray(self.model.predict_proba(X), dtype=float)[:, 1]
        return np.clip(p, 0.0, 1.0)

    def predict(self, features: Mapping[str, Any] | Iterable[Mapping[str, Any]] | pd.DataFrame) -> list[dict]:
        """Score one transaction (dict) or many (list of dicts / DataFrame)."""
        t = self.threshold
        out = []
        for p in self.predict_proba(features):
            p = float(p)
            fraud = p >= t
            out.append({
                "fraud_probability": p,
                "prediction": FRAUD if fraud else LEGITIMATE,
                "is_fraud": bool(fraud),
                "risk_level": risk_level(p, t),
                "confidence": confidence(p, fraud),
                "threshold": t,
                "model_name": self.model_name,
            })
        return out


def load_samples(artifacts_dir: Path | str = ARTIFACTS_DIR) -> list[dict]:
    path = Path(artifacts_dir) / SAMPLES_FILE
    if not path.is_file():
        raise FileNotFoundError(f"{path} not found - run: python -m ml.train")
    return json.loads(path.read_text(encoding="utf-8"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ml.predict", description="Score a transaction with the trained model.")
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--sample", choices=["fraud", "legit"], help="use a real held-out test row from sample_transactions.json")
    src.add_argument("--json", help="JSON object with the 30 features (Time, V1..V28, Amount)")
    parser.add_argument("--index", type=int, default=0, help="which sample of the chosen class (default 0)")
    parser.add_argument("--artifacts-dir", type=Path, default=ARTIFACTS_DIR)
    args = parser.parse_args(argv)

    try:
        predictor = FraudPredictor.load(args.artifacts_dir)
        if args.sample:
            label = 1 if args.sample == "fraud" else 0
            pool = [s for s in load_samples(args.artifacts_dir) if int(s["label"]) == label]
            if not pool:
                print(f"No {args.sample} samples in {SAMPLES_FILE}")
                return 1
            sample = pool[args.index % len(pool)]
            result = predictor.predict(sample["features"])[0]
            result = {"sample_id": sample["sample_id"], "actual_label": int(sample["label"]), **result}
        else:
            result = predictor.predict(json.loads(args.json))[0]
    except FileNotFoundError as exc:
        print(str(exc))
        return 1
    except (ValueError, json.JSONDecodeError) as exc:
        print(f"Invalid input: {exc}")
        return 2
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
