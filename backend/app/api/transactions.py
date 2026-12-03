from __future__ import annotations

import logging
from datetime import date
from typing import Annotated, Optional

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from starlette.concurrency import run_in_threadpool

from app.api.deps import ServicesDep, require_review_token
from app.schemas import BatchResult, FeedbackRequest, TransactionOut, TransactionPage
from app.schemas.common import ErrorResponse, PredictionLabel, ReviewStatus, RiskLevel, SortBy, SortOrder, Source
from app.services import batch_service, transaction_service
from app.services.container import Services
from app.utils.ids import new_batch_id

router = APIRouter(tags=["transactions"])
logger = logging.getLogger("fraudshield.transactions")

BATCH_ITEMS_LIMIT = 500
TransactionId = Annotated[int, Path(ge=1, le=2**62, description="Transaction id")]


@router.get("/transactions", response_model=TransactionPage, summary="Paginated, filterable history")
def list_transactions(
    services: ServicesDep,
    page: Annotated[int, Query(ge=1, le=1_000_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    search: Annotated[Optional[str], Query(max_length=64, description="Reference, batch id or numeric id")] = None,
    prediction: Optional[PredictionLabel] = None,
    risk_level: Optional[RiskLevel] = None,
    source: Optional[Source] = None,
    review_status: Optional[ReviewStatus] = None,
    sort_by: SortBy = "created_at",
    sort_order: SortOrder = "desc",
    date_from: Annotated[Optional[date], Query(description="Inclusive, YYYY-MM-DD (UTC)")] = None,
    date_to: Annotated[Optional[date], Query(description="Inclusive, YYYY-MM-DD (UTC)")] = None,
) -> dict:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=400, detail="date_from must be on or before date_to")
    filters = transaction_service.TransactionFilters(
        search=search, prediction=prediction, risk_level=risk_level, source=source,
        review_status=review_status, date_from=date_from, date_to=date_to,
    )
    with services.db.connect() as conn:
        return transaction_service.list_transactions(
            conn, filters, page=page, page_size=page_size, sort_by=sort_by, sort_order=sort_order
        )


@router.get(
    "/transactions/{transaction_id}",
    response_model=TransactionOut,
    summary="One transaction including its features",
    responses={404: {"model": ErrorResponse}},
)
def get_transaction(transaction_id: TransactionId, services: ServicesDep) -> dict:
    with services.db.connect() as conn:
        row = transaction_service.get_transaction(conn, transaction_id)
    if row is None:
        raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found")
    return transaction_service.row_to_out(row, include_features=True)


def _process_batch(services: Services, data: bytes) -> dict:
    settings = services.settings
    parsed = batch_service.parse_batch_csv(data, settings.max_batch_rows)
    snapshot = services.model.snapshot()
    batch_id = new_batch_id()
    feature_rows = parsed.features.to_dict(orient="records")
    labels = None if parsed.labels is None else [int(v) for v in parsed.labels]
    records = transaction_service.score_records(
        snapshot, feature_rows, source="batch", actual_labels=labels, batch_id=batch_id
    )
    with services.db.connect() as conn:
        rows = transaction_service.insert_records(conn, records)
    fraud_count = sum(1 for r in records if r["prediction"] == "FRAUD")
    evaluation = None
    if parsed.labels is not None:
        predicted = np.array([r["prediction"] == "FRAUD" for r in records])
        evaluation = batch_service.evaluate(parsed.labels, predicted)
    logger.info("Batch %s stored: %d rows, %d flagged", batch_id, len(records), fraud_count)
    return {
        "batch_id": batch_id,
        "total_rows": len(records),
        "fraud_count": fraud_count,
        "legit_count": len(records) - fraud_count,
        "items": [transaction_service.row_to_result(r) for r in rows[:BATCH_ITEMS_LIMIT]],
        "items_truncated": len(rows) > BATCH_ITEMS_LIMIT,
        "evaluation": evaluation,
    }


@router.post(
    "/transactions/batch",
    response_model=BatchResult,
    summary="Upload a CSV of transactions for batch scoring",
    responses={
        400: {"model": ErrorResponse}, 413: {"model": ErrorResponse}, 415: {"model": ErrorResponse},
        422: {"model": ErrorResponse}, 503: {"model": ErrorResponse},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["file"],
                        "properties": {"file": {"type": "string", "format": "binary"}},
                    }
                }
            },
        }
    },
)
async def upload_batch(request: Request) -> dict:
    services: Services = request.app.state.services
    await run_in_threadpool(services.refresh)
    # Fail fast before reading the body when no model is available.
    await run_in_threadpool(services.model.snapshot)
    settings = services.settings
    upload = await batch_service.read_csv_upload(
        request.headers.get("content-type"),
        request.headers.get("content-length"),
        request.stream(),
        settings.max_upload_bytes,
        settings.max_upload_mb,
    )
    return await run_in_threadpool(_process_batch, services, upload.data)


@router.post(
    "/transactions/{transaction_id}/feedback",
    response_model=TransactionOut,
    summary="Record an analyst review (requires X-Review-Token)",
    dependencies=[Depends(require_review_token)],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}},
)
def submit_feedback(transaction_id: TransactionId, body: FeedbackRequest, services: ServicesDep) -> dict:
    note = body.note.strip() if body.note else None
    with services.db.connect() as conn:
        row = transaction_service.set_review(conn, transaction_id, body.review_status, note or None)
    if row is None:
        raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found")
    logger.info("Transaction %s reviewed as %s", transaction_id, body.review_status)
    return transaction_service.row_to_out(row, include_features=True)
