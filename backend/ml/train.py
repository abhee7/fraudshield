"""Train, compare and persist the FraudShield fraud-detection models (ML Engineer agent).

Usage (from ``backend/``)::

    python -m ml.train                      # full run on data/raw/creditcard.csv -> artifacts/ + docs/results.md
    python -m ml.train --fast               # fewer trees / 3-fold CV (quick smoke run)
    python -m ml.train --no-cv              # skip 5-fold cross-validation
    python -m ml.train --csv PATH --artifacts-dir DIR [--no-docs]

Methodology (details in ``docs/methodology.md``)
-----------------------------------------------
1. Verify + load the real Kaggle CSV (``ml.data_check`` / ``ml.preprocessing``); refresh ``eda.json``.
2. ``split_data``: drop exact duplicates, stratified 80/20 train/test split. The TEST split is
   untouched until the single final evaluation.
3. From the training portion carve a stratified VALIDATION split (20 % of train).
4. Models: Logistic Regression, Decision Tree, Random Forest, XGBoost, each wrapped as
   ``imblearn.pipeline.Pipeline([preprocess, (sampler), model])`` so scaling and resampling are
   fitted on training rows only (samplers are skipped by ``predict_proba``).
5. Imbalance experiments per model on the validation split: ``class_weight`` / ``smote`` /
   ``undersample``. Each model keeps the strategy with the best validation PR-AUC (tie-break: recall
   at the tuned threshold).
6. Decision threshold per model = max F2 on the validation split.
7. Stratified K-fold CV (average precision) of the chosen configuration on the training portion.
8. Refit each chosen pipeline on the full training portion (train + validation), evaluate ONCE on test.
9. Best model = highest CV PR-AUC (validation PR-AUC when CV is skipped), tie-break validation
   recall at the tuned threshold. Accuracy and test metrics are never used for selection.
10. Artifacts are written to a staging folder and then moved into place file by file
    (``os.replace``), ``metadata.json`` last, so the running API never reads half-written files.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import platform
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import imblearn
import joblib
import numpy as np
import pandas as pd
import sklearn
import xgboost
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline
from imblearn.under_sampling import RandomUnderSampler
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.tree import DecisionTreeClassifier
from xgboost import XGBClassifier

from ml import evaluate as ev
from ml.config import (
    ARTIFACTS_DIR,
    CV_FOLDS,
    DATASET_SOURCE,
    DATASET_URL,
    DOCS_DIR,
    EDA_FILE,
    FEATURE_COLUMNS,
    METADATA_FILE,
    METRICS_FILE,
    MODEL_FILE,
    PREPROCESSOR_FILE,
    RANDOM_STATE,
    RAW_CSV,
    SAMPLES_FILE,
    TEST_SIZE,
)
from ml.data_check import verify_dataset
from ml.eda import run_eda
from ml.preprocessing import build_preprocessor, load_dataset, manual_download_instructions, split_data

logger = logging.getLogger("fraudshield.train")

MODEL_NAMES = {
    "logistic_regression": "Logistic Regression",
    "decision_tree": "Decision Tree",
    "random_forest": "Random Forest",
    "xgboost": "XGBoost",
}
STRATEGIES = ("class_weight", "smote", "undersample")
VALIDATION_SIZE = 0.20          # share of the TRAINING portion used for validation
THRESHOLD_BETA = 2.0            # F2: recall weighted 4x as much as precision
SAMPLES_PER_CLASS = 40
TOP_FEATURES = 15
FAST_CV_FOLDS = 3
MODELS_SUBDIR = "models"
FIGURES_SUBDIR = "figures"
RESULTS_FILE = "results.md"
THRESHOLD_METHOD = f"max F{THRESHOLD_BETA:g} on validation split (recall-weighted)"

__all__ = [
    "MODEL_NAMES",
    "STRATEGIES",
    "build_pipeline",
    "main",
    "make_classifier",
    "render_results_md",
    "run_training",
]


# --------------------------------------------------------------------------------------------
# Small utilities
# --------------------------------------------------------------------------------------------
@contextmanager
def _timed(label: str, sink: dict | None = None):
    t0 = time.perf_counter()
    logger.info("%s ...", label)
    yield
    dt = time.perf_counter() - t0
    if sink is not None:
        sink[label] = round(dt, 2)
    logger.info("%s done in %.1fs", label, dt)


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(ev.to_plain(obj), indent=2, allow_nan=False)
    path.write_text(text, encoding="utf-8")


def _replace_with_retry(src: Path, dest: Path, attempts: int = 20, delay: float = 0.25) -> None:
    """``os.replace`` (atomic on the same volume); retry while a reader holds the file on Windows."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    for i in range(attempts):
        try:
            os.replace(src, dest)
            return
        except PermissionError:
            if i == attempts - 1:
                raise
            time.sleep(delay)


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    _replace_with_retry(tmp, path)


def _library_versions() -> dict:
    import matplotlib

    return {
        "python": platform.python_version(),
        "sklearn": sklearn.__version__,
        "xgboost": xgboost.__version__,
        "imblearn": imblearn.__version__,
        "pandas": pd.__version__,
        "numpy": np.__version__,
        "joblib": joblib.__version__,
        "matplotlib": matplotlib.__version__,
    }


