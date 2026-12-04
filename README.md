<p align="center">
  <img src="docs/assets/banner.svg" alt="FraudShield — Catch card fraud with machine learning. Academic prototype." width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white" alt="Python 3.14">
  <img src="https://img.shields.io/badge/FastAPI-0.165-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/scikit--learn-1.9-F7931E?logo=scikitlearn&logoColor=white" alt="scikit-learn">
  <img src="https://img.shields.io/badge/XGBoost-3.4-3F6AD8" alt="XGBoost">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4">
  <img src="https://img.shields.io/badge/tests-703_passed-2EA44F?logo=pytest&logoColor=white" alt="703 tests passed">
</p>

<p align="center">
  <a href="#-results"><b>Results</b></a> ·
  <a href="#-quick-start"><b>Quick start</b></a> ·
  <a href="#%EF%B8%8F-screenshots"><b>Screenshots</b></a> ·
  <a href="#-how-it-works"><b>How it works</b></a> ·
  <a href="docs/methodology.md"><b>Methodology</b></a> ·
  <a href="docs/results.md"><b>Full results</b></a>
</p>

<br>

**FraudShield** is a full-stack data science project that detects fraudulent credit-card transactions.
It trains and compares four machine-learning models on the **real** Kaggle / ULB dataset of 284,807
transactions, serves the best one through a **FastAPI** service, and puts everything in a **React**
dashboard: single and batch prediction, a live transaction history, analytics and a model-performance report.

> [!IMPORTANT]
> **Academic prototype.** FraudShield is a college data-science project. It is **not** a certified, audited
> or production-ready payment-security system, and it must not be used to make decisions about real cardholders.

<table align="center">
  <tr>
    <td align="center"><h3>284,807</h3>real transactions<br><sub>492 frauds · 0.17 %</sub></td>
    <td align="center"><h3>4 × 3</h3>models × imbalance<br>strategies compared</td>
    <td align="center"><h3>74 / 95</h3>test frauds caught<br><sub>recall 0.779</sub></td>
    <td align="center"><h3>0.810</h3>PR-AUC<br><sub>XGBoost + SMOTE</sub></td>
    <td align="center"><h3>11</h3>false alarms in<br><sub>56,651 legitimate</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="FraudShield dashboard" width="100%">
</p>

---

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🧠 Real machine learning</h4>
      Logistic Regression, Decision Tree, Random Forest and XGBoost, each tried with class weights,
      SMOTE and undersampling. 5-fold cross-validation, an F2-tuned decision threshold, and model
      selection by PR-AUC, never by accuracy.
    </td>
    <td width="50%" valign="top">
      <h4>🔍 Fraud detection</h4>
      Score one transaction (all 30 real features), upload a CSV of up to 10,000 rows, or replay a
      simulated stream of <i>real</i> held-out test transactions. Results show a probability meter,
      a risk level and whether the prediction matched the true label.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>📊 Analytics &amp; model report</h4>
      Class balance, amount and hourly patterns, top fraud-correlated features, ROC and PR curves,
      confusion matrices and imbalance experiments. Every number comes from the dataset, the training
      run or the database, never hard-coded.
    </td>
    <td valign="top">
      <h4>🗂️ Transaction history</h4>
      Every prediction is stored in SQLite with search, filters, sorting and pagination. A detail
      panel shows all 30 features, and analysts can confirm the real outcome (token-protected).
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>🎨 Polished dashboard</h4>
      ArchitectUI-style admin layout with a collapsible sidebar, a light theme and a dark-navy theme,
      responsive down to phone size, keyboard accessible.
    </td>
    <td valign="top">
      <h4>✅ Tested &amp; documented</h4>
      703 pytest tests (data, ML pipeline, every API endpoint, end-to-end), plus documentation on
      architecture, dataset, methodology, results and testing, ready for submission.
    </td>
  </tr>
</table>

---

## 🏆 Results

All four models were evaluated **once** on a held-out test split of 56,746 transactions (95 frauds), each at
its own tuned threshold. These numbers come from the training run of 2026-12-02; re-running training
regenerates [`docs/results.md`](docs/results.md), which is authoritative.

| Model | Imbalance strategy | Precision | Recall | F1 | PR-AUC | ROC-AUC | CV PR-AUC |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Logistic Regression | SMOTE | 0.755 | 0.779 | 0.767 | 0.675 | 0.960 | 0.752 ± 0.028 |
| Decision Tree | SMOTE | 0.624 | 0.716 | 0.667 | 0.469 | 0.863 | 0.511 ± 0.027 |
| Random Forest | class weights | **0.910** | 0.747 | 0.821 | 0.804 | **0.972** | 0.820 ± 0.036 |
| **⭐ XGBoost** | SMOTE | 0.871 | **0.779** | **0.822** | **0.810** | 0.970 | **0.825 ± 0.032** |

