# FraudShield — System Architecture & Integration Contract

> Owner: **Agent 1 – Project Architect**. This file is the single source of truth that every
> other agent builds against. If an agent needs to change a contract below, it must say so in
> its final report instead of silently diverging.

FraudShield is an **academic prototype** for credit-card fraud detection on the public
*ULB Machine Learning Group – Credit Card Fraud Detection* dataset (Kaggle `mlg-ulb/creditcardfraud`).
It is **not** a certified or production payment-security system.

---

## 1. High-level architecture

```
┌──────────────────────────┐     HTTP/JSON (Axios)      ┌──────────────────────────────┐
│  React + TS + Vite SPA   │ ─────────────────────────▶ │  FastAPI (Uvicorn) :8000     │
│  Tailwind, Recharts      │ ◀───────────────────────── │  /api/*                      │
│  :5173 (dev proxy /api)  │                            │                              │
└──────────────────────────┘                            │  services/model_service ─────┼──▶ backend/artifacts/*.joblib|json
                                                        │  services/transaction_svc ───┼──▶ SQLite backend/data/fraudshield.db
                                                        └──────────────────────────────┘
                                                                     ▲
                       offline (CLI)                                 │ reads artifacts
┌────────────────────────────────────────────────────────────────────┴─┐
│ backend/ml: preprocessing.py → eda.py → train.py → evaluate.py         │
│ input: backend/data/raw/creditcard.csv (real Kaggle file, never faked) │
└────────────────────────────────────────────────────────────────────────┘
```

* The ML pipeline is run **offline** (`python -m ml.train` from `backend/`). It writes artifacts.
* The API only **reads** artifacts. If artifacts are missing the API still starts and reports
  `model_loaded: false`; prediction endpoints return **503** with a clear message.
* No statistic shown in the UI is hard-coded. Dataset statistics come from `eda.json`
  (computed from the real CSV); live statistics come from SQLite (recorded predictions).

## 2. Folder ownership (who may edit what)

| Path | Owner agent |
|---|---|
| `docs/architecture.md`, root `README.md`, `.gitignore`, `docker-compose.yml`, `.env.example` | Architect |
| `backend/ml/preprocessing.py`, `backend/ml/eda.py`, `backend/ml/data_check.py`, `backend/notebooks/`, `docs/dataset.md` | Data Science agent |
| `backend/ml/train.py`, `backend/ml/evaluate.py`, `backend/ml/predict.py`, `backend/ml/config.py`, `docs/methodology.md`, `docs/results.md` | ML Engineer agent |
| `backend/app/**`, `backend/tests/test_api*.py`, `backend/Dockerfile` | Backend agent |
| `frontend/src/index.css`, `frontend/src/components/ui/**`, `frontend/tailwind` theme, `docs/design-system.md` | UI/UX agent |
| everything else in `frontend/**` | Frontend agent |
| `tests/**`, `backend/tests/test_ml*.py`, `docs/testing.md` | QA agent (may file fixes in any file *after* owners finish) |

## 3. Dataset contract

* Path: `backend/data/raw/creditcard.csv` (git-ignored).
* Expected columns, in order: `Time, V1 … V28, Amount, Class` (31 columns).
* Expected rows: 284,807; `Class==1`: 492; `Class==0`: 284,315.
* `FEATURE_COLUMNS = ["Time", "V1", …, "V28", "Amount"]` (30 features, this order everywhere).
* **Never** generate synthetic rows and save them as the dataset or use them to produce
  artifacts. Unit tests may use tiny synthetic fixtures written to a temp dir only.

## 4. ML artifact contract (`backend/artifacts/`)

| File | Content |
|---|---|
| `model.joblib` | A fitted object with `predict_proba(DataFrame[FEATURE_COLUMNS]) -> ndarray (n,2)`. It is a full sklearn/imblearn **Pipeline** (preprocessing + classifier) so raw features go in. |
| `preprocessor.joblib` | The fitted preprocessing transformer alone (scales `Time`, `Amount`), for reference/reuse. |
| `metadata.json` | see below |
| `metrics.json` | see below |
| `eda.json` | see below |
| `sample_transactions.json` | Real rows from the **held-out test split** for demos: `[{ "sample_id": "test-000123", "label": 0|1, "features": {Time, V1..V28, Amount} }]`, ~40 fraud + ~40 legit. |
| `figures/*.png` | EDA + evaluation plots (matplotlib/seaborn). |