# --------------------------------------------------------------------------------------------
# Models & pipelines
# --------------------------------------------------------------------------------------------
def make_classifier(key: str, strategy: str, *, scale_pos_weight: float = 1.0, fast: bool = False,
                    for_cv: bool = False) -> tuple[object, dict]:
    """Return ``(unfitted classifier, hyper-parameter summary)`` for a model key and strategy.

    ``class_weight`` strategy -> ``class_weight="balanced"`` (LR/DT/RF) or
    ``scale_pos_weight = n_legit / n_fraud`` (XGBoost). Other strategies use unweighted models
    because the sampler already balances the training data. ``for_cv`` uses fewer trees.
    """
    weighted = strategy == "class_weight"
    cw = "balanced" if weighted else None
    if key == "logistic_regression":
        params = {"C": 1.0, "solver": "lbfgs", "max_iter": 2000, "class_weight": cw}
        return LogisticRegression(**params, random_state=RANDOM_STATE), params
    if key == "decision_tree":
        params = {"criterion": "gini", "max_depth": 6 if fast else 8, "min_samples_leaf": 5, "class_weight": cw}
        return DecisionTreeClassifier(**params, random_state=RANDOM_STATE), params
    if key == "random_forest":
        n = (20 if for_cv else 40) if fast else (100 if for_cv else 200)
        params = {"n_estimators": n, "max_depth": 8 if fast else 12, "min_samples_leaf": 2,
                  "max_features": "sqrt", "class_weight": cw, "n_jobs": -1}
        return RandomForestClassifier(**params, random_state=RANDOM_STATE), params
    if key == "xgboost":
        n = (40 if for_cv else 60) if fast else (200 if for_cv else 400)
        params = {"n_estimators": n, "learning_rate": 0.1 if fast else 0.05, "max_depth": 4 if fast else 5,
                  "subsample": 0.8, "colsample_bytree": 0.8, "min_child_weight": 1, "tree_method": "hist",
                  "scale_pos_weight": round(float(scale_pos_weight), 4) if weighted else 1.0,
                  "eval_metric": "aucpr", "n_jobs": -1}
        return XGBClassifier(**params, random_state=RANDOM_STATE, verbosity=0), params
    raise ValueError(f"unknown model key {key!r}; expected one of {list(MODEL_NAMES)}")


def make_sampler(strategy: str, n_minority: int):
    """SMOTE / RandomUnderSampler (or None for class_weight). ``n_minority`` = frauds per fit."""
    if strategy == "smote":
        k = max(1, min(5, int(n_minority) - 1))
        return SMOTE(k_neighbors=k, random_state=RANDOM_STATE)
    if strategy == "undersample":
        return RandomUnderSampler(sampling_strategy=1.0, random_state=RANDOM_STATE)
    if strategy in ("class_weight", "none"):
        return None
    raise ValueError(f"unknown imbalance strategy {strategy!r}; expected one of {STRATEGIES}")


def build_pipeline(key: str, strategy: str, y_fit: pd.Series | np.ndarray, *, fast: bool = False,
                   for_cv: bool = False, cv_folds: int | None = None) -> tuple[Pipeline, dict]:
    """``imblearn`` Pipeline: preprocess -> (sampler) -> model, configured for the rows in ``y_fit``.

    Samplers in an imblearn Pipeline run only inside ``fit``; ``predict_proba`` never resamples,
    so validation/test rows are never oversampled or dropped.
    """
    y = np.asarray(y_fit).astype(int)
    pos = int(y.sum())
    neg = int(y.size - pos)
    n_minority = pos if not cv_folds else int(pos * (cv_folds - 1) / cv_folds)
    clf, params = make_classifier(key, strategy, scale_pos_weight=neg / max(pos, 1), fast=fast, for_cv=for_cv)
    steps = [("preprocess", build_preprocessor())]
    sampler = make_sampler(strategy, n_minority)
    if sampler is not None:
        steps.append(("sampler", sampler))
        params = {**params, "sampler": type(sampler).__name__,
                  **({"k_neighbors": sampler.k_neighbors} if strategy == "smote" else {})}
    steps.append(("model", clf))
    return Pipeline(steps), params


def _proba(pipe, X: pd.DataFrame) -> np.ndarray:
    return np.asarray(pipe.predict_proba(X[FEATURE_COLUMNS]))[:, 1]


def feature_importance(pipe: Pipeline, top: int = TOP_FEATURES) -> tuple[list[dict], str]:
    model = pipe.named_steps["model"]
    names = list(pipe.named_steps["preprocess"].get_feature_names_out())
    if hasattr(model, "feature_importances_"):
        values = np.asarray(model.feature_importances_, dtype=float)
        method = ("XGBoost feature_importances_ (gain-based)" if isinstance(model, XGBClassifier)
                  else "Gini importance (mean decrease in impurity)")
    elif hasattr(model, "coef_"):
        values = np.abs(np.asarray(model.coef_, dtype=float)).ravel()
        method = "|coefficient| on scaled features"
    else:  # pragma: no cover - all supported models have one of the above
        return [], "unavailable"
    order = np.argsort(values)[::-1][:top]
    return [{"feature": str(names[i]), "importance": ev._f(values[i])} for i in order], method


def _selection_key(model_entry: dict) -> tuple[float, float]:
    score = model_entry["selection_score"]
    recall = model_entry["validation"]["recall"] or 0.0
    return (round(score if score is not None else -1.0, 4), round(recall, 4))


