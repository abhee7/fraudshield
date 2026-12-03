"""Generate ``fraud_analysis.ipynb`` programmatically with nbformat.

Usage (from ``backend/``)::

    python notebooks/build_notebook.py              # build; execute only if the real CSV exists
    python notebooks/build_notebook.py --no-execute # build only (outputs left empty)

The notebook is executed only when ``backend/data/raw/creditcard.csv`` (the REAL Kaggle file) is
present and ``nbclient`` is installed (``pip install nbclient`` or ``pip install nbconvert``).
Otherwise it is written with empty outputs. It never uses synthetic data.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import nbformat
from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook

NOTEBOOK_DIR = Path(__file__).resolve().parent
BACKEND_DIR = NOTEBOOK_DIR.parent
NOTEBOOK_PATH = NOTEBOOK_DIR / "fraud_analysis.ipynb"

sys.path.insert(0, str(BACKEND_DIR))
from ml.config import RAW_CSV  # noqa: E402

md = new_markdown_cell
code = new_code_cell

CELLS = [
    md("""# FraudShield - Credit-Card Fraud Data Analysis

**Goal.** Understand the public *Credit Card Fraud Detection* dataset (ULB Machine Learning Group &
Worldline, Kaggle `mlg-ulb/creditcardfraud`) and prepare it, without leakage, for supervised models
that flag fraudulent card transactions.

> Academic prototype - not a certified payment-security system. Every number in this notebook is
> computed from the **real** Kaggle file at run time; nothing is hard-coded or simulated."""),
    md("""## 1. The dataset and its limits

* Transactions made by European cardholders over **two days in September 2013**.
* `Time` - seconds elapsed since the first transaction in the file (not a wall-clock time).
* `V1 ... V28` - **principal components** of the original features (PCA, done by the data owners for
  confidentiality). Their original meaning is not published.
* `Amount` - transaction amount (not PCA-transformed).
* `Class` - target: `1` = fraud, `0` = legitimate.

**PCA caveat.** There are **no cardholder, merchant, location, device, channel or card fields**. We
cannot engineer features such as "distance from home" or "merchant risk", and model explanations can
only refer to anonymous components (e.g. "V14 is low"), not to business concepts."""),
    code("""import sys
from pathlib import Path

# Make the `ml` package importable whether the notebook runs from backend/notebooks, backend/ or the repo root.
_candidates = [Path.cwd(), *Path.cwd().parents, Path.cwd() / "backend"]
BACKEND_DIR = next(p for p in _candidates if (p / "ml" / "config.py").is_file())
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import numpy as np
import pandas as pd
from IPython.display import Image, display

from ml.config import (ARTIFACTS_DIR, EXPECTED_FRAUD, EXPECTED_ROWS, FEATURE_COLUMNS, RANDOM_STATE,
                       RAW_CSV, TEST_SIZE)
from ml.data_check import format_report, verify_dataset
from ml.eda import run_eda
from ml.preprocessing import (amount_outliers_iqr, build_preprocessor, drop_exact_duplicates, load_dataset,
                              split_data, validate_dataset)

pd.set_option("display.max_columns", 40)
pd.set_option("display.width", 160)
print("backend dir:", BACKEND_DIR)
print("dataset    :", RAW_CSV)"""),
    md("## 2. Verify the file (schema, counts, SHA-256)"),
    code("""report = verify_dataset(RAW_CSV)
