"""FraudShield model service.

    uvicorn api.main:app --reload --port 8000     (run from the project root)

    GET  /health        liveness + which model is loaded
    GET  /metrics       evaluation results used by the dashboard
    GET  /samples       example transactions for the demo form
    GET  /sample-batch  a 2,000-transaction demo CSV (held-out data, with labels)
    POST /predict       calibrated fraud probability, decision, and expected loss
    POST /explain       per-feature SHAP contributions for one transaction
    POST /batch         score a whole CSV (text/csv body), ranked by risk
"""
import io
import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import ConfigDict, Field, create_model

from ml.common import ART_DIR, RAW_COLS, prepare
from ml.explain import contributions

MAX_ROWS = 50_000
MAX_BYTES = 25_000_000
state: dict = {}

# Strict schema for one transaction: Time, V1..V28, Amount (no unknown fields)
fields = {c: (float, Field(...)) for c in RAW_COLS}
fields["Amount"] = (float, Field(..., ge=0, description="Transaction amount"))
fields["Time"] = (float, Field(..., ge=0, description="Seconds since first transaction"))
Transaction = create_model("Transaction", __config__=ConfigDict(extra="forbid"), **fields)


@asynccontextmanager
async def lifespan(_: FastAPI):
    for f in ("model.joblib", "explainer.joblib", "metrics.json"):
        if not (ART_DIR / f).exists():
            raise RuntimeError(f"artifacts/{f} not found - run: python ml/train.py")
    state["model"] = joblib.load(ART_DIR / "model.joblib")            # calibrated probabilities
    state["explainer"] = joblib.load(ART_DIR / "explainer.joblib")    # same trees, uncalibrated, for SHAP
    state["config"] = json.loads((ART_DIR / "threshold.json").read_text())
    state["metrics"] = json.loads((ART_DIR / "metrics.json").read_text())
    state["samples"] = json.loads((ART_DIR / "samples.json").read_text())
    yield


app = FastAPI(title="FraudShield API", version="2.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])


def probability(X: pd.DataFrame) -> np.ndarray:
    return state["model"].predict_proba(X)[:, 1]


def risk_level(p: float, t: float) -> str:
    return "high" if p >= max(t * 3, 0.5) else "medium" if p >= t else "low"


@app.get("/health")
def health():
    c = state["config"]
    return {"status": "ok", "model": c["model"], "threshold": c["threshold"], "data_source": c["data_source"],
            "cost_mode": c["cost_mode"]}


@app.get("/metrics")
def metrics():
    return state["metrics"]


@app.get("/samples")
def samples():
    return state["samples"]


@app.get("/sample-batch")
def sample_batch():
    path = ART_DIR / "sample_batch.csv"
    if not path.exists():
        raise HTTPException(404, "Sample file missing - run: python ml/train.py")
    return Response(path.read_text(), media_type="text/csv")


@app.post("/predict")
def predict(tx: Transaction):  # type: ignore[valid-type]
    row = tx.model_dump()
    p = float(probability(prepare(pd.DataFrame([row])))[0])
    c = state["config"]
    expected_loss = p * row["Amount"]
    return {
        "probability": p, "is_fraud": p >= c["threshold"], "threshold": c["threshold"],
        "risk": risk_level(p, c["threshold"]), "model": c["model"],
        # Calibrated p means p x Amount is a real expected loss, comparable with the cost of a manual review
        "expected_loss": expected_loss, "review_cost": c["review_cost"],
        "review_recommended": expected_loss > c["review_cost"],
    }


@app.post("/explain")
def explain(tx: Transaction, top: int = 8):  # type: ignore[valid-type]
    if not 1 <= top <= 30:
        raise HTTPException(422, "top must be between 1 and 30")
    X = prepare(pd.DataFrame([tx.model_dump()]))
    contrib, base = contributions(state["explainer"], X)
    items = sorted(zip(X.columns, contrib[0], X.iloc[0]), key=lambda r: -abs(r[1]))[:top]
    return {"base_value": float(base[0]), "probability": float(probability(X)[0]),
            "contributions": [{"feature": f, "contribution": float(c), "value": float(v)} for f, c, v in items]}


@app.post("/batch")
async def batch(request: Request, top: int = 100):
    """Score a CSV with columns Time, V1..V28, Amount (an optional Class column adds an evaluation)."""
    body = await request.body()
    if len(body) > MAX_BYTES:
        raise HTTPException(413, f"File is larger than {MAX_BYTES // 1_000_000} MB.")
    try:
        df = pd.read_csv(io.BytesIO(body))
    except Exception:
        raise HTTPException(422, "Could not read that file as CSV.")
    missing = [c for c in RAW_COLS if c not in df.columns]
    if missing:
        raise HTTPException(422, f"Missing columns: {', '.join(missing[:6])}{'...' if len(missing) > 6 else ''}")
    if not 1 <= len(df) <= MAX_ROWS:
        raise HTTPException(422, f"The file must have between 1 and {MAX_ROWS:,} rows (it has {len(df):,}).")
    df[RAW_COLS] = df[RAW_COLS].apply(pd.to_numeric, errors="coerce")
    bad = int(df[RAW_COLS].isna().any(axis=1).sum())
    if bad or (df["Amount"] < 0).any():
        raise HTTPException(422, f"{bad or int((df['Amount'] < 0).sum())} row(s) have missing, non-numeric or negative values.")

    t = state["config"]["threshold"]
    X = prepare(df)
    p = probability(X)
    amount = df["Amount"].to_numpy()
    flagged = p >= t

    order = np.argsort(-p)[: max(1, min(top, 500))]
    contrib, _ = contributions(state["explainer"], X.iloc[order])
    items = []
    for k, i in enumerate(order):
        reasons = sorted(zip(X.columns, contrib[k]), key=lambda r: -abs(r[1]))[:3]
        items.append({
            "row": int(i) + 1, "time": float(df["Time"].iloc[i]), "amount": float(amount[i]),
            "probability": float(p[i]), "flagged": bool(flagged[i]), "expected_loss": float(p[i] * amount[i]),
            "reasons": [{"feature": f, "contribution": float(c)} for f, c in reasons]})

    out = {
        "summary": {
            "rows": int(len(df)), "flagged": int(flagged.sum()), "flagged_rate": float(flagged.mean()),
            "flagged_amount": float(amount[flagged].sum()), "expected_loss_flagged": float((p * amount)[flagged].sum()),
            "threshold": t, "shown": len(items)},
        "items": items, "evaluation": None}

    if "Class" in df.columns:
        y = pd.to_numeric(df["Class"], errors="coerce")
        if y.isin([0, 1]).all():
            y = y.to_numpy().astype(int)
            tp = int((flagged & (y == 1)).sum()); fp = int((flagged & (y == 0)).sum())
            fn = int((~flagged & (y == 1)).sum()); tn = int((~flagged & (y == 0)).sum())
            out["evaluation"] = {
                "tp": tp, "fp": fp, "fn": fn, "tn": tn,
                "precision": tp / (tp + fp) if tp + fp else 0.0, "recall": tp / (tp + fn) if tp + fn else 0.0,
                "fraud_amount_caught": float(amount[flagged & (y == 1)].sum()),
                "fraud_amount_missed": float(amount[~flagged & (y == 1)].sum())}
    return out
