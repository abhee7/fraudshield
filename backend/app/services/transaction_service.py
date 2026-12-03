"""Persistence and aggregation for recorded predictions (SQLite).

All dynamic SQL fragments come from fixed whitelists; user values are always bound parameters.
"""
from __future__ import annotations

import json
import logging
import math
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable, Optional, Sequence

import numpy as np
import pandas as pd

from app.services.model_service import ModelSnapshot
from app.utils import risk
from app.utils.ids import iso_utc, new_transaction_reference, utc_now
from ml.config import FEATURE_COLUMNS

logger = logging.getLogger("fraudshield.transactions")

SORT_COLUMNS = {
    "created_at": "created_at",
    "transaction_amount": "transaction_amount",
    "fraud_probability": "fraud_probability",
    "id": "id",
}
SOURCES = ("manual", "dataset_sample", "simulated", "batch")
REVIEW_STATUSES = ("PENDING", "CONFIRMED_FRAUD", "CONFIRMED_LEGITIMATE")
AMOUNT_BUCKETS: tuple[tuple[str, float, Optional[float]], ...] = (
    ("0-10", 0, 10),
    ("10-50", 10, 50),
    ("50-100", 50, 100),
    ("100-500", 100, 500),
    ("500-1000", 500, 1000),
    ("1000-5000", 1000, 5000),
    ("5000+", 5000, None),
)
# Ground truth for a live row: dataset label if known, otherwise an analyst's confirmed review.
TRUTH_SQL = (
    "CASE WHEN actual_label IS NOT NULL THEN actual_label "
    "WHEN review_status = 'CONFIRMED_FRAUD' THEN 1 "
    "WHEN review_status = 'CONFIRMED_LEGITIMATE' THEN 0 END"
)
_INSERT_COLUMNS = (
    "transaction_reference", "transaction_amount", "prediction", "fraud_probability", "confidence",
    "risk_level", "model_name", "threshold", "source", "actual_label", "features_json", "created_at",
    "batch_id",
)
_INSERT_SQL = (
    f"INSERT INTO transactions ({', '.join(_INSERT_COLUMNS)}) "
    f"VALUES ({', '.join('?' for _ in _INSERT_COLUMNS)})"
)
MAX_REFERENCE_ATTEMPTS = 5


class DuplicateReferenceError(Exception):
    """A client-supplied reference already exists (HTTP 409)."""


