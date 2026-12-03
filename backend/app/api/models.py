from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import ServicesDep
from app.schemas import PerformanceResponse
from app.services import stats_service

router = APIRouter(tags=["models"])


@router.get(
    "/models/performance",
    response_model=PerformanceResponse,
    response_model_exclude_none=False,
    summary="Evaluation metrics of all trained models (metrics.json + metadata.json)",
)
def models_performance(services: ServicesDep) -> dict:
    return stats_service.performance(services.artifacts, services.model)
