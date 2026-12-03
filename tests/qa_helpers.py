"""Paths and the TEST-ONLY synthetic dataset generator shared by the root QA tests."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"
DOCS_DIR = ROOT / "docs"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_backend_conftest():
    """Import ``backend/tests/conftest.py`` under a private name to reuse its synthetic generator."""
    spec = importlib.util.spec_from_file_location(
        "_fraudshield_backend_conftest", BACKEND_DIR / "tests" / "conftest.py"
    )
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


#: ``make_synthetic_creditcard(n_rows, fraud_ratio, n_duplicates, n_fraud_duplicates, seed)`` - a
#: small FAKE table with the 31-column Kaggle schema. Write it to ``tmp_path`` only.
make_synthetic_creditcard = _load_backend_conftest().make_synthetic_creditcard
