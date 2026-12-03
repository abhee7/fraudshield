"""Checks against the REAL Kaggle file; skipped automatically when it is not present."""
from __future__ import annotations

import pytest

from ml.config import EXPECTED_COLUMNS, EXPECTED_FRAUD, EXPECTED_LEGIT, EXPECTED_ROWS, RAW_CSV

pytestmark = pytest.mark.skipif(
    not RAW_CSV.is_file(),
    reason=f"real dataset not present at {RAW_CSV} (download it, see docs/dataset.md)",
)


@pytest.fixture(scope="module")
def real_df():
    from ml.preprocessing import load_dataset

    return load_dataset(RAW_CSV)


def test_real_dataset_shape_and_counts(real_df):
    assert list(real_df.columns) == EXPECTED_COLUMNS
    assert len(EXPECTED_COLUMNS) == 31
    assert len(real_df) == EXPECTED_ROWS == 284_807
    assert int(real_df["Class"].sum()) == EXPECTED_FRAUD == 492
    assert int((real_df["Class"] == 0).sum()) == EXPECTED_LEGIT


def test_real_dataset_verify_report():
    from ml.data_check import verify_dataset

    report = verify_dataset(RAW_CSV)
    assert report["ok"], report["issues"]
    assert report["counts_match_expected"]


def test_real_dataset_split(real_df):
    from ml.preprocessing import split_data

    X_train, X_test, y_train, y_test = split_data(real_df)
    assert len(X_train) + len(X_test) <= EXPECTED_ROWS
    assert set(X_train.index).isdisjoint(X_test.index)
    assert y_test.sum() > 0 and y_train.sum() > 0
