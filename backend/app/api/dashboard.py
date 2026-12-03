from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import ServicesDep
from app.schemas import DashboardStats
from app.services import stats_service, transaction_service

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard/stats", response_model=DashboardStats, summary="Dashboard KPIs")
def dashboard_stats(services: ServicesDep) -> dict:
    with services.db.connect() as conn:
        live = transaction_service.live_stats(conn)
    return {
        "dataset": stats_service.dataset_summary(services.artifacts),
        "live": live,
        "model": stats_service.model_summary(services.artifacts),
    }
