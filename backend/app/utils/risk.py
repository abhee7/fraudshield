"""Risk levels and confidence, implementing architecture.md section 5 exactly.

Let ``p = P(fraud)`` and ``t`` the model's decision threshold:

* LOW       ``p < 0.10`` and ``p < t``
* MEDIUM    ``0.10 <= p < t``
* HIGH      ``t <= p < 0.90``
* CRITICAL  ``p >= 0.90`` and ``p >= t``

``prediction`` is FRAUD iff ``p >= t``; ``confidence`` is ``p`` for FRAUD else ``1 - p``.
"""
from __future__ import annotations

FRAUD = "FRAUD"
LEGITIMATE = "LEGITIMATE"
RISK_LEVELS = ("LOW", "MEDIUM", "HIGH", "CRITICAL")


def is_fraud(p: float, t: float) -> bool:
    return p >= t


def prediction_label(p: float, t: float) -> str:
    return FRAUD if is_fraud(p, t) else LEGITIMATE


def risk_level(p: float, t: float) -> str:
    if p >= t:
        return "CRITICAL" if p >= 0.90 else "HIGH"
    return "LOW" if p < 0.10 else "MEDIUM"


def confidence(p: float, t: float) -> float:
    return p if is_fraud(p, t) else 1.0 - p
