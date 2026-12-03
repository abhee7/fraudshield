"""Tests for the training / evaluation / prediction pipeline (ml.train, ml.evaluate, ml.predict).

All training here uses the TEST-ONLY synthetic data from ``conftest.make_synthetic_creditcard``
written to a pytest temp dir; nothing is written to ``backend/artifacts`` or ``docs``.
The full pipeline is trained ONCE per module (``fast=True``, 3-fold CV) and shared by the tests.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from conftest import make_synthetic_creditcard
from ml import evaluate as ev
from ml import train as tr
from ml.config import FEATURE_COLUMNS, METADATA_FILE, METRICS_FILE, MODEL_FILE, PREPROCESSOR_FILE, SAMPLES_FILE
from ml.predict import FraudPredictor, confidence, risk_level
from ml.preprocessing import split_data

MODEL_KEYS = ["logistic_regression", "decision_tree", "random_forest", "xgboost"]


@pytest.fixture(scope="module")
def trained(tmp_path_factory):
    """Run the whole pipeline once on synthetic data (fast mode) into a temp artifacts dir."""
    root = tmp_path_factory.mktemp("ml_pipeline")
    df = make_synthetic_creditcard(n_rows=4000, fraud_ratio=0.03, n_duplicates=12, seed=0)
    csv = root / "creditcard.csv"
    df.to_csv(csv, index=False)
    artifacts = root / "artifacts"
    result = tr.run_training(csv, artifacts, fast=True, cv=True, write_docs=False)
    return {
        "df": pd.read_csv(csv),
        "csv": csv,
        "artifacts": artifacts,
        "result": result,
        "metrics": json.loads((artifacts / METRICS_FILE).read_text(encoding="utf-8")),
        "metadata": json.loads((artifacts / METADATA_FILE).read_text(encoding="utf-8")),
        "samples": json.loads((artifacts / SAMPLES_FILE).read_text(encoding="utf-8")),
    }


# --------------------------------------------------------------------------------------------
# Artifacts & contract
# --------------------------------------------------------------------------------------------
def test_all_artifacts_written(trained):
    a = trained["artifacts"]
    for name in (MODEL_FILE, PREPROCESSOR_FILE, METADATA_FILE, METRICS_FILE, SAMPLES_FILE, "eda.json"):
        assert (a / name).is_file(), name
    for key in MODEL_KEYS:
        assert (a / "models" / f"{key}.joblib").is_file()
    for fname in ev.FIGURE_FILES.values():
        assert (a / "figures" / fname).is_file(), fname
    assert list((a / "figures").glob("eda_*.png")), "EDA figures should be refreshed by training"
    assert not list(a.glob(".staging-*")), "staging folder must be cleaned up"
    assert not list(a.glob("*.tmp")) and not list(a.glob(".*.tmp"))


def test_all_four_models_trained(trained):
    keys = [m["key"] for m in trained["metrics"]["models"]]
    assert keys == MODEL_KEYS
    exp = trained["metrics"]["imbalance_experiments"]
    assert {(e["model_key"], e["strategy"]) for e in exp} == {(k, s) for k in MODEL_KEYS for s in tr.STRATEGIES}
    for k in MODEL_KEYS:
        assert sum(e["selected"] for e in exp if e["model_key"] == k) == 1


def test_metrics_json_contract(trained):
    m = trained["metrics"]
    for key in ("best_model_key", "selection_criterion", "models", "imbalance_experiments", "feature_importance"):
        assert key in m
    assert m["best_model_key"] in MODEL_KEYS
    model_keys = {"key", "name", "imbalance_strategy", "threshold", "accuracy", "precision", "recall", "f1",
                  "roc_auc", "pr_auc", "false_positive_rate", "confusion_matrix", "classification_report",
                  "cv", "roc_curve", "pr_curve", "train_seconds"}
    for entry in m["models"]:
        assert model_keys <= set(entry), model_keys - set(entry)
        assert entry["imbalance_strategy"] in tr.STRATEGIES
        assert 0.0 < entry["threshold"] < 1.0
        assert set(entry["confusion_matrix"]) == {"tn", "fp", "fn", "tp"}
        cm = entry["confusion_matrix"]
        assert sum(cm.values()) == trained["metadata"]["split"]["test_rows"]
        assert {"folds", "metric", "mean", "std"} <= set(entry["cv"])
        assert entry["cv"]["folds"] == 3 and entry["cv"]["metric"] == "average_precision"
        assert 0 < len(entry["roc_curve"]) <= 200 and set(entry["roc_curve"][0]) == {"fpr", "tpr"}
        assert 0 < len(entry["pr_curve"]) <= 200 and set(entry["pr_curve"][0]) == {"recall", "precision"}
        assert "Fraud" in entry["classification_report"]
    for e in m["imbalance_experiments"]:
        assert {"model_key", "strategy", "precision", "recall", "f1", "pr_auc", "roc_auc"} <= set(e)
    fi = m["feature_importance"]
    assert 0 < len(fi) <= 15 and {"feature", "importance"} == set(fi[0])
    assert all(f["feature"] in FEATURE_COLUMNS for f in fi)
    imps = [f["importance"] for f in fi]
    assert imps == sorted(imps, reverse=True)


def test_metadata_json_contract(trained):
    md = trained["metadata"]
    for key in ("model_name", "model_key", "imbalance_strategy", "threshold", "threshold_method",
                "feature_columns", "trained_at", "dataset", "split", "library_versions"):
        assert key in md
    assert md["model_key"] == trained["metrics"]["best_model_key"]
    assert md["feature_columns"] == FEATURE_COLUMNS
    assert 0.0 < md["threshold"] < 1.0
    assert md["trained_at"].endswith("Z")
    ds = md["dataset"]
    df = trained["df"]
    # raw counts (incl. duplicates) + sha256 come from ml.data_check.verify_dataset
    assert ds["rows"] == len(df) and ds["fraud"] == int(df["Class"].sum())
    assert ds["legit"] == len(df) - ds["fraud"] and len(ds["sha256"]) == 64 and ds["source"]
    sp = md["split"]
    assert {"test_size", "random_state", "train_rows", "test_rows", "stratified"} <= set(sp)
    assert sp["stratified"] is True and sp["test_size"] == 0.2 and sp["random_state"] == 42
    assert sp["train_rows"] + sp["test_rows"] == len(df) - sp["duplicates_removed"]
    assert sp["duplicates_removed"] == int(df.duplicated().sum()) > 0
    assert {"sklearn", "xgboost", "imblearn"} <= set(md["library_versions"])


def test_json_files_are_strict_plain_json(trained):
    """No NaN / Infinity tokens anywhere (they are not valid JSON for the frontend)."""
    def reject(token):
        raise ValueError(f"non-standard JSON constant {token}")

    for name in (METADATA_FILE, METRICS_FILE, SAMPLES_FILE, "eda.json"):
        json.loads((trained["artifacts"] / name).read_text(encoding="utf-8"), parse_constant=reject)


# --------------------------------------------------------------------------------------------
# Methodology guarantees
# --------------------------------------------------------------------------------------------
def test_best_model_not_selected_by_accuracy(trained):
    m = trained["metrics"]
    crit = m["selection_criterion"]
    assert "PR-AUC" in crit and "Accuracy is not used" in crit and "test split is never used" in crit
    entries = m["models"]
    best = next(e for e in entries if e["key"] == m["best_model_key"])
    assert best["is_best"] and sum(e["is_best"] for e in entries) == 1
    # Best = max (selection score, validation recall) - recomputed independently here.
    expected = max(entries, key=lambda e: (round(e["selection_score"], 4), round(e["validation"]["recall"], 4)))
    assert expected["key"] == best["key"]
    assert all(e["selection_score_source"] == "cv_pr_auc" for e in entries)
    assert best["selection_score"] == best["cv"]["mean"]


def test_selection_ignores_accuracy_and_test_metrics():
    """Unit check of the ranking key: a model with higher accuracy/test scores but lower CV PR-AUC loses."""
    a = {"key": "a", "selection_score": 0.80, "validation": {"recall": 0.70}, "accuracy": 0.9999, "pr_auc": 0.99}
    b = {"key": "b", "selection_score": 0.85, "validation": {"recall": 0.60}, "accuracy": 0.9900, "pr_auc": 0.50}
    c = {"key": "c", "selection_score": 0.85, "validation": {"recall": 0.65}, "accuracy": 0.9000, "pr_auc": 0.40}
    assert max([a, b, c], key=tr._selection_key)["key"] == "c"


def test_preprocessor_fitted_on_training_portion_only(trained):
    pre = __import__("joblib").load(trained["artifacts"] / PREPROCESSOR_FILE)
    X_train, X_test, _, _ = split_data(trained["df"], 0.2, 42)
    time_scaler = pre.named_transformers_["time"]
    amount_scaler = pre.named_transformers_["amount"]
    assert int(time_scaler.n_samples_seen_) == len(X_train) == trained["metadata"]["split"]["train_rows"]
    assert time_scaler.mean_[0] == pytest.approx(X_train["Time"].mean())
    assert amount_scaler.center_[0] == pytest.approx(X_train["Amount"].median())
    full = pd.concat([X_train, X_test])
    assert time_scaler.mean_[0] != pytest.approx(full["Time"].mean(), rel=1e-9, abs=1e-9)
    assert list(pre.get_feature_names_out()) == FEATURE_COLUMNS


def test_model_pipeline_contains_preprocessing(trained):
    model = __import__("joblib").load(trained["artifacts"] / MODEL_FILE)
    names = [n for n, _ in model.steps]
    assert names[0] == "preprocess" and names[-1] == "model"
    assert type(model.named_steps["model"]).__name__ == {
        "logistic_regression": "LogisticRegression", "decision_tree": "DecisionTreeClassifier",
        "random_forest": "RandomForestClassifier", "xgboost": "XGBClassifier",
    }[trained["metadata"]["model_key"]]


def test_smote_only_inside_training_pipeline(synthetic_creditcard_df):
    X_train, X_test, y_train, y_test = split_data(synthetic_creditcard_df, 0.2, 42)
    pipe, params = tr.build_pipeline("logistic_regression", "smote", y_train, fast=True)
    assert [n for n, _ in pipe.steps] == ["preprocess", "sampler", "model"]
    assert type(pipe.named_steps["sampler"]).__name__ == "SMOTE" and params["sampler"] == "SMOTE"
    pipe.fit(X_train, y_train)
    # The model was fitted on the oversampled training data ...
    n_fit = int(pipe.named_steps["model"].n_features_in_)
    assert n_fit == 30
    # ... but prediction never resamples: one probability per test row, in order.
    proba = pipe.predict_proba(X_test)
    assert proba.shape == (len(X_test), 2)
    # and the preprocessing step saw only the original (non-synthetic) training rows.
    assert int(pipe.named_steps["preprocess"].named_transformers_["time"].n_samples_seen_) == len(X_train)
    under, _ = tr.build_pipeline("decision_tree", "undersample", y_train, fast=True)
    assert type(under.named_steps["sampler"]).__name__ == "RandomUnderSampler"
    weighted, p = tr.build_pipeline("xgboost", "class_weight", y_train, fast=True)
    assert "sampler" not in weighted.named_steps
    assert p["scale_pos_weight"] == pytest.approx((y_train == 0).sum() / (y_train == 1).sum(), rel=1e-3)


def test_samples_come_from_test_split(trained):
    samples = trained["samples"]
    X_train, X_test, _, y_test = split_data(trained["df"], 0.2, 42)
    ids = [int(s["sample_id"].split("-")[1]) for s in samples]
    assert all(s["sample_id"].startswith("test-") for s in samples)
    assert not set(ids) & set(X_train.index), "sample rows must not be training rows"
    assert set(ids) <= set(X_test.index)
    assert len(ids) == len(set(ids))
    n_fraud = sum(s["label"] == 1 for s in samples)
    assert n_fraud == min(40, int(y_test.sum())) and len(samples) - n_fraud == 40
    df = trained["df"]
    for s in samples[:5]:
        i = int(s["sample_id"].split("-")[1])
        assert list(s["features"]) == FEATURE_COLUMNS
        assert all(type(v) is float for v in s["features"].values())
        assert s["label"] == int(df.loc[i, "Class"])
        assert s["features"]["Amount"] == pytest.approx(float(df.loc[i, "Amount"]))


def test_model_joblib_loads_in_isolated_subprocess(trained, tmp_path):
    """The API must be able to unpickle model.joblib without importing the ``ml`` package."""
    rows = [s["features"] for s in trained["samples"][:4]]
    payload = tmp_path / "rows.json"
    payload.write_text(json.dumps(rows), encoding="utf-8")
    code = (
        "import json, sys, joblib, pandas as pd\n"
        "m = joblib.load(sys.argv[1])\n"
        "X = pd.DataFrame(json.load(open(sys.argv[2])))\n"
        "p = m.predict_proba(X)\n"
        "assert p.shape == (len(X), 2)\n"
        "assert 'ml' not in sys.modules\n"
        "print(json.dumps(p[:, 1].tolist()))\n"
    )
    env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    proc = subprocess.run([sys.executable, "-I", "-c", code, str(trained["artifacts"] / MODEL_FILE), str(payload)],
                          capture_output=True, text=True, cwd=str(tmp_path), env=env, timeout=300)
    assert proc.returncode == 0, proc.stderr
    got = json.loads(proc.stdout.strip().splitlines()[-1])
    expected = FraudPredictor.load(trained["artifacts"]).predict_proba(rows)
    assert np.allclose(got, expected, atol=1e-9)


# --------------------------------------------------------------------------------------------
# Evaluation helpers
# --------------------------------------------------------------------------------------------
def test_compute_metrics_values():
    y = np.array([0, 0, 0, 0, 1, 1])
    p = np.array([0.1, 0.2, 0.6, 0.3, 0.7, 0.4])
    m = ev.compute_metrics(y, p, 0.5)
    assert m["confusion_matrix"] == {"tn": 3, "fp": 1, "fn": 1, "tp": 1}
    assert m["precision"] == pytest.approx(0.5) and m["recall"] == pytest.approx(0.5)
    assert m["false_positive_rate"] == pytest.approx(0.25)
    assert m["accuracy"] == pytest.approx(4 / 6, abs=1e-6)
    assert 0 <= m["pr_auc"] <= 1 and 0 <= m["roc_auc"] <= 1
    single = ev.compute_metrics(np.zeros(4), np.array([0.1, 0.2, 0.3, 0.4]), 0.5)
    assert single["roc_auc"] is None and single["pr_auc"] is None
    json.dumps(single, allow_nan=False)


def test_downsample_curve_limits_points():
    x = np.linspace(0, 1, 5000)
    y = np.sqrt(x)
    pts = ev.downsample_curve(x, y, 200, names=("fpr", "tpr"))
    assert 2 < len(pts) <= 200
    assert pts[0] == {"fpr": 0.0, "tpr": 0.0} and pts[-1]["fpr"] == 1.0
    assert [q["fpr"] for q in pts] == sorted(q["fpr"] for q in pts)
    assert len(ev.downsample_curve([0, 1], [0, 1], 200)) == 2
    rng = np.random.default_rng(0)
    yt = rng.integers(0, 2, 3000)
    sc = rng.random(3000)
    assert len(ev.roc_points(yt, sc)) <= 200 and len(ev.pr_points(yt, sc)) <= 200


def test_select_threshold_maximises_f2():
    rng = np.random.default_rng(1)
    y = np.r_[np.zeros(500, int), np.ones(30, int)]
    p = np.r_[rng.beta(1, 8, 500), rng.beta(5, 2, 30)]
    t, info = ev.select_threshold(y, p, beta=2.0)
    assert 0 < t < 1 and info["method"].startswith("max F2")
    def f2(th):
        pred = p >= th
        tp = (pred & (y == 1)).sum(); fp = (pred & (y == 0)).sum(); fn = (~pred & (y == 1)).sum()
        return 0.0 if tp == 0 else 5 * tp / (5 * tp + 4 * fn + fp)
    best_grid = max(f2(th) for th in np.unique(p))
    assert f2(t) == pytest.approx(best_grid)
    assert info["fbeta"] == pytest.approx(f2(t), abs=1e-6)
    t1, info1 = ev.select_threshold(np.zeros(10), np.linspace(0, 1, 10))
    assert t1 == 0.5 and "fallback" in info1


# --------------------------------------------------------------------------------------------
# Prediction
# --------------------------------------------------------------------------------------------
@pytest.mark.parametrize("p,t,level", [
    (0.05, 0.42, "LOW"), (0.0999, 0.42, "LOW"), (0.10, 0.42, "MEDIUM"), (0.4199, 0.42, "MEDIUM"),
    (0.42, 0.42, "HIGH"), (0.4201, 0.42, "HIGH"), (0.8999, 0.42, "HIGH"), (0.90, 0.42, "CRITICAL"),
    (1.0, 0.42, "CRITICAL"),
    # threshold below 0.10: small p at/above t is HIGH, not LOW
    (0.05, 0.03, "HIGH"), (0.02, 0.03, "LOW"), (0.0299, 0.03, "LOW"), (0.03, 0.03, "HIGH"),
    # threshold above 0.90: p >= 0.90 but below t is MEDIUM (not fraud)
    (0.92, 0.95, "MEDIUM"), (0.95, 0.95, "CRITICAL"),
])
def test_risk_level_rules(p, t, level):
    assert risk_level(p, t) == level


def test_confidence_rule():
    assert confidence(0.97, True) == pytest.approx(0.97)
    assert confidence(0.2, False) == pytest.approx(0.8)


def test_predictor_on_real_pipeline(trained):
    pred = FraudPredictor.load(trained["artifacts"])
    md = trained["metadata"]
    assert pred.threshold == md["threshold"] and pred.model_name == md["model_name"]
    samples = trained["samples"]
    res = pred.predict(samples[0]["features"])
    assert len(res) == 1
    r = res[0]
    assert set(r) == {"fraud_probability", "prediction", "is_fraud", "risk_level", "confidence", "threshold",
                      "model_name"}
    assert r["is_fraud"] == (r["fraud_probability"] >= r["threshold"])
    assert r["prediction"] == ("FRAUD" if r["is_fraud"] else "LEGITIMATE")
    assert r["risk_level"] == risk_level(r["fraud_probability"], r["threshold"])
    frame = pd.DataFrame([s["features"] for s in samples]).assign(Class=[s["label"] for s in samples])
    many = pred.predict(frame)  # extra 'Class' column in a DataFrame is ignored
    assert len(many) == len(samples)
    caught = sum(m["is_fraud"] for m, s in zip(many, samples) if s["label"] == 1)
    assert caught >= 1


def test_predictor_validates_columns(trained):
    pred = FraudPredictor.load(trained["artifacts"])
    feats = dict(trained["samples"][0]["features"])
    with pytest.raises(ValueError, match="missing"):
        pred.predict({k: v for k, v in feats.items() if k != "V14"})
    with pytest.raises(ValueError, match="unknown"):
        pred.predict({**feats, "Merchant": 1.0})
    with pytest.raises(ValueError, match="finite"):
        pred.predict({**feats, "Amount": float("nan")})
    with pytest.raises(ValueError, match="missing"):
        pred.predict(pd.DataFrame([feats]).drop(columns=["Amount"]))


def test_predictor_load_missing_artifacts(tmp_path):
    with pytest.raises(FileNotFoundError, match="ml.train"):
        FraudPredictor.load(tmp_path)


def test_predict_cli_sample(trained, capsys):
    from ml import predict as pr

    assert pr.main(["--sample", "fraud", "--artifacts-dir", str(trained["artifacts"])]) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["actual_label"] == 1 and out["sample_id"].startswith("test-")
    assert pr.main(["--sample", "legit", "--artifacts-dir", str(trained["artifacts"])]) == 0
    feats = json.dumps(trained["samples"][0]["features"])
    capsys.readouterr()
    assert pr.main(["--json", feats, "--artifacts-dir", str(trained["artifacts"])]) == 0
    assert pr.main(["--json", "{\"Time\": 1}", "--artifacts-dir", str(trained["artifacts"])]) == 2


# --------------------------------------------------------------------------------------------
# Missing data / docs
# --------------------------------------------------------------------------------------------
def test_run_training_missing_csv_gives_guidance(tmp_path):
    missing = tmp_path / "nope" / "creditcard.csv"
    artifacts = tmp_path / "artifacts"
    with pytest.raises(FileNotFoundError) as exc:
        tr.run_training(missing, artifacts, fast=True, cv=False, write_docs=False)
    assert "kaggle.com" in str(exc.value).lower() and str(missing) in str(exc.value)
    assert not artifacts.exists()


def test_train_cli_missing_csv_exits_nonzero(tmp_path, capsys):
    code = tr.main(["--csv", str(tmp_path / "missing.csv"), "--artifacts-dir", str(tmp_path / "a"), "--no-docs"])
    assert code != 0
    out = capsys.readouterr().out
    assert "Dataset not found" in out and "No" in out
    assert not (tmp_path / "a").exists()


def test_refuses_synthetic_counts_for_project_artifacts(trained, monkeypatch):
    """Guard: a CSV whose counts differ from the Kaggle file can't overwrite the project artifacts."""
    def must_not_train(*a, **k):  # belt and braces: never let this test reach the training step
        raise AssertionError("training must not start")

    monkeypatch.setattr(tr, "_train_into", must_not_train)
    before = sorted(p.name for p in tr.ARTIFACTS_DIR.iterdir()) if tr.ARTIFACTS_DIR.exists() else []
    with pytest.raises(ValueError, match="Refusing"):
        tr.run_training(trained["csv"], tr.ARTIFACTS_DIR, fast=True, cv=False, write_docs=False)
    after = sorted(p.name for p in tr.ARTIFACTS_DIR.iterdir()) if tr.ARTIFACTS_DIR.exists() else []
    assert before == after


def test_results_markdown_rendered_from_run(trained, tmp_path):
    md = tr.render_results_md(trained["metrics"], trained["metadata"], artifacts_dir=trained["artifacts"],
                              docs_dir=tmp_path)
    best = next(m for m in trained["metrics"]["models"] if m["key"] == trained["metrics"]["best_model_key"])
    assert best["name"] in md and trained["metadata"]["dataset"]["sha256"] in md
    assert "Limitations" in md and "eval_confusion_matrices.png" in md
    assert f"{best['threshold']:.4f}" in md
