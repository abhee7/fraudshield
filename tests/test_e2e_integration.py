"""End-to-end integration test of FraudShield in the *trained-model* state (QA agent).

Flow (everything inside pytest's ``tmp_path``; nothing touches ``backend/artifacts``, ``backend/data``
or ``docs``):

1. Generate a TEST-ONLY synthetic dataset with the exact Kaggle schema
   (``backend/tests/conftest.make_synthetic_creditcard``) and write it to a temp CSV.
2. Train all four models with the real CLI in a subprocess:
   ``python -m ml.train --csv <tmp> --artifacts-dir <tmp> --no-docs --fast --allow-unexpected-counts``.
3. Load ``model.joblib`` in a fresh isolated interpreter (``python -I``).
4. Boot the FastAPI app with ``create_app`` against those artifacts and a temp SQLite DB, then
   exercise every endpoint: health, samples, predict (real held-out fraud + legit samples from the
   generated ``sample_transactions.json``), simulate, batch CSV upload (with ``Class``) and its limits,
   history search/filter/sort/paginate, feedback with token, dashboard and analytics (compared with
   independent SQL), models/performance (compared with ``metrics.json``), CORS, error envelopes and
   artifact hot-reload.

The synthetic numbers produced here are meaningless as results and are never reported anywhere.
"""
from __future__ import annotations

import io
import json
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from qa_helpers import BACKEND_DIR, DOCS_DIR, make_synthetic_creditcard
from app.config import Settings
from app.main import create_app
from app.utils import risk
from ml.config import EXPECTED_COLUMNS, FEATURE_COLUMNS
from ml.predict import FraudPredictor
from ml.preprocessing import load_dataset, split_data

REVIEW_TOKEN = "e2e-review-token"
MAX_BATCH_ROWS = 400
MAX_UPLOAD_MB = 1
MODEL_KEYS = {"logistic_regression", "decision_tree", "random_forest", "xgboost"}
MODEL_ENTRY_KEYS = {
    "key", "name", "imbalance_strategy", "threshold", "accuracy", "precision", "recall", "f1", "roc_auc",
    "pr_auc", "false_positive_rate", "confusion_matrix", "classification_report", "cv", "roc_curve",
    "pr_curve", "train_seconds",
}
METRICS_TOP_KEYS = {
    "best_model_key", "selection_criterion", "models", "imbalance_experiments", "feature_importance",
    "test_support", "baseline_all_legit_accuracy", "feature_importance_method", "threshold_method",
}
METADATA_KEYS = {
    "model_name", "model_key", "imbalance_strategy", "threshold", "threshold_method", "feature_columns",
    "trained_at", "dataset", "split", "library_versions",
}
EDA_KEYS = {
    "rows", "columns", "fraud", "legit", "fraud_pct", "missing_values", "duplicate_rows", "duplicate_fraud_rows",
    "amount_stats", "amount_histogram", "hourly", "time_series", "class_correlation", "outliers", "generated_at",
}


# ---------------------------------------------------------------------------------------------
# Fixtures: train once per module, one API instance shared by the endpoint tests
# ---------------------------------------------------------------------------------------------
def _project_snapshot() -> dict[str, float]:
    """mtimes of everything that must NOT change (real artifacts dir, data dir, results.md)."""
    snap: dict[str, float] = {}
    for base in (BACKEND_DIR / "artifacts", BACKEND_DIR / "data"):
        for p in base.rglob("*"):
            if p.is_file():
                snap[str(p)] = p.stat().st_mtime
    results = DOCS_DIR / "results.md"
    snap["results.md"] = results.stat().st_mtime if results.exists() else -1.0
    return snap


@pytest.fixture(scope="module")
def trained(tmp_path_factory):
    root = tmp_path_factory.mktemp("e2e")
    before = _project_snapshot()
    df = make_synthetic_creditcard(n_rows=3000, fraud_ratio=0.03, n_duplicates=12, n_fraud_duplicates=2, seed=7)
    csv = root / "synthetic_creditcard.csv"
    df.to_csv(csv, index=False)
    artifacts = root / "artifacts"

    env = {k: v for k, v in os.environ.items() if not k.startswith("FRAUDSHIELD_")}
    t0 = time.perf_counter()
    proc = subprocess.run(
        [sys.executable, "-m", "ml.train", "--csv", str(csv), "--artifacts-dir", str(artifacts),
         "--no-docs", "--fast", "--allow-unexpected-counts", "-q"],
        cwd=str(BACKEND_DIR), env=env, capture_output=True, text=True, timeout=600,
    )
    train_seconds = time.perf_counter() - t0
    assert proc.returncode == 0, f"training CLI failed:\n{proc.stdout[-3000:]}\n{proc.stderr[-3000:]}"

    full = load_dataset(csv)
    X_train, X_test, y_train, y_test = split_data(full)
    yield {
        "root": root,
        "csv": csv,
        "df": full,
        "split": (X_train, X_test, y_train, y_test),
        "artifacts": artifacts,
        "stdout": proc.stdout,
        "train_seconds": train_seconds,
        "metrics": json.loads((artifacts / "metrics.json").read_text(encoding="utf-8")),
        "metadata": json.loads((artifacts / "metadata.json").read_text(encoding="utf-8")),
        "eda": json.loads((artifacts / "eda.json").read_text(encoding="utf-8")),
        "samples": json.loads((artifacts / "sample_transactions.json").read_text(encoding="utf-8")),
        "before": before,
    }
    assert _project_snapshot() == before, "the integration test modified backend/artifacts, backend/data or docs/results.md"


