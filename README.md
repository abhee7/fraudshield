# 🛡️ FraudShield — Credit Card Fraud Detection System

> **Detect Fraud. Protect Every Transaction.**
>
> A full-stack data science project: real Kaggle dataset → leakage-free ML pipeline (4 algorithms,
> 3 imbalance strategies) → FastAPI prediction service with SQLite history → React/TypeScript
> fintech dashboard.

> ⚠️ **Academic prototype.** FraudShield is a college data-science project. It is **not** a certified,
> audited or production-ready payment-security system and must not be used to make real decisions about
> real cardholders.

---

## Table of contents
1. [Introduction](#1-introduction) · 2. [Problem statement](#2-problem-statement) · 3. [Objectives](#3-objectives)
4. [Dataset](#4-dataset) · 5. [System architecture](#5-system-architecture) · 6. [Technology stack](#6-technology-stack)
7. [ML methodology](#7-machine-learning-methodology) · 8. [Model comparison & results](#8-model-comparison--evaluation-results)
9. [Installation](#9-installation) · 10. [Download the dataset](#10-download-the-dataset) · 11. [Train](#11-train-the-models)
12. [Run backend](#12-run-the-backend) · 13. [Run frontend](#13-run-the-frontend) · 14. [Tests](#14-tests)
15. [API](#15-api-reference) · 16. [Screenshots](#16-screenshots) · 17. [Future scope](#17-future-scope) · 18. [Project structure](#18-project-structure)

---

## 1. Introduction
Card-not-present fraud costs issuers and merchants billions every year. Fraud is *rare* (≈0.17 % of
transactions in our dataset), so a model that simply says "legitimate" for everything is ≈99.8 %
accurate — and completely useless. FraudShield shows how to build, evaluate and serve a fraud classifier
properly: stratified splits, resampling only inside training folds, recall-oriented threshold tuning,
PR-AUC-based model selection, and an application that records every prediction for later review.

## 2. Problem statement
Given an anonymised card transaction (time offset, amount and 28 PCA components), estimate the
probability that it is fraudulent and classify it, maximising the share of frauds caught (**recall**)
while keeping false alarms (**precision / false-positive rate**) at an acceptable level, on a dataset
where the positive class is ~1 in 580.

## 3. Objectives
* Use the **real** ULB/Worldline dataset — no synthetic substitutes.
* Perform EDA: missing values, duplicates, outliers, class imbalance, amount/time patterns.
* Train and compare **Logistic Regression, Decision Tree, Random Forest and XGBoost**.
* Compare **class weights, SMOTE and random undersampling** without data leakage.
* Evaluate with Precision, Recall, F1, ROC-AUC, PR-AUC and confusion matrices — *not* accuracy alone.
* Serve the best model through a validated REST API with prediction history (SQLite).
* Provide a professional dashboard: single & batch prediction, history, analytics, model performance.

## 4. Dataset
| | |
|---|---|
| Name | Credit Card Fraud Detection |
| Source | Kaggle — [`mlg-ulb/creditcardfraud`](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) |
| Publisher | Machine Learning Group, Université Libre de Bruxelles & Worldline |
| License | Open Database License (ODbL) v1.0 (see the Kaggle page) |
| Size | 284,807 transactions, 492 frauds (0.172 %), 31 columns |
| Columns | `Time`, `V1…V28` (PCA components), `Amount`, `Class` (0 = legitimate, 1 = fraud) |

**Important:** for confidentiality the original features were transformed with PCA. The dataset has
**no** cardholder name, card number, merchant, location or card type — FraudShield never pretends
otherwise. The prediction form therefore uses the real 30-feature schema, and the "simulator" replays
real held-out test transactions (clearly labelled *simulated*).

Citation: A. Dal Pozzolo, O. Caelen, R. A. Johnson, G. Bontempi, *"Calibrating Probability with
Undersampling for Unbalanced Classification,"* IEEE SSCI, 2015. Full details: [`docs/dataset.md`](docs/dataset.md).

## 5. System architecture
```mermaid
flowchart LR
  CSV[(creditcard.csv<br/>Kaggle)] --> DC[ml.data_check<br/>verify schema + sha256]
  DC --> EDA[ml.eda<br/>eda.json + figures]
  DC --> PP[ml.preprocessing<br/>dedup · stratified split · scalers]
  PP --> TR[ml.train<br/>4 models × 3 imbalance strategies<br/>CV · F2 threshold]
  TR --> ART[(artifacts/<br/>model.joblib · metrics.json<br/>metadata.json · samples)]
  ART --> API[FastAPI :8000<br/>/api/*]
  API <--> DB[(SQLite<br/>transactions · model_metrics)]
  API <-->|Axios JSON| UI[React + TS + Tailwind<br/>Vite :5173]
```
* The ML pipeline runs offline and writes versioned artifacts; the API only reads them and hot-reloads
  when they change.
* Every statistic in the UI comes from `eda.json` (dataset), `metrics.json` (model) or SQLite (live
  predictions); each card is tagged **DATASET**, **MODEL**, **LIVE** or **SIMULATED**.

The full integration contract (artifact schemas, DB schema, endpoint shapes, risk levels) is in
[`docs/architecture.md`](docs/architecture.md).

## 6. Technology stack
| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, Axios, React Router |
| Backend | Python 3.14, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, SQLite |
| Data science | Pandas, NumPy, Scikit-learn, XGBoost, Imbalanced-learn, Matplotlib, Seaborn, Joblib, Jupyter |
| Quality | Pytest, FastAPI TestClient, oxlint, TypeScript strict build |
| Ops | Docker / docker-compose (optional) |

## 7. Machine learning methodology
1. **Verify** the CSV (31 columns in order, numeric, class values, expected counts, SHA-256).
2. **EDA** → `artifacts/eda.json` + `artifacts/figures/eda_*.png` and `notebooks/fraud_analysis.ipynb`.
3. **Deduplicate** exact duplicate rows (so identical twins cannot sit on both sides of the split), then
   **stratified 80/20 train/test split**. The test set is untouched until the final evaluation.
4. **Validation split** (20 % of train, stratified) for strategy selection and threshold tuning.
5. **Preprocessing inside the pipeline**: `StandardScaler(Time)`, `RobustScaler(Amount)`, V1–V28 passed through
   — fitted on training data only.
6. **Imbalance strategies** per model: class weights / `scale_pos_weight`, SMOTE, random undersampling —
   implemented as `imblearn` Pipelines so resampling happens only during `fit` (never on validation/test).
7. **Models**: Logistic Regression, Decision Tree, Random Forest, XGBoost.
8. **Threshold** per model = maximiser of **F2** on validation (recall weighted 2× over precision).
9. **5-fold stratified cross-validation** (average precision) on the training portion.
10. **Best-model selection** by cross-validated **PR-AUC** (tie-break: validation recall) — never by
    accuracy and never by peeking at the test set.
11. **Refit** on train + validation, evaluate **once** on test, save artifacts with Joblib.

Full write-up for submission: [`docs/methodology.md`](docs/methodology.md).

## 8. Model comparison & evaluation results
Results are generated **automatically** by `python -m ml.train` into
[`docs/results.md`](docs/results.md), `backend/artifacts/metrics.json` and the in-app *Model
Performance* page. The table below is copied from the run of **2026-12-02** (full mode, 5-fold CV,
dataset SHA-256 `76274b69…98551a89`, 1,081 exact duplicates removed; test split = 56,746 transactions
incl. 95 frauds). Re-running training regenerates `docs/results.md`, which is authoritative.

| Model | Imbalance strategy | Threshold | Precision | Recall | F1 | PR-AUC | ROC-AUC | FPR | CV PR-AUC |
|---|---|---|---|---|---|---|---|---|---|
| Logistic Regression | SMOTE | 0.999 | 0.755 | 0.779 | 0.767 | 0.675 | 0.960 | 0.00042 | 0.752 ± 0.028 |
| Decision Tree | SMOTE | 0.997 | 0.624 | 0.716 | 0.667 | 0.469 | 0.863 | 0.00072 | 0.511 ± 0.027 |
| Random Forest | class weights | 0.541 | 0.910 | 0.747 | 0.821 | 0.804 | 0.972 | 0.00012 | 0.820 ± 0.036 |
| **XGBoost** ⭐ | SMOTE | 0.886 | 0.871 | 0.779 | 0.822 | 0.810 | 0.970 | 0.00019 | **0.825 ± 0.032** |

**Best model: XGBoost + SMOTE** (chosen by highest cross-validated PR-AUC, not by accuracy and not by
test results). On the held-out test split it catches **74 of 95 frauds (recall 0.779)** with **11 false
alarms among 56,651 legitimate transactions** (precision 0.871, FPR 0.019 %). For comparison, labelling
everything "legitimate" would score 99.83 % accuracy while catching zero frauds.

Notes: Random Forest is a close second (higher precision, slightly lower recall). With ~95 test frauds,
one fraud ≈ 1 percentage point of recall, so differences of a few points between models are within noise.

## 9. Installation
Prerequisites: **Python 3.14** (3.12+ works, but use the same version for training and serving),
**Node.js 22+**, Git. Windows PowerShell commands shown; on macOS/Linux use `source .venv/bin/activate`
and forward slashes.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
npm install
```
Optional: copy `.env.example` to `backend/.env` and adjust (CORS origins, upload limits, review token).

## 10. Download the dataset
**Option A — manual (no API key needed)**
1. Sign in at <https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud> and click **Download**.
2. Unzip and place the file at `backend/data/raw/creditcard.csv`.

**Option B — Kaggle API**
1. Kaggle → *Settings* → *API* → generate a token; set `KAGGLE_API_TOKEN` (or save it as
   `%USERPROFILE%\.kaggle\access_token`). A legacy `kaggle.json` in `%USERPROFILE%\.kaggle\` or
   `kaggle auth login` also work (never commit credentials — they are git-ignored).
2. From `backend/`: `.venv\Scripts\python -m ml.data_check --download`
   (equivalent to `kaggle datasets download -d mlg-ulb/creditcardfraud` + unzip + verify).

**Verify:**
```powershell
cd backend
.venv\Scripts\python -m ml.data_check
```
Expected: 284,807 rows · 31 columns · 492 frauds · 284,315 legitimate.

## 11. Train the models
```powershell
cd backend
.venv\Scripts\python -m ml.train          # full run (EDA + 4 models × 3 strategies + 5-fold CV)
.venv\Scripts\python -m ml.train --fast   # quicker, smaller ensembles, 3-fold CV
.venv\Scripts\python -m ml.predict --sample fraud   # sanity check on a real held-out fraud
```
Outputs: `backend/artifacts/{model,preprocessor}.joblib`, `metadata.json`, `metrics.json`, `eda.json`,
`sample_transactions.json`, `figures/*.png`, `models/*.joblib`, and `docs/results.md`.
To execute the EDA notebook with outputs: `.venv\Scripts\python notebooks\build_notebook.py`.

## 12. Run the backend
```powershell
cd backend
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```
* Health: <http://localhost:8000/api/health> · Interactive docs: <http://localhost:8000/docs>
* The API starts even before training (`model_loaded: false`; prediction endpoints return 503 with
  instructions) and hot-reloads new artifacts automatically.
* To enable analyst reviews (`POST /api/transactions/{id}/feedback`), set `FRAUDSHIELD_REVIEW_TOKEN` in
  `backend/.env` and enter the same token in the UI when reviewing.

## 13. Run the frontend
```powershell
cd frontend
npm run dev        # http://localhost:5173  (proxies /api → http://localhost:8000)
npm run build      # production build into frontend/dist
```

**Docker (optional):** train first, then `docker compose up --build`.

## 14. Tests
```powershell
cd backend
.venv\Scripts\python -m pytest -q
# end-to-end integration + cross-implementation checks (from the project root)
cd ..
backend\.venv\Scripts\python -m pytest tests -q
```
Covers preprocessing (schema, leakage-free split, scaler fit on train only), EDA output, the complete
training pipeline on a tiny **test-only** synthetic fixture (never written to `artifacts/`), model
loading in a clean process, risk levels, and every API endpoint (validation, 4xx/5xx paths, batch upload
limits, review auth, dashboard numbers vs. DB). Tests that need the real CSV are skipped until it is
present. See [`docs/testing.md`](docs/testing.md) for the QA report.

## 15. API reference
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Service + model status |
| GET | `/api/dashboard/stats` | Dataset stats, live activity, model summary |
| POST | `/api/predict` | Predict one transaction (30 features) |
| GET | `/api/transactions` | History with search, filters, sorting, pagination |
| GET | `/api/transactions/{id}` | One transaction incl. features |
| POST | `/api/transactions/batch` | CSV upload (≤10 MB, ≤10,000 rows) batch prediction |
| POST | `/api/transactions/{id}/feedback` | Record reviewed outcome (`X-Review-Token`) |
| GET | `/api/analytics` | Dataset, live and model analytics |
| GET | `/api/models/performance` | All model metrics, curves, experiments |
| GET | `/api/samples` | Real held-out test transactions for demos |
| POST | `/api/simulate` | Replay real held-out transactions as a simulated stream |
| POST | `/api/admin/reload` | Force artifact reload (`X-Review-Token`) |

Risk levels (p = fraud probability, t = tuned threshold): **LOW** p < 0.10 · **MEDIUM** 0.10 ≤ p < t ·
**HIGH** t ≤ p < 0.90 · **CRITICAL** p ≥ 0.90.

## 16. Screenshots
Captured at 1440 px from the running application with the real trained model (XGBoost, 2026-12-02).
The live activity shown comes from the built-in simulator, which replays **real held-out test
transactions** and labels them SIMULATED. Full-size images are in [`docs/screenshots/`](docs/screenshots/).

The dashboard layout follows the **ArchitectUI** admin template (DashboardPack, MIT licence), rebuilt in
Tailwind: a 60 px header, a sidebar with section headings that collapses to an 80 px icon rail, a page-title
band on every page, and a footer bar. The app has a **light theme (default)** and the original **dark-navy
theme**; the sun/moon button in the header switches between them and the choice is remembered.

### Dashboard
Dataset statistics (from `eda.json`) are kept separate from live application activity (from SQLite).

![FraudShield dashboard, light theme](docs/screenshots/dashboard.png)

| Dark theme | Collapsed sidebar | Mobile |
|---|---|---|
| ![Dashboard in the dark theme](docs/screenshots/dashboard-dark.png) | ![Sidebar collapsed to the icon rail](docs/screenshots/sidebar-collapsed.png) | ![Mobile dashboard](docs/screenshots/mobile.png) |

### Fraud detection
A real held-out fraud from the test split is flagged (left), and a real legitimate transaction is cleared (right).
The fraud probability meter marks the tuned threshold *t = 0.886*. Each result is checked against the true label.
Not every fraud is caught: the model's test recall is 0.779 (see [§8](#8-model-comparison--evaluation-results)).

| Fraud alert | Legitimate transaction |
|---|---|
| ![Fraud alert detected](docs/screenshots/detect-fraud.png) | ![Legitimate transaction](docs/screenshots/detect-legit.png) |

### Transaction stream simulator
![Stream simulator replaying real held-out transactions](docs/screenshots/simulator.png)

### Transaction history
Searchable, filterable, sortable and paginated history, with a detail drawer showing all 30 features and the analyst-review action.

| History | Transaction detail |
|---|---|
| ![Transaction history](docs/screenshots/transactions.png) | ![Transaction detail drawer](docs/screenshots/transaction-detail.png) |

### Analytics
Class balance, amount distribution by class, hourly fraud rate, the 48-hour time series and the features most correlated with fraud, all computed from the real dataset.

![Analytics](docs/screenshots/analytics.png)

### Model performance
Selected model and why it was chosen, comparison of all four models, ROC and PR curves, confusion matrices and imbalance-strategy experiments.

![Model performance](docs/screenshots/models.png)

### About
![About page](docs/screenshots/about.png)

## 17. Future scope
* Real-time streaming (Kafka) and concept-drift monitoring; periodic retraining with reviewed labels.
* Cost-sensitive evaluation (fraud amount saved vs. review cost) and probability calibration.
* Model explainability per prediction (SHAP values).
* Graph/sequence features on non-anonymised data (velocity, device, merchant) where legally available.
* Authentication & role-based access for analysts; audit trail; PostgreSQL for multi-user deployments.
* Autoencoder / isolation-forest anomaly detection as a complementary unsupervised signal.

## 18. Project structure
```
FraudShield/
├── backend/
│   ├── app/                 FastAPI app (api/, schemas/, services/, database/, utils/, main.py)
│   ├── ml/                  config, data_check, preprocessing, eda, train, evaluate, predict
│   ├── data/raw/            creditcard.csv (you download it; git-ignored)
│   ├── artifacts/           trained model, metrics, eda.json, figures (generated)
│   ├── notebooks/           fraud_analysis.ipynb (+ build_notebook.py)
│   ├── tests/               pytest suite
│   ├── requirements.txt · Dockerfile · pytest.ini
├── frontend/                React + TS + Vite + Tailwind app (src/pages, components, layouts, services, hooks, types)
├── docs/                    architecture, dataset, methodology, results, design-system, testing
├── .env.example · .gitignore · docker-compose.yml · README.md
```

---
**Dataset attribution:** ULB Machine Learning Group & Worldline, via Kaggle (`mlg-ulb/creditcardfraud`), ODbL v1.0.
