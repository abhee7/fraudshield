# FraudShield - Model Results

> **Auto-generated** by `python -m ml.train` from the artifacts of the run below. Do not edit by hand:
> every number in this file comes from `backend/artifacts/metrics.json` / `metadata.json`.
> Methodology: see [methodology.md](methodology.md).

* Generated: **2026-12-02T05:21:56Z**
* Dataset: `creditcard.csv` - Kaggle: mlg-ulb/creditcardfraud (ULB Machine Learning Group & Worldline)
* SHA-256: `76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89`
* Raw rows: 284,807 (fraud 492, legitimate 284,315); exact duplicates removed before splitting: 1,081
* Split (stratified, random_state=42): train 226,980 (fraud 378) / test 56,746 (fraud 95); validation carved from train: 45,396 rows (fraud 76)
* Mode: full; cross-validation: 5-fold; run time: 126.8 s
* Libraries: python 3.14.3, sklearn 1.9.1, xgboost 3.4.1, imblearn 0.14.2, pandas 3.1.2, numpy 2.5.5, joblib 1.6.0, matplotlib 3.11.2

## 1. Best model

**XGBoost** with imbalance strategy **`smote`** and decision threshold **t = 0.8857** (max F2 on validation split (recall-weighted)).

Selection criterion: Highest mean CV PR-AUC (average precision, 5-fold stratified CV on the training portion), tie-break: higher validation recall at the model's F2-tuned threshold (scores compared at 4 decimals; remaining ties go to the simpler model in the order Logistic Regression, Decision Tree, Random Forest, XGBoost). Accuracy is not used (labelling every transaction legitimate already gives 99.83% accuracy on this dataset) and the test split is never used for selection; test metrics are reported for all models.

Held-out test split (evaluated once):

| Metric | Value |
|---|---|
| Recall (fraud caught) | 0.7789 |
| Precision (alerts that are fraud) | 0.8706 |
| F1 | 0.8222 |
| PR-AUC (average precision) | 0.8102 |
| ROC-AUC | 0.9698 |
| False-positive rate | 0.0002 |
| Accuracy | 0.9994 |

Confusion matrix (test split):

| | Predicted legitimate | Predicted fraud |
|---|---|---|
| **Actual legitimate** | 56,640 (TN) | 11 (FP) |
| **Actual fraud** | 21 (FN) | 74 (TP) |

For comparison, a classifier that labels *every* test transaction legitimate would reach accuracy 0.9983 while catching 0 of 95 frauds - which is why accuracy is not used to choose the model.

## 2. Model comparison (test split, each at its own tuned threshold)

| Model | Strategy | Threshold | Precision | Recall | F1 | PR-AUC | ROC-AUC | FPR | Accuracy | CV PR-AUC (mean +/- std) | Refit time (s) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Logistic Regression | smote | 0.9990 | 0.7551 | 0.7789 | 0.7668 | 0.6747 | 0.9603 | 0.00042 | 0.9992 | 0.7520 +/- 0.0275 | 1.2 |
| Decision Tree | smote | 0.9971 | 0.6239 | 0.7158 | 0.6667 | 0.4694 | 0.8629 | 0.00072 | 0.9988 | 0.5108 +/- 0.0269 | 8.2 |
| Random Forest | class_weight | 0.5411 | 0.9103 | 0.7474 | 0.8208 | 0.8040 | 0.9724 | 0.00012 | 0.9995 | 0.8202 +/- 0.0359 | 6.9 |
| **XGBoost** | smote | 0.8857 | 0.8706 | 0.7789 | 0.8222 | 0.8102 | 0.9698 | 0.00019 | 0.9994 | 0.8250 +/- 0.0315 | 3.9 |

Validation-split figures used for selection (models trained on the sub-train part):

