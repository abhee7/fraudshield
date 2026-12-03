"""FastAPI dependencies."""
from __future__ import annotations

import secrets
from typing import Annotated, Optional

from fastapi import Depends, Header, HTTPException, Request

from app.services.container import Services

REVIEW_DISABLED = "Review is disabled: set FRAUDSHIELD_REVIEW_TOKEN"


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    services.refresh()  # cheap stat()-based hot reload of artifacts
    return services


ServicesDep = Annotated[Services, Depends(get_services)]


def require_review_token(
    services: ServicesDep,
    x_review_token: Annotated[Optional[str], Header(alias="X-Review-Token")] = None,
) -> None:
    expected = services.settings.review_token
    if expected is None:
        raise HTTPException(status_code=403, detail=REVIEW_DISABLED)
    supplied = (x_review_token or "").encode("utf-8")
    if not supplied or not secrets.compare_digest(supplied, expected.get_secret_value().encode("utf-8")):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Review-Token header")