# --------------------------------------------------------------------------------------------
# Training run
# --------------------------------------------------------------------------------------------
def run_training(
    csv_path: Path | str = RAW_CSV,
    artifacts_dir: Path | str = ARTIFACTS_DIR,
    *,
    fast: bool = False,
    cv: bool = True,
    write_docs: bool = True,
    docs_dir: Path | str = DOCS_DIR,
    models: list[str] | None = None,
    run_eda_step: bool = True,
    verify_pickle: bool = True,
    allow_unexpected_counts: bool = False,
) -> dict:
    """Run the whole training pipeline and write all artifacts. Returns a summary dict.

    Raises ``FileNotFoundError`` (with manual-download guidance) if the CSV is missing and
    ``ValueError`` if it is invalid. Nothing in ``artifacts_dir`` changes unless the run succeeds.
    """
    run_t0 = time.perf_counter()
    timings: dict[str, float] = {}
    csv_path = Path(csv_path)
    artifacts_dir = Path(artifacts_dir)
    docs_dir = Path(docs_dir)
    model_keys = list(models) if models else list(MODEL_NAMES)
    unknown = [k for k in model_keys if k not in MODEL_NAMES]
    if unknown:
        raise ValueError(f"unknown model keys {unknown}; expected a subset of {list(MODEL_NAMES)}")

    # ---- 1. verify + load ------------------------------------------------------------------
    if not csv_path.is_file():
        raise FileNotFoundError(manual_download_instructions(csv_path))
    with _timed("Verify dataset", timings):
        report = verify_dataset(csv_path)
    if not report["ok"]:
        raise ValueError("Dataset verification failed: " + "; ".join(report["issues"]))
    for w in report["warnings"]:
        logger.warning("Dataset: %s", w)
    real_targets = [artifacts_dir.resolve() == ARTIFACTS_DIR.resolve(),
                    write_docs and docs_dir.resolve() == DOCS_DIR.resolve()]
    if any(real_targets) and not report["counts_match_expected"] and not allow_unexpected_counts:
        raise ValueError(
            "Refusing to write project artifacts/docs: the CSV does not match the published Kaggle "
            "counts (284,807 rows / 492 frauds). Use the original file, or pass "
            "--allow-unexpected-counts if you really intend to train on a different file."
        )
    with _timed("Load dataset", timings):
        df = load_dataset(csv_path)
    logger.info("Dataset: %s rows, %s fraud, sha256=%s", f"{report['rows']:,}", report["fraud"], report["sha256"])

    staging = artifacts_dir / f".staging-{os.getpid()}-{int(time.time())}"
    if staging.exists():
        shutil.rmtree(staging)
    (staging / FIGURES_SUBDIR).mkdir(parents=True)
    try:
        result = _train_into(staging, df, report, csv_path, artifacts_dir, model_keys, fast=fast, cv=cv,
                             run_eda_step=run_eda_step, verify_pickle=verify_pickle, timings=timings)
        with _timed("Publish artifacts", timings):
            written = _promote(staging, artifacts_dir)
    finally:
        shutil.rmtree(staging, ignore_errors=True)

    metrics, metadata = result["metrics"], result["metadata"]
    metadata["training"]["run_seconds"] = round(time.perf_counter() - run_t0, 1)
    metadata["training"]["timings"] = timings
    # metadata.json is rewritten with the final timings (atomic replace; content otherwise identical).
    tmp_meta = artifacts_dir / f".{METADATA_FILE}.{os.getpid()}.tmp"
    _write_json(tmp_meta, metadata)
    _replace_with_retry(tmp_meta, artifacts_dir / METADATA_FILE)

    docs_path = None
    if write_docs:
        docs_path = docs_dir / RESULTS_FILE
        _atomic_write_text(docs_path, render_results_md(metrics, metadata, artifacts_dir=artifacts_dir,
                                                        docs_dir=docs_dir, eda=result.get("eda")))
        logger.info("Wrote %s", docs_path)

    best = next(m for m in metrics["models"] if m["key"] == metrics["best_model_key"])
    logger.info("Best model: %s (%s), threshold=%.4f, test recall=%.4f precision=%.4f PR-AUC=%.4f",
                best["name"], best["imbalance_strategy"], best["threshold"], best["recall"] or 0,
                best["precision"] or 0, best["pr_auc"] or 0)
    logger.info("Total run time %.1fs", metadata["training"]["run_seconds"])
    return {
        "best_model_key": metrics["best_model_key"],
        "metrics": metrics,
        "metadata": metadata,
        "artifacts_dir": str(artifacts_dir),
        "files": written,
        "docs_path": str(docs_path) if docs_path else None,
        "timings": timings,
    }


