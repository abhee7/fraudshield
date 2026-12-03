"""Verify (and optionally download) the real Kaggle credit-card fraud dataset.

Usage (from ``backend/``)::

    python -m ml.data_check               # verify backend/data/raw/creditcard.csv
    python -m ml.data_check --download    # download via Kaggle API if credentials exist, then verify
    python -m ml.data_check --path other.csv

Exit codes: 0 = dataset present and valid, 1 = missing or invalid, 2 = download failed.

Credentials (any one of these; they are never printed or stored):

* legacy API key: ``%USERPROFILE%\\.kaggle\\kaggle.json`` (or ``$KAGGLE_CONFIG_DIR``) or the
  ``KAGGLE_USERNAME`` + ``KAGGLE_KEY`` environment variables;
* API token (kaggle client >= 1.8): the ``KAGGLE_API_TOKEN`` environment variable (the token or a
  path to a file holding it) or ``~/.kaggle/access_token`` (``access_token.txt`` also accepted);
* OAuth login cached by ``kaggle auth login`` (``~/.kaggle/credentials.json``; CLI download only).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import urlparse

import pandas as pd

from ml.config import (
    DATASET_URL,
    EXPECTED_COLUMNS,
    EXPECTED_FRAUD,
    EXPECTED_LEGIT,
    EXPECTED_ROWS,
    KAGGLE_DATASET,
    RAW_CSV,
    TARGET_COLUMN,
)
from ml.preprocessing import manual_download_instructions, schema_issues

CSV_NAME = "creditcard.csv"
KAGGLE_DOWNLOAD_URL = f"https://www.kaggle.com/api/v1/datasets/download/{KAGGLE_DATASET}"

__all__ = [
    "dataset_available",
    "download_dataset",
    "file_sha256",
    "format_report",
    "kaggle_credential_sources",
    "kaggle_credentials_available",
    "main",
    "verify_dataset",
]


# --------------------------------------------------------------------------------------------
# Verification
# --------------------------------------------------------------------------------------------
def dataset_available(path: Path | str = RAW_CSV) -> bool:
    """True if the dataset file exists and is non-empty (does not validate content)."""
    p = Path(path)
    return p.is_file() and p.stat().st_size > 0


def file_sha256(path: Path | str, chunk_size: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(chunk_size), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_dataset(path: Path | str = RAW_CSV) -> dict:
    """Check the CSV against the dataset contract and return a report (never raises for bad data).

    Keys: ok, path, exists, size_bytes, sha256, rows, columns, column_names_ok, dtypes_ok,
    class_values_ok, fraud, legit, fraud_pct, missing_values, expected, counts_match_expected,
    issues (fatal problems -> ok=False), warnings (e.g. counts differ from the published ones).
    """
    p = Path(path)
    report: dict = {
        "ok": False,
        "path": str(p),
        "exists": p.is_file(),
        "size_bytes": None,
        "sha256": None,
        "rows": None,
        "columns": None,
        "column_names_ok": False,
        "dtypes_ok": False,
        "class_values_ok": False,
        "fraud": None,
        "legit": None,
        "fraud_pct": None,
        "missing_values": None,
        "expected": {"rows": EXPECTED_ROWS, "fraud": EXPECTED_FRAUD, "legit": EXPECTED_LEGIT,
                     "columns": len(EXPECTED_COLUMNS)},
        "counts_match_expected": False,
        "issues": [],
        "warnings": [],
    }
    if not report["exists"]:
        report["issues"].append(f"file not found: {p}")
        return report
    report["size_bytes"] = p.stat().st_size
    if report["size_bytes"] == 0:
        report["issues"].append("file is empty")
        return report

    report["sha256"] = file_sha256(p)
    try:
        df = pd.read_csv(p)
    except Exception as exc:  # noqa: BLE001 - report any parse error instead of crashing
        report["issues"].append(f"could not parse CSV: {type(exc).__name__}: {exc}")
        return report

    report["rows"] = int(len(df))
    report["columns"] = int(df.shape[1])
    issues = schema_issues(df)
    report["issues"].extend(issues)
    report["column_names_ok"] = [str(c) for c in df.columns] == EXPECTED_COLUMNS
    report["dtypes_ok"] = not any(i.startswith("non-numeric") for i in issues)
    report["class_values_ok"] = TARGET_COLUMN in df.columns and not any(
        i.startswith(f"'{TARGET_COLUMN}'") for i in issues
    )
    report["missing_values"] = int(df.isna().sum().sum())
    if report["missing_values"]:
        report["warnings"].append(f"{report['missing_values']} missing values found")

    if report["class_values_ok"]:
        target = pd.to_numeric(df[TARGET_COLUMN]).astype(int)
        report["fraud"] = int((target == 1).sum())
        report["legit"] = int((target == 0).sum())
        report["fraud_pct"] = round(100.0 * report["fraud"] / max(len(df), 1), 4)
        observed = (report["rows"], report["fraud"], report["legit"])
        expected = (EXPECTED_ROWS, EXPECTED_FRAUD, EXPECTED_LEGIT)
        report["counts_match_expected"] = observed == expected
        if not report["counts_match_expected"]:
            report["warnings"].append(
                "counts differ from the published dataset: "
                f"rows={observed[0]:,} (expected {expected[0]:,}), "
                f"fraud={observed[1]:,} (expected {expected[1]:,}), "
                f"legit={observed[2]:,} (expected {expected[2]:,}). "
                "Is this the original, unmodified Kaggle file?"
            )
    report["ok"] = not report["issues"]
    return report


def format_report(report: dict) -> str:
    """Render a verification report as plain ASCII text."""
    def fmt(v):
        return f"{v:,}" if isinstance(v, int) and not isinstance(v, bool) else str(v)

    exp = report["expected"]
    lines = [
        "FraudShield dataset check",
        "=" * 60,
        f"Path        : {report['path']}",
        f"Exists      : {report['exists']}",
    ]
    if report["exists"]:
        size = report["size_bytes"]
        lines += [
            f"Size        : {size / 1e6:.1f} MB" if size else "Size        : 0",
            f"SHA-256     : {report['sha256']}",
            f"Rows        : {fmt(report['rows'])}  (expected {exp['rows']:,})",
            f"Columns     : {fmt(report['columns'])}  (expected {exp['columns']}, order ok: {report['column_names_ok']})",
            f"Numeric     : {report['dtypes_ok']}",
            f"Class 0/1   : {report['class_values_ok']}",
            f"Fraud       : {fmt(report['fraud'])}  (expected {exp['fraud']:,})",
            f"Legit       : {fmt(report['legit'])}  (expected {exp['legit']:,})",
            f"Fraud %     : {report['fraud_pct']}",
            f"Missing     : {fmt(report['missing_values'])}",
        ]
    for w in report["warnings"]:
        lines.append(f"WARNING     : {w}")
    for i in report["issues"]:
        lines.append(f"ERROR       : {i}")
    lines.append("-" * 60)
    lines.append("RESULT      : " + ("OK - dataset is valid" if report["ok"] else "FAILED"))
    return "\n".join(lines)


# --------------------------------------------------------------------------------------------
# Download (optional)
# --------------------------------------------------------------------------------------------
def _kaggle_config_dir() -> Path:
    env_dir = os.environ.get("KAGGLE_CONFIG_DIR")
    return Path(env_dir) if env_dir else Path.home() / ".kaggle"


def _read_credentials() -> tuple[str, str] | None:
    """Return (username, key) or None. Never log the result."""
    user, key = os.environ.get("KAGGLE_USERNAME"), os.environ.get("KAGGLE_KEY")
    if user and key:
        return user, key
    cfg = _kaggle_config_dir() / "kaggle.json"
    if cfg.is_file():
        try:
            data = json.loads(cfg.read_text(encoding="utf-8"))
            if data.get("username") and data.get("key"):
                return str(data["username"]), str(data["key"])
        except (OSError, ValueError):
            return None
    return None


def _kaggle_dirs() -> list[Path]:
    """Folders the kaggle client looks in: ``$KAGGLE_CONFIG_DIR`` (if set) and ``~/.kaggle``."""
    dirs = [_kaggle_config_dir(), Path.home() / ".kaggle"]
    return list(dict.fromkeys(dirs))


def _read_token_file(path: Path) -> str | None:
    try:
        token = path.read_text(encoding="utf-8").strip()
    except (OSError, ValueError):
        return None
    return token or None


def _read_access_token() -> tuple[str, str] | None:
    """Return (token, source description) for a kaggle >= 1.8 API token, or None. Never log the token.

    Mirrors the kaggle client: ``KAGGLE_API_TOKEN`` (value, or path to a file) first, then
    ``access_token`` / ``access_token.txt`` in the Kaggle config folder.
    """
    env_token = (os.environ.get("KAGGLE_API_TOKEN") or "").strip()
    if env_token:
        try:
            is_file = Path(env_token).is_file()
        except (OSError, ValueError):
            is_file = False
        token = _read_token_file(Path(env_token)) if is_file else env_token
        if token:
            return token, "KAGGLE_API_TOKEN environment variable"
    for folder in _kaggle_dirs():
        for name in ("access_token", "access_token.txt"):
            token = _read_token_file(folder / name)
            if token:
                return token, f"{folder / name}"
    return None


def _oauth_credentials_file() -> Path | None:
    """``credentials.json`` written by ``kaggle auth login`` (only usable through the kaggle CLI)."""
    for folder in _kaggle_dirs():
        path = folder / "credentials.json"
        if path.is_file() and path.stat().st_size > 0:
            return path
    return None


def kaggle_credential_sources() -> list[str]:
    """Human-readable list of the credential sources found (never the secrets themselves)."""
    sources = []
    if os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY"):
        sources.append("KAGGLE_USERNAME/KAGGLE_KEY environment variables")
    elif _read_credentials() is not None:
        sources.append(str(_kaggle_config_dir() / "kaggle.json"))
    token = _read_access_token()
    if token is not None:
        sources.append(token[1])
    oauth = _oauth_credentials_file()
    if oauth is not None:
        sources.append(f"{oauth} (kaggle auth login)")
    return sources


def kaggle_credentials_available() -> bool:
    return bool(kaggle_credential_sources())


def _redact(text: str, secrets: tuple[str, ...]) -> str:
    for s in secrets:
        if s:
            text = text.replace(s, "***")
    return text


def _find_csv(folder: Path) -> Path | None:
    for candidate in folder.rglob(CSV_NAME):
        if candidate.is_file():
            return candidate
    for archive in folder.rglob("*.zip"):
        extracted = _extract_csv_from_zip(archive, folder / "extracted")
        if extracted:
            return extracted
    return None


def _extract_csv_from_zip(archive: Path, out_dir: Path) -> Path | None:
    """Extract only ``creditcard.csv`` from an (untrusted) zip to a fixed file name."""
    out_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive) as zf:
        members = [m for m in zf.infolist() if Path(m.filename).name == CSV_NAME and not m.is_dir()]
        if not members:
            return None
        target = out_dir / CSV_NAME
        with zf.open(members[0]) as src, open(target, "wb") as dst:
            shutil.copyfileobj(src, dst)
        return target


def _download_with_cli(tmp: Path) -> tuple[bool, str]:
    """Try the official Kaggle CLI (``kaggle`` executable or the installed package)."""
    exe = shutil.which("kaggle")
    if exe is None:
        candidate = Path(sys.executable).with_name("kaggle.exe" if os.name == "nt" else "kaggle")
        exe = str(candidate) if candidate.is_file() else None
    cmd_tail = ["datasets", "download", "-d", KAGGLE_DATASET, "-p", str(tmp), "--unzip"]
    cmd = [exe, *cmd_tail] if exe else [sys.executable, "-c", "from kaggle.cli import main; main()", *cmd_tail]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    except (OSError, subprocess.SubprocessError) as exc:
        return False, f"{type(exc).__name__}: {exc}"
    output = (proc.stdout or "") + (proc.stderr or "")
    return proc.returncode == 0, output.strip()[-800:]


class _StripAuthOnCrossHostRedirect(urllib.request.HTTPRedirectHandler):
    """Kaggle redirects to a signed storage URL: never forward credentials to another host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new is not None and urlparse(newurl).netloc != urlparse(req.full_url).netloc:
            new.remove_header("Authorization")
        return new