def _settings(root: Path, artifacts: Path, db_name: str = "e2e.db", **overrides) -> Settings:
    values = dict(
        db_path=root / "db" / db_name,
        artifacts_dir=artifacts,
        raw_csv_path=root / "no-such-dataset.csv",
        review_token=REVIEW_TOKEN,
        cors_origins_raw="http://localhost:5173,http://127.0.0.1:5173",
        max_upload_mb=MAX_UPLOAD_MB,
        max_batch_rows=MAX_BATCH_ROWS,
        log_level="WARNING",
    )
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture(scope="module")
def client(trained):
    app = create_app(_settings(trained["root"], trained["artifacts"]))
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def predictor(trained) -> FraudPredictor:
    return FraudPredictor.load(trained["artifacts"])


def sql(client: TestClient, query: str, params: tuple = ()) -> list[tuple]:
    conn = sqlite3.connect(str(client.app.state.settings.db_path))
    try:
        return conn.execute(query, params).fetchall()
    finally:
        conn.close()


def scalar(client: TestClient, query: str, params: tuple = ()):
    return sql(client, query, params)[0][0]


def csv_upload(frame: pd.DataFrame, name: str = "batch.csv", ctype: str = "text/csv") -> dict:
    buf = io.StringIO()
    frame.to_csv(buf, index=False)
    return {"file": (name, buf.getvalue().encode("utf-8"), ctype)}


def assert_clean_error(r, status: int) -> dict:
    assert r.status_code == status, r.text
    body = r.json()
    assert isinstance(body.get("detail"), str) and body["detail"]
    assert set(body) <= {"detail", "errors"}
    text = r.text
    for leak in ("Traceback", 'File "', "site-packages", str(BACKEND_DIR)):
        assert leak not in text, f"error response leaks internals: {leak!r}"
    return body


# ---------------------------------------------------------------------------------------------
# Checklist 1-5: dataset, preprocessing, training, metrics, model loading
# ---------------------------------------------------------------------------------------------
def test_training_cli_trains_all_four_models(trained):
    assert trained["train_seconds"] < 300
    a = trained["artifacts"]
    for name in ("model.joblib", "preprocessor.joblib", "metadata.json", "metrics.json", "eda.json",
                 "sample_transactions.json"):
        assert (a / name).is_file(), name
    for key in MODEL_KEYS:
        assert (a / "models" / f"{key}.joblib").is_file(), key
    assert not list(a.glob(".staging-*")), "staging folder left behind"
    assert {m["key"] for m in trained["metrics"]["models"]} == MODEL_KEYS
    assert trained["metadata"]["training"]["fast"] is True


def test_dataset_load_and_preprocessing_has_no_leakage(trained):
    df = trained["df"]
    X_train, X_test, y_train, y_test = trained["split"]
    assert list(df.columns) == EXPECTED_COLUMNS
    assert list(X_train.columns) == FEATURE_COLUMNS == list(X_test.columns)
    assert set(X_train.index).isdisjoint(X_test.index)
    # exact duplicates were dropped before splitting: no identical row on both sides
    train_rows = set(map(tuple, pd.concat([X_train, y_train], axis=1).to_numpy().tolist()))
    test_rows = set(map(tuple, pd.concat([X_test, y_test], axis=1).to_numpy().tolist()))
    assert train_rows.isdisjoint(test_rows)
    assert len(X_train) + len(X_test) == len(df.drop_duplicates())
    # stratified
    assert abs(y_train.mean() - y_test.mean()) < 0.01
    # the scaler inside the saved pipeline was fitted on the training portion only
    model = FraudPredictor.load(trained["artifacts"]).model
    time_scaler = model.named_steps["preprocess"].named_transformers_["time"]
    assert time_scaler.mean_[0] == pytest.approx(X_train["Time"].mean())
    assert time_scaler.mean_[0] != pytest.approx(pd.concat([X_train, X_test])["Time"].mean())
    # SMOTE / undersampling only live inside the imblearn pipeline (skipped at predict time)
    meta = trained["metadata"]
    assert meta["split"]["test_rows"] == len(X_test) and meta["split"]["train_rows"] == len(X_train)
    assert meta["split"]["duplicates_removed"] == len(df) - len(df.drop_duplicates())


