"""Application settings (architecture.md section 8).

Values come from environment variables and, if present, ``backend/.env``. Relative paths are
resolved against the ``backend/`` directory so the API behaves the same regardless of the
working directory it is launched from.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from ml import config as ml_config

BACKEND_DIR: Path = ml_config.BACKEND_DIR
APP_VERSION = "1.0.0"
APP_TITLE = "FraudShield API"


def _resolve(path: Path) -> Path:
    path = Path(path).expanduser()
    return path if path.is_absolute() else (BACKEND_DIR / path).resolve()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        validate_by_name=True,
        validate_by_alias=True,
    )

    db_path: Path = Field(default=Path("data/fraudshield.db"), validation_alias="FRAUDSHIELD_DB_PATH")
    artifacts_dir: Path = Field(default=Path("artifacts"), validation_alias="FRAUDSHIELD_ARTIFACTS_DIR")
    raw_csv_path: Path = Field(default=Path("data/raw/creditcard.csv"), validation_alias="FRAUDSHIELD_RAW_CSV")
    cors_origins_raw: str = Field(default="http://localhost:5173", validation_alias="FRAUDSHIELD_CORS_ORIGINS")
    review_token: Optional[SecretStr] = Field(default=None, validation_alias="FRAUDSHIELD_REVIEW_TOKEN")
    max_upload_mb: float = Field(default=10, gt=0, le=200, validation_alias="MAX_UPLOAD_MB")
    max_batch_rows: int = Field(default=10_000, ge=1, le=1_000_000, validation_alias="MAX_BATCH_ROWS")
    log_level: str = Field(default="INFO", validation_alias="LOG_LEVEL")

    @field_validator("db_path", "artifacts_dir", "raw_csv_path", mode="after")
    @classmethod
    def _resolve_paths(cls, value: Path) -> Path:
        return _resolve(value)

    @field_validator("review_token", mode="before")
    @classmethod
    def _empty_token_is_none(cls, value):
        if value is None:
            return None
        raw = value.get_secret_value() if isinstance(value, SecretStr) else str(value)
        return raw.strip() or None

    @field_validator("log_level", mode="after")
    @classmethod
    def _normalise_level(cls, value: str) -> str:
        value = (value or "INFO").strip().upper()
        return value if value in {"CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG"} else "INFO"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return int(self.max_upload_mb * 1024 * 1024)

    @property
    def review_enabled(self) -> bool:
        return self.review_token is not None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
