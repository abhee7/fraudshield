"""Transaction-stream simulation: replays REAL held-out test rows (no fabricated features)."""
from __future__ import annotations

import logging

import numpy as np
from fastapi import APIRouter, HTTPException

from app.api.deps import ServicesDep
from app.api.samples import SAMPLES_MISSING
from app.schemas import PredictionResult, SimulateRequest
from app.schemas.common import ErrorResponse
from app.services import transaction_service

router = APIRouter(tags=["simulation"])
logger = logging.getLogger("fraudshield.simulate")


def _draw(rng: np.random.Generator, pool: list[dict], k: int) -> list[dict]:
    if k == 0:
        return []
    idx = rng.choice(len(pool), size=k, replace=k > len(pool))
    return [pool[int(i)] for i in idx]


@router.post(
    "/simulate",
    response_model=list[PredictionResult],
    summary="Replay real held-out test transactions through the model (source='simulated')",
    responses={503: {"model": ErrorResponse}},
)
def simulate(body: SimulateRequest, services: ServicesDep) -> list[dict]:
    snapshot = services.model.snapshot()
    samples = services.artifacts.samples()
    if not samples:
        raise HTTPException(status_code=503, detail=SAMPLES_MISSING)
    fraud_pool = [s for s in samples if s["label"] == 1]
    legit_pool = [s for s in samples if s["label"] == 0]
    n_fraud = int(round(body.count * body.fraud_ratio))
    n_legit = body.count - n_fraud
    if (n_fraud and not fraud_pool) or (n_legit and not legit_pool):
        raise HTTPException(status_code=503, detail="Sample transactions do not contain both classes; retrain to regenerate them")

    rng = np.random.default_rng(body.seed)
    drawn = _draw(rng, fraud_pool, n_fraud) + _draw(rng, legit_pool, n_legit)
    order = rng.permutation(len(drawn))
    drawn = [drawn[int(i)] for i in order]

    records = transaction_service.score_records(
        snapshot,
        [s["features"] for s in drawn],
        source="simulated",
        actual_labels=[s["label"] for s in drawn],
    )
    with services.db.connect() as conn:
        rows = transaction_service.insert_records(conn, records)
    logger.info("Simulated %d transactions (%d drawn from fraud samples)", len(rows), n_fraud)
    return [transaction_service.row_to_result(r) for r in rows]