def _download_with_http(tmp: Path, user: str, key: str) -> tuple[bool, str]:
    """Fallback: Kaggle public REST API (same endpoint the CLI uses), HTTP basic auth."""
    token = base64.b64encode(f"{user}:{key}".encode()).decode()
    return _http_download(tmp, f"Basic {token}")


def _download_with_token(tmp: Path, token: str) -> tuple[bool, str]:
    """Fallback for kaggle >= 1.8 API tokens: same REST endpoint, ``Authorization: Bearer``."""
    return _http_download(tmp, f"Bearer {token}")


def _http_download(tmp: Path, authorization: str) -> tuple[bool, str]:
    req = urllib.request.Request(
        KAGGLE_DOWNLOAD_URL,
        headers={"Authorization": authorization, "User-Agent": "fraudshield-data-check/1.0"},
    )
    archive = tmp / "creditcardfraud.zip"
    opener = urllib.request.build_opener(_StripAuthOnCrossHostRedirect())
    try:
        with opener.open(req, timeout=120) as resp, open(archive, "wb") as fh:
            shutil.copyfileobj(resp, fh, length=1 << 20)
    except Exception as exc:  # noqa: BLE001
        return False, f"{type(exc).__name__}: {exc}"
    if not zipfile.is_zipfile(archive):
        return False, "downloaded file is not a zip archive"
    return True, f"downloaded {archive.stat().st_size / 1e6:.1f} MB"


