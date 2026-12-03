"""Risk-level / prediction / confidence rules must be identical everywhere (architecture.md section 5).

Implementations compared against a verbatim transcription of the contract table:

* ``backend/app/utils/risk.py``        (API, stored in SQLite)
* ``backend/ml/predict.py``            (CLI / library predictor)
* ``frontend/src/components/ui/semantic.ts`` ``getRiskLevel`` (UI previews and probability meter),
  executed with Node after extracting the function from the TypeScript source.

The grid deliberately includes thresholds below 0.10 and above 0.90 and every boundary value.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess

import pytest

from qa_helpers import FRONTEND_DIR
from app.utils import risk as app_risk
from ml import predict as ml_predict

THRESHOLDS = [0.001, 0.01, 0.05, 0.0999, 0.1, 0.1001, 0.2, 0.42, 0.5, 0.8999, 0.9, 0.9001, 0.95, 0.999]
PROBS = [0.0, 0.0005, 0.001, 0.009, 0.01, 0.0499, 0.05, 0.0999, 0.1, 0.1001, 0.2, 0.42, 0.4999, 0.5,
         0.8999, 0.9, 0.9001, 0.95, 0.999, 1.0]
GRID = [(p, t) for t in THRESHOLDS for p in sorted(set(PROBS + [t]))]


def contract_risk(p: float, t: float) -> str:
    """architecture.md section 5, transcribed literally. Exactly one row must match."""
    rules = {
        "LOW": p < 0.10 and p < t,
        "MEDIUM": 0.10 <= p < t,
        "HIGH": t <= p < 0.90,
        "CRITICAL": p >= 0.90 and p >= t,
    }
    matched = [k for k, v in rules.items() if v]
    assert len(matched) == 1, f"contract table is not a partition at p={p}, t={t}: {matched}"
    return matched[0]


@pytest.mark.parametrize(("p", "t"), GRID)
def test_app_and_ml_risk_levels_match_contract(p, t):
    expected = contract_risk(p, t)
    assert app_risk.risk_level(p, t) == expected
    assert ml_predict.risk_level(p, t) == expected


@pytest.mark.parametrize(("p", "t"), GRID)
def test_app_and_ml_prediction_and_confidence_match(p, t):
    fraud = p >= t
    assert app_risk.is_fraud(p, t) is fraud
    assert app_risk.prediction_label(p, t) == ("FRAUD" if fraud else "LEGITIMATE")
    assert app_risk.confidence(p, t) == pytest.approx(p if fraud else 1 - p)
    assert ml_predict.confidence(p, fraud) == pytest.approx(app_risk.confidence(p, t))


def test_low_threshold_edge_cases():
    # t < 0.10: anything at/above t is already FRAUD -> at least HIGH, never LOW/MEDIUM.
    assert app_risk.risk_level(0.05, 0.05) == "HIGH"
    assert app_risk.risk_level(0.049, 0.05) == "LOW"
    assert app_risk.risk_level(0.09, 0.05) == "HIGH"
    # t > 0.90: p in [0.90, t) is LEGITIMATE and therefore MEDIUM, not CRITICAL.
    assert app_risk.risk_level(0.93, 0.95) == "MEDIUM"
    assert app_risk.risk_level(0.95, 0.95) == "CRITICAL"


def _extract_ts_function(source: str) -> str:
    m = re.search(
        r"export function getRiskLevel\(\s*(\w+)\s*:\s*number\s*,\s*(\w+)\s*:\s*number\s*\)\s*:\s*RiskLevel\s*\{(.*?)\n\}",
        source,
        re.DOTALL,
    )
    assert m, "getRiskLevel(p: number, threshold: number): RiskLevel not found in semantic.ts"
    p_name, t_name, body = m.groups()
    assert not re.search(r"\bas\s+\w|<\w+>", body), "unexpected TypeScript syntax in getRiskLevel body"
    return f"function getRiskLevel({p_name}, {t_name}) {{{body}\n}}"


def test_frontend_get_risk_level_matches_contract():
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed")
    source = (FRONTEND_DIR / "src" / "components" / "ui" / "semantic.ts").read_text(encoding="utf-8")
    fn = _extract_ts_function(source)
    script = (
        fn
        + "\nconst grid = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        + "\nprocess.stdout.write(JSON.stringify(grid.map(([p, t]) => getRiskLevel(p, t))));"
    )
    proc = subprocess.run([node, "-e", script], input=json.dumps(GRID), capture_output=True, text=True, timeout=60)
    assert proc.returncode == 0, proc.stderr
    got = json.loads(proc.stdout)
    mismatches = [(p, t, g, contract_risk(p, t)) for (p, t), g in zip(GRID, got) if g != contract_risk(p, t)]
    assert not mismatches, f"frontend getRiskLevel differs from the contract: {mismatches[:10]}"
