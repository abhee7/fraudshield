# FraudShield - Machine Learning Methodology

> Owner: ML Engineer agent. This chapter explains **how** the models are built and evaluated.
> It deliberately contains **no result numbers**: every metric is produced by a real training run
> and written automatically to [`results.md`](results.md) (and `backend/artifacts/metrics.json`).
> Dataset details and EDA decisions are in [`dataset.md`](dataset.md); the system contract is in
> [`architecture.md`](architecture.md).

---

## 1. Problem framing

Given a single card transaction described by 30 numeric features, estimate the probability that it
is fraudulent and decide whether to raise an alert. Formally this is **binary classification** with
a strongly **imbalanced** target (`Class = 1` for fraud).

The two possible errors have very different costs:

| Error | Meaning | Consequence |
|---|---|---|
| False negative (FN) | a fraud is classified as legitimate | direct financial loss, customer harm |
| False positive (FP) | a legitimate payment is flagged | analyst workload, customer friction |

A missed fraud is usually considered more expensive than a false alert, so the system is tuned to
favour **recall** (share of frauds caught) while keeping precision (share of alerts that are real
fraud) at a workable level. This preference is made explicit and measurable through the F2 score
used for threshold selection (section 7).

The model outputs a score `p = P(fraud)`; a **decision threshold** `t` turns it into a decision
(`FRAUD` iff `p >= t`) and the API derives a risk level (LOW / MEDIUM / HIGH / CRITICAL, see
`architecture.md` section 5).

## 2. Dataset and the PCA caveat

* Source: *Credit Card Fraud Detection*, ULB Machine Learning Group & Worldline
  (Kaggle `mlg-ulb/creditcardfraud`). Transactions made by European cardholders over **two days
  in September 2013**: 284,807 rows, 492 frauds (about 0.17 %) according to the publisher. The
  counts and the file's SHA-256 actually used are recorded in `metadata.json` and `results.md`.
* Features: `Time` (seconds since the first transaction in the file), `Amount`, and `V1..V28`.
* **PCA caveat.** `V1..V28` are the principal components of a confidential set of original
  features; the publisher does not reveal what they mean. Consequences:
  * no domain feature engineering is possible (no card, merchant, location or customer history);
  * feature importance can be reported but not interpreted in business terms;
  * the PCA was fitted by the publisher on the whole dataset, a mild form of global
    preprocessing we cannot undo (it learns no label information, so it does not leak the target).
* `Time` is relative, not a clock time; "hour of day" in the EDA is `(Time // 3600) % 24`.

## 3. Preprocessing and leakage avoidance

All steps live in `backend/ml/preprocessing.py` (Data Science agent) and are used unchanged.

1. **Schema validation** - the CSV must have exactly `Time, V1..V28, Amount, Class` with numeric
   values and `Class` in {0, 1}; the file is verified and hashed (`ml.data_check.verify_dataset`).
2. **Exact-duplicate removal before splitting.** Rows identical in all 31 columns are dropped
   (first copy kept). Otherwise a copy could fall into the training set and its twin into the test
   set, so the test would partly measure memorisation - and a few duplicates are frauds, which
   would inflate test recall on a very small class. Removing rows learns no statistic, so doing it
   before the split is leak-free. Raw counts (with duplicates) are still reported.
3. **Stratified 80/20 train/test split** (`random_state = 42`) performed **before any fitting**.
   Stratification keeps the fraud share equal in both parts. The **test split is locked away**
   until the single final evaluation.
4. **Validation split.** 20 % of the training portion (stratified) is held out as a validation
   set for choosing the imbalance strategy and tuning the threshold; the rest is the *sub-train* set.
5. **Scaling** (`ColumnTransformer`):
   * `Time` - `StandardScaler` (roughly uniform over two days);
   * `Amount` - `RobustScaler` (median / IQR; the amount distribution is heavy-tailed);
   * `V1..V28` - passthrough (already centred PCA outputs on comparable scales).
   Outliers are reported by the EDA but **not removed**: unusual amounts may be exactly the frauds.