def test_metrics_json_has_all_contract_keys(trained):
    metrics, metadata, eda = trained["metrics"], trained["metadata"], trained["eda"]
    assert METRICS_TOP_KEYS <= set(metrics)
    assert METADATA_KEYS <= set(metadata)
    assert EDA_KEYS <= set(eda)
    support = metrics["test_support"]
    assert support["total"] == support["fraud"] + support["legit"] == len(trained["split"][1])
    assert metrics["baseline_all_legit_accuracy"] == pytest.approx(support["legit"] / support["total"], abs=1e-6)
    for m in metrics["models"]:
        assert MODEL_ENTRY_KEYS <= set(m), m["key"]
        cm = m["confusion_matrix"]
        assert cm["tn"] + cm["fp"] + cm["fn"] + cm["tp"] == support["total"]
        assert cm["tp"] + cm["fn"] == support["fraud"]
        for k in ("accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc", "false_positive_rate"):
            assert m[k] is None or 0.0 <= m[k] <= 1.0, (m["key"], k, m[k])
        assert 0.0 < m["threshold"] < 1.0
        assert 0 < len(m["roc_curve"]) <= 200 and {"fpr", "tpr"} <= set(m["roc_curve"][0])
        assert 0 < len(m["pr_curve"]) <= 200 and {"recall", "precision"} <= set(m["pr_curve"][0])
        assert {"folds", "metric", "mean", "std"} <= set(m["cv"]) and m["cv"]["folds"] == 3
    assert len(metrics["imbalance_experiments"]) == 4 * 3
    assert {e["strategy"] for e in metrics["imbalance_experiments"]} == {"class_weight", "smote", "undersample"}
    assert 0 < len(metrics["feature_importance"]) <= 15
    assert metadata["model_key"] == metrics["best_model_key"]
    assert metadata["feature_columns"] == FEATURE_COLUMNS
    assert "accuracy" not in metrics["selection_criterion"].lower().split("(")[0]
    # eda.json units: fraud_pct is a percentage 0-100
    assert eda["fraud_pct"] == pytest.approx(100 * eda["fraud"] / eda["rows"], abs=1e-3)
    # samples come from the held-out test split
    test_index = set(trained["split"][1].index)
    for s in trained["samples"]:
        assert int(s["sample_id"].split("-")[1]) in test_index
        assert set(s["features"]) == set(FEATURE_COLUMNS) and s["label"] in (0, 1)
    labels = [s["label"] for s in trained["samples"]]
    assert 0 < sum(labels) < len(labels)


def test_saved_model_loads_in_fresh_isolated_process(trained, predictor):
    rows = [s["features"] for s in trained["samples"]]
    payload = trained["root"] / "fresh_rows.json"
    payload.write_text(json.dumps({"columns": FEATURE_COLUMNS, "rows": [[r[c] for c in FEATURE_COLUMNS] for r in rows]}),
                       encoding="utf-8")
    code = (
        "import json, sys, joblib, pandas as pd\n"
        "m = joblib.load(sys.argv[1]); d = json.load(open(sys.argv[2], encoding='utf-8'))\n"
        "X = pd.DataFrame(d['rows'], columns=d['columns'])\n"
        "assert 'ml' not in sys.modules and 'app' not in sys.modules\n"
        "print(json.dumps(m.predict_proba(X)[:, 1].tolist()))\n"
    )
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONSTARTUP")}
    proc = subprocess.run([sys.executable, "-I", "-c", code, str(trained["artifacts"] / "model.joblib"), str(payload)],
                          capture_output=True, text=True, timeout=300, cwd=str(trained["root"]), env=env)
    assert proc.returncode == 0, proc.stderr
    fresh = np.array(json.loads(proc.stdout.strip().splitlines()[-1]))
    assert np.allclose(fresh, predictor.predict_proba(rows), atol=1e-9)


def test_predict_cli_on_trained_artifacts(trained):
    proc = subprocess.run([sys.executable, "-m", "ml.predict", "--sample", "fraud", "--artifacts-dir",
                           str(trained["artifacts"])], cwd=str(BACKEND_DIR), capture_output=True, text=True, timeout=300)
    assert proc.returncode == 0, proc.stderr
    out = json.loads(proc.stdout)
    assert out["actual_label"] == 1 and out["prediction"] in ("FRAUD", "LEGITIMATE")
    assert out["risk_level"] == risk.risk_level(out["fraud_probability"], out["threshold"])


# ---------------------------------------------------------------------------------------------
# Checklist 6-7: API predictions
# ---------------------------------------------------------------------------------------------
def test_health_reports_trained_model(client, trained):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["model_loaded"] is True
    assert h["model_name"] == trained["metadata"]["model_name"]
    assert h["artifacts_available"] is True and all(h["artifacts"].values())
    assert h["dataset_available"] is True  # eda.json present


