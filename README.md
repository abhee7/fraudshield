# FraudShield

Explainable, cost-sensitive credit card fraud detection: a Python ML pipeline, a FastAPI model service, and a React dashboard built on the Pixel.io template (Vite + Tailwind + Framer Motion).

**Core idea:** only about 0.17% of transactions are fraud, so a model that always says "legit" gets 99.8% accuracy and catches nothing. FraudShield is judged on precision-recall and on the **money lost** to missed fraud and false alarms, and it explains every decision with SHAP.

## Features

* **Cross-validated model comparison:** 8 models, 5-fold stratified CV (mean ± std PR-AUC), then one look at a held-out test set.
* **Hyper-parameter tuning:** randomized search (25 candidates x 5 folds) scored by PR-AUC.
* **Probability calibration:** isotonic calibration, so a score is a real probability (Brier score reported).
* **Amount-based cost:** a missed fraud costs its transaction amount, a false alarm costs a $5 review. Compared with a flat-cost version in the simulator.
* **Expected loss per transaction:** `probability x amount` versus the cost of a manual review.
* **Batch scoring:** upload a CSV (up to 50,000 rows), get transactions ranked by risk with top reasons, an optional accuracy check, and a flagged-only download.
* **Explainability:** SHAP contributions per transaction.

## Architecture

```
ml/train.py  ->  artifacts/ (model.joblib, explainer.joblib, metrics.json, threshold.json,
                             samples.json, sample_batch.csv)
                      |
              api/main.py  (FastAPI: /predict /explain /batch /metrics /samples /sample-batch)
                      |
              frontend/  (React + Vite + Tailwind + Recharts; /api/* dev proxy -> FastAPI)
```

| Folder | What it holds |
|---|---|
| `data/` | `download_data.py` (fetches the real Kaggle file) and `creditcard.csv` |
| `ml/` | `common.py` (features, cost helpers), `train.py` (full pipeline), `explain.py` (SHAP) |
| `notebooks/` | `fraudshield.ipynb`: EDA, CV, tuning, calibration, amount-based cost, SHAP (already executed) |
| `api/` | `main.py`, the FastAPI model service |
| `frontend/` | React app (Pixel.io template): landing, Overview, Models, Cost simulator, Live predict, Batch scoring |

## Run it

One-time setup (Python 3.12+ and Node 20+):

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt   # Windows
cd frontend && npm install
```

Get the data and train (about 4 minutes, mostly the tuning and cross-validation). This creates `artifacts/`:

```bash
.venv/Scripts/python.exe data/download_data.py   # real Kaggle dataset, 144 MB
.venv/Scripts/python.exe ml/train.py
```

Start the two services in separate terminals, from the project root:

```bash
.venv/Scripts/python.exe -m uvicorn api.main:app --port 8000
```

```bash
cd frontend && npm run dev
```

Open http://localhost:5173. Or run `./start.ps1` on Windows to start both. The dev server proxies `/api/*` to the FastAPI service on port 8000 (set `FASTAPI_URL` to change it).

> **Template license:** the frontend is built on the Pixel.io template (PrebuiltUI), licensed for one end product. Do not publish the template source publicly (for example on a public GitHub repo).

## Dataset

Kaggle "Credit Card Fraud Detection" (ULB / Worldline, `mlg-ulb/creditcardfraud`): 284,807 European card transactions over two days, 492 frauds (0.173%). Features are `Time`, `Amount`, and `V1..V28` (anonymised PCA components). The file contains 1,081 duplicate rows, which are left as they are.

After changing the data, re-run `python ml/train.py`, restart the API, and re-run the notebook: `jupyter nbconvert --to notebook --execute --inplace notebooks/fraudshield.ipynb`.

## Results

Development set: 227,845 transactions (394 frauds) for cross-validation. Held-out test set: 56,962 transactions, 98 frauds, used once. Thresholds come from out-of-fold predictions, never from the test set.

| Model | CV PR-AUC (mean ± std) | Test PR-AUC | Fraud caught | Money lost |
|---|---|---|---|---|
| XGBoost + SMOTE | 0.850 ± 0.024 | 0.883 | 87.8% | $1,910 |
| XGBoost | 0.853 ± 0.017 | 0.882 | 89.8% | $2,298 |
| XGBoost (tuned) | 0.850 ± 0.021 | 0.881 | 84.7% | $1,982 |
| **XGBoost (tuned + calibrated), served** | 0.847 ± 0.019 | 0.874 | 84.7% | $2,012 |
| Random Forest | 0.832 ± 0.023 | 0.846 | 88.8% | $2,147 |
| Logistic Regression + SMOTE | 0.761 ± 0.047 | 0.743 | 86.7% | $2,141 |
| Logistic Regression | 0.744 ± 0.053 | 0.713 | 84.7% | $2,073 |
| Isolation Forest (unsupervised) | n/a | 0.171 | 71.4% | $6,915 |

"Money lost" is amount-based: the amounts of missed frauds plus $5 per false alarm. The "always legit" model scores 99.83% accuracy, catches nothing and loses $10,645 (or $49,000 if every missed fraud cost a flat $500).

**Honest reading of these numbers**
* The four boosted-tree variants are within one standard deviation of each other, so with 98 test frauds their order is not meaningful. Gradient boosting versus linear models and the unsupervised baseline is a real gap.
* **Tuning did not beat the default XGBoost** (CV PR-AUC 0.851 versus 0.853). The default was already near the optimum.
* **Calibration** improved the Brier score slightly (0.00041 to 0.00038). The served model is the calibrated one because its probabilities are meaningful, which makes expected loss possible, not because it wins on PR-AUC.
* The chosen threshold depends on how a mistake is priced: amount-based cost gives about 0.12 to 0.15, a flat $500 gives about 0.02 (see the Cost simulator).

## API

| Endpoint | Purpose |
|---|---|
| `GET /health`, `GET /metrics`, `GET /samples` | status, evaluation results, example transactions |
| `POST /predict` | calibrated fraud probability, decision, expected loss, review recommendation |
| `POST /explain` | SHAP contributions for one transaction |
| `POST /batch` | score a CSV (`text/csv` body); columns `Time, V1..V28, Amount`, optional `Class` |
| `GET /sample-batch` | a 2,000-transaction demo CSV of held-out data (30 frauds) |

## Design decisions (for the viva)

* **No leakage:** a stratified test set is set aside first. Everything else uses 5-fold stratified cross-validation, and SMOTE sits inside the pipeline so it only sees training folds.
* **PR-AUC over ROC-AUC:** ROC-AUC is at least 0.95 for every model here, which flatters them. PR-AUC separates them (0.17 versus about 0.88).
* **Amount-based cost:** a missed fraud costs the stolen amount (median fraud is only about $9), a false alarm costs a $5 review. The threshold minimises this on out-of-fold predictions.
* **Calibration:** class-weighted XGBoost ranks well but is overconfident. Isotonic calibration makes `probability x amount` a usable expected loss.
* **Explainability:** XGBoost native TreeSHAP (`pred_contribs`) on the uncalibrated tuned model (same trees). Features `V1..V28` are anonymised PCA components, so explanations name components rather than human-readable reasons.
* **Separation of concerns:** training is offline, the API only loads artifacts, and the browser talks only to the frontend, which proxies `/api/*` to FastAPI (no CORS setup, model URL stays out of client code).

## Limitations

Only 98 test frauds, so differences between similar models are within noise; the $5 review cost is an assumption, not a measurement; a static two-day dataset cannot show concept drift; anonymised features limit how readable the explanations are.
