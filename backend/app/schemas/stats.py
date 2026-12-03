"""Health, dashboard, analytics and model-performance response models."""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field

from app.schemas.prediction import PredictionResult


class HealthResponse(BaseModel):
    status: str = "ok"
    model_loaded: bool
    model_name: Optional[str]
    dataset_available: bool
    artifacts_available: bool
    artifacts: dict[str, bool] = Field(description="Presence of each artifact file")
    version: str
    time: str


class ReloadResponse(BaseModel):
    model_loaded: bool
    model_name: Optional[str]
    threshold: Optional[float]
    artifacts: dict[str, bool]
    message: str


class DatasetSummary(BaseModel):
    rows: int
    fraud: int
    legit: int
    fraud_pct: float


class ActivityDay(BaseModel):
    date: str
    fraud: int
    legitimate: int


class LiveStats(BaseModel):
    total_analysed: int
    fraud_detected: int
    legitimate: int
    fraud_pct: float = Field(description="Percentage (0-100) of analysed transactions predicted FRAUD")
    detection_rate: Optional[float] = Field(
        description="Recall (0-1) on live rows with known ground truth; null when no labelled frauds exist"
    )
    labelled_count: int
    recent_suspicious: list[PredictionResult]
    activity: list[ActivityDay]


class ModelSummary(BaseModel):
    key: Optional[str]
    name: str
    recall: Optional[float]
    precision: Optional[float]
    f1: Optional[float]
    roc_auc: Optional[float]
    pr_auc: Optional[float]
    threshold: Optional[float]


class DashboardStats(BaseModel):
    dataset: Optional[DatasetSummary]
    live: LiveStats
    model: Optional[ModelSummary]


class AmountBucket(BaseModel):
    bucket: str
    fraud: int
    legitimate: int


class LiveAnalytics(BaseModel):
    total: int
    prediction_counts: dict[str, int]
    risk_distribution: dict[str, int]
    daily: list[ActivityDay]
    amount_buckets: list[AmountBucket]
    source_counts: dict[str, int]
    review_counts: dict[str, int]


class PrecisionRecall(BaseModel):
    model: str
    key: Optional[str] = None
    precision: Optional[float]
    recall: Optional[float]
    f1: Optional[float]


class ModelAnalytics(BaseModel):
    name: Optional[str]
    confusion_matrix: Optional[dict[str, int]]
    precision_recall: list[PrecisionRecall]


class AnalyticsResponse(BaseModel):
    dataset: Optional[dict[str, Any]]
    live: LiveAnalytics
    model: Optional[ModelAnalytics]


class PerformanceResponse(BaseModel):
    available: bool
    message: Optional[str] = None
    model_loaded: Optional[bool] = None
    best_model_key: Optional[str] = None
    selection_criterion: Optional[str] = None
    threshold: Optional[float] = None
    threshold_method: Optional[str] = None
    test_support: Optional[dict[str, int]] = Field(
        default=None, description="Rows in the held-out test split: {total, fraud, legit}"
    )
    baseline_all_legit_accuracy: Optional[float] = Field(
        default=None, description="Accuracy (0-1) of always predicting LEGITIMATE on the test split"
    )
    models: Optional[list[dict[str, Any]]] = None
    imbalance_experiments: Optional[list[dict[str, Any]]] = None
    feature_importance: Optional[list[dict[str, Any]]] = None
    feature_importance_method: Optional[str] = None
    metadata: Optional[dict[str, Any]] = None