def test_samples_endpoint_serves_real_held_out_rows(client, trained):
    ids = {s["sample_id"] for s in trained["samples"]}
    for label in (0, 1):
        got = client.get("/api/samples", params={"label": label, "limit": 5}).json()
        assert 0 < len(got) <= 5
        assert all(s["label"] == label and s["sample_id"] in ids for s in got)
    assert client.get("/api/samples", params={"limit": 0}).status_code == 422


def _predict_samples(client, predictor, samples, label):
    results = []
    for s in [x for x in samples if x["label"] == label]:
        r = client.post("/api/predict", json={"features": s["features"], "source": "dataset_sample", "actual_label": label})
        assert r.status_code == 200, r.text
        body = r.json()
        expected = predictor.predict(s["features"])[0]
        assert body["fraud_probability"] == pytest.approx(expected["fraud_probability"], abs=1e-6)
        assert body["prediction"] == expected["prediction"]
        assert body["risk_level"] == risk.risk_level(body["fraud_probability"], body["threshold"])
        assert body["is_fraud"] is (body["prediction"] == "FRAUD")
        assert body["confidence"] == pytest.approx(risk.confidence(body["fraud_probability"], body["threshold"]), abs=1e-6)
        assert body["actual_label"] == label and body["source"] == "dataset_sample"
        stored = json.loads(scalar(client, "SELECT features_json FROM transactions WHERE id = ?", (body["id"],)))
        assert stored == pytest.approx(s["features"])
        results.append(body)
    return results


def test_predict_real_fraud_sample(client, predictor, trained):
    results = _predict_samples(client, predictor, trained["samples"], 1)
    flagged = [r for r in results if r["prediction"] == "FRAUD"]
    assert flagged, "no held-out fraud sample was flagged"
    assert len(flagged) / len(results) >= 0.5  # synthetic fixture is separable; real recall is reported elsewhere
    assert all(r["risk_level"] in ("HIGH", "CRITICAL") for r in flagged)
    assert all(r["threshold"] == pytest.approx(trained["metadata"]["threshold"]) for r in results)


def test_predict_real_legitimate_sample(client, predictor, trained):
    results = _predict_samples(client, predictor, trained["samples"], 0)
    legit = [r for r in results if r["prediction"] == "LEGITIMATE"]
    assert len(legit) / len(results) >= 0.9
    assert all(r["risk_level"] in ("LOW", "MEDIUM") for r in legit)


def test_predict_manual_reference_and_validation(client, trained):
    feats = trained["samples"][0]["features"]
    r = client.post("/api/predict", json={"features": feats, "reference": "E2E-REF-1"})
    assert r.status_code == 200 and r.json()["transaction_reference"] == "E2E-REF-1"
    assert r.json()["source"] == "manual" and r.json()["actual_label"] is None
    assert_clean_error(client.post("/api/predict", json={"features": feats, "reference": "E2E-REF-1"}), 409)
    missing = {k: v for k, v in feats.items() if k != "V7"}
    assert_clean_error(client.post("/api/predict", json={"features": missing}), 422)
    assert_clean_error(client.post("/api/predict", json={"features": {**feats, "Amount": -1}}), 422)
    assert_clean_error(client.post("/api/predict", json={"features": {**feats, "V1": "1.0"}}), 422)
    assert_clean_error(client.post("/api/predict", json={"features": {**feats, "Card": 1}}), 422)
    assert_clean_error(client.post("/api/predict", json={"features": feats, "actual_label": 1}), 422)
    bad = client.post("/api/predict", content=b'{"features": {"V1": NaN}}', headers={"content-type": "application/json"})
    assert_clean_error(bad, 422)


# ---------------------------------------------------------------------------------------------
# Simulation + batch (checklist 8)
# ---------------------------------------------------------------------------------------------
def test_simulate_replays_real_samples(client, trained):
    before = scalar(client, "SELECT COUNT(*) FROM transactions WHERE source = 'simulated'")
    r = client.post("/api/simulate", json={"count": 20, "fraud_ratio": 0.5, "seed": 11})
    assert r.status_code == 200, r.text
    items = r.json()
    assert len(items) == 20 and all(i["source"] == "simulated" for i in items)
    assert sum(i["actual_label"] for i in items) == 10
    assert scalar(client, "SELECT COUNT(*) FROM transactions WHERE source = 'simulated'") == before + 20
    sample_vectors = {tuple(round(s["features"][c], 9) for c in FEATURE_COLUMNS) for s in trained["samples"]}
    for i in items:
        feats = json.loads(scalar(client, "SELECT features_json FROM transactions WHERE id = ?", (i["id"],)))
        assert tuple(round(feats[c], 9) for c in FEATURE_COLUMNS) in sample_vectors, "simulated features not from samples"
    for body in ({"count": 0, "fraud_ratio": 0.5}, {"count": 51, "fraud_ratio": 0.5}, {"count": 5, "fraud_ratio": 1.5}):
        assert_clean_error(client.post("/api/simulate", json=body), 422)


