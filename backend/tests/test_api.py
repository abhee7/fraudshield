"""API tests (Backend agent).

Every test runs against a temporary SQLite DB and a temporary artifacts directory. The model
used here is a TEST-ONLY sklearn Pipeline fitted on random numbers in ``tmp_path`` (never
written to ``backend/artifacts``). In that toy model, feature V14 drives the outcome: strongly
negative V14 -> FRAUD, strongly positive V14 -> LEGITIMATE.
"""
from __future__ import annotations

import io
import json
import sqlite3
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.config import Settings
from app.main import create_app
from app.services.model_service import NOT_TRAINED_MESSAGE
from app.utils import risk
from ml.config import FEATURE_COLUMNS

REVIEW_TOKEN = "test-review-token"
THRESHOLD = 0.5


# ---------------------------------------------------------------------------------------------
# Test-only artifact builders (tmp_path only)
# ---------------------------------------------------------------------------------------------
def _features(v14: float, amount: float = 10.0, time: float = 100.0) -> dict[str, float]:
    feats = {c: 0.0 for c in FEATURE_COLUMNS}
    feats.update(Time=time, Amount=amount, V14=v14)
    return feats


FRAUD_FEATURES = _features(-10.0, amount=250.0)
LEGIT_FEATURES = _features(10.0, amount=20.0)


