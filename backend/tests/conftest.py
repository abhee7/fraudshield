"""Shared pytest fixtures for the FraudShield backend.

TEST-ONLY SYNTHETIC DATA
------------------------
``make_synthetic_creditcard`` / the ``synthetic_creditcard_*`` fixtures generate a SMALL, FAKE
table with the exact 31-column Kaggle schema (Time, V1..V28, Amount, Class) so unit tests can run
without the real dataset. It is written ONLY to pytest's ``tmp_path`` and must never be saved as
``backend/data/raw/creditcard.csv`` or used to produce anything in ``backend/artifacts/``.

Fraud rows are shifted on a few PCA components (V10, V12, V14, V17 negative; V4, V11 positive)
so simple models can learn something, and a handful of exact duplicate rows (legit and fraud)
are included so duplicate handling can be tested.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ml.config import EXPECTED_COLUMNS, PCA_COLUMNS  # noqa: E402

_FRAUD_SHIFT = {"V10": -3.0, "V12": -3.5, "V14": -4.0, "V17": -3.5, "V4": 2.5, "V11": 2.5}


def make_synthetic_creditcard(
    n_rows: int = 2000,
    fraud_ratio: float = 0.02,
    n_duplicates: int = 12,
    n_fraud_duplicates: int = 2,
    seed: int = 0,
) -> pd.DataFrame:
    """Return a TEST-ONLY synthetic DataFrame with the exact dataset schema.

    ``n_rows`` is the total including ``n_duplicates`` exact copies (of which
    ``n_fraud_duplicates`` are copies of fraud rows). Rows are sorted by ``Time``.
    """
    rng = np.random.default_rng(seed)
    n_base = n_rows - n_duplicates
    n_fraud = max(int(round(n_base * fraud_ratio)), n_fraud_duplicates, 2)
    y = np.zeros(n_base, dtype=int)
    y[rng.choice(n_base, size=n_fraud, replace=False)] = 1

    data = {"Time": np.round(rng.uniform(0, 172_792, n_base), 0)}
    for col in PCA_COLUMNS:
        v = rng.normal(0.0, 1.0, n_base)
        v[y == 1] += _FRAUD_SHIFT.get(col, 0.0)
        data[col] = v
    amount = np.round(rng.lognormal(mean=3.0, sigma=1.4, size=n_base), 2)
    amount[rng.choice(n_base, size=max(n_base // 100, 1), replace=False)] = 0.0
    data["Amount"] = amount
    data["Class"] = y
    df = pd.DataFrame(data)[EXPECTED_COLUMNS]

    fraud_idx = np.flatnonzero(y == 1)
    legit_idx = np.flatnonzero(y == 0)
    dup_idx = np.concatenate([
        rng.choice(fraud_idx, size=n_fraud_duplicates, replace=False),
        rng.choice(legit_idx, size=n_duplicates - n_fraud_duplicates, replace=False),
    ])
    df = pd.concat([df, df.iloc[dup_idx]], ignore_index=True)
    return df.sort_values("Time", kind="stable").reset_index(drop=True)


@pytest.fixture
def synthetic_creditcard_factory():
    """The ``make_synthetic_creditcard`` function, for tests that need custom sizes."""
    return make_synthetic_creditcard


@pytest.fixture
def synthetic_creditcard_df() -> pd.DataFrame:
    """~2,000-row TEST-ONLY synthetic DataFrame (~2% fraud, 12 exact duplicates)."""
    return make_synthetic_creditcard()


@pytest.fixture
def synthetic_creditcard_csv(tmp_path: Path, synthetic_creditcard_df: pd.DataFrame) -> Path:
    """Path to a TEST-ONLY synthetic ``creditcard.csv`` written inside ``tmp_path``."""
    path = tmp_path / "creditcard.csv"
    synthetic_creditcard_df.to_csv(path, index=False)
    return path