6. **Everything that learns from data sits inside one pipeline**
   ```
   imblearn.pipeline.Pipeline([("preprocess", ColumnTransformer), ("sampler", SMOTE | RandomUnderSampler)?, ("model", classifier)])
   ```
   so scalers, samplers and classifiers are fitted only on the rows passed to `fit` (sub-train,
   a CV training fold, or the final training portion). This also makes the saved `model.joblib`
   self-contained: raw features in, probability out.

## 4. Handling class imbalance

With about 1 fraud per 580 transactions, a learner that minimises plain error rate can ignore the
minority class. Three standard remedies are compared **for every model**:

| Strategy | What it does | Pros | Cons |
|---|---|---|---|
| `class_weight` | Errors on fraud rows cost more in the loss: `class_weight="balanced"` (weight inversely proportional to class frequency) for LR / DT / RF; `scale_pos_weight = n_legit / n_fraud` for XGBoost. | Uses all data, no synthetic rows, cheap. | Probabilities are shifted upwards (less calibrated). |
| `smote` | **SMOTE** (Synthetic Minority Over-sampling Technique) creates new fraud rows by interpolating between a fraud and one of its k = 5 nearest fraud neighbours (in the scaled feature space) until both classes are equal in size. | Gives the learner a denser minority region. | Synthetic points may fall into legitimate regions; larger training set; slower. |
| `undersample` | **Random under-sampling** keeps all frauds and a random subset of legitimate rows of equal size. | Very fast; strong recall. | Throws away >99 % of legitimate data, so precision usually suffers. |

**Why resampling is applied to training data only.** Resampling is a *training* technique, not a
property of the world. If SMOTE were applied before the split, synthetic frauds built from test
frauds would leak information into training, and the test set itself would no longer have the
real class distribution - inflating every metric. In an `imblearn` Pipeline, samplers run only
during `fit`; `predict_proba` passes rows straight from the preprocessor to the classifier, so
validation, CV-validation folds and test rows are never resampled. A unit test
(`test_smote_only_inside_training_pipeline`) checks this structure.

**Choosing a strategy.** Each model is trained on the sub-train set with each strategy and scored on
the validation split; the strategy with the highest **validation PR-AUC** is kept (tie-break:
validation recall at the tuned threshold). All twelve experiments are stored in
`metrics.json -> imbalance_experiments` and tabulated in `results.md`.

## 5. Algorithms

All models use `random_state = 42`. Hyper-parameters were chosen a priori as sensible, moderately
regularised defaults that keep the full run within minutes on a laptop; they were **not** tuned on
the test set. (`--fast` mode uses smaller values for quick smoke runs and is labelled as such.)

### 5.1 Logistic Regression
A linear model of the log-odds: `log(p / (1 - p)) = w . x + b`, fitted by maximising the
(regularised) likelihood. It is fast, robust and interpretable (coefficient magnitude on scaled
features), and a strong baseline when classes are close to linearly separable in the PCA space.
*Settings:* L2 penalty, `C = 1.0`, solver `lbfgs`, `max_iter = 2000`.

### 5.2 Decision Tree
Recursively splits the feature space with axis-aligned rules (`V14 < -2.1 ?`) chosen to maximise
the Gini purity gain. Easy to visualise, captures interactions and non-linearity, but a single tree
has high variance and coarse probabilities (leaf frequencies).
*Settings:* Gini criterion, `max_depth = 8`, `min_samples_leaf = 5`.

### 5.3 Random Forest
An ensemble of decision trees, each grown on a bootstrap sample with a random subset of features
considered at each split (`sqrt(30) ~ 5`); predictions are averaged. Averaging de-correlated trees
reduces variance and gives smoother probabilities than a single tree.
*Settings:* `n_estimators = 200`, `max_depth = 12`, `min_samples_leaf = 2`,
`max_features = "sqrt"`, `n_jobs = -1` (cross-validation uses 100 trees for speed).

### 5.4 XGBoost (gradient-boosted trees)
Builds shallow trees sequentially, each one fitted to the gradient of the log-loss of the current
ensemble (boosting), with shrinkage, row/column subsampling and built-in regularisation. Usually the
strongest model family on tabular data.
*Settings:* `n_estimators = 400`, `learning_rate = 0.05`, `max_depth = 5`, `subsample = 0.8`,
`colsample_bytree = 0.8`, `tree_method = "hist"`, `n_jobs = -1`
(cross-validation uses 200 trees for speed); `scale_pos_weight` as in section 4.