def test_batch_upload_with_class_evaluation(client, trained, predictor):
    _, X_test, _, y_test = trained["split"]
    frame = pd.concat([X_test, y_test], axis=1).head(250)
    frame = pd.concat([frame, pd.concat([X_test, y_test], axis=1)[y_test == 1]]).drop_duplicates()
    r = client.post("/api/transactions/batch", files=csv_upload(frame))
    assert r.status_code == 200, r.text
    res = r.json()
    n = len(frame)
    assert res["total_rows"] == n == len(res["items"]) and res["items_truncated"] is False
    assert res["fraud_count"] + res["legit_count"] == n
    expected = predictor.predict(frame[FEATURE_COLUMNS])
    assert [i["prediction"] for i in res["items"]] == [e["prediction"] for e in expected]
    assert res["fraud_count"] == sum(e["is_fraud"] for e in expected)
    ev = res["evaluation"]
    y = frame["Class"].to_numpy().astype(bool)
    yhat = np.array([e["is_fraud"] for e in expected])
    cm = {"tp": int((y & yhat).sum()), "tn": int((~y & ~yhat).sum()), "fp": int((~y & yhat).sum()),
          "fn": int((y & ~yhat).sum())}
    assert ev["confusion_matrix"] == cm
    assert ev["support"] == {"fraud": int(y.sum()), "legitimate": int((~y).sum())}
    assert ev["recall"] == pytest.approx(cm["tp"] / (cm["tp"] + cm["fn"]), abs=1e-6)
    assert ev["accuracy"] == pytest.approx((cm["tp"] + cm["tn"]) / n, abs=1e-6)
    stored = sql(client, "SELECT COUNT(*), SUM(actual_label), MIN(source), MAX(source) FROM transactions WHERE batch_id = ?",
                 (res["batch_id"],))[0]
    assert stored == (n, int(y.sum()), "batch", "batch")
    page = client.get("/api/transactions", params={"search": res["batch_id"], "page_size": 100}).json()
    assert page["total"] == n

    # batch without Class -> no evaluation, Windows browsers' content type accepted
    r2 = client.post("/api/transactions/batch",
                     files=csv_upload(X_test.head(5), ctype="application/vnd.ms-excel"))
    assert r2.status_code == 200 and r2.json()["evaluation"] is None


def test_batch_upload_limits_and_validation(client, trained):
    _, X_test, _, y_test = trained["split"]
    base = pd.concat([X_test, y_test], axis=1).head(3).reset_index(drop=True)
    count_before = scalar(client, "SELECT COUNT(*) FROM transactions")

    too_many = pd.concat([base] * (MAX_BATCH_ROWS // 3 + 2), ignore_index=True)
    assert "limit is 400 rows" in assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(too_many)), 413)["detail"]
    big = b"Time," + b"x" * (MAX_UPLOAD_MB * 1024 * 1024 + 10)
    assert_clean_error(client.post("/api/transactions/batch", files={"file": ("big.csv", big, "text/csv")}), 413)
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(base, name="data.xlsx")), 415)
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(base, ctype="application/pdf")), 415)
    assert_clean_error(client.post("/api/transactions/batch", content=b"Time,V1\n1,2", headers={"content-type": "text/csv"}), 415)

    nan = base.copy().astype(object)
    nan.loc[1, "V3"] = "NaN"
    assert "V3" in assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(nan)), 422)["detail"]
    formula = base.copy().astype(object)
    formula.loc[0, "V1"] = "=cmd|' /C calc'!A0"
    formula.loc[2, "Amount"] = "@SUM(1+1)"
    detail = assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(formula)), 422)["detail"]
    assert "V1" in detail and "Amount" in detail and "cmd" not in detail  # input values are never echoed
    inf = base.copy().astype(object)
    inf.loc[0, "V2"] = "inf"
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(inf)), 422)
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(base.drop(columns=["V5"]))), 422)
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(base.assign(Class=2))), 422)
    assert_clean_error(client.post("/api/transactions/batch", files=csv_upload(base.assign(Amount=-5))), 422)
    assert_clean_error(client.post("/api/transactions/batch", files={"file": ("e.csv", b"", "text/csv")}), 422)
    assert_clean_error(client.post("/api/transactions/batch", files={"file": ("h.csv", ",".join(EXPECTED_COLUMNS).encode(), "text/csv")}), 422)
    assert_clean_error(client.post("/api/transactions/batch", files={"file": ("b.csv", b"\xff\xfe\x00bad", "text/csv")}), 422)
    assert_clean_error(client.post("/api/transactions/batch", files={"other": ("b.csv", b"a,b", "text/csv")}), 422)
    assert scalar(client, "SELECT COUNT(*) FROM transactions") == count_before, "rejected uploads must store nothing"


