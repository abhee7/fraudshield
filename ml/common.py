"""Shared constants and helpers for FraudShield (training, notebook and API)."""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ART_DIR = ROOT / "artifacts"
REAL_CSV = DATA_DIR / "creditcard.csv"              # Kaggle "Credit Card Fraud Detection" (ULB)

SEED = 42
COST_FN = 500.0   # default cost of a missed fraud (USD)
COST_FP = 5.0     # default cost of a false alarm (USD): review time, customer friction

V_COLS = [f"V{i}" for i in range(1, 29)]
RAW_COLS = ["Time"] + V_COLS + ["Amount"]            # what a transaction looks like on the wire
FEATURES = V_COLS + ["LogAmount", "Hour"]            # what the model sees


def load_data() -> tuple[pd.DataFrame, str]:
    """Return (dataframe, source). Only the real Kaggle file is supported."""
    if not REAL_CSV.exists():
        raise FileNotFoundError(
            f"{REAL_CSV} not found. Download 'Credit Card Fraud Detection' (mlg-ulb/creditcardfraud) from Kaggle "
            "and save creditcard.csv in data/ (see README)."
        )
    return pd.read_csv(REAL_CSV), "kaggle"


def prepare(df: pd.DataFrame) -> pd.DataFrame:
    """Raw transaction columns -> model features (log-scaled amount, hour of day)."""
    X = df[V_COLS].copy()
    X["LogAmount"] = np.log1p(df["Amount"].clip(lower=0))
    X["Hour"] = (df["Time"] // 3600) % 24
    return X[FEATURES]


def threshold_costs(y_true: np.ndarray, scores: np.ndarray, thresholds: np.ndarray,
                    cost_fn: float = COST_FN, cost_fp: float = COST_FP):
    """Vectorised confusion counts + total cost for each threshold (flag fraud if score >= t)."""
    pos = np.sort(scores[y_true == 1])
    neg = np.sort(scores[y_true == 0])
    fn = np.searchsorted(pos, thresholds, side="left")
    tp = len(pos) - fn
    tn = np.searchsorted(neg, thresholds, side="left")
    fp = len(neg) - tn
    return tp, fp, fn, tn, fn * cost_fn + fp * cost_fp


def threshold_table(y_true, scores, thresholds, amounts=None) -> dict:
    """Confusion counts per threshold; with `amounts` also the money lost to missed frauds."""
    y_true, scores = np.asarray(y_true), np.asarray(scores)
    is_pos = y_true == 1
    order = np.argsort(scores[is_pos])
    pos = scores[is_pos][order]
    neg = np.sort(scores[~is_pos])
    fn = np.searchsorted(pos, thresholds, side="left")
    tn = np.searchsorted(neg, thresholds, side="left")
    out = {"tp": len(pos) - fn, "fp": len(neg) - tn, "fn": fn, "tn": tn}
    if amounts is not None:
        cum = np.concatenate([[0.0], np.cumsum(np.asarray(amounts)[is_pos][order])])
        out["fn_amount"] = cum[fn]
    return out


def best_threshold(y_true, scores, amounts=None, cost_fn: float = COST_FN, cost_fp: float = COST_FP) -> float:
    """Threshold minimising total cost. With `amounts`, a missed fraud costs its transaction amount
    (amount-based cost); otherwise a flat `cost_fn` per missed fraud."""
    grid = np.linspace(0.001, 0.999, 999)
    t = threshold_table(y_true, scores, grid, amounts)
    miss = t["fn_amount"] if amounts is not None else t["fn"] * cost_fn
    return float(grid[int(np.argmin(miss + t["fp"] * cost_fp))])
