# Dataset - Credit Card Fraud Detection (ULB / Worldline)

> Owner: Data Science agent. Code: `backend/ml/data_check.py`, `backend/ml/preprocessing.py`,
> `backend/ml/eda.py`, notebook `backend/notebooks/fraud_analysis.ipynb`.

## 1. Source, attribution and licence

| | |
|---|---|
| Name | Credit Card Fraud Detection |
| Publisher | Machine Learning Group (MLG) of the Université Libre de Bruxelles (ULB), in collaboration with Worldline |
| Distribution | Kaggle - <https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud> (`mlg-ulb/creditcardfraud`) |
| Licence | Open Database License (ODbL) v1.0, as shown on the Kaggle page. Re-check the page before redistributing anything derived from the data. |
| File | `creditcard.csv` (~150 MB unzipped, ~66 MB zipped) |

The data owners ask that work using the dataset cite:

> Andrea Dal Pozzolo, Olivier Caelen, Reid A. Johnson and Gianluca Bontempi.
> *Calibrating Probability with Undersampling for Unbalanced Classification.*
> IEEE Symposium on Computational Intelligence and Data Mining (CIDM), part of IEEE SSCI 2015.

The Kaggle page lists further related publications by the same group (e.g. on concept drift and
realistic modelling of fraud-detection systems); see the page for the complete list.

The raw file is **not** committed to the repository (`backend/data/raw/*` is git-ignored).

## 2. What the data contains

Card transactions made by European cardholders over **two days in September 2013**.

| Column | Meaning |
|---|---|
| `Time` | Seconds elapsed between this transaction and the **first** transaction in the file (0 ... ~172,800 s = 48 h). Not a wall-clock time or date. |
| `V1` ... `V28` | Principal components obtained with PCA by the data owners. The original features and the PCA loadings are confidential. |
| `Amount` | Transaction amount (not transformed). The currency is not stated by the source. |
| `Class` | Target: `1` = fraud, `0` = legitimate. In the original CSV it is written as a quoted string (`"0"`/`"1"`); `load_dataset` casts it to `int`. |

Column order (31 columns) is fixed by the integration contract: `Time, V1..V28, Amount, Class`.
The 30 model inputs are `FEATURE_COLUMNS = [Time, V1..V28, Amount]` (`backend/ml/config.py`).

### What is NOT in the data (PCA anonymisation)

Because of confidentiality, the dataset has **no** cardholder identity, card number, account,
merchant, merchant category, location/country, device, channel (POS / e-commerce), currency or
calendar date fields. Consequences for this project:

* no behavioural features per card or per merchant (velocity, distance from home, ...) can be built;
* model explanations can only refer to anonymous components ("low `V14`") plus `Time`/`Amount`;
* the "manual transaction" form in the UI must ask for the 30 numeric features - it cannot ask for
  human-meaningful fields that do not exist in the training data;
* results describe this 2013 two-day sample, not today's fraud patterns.

## 3. Class imbalance

Publicly documented (expected) counts, also enforced by `python -m ml.data_check`:

| | Count |
|---|---|
| Rows | 284,807 |
| Fraud (`Class = 1`) | 492 |
| Legitimate (`Class = 0`) | 284,315 |

Fraud is roughly 0.17 % of rows. A model that always predicts "legitimate" would be ~99.8 % accurate
while catching no fraud, so **accuracy is not used for model selection**; we report precision, recall,
F1/F2, PR-AUC and ROC-AUC and tune the decision threshold (see `docs/methodology.md`).

## 4. Getting the file

The dataset requires a (free) Kaggle account.

### Option A - manual download (what this project currently uses)
1. Sign in at <https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud>.
2. Click **Download** - you get `creditcardfraud.zip` (archive.zip).
3. Unzip it and place `creditcard.csv` at `backend/data/raw/creditcard.csv`.

### Option B - Kaggle API
1. On <https://www.kaggle.com/settings> -> *API*, generate a token. Any one of these credential forms
   is detected (the installed kaggle client is >= 1.8):
   * **API token** (current Kaggle default): set the environment variable `KAGGLE_API_TOKEN` (the token,
     or a path to a file holding it), or save the token as `%USERPROFILE%\.kaggle\access_token`
     (`access_token.txt` also accepted);
   * **legacy `kaggle.json`**: `%USERPROFILE%\.kaggle\kaggle.json` (Windows) / `~/.kaggle/kaggle.json`,
     or the environment variables `KAGGLE_USERNAME` and `KAGGLE_KEY`;
   * **OAuth**: `kaggle auth login` (cached in `~/.kaggle/credentials.json`; used through the Kaggle CLI only).
2. Never commit any of these files (they are git-ignored).
3. From `backend/`:
   ```powershell
   .venv\Scripts\python -m ml.data_check --download
   ```
   This downloads into a fresh temporary directory (Kaggle CLI first; if the CLI is broken, the same
   Kaggle REST endpoint over HTTPS), extracts only `creditcard.csv`, moves it to `backend/data/raw/`,
   and verifies it. Credentials are never printed or stored, and are not forwarded on the redirect
   to Kaggle's storage host. Use `--force` to re-download over an existing file.
   Equivalent manual CLI: `kaggle datasets download -d mlg-ulb/creditcardfraud -p backend/data/raw --unzip`.

