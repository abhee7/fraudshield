"""Shared literal types and the error envelope."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

PredictionLabel = Literal["FRAUD", "LEGITIMATE"]
RiskLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
Source = Literal["manual", "dataset_sample", "simulated", "batch"]
ReviewStatus = Literal["PENDING", "CONFIRMED_FRAUD", "CONFIRMED_LEGITIMATE"]
SortBy = Literal["created_at", "transaction_amount", "fraud_probability", "id"]
SortOrder = Literal["asc", "desc"]


class ErrorResponse(BaseModel):
    detail: str
