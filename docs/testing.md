# FraudShield — QA & Testing Report

> Owner: **Agent 7 – QA & Testing Engineer**. Status as of 2026-12-02.
>
> **The real Kaggle file `backend/data/raw/creditcard.csv` is not present on this machine yet**, so
> nothing has been trained on real data, `backend/artifacts/` contains only `.gitkeep`, and
> `docs/results.md` does not exist. Every check below that needs a trained model was run on a
> **TEST-ONLY synthetic dataset inside temporary folders**; those numbers are meaningless as results and
> are deliberately not reported anywhere. Items that can only be confirmed with the real file are
> marked **PENDING (real dataset)**.
>
> **Update 2026-12-02 — real dataset verified and trained.** `creditcard.csv` (SHA-256 `76274b69…98551a89`)
> passed `python -m ml.data_check` (284,807 rows · 31 columns · 492 fraud · 284,315 legit · 0 missing →
> `RESULT : OK`). `python -m ml.train` (full mode, 5-fold CV) trained all four models in 126.8 s, wrote all
> artifacts and `docs/results.md`, and verified `model.joblib` in a fresh `python -I` process.
> `pytest backend/tests tests -q` → **703 passed, 0 skipped** (the 3 real-data tests now run). The EDA notebook
> executed on the real data. The UI was re-checked with the real model (Dashboard, Detect with a real held-out
> fraud sample, Analytics, Model Performance): no console errors. Items 1, 3 and 4 below are therefore **PASS**.

---

## 1. Test strategy

| Layer | What | Where | Data |
|---|---|---|---|
| Unit | schema validation, de-duplication, stratified split, scalers fitted on train only, EDA output, metrics/threshold maths, risk rules, `data_check` (incl. credentials never printed) | `backend/tests/test_preprocessing.py`, `test_eda.py`, `test_ml_pipeline.py` | tiny synthetic fixture in `tmp_path` |
| Pipeline | full `run_training` (4 models × 3 imbalance strategies, CV, figures, artifacts), pickle loads in an isolated interpreter, refuses to write project artifacts from non-Kaggle counts | `backend/tests/test_ml_pipeline.py` | synthetic, `tmp_path` |
| API | every endpoint incl. 4xx/5xx paths, upload limits, review auth, hot reload, dashboard vs DB | `backend/tests/test_api.py` | toy model in `tmp_path` |
| Real data | shape/counts, `verify_dataset`, split on the real file | `backend/tests/test_dataset_real.py` | **skipped until the CSV exists** (`pytest.mark.skipif(not RAW_CSV.is_file())`) |
| **End-to-end** | train with the real CLI → load model in a fresh process → boot the app with `create_app` → exercise every endpoint against independent SQL / `metrics.json` | `tests/test_e2e_integration.py` | synthetic, `tmp_path` |
| Cross-implementation | risk level / prediction / confidence identical in `app/utils/risk.py`, `ml/predict.py` and the frontend `getRiskLevel` (executed with Node), on a grid including thresholds < 0.10 and > 0.90 | `tests/test_risk_consistency.py` | — |
| Frontend static | TypeScript strict build, oxlint | `npm run build`, `npm run lint` | — |
| Manual UI | every page in the trained state at 1366 px and 375 px, console, overflow, units | built-in browser against scratch artifacts (see §4) | synthetic, scratch dir (deleted) |

**Rules followed:** synthetic data is generated only by `backend/tests/conftest.make_synthetic_creditcard`
and written to pytest's `tmp_path` or the session scratch folder; the end-to-end test snapshots the
modification times of `backend/artifacts/`, `backend/data/` and `docs/results.md` and fails if any of
them change. All servers started for the UI check were stopped, and the scratch artifacts/DB deleted.

### How to run

```powershell
# from the project root (root pytest.ini puts backend/ on sys.path)
backend\.venv\Scripts\python -m pytest tests -q                  # e2e + cross-implementation (~11 s)
backend\.venv\Scripts\python -m pytest backend/tests tests -q    # everything (~22 s)
# from backend/
.venv\Scripts\python -m pytest -q                                # backend suite only (~12 s)
# from frontend/
npm run build; npm run lint
```

---

## 2. The 12-point checklist