| Model | Val PR-AUC | Val ROC-AUC | Val precision @ t | Val recall @ t | Val F2 @ t | Selection score |
|---|---|---|---|---|---|---|
| Logistic Regression | 0.8146 | 0.9735 | 0.7471 | 0.8553 | 0.8312 | 0.7520 (cv_pr_auc) |
| Decision Tree | 0.4178 | 0.9234 | 0.5085 | 0.7895 | 0.7109 | 0.5108 (cv_pr_auc) |
| Random Forest | 0.8681 | 0.9640 | 0.8904 | 0.8553 | 0.8621 | 0.8202 (cv_pr_auc) |
| XGBoost | 0.8781 | 0.9728 | 0.9420 | 0.8553 | 0.8713 | 0.8250 (cv_pr_auc) |

## 3. Imbalance-handling experiments (validation split)

Each model was trained on the sub-train part with each strategy; precision/recall/F1 are at the F2-tuned threshold of that run, `@0.5` columns use the default threshold. The selected strategy per model (highest validation PR-AUC) is marked.

| Model | Strategy | PR-AUC | ROC-AUC | Threshold | Precision | Recall | F1 | Precision @0.5 | Recall @0.5 | Fit (s) | Selected |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Logistic Regression | class_weight | 0.8135 | 0.9749 | 0.9990 | 0.7558 | 0.8553 | 0.8025 | 0.0542 | 0.8947 | 0.4 |  |
| Logistic Regression | smote | 0.8146 | 0.9735 | 0.9990 | 0.7471 | 0.8553 | 0.7975 | 0.0522 | 0.9079 | 0.9 | yes |
| Logistic Regression | undersample | 0.6357 | 0.9713 | 0.9990 | 0.3066 | 0.8553 | 0.4514 | 0.0268 | 0.9079 | 0.0 |  |
| Decision Tree | class_weight | 0.3647 | 0.8995 | 0.9966 | 0.4646 | 0.7763 | 0.5813 | 0.1095 | 0.8026 | 2.8 |  |
| Decision Tree | smote | 0.4178 | 0.9234 | 0.9971 | 0.5085 | 0.7895 | 0.6186 | 0.0764 | 0.8553 | 6.4 | yes |
| Decision Tree | undersample | 0.0344 | 0.9267 | 0.8333 | 0.0383 | 0.8816 | 0.0733 | 0.0267 | 0.8947 | 0.0 |  |
| Random Forest | class_weight | 0.8681 | 0.9640 | 0.5411 | 0.8904 | 0.8553 | 0.8725 | 0.8553 | 0.8553 | 5.0 | yes |
| Random Forest | smote | 0.8671 | 0.9712 | 0.5983 | 0.8333 | 0.8553 | 0.8442 | 0.7738 | 0.8553 | 18.9 |  |
| Random Forest | undersample | 0.7951 | 0.9635 | 0.9050 | 0.8442 | 0.8553 | 0.8497 | 0.0423 | 0.8947 | 0.2 |  |
| XGBoost | class_weight | 0.8773 | 0.9704 | 0.2522 | 0.9167 | 0.8684 | 0.8919 | 0.9559 | 0.8553 | 1.8 |  |
| XGBoost | smote | 0.8781 | 0.9728 | 0.8857 | 0.9420 | 0.8553 | 0.8966 | 0.6634 | 0.8816 | 3.4 | yes |
| XGBoost | undersample | 0.7632 | 0.9722 | 0.9957 | 0.6882 | 0.8421 | 0.7574 | 0.0381 | 0.8947 | 0.2 |  |

## 4. Cross-validation (training portion only)

| Model | Strategy | Folds | Fold scores (average precision) | Mean | Std |
|---|---|---|---|---|---|
| Logistic Regression | smote | 5 | 0.7711, 0.7372, 0.7114, 0.7492, 0.7913 | 0.7520 | 0.0275 |
| Decision Tree | smote | 5 | 0.4736, 0.4968, 0.5017, 0.5330, 0.5488 | 0.5108 | 0.0269 |
| Random Forest | class_weight | 5 | 0.8403, 0.8612, 0.7682, 0.7874, 0.8439 | 0.8202 | 0.0359 |
| XGBoost | smote | 5 | 0.8194, 0.8610, 0.7760, 0.8572, 0.8112 | 0.8250 | 0.0315 |

