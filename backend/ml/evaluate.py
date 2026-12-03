"""Evaluation metrics, threshold selection and evaluation figures (ML Engineer agent).

Public API (used by ``ml.train`` and the tests)::

    compute_metrics(y_true, proba, threshold) -> dict
    roc_points(y_true, proba, max_points=200) -> [{"fpr", "tpr"}]
    pr_points(y_true, proba, max_points=200)  -> [{"recall", "precision"}]
    downsample_curve(x, y, max_points=200, names=("x", "y")) -> list[dict]
    select_threshold(y_true, proba, beta=2.0) -> (threshold, info)
    plot_confusion_matrices / plot_roc_curves / plot_pr_curves / plot_model_comparison /
    plot_feature_importance / plot_threshold_curve / plot_imbalance_experiments

All returned dicts contain plain Python types only (no numpy scalars, no NaN: undefined values
become ``None``) so they can be written with ``json.dumps(..., allow_nan=False)``.

Figures are drawn with the object-oriented matplotlib API on an Agg canvas
(``matplotlib.figure.Figure`` + ``FigureCanvasAgg``), so no display is needed and the global
pyplot backend is never touched. File names start with ``eval_`` (EDA figures use ``eda_``).
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)

MAX_CURVE_POINTS = 200
THRESHOLD_MIN = 0.001   # keep the decision threshold strictly inside (0, 1)
THRESHOLD_MAX = 0.999
FIG_DPI = 120

# Same dark palette as the EDA figures (readable in the dark UI and when printed).
STYLE = {
    "bg": "#0f172a",
    "panel": "#111c33",
    "text": "#e2e8f0",
    "muted": "#94a3b8",
    "grid": "#334155",
    "legit": "#38bdf8",
    "fraud": "#f43f5e",
    "accent": "#fbbf24",
}
MODEL_COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#f43f5e", "#f97316"]

FIGURE_FILES = {
    "confusion_matrices": "eval_confusion_matrices.png",
    "roc_curves": "eval_roc_curves.png",
    "pr_curves": "eval_pr_curves.png",
    "model_comparison": "eval_model_comparison.png",
    "feature_importance": "eval_feature_importance.png",
    "threshold_curve": "eval_threshold_curve.png",
    "imbalance_experiments": "eval_imbalance_experiments.png",
}

__all__ = [
    "FIGURE_FILES",
    "MAX_CURVE_POINTS",
    "compute_metrics",
    "downsample_curve",
    "plot_confusion_matrices",
    "plot_feature_importance",
    "plot_imbalance_experiments",
    "plot_model_comparison",
    "plot_pr_curves",
    "plot_roc_curves",
    "plot_threshold_curve",
    "pr_points",
    "roc_points",
    "select_threshold",
    "threshold_sweep",
    "to_plain",
]


# --------------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------------
def _f(x, nd: int = 6) -> float | None:
    """Plain rounded float, or None for NaN/inf/None."""
    if x is None:
        return None
    x = float(x)
    return round(x, nd) if math.isfinite(x) else None


def _plain(obj):
    """Recursively convert numpy types to Python types; NaN/inf -> None."""
    if isinstance(obj, dict):
        return {str(k): _plain(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_plain(v) for v in obj]
    if isinstance(obj, (bool, np.bool_)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        return _f(obj)
    return obj


to_plain = _plain  # public alias used by ml.train


def _arrays(y_true, proba) -> tuple[np.ndarray, np.ndarray]:
    y = np.asarray(y_true).astype(int).ravel()
    p = np.asarray(proba, dtype=float).ravel()
    if y.shape != p.shape:
        raise ValueError(f"y_true and proba have different lengths ({y.size} vs {p.size})")
    if not np.all(np.isfinite(p)):
        raise ValueError("proba contains non-finite values")
    return y, p


def _both_classes(y: np.ndarray) -> bool:
    return np.unique(y).size == 2


# --------------------------------------------------------------------------------------------
# Metrics
# --------------------------------------------------------------------------------------------
def compute_metrics(y_true, proba, threshold: float) -> dict:
    """Classification metrics for ``P(fraud) = proba`` and decision rule ``proba >= threshold``.

    Returns accuracy, precision, recall, f1, roc_auc, pr_auc (= average precision),
    false_positive_rate, confusion_matrix {tn, fp, fn, tp}, classification_report
    (sklearn ``output_dict``, classes named "Legitimate" / "Fraud"), threshold, support counts.
    Threshold-free metrics (roc_auc, pr_auc) are ``None`` when only one class is present.
    """
    y, p = _arrays(y_true, proba)
    y_pred = (p >= threshold).astype(int)
    tn, fp, fn, tp = (int(v) for v in confusion_matrix(y, y_pred, labels=[0, 1]).ravel())
    report = classification_report(
        y, y_pred, labels=[0, 1], target_names=["Legitimate", "Fraud"], output_dict=True, zero_division=0
    )
    both = _both_classes(y)
    return {
        "threshold": _f(threshold),
        "accuracy": _f(accuracy_score(y, y_pred)),
        "precision": _f(precision_score(y, y_pred, zero_division=0)),
        "recall": _f(recall_score(y, y_pred, zero_division=0)),
        "f1": _f(f1_score(y, y_pred, zero_division=0)),
        "roc_auc": _f(roc_auc_score(y, p)) if both else None,
        "pr_auc": _f(average_precision_score(y, p)) if both else None,
        "false_positive_rate": _f(fp / (fp + tn)) if (fp + tn) else 0.0,
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "classification_report": _plain(report),
        "support": {"total": int(y.size), "fraud": int(y.sum()), "legit": int(y.size - y.sum())},
    }


def fbeta_from_pr(precision: np.ndarray, recall: np.ndarray, beta: float) -> np.ndarray:
    b2 = beta * beta
    denom = b2 * precision + recall
    with np.errstate(divide="ignore", invalid="ignore"):
        f = np.where(denom > 0, (1 + b2) * precision * recall / denom, 0.0)
    return f


# --------------------------------------------------------------------------------------------
# Curves
# --------------------------------------------------------------------------------------------
def downsample_curve(x: Sequence[float], y: Sequence[float], max_points: int = MAX_CURVE_POINTS,
                     names: tuple[str, str] = ("x", "y")) -> list[dict]:
    """Reduce a curve to at most ``max_points`` points, keeping its shape.

    Points are picked at (approximately) equal arc-length intervals along the polyline (in the
    unit square), so steep corners - the interesting part of ROC/PR curves - keep their
    resolution. The first and last points are always kept and the order is preserved.
    """
    xa = np.asarray(x, dtype=float).ravel()
    ya = np.asarray(y, dtype=float).ravel()
    if xa.size != ya.size:
        raise ValueError("x and y must have the same length")
    n = xa.size
    if n == 0:
        return []
    max_points = max(int(max_points), 2)
    if n <= max_points:
        idx = np.arange(n)
    else:
        seg = np.hypot(np.diff(xa), np.diff(ya))
        cum = np.concatenate([[0.0], np.cumsum(seg)])
        if cum[-1] <= 0:
            idx = np.unique(np.linspace(0, n - 1, max_points).round().astype(int))
        else:
            targets = np.linspace(0.0, cum[-1], max_points)
            idx = np.searchsorted(cum, targets, side="left").clip(0, n - 1)
            idx = np.unique(np.concatenate([[0], idx, [n - 1]]))
            if idx.size > max_points:  # endpoints may push us one or two over
                keep = np.unique(np.linspace(0, idx.size - 1, max_points).round().astype(int))
                idx = idx[keep]
    kx, ky = names
    return [{kx: _f(xa[i]), ky: _f(ya[i])} for i in idx]


def roc_points(y_true, proba, max_points: int = MAX_CURVE_POINTS) -> list[dict]:
    """Downsampled ROC curve ``[{"fpr", "tpr"}]`` (empty if only one class is present)."""
    y, p = _arrays(y_true, proba)
    if not _both_classes(y):
        return []
    fpr, tpr, _ = roc_curve(y, p)
    return downsample_curve(fpr, tpr, max_points, names=("fpr", "tpr"))


def pr_points(y_true, proba, max_points: int = MAX_CURVE_POINTS) -> list[dict]:
    """Downsampled precision-recall curve ``[{"recall", "precision"}]`` ordered by recall ascending."""
    y, p = _arrays(y_true, proba)
    if not _both_classes(y):
        return []
    precision, recall, _ = precision_recall_curve(y, p)
    return downsample_curve(recall[::-1], precision[::-1], max_points, names=("recall", "precision"))


# --------------------------------------------------------------------------------------------
# Threshold selection
# --------------------------------------------------------------------------------------------
def select_threshold(y_true, proba, beta: float = 2.0) -> tuple[float, dict]:
    """Pick the decision threshold that maximises F-beta (default F2, recall-weighted).

    Call this on a VALIDATION split, never on the test set. Candidate thresholds are the distinct
    predicted scores; the chosen value is placed halfway between the selected score and the next
    lower distinct score (same validation decisions, more margin for unseen data), then clipped
    to [0.001, 0.999]. Ties are broken towards higher recall (lower threshold).
    If the split has no fraud (or no legit) rows, falls back to 0.5.
    """
    y, p = _arrays(y_true, proba)
    method = f"max F{beta:g} on validation split (recall-weighted)"
    if not _both_classes(y):
        return 0.5, {"method": method, "beta": beta, "fallback": "single class in validation; used 0.5",
                     "fbeta": None, "precision": None, "recall": None,
                     "n": int(y.size), "n_fraud": int(y.sum())}
    precision, recall, thresholds = precision_recall_curve(y, p)
    # precision/recall have one more element than thresholds (the final (1, 0) point).
    precision, recall = precision[:-1], recall[:-1]
    f = fbeta_from_pr(precision, recall, beta)
    best_f = f.max()
    candidates = np.flatnonzero(np.isclose(f, best_f, rtol=0, atol=1e-12))
    i = int(candidates[np.argmax(recall[candidates])])  # tie-break: highest recall
    score = float(thresholds[i])
    lower = p[p < score]
    t = (score + float(lower.max())) / 2.0 if lower.size else score / 2.0
    t = float(min(max(t, THRESHOLD_MIN), THRESHOLD_MAX))
    # Report the metrics obtained with the final (midpoint, clipped) threshold.
    y_pred = p >= t
    tp = int((y_pred & (y == 1)).sum())
    fp = int((y_pred & (y == 0)).sum())
    fn = int((~y_pred & (y == 1)).sum())
    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec = tp / (tp + fn) if (tp + fn) else 0.0
    fb = float(fbeta_from_pr(np.array([prec]), np.array([rec]), beta)[0])
    return round(t, 6), {
        "method": method,
        "beta": beta,
        "fbeta": _f(fb),
        "precision": _f(prec),
        "recall": _f(rec),
        "selected_score": _f(score),
        "n": int(y.size),
        "n_fraud": int(y.sum()),
    }


def threshold_sweep(y_true, proba, n: int = 199) -> dict:
    """Precision / recall / F2 at evenly spaced thresholds in (0, 1) - for plotting."""
    y, p = _arrays(y_true, proba)
    ts = np.linspace(0.005, 0.995, n)
    prec, rec, f2 = [], [], []
    pos = int(y.sum())
    for t in ts:
        pred = p >= t
        tp = int((pred & (y == 1)).sum())
        fp = int((pred & (y == 0)).sum())
        pr = tp / (tp + fp) if (tp + fp) else np.nan
        rc = tp / pos if pos else np.nan
        prec.append(pr)
        rec.append(rc)
        f2.append(fbeta_from_pr(np.array([0.0 if np.isnan(pr) else pr]),
                                np.array([0.0 if np.isnan(rc) else rc]), 2.0)[0])
    return {"threshold": ts, "precision": np.array(prec), "recall": np.array(rec), "f2": np.array(f2)}


# --------------------------------------------------------------------------------------------
# Figures
# --------------------------------------------------------------------------------------------
def _style_ax(ax) -> None:
    ax.set_facecolor(STYLE["panel"])
    for spine in ax.spines.values():
        spine.set_color(STYLE["grid"])
    ax.tick_params(colors=STYLE["muted"], labelsize=9)
    ax.xaxis.label.set_color(STYLE["text"])
    ax.yaxis.label.set_color(STYLE["text"])
    ax.title.set_color(STYLE["text"])
    ax.grid(True, color=STYLE["grid"], linewidth=0.6, alpha=0.6)
    ax.set_axisbelow(True)


def _new_fig(w: float, h: float, nrows: int = 1, ncols: int = 1):
    fig = Figure(figsize=(w, h), dpi=FIG_DPI, facecolor=STYLE["bg"], layout="constrained")
    FigureCanvasAgg(fig)
    axes = fig.subplots(nrows, ncols, squeeze=False)
    for ax in axes.flat:
        _style_ax(ax)
    return fig, axes


def _legend(ax, **kw) -> None:
    leg = ax.legend(facecolor=STYLE["panel"], edgecolor=STYLE["grid"], fontsize=9, **kw)
    for t in leg.get_texts():
        t.set_color(STYLE["text"])


def _save(fig: Figure, path: Path) -> str:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=FIG_DPI, facecolor=fig.get_facecolor())
    return path.name


def _color(i: int) -> str:
    return MODEL_COLORS[i % len(MODEL_COLORS)]


def plot_confusion_matrices(results: Sequence[dict], path: Path, title: str = "Confusion matrices (test split)") -> str:
    """Grid of confusion matrices. ``results`` items: {"name", "confusion_matrix", "threshold"}."""
    n = max(len(results), 1)
    ncols = min(n, 2)
    nrows = math.ceil(n / ncols)
    fig, axes = _new_fig(5.2 * ncols, 4.4 * nrows, nrows=nrows, ncols=ncols)
    for ax, r in zip(axes.flat, results):
        cm = r["confusion_matrix"]
        mat = np.array([[cm["tn"], cm["fp"]], [cm["fn"], cm["tp"]]], dtype=float)
        row_sums = mat.sum(axis=1, keepdims=True)
        share = np.divide(mat, row_sums, out=np.zeros_like(mat), where=row_sums > 0)
        ax.grid(False)
        ax.imshow(share, cmap="Blues", vmin=0, vmax=1)
        for i in range(2):
            for j in range(2):
                pct = 100 * share[i, j]
                pct_txt = "<0.1%" if 0 < pct < 0.1 else f"{pct:.1f}%"
                ax.text(j, i, f"{int(mat[i, j]):,}\n({pct_txt} of row)", ha="center",
                        va="center", fontsize=10, color="white" if share[i, j] > 0.5 else "black")
        ax.set_xticks([0, 1], ["Pred. legit", "Pred. fraud"])
        ax.set_yticks([0, 1], ["Actual legit", "Actual fraud"])
        thr = r.get("threshold")
        ax.set_title(f"{r['name']}" + (f"  (t = {thr:.3f})" if thr is not None else ""))
    for ax in list(axes.flat)[len(results):]:
        ax.set_visible(False)
    fig.suptitle(title, color=STYLE["text"])
    return _save(fig, path)


def plot_roc_curves(curves: Sequence[dict], path: Path, title: str = "ROC curves (test split)") -> str:
    """``curves`` items: {"name", "roc_curve": [{"fpr","tpr"}], "roc_auc"}."""
    fig, ax = _new_fig(6.5, 5.5)
    ax = ax[0, 0]
    for i, c in enumerate(curves):
        pts = c.get("roc_curve") or []
        if not pts:
            continue
        auc = c.get("roc_auc")
        ax.plot([q["fpr"] for q in pts], [q["tpr"] for q in pts], color=_color(i), linewidth=2,
                label=f"{c['name']} (AUC = {auc:.4f})" if auc is not None else c["name"])
    ax.plot([0, 1], [0, 1], linestyle="--", color=STYLE["muted"], linewidth=1, label="Random")
    ax.set_xlabel("False positive rate")
    ax.set_ylabel("True positive rate (recall)")
    ax.set_xlim(-0.01, 1.01)
    ax.set_ylim(-0.01, 1.01)
    ax.set_title(title)
    _legend(ax, loc="lower right")
    return _save(fig, path)


def plot_pr_curves(curves: Sequence[dict], path: Path, prevalence: float | None = None,
                   title: str = "Precision-recall curves (test split)") -> str:
    """``curves`` items: {"name", "pr_curve": [{"recall","precision"}], "pr_auc"}."""
    fig, ax = _new_fig(6.5, 5.5)
    ax = ax[0, 0]
    for i, c in enumerate(curves):
        pts = c.get("pr_curve") or []
        if not pts:
            continue
        ap = c.get("pr_auc")
        ax.step([q["recall"] for q in pts], [q["precision"] for q in pts], where="post", color=_color(i),
                linewidth=2, label=f"{c['name']} (AP = {ap:.4f})" if ap is not None else c["name"])
    if prevalence is not None:
        ax.axhline(prevalence, linestyle="--", color=STYLE["muted"], linewidth=1,
                   label=f"No-skill (fraud share = {prevalence:.4f})")
    ax.set_xlabel("Recall (share of frauds caught)")
    ax.set_ylabel("Precision (share of alerts that are fraud)")
    ax.set_xlim(-0.01, 1.01)
    ax.set_ylim(-0.01, 1.05)
    ax.set_title(title)
    _legend(ax, loc="lower left")
    return _save(fig, path)


def plot_model_comparison(models: Sequence[dict], path: Path,
                          metrics: Iterable[str] = ("precision", "recall", "f1", "roc_auc", "pr_auc"),
                          title: str = "Model comparison (test split, tuned thresholds)") -> str:
    """Grouped bars of the chosen metrics per model."""
    metrics = list(metrics)
    labels = {"precision": "Precision", "recall": "Recall", "f1": "F1", "roc_auc": "ROC-AUC", "pr_auc": "PR-AUC"}
    fig, ax = _new_fig(9.5, 5)
    ax = ax[0, 0]
    x = np.arange(len(metrics))
    width = 0.8 / max(len(models), 1)
    for i, m in enumerate(models):
        vals = [m.get(k) or 0.0 for k in metrics]
        bars = ax.bar(x + (i - (len(models) - 1) / 2) * width, vals, width, color=_color(i), label=m["name"])
        for b, v in zip(bars, vals):
            ax.annotate(f"{v:.2f}", (b.get_x() + b.get_width() / 2, v), ha="center", va="bottom",
                        fontsize=7, color=STYLE["text"], xytext=(0, 2), textcoords="offset points")
    ax.set_xticks(x, [labels.get(k, k) for k in metrics])
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Score")
    ax.set_title(title)
    _legend(ax, loc="upper center", ncol=max(len(models), 1))
    return _save(fig, path)


def plot_feature_importance(importance: Sequence[dict], path: Path, model_name: str,
                            method: str = "importance") -> str:
    """Horizontal bars of ``[{"feature", "importance"}]`` (already sorted, top N)."""
    fig, ax = _new_fig(7, 5.5)
    ax = ax[0, 0]
    feats = [d["feature"] for d in importance][::-1]
    vals = [d["importance"] or 0.0 for d in importance][::-1]
    ax.barh(feats, vals, color=STYLE["accent"])
    ax.set_xlabel(method)
    ax.set_title(f"Top {len(importance)} features - {model_name}")
    return _save(fig, path)


def plot_threshold_curve(y_true, proba, threshold: float, path: Path, model_name: str,
                         split_name: str = "validation split") -> str:
    """Precision, recall and F2 versus the decision threshold, with the chosen threshold marked."""
    sweep = threshold_sweep(y_true, proba)
    fig, ax = _new_fig(8, 4.8)
    ax = ax[0, 0]
    ax.plot(sweep["threshold"], sweep["precision"], color=STYLE["legit"], linewidth=2, label="Precision")
    ax.plot(sweep["threshold"], sweep["recall"], color=STYLE["fraud"], linewidth=2, label="Recall")
    ax.plot(sweep["threshold"], sweep["f2"], color=STYLE["accent"], linewidth=1.5, linestyle="--", label="F2")
    ax.axvline(threshold, color=STYLE["text"], linewidth=1, linestyle=":", label=f"Chosen t = {threshold:.3f}")
    ax.set_xlabel("Decision threshold on P(fraud)")
    ax.set_ylabel("Score")
    ax.set_xlim(0, 1)
    ax.set_ylim(-0.02, 1.05)
    ax.set_title(f"Threshold trade-off - {model_name} ({split_name})")
    _legend(ax, loc="best")
    return _save(fig, path)


def plot_imbalance_experiments(experiments: Sequence[dict], path: Path,
                               metric: str = "pr_auc",
                               title: str = "Imbalance strategies (validation PR-AUC)") -> str:
    """Grouped bars: one group per model, one bar per strategy."""
    models: list[str] = []
    strategies: list[str] = []
    for e in experiments:
        if e["model_name"] not in models:
            models.append(e["model_name"])
        if e["strategy"] not in strategies:
            strategies.append(e["strategy"])
    lookup = {(e["model_name"], e["strategy"]): e.get(metric) or 0.0 for e in experiments}
    fig, ax = _new_fig(9.5, 5)
    ax = ax[0, 0]
    x = np.arange(len(models))
    width = 0.8 / max(len(strategies), 1)
    for i, s in enumerate(strategies):
        vals = [lookup.get((m, s), 0.0) for m in models]
        bars = ax.bar(x + (i - (len(strategies) - 1) / 2) * width, vals, width, color=_color(i), label=s)
        for b, v in zip(bars, vals):
            ax.annotate(f"{v:.3f}", (b.get_x() + b.get_width() / 2, v), ha="center", va="bottom",
                        fontsize=7, color=STYLE["text"], xytext=(0, 2), textcoords="offset points")
    ax.set_xticks(x, models)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel(metric.replace("_", "-").upper())
    ax.set_title(title)
    _legend(ax, loc="upper center", ncol=max(len(strategies), 1))
    return _save(fig, path)