`metadata.json`
```json
{
  "model_name": "XGBoost",                 // display name of best model
  "model_key": "xgboost",
  "imbalance_strategy": "class_weight|smote|undersample|none",
  "threshold": 0.42,                       // selected decision threshold on P(fraud)
  "threshold_method": "max F2 on validation split (recall-weighted)",
  "feature_columns": ["Time","V1",...,"Amount"],
  "trained_at": "2026-12-01T10:00:00Z",
  "dataset": {"rows": 284807, "fraud": 492, "legit": 284315, "sha256": "...", "source": "Kaggle mlg-ulb/creditcardfraud"},
  "split": {"test_size": 0.2, "random_state": 42, "train_rows": 0, "test_rows": 0, "stratified": true},
  "library_versions": {"sklearn": "...", "xgboost": "...", "imblearn": "..."}
}
```

`metrics.json`
```json
{
  "best_model_key": "xgboost",
  "selection_criterion": "text explaining how best model was chosen (NOT accuracy alone)",
  "models": [
    {
      "key": "logistic_regression", "name": "Logistic Regression",
      "imbalance_strategy": "class_weight", "threshold": 0.5,
      "accuracy": 0.0, "precision": 0.0, "recall": 0.0, "f1": 0.0,
      "roc_auc": 0.0, "pr_auc": 0.0, "false_positive_rate": 0.0,
      "confusion_matrix": {"tn": 0, "fp": 0, "fn": 0, "tp": 0},
      "classification_report": { ...sklearn output_dict... },
      "cv": {"folds": 5, "metric": "average_precision", "mean": 0.0, "std": 0.0},
      "roc_curve": [{"fpr": 0.0, "tpr": 0.0}],          // downsampled ≤ 200 points
      "pr_curve":  [{"recall": 0.0, "precision": 0.0}], // downsampled ≤ 200 points
      "train_seconds": 0.0
    }
  ],
  "imbalance_experiments": [
    {"model_key": "logistic_regression", "strategy": "smote", "precision": 0, "recall": 0, "f1": 0, "pr_auc": 0, "roc_auc": 0}
  ],
  "feature_importance": [{"feature": "V14", "importance": 0.0}]   // best model, top 15
}
```

`eda.json`
```json
{
  "rows": 284807, "columns": 31, "fraud": 492, "legit": 284315, "fraud_pct": 0.1727,
  "missing_values": 0, "duplicate_rows": 1081, "duplicate_fraud_rows": 19,
  "amount_stats": {"legit": {"mean":0,"median":0,"max":0,"std":0}, "fraud": {...}},
  "amount_histogram": [{"bin_start": 0, "bin_end": 10, "legit": 0, "fraud": 0}],   // log-ish bins
  "hourly": [{"hour": 0, "legit": 0, "fraud": 0, "fraud_rate": 0.0}],             // hour = (Time//3600)%24
  "time_series": [{"hour_index": 0, "legit": 0, "fraud": 0}],                     // 0..47 hours of the 2-day window
  "class_correlation": [{"feature": "V17", "correlation": -0.33}],                // top 15 by |corr|
  "outliers": {"method": "IQR on Amount", "count": 0, "pct": 0.0},
  "generated_at": "ISO-8601"
}
```

## 5. Risk levels (shared by backend & frontend)

Let `p = P(fraud)` and `t = metadata.threshold`.

| Risk level | Rule |
|---|---|
| `LOW` | `p < 0.10` and `p < t` |
| `MEDIUM` | `0.10 ≤ p < t` |
| `HIGH` | `t ≤ p < 0.90` |
| `CRITICAL` | `p ≥ 0.90` and `p ≥ t` |

* `prediction = "FRAUD"` iff `p ≥ t`, else `"LEGITIMATE"`.
* `confidence = p if FRAUD else 1 - p`.