> [!NOTE]
> **Why not accuracy?** Only 0.17 % of transactions are fraud, so a model that labels *everything* legitimate
> scores **99.83 % accuracy while catching zero frauds**. FraudShield picks the model with the best
> cross-validated **PR-AUC** and never looks at the test set when choosing.

**Best model: XGBoost + SMOTE**, decision threshold **t = 0.886**. On the test split it catches **74 of 95
frauds** and raises only **11 false alarms** among 56,651 legitimate transactions. About 1 in 5 frauds still
gets through, and Random Forest is a close second. With 95 test frauds, one fraud is worth about 1 point
of recall, so small gaps between models are within noise.

<details>
<summary><b>Confusion matrix of the best model</b></summary>

| | Predicted legitimate | Predicted fraud |
|---|:---:|:---:|
| **Actually legitimate** | 56,640 | 11 *(false alarms)* |
| **Actually fraud** | 21 *(missed)* | **74** *(caught)* |

</details>

---

## ⚡ Quick start

> **Prerequisites:** Python 3.14 (3.12+ works; train and serve with the same version), Node.js 22+, Git.
> Commands are for Windows PowerShell; on macOS/Linux use `.venv/bin/python` and forward slashes.

**1. Install**
```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
npm install
```

**2. Get the dataset.** Sign in to [Kaggle](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud), click
**Download**, unzip, and put `creditcard.csv` in `backend/data/raw/`. Then verify it:
```powershell
cd backend
.venv\Scripts\python -m ml.data_check     # expect 284,807 rows · 31 columns · 492 frauds
```

**3. Train** (about 2 minutes; writes the model, metrics, figures and `docs/results.md`)
```powershell
.venv\Scripts\python -m ml.train
```

**4. Run** (two terminals)
```powershell
cd backend;  .venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```
```powershell
cd frontend; npm run dev
```
Open **http://localhost:5173**. API docs are at http://localhost:8000/docs.

<details>
<summary><b>More options: Kaggle API download, fast training, Docker, analyst reviews</b></summary>

- **Kaggle API instead of manual download:** generate a token under Kaggle → *Settings* → *API*, set
  `KAGGLE_API_TOKEN` (or save it as `%USERPROFILE%\.kaggle\access_token`; a legacy `kaggle.json` also works),
  then run `.venv\Scripts\python -m ml.data_check --download`. Credentials are git-ignored; never commit them.
- **Faster training:** `.venv\Scripts\python -m ml.train --fast` (smaller ensembles, 3-fold CV).
- **Sanity check:** `.venv\Scripts\python -m ml.predict --sample fraud` scores a real held-out fraud.
- **Notebook with outputs:** `.venv\Scripts\python notebooks\build_notebook.py`.
- **Docker:** train first, then `docker compose up --build`.
- **Analyst reviews:** copy `.env.example` to `backend/.env`, set `FRAUDSHIELD_REVIEW_TOKEN`, and enter the
  same token in the UI when confirming a transaction's outcome.
- The API starts even before training (`model_loaded: false`; prediction endpoints answer 503 with
  instructions) and reloads new model files automatically.

</details>

---

## 🖼️ Screenshots

<table>
  <tr>
    <td width="50%" align="center"><b>Fraud alert</b><br><sub>A real held-out fraud flagged at 100 %</sub></td>
    <td width="50%" align="center"><b>Legitimate transaction</b><br><sub>A real legitimate sample cleared</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/detect-fraud.png" alt="Fraud alert detected"></td>
    <td><img src="docs/screenshots/detect-legit.png" alt="Legitimate transaction"></td>
  </tr>
  <tr>
    <td align="center"><b>Transaction stream simulator</b><br><sub>Replays real held-out transactions</sub></td>
    <td align="center"><b>Transaction history</b><br><sub>Search, filter, sort, paginate</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/simulator.png" alt="Stream simulator"></td>
    <td><img src="docs/screenshots/transactions.png" alt="Transaction history"></td>
  </tr>
  <tr>
    <td align="center"><b>Model performance</b><br><sub>Comparison, curves, confusion matrices</sub></td>
    <td align="center"><b>Analytics</b><br><sub>Dataset, live and model insights</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/models.png" alt="Model performance"></td>
    <td><img src="docs/screenshots/analytics.png" alt="Analytics"></td>
  </tr>
