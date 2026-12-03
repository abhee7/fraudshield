"""FraudShield FastAPI application factory.

Run from ``backend/``::

    python -m uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Any, Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api import api_router
from app.config import APP_TITLE, APP_VERSION, Settings, get_settings
from app.services.container import Services
from app.services.model_service import ModelUnavailableError
from app.services.transaction_service import DuplicateReferenceError

logger = logging.getLogger("fraudshield")

DESCRIPTION = (
    "Academic prototype for credit-card fraud detection on the public ULB/Kaggle "
    "*Credit Card Fraud Detection* dataset. Not a certified payment-security system."
)


def configure_logging(level: str) -> None:
    if not logging.getLogger().handlers:
        logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("fraudshield").setLevel(level)


class RequestLogMiddleware:
    """Logs method, path, status and duration of every HTTP request (never bodies or queries)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.log = logging.getLogger("fraudshield.http")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        start = time.perf_counter()
        status = {"code": 500}

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
                headers = list(message.get("headers", []))
                headers.append((b"x-content-type-options", b"nosniff"))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            elapsed = (time.perf_counter() - start) * 1000
            self.log.info("%s %s %s %.1fms", scope.get("method"), scope.get("path"), status["code"], elapsed)


def _format_validation_errors(errors: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    clean: list[dict[str, Any]] = []
    parts: list[str] = []
    for err in errors:
        loc = [str(p) for p in err.get("loc", ()) if p not in ("body",)]
        where = ".".join(loc) or "request"
        msg = str(err.get("msg", "Invalid value"))
        clean.append({"loc": loc, "msg": msg, "type": err.get("type")})
        parts.append(f"{where}: {msg}")
    shown = "; ".join(parts[:10]) + (f"; and {len(parts) - 10} more" if len(parts) > 10 else "")
    return f"Validation failed - {shown}", clean


def _install_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse({"detail": str(exc.detail)}, status_code=exc.status_code, headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        detail, errors = _format_validation_errors(list(exc.errors()))
        return JSONResponse({"detail": detail, "errors": errors}, status_code=422)

    @app.exception_handler(ModelUnavailableError)
    async def model_unavailable_handler(request: Request, exc: ModelUnavailableError) -> JSONResponse:
        return JSONResponse({"detail": str(exc)}, status_code=503)

    @app.exception_handler(DuplicateReferenceError)
    async def duplicate_reference_handler(request: Request, exc: DuplicateReferenceError) -> JSONResponse:
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse({"detail": "Internal server error"}, status_code=500)


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    services = Services.create(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        services.db.initialize()
        services.refresh(force=True)
        logger.info(
            "FraudShield API %s started (model_loaded=%s, artifacts=%s, db=%s)",
            APP_VERSION, services.model.is_loaded, settings.artifacts_dir, settings.db_path,
        )
        if not services.model.is_loaded:
            logger.warning(services.model.unavailable_message)
        yield

    app = FastAPI(title=APP_TITLE, version=APP_VERSION, description=DESCRIPTION, lifespan=lifespan)
    app.state.services = services
    app.state.settings = settings
    _install_exception_handlers(app)
    app.add_middleware(RequestLogMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Review-Token"],
    )
    app.include_router(api_router)
    return app


app = create_app()
