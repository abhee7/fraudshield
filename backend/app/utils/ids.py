"""Identifier and timestamp helpers."""
from __future__ import annotations

import secrets
from datetime import datetime, timezone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(dt: datetime | None = None) -> str:
    """ISO-8601 UTC with millisecond precision and a ``Z`` suffix (lexicographically sortable)."""
    dt = (dt or utc_now()).astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def new_transaction_reference(now: datetime | None = None) -> str:
    """``TXN-YYYYMMDD-`` followed by 6 uppercase hex characters."""
    now = now or utc_now()
    return f"TXN-{now:%Y%m%d}-{secrets.token_hex(3).upper()}"


def new_batch_id(now: datetime | None = None) -> str:
    now = now or utc_now()
    return f"BATCH-{now:%Y%m%d}-{secrets.token_hex(3).upper()}"