# ---------------------------------------------------------------------------------------------
# Scoring + insertion
# ---------------------------------------------------------------------------------------------
def score_records(
    snapshot: ModelSnapshot,
    feature_rows: Sequence[dict[str, float]],
    *,
    source: str,
    actual_labels: Optional[Sequence[Optional[int]]] = None,
    batch_id: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Run the model on feature dicts and build DB-ready records (risk rules from section 5)."""
    frame = pd.DataFrame(list(feature_rows), columns=FEATURE_COLUMNS)
    probabilities = snapshot.predict_proba(frame)
    t = snapshot.threshold
    created_at = iso_utc()
    records: list[dict[str, Any]] = []
    for i, (features, p) in enumerate(zip(feature_rows, probabilities)):
        p = float(p)
        label = None if actual_labels is None else actual_labels[i]
        ordered = {c: float(features[c]) for c in FEATURE_COLUMNS}
        records.append(
            {
                "transaction_amount": ordered["Amount"],
                "prediction": risk.prediction_label(p, t),
                "fraud_probability": round(p, 6),
                "confidence": round(risk.confidence(p, t), 6),
                "risk_level": risk.risk_level(p, t),
                "model_name": snapshot.model_name,
                "threshold": t,
                "source": source,
                "actual_label": None if label is None else int(label),
                "features_json": json.dumps(ordered, separators=(",", ":")),
                "created_at": created_at,
                "batch_id": batch_id,
            }
        )
    return records


def _existing_references(conn: sqlite3.Connection, refs: Iterable[str]) -> set[str]:
    refs = list(refs)
    found: set[str] = set()
    for start in range(0, len(refs), 500):
        chunk = refs[start:start + 500]
        q = f"SELECT transaction_reference FROM transactions WHERE transaction_reference IN ({','.join('?' * len(chunk))})"
        found.update(r[0] for r in conn.execute(q, chunk))
    return found


def _generate_references(conn: sqlite3.Connection, n: int) -> list[str]:
    now = utc_now()
    refs: list[str] = []
    seen: set[str] = set()
    while len(refs) < n:
        candidates = {new_transaction_reference(now) for _ in range(n - len(refs))} - seen
        candidates -= _existing_references(conn, candidates)
        seen.update(candidates)
        refs.extend(sorted(candidates))
    return refs[:n]


def insert_records(
    conn: sqlite3.Connection, records: list[dict[str, Any]], reference: Optional[str] = None
) -> list[sqlite3.Row]:
    """Insert records in one transaction (executemany) and return the stored rows in input order."""
    if not records:
        return []
    if reference is not None:
        if len(records) != 1:
            raise ValueError("A client reference can only be used for a single record")
        if _existing_references(conn, [reference]):
            raise DuplicateReferenceError(f"Transaction reference '{reference}' already exists")
    for attempt in range(1, MAX_REFERENCE_ATTEMPTS + 1):
        refs = [reference] if reference is not None else _generate_references(conn, len(records))
        params = [tuple([ref] + [rec[c] for c in _INSERT_COLUMNS[1:]]) for ref, rec in zip(refs, records)]
        try:
            conn.executemany(_INSERT_SQL, params)
        except sqlite3.IntegrityError as exc:
            conn.rollback()
            if "transaction_reference" not in str(exc):
                raise
            if reference is not None:
                raise DuplicateReferenceError(f"Transaction reference '{reference}' already exists") from exc
            logger.warning("Transaction reference collision (attempt %d), retrying", attempt)
            continue
        by_ref: dict[str, sqlite3.Row] = {}
        for start in range(0, len(refs), 500):
            chunk = refs[start:start + 500]
            q = f"SELECT * FROM transactions WHERE transaction_reference IN ({','.join('?' * len(chunk))})"
            for row in conn.execute(q, chunk):
                by_ref[row["transaction_reference"]] = row
        return [by_ref[r] for r in refs]
    raise RuntimeError("Could not allocate unique transaction references")


# ---------------------------------------------------------------------------------------------
# Row mapping
# ---------------------------------------------------------------------------------------------
def row_to_result(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "transaction_reference": row["transaction_reference"],
        "prediction": row["prediction"],
        "is_fraud": row["prediction"] == risk.FRAUD,
        "fraud_probability": row["fraud_probability"],
        "confidence": row["confidence"],
        "risk_level": row["risk_level"],
        "threshold": row["threshold"],
        "model_name": row["model_name"],
        "transaction_amount": row["transaction_amount"],
        "source": row["source"],
        "actual_label": row["actual_label"],
        "created_at": row["created_at"],
    }


def row_to_out(row: sqlite3.Row, include_features: bool = False) -> dict[str, Any]:
    out = row_to_result(row)
    out.update(
        review_status=row["review_status"],
        reviewed_at=row["reviewed_at"],
        review_note=row["review_note"],
        batch_id=row["batch_id"],
        features=None,
    )
    if include_features:
        try:
            out["features"] = json.loads(row["features_json"])
        except (TypeError, ValueError):
            out["features"] = None
    return out


# ---------------------------------------------------------------------------------------------
# Queries
# ---------------------------------------------------------------------------------------------
@dataclass
class TransactionFilters:
    search: Optional[str] = None
    prediction: Optional[str] = None
    risk_level: Optional[str] = None
    source: Optional[str] = None
    review_status: Optional[str] = None
    date_from: Optional[date] = None
    date_to: Optional[date] = None


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _where(filters: TransactionFilters) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if filters.search:
        term = filters.search.strip()
        if term:
            like = f"%{_escape_like(term)}%"
            sub = ["transaction_reference LIKE ? ESCAPE '\\'", "batch_id LIKE ? ESCAPE '\\'"]
            params.extend([like, like])
            digits = term.lstrip("#")
            if digits.isdigit() and len(digits) <= 18:
                sub.append("id = ?")
                params.append(int(digits))
            clauses.append("(" + " OR ".join(sub) + ")")
    for column in ("prediction", "risk_level", "source", "review_status"):
        value = getattr(filters, column)
        if value:
            clauses.append(f"{column} = ?")
            params.append(value)
    if filters.date_from:
        clauses.append("created_at >= ?")
        params.append(filters.date_from.isoformat())
    if filters.date_to:
        clauses.append("created_at < ?")
        params.append((filters.date_to + timedelta(days=1)).isoformat())
    return (" WHERE " + " AND ".join(clauses)) if clauses else "", params


def list_transactions(
    conn: sqlite3.Connection,
    filters: TransactionFilters,
    *,
    page: int,
    page_size: int,
    sort_by: str,
    sort_order: str,
) -> dict[str, Any]:
    column = SORT_COLUMNS[sort_by]  # KeyError impossible: validated by the API layer's Literal
    direction = "ASC" if sort_order == "asc" else "DESC"
    where, params = _where(filters)
    total = conn.execute(f"SELECT COUNT(*) FROM transactions{where}", params).fetchone()[0]
    rows = conn.execute(
        f"SELECT * FROM transactions{where} ORDER BY {column} {direction}, id {direction} LIMIT ? OFFSET ?",
        [*params, page_size, (page - 1) * page_size],
    ).fetchall()
    return {
        "items": [row_to_out(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": math.ceil(total / page_size) if total else 0,
    }


def get_transaction(conn: sqlite3.Connection, transaction_id: int) -> Optional[sqlite3.Row]:
    return conn.execute("SELECT * FROM transactions WHERE id = ?", (transaction_id,)).fetchone()


def set_review(
    conn: sqlite3.Connection, transaction_id: int, review_status: str, note: Optional[str]
) -> Optional[sqlite3.Row]:
    cur = conn.execute(
        "UPDATE transactions SET review_status = ?, reviewed_at = ?, review_note = ? WHERE id = ?",
        (review_status, iso_utc(), note, transaction_id),
    )
    if cur.rowcount == 0:
        return None
    return get_transaction(conn, transaction_id)


# ---------------------------------------------------------------------------------------------
# Aggregations
# ---------------------------------------------------------------------------------------------
def _daily(conn: sqlite3.Connection, days: int) -> list[dict[str, Any]]:
    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=days - 1)
    rows = conn.execute(
        "SELECT substr(created_at, 1, 10) AS d, "
        "SUM(prediction = 'FRAUD') AS fraud, SUM(prediction = 'LEGITIMATE') AS legit "
        "FROM transactions WHERE created_at >= ? GROUP BY d",
        (start.isoformat(),),
    ).fetchall()
    found = {r["d"]: (int(r["fraud"] or 0), int(r["legit"] or 0)) for r in rows}
    out = []
    for i in range(days):
        d = (start + timedelta(days=i)).isoformat()
        fraud, legit = found.get(d, (0, 0))
        out.append({"date": d, "fraud": fraud, "legitimate": legit})
    return out


def live_stats(conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute(
        "SELECT COUNT(*) AS total, "
        "COALESCE(SUM(prediction = 'FRAUD'), 0) AS fraud, "
        "COALESCE(SUM(prediction = 'LEGITIMATE'), 0) AS legit FROM transactions"
    ).fetchone()
    total, fraud, legit = int(row["total"]), int(row["fraud"]), int(row["legit"])
    truth = conn.execute(
        f"SELECT COUNT(*) AS labelled, "
        f"COALESCE(SUM(truth = 1), 0) AS actual_fraud, "
        f"COALESCE(SUM(truth = 1 AND prediction = 'FRAUD'), 0) AS caught "
        f"FROM (SELECT {TRUTH_SQL} AS truth, prediction FROM transactions) WHERE truth IS NOT NULL"
    ).fetchone()
    actual_fraud = int(truth["actual_fraud"])
    detection_rate = round(int(truth["caught"]) / actual_fraud, 6) if actual_fraud else None
    recent = conn.execute(
        "SELECT * FROM transactions WHERE prediction = 'FRAUD' ORDER BY created_at DESC, id DESC LIMIT 5"
    ).fetchall()
    return {
        "total_analysed": total,
        "fraud_detected": fraud,
        "legitimate": legit,
        "fraud_pct": round(100.0 * fraud / total, 4) if total else 0.0,
        "detection_rate": detection_rate,
        "labelled_count": int(truth["labelled"]),
        "recent_suspicious": [row_to_result(r) for r in recent],
        "activity": _daily(conn, 14),
    }


def _counts(conn: sqlite3.Connection, column: str, keys: Iterable[str]) -> dict[str, int]:
    assert column in {"prediction", "risk_level", "source", "review_status"}
    result = {k: 0 for k in keys}
    for r in conn.execute(f"SELECT {column} AS k, COUNT(*) AS n FROM transactions GROUP BY {column}"):
        result[r["k"]] = int(r["n"])
    return result


def live_analytics(conn: sqlite3.Connection, days: int = 30) -> dict[str, Any]:
    total = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    cases = []
    for label, lo, hi in AMOUNT_BUCKETS:
        cond = f"transaction_amount >= {float(lo)!r}" + (f" AND transaction_amount < {float(hi)!r}" if hi is not None else "")
        cases.append(f"WHEN {cond} THEN '{label}'")
    bucket_sql = "CASE " + " ".join(cases) + " END"
    found = {
        r["bucket"]: (int(r["fraud"] or 0), int(r["legit"] or 0))
        for r in conn.execute(
            f"SELECT {bucket_sql} AS bucket, SUM(prediction = 'FRAUD') AS fraud, "
            f"SUM(prediction = 'LEGITIMATE') AS legit FROM transactions GROUP BY bucket"
        )
    }
    amount_buckets = [
        {"bucket": label, "fraud": found.get(label, (0, 0))[0], "legitimate": found.get(label, (0, 0))[1]}
        for label, _, _ in AMOUNT_BUCKETS
    ]
    return {
        "total": int(total),
        "prediction_counts": _counts(conn, "prediction", (risk.FRAUD, risk.LEGITIMATE)),
        "risk_distribution": _counts(conn, "risk_level", risk.RISK_LEVELS),
        "daily": _daily(conn, days),
        "amount_buckets": amount_buckets,
        "source_counts": _counts(conn, "source", SOURCES),
        "review_counts": _counts(conn, "review_status", REVIEW_STATUSES),
    }


# ---------------------------------------------------------------------------------------------
# model_metrics sync
# ---------------------------------------------------------------------------------------------
def finite_or_none(value: Any) -> Optional[float]:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if np.isfinite(f) else None


def sync_model_metrics(conn: sqlite3.Connection, metrics: Optional[dict], metadata: Optional[dict]) -> int:
    """Replace ``model_metrics`` with the content of metrics.json (cleared when it is absent)."""
    conn.execute("DELETE FROM model_metrics")
    if not metrics:
        return 0
    best = metrics.get("best_model_key")
    trained_at = (metadata or {}).get("trained_at")
    loaded_at = iso_utc()
    rows = []
    for m in metrics.get("models", []):
        if not isinstance(m, dict) or not m.get("key"):
            continue
        rows.append((
            str(m["key"]), str(m.get("name") or m["key"]),
            finite_or_none(m.get("accuracy")), finite_or_none(m.get("precision")), finite_or_none(m.get("recall")), finite_or_none(m.get("f1")),
            finite_or_none(m.get("roc_auc")), finite_or_none(m.get("pr_auc")),
            1 if m["key"] == best else 0, trained_at, loaded_at,
        ))
    conn.executemany(
        "INSERT INTO model_metrics (model_key, model_name, accuracy, precision, recall, f1, roc_auc, pr_auc, "
        "is_best, trained_at, loaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        rows,
    )
    return len(rows)