## 6. SQLite schema (`backend/data/fraudshield.db`, path overridable by env `FRAUDSHIELD_DB_PATH`)

```sql
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_reference TEXT UNIQUE NOT NULL,   -- e.g. "TXN-20261201-8F3A1C"
  transaction_amount REAL NOT NULL,
  prediction TEXT NOT NULL CHECK (prediction IN ('FRAUD','LEGITIMATE')),
  fraud_probability REAL NOT NULL,
  confidence REAL NOT NULL,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  model_name TEXT NOT NULL,
  threshold REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual','dataset_sample','simulated','batch')),
  actual_label INTEGER NULL,                    -- known ground truth (dataset sample / batch CSV with Class)
  features_json TEXT NOT NULL,                  -- the 30 input features
  created_at TEXT NOT NULL,                     -- ISO-8601 UTC
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','CONFIRMED_FRAUD','CONFIRMED_LEGITIMATE')),
  reviewed_at TEXT NULL,
  review_note TEXT NULL,
  batch_id TEXT NULL
);
CREATE TABLE model_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_key TEXT NOT NULL, model_name TEXT NOT NULL,
  accuracy REAL, precision REAL, recall REAL, f1 REAL, roc_auc REAL, pr_auc REAL,
  is_best INTEGER NOT NULL DEFAULT 0, trained_at TEXT, loaded_at TEXT NOT NULL
);
```
`model_metrics` is (re)synced from `metrics.json` at API startup.

## 7. REST API (base `/api`, JSON, FastAPI auto docs at `/docs`)

Errors always: `{"detail": "human readable message"}` with proper status (400/404/409/413/415/422/503).

