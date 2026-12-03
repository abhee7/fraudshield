"""Prediction request / result models (architecture.md section 7)."""
from __future__ import annotations

from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, create_model, model_validator

from app.schemas.common import PredictionLabel, RiskLevel, Source
from ml.config import FEATURE_COLUMNS, PCA_COLUMNS

V_LIMIT = 1000.0

# Strict: numbers only (ints accepted), no numeric strings/booleans, no NaN/Infinity.
FiniteFloat = Annotated[float, Field(strict=True, allow_inf_nan=False)]


def _feature_field(name: str):
    if name in PCA_COLUMNS:
        return (FiniteFloat, Field(..., ge=-V_LIMIT, le=V_LIMIT, description=f"PCA component {name}"))
    if name == "Time":
        return (FiniteFloat, Field(..., ge=0, description="Seconds elapsed since the first transaction in the dataset"))
    return (FiniteFloat, Field(..., ge=0, description="Transaction amount"))


TransactionFeatures = create_model(  # type: ignore[call-overload]
    "TransactionFeatures",
    __config__=ConfigDict(extra="forbid"),
    __doc__="The 30 model input features (Time, V1..V28, Amount). All are required, unknown keys are rejected.",
    **{name: _feature_field(name) for name in FEATURE_COLUMNS},
)


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    features: TransactionFeatures  # type: ignore[valid-type]
    source: Literal["manual", "dataset_sample"] = "manual"
    actual_label: Optional[Literal[0, 1]] = Field(
        default=None, description="Known ground truth; only allowed when source is 'dataset_sample'."
    )
    reference: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9][A-Za-z0-9_.\-]*$",
        description="Optional client reference. Used as transaction_reference (must be unique, 409 on conflict).",
    )

    @model_validator(mode="after")
    def _label_only_for_samples(self) -> "PredictRequest":
        if self.actual_label is not None and self.source != "dataset_sample":
            raise ValueError("actual_label is only allowed when source is 'dataset_sample'")
        return self


class PredictionResult(BaseModel):
    id: int
    transaction_reference: str
    prediction: PredictionLabel
    is_fraud: bool
    fraud_probability: float
    confidence: float
    risk_level: RiskLevel
    threshold: float
    model_name: str
    transaction_amount: float
    source: Source
    actual_label: Optional[int] = None
    created_at: str