## 6. Evaluation metrics - and why accuracy is misleading

With about 0.17 % fraud, a "model" that labels **every** transaction legitimate is correct about
**99.83 %** of the time, yet catches no fraud at all. Accuracy is therefore reported for
completeness but **never used** for model selection. `results.md` prints this all-legitimate
baseline computed on the actual test split.

| Metric | Definition | Why it matters here |
|---|---|---|
| Recall (sensitivity) | TP / (TP + FN) | share of frauds caught - the primary business goal |
| Precision | TP / (TP + FP) | share of alerts that are real fraud - analyst workload |
| F1 | harmonic mean of precision and recall | single threshold-dependent summary |
| F2 | (1 + 2^2) P R / (2^2 P + R) | like F1 but recall counts 4x as much as precision; used to pick the threshold |
| False-positive rate | FP / (FP + TN) | share of legitimate customers bothered |
| ROC-AUC | area under TPR vs FPR | threshold-free ranking quality; optimistic under heavy imbalance because FPR's denominator (TN) is huge |
| **PR-AUC** (average precision) | area under precision vs recall | threshold-free and focused on the minority class; its no-skill baseline equals the fraud share (~0.0017), so it discriminates strongly between models. **Primary selection metric.** |
| Confusion matrix | TN, FP, FN, TP counts | concrete error counts at the chosen threshold |

All metrics on the test split are computed once, at each model's own tuned threshold, by
`ml.evaluate.compute_metrics`. ROC and PR curves are stored (down-sampled to at most 200 points) for
the dashboard.

## 7. Decision-threshold selection (F2)

Classifiers output scores; the default cut-off 0.5 is arbitrary, especially after class weighting or
resampling, which shift scores upwards. For every model the threshold is chosen on the
**validation split** (never the test set) as the value that **maximises F2**:

1. compute precision and recall for every distinct validation score (`precision_recall_curve`);
2. pick the score with the highest F2 (ties -> higher recall);
3. place the threshold halfway between that score and the next lower distinct score (identical
   validation decisions, a small safety margin for unseen data) and clip it to [0.001, 0.999].

F2 encodes the stated preference that missing a fraud is worse than raising a false alert, without
letting precision collapse to zero (which pure recall maximisation would allow). The best model's
threshold is stored as `metadata.threshold`, used by the API, and shown in the figure
`eval_threshold_curve.png` (precision, recall and F2 versus threshold).

## 8. Training protocol and model selection

```mermaid
flowchart TD
    A[creditcard.csv - real Kaggle file] --> B[verify schema + counts, SHA-256]
    B --> C[EDA -> eda.json, eda_*.png]
    B --> D[drop exact duplicates]
    D --> E{stratified split 80/20<br/>random_state=42}
    E -->|20 %| T[(TEST split<br/>locked until the end)]
    E -->|80 %| F[training portion]
    F --> G{stratified 80/20}
    G --> H[sub-train]
    G --> V[validation]
    H --> I["4 models x 3 strategies<br/>Pipeline: scale -> (SMOTE / under-sample) -> model"]
    I --> V
    V --> J[per model: best strategy by PR-AUC<br/>threshold = max F2]
    F --> K[stratified K-fold CV, average precision<br/>chosen strategy per model]
    J --> L[refit chosen pipeline on the whole training portion]
    K --> M[best model = highest CV PR-AUC<br/>tie-break validation recall]
    L --> N[evaluate ONCE on TEST, all models]
    T --> N
    M --> O[model.joblib, preprocessor.joblib,<br/>metadata.json, metrics.json,<br/>sample_transactions.json, eval_*.png]
    N --> O
    O --> P[docs/results.md generated from the run]
```

