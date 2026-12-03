from __future__ import annotations

import random
from typing import Annotated, Optional

from fastapi import APIRouter, HTTPException, Query

from app.api.deps import ServicesDep
from app.schemas import SampleTransaction
from app.schemas.common import ErrorResponse

router = APIRouter(tags=["samples"])

SAMPLES_MISSING = "Sample transactions not available yet. Download the dataset and run: python -m ml.train"


@router.get(
    "/samples",
    response_model=list[SampleTransaction],
    summary="Real held-out test rows for the 'load real sample' button",
    responses={503: {"model": ErrorResponse}},
)
def list_samples(
    services: ServicesDep,
    label: Annotated[Optional[int], Query(ge=0, le=1, description="0 = legitimate, 1 = fraud")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    shuffle: bool = True,
) -> list[dict]:
    samples = services.artifacts.samples()
    if not samples:
        raise HTTPException(status_code=503, detail=SAMPLES_MISSING)
    pool = [s for s in samples if label is None or s["label"] == label]
    if shuffle:
        pool = random.sample(pool, k=min(limit, len(pool)))
    return pool[:limit]
