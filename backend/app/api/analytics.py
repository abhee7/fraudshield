from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import ServicesDep
from app.schemas import AnalyticsResponse
from app.services import stats_service, transaction_service

router = APIRouter(tags=["analytics"])


@router.get("/analytics", response_model=AnalyticsResponse, summary="Dataset EDA + live prediction analytics")
def analytics(
    services: ServicesDep,
    days: Annotated[int, Query(ge=1, le=365, description="Days covered by live.daily (zero-filled)")] = 30,
) -> dict:
    with services.db.connect() as conn:
        live = transaction_service.live_analytics(conn, days=days)
    return {
        "dataset": services.artifacts.eda(),
        "live": live,
        "model": stats_service.model_analytics(services.artifacts),
    }