def _train_into(out: Path, df: pd.DataFrame, report: dict, csv_path: Path, artifacts_dir: Path,
                model_keys: list[str], *, fast: bool, cv: bool, run_eda_step: bool, verify_pickle: bool,
                timings: dict) -> dict:
    fig_dir = out / FIGURES_SUBDIR
    eda = None
    if run_eda_step:
        with _timed("EDA (eda.json + eda_*.png)", timings):
            eda = run_eda(df, out, figures=True)

    # ---- 2./3. split -----------------------------------------------------------------------
    with _timed("Split (dedup + stratified train/test, validation carve-out)", timings):
        X_train, X_test, y_train, y_test = split_data(df, TEST_SIZE, RANDOM_STATE)
        X_sub, X_val, y_sub, y_val = train_test_split(
            X_train, y_train, test_size=VALIDATION_SIZE, random_state=RANDOM_STATE, stratify=y_train
        )
    dedup_rows = len(X_train) + len(X_test)
    logger.info("Split: train=%d (fraud %d) [sub-train=%d, validation=%d (fraud %d)], test=%d (fraud %d); "
                "%d exact duplicates removed", len(X_train), int(y_train.sum()), len(X_sub), len(X_val),
                int(y_val.sum()), len(X_test), int(y_test.sum()), len(df) - dedup_rows)

    folds = FAST_CV_FOLDS if fast else CV_FOLDS
    experiments: list[dict] = []
    entries: list[dict] = []
    final_pipes: dict[str, Pipeline] = {}
    val_probas: dict[str, np.ndarray] = {}

    for key in model_keys:
        name = MODEL_NAMES[key]
        # ---- 5. imbalance experiments on the validation split ------------------------------
        candidates = []
        for strategy in STRATEGIES:
            pipe, params = build_pipeline(key, strategy, y_sub, fast=fast)
            t0 = time.perf_counter()
            pipe.fit(X_sub, y_sub)
            fit_s = time.perf_counter() - t0
            p_val = _proba(pipe, X_val)
            thr, info = ev.select_threshold(y_val, p_val, beta=THRESHOLD_BETA)
            m_t = ev.compute_metrics(y_val, p_val, thr)
            m_05 = ev.compute_metrics(y_val, p_val, 0.5)
            exp = {
                "model_key": key, "model_name": name, "strategy": strategy, "split": "validation",
                "threshold": thr,
                "precision": m_t["precision"], "recall": m_t["recall"], "f1": m_t["f1"],
                "f2": info.get("fbeta"), "pr_auc": m_t["pr_auc"], "roc_auc": m_t["roc_auc"],
                "false_positive_rate": m_t["false_positive_rate"],
                "precision_at_0_5": m_05["precision"], "recall_at_0_5": m_05["recall"], "f1_at_0_5": m_05["f1"],
                "fit_seconds": round(fit_s, 2), "selected": False,
            }
            experiments.append(exp)
            candidates.append((exp, pipe, params, p_val, info))
            logger.info("  %-20s %-12s val PR-AUC=%.4f ROC-AUC=%.4f | t=%.3f P=%.3f R=%.3f | fit %.1fs",
                        name, strategy, exp["pr_auc"] or 0, exp["roc_auc"] or 0, thr, exp["precision"],
                        exp["recall"], fit_s)
        best_exp, _, best_params, p_val, thr_info = max(
            candidates, key=lambda c: (round(c[0]["pr_auc"] if c[0]["pr_auc"] is not None else -1.0, 4),
                                       c[0]["recall"] or 0.0))
        best_exp["selected"] = True
        strategy = best_exp["strategy"]
        threshold = best_exp["threshold"]
        val_probas[key] = p_val
        logger.info("%s: chosen strategy=%s, threshold=%.4f", name, strategy, threshold)

        # ---- 7. cross-validation on the training portion -----------------------------------
        cv_entry = {"folds": 0, "metric": "average_precision", "mean": None, "std": None, "scores": [],
                    "skipped": True}
        if cv:
            t0 = time.perf_counter()
            cv_pipe, _ = build_pipeline(key, strategy, y_train, fast=fast, for_cv=True, cv_folds=folds)
            skf = StratifiedKFold(n_splits=folds, shuffle=True, random_state=RANDOM_STATE)
            scores = cross_val_score(cv_pipe, X_train, y_train, cv=skf, scoring="average_precision", n_jobs=1)
            cv_entry = {"folds": folds, "metric": "average_precision", "mean": ev._f(scores.mean()),
                        "std": ev._f(scores.std()), "scores": [ev._f(s) for s in scores], "skipped": False,
                        "seconds": round(time.perf_counter() - t0, 2),
                        "note": "fewer trees than the final model for RF/XGBoost" if key in ("random_forest", "xgboost") else None}
            logger.info("%s: %d-fold CV average precision = %.4f +/- %.4f (%.1fs)", name, folds,
                        scores.mean(), scores.std(), cv_entry["seconds"])

        # ---- 8. refit on train + validation, evaluate once on test -------------------------
        final_pipe, final_params = build_pipeline(key, strategy, y_train, fast=fast)
        t0 = time.perf_counter()
        final_pipe.fit(X_train, y_train)
        train_s = time.perf_counter() - t0
        p_test = _proba(final_pipe, X_test)
        test_m = ev.compute_metrics(y_test, p_test, threshold)
        final_pipes[key] = final_pipe
        entry = {
            "key": key, "name": name, "imbalance_strategy": strategy, "threshold": threshold,
            **{k: test_m[k] for k in ("accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc",
                                      "false_positive_rate", "confusion_matrix", "classification_report")},
            "cv": cv_entry,
            "roc_curve": ev.roc_points(y_test, p_test),
            "pr_curve": ev.pr_points(y_test, p_test),
            "train_seconds": round(train_s, 2),
            "evaluated_on": "test",
            "validation": {
                "pr_auc": best_exp["pr_auc"], "roc_auc": best_exp["roc_auc"], "precision": best_exp["precision"],
                "recall": best_exp["recall"], "f2": best_exp["f2"], "threshold_info": thr_info,
            },
            "selection_score": cv_entry["mean"] if cv_entry["mean"] is not None else best_exp["pr_auc"],
            "selection_score_source": "cv_pr_auc" if cv_entry["mean"] is not None else "validation_pr_auc",
            "hyperparameters": final_params,
            "is_best": False,
        }
        entries.append(entry)
        logger.info("%s: refit %.1fs | TEST P=%.4f R=%.4f F1=%.4f PR-AUC=%.4f ROC-AUC=%.4f FPR=%.5f",
                    name, train_s, entry["precision"], entry["recall"], entry["f1"], entry["pr_auc"] or 0,
                    entry["roc_auc"] or 0, entry["false_positive_rate"])

    # ---- 9. best-model selection (no accuracy, no test data) -------------------------------
    best = max(entries, key=_selection_key)
    best["is_best"] = True
    best_key = best["key"]
    best_pipe = final_pipes[best_key]
    source = "mean CV PR-AUC" if cv else "validation PR-AUC"
    criterion = (
        f"Highest {source} (average precision"
        + (f", {folds}-fold stratified CV on the training portion" if cv else ", on the validation split")
        + f"), tie-break: higher validation recall at the model's F{THRESHOLD_BETA:g}-tuned threshold "
        "(scores compared at 4 decimals; remaining ties go to the simpler model in the order Logistic "
        "Regression, Decision Tree, Random Forest, XGBoost). Accuracy is not used (labelling every "
        f"transaction legitimate already gives {100 * report['legit'] / max(report['rows'], 1):.2f}% accuracy "
        "on this dataset) and the test split is never used for selection; test metrics are reported for all models."
    )
    importance, importance_method = feature_importance(best_pipe)

    # ---- samples from the held-out test split ----------------------------------------------
    rng = np.random.default_rng(RANDOM_STATE)
    picks = []
    for label in (1, 0):
        idx = y_test.index[y_test == label].to_numpy()
        n = min(SAMPLES_PER_CLASS, idx.size)
        picks.extend(sorted(rng.choice(idx, size=n, replace=False).tolist()) if n else [])
    samples = [
        {"sample_id": f"test-{int(i):06d}", "label": int(y_test.loc[i]),
         "features": {c: float(X_test.at[i, c]) for c in FEATURE_COLUMNS}}
        for i in picks
    ]

    # ---- figures ---------------------------------------------------------------------------
    figures: dict[str, str] = {}
    with _timed("Evaluation figures", timings):
        F = ev.FIGURE_FILES
        figures["confusion_matrices"] = ev.plot_confusion_matrices(entries, fig_dir / F["confusion_matrices"])
        figures["roc_curves"] = ev.plot_roc_curves(entries, fig_dir / F["roc_curves"])
        figures["pr_curves"] = ev.plot_pr_curves(entries, fig_dir / F["pr_curves"],
                                                 prevalence=float(y_test.mean()))
        figures["model_comparison"] = ev.plot_model_comparison(entries, fig_dir / F["model_comparison"])
        if importance:
            figures["feature_importance"] = ev.plot_feature_importance(
                importance, fig_dir / F["feature_importance"], best["name"], importance_method)
        figures["threshold_curve"] = ev.plot_threshold_curve(
            y_val, val_probas[best_key], best["threshold"], fig_dir / F["threshold_curve"],
            f"{best['name']} (trained on sub-train)")
        figures["imbalance_experiments"] = ev.plot_imbalance_experiments(
            experiments, fig_dir / F["imbalance_experiments"])

    # ---- persist ---------------------------------------------------------------------------
    trained_at = _utc_now()
    versions = _library_versions()
    with _timed("Save models", timings):
        (out / MODELS_SUBDIR).mkdir(parents=True, exist_ok=True)
        for key, pipe in final_pipes.items():
            joblib.dump(pipe, out / MODELS_SUBDIR / f"{key}.joblib", compress=3)
        joblib.dump(best_pipe, out / MODEL_FILE, compress=3)
        joblib.dump(best_pipe.named_steps["preprocess"], out / PREPROCESSOR_FILE, compress=3)

    if verify_pickle:
        with _timed("Verify model.joblib loads in a fresh interpreter (python -I, no 'ml')", timings):
            _verify_pickle(out / MODEL_FILE, X_test.iloc[:5], _proba(best_pipe, X_test.iloc[:5]))

    y_test_counts = {"total": int(len(y_test)), "fraud": int(y_test.sum()), "legit": int((y_test == 0).sum())}
    metrics = {
        "best_model_key": best_key,
        "selection_criterion": criterion,
        "threshold_method": THRESHOLD_METHOD,
        "evaluation_split": "held-out stratified test split (20%), used once for the final evaluation only",
        "test_support": y_test_counts,
        "baseline_all_legit_accuracy": ev._f(y_test_counts["legit"] / max(y_test_counts["total"], 1)),
        "models": entries,
        "imbalance_experiments": experiments,
        "feature_importance": importance,
        "feature_importance_method": importance_method,
        "feature_importance_model_key": best_key,
        "figures": figures,
        "generated_at": trained_at,
        "fast_mode": bool(fast),
    }
    metadata = {
        "model_name": best["name"],
        "model_key": best_key,
        "imbalance_strategy": best["imbalance_strategy"],
        "threshold": best["threshold"],
        "threshold_method": THRESHOLD_METHOD,
        "feature_columns": list(FEATURE_COLUMNS),
        "trained_at": trained_at,
        "dataset": {
            "rows": report["rows"], "fraud": report["fraud"], "legit": report["legit"],
            "sha256": report["sha256"], "source": DATASET_SOURCE, "url": DATASET_URL,
            "file_name": csv_path.name, "counts_match_expected": report["counts_match_expected"],
        },
        "split": {
            "test_size": TEST_SIZE, "random_state": RANDOM_STATE,
            "train_rows": int(len(X_train)), "test_rows": int(len(X_test)), "stratified": True,
            "deduplicated": True, "duplicates_removed": int(len(df) - dedup_rows),
            "train_fraud": int(y_train.sum()), "test_fraud": int(y_test.sum()),
            "validation": {"fraction_of_train": VALIDATION_SIZE, "rows": int(len(X_val)),
                           "fraud": int(y_val.sum()), "sub_train_rows": int(len(X_sub)),
                           "used_for": "imbalance-strategy selection and threshold tuning"},
        },
        "library_versions": versions,
        "selection_criterion": criterion,
        "training": {"fast": bool(fast), "cv": bool(cv), "cv_folds": folds if cv else 0,
                     "models": model_keys, "strategies": list(STRATEGIES),
                     "final_fit": "chosen pipeline refit on train + validation"},
        "artifacts": {"model": MODEL_FILE, "preprocessor": PREPROCESSOR_FILE, "metrics": METRICS_FILE,
                      "samples": SAMPLES_FILE, "eda": EDA_FILE if eda is not None else None,
                      "all_models": {k: f"{MODELS_SUBDIR}/{k}.joblib" for k in final_pipes}},
    }
    _write_json(out / METRICS_FILE, metrics)
    _write_json(out / SAMPLES_FILE, samples)
    _write_json(out / METADATA_FILE, metadata)
    return {"metrics": metrics, "metadata": metadata, "eda": eda}