</table>

<details>
<summary><b>More: dark theme, collapsed sidebar, mobile, transaction detail, About page</b></summary>
<br>

| Dark theme | Collapsed sidebar | Mobile |
|---|---|---|
| ![Dashboard in the dark theme](docs/screenshots/dashboard-dark.png) | ![Sidebar collapsed to the icon rail](docs/screenshots/sidebar-collapsed.png) | ![Mobile dashboard](docs/screenshots/mobile.png) |

| Transaction detail | About page |
|---|---|
| ![Transaction detail drawer](docs/screenshots/transaction-detail.png) | ![About page](docs/screenshots/about.png) |

Screenshots were captured at 1440 px from the running app with the real trained model. Live activity comes
from the built-in simulator, which replays real held-out test transactions and labels them **SIMULATED**.

</details>

---

## 🧠 How it works

```mermaid
flowchart LR
  CSV[(creditcard.csv<br/>Kaggle)] --> DC[Verify<br/>schema + SHA-256]
  DC --> EDA[EDA<br/>eda.json + figures]
  DC --> PP[Preprocess<br/>dedup · stratified split · scaling]
  PP --> TR[Train<br/>4 models × 3 imbalance strategies<br/>5-fold CV · F2 threshold]
  TR --> ART[(Artifacts<br/>model · metrics · samples)]
  ART --> API[FastAPI<br/>/api/*]
  API <--> DB[(SQLite<br/>transaction history)]
  API <-->|JSON| UI[React dashboard]
```

1. **Verify** the CSV: 31 columns in order, numeric values, valid labels, expected counts, SHA-256.
2. **Explore** it (EDA): missing values, duplicates, outliers, class imbalance, amount and time patterns.
3. **Remove 1,081 exact duplicates**, then make a **stratified 80/20 train/test split**. The test set stays
   untouched until the very end.
4. **Scale** `Time` (StandardScaler) and `Amount` (RobustScaler) inside the pipeline, fitted on training data only.
5. **Balance** the classes three ways: class weights, SMOTE, undersampling. Resampling runs only during
   training, never on validation or test data.
6. **Tune** each model's decision threshold to maximise **F2** (recall counts twice as much as precision).
7. **Select** the best model by 5-fold cross-validated **PR-AUC**, then refit and evaluate it **once** on test.

**Risk levels** shown in the app (p = fraud probability, t = 0.886): **LOW** p < 0.10 · **MEDIUM** 0.10 ≤ p < t ·
**HIGH** t ≤ p < 0.90 · **CRITICAL** p ≥ 0.90.

Full write-up for submission: [`docs/methodology.md`](docs/methodology.md) ·
integration contract: [`docs/architecture.md`](docs/architecture.md).

---

## 📚 About the project

<details open>
<summary><b>Problem statement &amp; objectives</b></summary>
<br>

Card-not-present fraud costs issuers and merchants billions every year, but fraud is *rare*: about 1 in 580
transactions here. Given an anonymised transaction (time offset, amount and 28 PCA components), FraudShield
estimates the probability that it is fraudulent, aiming to catch as many frauds as possible (**recall**) while
keeping false alarms low (**precision**, false-positive rate).

**Objectives**
- Use the **real** ULB / Worldline dataset, with no synthetic substitutes.
- Explore the data: missing values, duplicates, outliers, class imbalance, amount and time patterns.
- Train and compare **Logistic Regression, Decision Tree, Random Forest and XGBoost**.
- Compare **class weights, SMOTE and random undersampling** without data leakage.
- Evaluate with Precision, Recall, F1, ROC-AUC, PR-AUC and confusion matrices, not accuracy alone.
- Serve the best model through a validated REST API with prediction history.
- Provide a professional dashboard for single and batch prediction, history, analytics and model performance.

</details>

<details>
<summary><b>Dataset</b></summary>
<br>

| | |
|---|---|
| Name | Credit Card Fraud Detection |
| Source | Kaggle: [`mlg-ulb/creditcardfraud`](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) |
| Publisher | Machine Learning Group, Université Libre de Bruxelles & Worldline |
| License | Open Database License (ODbL) v1.0 (see the Kaggle page) |
| Size | 284,807 transactions, 492 frauds (0.172 %), 31 columns |
| Columns | `Time`, `V1…V28` (PCA components), `Amount`, `Class` (0 = legitimate, 1 = fraud) |

For confidentiality, the original features were transformed with PCA. The dataset has **no** cardholder name,
card number, merchant, location or card type, and FraudShield never pretends otherwise: the prediction form uses
the real 30-feature schema.