1. **Imbalance experiments** (section 4) on sub-train -> validation.
2. **Threshold tuning** (section 7) on the validation scores of the chosen configuration.
3. **Cross-validation.** `StratifiedKFold(n_splits = 5, shuffle = True, random_state = 42)` on the
   whole training portion (sub-train + validation) with the chosen strategy, scoring average
   precision; mean and standard deviation are stored in `metrics.json -> models[].cv`. Each fold
   re-fits the full pipeline, so scaling and resampling are again confined to the training folds.
   Random Forest and XGBoost use fewer trees in CV to bound run time; CV is used to *rank*
   models, not as the final performance estimate. `--no-cv` skips it.
4. **Refit** each chosen pipeline on the whole training portion (more data for the final model).
5. **Best-model selection - without accuracy and without the test set:** highest mean CV PR-AUC
   (validation PR-AUC when CV is skipped); tie-break: higher validation recall at the tuned
   threshold; remaining ties go to the simpler model (LR, DT, RF, XGB order). The exact
   criterion string is stored in `metrics.json -> selection_criterion`.
6. **Final evaluation** of all four refitted models on the untouched test split, reported side by
   side in `results.md` - the test set informs the reader, never the choice.
7. **Persistence.** The best full pipeline is saved as `model.joblib`, its fitted preprocessor as
   `preprocessor.joblib`, every model as `artifacts/models/<key>.joblib`. Only library classes are
   pickled; the training run re-loads `model.joblib` in an isolated interpreter (`python -I`, without
   the project's `ml` package) and checks that predictions match. Files are written to a staging
   folder and moved into place atomically, `metadata.json` last, so the running API never reads a
   half-written artifact. `sample_transactions.json` holds about 40 fraud + 40 legitimate **real
   rows from the test split** (IDs `test-<original row index>`) for the demo UI.

## 9. Reproducibility

* **Fixed seeds:** `random_state = 42` for the splits, CV folds, SMOTE, the under-sampler, all
  models and the choice of demo samples.
* **Data fingerprint:** the SHA-256 of the CSV is stored in `metadata.json` and `results.md`; a
  different file gives a different hash.
* **Software versions:** Python, scikit-learn, XGBoost, imbalanced-learn, pandas, NumPy, joblib and
  matplotlib versions of the run are recorded in `metadata.library_versions` and `results.md`.
* **One command:** `python -m ml.train` (from `backend/`) regenerates every artifact, figure and
  `results.md`. Multi-threaded tree learners can introduce tiny floating-point differences between
  machines; conclusions should not depend on them.
* **Tests:** `backend/tests/test_ml_pipeline.py` exercises the whole pipeline on a small synthetic
  fixture in a temporary directory (never in `artifacts/`), checking the artifact contract, the
  leakage guarantees and the risk-level rules.

## 10. Limitations and ethical considerations

* **Academic prototype.** FraudShield is a teaching project, **not** a certified or production
  payment-security system, and must not be used to make decisions about real customers.
* **Narrow data.** Two days of European transactions from 2013; no information on cards, merchants,
  devices, locations or customer history, which real systems rely on heavily.
* **Concept drift.** Fraudsters adapt; a model trained on 2013 behaviour degrades over time. A real
  deployment would need monitoring, periodic re-training and feedback from confirmed cases (the
  review workflow in the UI only records labels; it does not re-train).
* **Small minority class.** Only a few hundred frauds exist and roughly a fifth of them are in the
  test split, so test metrics carry noticeable sampling uncertainty (one fraud changes test recall by
  roughly 1 %). CV standard deviations in `results.md` indicate the spread.
* **Threshold transfer.** The threshold is tuned with models trained on the sub-train set and then
  applied to models refit on the whole training portion; it is close to, not exactly, F2-optimal.
* **Scores are not calibrated probabilities.** Class weighting and resampling shift scores; the
  displayed "fraud probability" is a model score relative to the threshold.
* **Interpretability.** PCA features prevent meaningful explanations to customers; feature
  importance is descriptive only.
* **Fairness.** No demographic attributes are present, so fairness across customer groups cannot be
  assessed - absence of such columns does not prove absence of bias.
* **Privacy.** The dataset is already anonymised by the publisher; FraudShield stores only the 30
  numeric features of predictions it makes in a local SQLite file.