| # | Check | Status | Evidence (command → summary) |
|---|---|---|---|
| 1 | Dataset loads correctly | **PASS** (real file verified 2026-12-02; history below) | `python -m ml.data_check` → `Exists : False … RESULT : FAILED` + manual-download instructions, exit 1. Real-data tests are skipped with reason *"real dataset not present at …\creditcard.csv"* (3 skipped). Loader/validator verified on synthetic CSVs (`test_load_dataset_*`, `test_data_check_*`, e2e `test_dataset_load_and_preprocessing_has_no_leakage`). The 284,807 / 492 count check runs once the file is downloaded. |
| 2 | Preprocessing works, no leakage | **PASS** | e2e: train/test indices disjoint, no identical row on both sides after de-dup, stratified, `StandardScaler(Time).mean_` inside the saved pipeline equals the training-portion mean (≠ full-data mean); SMOTE only inside the imblearn pipeline (`test_smote_only_inside_training_pipeline`). |
| 3 | All four algorithms train | **PASS** (real full run 2026-12-02, 126.8 s) | `python -m ml.train --csv <tmp> --artifacts-dir <tmp> --no-docs --fast --allow-unexpected-counts -q` → table with Logistic Regression, Decision Tree, Random Forest, XGBoost; `models/*.joblib` ×4 (e2e `test_training_cli_trains_all_four_models`, ~6 s). Full-size run on the real file not yet possible. |
| 4 | Evaluation metrics generated | **PASS** (real run → `docs/results.md`) | e2e `test_metrics_json_has_all_contract_keys`: all architecture §4 keys in `metrics.json` / `metadata.json` / `eda.json`, per-model metrics in [0,1], confusion matrices sum to `test_support.total`, curves ≤ 200 points, 12 imbalance experiments, ≤ 15 importances, `baseline_all_legit_accuracy` consistent. `docs/results.md` is generated only by a real run. |
| 5 | Saved model loads (fresh process) | **PASS** | e2e `test_saved_model_loads_in_fresh_isolated_process`: `python -I` loads `model.joblib` with only joblib/pandas (no `ml`/`app` import) and reproduces in-process probabilities to 1e-9; `python -m ml.predict --sample fraud --artifacts-dir <tmp>` exits 0. |
| 6 | Fraud prediction via API | **PASS** | e2e `test_predict_real_fraud_sample`: every held-out fraud sample from `sample_transactions.json` → `POST /api/predict` (source `dataset_sample`); probability equals the offline predictor, risk level/confidence follow §5, stored features equal the input. UI: "Load real fraud sample" → *FRAUD ALERT DETECTED*, Critical risk, "Prediction matches the true label". |
| 7 | Legitimate prediction via API | **PASS** | e2e `test_predict_real_legitimate_sample` (≥ 90 % LEGITIMATE, all LOW/MEDIUM); UI shows Low risk + match. Validation: missing key / negative Amount / string / unknown key / NaN / label on manual → 422; duplicate reference → 409. |
| 8 | Batch CSV prediction | **PASS** | e2e `test_batch_upload_with_class_evaluation`: per-row predictions equal the offline model, evaluation confusion matrix/precision/recall/accuracy recomputed independently, rows stored with `batch_id`; limits in `test_batch_upload_limits_and_validation`: >400 rows → 413, >1 MB → 413, `.xlsx`/PDF/non-multipart → 415, NaN/inf/formula strings (`=cmd…`, `@SUM…`) → 422 without echoing values, missing column / Class=2 / Amount<0 / empty / header-only / non-UTF-8 / wrong field → 422, and nothing stored for rejected uploads. UI: 7-row CSV with `Class` → results, evaluation and confusion matrix. |
| 9 | Transaction history | **PASS** | e2e `test_history_search_filter_sort_paginate`: totals equal `SELECT COUNT(*)` for every filter combo, all 4 sort columns × asc/desc monotonic, pages disjoint, search by `#id` / reference / batch id, date range, SQL-injection string and `%` return 0 rows, non-whitelisted `sort_by`/`sort_order`/enum → 422. Feedback flow (no/wrong token 401, note > 500 → 422, 404, success persisted). UI: filter + sort + drawer + review (wrong token rejected, test token accepted). |
| 10 | Dashboard matches backend/DB | **PASS** | e2e `test_dashboard_matches_database` recomputes total/fraud/legit, `fraud_pct` (0–100), labelled count and detection rate (0–1, incl. reviewed rows), recent-suspicious ordering and activity sums directly in SQL; `test_analytics_matches_database` does the same for every count map and bucket. UI run: SQLite `(49, 12)` = dashboard `49 analysed / 12 fraud`. |
| 11 | Frontend ↔ backend | **PASS** | Vite proxy `GET http://localhost:5173/api/health` → backend JSON (`model_loaded: true`); in the browser every page issued real `/api/*` requests (predict, samples, simulate, batch, transactions, feedback, analytics, models/performance). CORS: configured origin allowed, `http://evil.example` gets no `Access-Control-Allow-Origin` (e2e `test_cors_only_allows_configured_origins`). |
| 12 | Application starts without errors | **PASS** | uvicorn log: `Database ready … Model loaded: Logistic Regression … model_metrics synced: 4 model(s) … Application startup complete` (no warnings/errors with artifacts; without artifacts the only line is the expected *"Model not trained yet"* warning, covered by `test_api_health_without_artifacts`). `VITE v8.4.0 ready`. `npm run build` → `✓ built`, exit 0; `npm run lint` (oxlint) exit 0. |

