"""Secure CSV batch upload: streaming multipart reader + in-memory CSV validation.

* The request body is streamed and parsed incrementally with ``python-multipart``; the upload
  is held in memory only (never written to disk) and reading stops with 413 as soon as the
  configured size limit is exceeded. The client filename is used only for the extension check.
* The CSV is parsed with pandas from a ``BytesIO`` buffer and validated column-by-column.
"""
from __future__ import annotations

import io
import logging
from dataclasses import dataclass, field
from typing import AsyncIterator, Optional

import numpy as np
import pandas as pd
from fastapi import HTTPException
from python_multipart.exceptions import FormParserError
from python_multipart.multipart import MultipartParser, parse_options_header

from app.schemas.prediction import V_LIMIT
from ml.config import FEATURE_COLUMNS, PCA_COLUMNS, TARGET_COLUMN

logger = logging.getLogger("fraudshield.batch")

ALLOWED_CONTENT_TYPES = {
    "text/csv",
    "application/csv",
    "text/x-csv",
    "application/x-csv",
    "text/comma-separated-values",
    "text/x-comma-separated-values",
    "text/plain",
    "application/vnd.ms-excel",  # sent by Windows browsers for .csv
    "application/octet-stream",  # generic fallback some clients use
}
MULTIPART_OVERHEAD = 64 * 1024  # headers/boundaries allowance on top of the file limit
MAX_REPORTED_ROWS = 5


@dataclass
class _Part:
    headers: dict[str, bytes] = field(default_factory=dict)
    name: Optional[str] = None
    filename: Optional[str] = None
    content_type: Optional[str] = None
    data: bytearray = field(default_factory=bytearray)


@dataclass
class UploadedFile:
    filename: str
    content_type: str
    data: bytes


def _too_large(limit_mb: float) -> HTTPException:
    return HTTPException(status_code=413, detail=f"File too large: the limit is {limit_mb:g} MB")


def _check_file_headers(part: _Part) -> None:
    filename = part.filename or ""
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=415, detail="Unsupported file type: only .csv files are accepted")
    ctype = (part.content_type or "application/octet-stream").split(";")[0].strip().lower()
    if ctype not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail=f"Unsupported content type '{ctype}': upload a CSV file")


async def read_csv_upload(
    content_type_header: Optional[str],
    content_length_header: Optional[str],
    stream: AsyncIterator[bytes],
    max_bytes: int,
    limit_mb: float,
    field_name: str = "file",
) -> UploadedFile:
    """Stream a multipart/form-data body and return the CSV file part held in memory."""
    ctype, params = parse_options_header(content_type_header or "")
    if ctype != b"multipart/form-data" or not params.get(b"boundary"):
        raise HTTPException(status_code=415, detail="Expected a multipart/form-data upload with a 'file' field")
    body_limit = max_bytes + MULTIPART_OVERHEAD
    if content_length_header:
        try:
            if int(content_length_header) > body_limit:
                raise _too_large(limit_mb)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid Content-Length header") from None

    parts: list[_Part] = []
    current: dict[str, object] = {"part": None, "hfield": b"", "hvalue": b""}
    target: dict[str, Optional[_Part]] = {"file": None}

    def on_part_begin() -> None:
        current["part"] = _Part()

    def on_header_field(data: bytes, start: int, end: int) -> None:
        current["hfield"] = current["hfield"] + data[start:end]  # type: ignore[operator]

    def on_header_value(data: bytes, start: int, end: int) -> None:
        current["hvalue"] = current["hvalue"] + data[start:end]  # type: ignore[operator]

    def on_header_end() -> None:
        part: _Part = current["part"]  # type: ignore[assignment]
        part.headers[bytes(current["hfield"]).decode("latin-1").lower()] = bytes(current["hvalue"])  # type: ignore[arg-type]
        current["hfield"], current["hvalue"] = b"", b""

    def on_headers_finished() -> None:
        part: _Part = current["part"]  # type: ignore[assignment]
        _, disp = parse_options_header(part.headers.get("content-disposition", b""))
        part.name = disp.get(b"name", b"").decode("utf-8", "replace") or None
        fname = disp.get(b"filename")
        part.filename = fname.decode("utf-8", "replace") if fname is not None else None
        ct = part.headers.get("content-type")
        part.content_type = ct.decode("latin-1") if ct else None
        if part.name == field_name and part.filename is not None:
            if target["file"] is not None:
                raise HTTPException(status_code=400, detail="Upload exactly one file")
            _check_file_headers(part)  # reject before reading any file data
            target["file"] = part

    def on_part_data(data: bytes, start: int, end: int) -> None:
        part: _Part = current["part"]  # type: ignore[assignment]
        if part is target["file"]:
            part.data.extend(data[start:end])
            if len(part.data) > max_bytes:
                raise _too_large(limit_mb)
        elif len(part.data) + (end - start) <= 4096:  # small non-file fields only
            part.data.extend(data[start:end])

    def on_part_end() -> None:
        parts.append(current["part"])  # type: ignore[arg-type]

    parser = MultipartParser(
        params[b"boundary"],
        callbacks={
            "on_part_begin": on_part_begin,
            "on_header_field": on_header_field,
            "on_header_value": on_header_value,
            "on_header_end": on_header_end,
            "on_headers_finished": on_headers_finished,
            "on_part_data": on_part_data,
            "on_part_end": on_part_end,
        },
    )
    received = 0
    try:
        async for chunk in stream:
            received += len(chunk)
            if received > body_limit:
                raise _too_large(limit_mb)
            if chunk:
                parser.write(chunk)
        parser.finalize()
    except FormParserError:
        raise HTTPException(status_code=400, detail="Malformed multipart body") from None

    file_part = target["file"]
    if file_part is None:
        raise HTTPException(status_code=422, detail="No file uploaded: send the CSV in a multipart field named 'file'")
    return UploadedFile(
        filename=file_part.filename or "",
        content_type=file_part.content_type or "",
        data=bytes(file_part.data),
    )