# ---------------------------------------------------------------------------------------------
# History (checklist 9)
# ---------------------------------------------------------------------------------------------
def test_history_search_filter_sort_paginate(client):
    total = scalar(client, "SELECT COUNT(*) FROM transactions")
    assert total > 50
    page1 = client.get("/api/transactions", params={"page_size": 20}).json()
    assert page1["total"] == total and page1["pages"] == math.ceil(total / 20) and len(page1["items"]) == 20
    keys = [(i["created_at"], i["id"]) for i in page1["items"]]
    assert keys == sorted(keys, reverse=True)
    page2 = client.get("/api/transactions", params={"page_size": 20, "page": 2}).json()
    assert {i["id"] for i in page1["items"]}.isdisjoint({i["id"] for i in page2["items"]})
    last = client.get("/api/transactions", params={"page_size": 20, "page": page1["pages"] + 1}).json()
    assert last["items"] == [] and last["total"] == total

    for params, where, args in [
        ({"prediction": "FRAUD"}, "prediction = ?", ("FRAUD",)),
        ({"prediction": "LEGITIMATE"}, "prediction = ?", ("LEGITIMATE",)),
        ({"risk_level": "LOW"}, "risk_level = ?", ("LOW",)),
        ({"risk_level": "CRITICAL"}, "risk_level = ?", ("CRITICAL",)),
        ({"source": "batch"}, "source = ?", ("batch",)),
        ({"source": "dataset_sample", "prediction": "FRAUD"}, "source = ? AND prediction = ?", ("dataset_sample", "FRAUD")),
        ({"review_status": "PENDING"}, "review_status = ?", ("PENDING",)),
    ]:
        got = client.get("/api/transactions", params={**params, "page_size": 100}).json()
        assert got["total"] == scalar(client, f"SELECT COUNT(*) FROM transactions WHERE {where}", args), params
        for item in got["items"]:
            for k, v in params.items():
                assert item[k] == v

    for sort_by in ("fraud_probability", "transaction_amount", "id", "created_at"):
        for order in ("asc", "desc"):
            items = client.get("/api/transactions", params={"sort_by": sort_by, "sort_order": order, "page_size": 100}).json()["items"]
            vals = [i[sort_by] for i in items]
            assert vals == sorted(vals, reverse=(order == "desc")), (sort_by, order)

    any_row = page1["items"][3]
    by_id = client.get("/api/transactions", params={"search": f"#{any_row['id']}"}).json()
    assert any_row["id"] in {i["id"] for i in by_id["items"]}
    by_ref = client.get("/api/transactions", params={"search": any_row["transaction_reference"]}).json()
    assert by_ref["total"] == 1 and by_ref["items"][0]["id"] == any_row["id"]
    today = time.strftime("%Y-%m-%d", time.gmtime())
    assert client.get("/api/transactions", params={"date_from": today, "date_to": today}).json()["total"] == total
    assert client.get("/api/transactions", params={"date_to": "2000-01-01"}).json()["total"] == 0

    # whitelist / injection
    injection = client.get("/api/transactions", params={"search": "x' OR 1=1; DROP TABLE transactions; --"})
    assert injection.status_code == 200 and injection.json()["total"] == 0
    assert client.get("/api/transactions", params={"search": "%"}).json()["total"] == 0  # LIKE wildcard escaped
    assert scalar(client, "SELECT COUNT(*) FROM transactions") == total
    assert_clean_error(client.get("/api/transactions", params={"sort_by": "features_json"}), 422)
    assert_clean_error(client.get("/api/transactions", params={"sort_by": "id; DROP TABLE transactions"}), 422)
    assert_clean_error(client.get("/api/transactions", params={"sort_order": "sideways"}), 422)
    assert_clean_error(client.get("/api/transactions", params={"risk_level": "EXTREME"}), 422)
    assert_clean_error(client.get("/api/transactions", params={"page_size": 101}), 422)
    assert_clean_error(client.get("/api/transactions", params={"date_from": "2026-12-02", "date_to": "2026-12-01"}), 400)

    detail = client.get(f"/api/transactions/{any_row['id']}").json()
    assert set(detail["features"]) == set(FEATURE_COLUMNS) and detail["review_status"] == "PENDING"
    assert_clean_error(client.get("/api/transactions/999999999"), 404)
    assert_clean_error(client.get("/api/transactions/0"), 422)