## 5. Verification

```powershell
cd backend
.venv\Scripts\python -m ml.data_check          # human-readable report; --json for machine-readable
```

Checks: file exists and is non-empty; exactly 31 columns in the contract order; all columns numeric;
`Class` only 0/1; missing values; row/fraud/legit counts vs. the expected 284,807 / 492 / 284,315
(a mismatch is a **warning**, not a crash); SHA-256 of the file (recorded so that `metadata.json` can
pin the exact file used for training). Exit code 0 = valid, 1 = missing/invalid, 2 = download failed.

`backend/tests/test_dataset_real.py` repeats the count checks and is skipped automatically while
the file is absent.

## 6. Preprocessing decisions and rationale

All implemented in `backend/ml/preprocessing.py`.

| Decision | Rationale |
|---|---|
| **Validate schema on load** (`load_dataset` -> `validate_dataset`), raise `ValueError` on mismatch | Fail fast if the wrong file is used; every downstream step relies on the exact column order. |
| **No imputation** | The dataset is documented to have no missing values; `validate_dataset` / `eda.json` report the real count, and the pipeline would surface any surprise. |
| **Drop exact duplicate rows before splitting** (`split_data(..., drop_duplicates=True)` default, `DROP_DUPLICATES = True`) | Rows identical in all 31 columns (same second, same 28 PCA values, same amount) are almost certainly double-recorded transactions. If kept, a copy can land in train and its twin in test, so the test set partly measures memorisation - and because a few duplicates are frauds, this inflates **test recall** on a class with only ~100 test frauds. Dropping rows learns no statistic, so doing it before the split is leak-free. EDA still reports the raw counts (`duplicate_rows`, `duplicate_fraud_rows`) and `metadata.dataset` keeps the raw 284,807 / 492; only the split sizes reflect de-duplication. `drop_duplicates=False` is available for sensitivity analysis. |
| **Stratified 80/20 split, `random_state=42`, done first** | Stratification keeps the ~0.17 % fraud share in both parts. Splitting before any fitting means scalers, resamplers and models never see test rows. |
| **Resampling only inside training** | SMOTE / undersampling (ML Engineer) must sit inside an imblearn `Pipeline` so it runs on training folds only, never on validation/test data. |
| **`StandardScaler` on `Time`** | `Time` is roughly uniform over 0-172,800 s; standardisation puts it on the same scale as the PCA components. |
| **`RobustScaler` on `Amount`** | `Amount` is heavy-tailed with extreme values; median/IQR scaling is insensitive to them. |
| **`V1..V28` passthrough** | Already PCA outputs (centred, comparable scale); re-scaling adds nothing. |
| **Outliers are reported, not removed** | IQR outliers on `Amount` are common and fraud can be exactly the unusual amounts; removing them would bias the test set. |
| **Only built-in sklearn classes** in `build_preprocessor()` (`ColumnTransformer`, pandas output, `verbose_feature_names_out=False`) | The fitted pipeline is unpickled by the API without importing `ml`; output columns stay exactly `FEATURE_COLUMNS`. |

`Time` is used as-is (scaled). The derived hour-of-day `(Time // 3600) % 24` is used for EDA only;
it is relative to the first transaction, not a clock hour.

## 7. Results

**Real statistics are not written here by hand.** They are produced from the real file by

```powershell
cd backend
.venv\Scripts\python -m ml.eda      # -> backend/artifacts/eda.json + backend/artifacts/figures/eda_*.png
```

and are read by the API/UI from `backend/artifacts/eda.json`. `eda.json` follows the schema in
`docs/architecture.md` §4 plus a few documented extras: `amount_stats.*` also has `count` and `min`;
`outliers` also has `k, q1, q3, iqr, lower, upper, by_class`; `units` (percent units: `fraud_pct`,
`hourly[].fraud_rate` and `outliers.pct` are **percentages 0-100**); `source`; and `figures`
(file names in `artifacts/figures/`). Amount histogram bins are 1-2-5 log-spaced, left-closed
`[bin_start, bin_end)`.

Figures produced: `eda_class_balance.png`, `eda_amount_distribution.png`, `eda_hourly_fraud_rate.png`,
`eda_time_series.png`, `eda_class_correlation.png`, `eda_correlation_heatmap.png`,
`eda_feature_boxplots.png`.

The narrative analysis is in `backend/notebooks/fraud_analysis.ipynb` (regenerate with
`python notebooks/build_notebook.py` from `backend/`; it executes only when the real CSV is present
and `nbclient`/`nbconvert` is installed).

At the time of writing the real CSV had not yet been downloaded on the development machine, so no
`eda.json` exists yet.
