"""Simulation and dataset-sample models."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class SimulateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    count: int = Field(default=10, ge=1, le=50, description="Number of transactions to replay")
    fraud_ratio: float = Field(default=0.2, ge=0, le=1, allow_inf_nan=False, description="Share drawn from fraud samples")
    seed: Optional[int] = Field(default=None, ge=0, le=2**32 - 1, description="Optional RNG seed for reproducibility")


class SampleTransaction(BaseModel):
    sample_id: str
    label: int
    features: dict[str, float]