@dataclass
class ParsedBatch:
    features: pd.DataFrame
    labels: Optional[np.ndarray]


def _row_list(mask: pd.Series) -> str:
    rows = (np.flatnonzero(mask.to_numpy()) + 1).tolist()  # 1-based data rows (header excluded)
    shown = ", ".join(str(r) for r in rows[:MAX_REPORTED_ROWS])
    more = f" (+{len(rows) - MAX_REPORTED_ROWS} more)" if len(rows) > MAX_REPORTED_ROWS else ""
    return shown + more


def parse_batch_csv(data: bytes, max_rows: int) -> ParsedBatch:
    """Parse and validate an uploaded CSV. Raises HTTPException (413/422) with clear messages."""
    if not data.strip():
        raise HTTPException(status_code=422, detail="The CSV file is empty")
    try:
        df = pd.read_csv(
            io.BytesIO(data),
            dtype=str,
            encoding="utf-8-sig",
            nrows=max_rows + 1,
            skipinitialspace=True,
        )
    except UnicodeDecodeError:
        raise HTTPException(status_code=422, detail="The CSV must be UTF-8 encoded text") from None
    except (pd.errors.ParserError, pd.errors.EmptyDataError, ValueError) as exc:
        logger.info("CSV parse error: %s", type(exc).__name__)
        raise HTTPException(status_code=422, detail="Could not parse the file as CSV") from None

    df.columns = [str(c).strip().strip('"') for c in df.columns]
    if len(df) > max_rows:
        raise HTTPException(status_code=413, detail=f"Too many rows: the limit is {max_rows} rows per batch")
    if len(df) == 0:
        raise HTTPException(status_code=422, detail="The CSV has a header but no data rows")
    if len(set(df.columns)) != len(df.columns):
        raise HTTPException(status_code=422, detail="The CSV contains duplicate column names")
    missing = [c for c in FEATURE_COLUMNS if c not in df.columns]
    if missing:
        raise HTTPException(status_code=422, detail=f"Missing required columns: {', '.join(missing)}")

    numeric = pd.DataFrame(
        {c: pd.to_numeric(df[c].str.strip(), errors="coerce") for c in FEATURE_COLUMNS}
    ).astype("float64")
    problems: list[str] = []
    for column in FEATURE_COLUMNS:
        values = numeric[column]
        bad = ~np.isfinite(values)
        if bad.any():
            problems.append(f"{column} has missing/non-numeric/infinite values in rows {_row_list(bad)}")
            continue
        if column in PCA_COLUMNS:
            out = values.abs() > V_LIMIT
            rule = f"|{column}| <= {V_LIMIT:g}"
        else:
            out = values < 0
            rule = f"{column} >= 0"
        if out.any():
            problems.append(f"{column} must satisfy {rule} (rows {_row_list(out)})")
    if problems:
        shown = "; ".join(problems[:MAX_REPORTED_ROWS])
        more = f"; and {len(problems) - MAX_REPORTED_ROWS} more column(s)" if len(problems) > MAX_REPORTED_ROWS else ""
        raise HTTPException(status_code=422, detail=f"Invalid values (data row numbers, header excluded): {shown}{more}")

    labels = None
    if TARGET_COLUMN in df.columns:
        raw = pd.to_numeric(df[TARGET_COLUMN].str.strip(), errors="coerce").astype("float64")
        bad = ~raw.isin([0.0, 1.0])
        if bad.any():
            raise HTTPException(
                status_code=422,
                detail=f"Column {TARGET_COLUMN} must contain only 0 or 1 (rows {_row_list(bad)})",
            )
        labels = raw.to_numpy().astype(int)
    return ParsedBatch(features=numeric, labels=labels)


def evaluate(labels: np.ndarray, predicted_fraud: np.ndarray) -> dict:
    """Precision/recall/F1/accuracy and confusion matrix. Undefined ratios (0/0) are null."""
    y = labels.astype(bool)
    yhat = predicted_fraud.astype(bool)
    tp = int(np.sum(y & yhat))
    tn = int(np.sum(~y & ~yhat))
    fp = int(np.sum(~y & yhat))
    fn = int(np.sum(y & ~yhat))

    def ratio(num: int, den: int) -> Optional[float]:
        return round(num / den, 6) if den else None

    precision = ratio(tp, tp + fp)
    recall = ratio(tp, tp + fn)
    f1 = ratio(2 * tp, 2 * tp + fp + fn)
    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "accuracy": ratio(tp + tn, len(y)),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "support": {"fraud": int(y.sum()), "legitimate": int((~y).sum())},
    }