CV for Random Forest / XGBoost uses fewer trees than the final model to keep the run time reasonable; it is used to rank models, not as the final performance estimate.

## 5. Feature importance - XGBoost

Method: XGBoost feature_importances_ (gain-based). Features `V1..V28` are anonymised PCA components, so importance cannot be translated into business meaning.

| Rank | Feature | Importance |
|---|---|---|
| 1 | V14 | 0.5156 |
| 2 | V10 | 0.0627 |
| 3 | V4 | 0.0493 |
| 4 | V12 | 0.0306 |
| 5 | V8 | 0.0300 |
| 6 | V17 | 0.0226 |
| 7 | V11 | 0.0210 |
| 8 | V18 | 0.0187 |
| 9 | V13 | 0.0172 |
| 10 | V19 | 0.0166 |
| 11 | Amount | 0.0153 |
| 12 | V7 | 0.0140 |
| 13 | V3 | 0.0139 |
| 14 | V15 | 0.0139 |
| 15 | V9 | 0.0138 |

## 6. Figures

### Confusion matrices (test split)

![Confusion matrices (test split)](../backend/artifacts/figures/eval_confusion_matrices.png)

### ROC curves (test split)

![ROC curves (test split)](../backend/artifacts/figures/eval_roc_curves.png)

### Precision-recall curves (test split)

![Precision-recall curves (test split)](../backend/artifacts/figures/eval_pr_curves.png)

### Model comparison (test split)

![Model comparison (test split)](../backend/artifacts/figures/eval_model_comparison.png)

### Feature importance (best model)

![Feature importance (best model)](../backend/artifacts/figures/eval_feature_importance.png)

### Threshold vs precision / recall (best model, validation split)

![Threshold vs precision / recall (best model, validation split)](../backend/artifacts/figures/eval_threshold_curve.png)

### Imbalance strategies (validation PR-AUC)

![Imbalance strategies (validation PR-AUC)](../backend/artifacts/figures/eval_imbalance_experiments.png)

EDA figures (from `eda.json` of the same run): [eda_class_balance.png](../backend/artifacts/figures/eda_class_balance.png), [eda_amount_distribution.png](../backend/artifacts/figures/eda_amount_distribution.png), [eda_hourly_fraud_rate.png](../backend/artifacts/figures/eda_hourly_fraud_rate.png), [eda_time_series.png](../backend/artifacts/figures/eda_time_series.png), [eda_class_correlation.png](../backend/artifacts/figures/eda_class_correlation.png), [eda_correlation_heatmap.png](../backend/artifacts/figures/eda_correlation_heatmap.png), [eda_feature_boxplots.png](../backend/artifacts/figures/eda_feature_boxplots.png)

## 7. Limitations (read before quoting these numbers)

* **Small number of test frauds** (95). Each missed fraud changes test recall by about 0.011; differences between models of a few points are within this noise. The CV standard deviations above give a sense of the spread.
* **Threshold transfer.** Thresholds were tuned on the validation split with models fitted on the sub-train part, then the pipelines were refit on train + validation. The refit model's probabilities can shift slightly, so the threshold is close to, not exactly, F2-optimal for the deployed model.
* **One dataset, two days, 2013.** European cardholders only; no information about cards, merchants, locations or customers. Fraud patterns drift over time (concept drift), so these numbers do not predict performance on other data or later periods without re-training and monitoring.
* **Anonymised PCA features.** `V1..V28` cannot be explained to a customer or analyst in business terms; feature importance is descriptive only. `Time` is seconds since the first transaction, not a clock time.
* **Resampling and class weights change probability calibration.** `fraud_probability` is a model score, not a calibrated likelihood; risk levels in the UI are relative to the tuned threshold.
* **Academic prototype.** FraudShield is not a certified or production payment-security system and must not be used to make real decisions about real customers.