| Method & path | Purpose |
|---|---|
| `GET /api/health` | `{status:"ok", model_loaded:bool, model_name:str|null, dataset_available:bool, artifacts_available:bool, version:"1.0.0", time:ISO}` |
| `GET /api/dashboard/stats` | `{dataset: <eda summary or null>, live: {...}, model: {...} or null}` (see below) |
| `POST /api/predict` | body `PredictRequest`, returns `PredictionResult` (201 not required; 200 ok) |
| `GET /api/transactions` | query: `page=1, page_size=10 (≤100), search, prediction=FRAUD|LEGITIMATE, risk_level, source, review_status, sort_by=created_at|transaction_amount|fraud_probability|id, sort_order=asc|desc, date_from, date_to` → `{items:[TransactionOut], total, page, page_size, pages}` |
| `GET /api/transactions/{id}` | `TransactionOut` incl. `features` |
| `POST /api/transactions/batch` | multipart `file` (.csv, ≤ `MAX_UPLOAD_MB` default 10 MB, ≤ `MAX_BATCH_ROWS` default 10 000 rows, must contain the 30 feature columns; optional `Class`) → `{batch_id, total_rows, fraud_count, legit_count, items:[PredictionResult] (first 500), evaluation: {precision, recall, f1, accuracy, confusion_matrix} | null}` |
| `POST /api/transactions/{id}/feedback` | header `X-Review-Token` must equal env `FRAUDSHIELD_REVIEW_TOKEN` (if env unset → 403 "Review is disabled"); body `{review_status:"CONFIRMED_FRAUD"|"CONFIRMED_LEGITIMATE", note?:str≤500}` → `TransactionOut` |
| `GET /api/analytics` | `{dataset: eda.json | null, live: {prediction_counts, risk_distribution, daily:[{date, fraud, legitimate}], amount_buckets:[{bucket, fraud, legitimate}], source_counts}, model: {confusion_matrix, precision_recall:[{model, precision, recall, f1}]} | null}` |
| `GET /api/models/performance` | `metrics.json` + `metadata.json` merged as `{available:bool, best_model_key, selection_criterion, threshold, models:[...], imbalance_experiments, feature_importance, metadata}`; if not trained → `{available:false, message}` (200) |
| `GET /api/samples?label=0|1&limit=10` | real held-out test rows from `sample_transactions.json` (for the form's "load real sample" button) |
| `POST /api/simulate` | `{count: 1..50, fraud_ratio: 0..1}` → draws **real held-out test rows** from samples, runs prediction, stores with `source='simulated'`, returns `[PredictionResult]`. Clearly labelled simulation of a transaction stream; no fabricated features. |

`PredictRequest`
```json
{ "features": {"Time": 0.0, "V1": 0.0, "...": 0.0, "V28": 0.0, "Amount": 0.0},
  "source": "manual" | "dataset_sample",   // default manual
  "actual_label": 0 | 1 | null,             // only for dataset samples
  "reference": "optional client ref" }
```
Validation: all 30 keys present, finite floats; `Amount ≥ 0`; `Time ≥ 0`; `|V*| ≤ 1000`; unknown keys → 422.

`PredictionResult`
```json
{ "id": 1, "transaction_reference": "TXN-...", "prediction": "FRAUD", "is_fraud": true,
  "fraud_probability": 0.97, "confidence": 0.97, "risk_level": "CRITICAL",
  "threshold": 0.42, "model_name": "XGBoost", "transaction_amount": 1.0,
  "source": "manual", "actual_label": null, "created_at": "ISO" }
```

`/api/dashboard/stats`
```json
{ "dataset": {"rows":0,"fraud":0,"legit":0,"fraud_pct":0.0} | null,
  "live": {"total_analysed":0,"fraud_detected":0,"legitimate":0,"fraud_pct":0.0,
           "detection_rate": 0.0|null,   // recall over live rows with known actual_label (or reviewed)
           "labelled_count": 0,
           "recent_suspicious":[PredictionResult x ≤5],
           "activity":[{"date":"YYYY-MM-DD","fraud":0,"legitimate":0}]  // last 14 days
          },
  "model": {"name":"XGBoost","recall":0,"precision":0,"f1":0,"roc_auc":0,"pr_auc":0,"threshold":0.42} | null }
```

### 7.1 Implementation notes (agreed additions after integration review)

* **Units:** `eda.json` `fraud_pct`, `hourly[].fraud_rate`, `outliers.pct` and dashboard `live.fraud_pct` are
  percentages (0–100). `live.detection_rate` and all model metrics are ratios (0–1).
* `GET /api/health` adds `artifacts: {file: bool}`. `/api/dashboard/stats` `model` adds `key`.
  `/api/analytics?days=30` `live` adds `total` and `review_counts`; count maps are zero-filled objects keyed by enum value.
* 422 responses carry a readable `detail` string plus `errors: [{loc, msg, type}]` (input values never echoed).
* `PredictRequest.reference` (optional, `^[A-Za-z0-9][A-Za-z0-9_.-]*$`, ≤64) becomes the `transaction_reference`; duplicates → 409.
* `BatchResult` adds `items_truncated`; evaluation metrics are `null` when undefined (0/0) and add `support`.
* `POST /api/admin/reload` (same `X-Review-Token` rule) forces an artifact reload; the API also hot-reloads on
  `model.joblib` / `metadata.json` mtime change.
* Exact duplicate rows are dropped **before** the stratified split (`DROP_DUPLICATES=True` in
  `ml/preprocessing.py`); `metadata.dataset` keeps raw counts, `metadata.split` the de-duplicated sizes.
* `metrics.json` / `metadata.json` carry extra keys (`validation`, `selection_score`, `hyperparameters`,
  `test_support`, `baseline_all_legit_accuracy`, `training.timings`, …); consumers must ignore unknown keys.

## 8. Configuration (env vars, see `.env.example`)

`FRAUDSHIELD_DB_PATH`, `FRAUDSHIELD_ARTIFACTS_DIR`, `FRAUDSHIELD_CORS_ORIGINS` (comma list, default `http://localhost:5173`),
`FRAUDSHIELD_REVIEW_TOKEN`, `MAX_UPLOAD_MB`, `MAX_BATCH_ROWS`, `LOG_LEVEL`. Frontend: `VITE_API_BASE_URL` (default `/api` via Vite proxy to `http://localhost:8000`).

## 9. Run commands

```powershell
# backend (from backend/)
.venv\Scripts\python -m ml.train            # requires data/raw/creditcard.csv
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
.venv\Scripts\python -m pytest -q
# frontend (from frontend/)
npm install; npm run dev
```
