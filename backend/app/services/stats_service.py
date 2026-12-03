"""Builds dashboard / analytics / model-performance payloads from artifacts + SQLite.

Every number comes either from an artifact JSON written by the training pipeline or from an
SQL aggregate over recorded predictions. Missing sources produce ``null``, never placeholders.
"""
from __future__ import annotations

from typing import Any, Optional

from app.services.artifact_service import ArtifactService
from app.services.model_service import NOT_TRAINED_MESSAGE, ModelService
from app.services.transaction_service import finite_or_none


def _best_model(metrics: Optional[dict]) -> Optional[dict]:
    if not metrics:
        return None
    models = [m for m in metrics.get("models", []) if isinstance(m, dict)]
    best_key = metrics.get("best_model_key")
    for m in models:
        if m.get("key") == best_key:
            return m
    return models[0] if len(models) == 1 else None


def _threshold(metadata: Optional[dict], best: Optional[dict]) -> Optional[float]:
    if metadata and finite_or_none(metadata.get("threshold")) is not None:
        return finite_or_none(metadata.get("threshold"))
    return finite_or_none(best.get("threshold")) if best else None


def dataset_summary(artifacts: ArtifactService) -> Optional[dict[str, Any]]:
    eda = artifacts.eda()
    if not eda:
        return None
    try:
        return {
            "rows": int(eda["rows"]),
            "fraud": int(eda["fraud"]),
            "legit": int(eda["legit"]),
            "fraud_pct": float(eda["fraud_pct"]),
        }
    except (KeyError, TypeError, ValueError):
        return None


def model_summary(artifacts: ArtifactService) -> Optional[dict[str, Any]]:
    metrics = artifacts.metrics()
    best = _best_model(metrics)
    if not best:
        return None
    metadata = artifacts.metadata()
    return {
        "key": best.get("key"),
        "name": str(best.get("name") or (metadata or {}).get("model_name") or best.get("key")),
        "recall": finite_or_none(best.get("recall")),
        "precision": finite_or_none(best.get("precision")),
        "f1": finite_or_none(best.get("f1")),
        "roc_auc": finite_or_none(best.get("roc_auc")),
        "pr_auc": finite_or_none(best.get("pr_auc")),
        "threshold": _threshold(metadata, best),
    }


def model_analytics(artifacts: ArtifactService) -> Optional[dict[str, Any]]:
    metrics = artifacts.metrics()
    if not metrics:
        return None
    best = _best_model(metrics)
    cm = best.get("confusion_matrix") if best else None
    confusion = None
    if isinstance(cm, dict) and all(k in cm for k in ("tn", "fp", "fn", "tp")):
        try:
            confusion = {k: int(cm[k]) for k in ("tn", "fp", "fn", "tp")}
        except (TypeError, ValueError):
            confusion = None
    return {
        "name": best.get("name") if best else None,
        "confusion_matrix": confusion,
        "precision_recall": [
            {
                "model": str(m.get("name") or m.get("key")),
                "key": m.get("key"),
                "precision": finite_or_none(m.get("precision")),
                "recall": finite_or_none(m.get("recall")),
                "f1": finite_or_none(m.get("f1")),
            }
            for m in metrics.get("models", [])
            if isinstance(m, dict)
        ],
    }


def performance(artifacts: ArtifactService, model: ModelService) -> dict[str, Any]:
    metrics = artifacts.metrics()
    if not metrics:
        return {"available": False, "message": NOT_TRAINED_MESSAGE, "model_loaded": model.is_loaded}
    metadata = artifacts.metadata()
    best = _best_model(metrics)
    return {
        "available": True,
        "model_loaded": model.is_loaded,
        "best_model_key": metrics.get("best_model_key"),
        "selection_criterion": metrics.get("selection_criterion"),
        "threshold": _threshold(metadata, best),
        "threshold_method": _text(metrics.get("threshold_method") or (metadata or {}).get("threshold_method")),
        "test_support": _support(metrics.get("test_support")),
        "baseline_all_legit_accuracy": finite_or_none(metrics.get("baseline_all_legit_accuracy")),
        "models": [m for m in metrics.get("models", []) if isinstance(m, dict)],
        "imbalance_experiments": metrics.get("imbalance_experiments") or [],
        "feature_importance": metrics.get("feature_importance") or [],
        "feature_importance_method": _text(metrics.get("feature_importance_method")),
        "metadata": metadata,
    }


def _text(value: Any) -> Optional[str]:
    return str(value) if isinstance(value, str) and value.strip() else None


def _support(value: Any) -> Optional[dict[str, int]]:
    """``metrics.json`` ``test_support`` ({total, fraud, legit}) or None if absent/malformed."""
    if not isinstance(value, dict):
        return None
    try:
        return {k: int(value[k]) for k in ("total", "fraud", "legit")}
    except (KeyError, TypeError, ValueError):
        return None