def test_feedback_review_flow(client):
    tx = client.get("/api/transactions", params={"source": "manual", "page_size": 1}).json()["items"][0]
    url = f"/api/transactions/{tx['id']}/feedback"
    body = {"review_status": "CONFIRMED_FRAUD", "note": "checked by e2e"}
    assert_clean_error(client.post(url, json=body), 401)
    assert_clean_error(client.post(url, json=body, headers={"X-Review-Token": "wrong"}), 401)
    assert_clean_error(client.post(url, json={**body, "note": "x" * 501}, headers={"X-Review-Token": REVIEW_TOKEN}), 422)
    assert_clean_error(client.post(url, json={"review_status": "PENDING"}, headers={"X-Review-Token": REVIEW_TOKEN}), 422)
    assert_clean_error(client.post("/api/transactions/999999999/feedback", json=body, headers={"X-Review-Token": REVIEW_TOKEN}), 404)
    r = client.post(url, json=body, headers={"X-Review-Token": REVIEW_TOKEN})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["review_status"] == "CONFIRMED_FRAUD" and out["review_note"] == "checked by e2e" and out["reviewed_at"]
    assert sql(client, "SELECT review_status, review_note FROM transactions WHERE id = ?", (tx["id"],))[0] == (
        "CONFIRMED_FRAUD", "checked by e2e")
    assert client.get("/api/transactions", params={"review_status": "CONFIRMED_FRAUD"}).json()["total"] == 1


# ---------------------------------------------------------------------------------------------
# Dashboard + analytics vs independent SQL (checklist 10)
# ---------------------------------------------------------------------------------------------
def test_dashboard_matches_database(client, trained):
    stats = client.get("/api/dashboard/stats").json()
    live = stats["live"]
    total, fraud, legit = sql(client, "SELECT COUNT(*), SUM(prediction='FRAUD'), SUM(prediction='LEGITIMATE') FROM transactions")[0]
    assert (live["total_analysed"], live["fraud_detected"], live["legitimate"]) == (total, fraud, legit)
    assert live["fraud_pct"] == pytest.approx(100.0 * fraud / total, abs=1e-3)  # percentage 0-100

    truth_rows = sql(client, "SELECT actual_label, review_status, prediction FROM transactions")
    labelled = caught = actual_fraud = 0
    for label, review, pred in truth_rows:
        truth = label if label is not None else {"CONFIRMED_FRAUD": 1, "CONFIRMED_LEGITIMATE": 0}.get(review)
        if truth is None:
            continue
        labelled += 1
        actual_fraud += truth == 1
        caught += truth == 1 and pred == "FRAUD"
    assert live["labelled_count"] == labelled
    assert live["detection_rate"] == pytest.approx(caught / actual_fraud, abs=1e-6)  # ratio 0-1

    recent = sql(client, "SELECT id FROM transactions WHERE prediction='FRAUD' ORDER BY created_at DESC, id DESC LIMIT 5")
    assert [r["id"] for r in live["recent_suspicious"]] == [r[0] for r in recent]
    assert len(live["activity"]) == 14
    assert sum(d["fraud"] for d in live["activity"]) == fraud
    assert sum(d["legitimate"] for d in live["activity"]) == legit

    eda = trained["eda"]
    assert stats["dataset"] == {"rows": eda["rows"], "fraud": eda["fraud"], "legit": eda["legit"], "fraud_pct": eda["fraud_pct"]}
    best = next(m for m in trained["metrics"]["models"] if m["key"] == trained["metrics"]["best_model_key"])
    for k in ("recall", "precision", "f1", "roc_auc", "pr_auc"):
        assert stats["model"][k] == pytest.approx(best[k])
    assert stats["model"]["key"] == best["key"] and stats["model"]["threshold"] == pytest.approx(trained["metadata"]["threshold"])


def test_analytics_matches_database(client, trained):
    a = client.get("/api/analytics").json()
    live = a["live"]
    assert live["total"] == scalar(client, "SELECT COUNT(*) FROM transactions")
    for field, column, keys in [
        ("prediction_counts", "prediction", ("FRAUD", "LEGITIMATE")),
        ("risk_distribution", "risk_level", ("LOW", "MEDIUM", "HIGH", "CRITICAL")),
        ("source_counts", "source", ("manual", "dataset_sample", "simulated", "batch")),
        ("review_counts", "review_status", ("PENDING", "CONFIRMED_FRAUD", "CONFIRMED_LEGITIMATE")),
    ]:
        expected = {k: 0 for k in keys}
        expected.update(dict(sql(client, f"SELECT {column}, COUNT(*) FROM transactions GROUP BY {column}")))
        assert live[field] == expected, field
    assert len(live["daily"]) == 30
    assert sum(d["fraud"] + d["legitimate"] for d in live["daily"]) == live["total"]
    assert sum(b["fraud"] + b["legitimate"] for b in live["amount_buckets"]) == live["total"]
    big = scalar(client, "SELECT COUNT(*) FROM transactions WHERE transaction_amount >= 5000")
    assert sum(b["fraud"] + b["legitimate"] for b in live["amount_buckets"] if b["bucket"] == "5000+") == big
    assert a["dataset"] == trained["eda"]
    best = next(m for m in trained["metrics"]["models"] if m["key"] == trained["metrics"]["best_model_key"])
    assert a["model"]["confusion_matrix"] == best["confusion_matrix"]
    assert [r["key"] for r in a["model"]["precision_recall"]] == [m["key"] for m in trained["metrics"]["models"]]
    assert_clean_error(client.get("/api/analytics", params={"days": 0}), 422)