### Test counts (2026-12-02)

```
backend\.venv\Scripts\python -m pytest backend/tests tests -q   ->  700 passed, 3 skipped, 1 warning in 22.15s
backend\.venv\Scripts\python -m pytest tests -q                 ->  583 passed, 1 warning in 10.70s   (21 e2e + 562 risk-grid/Node)
cd backend; .venv\Scripts\python -m pytest -q                    ->  117 passed, 3 skipped, 1 warning in 12.30s
```
The 3 skips are the real-dataset tests. The warning is Starlette's `httpx` TestClient deprecation notice (third-party).

---

## 3. Bugs found & fixed

| # | File(s) | Problem | Fix |
|---|---|---|---|
| 1 | `backend/app/services/stats_service.py`, `backend/app/schemas/stats.py` | `GET /api/models/performance` dropped the `metrics.json` keys `test_support`, `baseline_all_legit_accuracy`, `feature_importance_method`, `threshold_method`. | Passed through (validated/typed) in service and response model; e2e asserts equality with `metrics.json`. |
| 2 | `frontend/src/types/api.ts`, `frontend/src/pages/ModelsPage.tsx` | Models page worked around the missing keys: the "why not accuracy" note used the whole-dataset fraud share instead of the test split it sits under; PR-curve prevalence and threshold-method came from untyped metadata; importance method not shown. | Types added; note uses `baseline_all_legit_accuracy` + `test_support` (fallback to metadata for old artifacts), comparison subtitle shows test-split size, prevalence from `test_support`, threshold/importance method from the API. |
| 3 | `frontend/src/components/ui/chartTheme.ts`, `docs/design-system.md`, `DesignSystemPage.tsx`, `ui/Input.tsx` | `formatAmount` printed `€` although the dataset does not state a currency (rest of the UI uses plain numbers). | `formatAmount` now plain 2-decimal number (same as `formatMoney`); design-system doc/example and comments updated. |
| 4 | `backend/ml/data_check.py` (+ `ml/preprocessing.py` text, `docs/dataset.md`, `README.md`, `.env.example`) | Credential detection only knew `kaggle.json` / `KAGGLE_USERNAME`+`KAGGLE_KEY`; the installed kaggle client (2.2.5) uses `KAGGLE_API_TOKEN` / `~/.kaggle/access_token` / OAuth. | Detects `KAGGLE_API_TOKEN` (value or file path), `access_token(.txt)` in `$KAGGLE_CONFIG_DIR` and `~/.kaggle`, and `credentials.json` (OAuth); prints only the *source*, never the value; CLI download first, REST fallback with `Authorization: Bearer` for tokens (Basic for legacy keys), clear message for OAuth-only. 6 new tests; existing no-credentials test isolated from the host's real Kaggle folder. |
| 5 | `frontend/src/components/ConfusionMatrixGrid.tsx` | The visually-hidden "Actual class" header was `position:absolute` (`sr-only`), so it left the CSS grid and every cell shifted one column: row labels rendered on the right, column headers misaligned — on **every** confusion matrix (Models, Analytics, batch results). | `sr-only` moved to an inner span so the header cell stays in the grid. |
| 6 | `frontend/src/pages/DashboardPage.tsx`, `frontend/src/components/ui/StatCard.tsx` | `overflow-hidden` + decorative blob outside the box made the card a scroll container; scrolling/focusing a child into view shifted the hero content 96 px left (text clipped). | `overflow-clip` (clips without creating a scroll container). |
| 7 | `frontend/src/layouts/AppLayout.tsx` | Invisible tooltips near the right edge caused a 2 px horizontal page scroll. | `overflow-x-clip` on the layout root (keeps sticky header working). |
| 8 | `frontend/src/pages/AnalyticsPage.tsx` | 0–1 axes (model comparison, precision-vs-recall) used auto ticks 0.25/0.75 rendered as "0.3"/"0.8" by `toFixed(1)` — mislabelled axes. | Explicit ticks `[0, 0.2 … 1]` (as on the Models page). |
| 9 | `frontend/src/lib/format.ts` | `humanize("smote")` → "Smote". | Acronym map → "SMOTE". |
| 10 | `.gitignore` | `backend/artifacts/*.joblib` missed `artifacts/models/*.joblib`; DB files outside `backend/data`, `access_token`, `.claude/settings.local.json`, staging folders not covered. | Global `*.joblib`, `*.db*`/`*.sqlite*`, `access_token(.txt)`, `venv/`, `.ruff_cache/`, coverage, staging dir, local Claude settings. |
| 11 | `pytest.ini` (new, root), `tests/conftest.py`, `tests/qa_helpers.py` | No root test entry point; two `conftest.py` modules share the name `conftest`. | Root `pytest.ini` (`pythonpath = backend`); shared helpers in a uniquely named module; root conftest re-exports `make_synthetic_creditcard` so `backend/tests/test_ml_pipeline.py` works in a combined session. |

