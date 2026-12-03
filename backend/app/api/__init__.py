"""API routers mounted under ``/api``."""
from fastapi import APIRouter

from app.api import analytics, dashboard, health, models, predict, samples, simulate, transactions

api_router = APIRouter(prefix="/api")
for _module in (health, dashboard, predict, transactions, analytics, models, samples, simulate):
    api_router.include_router(_module.router)

__all__ = ["api_router"]