_VERIFY_CODE = (
    "import json, sys\n"
    "import joblib, pandas as pd\n"
    "model = joblib.load(sys.argv[1])\n"
    "payload = json.load(open(sys.argv[2], encoding='utf-8'))\n"
    "X = pd.DataFrame(payload['rows'], columns=payload['columns'])\n"
    "p = model.predict_proba(X)[:, 1]\n"
    "assert 'ml' not in sys.modules, 'model.joblib imported the ml package'\n"
    "print(json.dumps([float(v) for v in p]))\n"
)


def _verify_pickle(model_path: Path, X: pd.DataFrame, expected: np.ndarray) -> None:
    """Load the pickled pipeline in an isolated interpreter (``python -I``) and compare outputs."""
    payload_path = model_path.with_name(".verify_rows.json")
    payload_path.write_text(json.dumps({"columns": FEATURE_COLUMNS,
                                        "rows": X[FEATURE_COLUMNS].to_numpy(dtype=float).tolist()}),
                            encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONSTARTUP")}
    try:
        proc = subprocess.run([sys.executable, "-I", "-c", _VERIFY_CODE, str(model_path), str(payload_path)],
                              capture_output=True, text=True, timeout=600, cwd=str(model_path.parent), env=env)
    finally:
        payload_path.unlink(missing_ok=True)
    if proc.returncode != 0:
        raise RuntimeError(f"model.joblib failed to load in a fresh interpreter:\n{proc.stderr[-2000:]}")
    got = np.array(json.loads(proc.stdout.strip().splitlines()[-1]), dtype=float)
    if not np.allclose(got, expected, atol=1e-9):
        raise RuntimeError(f"model.joblib predictions differ after reload: {got} vs {expected}")


def _promote(staging: Path, artifacts_dir: Path) -> list[str]:
    """Move staged files into ``artifacts_dir`` (``os.replace`` each); ``metadata.json`` goes last."""
    files = [p for p in staging.rglob("*") if p.is_file()]
    last = {METADATA_FILE: 3, MODEL_FILE: 2, METRICS_FILE: 1}

    def order(p: Path) -> tuple[int, str]:
        rel = p.relative_to(staging).as_posix()
        return (last.get(rel, 0), rel)

    written = []
    for src in sorted(files, key=order):
        rel = src.relative_to(staging)
        _replace_with_retry(src, artifacts_dir / rel)
        written.append(rel.as_posix())
    return written


# --------------------------------------------------------------------------------------------
# docs/results.md
# --------------------------------------------------------------------------------------------
def _fmt(v, nd: int = 4) -> str:
    if v is None:
        return "n/a"
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, int):
        return f"{v:,}"
    return f"{float(v):.{nd}f}"


