"""Dataset loading, validation, leak-free splitting and preprocessing (Data Science agent).

This module is a **contract** imported by ``ml.train`` / ``ml.evaluate``. Public API:

* ``load_dataset(path=RAW_CSV) -> pd.DataFrame``
* ``validate_dataset(df) -> dict``
* ``schema_issues(df) -> list[str]``
* ``drop_exact_duplicates(df) -> pd.DataFrame``
* ``split_data(df, test_size=TEST_SIZE, random_state=RANDOM_STATE, *, drop_duplicates=DROP_DUPLICATES)``
* ``build_preprocessor() -> ColumnTransformer``
* ``amount_outliers_iqr(series) -> dict``

Design rules
------------
* The train/test split happens **before** any fitting (scaler, resampler, model), so no
  statistic of the held-out rows leaks into training.
* Exact duplicate rows (all 31 values identical) are dropped **before** splitting by default
  (``DROP_DUPLICATES = True``). Otherwise an identical copy of a row can sit in both train and
  test, which inflates test metrics - especially recall on the tiny fraud class. Dropping rows
  is not "fitting" (no statistic is learned), so doing it before the split is leak-free.
  The raw counts (incl. duplicates) are still reported by ``validate_dataset`` / ``eda.json``.
* ``build_preprocessor`` uses only built-in scikit-learn classes (no lambdas or custom classes)
  so a pickled pipeline can be loaded by the API without importing this package.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import RobustScaler, StandardScaler

from ml.config import (
    DATASET_URL,
    EXPECTED_COLUMNS,
    FEATURE_COLUMNS,
    KAGGLE_DATASET,
    PCA_COLUMNS,
    RANDOM_STATE,
    RAW_CSV,
    TARGET_COLUMN,
    TEST_SIZE,
)

# Local constant (not in ml.config): drop exact duplicate rows before the train/test split.
DROP_DUPLICATES = True

__all__ = [
    "DROP_DUPLICATES",
    "amount_outliers_iqr",
    "build_preprocessor",
    "drop_exact_duplicates",
    "load_dataset",
    "manual_download_instructions",
    "schema_issues",
    "split_data",
    "validate_dataset",
]


def manual_download_instructions(path: Path | str = RAW_CSV) -> str:
    """Human-readable instructions for obtaining the real Kaggle file (ASCII only)."""
    path = Path(path)
    return (
        f"Dataset not found at: {path}\n"
        "The real Kaggle file is required (synthetic data is never used for artifacts).\n"
        "Option A - manual download:\n"
        f"  1. Sign in at {DATASET_URL}\n"
        "  2. Click 'Download' (creditcardfraud.zip, ~66 MB)\n"
        f"  3. Unzip it and place creditcard.csv at: {path}\n"
        "Option B - Kaggle API:\n"
        "  1. Create an API token at https://www.kaggle.com/settings (Account -> API)\n"
        "  2. Set KAGGLE_API_TOKEN (or save the token as %USERPROFILE%\\.kaggle\\access_token); a legacy\n"
        "     kaggle.json in %USERPROFILE%\\.kaggle\\ (or KAGGLE_USERNAME + KAGGLE_KEY) also works\n"
        f"  3. From backend/: python -m ml.data_check --download   (dataset: {KAGGLE_DATASET})\n"
        "Then verify with: python -m ml.data_check"
    )


# --------------------------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------------------------
def schema_issues(df: pd.DataFrame) -> list[str]:
    """Return a list of schema problems (empty list == schema OK).

    Checks: exact 31 columns in the expected order, numeric dtypes for all features,
    ``Class`` values in {0, 1} (missing values in ``Class`` are an issue).
    """
    issues: list[str] = []
    cols = [str(c) for c in df.columns]
    missing = [c for c in EXPECTED_COLUMNS if c not in cols]
    extra = [c for c in cols if c not in EXPECTED_COLUMNS]
    if missing:
        issues.append(f"missing columns: {missing}")
    if extra:
        issues.append(f"unexpected columns: {extra}")
    if not missing and not extra and cols != EXPECTED_COLUMNS:
        issues.append("columns are present but not in the expected order (Time, V1..V28, Amount, Class)")
    if len(cols) != len(set(cols)):
        issues.append("duplicate column names")

    non_numeric = [
        c for c in EXPECTED_COLUMNS if c in df.columns and not pd.api.types.is_numeric_dtype(df[c])
    ]
    # Class may legitimately be parsed as strings ("0"/"1") by some readers; accept if convertible.
    if TARGET_COLUMN in non_numeric:
        converted = pd.to_numeric(df[TARGET_COLUMN], errors="coerce")
        if converted.notna().all():
            non_numeric.remove(TARGET_COLUMN)
    if non_numeric:
        issues.append(f"non-numeric columns: {non_numeric}")

    if TARGET_COLUMN in df.columns:
        target = pd.to_numeric(df[TARGET_COLUMN], errors="coerce")
        bad = ~target.isin([0, 1])
        if bad.any():
            sample = df.loc[bad, TARGET_COLUMN].astype(str).unique()[:5].tolist()
            issues.append(f"'{TARGET_COLUMN}' must be 0/1; found {int(bad.sum())} invalid values e.g. {sample}")
    if len(df) == 0:
        issues.append("dataset has no rows")
    return issues


def validate_dataset(df: pd.DataFrame) -> dict:
    """Validate the schema and return a data-quality summary.

    Raises
    ------
    ValueError
        If the schema does not match the dataset contract (columns/order/dtypes/Class values).

    Returns
    -------
    dict with plain Python types::

        {"rows", "columns", "columns_ok", "missing_values", "missing_by_column",
         "duplicate_rows", "duplicate_fraud_rows", "class_counts", "fraud", "legit", "fraud_pct"}

    ``duplicate_rows`` counts rows that are exact copies of an earlier row (``keep="first"``);
    ``duplicate_fraud_rows`` is the subset of those with ``Class == 1``. ``fraud_pct`` is in percent.
    """
    issues = schema_issues(df)
    if issues:
        raise ValueError("Dataset schema mismatch: " + "; ".join(issues))

    target = pd.to_numeric(df[TARGET_COLUMN]).astype(int)
    missing_per_col = df.isna().sum()
    dup_mask = df.duplicated(keep="first")
    fraud = int((target == 1).sum())
    legit = int((target == 0).sum())
    rows = int(len(df))
    return {
        "rows": rows,
        "columns": int(df.shape[1]),
        "columns_ok": True,
        "missing_values": int(missing_per_col.sum()),
        "missing_by_column": {str(c): int(n) for c, n in missing_per_col.items() if n > 0},
        "duplicate_rows": int(dup_mask.sum()),
        "duplicate_fraud_rows": int((dup_mask & (target == 1)).sum()),
        "class_counts": {"0": legit, "1": fraud},
        "fraud": fraud,
        "legit": legit,
        "fraud_pct": round(100.0 * fraud / rows, 4) if rows else 0.0,
    }


# --------------------------------------------------------------------------------------------
# Loading & splitting
# --------------------------------------------------------------------------------------------
def load_dataset(path: Path | str = RAW_CSV) -> pd.DataFrame:
    """Load the real Kaggle CSV, validate its schema and cast ``Class`` to int.

    Raises ``FileNotFoundError`` (with manual-download guidance) if the file is absent and
    ``ValueError`` if the schema does not match the contract.
    """
    path = Path(path)
    if not path.is_file():
        raise FileNotFoundError(manual_download_instructions(path))
    df = pd.read_csv(path)
    validate_dataset(df)  # raises ValueError on schema mismatch
    df[TARGET_COLUMN] = pd.to_numeric(df[TARGET_COLUMN]).astype(int)
    return df


def drop_exact_duplicates(df: pd.DataFrame) -> pd.DataFrame:
    """Drop rows identical in all columns (keep first occurrence, original index preserved)."""
    return df.loc[~df.duplicated(keep="first")]


def split_data(
    df: pd.DataFrame,
    test_size: float = TEST_SIZE,
    random_state: int = RANDOM_STATE,
    *,
    drop_duplicates: bool = DROP_DUPLICATES,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series]:
    """Stratified train/test split performed BEFORE any fitting or resampling.

    Returns ``(X_train, X_test, y_train, y_test)``; X are DataFrames with columns
    ``FEATURE_COLUMNS`` (in that order), y are int Series named ``Class``. The original
    DataFrame index is preserved (useful for traceable sample IDs).
    With ``drop_duplicates=True`` (default) exact duplicate rows are removed first so the same
    transaction cannot appear in both train and test.
    """
    issues = [i for i in schema_issues(df) if "order" not in i]
    if issues:
        raise ValueError("Cannot split: " + "; ".join(issues))
    data = drop_exact_duplicates(df) if drop_duplicates else df
    X = data[FEATURE_COLUMNS].copy()
    y = pd.to_numeric(data[TARGET_COLUMN]).astype(int).rename(TARGET_COLUMN)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=y
    )
    return X_train, X_test, y_train, y_test


# --------------------------------------------------------------------------------------------
# Preprocessing
# --------------------------------------------------------------------------------------------
def build_preprocessor() -> ColumnTransformer:
    """Unfitted ColumnTransformer: StandardScaler(Time), passthrough V1..V28, RobustScaler(Amount).

    * ``Time`` is roughly uniform over two days -> StandardScaler.
    * ``Amount`` is heavy-tailed with extreme outliers -> RobustScaler (median / IQR).
    * ``V1..V28`` are already PCA components (centred, comparable scale) -> passthrough.

    Output columns are exactly ``FEATURE_COLUMNS`` (pandas output). Fit it on training data
    only (normally as the first step of a Pipeline).
    """
    preprocessor = ColumnTransformer(
        transformers=[
            ("time", StandardScaler(), ["Time"]),
            ("pca", "passthrough", list(PCA_COLUMNS)),
            ("amount", RobustScaler(), ["Amount"]),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )
    preprocessor.set_output(transform="pandas")
    return preprocessor


def amount_outliers_iqr(series: pd.Series, k: float = 1.5) -> dict:
    """Tukey IQR outlier summary for a numeric series (used on ``Amount``).

    Returns plain Python types: method, q1, q3, iqr, lower, upper, count, pct (percent of rows).
    """
    s = pd.to_numeric(pd.Series(series), errors="coerce").dropna()
    if s.empty:
        return {"method": "IQR on Amount", "k": k, "q1": None, "q3": None, "iqr": None,
                "lower": None, "upper": None, "count": 0, "pct": 0.0}
    q1, q3 = (float(v) for v in np.percentile(s.to_numpy(dtype=float), [25, 75]))
    iqr = q3 - q1
    lower, upper = q1 - k * iqr, q3 + k * iqr
    count = int(((s < lower) | (s > upper)).sum())
    return {
        "method": "IQR on Amount",
        "k": k,
        "q1": round(q1, 4),
        "q3": round(q3, 4),
        "iqr": round(iqr, 4),
        "lower": round(lower, 4),
        "upper": round(upper, 4),
        "count": count,
        "pct": round(100.0 * count / len(s), 4),
    }