print(format_report(report))
assert report["ok"], "Download the real dataset first - see docs/dataset.md\""""),
    md("## 3. Shape, dtypes and a first look"),
    code("""df = load_dataset(RAW_CSV)
print("shape:", df.shape)
print(df.dtypes.value_counts())
df.head()"""),
    code("df.describe().T"),
    md("""## 4. Data quality - missing values and duplicates

Duplicates are rows identical in **all 31 columns** (including `Time` to the second). They are most
likely double-recorded transactions. Our decision (see `docs/dataset.md`): keep them in the EDA
counts, but **drop exact duplicates before the train/test split**, so the same row can never be in
both training and test data (which would inflate test recall on the tiny fraud class)."""),
    code("""quality = validate_dataset(df)
print("missing values (total):", quality["missing_values"])
print("duplicate rows        :", quality["duplicate_rows"])
print("duplicate fraud rows  :", quality["duplicate_fraud_rows"])
print("rows after dedup      :", len(drop_exact_duplicates(df)))"""),
    md("""## 5. Class imbalance

Fraud is a tiny minority. A model that always answers "legitimate" already reaches the accuracy below,
so **accuracy is not a useful metric** here: we evaluate with precision, recall, F1/F2 and PR-AUC."""),
    code("""counts = df["Class"].value_counts().rename({0: "legit", 1: "fraud"})
print(counts.to_string())
print(f"fraud share: {100 * counts['fraud'] / len(df):.4f}%  (expected {EXPECTED_FRAUD}/{EXPECTED_ROWS})")
print(f"accuracy of 'always legit' baseline: {counts['legit'] / len(df):.4%}")"""),
    md("## 6. Amount analysis"),
    code("""df.groupby("Class")["Amount"].describe().rename(index={0: "legit", 1: "fraud"})"""),
    md("## 7. Time analysis\n\n`hour = (Time // 3600) % 24` is the hour *relative to the first transaction*, not the local clock time."),
    code("""hour = (df["Time"] // 3600).astype(int) % 24
hourly = df.groupby(hour)["Class"].agg(transactions="size", fraud="sum")
hourly["fraud_rate_pct"] = 100 * hourly["fraud"] / hourly["transactions"]
hourly.round(4)"""),
    md("## 8. Correlation with the target"),
    code("""corr = df[FEATURE_COLUMNS].corrwith(df["Class"]).sort_values(key=abs, ascending=False)
corr.head(15).to_frame("corr_with_Class").round(4)"""),
    md("""## 9. Outliers (IQR on `Amount`)

`Amount` is heavy-tailed. We **do not delete outliers**: large or unusual amounts can be exactly the
fraud signal, and the test set must reflect reality. Instead we scale `Amount` with a `RobustScaler`
(median/IQR), which is insensitive to extreme values."""),
    code("""out = amount_outliers_iqr(df["Amount"])
out_mask = (df["Amount"] < out["lower"]) | (df["Amount"] > out["upper"])
print(out)
print("fraud share among Amount outliers: %.4f%%" % (100 * df.loc[out_mask, "Class"].mean()))"""),
    md("## 10. Generate the EDA artifacts (`artifacts/eda.json` + figures)\n\nThe same code runs from the CLI: `python -m ml.eda`."),
    code("""eda = run_eda(df, out_dir=ARTIFACTS_DIR)
for name in eda["figures"].values():
    display(Image(filename=str(ARTIFACTS_DIR / "figures" / name)))"""),
    md("""## 11. Leak-free preparation: split first, then scale

1. Drop exact duplicates (no statistics learned, so no leakage).
2. **Stratified** 80/20 split with a fixed seed - *before* any fitting or resampling.
3. Fit the preprocessor (`StandardScaler` on `Time`, `RobustScaler` on `Amount`, `V1..V28`
   passthrough) on the **training set only**, then apply it to the test set.
4. Any resampling (SMOTE / undersampling) happens later, inside the training pipeline / CV folds,
   on training data only (see `ml/train.py`)."""),
    code("""X_train, X_test, y_train, y_test = split_data(df, test_size=TEST_SIZE, random_state=RANDOM_STATE)
print("train:", X_train.shape, "fraud %.4f%%" % (100 * y_train.mean()))
print("test :", X_test.shape, "fraud %.4f%%" % (100 * y_test.mean()))
overlap = X_train.merge(X_test, on=FEATURE_COLUMNS, how="inner")
print("identical rows shared by train and test:", len(overlap))

pre = build_preprocessor().fit(X_train)          # fitted on TRAIN only
Xt_train, Xt_test = pre.transform(X_train), pre.transform(X_test)
pd.DataFrame({
    "train_mean": Xt_train[["Time", "Amount"]].mean(),
    "test_mean": Xt_test[["Time", "Amount"]].mean(),
    "train_median": Xt_train[["Time", "Amount"]].median(),
    "test_median": Xt_test[["Time", "Amount"]].median(),
}).round(4)"""),
    md("""## 12. Takeaways

* Extreme imbalance: model selection must use recall/precision/PR-AUC, not accuracy, and the decision
  threshold should be tuned on validation data.
* A handful of PCA components (see the correlation ranking above) separate the classes best.
* `Amount` is heavy-tailed -> robust scaling; `Time` only encodes relative position in the 2-day window.
* No missing values to impute; exact duplicates are removed before splitting to avoid train/test contamination.

Next step: `python -m ml.train` (model training, imbalance strategies, threshold selection)."""),
]


def build() -> nbformat.NotebookNode:
    nb = new_notebook(cells=CELLS)
    nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
    nb.metadata["language_info"] = {"name": "python"}
    nbformat.validate(nb)
    return nb


def try_execute(nb: nbformat.NotebookNode) -> bool:
    try:
        from nbclient import NotebookClient
    except ImportError:
        print("nbclient/nbconvert not installed - notebook written without outputs "
              "(pip install nbconvert, then re-run this script to execute it).")
        return False
    NotebookClient(nb, timeout=1200, kernel_name="python3",
                   resources={"metadata": {"path": str(NOTEBOOK_DIR)}}).execute()
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the FraudShield analysis notebook.")
    parser.add_argument("--no-execute", action="store_true", help="never execute, even if the CSV exists")
    args = parser.parse_args(argv)

    nb = build()
    if args.no_execute:
        print("Execution disabled (--no-execute).")
    elif not RAW_CSV.is_file():
        print(f"Real dataset not found at {RAW_CSV} - notebook written with empty outputs.")
    else:
        if try_execute(nb):
            print("Notebook executed on the real dataset.")
    nbformat.write(nb, NOTEBOOK_PATH)
    print(f"Wrote {NOTEBOOK_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