Citation: A. Dal Pozzolo, O. Caelen, R. A. Johnson, G. Bontempi, *"Calibrating Probability with Undersampling
for Unbalanced Classification,"* IEEE SSCI, 2015. Details: [`docs/dataset.md`](docs/dataset.md).

</details>

<details>
<summary><b>Technology stack</b></summary>
<br>

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, Axios, React Router |
| Backend | Python 3.14, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, SQLite |
| Data science | Pandas, NumPy, Scikit-learn, XGBoost, Imbalanced-learn, Matplotlib, Seaborn, Joblib, Jupyter |
| Quality | Pytest, FastAPI TestClient, oxlint, strict TypeScript build |
| Ops | Docker / docker-compose (optional) |

</details>

<details>
<summary><b>API reference</b></summary>
<br>

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Service and model status |
| GET | `/api/dashboard/stats` | Dataset stats, live activity, model summary |
| POST | `/api/predict` | Predict one transaction (30 features) |
| GET | `/api/transactions` | History with search, filters, sorting, pagination |
| GET | `/api/transactions/{id}` | One transaction including its features |
| POST | `/api/transactions/batch` | CSV upload (≤ 10 MB, ≤ 10,000 rows) batch prediction |
| POST | `/api/transactions/{id}/feedback` | Record a reviewed outcome (`X-Review-Token`) |
| GET | `/api/analytics` | Dataset, live and model analytics |
| GET | `/api/models/performance` | All model metrics, curves, experiments |
| GET | `/api/samples` | Real held-out test transactions for demos |
| POST | `/api/simulate` | Replay real held-out transactions as a simulated stream |
| POST | `/api/admin/reload` | Force a model reload (`X-Review-Token`) |

Interactive documentation: http://localhost:8000/docs while the backend is running.

</details>

<details>
<summary><b>Tests</b></summary>
<br>

```powershell
cd backend
.venv\Scripts\python -m pytest -q            # data, ML pipeline, API
cd ..
backend\.venv\Scripts\python -m pytest tests -q   # end-to-end + cross-implementation checks
```

**703 tests pass.** They cover preprocessing (schema, leakage-free split, scaler fitted on training data only),
EDA output, the full training pipeline on a tiny test-only fixture, model loading in a clean process, risk
levels, and every API endpoint (validation, error paths, upload limits, review auth, dashboard numbers vs. the
database). Tests that need the real CSV are skipped until it's present. QA report: [`docs/testing.md`](docs/testing.md).

</details>

<details>
<summary><b>Project structure</b></summary>
<br>

```
FraudShield/
├── backend/
│   ├── app/          FastAPI app: api/, schemas/, services/, database/, utils/, main.py
│   ├── ml/           data_check, preprocessing, eda, train, evaluate, predict
│   ├── data/raw/     creditcard.csv (you download it; git-ignored)
│   ├── artifacts/    trained model, metrics, eda.json, figures (generated)
│   ├── notebooks/    fraud_analysis.ipynb
│   └── tests/        pytest suite
├── frontend/         React + TypeScript + Vite + Tailwind app
├── docs/             architecture, dataset, methodology, results, design system, testing, screenshots
├── tests/            end-to-end integration tests
└── docker-compose.yml · .env.example · README.md
```

</details>

---

## 🔮 Future scope

- 🔎 **Explainability:** SHAP values showing why each transaction was flagged.
- 💰 **Cost-based evaluation:** money saved by catching fraud vs. the cost of reviewing false alarms.
- 📈 **Drift monitoring and retraining** with analyst-confirmed labels; real-time streaming (Kafka).
- 🎯 **Probability calibration** and statistical significance tests between models.
- 🧩 **Unsupervised signals** such as Isolation Forest or an autoencoder alongside the supervised models.
- 🔐 **Analyst accounts**, role-based access and an audit trail; PostgreSQL for multi-user deployments.

---

## 🙏 Acknowledgements

- **Dataset:** Machine Learning Group (ULB) & Worldline, via Kaggle
  ([`mlg-ulb/creditcardfraud`](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud)), ODbL v1.0.
- **Dashboard layout:** inspired by the [ArchitectUI](https://github.com/DashboardPack/architectui-react-theme-free)
  admin template by DashboardPack (MIT), rebuilt in Tailwind. No template code is bundled.
- Built with scikit-learn, XGBoost, imbalanced-learn, FastAPI, React, Recharts and Tailwind CSS.

<p align="center"><sub>FraudShield · Catch card fraud with machine learning · Academic prototype</sub></p>