def write_artifacts(directory: Path, *, threshold: float = THRESHOLD) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(0)
    n = 600
    frame = pd.DataFrame(rng.normal(size=(n, len(FEATURE_COLUMNS))), columns=FEATURE_COLUMNS)
    frame["Time"] = rng.uniform(0, 172_800, n)
    frame["Amount"] = rng.uniform(0, 500, n)
    y = (frame["V14"] < -0.5).astype(int)
    model = Pipeline([("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=1000))]).fit(frame, y)
    joblib.dump(model, directory / "model.joblib")
    joblib.dump(StandardScaler().fit(frame[["Time", "Amount"]]), directory / "preprocessor.joblib")

    (directory / "metadata.json").write_text(json.dumps({
        "model_name": "Test Logistic", "model_key": "test_lr", "imbalance_strategy": "none",
        "threshold": threshold, "threshold_method": "fixed (test)", "feature_columns": FEATURE_COLUMNS,
        "trained_at": "2026-12-01T00:00:00Z",
    }), encoding="utf-8")
    (directory / "metrics.json").write_text(json.dumps({
        "best_model_key": "test_lr",
        "selection_criterion": "test fixture",
        "models": [
            {"key": "test_lr", "name": "Test Logistic", "threshold": threshold, "accuracy": 0.99,
             "precision": 0.8, "recall": 0.7, "f1": 0.75, "roc_auc": 0.95, "pr_auc": 0.72,
             "confusion_matrix": {"tn": 90, "fp": 2, "fn": 3, "tp": 5}},
            {"key": "other", "name": "Other Model", "threshold": 0.5, "accuracy": 0.98,
             "precision": 0.6, "recall": 0.65, "f1": 0.62, "roc_auc": 0.9, "pr_auc": 0.6,
             "confusion_matrix": {"tn": 88, "fp": 4, "fn": 3, "tp": 5}},
        ],
        "imbalance_experiments": [{"model_key": "test_lr", "strategy": "none", "precision": 0.8,
                                   "recall": 0.7, "f1": 0.75, "pr_auc": 0.72, "roc_auc": 0.95}],
        "feature_importance": [{"feature": "V14", "importance": 1.0}],
    }), encoding="utf-8")
    (directory / "eda.json").write_text(json.dumps({
        "rows": 100, "columns": 31, "fraud": 8, "legit": 92, "fraud_pct": 8.0, "missing_values": 0,
    }), encoding="utf-8")
    samples = [{"sample_id": f"test-{i:03d}", "label": 1, "features": _features(-8.0 - i, amount=50.0 + i)}
               for i in range(5)]
    samples += [{"sample_id": f"test-{100 + i:03d}", "label": 0, "features": _features(8.0 + i, amount=5.0 + i)}
                for i in range(5)]
    (directory / "sample_transactions.json").write_text(json.dumps(samples), encoding="utf-8")


def make_settings(tmp_path: Path, artifacts_dir: Path, **overrides) -> Settings:
    values = dict(
        db_path=tmp_path / "db" / "test.db",
        artifacts_dir=artifacts_dir,
        raw_csv_path=tmp_path / "no-such-dataset.csv",
        review_token=REVIEW_TOKEN,
        cors_origins_raw="http://localhost:5173",
        max_upload_mb=1,
        max_batch_rows=100,
        log_level="WARNING",
    )
    values.update(overrides)
    return Settings(_env_file=None, **values)


def db_rows(client: TestClient, sql: str, params: tuple = ()) -> list[tuple]:
    path = client.app.state.settings.db_path
    conn = sqlite3.connect(str(path))
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


@pytest.fixture
def artifacts_dir(tmp_path: Path) -> Path:
    d = tmp_path / "artifacts"
    write_artifacts(d)
    return d


@pytest.fixture
def client(tmp_path: Path, artifacts_dir: Path):
    with TestClient(create_app(make_settings(tmp_path, artifacts_dir))) as c:
        yield c


@pytest.fixture
def empty_client(tmp_path: Path):
    d = tmp_path / "empty-artifacts"
    d.mkdir()
    with TestClient(create_app(make_settings(tmp_path, d))) as c:
        yield c


def predict(client: TestClient, features: dict, **extra) -> dict:
    r = client.post("/api/predict", json={"features": features, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def csv_bytes(frame: pd.DataFrame) -> bytes:
    return frame.to_csv(index=False).encode("utf-8")


def batch_frame(n_fraud: int, n_legit: int, with_class: bool = False) -> pd.DataFrame:
    rows = [FRAUD_FEATURES] * n_fraud + [LEGIT_FEATURES] * n_legit
    frame = pd.DataFrame(rows, columns=FEATURE_COLUMNS)
    if with_class:
        frame["Class"] = [1] * n_fraud + [0] * n_legit
    return frame


# ---------------------------------------------------------------------------------------------
# Risk rules (architecture section 5)
# ---------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "p,t,level,label",
    [
        (0.05, 0.5, "LOW", "LEGITIMATE"),
        (0.10, 0.5, "MEDIUM", "LEGITIMATE"),
        (0.49, 0.5, "MEDIUM", "LEGITIMATE"),
        (0.50, 0.5, "HIGH", "FRAUD"),
        (0.89, 0.5, "HIGH", "FRAUD"),
        (0.90, 0.5, "CRITICAL", "FRAUD"),
        (0.07, 0.05, "HIGH", "FRAUD"),     # t < 0.10
        (0.92, 0.95, "MEDIUM", "LEGITIMATE"),  # t > 0.90
    ],
)
def test_api_risk_rules(p, t, level, label):
    assert risk.risk_level(p, t) == level
    assert risk.prediction_label(p, t) == label
    expected_conf = p if label == "FRAUD" else 1 - p
    assert risk.confidence(p, t) == pytest.approx(expected_conf)


# ---------------------------------------------------------------------------------------------
# No artifacts: API starts, 503 on scoring, nulls on stats
# ---------------------------------------------------------------------------------------------
def test_api_health_without_artifacts(empty_client):
    body = empty_client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is False
    assert body["model_name"] is None
    assert body["artifacts_available"] is False
    assert body["dataset_available"] is False
    assert body["version"] == "1.0.0"


def test_api_scoring_returns_503_without_model(empty_client):
    r = empty_client.post("/api/predict", json={"features": LEGIT_FEATURES})
    assert r.status_code == 503
    assert r.json() == {"detail": NOT_TRAINED_MESSAGE}
    r = empty_client.post("/api/simulate", json={"count": 2, "fraud_ratio": 0.5})
    assert r.status_code == 503
    r = empty_client.post("/api/transactions/batch", files={"file": ("b.csv", csv_bytes(batch_frame(1, 1)), "text/csv")})
    assert r.status_code == 503
    assert r.json()["detail"] == NOT_TRAINED_MESSAGE
    assert empty_client.get("/api/samples").status_code == 503


def test_api_stats_without_artifacts(empty_client):
    stats = empty_client.get("/api/dashboard/stats").json()
    assert stats["dataset"] is None and stats["model"] is None
    live = stats["live"]
    assert live["total_analysed"] == 0 and live["detection_rate"] is None and live["labelled_count"] == 0
    assert len(live["activity"]) == 14
    analytics = empty_client.get("/api/analytics").json()
    assert analytics["dataset"] is None and analytics["model"] is None
    assert analytics["live"]["total"] == 0
    perf = empty_client.get("/api/models/performance").json()
    assert perf["available"] is False and perf["message"] == NOT_TRAINED_MESSAGE


def test_api_hot_reload_after_training(tmp_path):
    d = tmp_path / "late-artifacts"
    d.mkdir()
    with TestClient(create_app(make_settings(tmp_path, d))) as c:
        assert c.post("/api/predict", json={"features": LEGIT_FEATURES}).status_code == 503
        write_artifacts(d)  # "training finished"
        assert c.get("/api/health").json()["model_loaded"] is True
        assert c.post("/api/predict", json={"features": LEGIT_FEATURES}).status_code == 200
        assert c.get("/api/models/performance").json()["available"] is True
        assert db_rows(c, "SELECT COUNT(*) FROM model_metrics")[0][0] == 2


def test_api_admin_reload_requires_token(tmp_path, artifacts_dir):
    with TestClient(create_app(make_settings(tmp_path, artifacts_dir))) as c:
        assert c.post("/api/admin/reload").status_code == 401
        r = c.post("/api/admin/reload", headers={"X-Review-Token": REVIEW_TOKEN})
        assert r.status_code == 200 and r.json()["model_loaded"] is True
    with TestClient(create_app(make_settings(tmp_path, artifacts_dir, review_token=None))) as c:
        assert c.post("/api/admin/reload", headers={"X-Review-Token": "x"}).status_code == 403


# ---------------------------------------------------------------------------------------------
# Prediction
# ---------------------------------------------------------------------------------------------
def test_api_health_with_artifacts(client):
    body = client.get("/api/health").json()
    assert body["model_loaded"] is True
    assert body["model_name"] == "Test Logistic"
    assert body["artifacts_available"] is True
    assert body["dataset_available"] is True  # eda.json present


def test_api_predict_fraud(client):
    res = predict(client, FRAUD_FEATURES)
    assert res["prediction"] == "FRAUD" and res["is_fraud"] is True
    assert res["risk_level"] == "CRITICAL"
    assert res["fraud_probability"] >= 0.9
    assert res["confidence"] == pytest.approx(res["fraud_probability"])
    assert res["threshold"] == THRESHOLD
    assert res["model_name"] == "Test Logistic"
    assert res["transaction_amount"] == 250.0
    assert res["source"] == "manual" and res["actual_label"] is None
    assert res["transaction_reference"].startswith("TXN-") and len(res["transaction_reference"]) == 19


def test_api_predict_legitimate(client):
    res = predict(client, LEGIT_FEATURES)
    assert res["prediction"] == "LEGITIMATE" and res["is_fraud"] is False
    assert res["risk_level"] == "LOW"
    assert res["confidence"] == pytest.approx(1 - res["fraud_probability"])


def test_api_predict_dataset_sample_and_reference(client):
    res = predict(client, FRAUD_FEATURES, source="dataset_sample", actual_label=1, reference="CLIENT-REF-1")
    assert res["source"] == "dataset_sample" and res["actual_label"] == 1
    assert res["transaction_reference"] == "CLIENT-REF-1"
    dup = client.post("/api/predict", json={"features": FRAUD_FEATURES, "reference": "CLIENT-REF-1"})
    assert dup.status_code == 409


@pytest.mark.parametrize(
    "mutate",
    [
        lambda f: f.pop("V7"),                              # missing key
        lambda f: f.update(V29=1.0),                         # unknown key
        lambda f: f.update(Amount=-1.0),                     # negative amount
        lambda f: f.update(Time=-5.0),                       # negative time
        lambda f: f.update(V3=1000.5),                       # |V| > 1000
        lambda f: f.update(V3="abc"),                        # not a number
    ],
)
def test_api_predict_validation_errors(client, mutate):
    feats = dict(LEGIT_FEATURES)
    mutate(feats)
    r = client.post("/api/predict", json={"features": feats})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)


def test_api_predict_rejects_nan_and_bad_envelope(client):
    raw = json.dumps({"features": LEGIT_FEATURES}).replace('"V2": 0.0', '"V2": NaN')
    r = client.post("/api/predict", content=raw, headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    r = client.post("/api/predict", json={"features": LEGIT_FEATURES, "actual_label": 1})  # label on manual
    assert r.status_code == 422
    r = client.post("/api/predict", json={"features": LEGIT_FEATURES, "unexpected": True})
    assert r.status_code == 422
    assert db_rows(client, "SELECT COUNT(*) FROM transactions")[0][0] == 0


# ---------------------------------------------------------------------------------------------
# Transactions history
# ---------------------------------------------------------------------------------------------
def test_api_transactions_list_filter_sort_search(client):
    created = [predict(client, _features(-10.0, amount=100.0 + i)) for i in range(3)]
    created += [predict(client, _features(10.0, amount=1.0 + i)) for i in range(4)]

    page = client.get("/api/transactions", params={"page": 1, "page_size": 5}).json()
    assert page["total"] == 7 and page["pages"] == 2 and len(page["items"]) == 5
    assert page["items"][0]["features"] is None
    page2 = client.get("/api/transactions", params={"page": 2, "page_size": 5}).json()
    assert len(page2["items"]) == 2

    fraud = client.get("/api/transactions", params={"prediction": "FRAUD"}).json()
    assert fraud["total"] == 3 and all(i["prediction"] == "FRAUD" for i in fraud["items"])
    assert client.get("/api/transactions", params={"risk_level": "LOW"}).json()["total"] == 4
    assert client.get("/api/transactions", params={"source": "batch"}).json()["total"] == 0

    asc = client.get("/api/transactions", params={"sort_by": "transaction_amount", "sort_order": "asc"}).json()
    amounts = [i["transaction_amount"] for i in asc["items"]]
    assert amounts == sorted(amounts) and amounts[0] == 1.0

    ref = created[2]["transaction_reference"]
    found = client.get("/api/transactions", params={"search": ref}).json()
    assert found["total"] == 1 and found["items"][0]["id"] == created[2]["id"]
    by_id = client.get("/api/transactions", params={"search": str(created[4]["id"])}).json()
    assert created[4]["id"] in [i["id"] for i in by_id["items"]]
    assert client.get("/api/transactions", params={"search": "%"}).json()["total"] == 0

    today = created[0]["created_at"][:10]
    assert client.get("/api/transactions", params={"date_from": today, "date_to": today}).json()["total"] == 7
    assert client.get("/api/transactions", params={"date_from": "2000-01-01", "date_to": "2000-01-02"}).json()["total"] == 0
    assert client.get("/api/transactions", params={"date_from": "2001-01-02", "date_to": "2001-01-01"}).status_code == 400

    assert client.get("/api/transactions", params={"sort_by": "features_json"}).status_code == 422
    assert client.get("/api/transactions", params={"sort_order": "sideways"}).status_code == 422
    assert client.get("/api/transactions", params={"page_size": 101}).status_code == 422


def test_api_transaction_detail_and_404(client):
    res = predict(client, FRAUD_FEATURES)
    detail = client.get(f"/api/transactions/{res['id']}").json()
    assert detail["features"] == FRAUD_FEATURES
    assert detail["review_status"] == "PENDING"
    r = client.get("/api/transactions/999999")
    assert r.status_code == 404 and "not found" in r.json()["detail"]


# ---------------------------------------------------------------------------------------------
# Batch upload
# ---------------------------------------------------------------------------------------------
def test_api_batch_upload_ok(client):
    r = client.post("/api/transactions/batch", files={"file": ("batch.csv", csv_bytes(batch_frame(3, 5)), "text/csv")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["batch_id"].startswith("BATCH-")
    assert body["total_rows"] == 8 and body["fraud_count"] == 3 and body["legit_count"] == 5
    assert len(body["items"]) == 8 and body["evaluation"] is None
    assert db_rows(client, "SELECT COUNT(*) FROM transactions WHERE source='batch' AND batch_id=?", (body["batch_id"],))[0][0] == 8
    assert client.get("/api/transactions", params={"search": body["batch_id"]}).json()["total"] == 8


def test_api_batch_with_class_evaluation(client):
    frame = batch_frame(3, 5, with_class=True)
    frame.loc[0, "Class"] = 0  # one predicted FRAUD that is labelled legit -> FP
    frame.loc[7, "Class"] = 1  # one predicted LEGIT that is labelled fraud -> FN
    r = client.post(
        "/api/transactions/batch",
        files={"file": ("labelled.CSV", csv_bytes(frame), "application/vnd.ms-excel")},
    )
    assert r.status_code == 200, r.text
    ev = r.json()["evaluation"]
    assert ev["confusion_matrix"] == {"tn": 4, "fp": 1, "fn": 1, "tp": 2}
    assert ev["precision"] == pytest.approx(2 / 3, abs=1e-6)
    assert ev["recall"] == pytest.approx(2 / 3, abs=1e-6)
    assert ev["accuracy"] == pytest.approx(6 / 8)
    labels = db_rows(client, "SELECT actual_label FROM transactions ORDER BY id")
    assert [l[0] for l in labels] == frame["Class"].tolist()


def test_api_batch_rejections(tmp_path, artifacts_dir):
    settings = make_settings(tmp_path, artifacts_dir, max_upload_mb=0.01, max_batch_rows=5)
    with TestClient(create_app(settings)) as c:
        ok_csv = csv_bytes(batch_frame(1, 1))
        r = c.post("/api/transactions/batch", files={"file": ("batch.txt", ok_csv, "text/csv")})
        assert r.status_code == 415
        r = c.post("/api/transactions/batch", files={"file": ("batch.csv", ok_csv, "image/png")})
        assert r.status_code == 415
        r = c.post("/api/transactions/batch", data={"other": "x"})
        assert r.status_code in (415, 422)

        big = ok_csv + b"\n".join([b",".join([b"1.0"] * 30)] * 600)
        assert len(big) > settings.max_upload_bytes
        r = c.post("/api/transactions/batch", files={"file": ("big.csv", big, "text/csv")})
        assert r.status_code == 413 and "too large" in r.json()["detail"].lower()

        r = c.post("/api/transactions/batch", files={"file": ("many.csv", csv_bytes(batch_frame(3, 3)), "text/csv")})
        assert r.status_code == 413 and "rows" in r.json()["detail"]

        r = c.post("/api/transactions/batch",
                   files={"file": ("m.csv", csv_bytes(batch_frame(1, 1).drop(columns=["V3", "Amount"])), "text/csv")})
        assert r.status_code == 422
        assert "V3" in r.json()["detail"] and "Amount" in r.json()["detail"]

        bad = batch_frame(1, 2).astype(object)
        bad.loc[1, "V5"] = "oops"
        bad.loc[2, "Amount"] = -3
        r = c.post("/api/transactions/batch", files={"file": ("bad.csv", csv_bytes(bad), "text/csv")})
        assert r.status_code == 422
        assert "V5" in r.json()["detail"] and "rows 2" in r.json()["detail"] and "Amount" in r.json()["detail"]

        bad_class = batch_frame(1, 1, with_class=True)
        bad_class.loc[0, "Class"] = 7
        r = c.post("/api/transactions/batch", files={"file": ("c.csv", csv_bytes(bad_class), "text/csv")})
        assert r.status_code == 422

        r = c.post("/api/transactions/batch", files={"file": ("e.csv", b"", "text/csv")})
        assert r.status_code == 422
        assert db_rows(c, "SELECT COUNT(*) FROM transactions")[0][0] == 0


# ---------------------------------------------------------------------------------------------
# Feedback
# ---------------------------------------------------------------------------------------------
def test_api_feedback_auth_and_update(client):
    res = predict(client, FRAUD_FEATURES)
    url = f"/api/transactions/{res['id']}/feedback"
    body = {"review_status": "CONFIRMED_FRAUD", "note": "checked with cardholder"}
    assert client.post(url, json=body).status_code == 401
    assert client.post(url, json=body, headers={"X-Review-Token": "wrong"}).status_code == 401
    assert client.post("/api/transactions/424242/feedback", json=body,
                       headers={"X-Review-Token": REVIEW_TOKEN}).status_code == 404
    bad = client.post(url, json={"review_status": "MAYBE"}, headers={"X-Review-Token": REVIEW_TOKEN})
    assert bad.status_code == 422
    long_note = client.post(url, json={"review_status": "CONFIRMED_FRAUD", "note": "x" * 501},
                            headers={"X-Review-Token": REVIEW_TOKEN})
    assert long_note.status_code == 422

    ok = client.post(url, json=body, headers={"X-Review-Token": REVIEW_TOKEN})
    assert ok.status_code == 200
    out = ok.json()
    assert out["review_status"] == "CONFIRMED_FRAUD" and out["review_note"] == body["note"]
    assert out["reviewed_at"] is not None and out["features"] == FRAUD_FEATURES

    stats = client.get("/api/dashboard/stats").json()["live"]
    assert stats["labelled_count"] == 1 and stats["detection_rate"] == 1.0


def test_api_feedback_disabled_without_token(tmp_path, artifacts_dir):
    with TestClient(create_app(make_settings(tmp_path, artifacts_dir, review_token=""))) as c:
        res = predict(c, FRAUD_FEATURES)
        r = c.post(f"/api/transactions/{res['id']}/feedback", json={"review_status": "CONFIRMED_FRAUD"},
                   headers={"X-Review-Token": "anything"})
        assert r.status_code == 403
        assert r.json()["detail"] == "Review is disabled: set FRAUDSHIELD_REVIEW_TOKEN"


# ---------------------------------------------------------------------------------------------
# Dashboard, analytics, model performance
# ---------------------------------------------------------------------------------------------
def test_api_dashboard_stats_match_database(client):
    predict(client, FRAUD_FEATURES)
    predict(client, LEGIT_FEATURES)
    predict(client, LEGIT_FEATURES, source="dataset_sample", actual_label=0)
    predict(client, FRAUD_FEATURES, source="dataset_sample", actual_label=1)
    predict(client, LEGIT_FEATURES, source="dataset_sample", actual_label=1)  # a missed fraud

    stats = client.get("/api/dashboard/stats").json()
    live = stats["live"]
    total = db_rows(client, "SELECT COUNT(*) FROM transactions")[0][0]
    fraud = db_rows(client, "SELECT COUNT(*) FROM transactions WHERE prediction='FRAUD'")[0][0]
    assert live["total_analysed"] == total == 5
    assert live["fraud_detected"] == fraud == 2
    assert live["legitimate"] == total - fraud
    assert live["fraud_pct"] == pytest.approx(100 * fraud / total)
    assert live["labelled_count"] == 3
    assert live["detection_rate"] == pytest.approx(0.5)
    assert len(live["recent_suspicious"]) == 2
    assert all(r["prediction"] == "FRAUD" for r in live["recent_suspicious"])
    assert len(live["activity"]) == 14
    assert live["activity"][-1]["fraud"] == 2 and live["activity"][-1]["legitimate"] == 3

    assert stats["dataset"] == {"rows": 100, "fraud": 8, "legit": 92, "fraud_pct": 8.0}
    model = stats["model"]
    assert model["name"] == "Test Logistic" and model["recall"] == 0.7 and model["threshold"] == THRESHOLD


def test_api_analytics(client):
    predict(client, FRAUD_FEATURES)
    predict(client, LEGIT_FEATURES)
    predict(client, _features(10.0, amount=7000.0))
    body = client.get("/api/analytics").json()
    live = body["live"]
    assert live["total"] == 3
    assert live["prediction_counts"] == {"FRAUD": 1, "LEGITIMATE": 2}
    assert sum(live["risk_distribution"].values()) == 3 and live["risk_distribution"]["CRITICAL"] == 1
    assert live["source_counts"]["manual"] == 3
    buckets = {b["bucket"]: b for b in live["amount_buckets"]}
    assert buckets["100-500"]["fraud"] == 1 and buckets["10-50"]["legitimate"] == 1 and buckets["5000+"]["legitimate"] == 1
    assert len(live["daily"]) == 30
    assert body["dataset"]["rows"] == 100
    assert body["model"]["confusion_matrix"] == {"tn": 90, "fp": 2, "fn": 3, "tp": 5}
    assert [m["model"] for m in body["model"]["precision_recall"]] == ["Test Logistic", "Other Model"]
    assert client.get("/api/analytics", params={"days": 0}).status_code == 422


def test_api_models_performance(client):
    perf = client.get("/api/models/performance").json()
    assert perf["available"] is True and perf["model_loaded"] is True
    assert perf["best_model_key"] == "test_lr" and perf["threshold"] == THRESHOLD
    assert len(perf["models"]) == 2 and perf["metadata"]["model_name"] == "Test Logistic"
    rows = db_rows(client, "SELECT model_key, is_best FROM model_metrics ORDER BY model_key")
    assert rows == [("other", 0), ("test_lr", 1)]


# ---------------------------------------------------------------------------------------------
# Samples & simulation
# ---------------------------------------------------------------------------------------------
def test_api_samples(client):
    r = client.get("/api/samples", params={"label": 1, "limit": 3})
    assert r.status_code == 200
    items = r.json()
    assert len(items) == 3 and all(i["label"] == 1 for i in items)
    assert set(items[0]["features"]) == set(FEATURE_COLUMNS)
    assert client.get("/api/samples", params={"label": 2}).status_code == 422


def test_api_simulate(client):
    r = client.post("/api/simulate", json={"count": 10, "fraud_ratio": 0.5, "seed": 7})
    assert r.status_code == 200, r.text
    items = r.json()
    assert len(items) == 10
    assert all(i["source"] == "simulated" for i in items)
    assert sorted(i["actual_label"] for i in items) == [0] * 5 + [1] * 5
    # In the toy model the samples are separable, so predictions match the real labels.
    assert all(i["is_fraud"] == bool(i["actual_label"]) for i in items)
    assert db_rows(client, "SELECT COUNT(*) FROM transactions WHERE source='simulated'")[0][0] == 10
    assert client.post("/api/simulate", json={"count": 0}).status_code == 422
    assert client.post("/api/simulate", json={"count": 51}).status_code == 422
    assert client.post("/api/simulate", json={"count": 5, "fraud_ratio": 1.5}).status_code == 422


def test_api_error_envelope_and_unknown_route(client):
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404 and set(r.json()) == {"detail"}
