"""Loads the trained model pipeline and serves probabilities, with hot reload.

Hot reload: :meth:`ModelService.refresh` compares the ``(mtime_ns, size)`` of ``model.joblib``
and ``metadata.json`` with the signature of the last load attempt and reloads only when they
differ. It is called on every request that needs the model (two ``os.stat`` calls), so newly
trained artifacts are picked up without restarting the API. ``POST /api/admin/reload`` forces it.

Security note: ``joblib.load`` unpickles the file, so the artifacts directory must only contain
files produced by this project's own training pipeline (it is mounted read-only in Docker).
"""
from __future__ import annotations

import json
import logging
import math
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
import pandas as pd

from app.services.artifact_service import Signature, file_signature
from ml.config import FEATURE_COLUMNS, METADATA_FILE, MODEL_FILE

logger = logging.getLogger("fraudshield.model")

NOT_TRAINED_MESSAGE = "Model not trained yet. Download the dataset and run: python -m ml.train"
LOAD_FAILED_MESSAGE = (
    "Model artifacts are present but could not be loaded (see server log). Re-run: python -m ml.train"
)


class ModelUnavailableError(RuntimeError):
    """Raised when a prediction is requested but no usable model is loaded (mapped to HTTP 503)."""


@dataclass(frozen=True)
class ModelSnapshot:
    model: Any
    threshold: float
    model_name: str
    model_key: Optional[str]

    def predict_proba(self, features: pd.DataFrame) -> np.ndarray:
        """Return P(fraud) for each row of a DataFrame holding the 30 FEATURE_COLUMNS."""
        frame = features.loc[:, FEATURE_COLUMNS].astype("float64")
        proba = np.asarray(self.model.predict_proba(frame), dtype="float64")
        if proba.ndim != 2 or proba.shape[0] != len(frame) or proba.shape[1] < 2:
            raise RuntimeError(f"Model returned unexpected predict_proba shape {proba.shape}")
        p = proba[:, 1]
        if not np.all(np.isfinite(p)):
            raise RuntimeError("Model returned non-finite probabilities")
        return np.clip(p, 0.0, 1.0)


class ModelService:
    def __init__(self, artifacts_dir: Path) -> None:
        self.dir = Path(artifacts_dir)
        self._lock = threading.RLock()
        self._snapshot: Optional[ModelSnapshot] = None
        self._signature: Optional[tuple[Signature, Signature]] = None
        self._error: Optional[str] = None

    # ---- state -----------------------------------------------------------------------------
    @property
    def is_loaded(self) -> bool:
        return self._snapshot is not None

    @property
    def model_name(self) -> Optional[str]:
        snap = self._snapshot
        return snap.model_name if snap else None

    @property
    def threshold(self) -> Optional[float]:
        snap = self._snapshot
        return snap.threshold if snap else None

    @property
    def unavailable_message(self) -> str:
        return LOAD_FAILED_MESSAGE if self._error else NOT_TRAINED_MESSAGE

    def snapshot(self) -> ModelSnapshot:
        """Current model (consistent model/threshold/name triple) or raise ModelUnavailableError."""
        self.refresh()
        snap = self._snapshot
        if snap is None:
            raise ModelUnavailableError(self.unavailable_message)
        return snap

    # ---- loading ---------------------------------------------------------------------------
    def _current_signature(self) -> tuple[Signature, Signature]:
        return (file_signature(self.dir / MODEL_FILE), file_signature(self.dir / METADATA_FILE))

    def refresh(self, force: bool = False) -> bool:
        """Reload if the artifact files changed since the last attempt. Returns ``is_loaded``."""
        sig = self._current_signature()
        if not force and sig == self._signature:
            return self.is_loaded
        with self._lock:
            sig = self._current_signature()
            if not force and sig == self._signature:
                return self.is_loaded
            self._load(sig)
            return self.is_loaded

    def _load(self, sig: tuple[Signature, Signature]) -> None:
        self._signature = sig
        model_sig, meta_sig = sig
        if model_sig is None or meta_sig is None:
            if self._snapshot is not None:
                logger.warning("Model artifacts removed; model unloaded")
            self._snapshot = None
            self._error = None
            return
        try:
            with open(self.dir / METADATA_FILE, "r", encoding="utf-8") as fh:
                metadata = json.load(fh)
            if not isinstance(metadata, dict):
                raise ValueError("metadata.json must contain a JSON object")
            threshold = float(metadata.get("threshold"))
            if not math.isfinite(threshold) or not 0.0 < threshold < 1.0:
                raise ValueError(f"metadata threshold must be in (0, 1), got {threshold}")
            cols = metadata.get("feature_columns")
            if cols is not None and list(cols) != FEATURE_COLUMNS:
                raise ValueError("metadata feature_columns do not match the API's FEATURE_COLUMNS")
            model = joblib.load(self.dir / MODEL_FILE)
            if not hasattr(model, "predict_proba"):
                raise TypeError("model.joblib object has no predict_proba method")
            name = metadata.get("model_name") or type(model).__name__
            key = metadata.get("model_key")
            self._snapshot = ModelSnapshot(model=model, threshold=threshold, model_name=str(name),
                                           model_key=str(key) if key else None)
            self._error = None
            logger.info("Model loaded: %s (threshold=%.4f)", name, threshold)
        except Exception as exc:  # noqa: BLE001 - any failure leaves the API up in 503 mode
            self._snapshot = None
            self._error = f"{type(exc).__name__}: {exc}"
            logger.error("Failed to load model artifacts from %s: %s", self.dir, self._error)
