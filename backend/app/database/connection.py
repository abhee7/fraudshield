"""Thread-safe SQLite access: one short-lived connection per unit of work.

Each call to :meth:`Database.connect` opens a fresh ``sqlite3`` connection, commits on success,
rolls back on error and always closes. This is safe across FastAPI's worker threads without
sharing connection objects. WAL mode lets readers proceed while a batch insert is running.
"""
from __future__ import annotations

import logging
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from app.database.schema import SCHEMA_SQL

logger = logging.getLogger("fraudshield.db")


class Database:
    def __init__(self, path: Path) -> None:
        self.path = Path(path)
        self._init_lock = threading.Lock()
        self._initialized = False

    def initialize(self) -> None:
        with self._init_lock:
            if self._initialized:
                return
            self.path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(self.path), timeout=15)
            try:
                try:
                    conn.execute("PRAGMA journal_mode=WAL")
                except sqlite3.DatabaseError:  # pragma: no cover - e.g. unsupported filesystem
                    logger.warning("Could not enable WAL journal mode; continuing with default")
                conn.executescript(SCHEMA_SQL)
                conn.commit()
            finally:
                conn.close()
            self._initialized = True
            logger.info("Database ready at %s", self.path)

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        if not self._initialized:
            self.initialize()
        conn = sqlite3.connect(str(self.path), timeout=15)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()