def download_dataset(dest: Path | str = RAW_CSV, force: bool = False) -> Path:
    """Download ``mlg-ulb/creditcardfraud`` into a fresh temp dir and move the CSV to ``dest``.

    Raises ``PermissionError`` if no Kaggle credentials exist, ``RuntimeError`` if the download
    fails, ``FileExistsError`` if ``dest`` exists and ``force`` is False.
    """
    dest = Path(dest)
    if dest.exists() and not force:
        raise FileExistsError(f"{dest} already exists (use --force to re-download)")
    creds = _read_credentials()
    access = _read_access_token()
    oauth = _oauth_credentials_file()
    if creds is None and access is None and oauth is None:
        raise PermissionError("no Kaggle credentials found")
    secrets: tuple[str, ...] = (*(creds or ()), *((access[0],) if access else ()))

    tmp = Path(tempfile.mkdtemp(prefix="fraudshield_kaggle_"))
    try:
        print(f"Downloading {KAGGLE_DATASET} via Kaggle CLI into a temporary directory ...")
        ok, log = _download_with_cli(tmp)
        csv = _find_csv(tmp) if ok else None
        if csv is None:
            print("Kaggle CLI unavailable or failed: " + _redact(log, secrets)[-300:])
            if creds is not None or access is not None:
                print("Falling back to the Kaggle REST API ...")
                if creds is not None:
                    http_ok, http_log = _download_with_http(tmp, *creds)
                else:
                    http_ok, http_log = _download_with_token(tmp, access[0])
                print(_redact(http_log, secrets))
                csv = _find_csv(tmp) if http_ok else None
            else:
                print("Only an OAuth login (kaggle auth login) was found; it works through the Kaggle CLI only. "
                      "Re-run 'kaggle auth login' or create an API token (KAGGLE_API_TOKEN).")
        if csv is None:
            raise RuntimeError("download failed or archive did not contain creditcard.csv")
        dest.parent.mkdir(parents=True, exist_ok=True)
        partial = dest.with_name(dest.name + ".part")
        shutil.move(str(csv), partial)
        os.replace(partial, dest)
        print(f"Saved dataset to {dest}")
        return dest
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# --------------------------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------------------------
def _credential_instructions() -> str:
    return (
        "No Kaggle API credentials found, so the dataset cannot be downloaded automatically.\n"
        f"Download it manually from {DATASET_URL}\n"
        "  1. Sign in to Kaggle and click 'Download' on the dataset page\n"
        "  2. Unzip creditcardfraud.zip\n"
        f"  3. Place creditcard.csv at: {RAW_CSV}\n"
        "Or enable the API: create a token at https://www.kaggle.com/settings (API section), then either\n"
        "  - set the KAGGLE_API_TOKEN environment variable, or save the token as %USERPROFILE%\\.kaggle\\access_token\n"
        "    (new-style API token, kaggle client >= 1.8), or\n"
        "  - save a legacy kaggle.json in %USERPROFILE%\\.kaggle\\ (or set KAGGLE_USERNAME and KAGGLE_KEY), or\n"
        "  - run 'kaggle auth login' (OAuth, uses the Kaggle CLI),\n"
        "then run: python -m ml.data_check --download"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ml.data_check", description=__doc__.split("\n")[0])
    parser.add_argument("--path", type=Path, default=RAW_CSV, help=f"CSV path (default {RAW_CSV})")
    parser.add_argument("--download", action="store_true", help="download from Kaggle if credentials exist")
    parser.add_argument("--force", action="store_true", help="with --download: overwrite an existing file")
    parser.add_argument("--json", action="store_true", help="print the report as JSON")
    args = parser.parse_args(argv)

    if args.download:
        if dataset_available(args.path) and not args.force:
            print(f"Dataset already present at {args.path}; skipping download (use --force to re-download).")
        elif not kaggle_credentials_available():
            print(_credential_instructions())
            return 2
        else:
            print("Kaggle credentials found in: " + "; ".join(kaggle_credential_sources()))
            try:
                download_dataset(args.path, force=args.force)
            except Exception as exc:  # noqa: BLE001
                print(f"Download failed: {type(exc).__name__}: {exc}")
                print(manual_download_instructions(args.path))
                return 2

    report = verify_dataset(args.path)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(format_report(report))
        if not report["exists"]:
            print()
            print(manual_download_instructions(args.path))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