def test_models_performance_passes_metrics_through(client, trained):
    perf = client.get("/api/models/performance").json()
    metrics, metadata = trained["metrics"], trained["metadata"]
    assert perf["available"] is True and perf["model_loaded"] is True
    for key in METRICS_TOP_KEYS:
        assert perf[key] == metrics[key], key
    assert perf["threshold"] == pytest.approx(metadata["threshold"])
    assert perf["metadata"] == metadata
    rows = sql(client, "SELECT model_key, is_best, recall FROM model_metrics ORDER BY id")
    assert {r[0] for r in rows} == MODEL_KEYS
    assert [r[0] for r in rows if r[1]] == [metrics["best_model_key"]]
    for key, _, recall in rows:
        assert recall == pytest.approx(next(m["recall"] for m in metrics["models"] if m["key"] == key))


# ---------------------------------------------------------------------------------------------
# Security spot-checks (CORS, generic 500)
# ---------------------------------------------------------------------------------------------
def test_cors_only_allows_configured_origins(client):
    ok = client.options("/api/predict", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
                                                 "Access-Control-Request-Headers": "content-type"})
    assert ok.status_code == 200 and ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    evil = client.options("/api/predict", headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in evil.headers
    simple = client.get("/api/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in simple.headers
    assert simple.headers.get("x-content-type-options") == "nosniff"


def test_unhandled_errors_do_not_leak_details(trained, monkeypatch):
    from app.services import stats_service

    def boom(*_a, **_k):
        raise RuntimeError(f"secret internal path {BACKEND_DIR}")

    app = create_app(_settings(trained["root"], trained["artifacts"], db_name="err.db"))
    with TestClient(app, raise_server_exceptions=False) as c:
        monkeypatch.setattr(stats_service, "performance", boom)
        r = c.get("/api/models/performance")
        assert r.json() == {"detail": "Internal server error"}
        assert_clean_error(r, 500)
        assert_clean_error(c.get("/api/does-not-exist"), 404)
        assert_clean_error(c.post("/api/health"), 405)


# ---------------------------------------------------------------------------------------------
# Hot reload of artifacts (no restart)
# ---------------------------------------------------------------------------------------------
def test_artifact_hot_reload_without_restart(trained):
    root = trained["root"]
    live_dir = root / "hot_artifacts"
    live_dir.mkdir()
    feats = next(s for s in trained["samples"] if s["label"] == 1)["features"]
    app = create_app(_settings(root, live_dir, db_name="hot.db"))
    with TestClient(app) as c:
        assert c.get("/api/health").json()["model_loaded"] is False
        assert_clean_error(c.post("/api/predict", json={"features": feats}), 503)
        assert_clean_error(c.post("/api/simulate", json={"count": 2, "fraud_ratio": 0.5}), 503)
        perf = c.get("/api/models/performance").json()
        assert perf["available"] is False and "ml.train" in perf["message"]
        assert c.get("/api/dashboard/stats").json()["model"] is None
        assert scalar(c, "SELECT COUNT(*) FROM model_metrics") == 0

        # "training finishes": artifacts appear -> picked up on the next request
        for item in trained["artifacts"].iterdir():
            if item.is_file():
                shutil.copy2(item, live_dir / item.name)
        h = c.get("/api/health").json()
        assert h["model_loaded"] is True and h["model_name"] == trained["metadata"]["model_name"]
        assert c.post("/api/predict", json={"features": feats}).status_code == 200
        assert scalar(c, "SELECT COUNT(*) FROM model_metrics") == 4

        # "retraining" changes metadata.json (threshold + name) -> new values without restart
        meta = dict(trained["metadata"], threshold=0.987654, model_name="Hot Reloaded Model")
        (live_dir / "metadata.json").write_text(json.dumps(meta), encoding="utf-8")
        r = c.post("/api/predict", json={"features": feats}).json()
        assert r["threshold"] == pytest.approx(0.987654) and r["model_name"] == "Hot Reloaded Model"
        assert r["risk_level"] == risk.risk_level(r["fraud_probability"], 0.987654)

        assert_clean_error(c.post("/api/admin/reload"), 401)
        forced = c.post("/api/admin/reload", headers={"X-Review-Token": REVIEW_TOKEN}).json()
        assert forced["model_loaded"] is True and forced["threshold"] == pytest.approx(0.987654)

        # corrupt metadata -> API stays up in 503 mode with a generic message
        (live_dir / "metadata.json").write_text(json.dumps(dict(meta, threshold=1.5)), encoding="utf-8")
        body = assert_clean_error(c.post("/api/predict", json={"features": feats}), 503)
        assert "could not be loaded" in body["detail"]

        # artifacts removed -> model unloaded
        (live_dir / "model.joblib").unlink()
        assert c.get("/api/health").json()["model_loaded"] is False
