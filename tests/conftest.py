"""Root-level QA tests (end-to-end integration, cross-implementation checks).

Run from the project root with the backend virtualenv::

    backend\\.venv\\Scripts\\python -m pytest tests -q

``backend/`` is put on ``sys.path`` (also via ``pythonpath`` in the root ``pytest.ini``) so ``app``
and ``ml`` import exactly as they do when the API runs from ``backend/``. Everything these tests
train or store lives in pytest's ``tmp_path``; nothing is written to ``backend/artifacts``,
``backend/data`` or ``docs``. Shared helpers live in ``qa_helpers.py`` (a unique module name, so it
never clashes with ``backend/tests/conftest.py`` when both suites run in one session).
"""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Re-exported so ``from conftest import make_synthetic_creditcard`` (backend/tests/test_ml_pipeline.py)
# keeps working when both suites share one session and this conftest is the last one imported.
from qa_helpers import make_synthetic_creditcard  # noqa: E402,F401
