from __future__ import annotations

import logging

from fastapi import APIRouter

from app.api.deps import ServicesDep
from app.schemas import PredictionResult, PredictRequest
from app.schemas.common import ErrorResponse
from app.services import transaction_service

router = APIRouter(tags=["prediction"])
logger = logging.getLogger("fraudshield.predict")


@router.post(
    "/predict",
    response_model=PredictionResult,
    summary="Score one transaction and record it",
    responses={409: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
)
def predict(body: PredictRequest, services: ServicesDep) -> dict:
    snapshot = services.model.snapshot()
    records = transaction_service.score_records(
        snapshot,
        [body.features.model_dump()],
        source=body.source,
        actual_labels=[body.actual_label],
    )
    with services.db.connect() as conn:
        row = transaction_service.insert_records(conn, records, reference=body.reference)[0]
    logger.info("Prediction stored id=%s source=%s risk=%s", row["id"], row["source"], row["risk_level"])
    return transaction_service.row_to_result(row)
