"""Cached, change-aware reads of the JSON artifacts written by the offline ML pipeline.

Each file is re-read only when its ``(mtime_ns, size)`` signature changes, so calling the
accessors on every request costs one ``os.stat`` per file. Missing or malformed files yield
``None`` (never invented placeholders).
"""
from __future__ import annotations

import json
import logging
import math
import os
import threading
from pathlib import Path
from typing import Any, Optional

from ml.config import (
    EDA_FILE,
    FEATURE_COLUMNS,
    METADATA_FILE,
    METRICS_FILE,
    MODEL_FILE,
    PREPROCESSOR_FILE,
    SAMPLES_FILE,
)

logger = logging.getLogger("fraudshield.artifacts")

Signature = Optional[tuple[int, int]]


def file_signature(path: Path) -> Signature:
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_mtime_ns, st.st_size)


class ArtifactService:
    CORE_FILES = (MODEL_FILE, METADATA_FILE, METRICS_FILE, EDA_FILE, SAMPLES_FILE)

    def __init__(self, artifacts_dir: Path) -> None:
        self.dir = Path(artifacts_dir)
        self._lock = threading.Lock()
        self._cache: dict[str, tuple[Signature, Any]] = {}

    def path(self, name: str) -> Path:
        return self.dir / name

    def signature(self, name: str) -> Signature:
        return file_signature(self.path(name))

    def status(self) -> dict[str, bool]:
        names = (MODEL_FILE, PREPROCESSOR_FILE, METADATA_FILE, METRICS_FILE, EDA_FILE, SAMPLES_FILE)
        return {name: self.path(name).is_file() for name in names}

    def all_core_present(self) -> bool:
        return all(self.path(name).is_file() for name in self.CORE_FILES)

    def _read_json(self, name: str) -> Any:
        sig = self.signature(name)
        with self._lock:
            cached = self._cache.get(name)
            if cached is not None and cached[0] == sig:
                return cached[1]
        value: Any = None
        if sig is not None:
            try:
                with open(self.path(name), "r", encoding="utf-8") as fh:
                    value = json.load(fh)
            except (OSError, ValueError) as exc:
                logger.warning("Could not read artifact %s: %s", name, exc)
                value = None
        with self._lock:
            self._cache[name] = (sig, value)
        return value

    def eda(self) -> Optional[dict]:
        data = self._read_json(EDA_FILE)
        return data if isinstance(data, dict) else None

    def metrics(self) -> Optional[dict]:
        data = self._read_json(METRICS_FILE)
        if isinstance(data, dict) and isinstance(data.get("models"), list):
            return data
        return None

    def metadata(self) -> Optional[dict]:
        data = self._read_json(METADATA_FILE)
        return data if isinstance(data, dict) else None

    def samples(self) -> Optional[list[dict]]:
        """Valid rows of ``sample_transactions.json`` (each with label 0/1 and all 30 finite features)."""
        data = self._read_json(SAMPLES_FILE)
        if not isinstance(data, list):
            return None
        valid: list[dict] = []
        for row in data:
            if not isinstance(row, dict):
                continue
            feats = row.get("features")
            label = row.get("label")
            if not isinstance(feats, dict) or label not in (0, 1) or isinstance(label, bool):
                continue
            try:
                clean = {c: float(feats[c]) for c in FEATURE_COLUMNS}
            except (KeyError, TypeError, ValueError):
                continue
            if not all(math.isfinite(v) for v in clean.values()):
                continue
            valid.append({"sample_id": str(row.get("sample_id", "")), "label": int(label), "features": clean})
        return valid