### Checked and found correct (no change)
* Risk levels: `app/utils/risk.py`, `ml/predict.py`, `semantic.ts getRiskLevel` and the probability-meter zones are identical to architecture §5 on a ~280-point (p, t) grid, including `t < 0.10` (anything ≥ t is HIGH, never LOW/MEDIUM) and `t > 0.90` (`0.90 ≤ p < t` is MEDIUM, not CRITICAL).
* Units: dataset/live `fraud_pct` and EDA `fraud_rate` rendered as 0–100 %, detection rate/model metrics as 0–1 (e.g. 92/3000 → "3.067 %", detection rate 1.0 → "100.0 %").
* SQL: `sort_by` comes from a `Literal` + dict whitelist, enum filters are `Literal`s, all values bound, `LIKE` wildcards escaped.
* Errors: `{"detail": …}` only; unhandled exceptions → `{"detail":"Internal server error"}` with no path/traceback (e2e `test_unhandled_errors_do_not_leak_details`); 422s never echo input values.
* Secrets: no credentials in the repository (only fake test tokens); review token compared with `secrets.compare_digest`; `.env` git-ignored.

---

## 4. Trained-state UI walkthrough (synthetic scratch artifacts)

Procedure: synthetic CSV (3,000 rows) → `python -m ml.train --csv <scratch>\synthetic.csv --artifacts-dir <scratch>\artifacts --no-docs --fast --allow-unexpected-counts`; backend started with `FRAUDSHIELD_ARTIFACTS_DIR`, `FRAUDSHIELD_DB_PATH` (scratch) and a test `FRAUDSHIELD_REVIEW_TOKEN`; Vite dev server; built-in browser at 1366×900 and 375×812. No screenshots were saved to `docs/`.

| Page | 1366 px | 375 px | Notes |
|---|---|---|---|
| Dashboard | ✔ | ✔ | Simulate button, stat cards, activity chart, class balance, recent suspicious, model card. Fixed #6/#7. |
| Detect — single | ✔ | ✔ | Real fraud / legit sample buttons, result panel (meter, risk, match-with-label). |
| Detect — batch | ✔ | ✔ | 7-row CSV with `Class` (injected through the file input): counts, evaluation, confusion matrix, rows. |
| Detect — simulator | ✔ | ✔ | 20 rows, ratio 20 %: flagged / caught / false-alarm tiles. |
| History + drawer + review | ✔ | ✔ | Filter (12 FRAUD = SQL), sort, pagination, drawer, review: wrong token → "Invalid or missing X-Review-Token header", test token → "Review saved". |
| Analytics | ✔ | ✔ | All dataset, live and model charts render; fixed #5/#8. |
| Models | ✔ | ✔ | Best-model card, comparison table, ROC/PR curves, 4 confusion matrices, experiments heatmap, feature importance, metadata; fixed #2/#5/#9. |
| About | ✔ | ✔ | — |

No `NaN`/`undefined`/`Infinity` text on any page, no horizontal page scroll at either width (wide tables scroll inside their own container), browser console clean apart from the deliberate 401 of the wrong-token test and transient HMR errors while editing.

---

## 5. Known limitations / open items

* **PENDING (real dataset):** checklist items 1 (real counts 284,807 / 492), 3–4 at full size, `docs/results.md`, model quality, and the 3 `test_dataset_real.py` tests. After downloading: `python -m ml.data_check`, `python -m ml.train`, then re-run `pytest backend/tests tests -q` and re-check the Models page with realistic (non-perfect) metrics — the synthetic run produced near-perfect curves, so dense PR curves and low-precision layouts were not visually exercised.
* Kaggle token download over REST (`Bearer`) is unit-tested with mocks only (no credentials available).
* The frontend has no unit-test runner; `getRiskLevel` is verified by executing the extracted TypeScript function with Node, other UI behaviour manually.
* Daily activity buckets are **UTC** days while row timestamps are shown in local time (labelled "UTC" in the UI); near midnight a prediction can appear under the previous/next day.
* On ~1366 px screens the history table wraps the transaction reference over 2–3 lines to avoid a horizontal table scroll (cosmetic).
* `starlette.testclient` emits a deprecation warning about `httpx` (third-party, harmless).
