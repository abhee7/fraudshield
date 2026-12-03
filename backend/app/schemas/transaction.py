"""Transaction history, feedback and batch models."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ReviewStatus
from app.schemas.prediction import PredictionResult


class TransactionOut(PredictionResult):
    review_status: ReviewStatus
    reviewed_at: Optional[str] = None
    review_note: Optional[str] = None
    batch_id: Optional[str] = None
    features: Optional[dict[str, float]] = Field(
        default=None, description="The 30 input features. Included by GET /transactions/{id} and feedback; null in lists."
    )


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    total: int
    page: int
    page_size: int
    pages: int


class FeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    review_status: Literal["CONFIRMED_FRAUD", "CONFIRMED_LEGITIMATE"]
    note: Optional[str] = Field(default=None, max_length=500)


class ConfusionMatrix(BaseModel):
    tn: int
    fp: int
    fn: int
    tp: int


class BatchEvaluation(BaseModel):
    """Metrics against the uploaded ``Class`` column. A metric is null when it is undefined (0/0)."""

    precision: Optional[float]
    recall: Optional[float]
    f1: Optional[float]
    accuracy: Optional[float]
    confusion_matrix: ConfusionMatrix
    support: dict[str, int]


class BatchResult(BaseModel):
    batch_id: str
    total_rows: int
    fraud_count: int
    legit_count: int
    items: list[PredictionResult] = Field(description="First 500 results, in file order")
    items_truncated: bool
    evaluation: Optional[BatchEvaluation] = None