def _rel_link(target: Path, docs_dir: Path) -> str:
    try:
        return Path(os.path.relpath(target, docs_dir)).as_posix()
    except ValueError:  # different drive on Windows
        return target.as_posix()


def render_results_md(metrics: dict, metadata: dict, *, artifacts_dir: Path | str = ARTIFACTS_DIR,
                      docs_dir: Path | str = DOCS_DIR, eda: dict | None = None) -> str:
    """Render ``docs/results.md`` from the metrics/metadata of an actual run (no hand-written numbers)."""
    artifacts_dir, docs_dir = Path(artifacts_dir), Path(docs_dir)
    models = metrics["models"]
    best = next(m for m in models if m["key"] == metrics["best_model_key"])
    ds, split, tr = metadata["dataset"], metadata["split"], metadata["training"]
    cm = best["confusion_matrix"]
    sup = metrics.get("test_support", {})
    fig_rel = _rel_link(artifacts_dir / FIGURES_SUBDIR, docs_dir)
    L: list[str] = []
    a = L.append
    a("# FraudShield - Model Results")
    a("")
    a("> **Auto-generated** by `python -m ml.train` from the artifacts of the run below. Do not edit by hand:")
    a("> every number in this file comes from `backend/artifacts/metrics.json` / `metadata.json`.")
    a("> Methodology: see [methodology.md](methodology.md).")
    a("")
    a(f"* Generated: **{metadata['trained_at']}**")
    a(f"* Dataset: `{ds.get('file_name', 'creditcard.csv')}` - {ds['source']}")
    a(f"* SHA-256: `{ds['sha256']}`")
    a(f"* Raw rows: {_fmt(ds['rows'])} (fraud {_fmt(ds['fraud'])}, legitimate {_fmt(ds['legit'])}); "
      f"exact duplicates removed before splitting: {_fmt(split.get('duplicates_removed'))}")
    a(f"* Split (stratified, random_state={split['random_state']}): train {_fmt(split['train_rows'])} "
      f"(fraud {_fmt(split.get('train_fraud'))}) / test {_fmt(split['test_rows'])} "
      f"(fraud {_fmt(split.get('test_fraud'))}); validation carved from train: "
      f"{_fmt(split['validation']['rows'])} rows (fraud {_fmt(split['validation']['fraud'])})")
    a(f"* Mode: {'FAST (reduced model sizes - not the reference configuration)' if tr['fast'] else 'full'}; "
      f"cross-validation: {str(tr['cv_folds']) + '-fold' if tr['cv'] else 'skipped'}; "
      f"run time: {_fmt(tr.get('run_seconds'), 1)} s")
    v = metadata["library_versions"]
    a("* Libraries: " + ", ".join(f"{k} {v[k]}" for k in v))
    a("")
    a("## 1. Best model")
    a("")
    a(f"**{best['name']}** with imbalance strategy **`{best['imbalance_strategy']}`** and decision threshold "
      f"**t = {best['threshold']:.4f}** ({metadata['threshold_method']}).")
    a("")
    a(f"Selection criterion: {metrics['selection_criterion']}")
    a("")
    a("Held-out test split (evaluated once):")
    a("")
    a("| Metric | Value |")
    a("|---|---|")
    for k, label in (("recall", "Recall (fraud caught)"), ("precision", "Precision (alerts that are fraud)"),
                     ("f1", "F1"), ("pr_auc", "PR-AUC (average precision)"), ("roc_auc", "ROC-AUC"),
                     ("false_positive_rate", "False-positive rate"), ("accuracy", "Accuracy")):
        a(f"| {label} | {_fmt(best[k])} |")
    a("")
    a("Confusion matrix (test split):")
    a("")
    a("| | Predicted legitimate | Predicted fraud |")
    a("|---|---|---|")
    a(f"| **Actual legitimate** | {_fmt(cm['tn'])} (TN) | {_fmt(cm['fp'])} (FP) |")
    a(f"| **Actual fraud** | {_fmt(cm['fn'])} (FN) | {_fmt(cm['tp'])} (TP) |")
    a("")
    if sup:
        a(f"For comparison, a classifier that labels *every* test transaction legitimate would reach "
          f"accuracy {_fmt(metrics.get('baseline_all_legit_accuracy'))} while catching 0 of "
          f"{_fmt(sup.get('fraud'))} frauds - which is why accuracy is not used to choose the model.")
        a("")
    a("## 2. Model comparison (test split, each at its own tuned threshold)")
    a("")
    a("| Model | Strategy | Threshold | Precision | Recall | F1 | PR-AUC | ROC-AUC | FPR | Accuracy | "
      "CV PR-AUC (mean +/- std) | Refit time (s) |")
    a("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for m in models:
        c = m["cv"]
        cv_txt = f"{_fmt(c['mean'])} +/- {_fmt(c['std'])}" if c.get("mean") is not None else "skipped"
        name = f"**{m['name']}**" if m["key"] == best["key"] else m["name"]
        a(f"| {name} | {m['imbalance_strategy']} | {_fmt(m['threshold'])} | {_fmt(m['precision'])} | "
          f"{_fmt(m['recall'])} | {_fmt(m['f1'])} | {_fmt(m['pr_auc'])} | {_fmt(m['roc_auc'])} | "
          f"{_fmt(m['false_positive_rate'], 5)} | {_fmt(m['accuracy'])} | {cv_txt} | {_fmt(m['train_seconds'], 1)} |")
    a("")
    a("Validation-split figures used for selection (models trained on the sub-train part):")
    a("")
    a("| Model | Val PR-AUC | Val ROC-AUC | Val precision @ t | Val recall @ t | Val F2 @ t | Selection score |")
    a("|---|---|---|---|---|---|---|")
    for m in models:
        vv = m["validation"]
        a(f"| {m['name']} | {_fmt(vv['pr_auc'])} | {_fmt(vv['roc_auc'])} | {_fmt(vv['precision'])} | "
          f"{_fmt(vv['recall'])} | {_fmt(vv['f2'])} | {_fmt(m['selection_score'])} ({m['selection_score_source']}) |")
    a("")
    a("## 3. Imbalance-handling experiments (validation split)")
    a("")
    a("Each model was trained on the sub-train part with each strategy; precision/recall/F1 are at the "
      "F2-tuned threshold of that run, `@0.5` columns use the default threshold. The selected strategy "
      "per model (highest validation PR-AUC) is marked.")
    a("")
    a("| Model | Strategy | PR-AUC | ROC-AUC | Threshold | Precision | Recall | F1 | Precision @0.5 | "
      "Recall @0.5 | Fit (s) | Selected |")
    a("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for e in metrics["imbalance_experiments"]:
        a(f"| {e['model_name']} | {e['strategy']} | {_fmt(e['pr_auc'])} | {_fmt(e['roc_auc'])} | "
          f"{_fmt(e['threshold'])} | {_fmt(e['precision'])} | {_fmt(e['recall'])} | {_fmt(e['f1'])} | "
          f"{_fmt(e['precision_at_0_5'])} | {_fmt(e['recall_at_0_5'])} | {_fmt(e['fit_seconds'], 1)} | "
          f"{'yes' if e['selected'] else ''} |")
    a("")
    a("## 4. Cross-validation (training portion only)")
    a("")
    if tr["cv"]:
        a("| Model | Strategy | Folds | Fold scores (average precision) | Mean | Std |")
        a("|---|---|---|---|---|---|")
        for m in models:
            c = m["cv"]
            a(f"| {m['name']} | {m['imbalance_strategy']} | {c['folds']} | "
              f"{', '.join(_fmt(s) for s in c.get('scores', []))} | {_fmt(c['mean'])} | {_fmt(c['std'])} |")
        a("")
        a("CV for Random Forest / XGBoost uses fewer trees than the final model to keep the run time "
          "reasonable; it is used to rank models, not as the final performance estimate.")
    else:
        a("Cross-validation was skipped in this run (`--no-cv`); model selection used validation PR-AUC.")
    a("")
    a(f"## 5. Feature importance - {best['name']}")
    a("")
    a(f"Method: {metrics.get('feature_importance_method', 'n/a')}. Features `V1..V28` are anonymised "
      "PCA components, so importance cannot be translated into business meaning.")
    a("")
    a("| Rank | Feature | Importance |")
    a("|---|---|---|")
    for i, f in enumerate(metrics.get("feature_importance", []), 1):
        a(f"| {i} | {f['feature']} | {_fmt(f['importance'])} |")
    a("")
    a("## 6. Figures")
    a("")
    titles = {
        "confusion_matrices": "Confusion matrices (test split)",
        "roc_curves": "ROC curves (test split)",
        "pr_curves": "Precision-recall curves (test split)",
        "model_comparison": "Model comparison (test split)",
        "feature_importance": "Feature importance (best model)",
        "threshold_curve": "Threshold vs precision / recall (best model, validation split)",
        "imbalance_experiments": "Imbalance strategies (validation PR-AUC)",
    }
    for key, fname in metrics.get("figures", {}).items():
        a(f"### {titles.get(key, key)}")
        a("")
        a(f"![{titles.get(key, key)}]({fig_rel}/{fname})")
        a("")
    if eda and eda.get("figures"):
        a("EDA figures (from `eda.json` of the same run): " + ", ".join(
            f"[{n}]({fig_rel}/{n})" for n in eda["figures"].values()))
        a("")
    a("## 7. Limitations (read before quoting these numbers)")
    a("")
    n_fraud_test = sup.get("fraud")
    a(f"* **Small number of test frauds** ({_fmt(n_fraud_test)}). Each missed fraud changes test recall by "
      f"about {_fmt(1 / n_fraud_test if n_fraud_test else None, 3)}; differences between models of a few "
      "points are within this noise. The CV standard deviations above give a sense of the spread.")
    a("* **Threshold transfer.** Thresholds were tuned on the validation split with models fitted on the "
      "sub-train part, then the pipelines were refit on train + validation. The refit model's probabilities "
      "can shift slightly, so the threshold is close to, not exactly, F2-optimal for the deployed model.")
    a("* **One dataset, two days, 2013.** European cardholders only; no information about cards, "
      "merchants, locations or customers. Fraud patterns drift over time (concept drift), so these numbers "
      "do not predict performance on other data or later periods without re-training and monitoring.")
    a("* **Anonymised PCA features.** `V1..V28` cannot be explained to a customer or analyst in business "
      "terms; feature importance is descriptive only. `Time` is seconds since the first transaction, not a clock time.")
    a("* **Resampling and class weights change probability calibration.** `fraud_probability` is a model "
      "score, not a calibrated likelihood; risk levels in the UI are relative to the tuned threshold.")
    if tr["fast"]:
        a("* **FAST mode** was used for this run (fewer trees, 3-fold CV). Re-run without `--fast` for the "
          "reference results.")
    a("* **Academic prototype.** FraudShield is not a certified or production payment-security system and "
      "must not be used to make real decisions about real customers.")
    a("")
    return "\n".join(L)


# --------------------------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------------------------
def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ml.train",
                                     description="Train and evaluate FraudShield models on the real dataset.")
    parser.add_argument("--fast", action="store_true", help="smaller models and 3-fold CV (quick run)")
    parser.add_argument("--no-cv", action="store_true", help="skip stratified K-fold cross-validation")
    parser.add_argument("--csv", type=Path, default=RAW_CSV, help=f"dataset path (default {RAW_CSV})")
    parser.add_argument("--artifacts-dir", type=Path, default=ARTIFACTS_DIR,
                        help=f"output directory (default {ARTIFACTS_DIR})")
    parser.add_argument("--docs-dir", type=Path, default=DOCS_DIR, help=f"where results.md goes (default {DOCS_DIR})")
    parser.add_argument("--no-docs", action="store_true", help="do not (re)write docs/results.md")
    parser.add_argument("--models", default=None,
                        help="comma-separated subset of: " + ",".join(MODEL_NAMES))
    parser.add_argument("--allow-unexpected-counts", action="store_true",
                        help="allow writing project artifacts from a CSV whose counts differ from the Kaggle file")
    parser.add_argument("-q", "--quiet", action="store_true", help="only warnings and the final summary")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.WARNING if args.quiet else logging.INFO,
                        format="%(asctime)s %(levelname)-7s %(message)s", datefmt="%H:%M:%S")
    try:
        result = run_training(
            args.csv, args.artifacts_dir, fast=args.fast, cv=not args.no_cv, write_docs=not args.no_docs,
            docs_dir=args.docs_dir, models=[m.strip() for m in args.models.split(",")] if args.models else None,
            allow_unexpected_counts=args.allow_unexpected_counts,
        )
    except FileNotFoundError as exc:
        print(str(exc))
        print("Nothing was trained and no artifacts were written.")
        return 1
    except ValueError as exc:
        print(f"Cannot train: {exc}\nNo artifacts were written.")
        return 1

    metrics = result["metrics"]
    best = next(m for m in metrics["models"] if m["key"] == metrics["best_model_key"])
    print()
    print(f"{'Model':<22}{'Strategy':<13}{'Thr':>7}{'Prec':>8}{'Recall':>8}{'F1':>8}{'PR-AUC':>8}{'ROC-AUC':>9}{'CV AP':>8}")
    for m in metrics["models"]:
        cvm = m["cv"]["mean"]
        print(f"{m['name'] + (' *' if m['is_best'] else ''):<22}{m['imbalance_strategy']:<13}{m['threshold']:>7.3f}"
              f"{m['precision']:>8.4f}{m['recall']:>8.4f}{m['f1']:>8.4f}{(m['pr_auc'] or 0):>8.4f}"
              f"{(m['roc_auc'] or 0):>9.4f}{(cvm if cvm is not None else float('nan')):>8.4f}")
    print(f"\nBest model: {best['name']} ({best['imbalance_strategy']}), threshold {best['threshold']:.4f}")
    print(f"Artifacts: {result['artifacts_dir']}")
    if result["docs_path"]:
        print(f"Results:   {result['docs_path']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
