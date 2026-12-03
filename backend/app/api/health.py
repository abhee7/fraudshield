from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import ServicesDep, require_review_token
from app.config import APP_VERSION
from app.schemas import HealthResponse, ReloadResponse
from app.schemas.common import ErrorResponse
from app.services.container import Services
from app.utils.ids import iso_utc

router = APIRouter(tags=["system"])


def _health(services: Services) -> dict:
    artifacts = services.artifacts.status()
    return {
        "status": "ok",
        "model_loaded": services.model.is_loaded,
        "model_name": services.model.model_name,
        "dataset_available": services.settings.raw_csv_path.is_file() or services.artifacts.eda() is not None,
        "artifacts_available": services.artifacts.all_core_present(),
        "artifacts": artifacts,
        "version": APP_VERSION,
        "time": iso_utc(),
    }


@router.get("/health", response_model=HealthResponse, summary="Service and model status")
def health(services: ServicesDep) -> dict:
    return _health(services)


@router.post(
    "/admin/reload",
    response_model=ReloadResponse,
    summary="Force a reload of model artifacts (requires X-Review-Token)",
    dependencies=[Depends(require_review_token)],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
)
def reload_artifacts(services: ServicesDep) -> dict:
    services.refresh(force=True)
    loaded = services.model.is_loaded
    return {
        "model_loaded": loaded,
        "model_name": services.model.model_name,
        "threshold": services.model.threshold,
        "artifacts": services.artifacts.status(),
        "message": "Model reloaded" if loaded else services.model.unavailable_message,
    }
