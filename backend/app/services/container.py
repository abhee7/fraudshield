"""Per-application service container stored on ``app.state.services``."""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass, field

from app.config import Settings
from app.database import Database
from app.services.artifact_service import ArtifactService, Signature
from app.services.model_service import ModelService
from app.services.transaction_service import sync_model_metrics
from ml.config import METADATA_FILE, METRICS_FILE

logger = logging.getLogger("fraudshield")


@dataclass
class Services:
    settings: Settings
    db: Database
    artifacts: ArtifactService
    model: ModelService
    _metrics_sig: object = field(default=object(), repr=False)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    @classmethod
    def create(cls, settings: Settings) -> "Services":
        return cls(
            settings=settings,
            db=Database(settings.db_path),
            artifacts=ArtifactService(settings.artifacts_dir),
            model=ModelService(settings.artifacts_dir),
        )

    def refresh(self, force: bool = False) -> None:
        """Cheap per-request check: reload the model / re-sync model_metrics if artifacts changed."""
        self.model.refresh(force=force)
        sig: tuple[Signature, Signature] = (
            self.artifacts.signature(METRICS_FILE),
            self.artifacts.signature(METADATA_FILE),
        )
        if force or sig != self._metrics_sig:
            with self._lock:
                if force or sig != self._metrics_sig:
                    try:
                        with self.db.connect() as conn:
                            n = sync_model_metrics(conn, self.artifacts.metrics(), self.artifacts.metadata())
                        logger.info("model_metrics synced: %d model(s) from metrics.json", n)
                        self._metrics_sig = sig
                    except Exception:  # noqa: BLE001 - never fail a request because of the sync
                        logger.exception("model_metrics sync failed")
