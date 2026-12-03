"""Exploratory data analysis -> ``artifacts/eda.json`` + ``artifacts/figures/eda_*.png``.

Usage (from ``backend/``)::

    python -m ml.eda                 # real CSV -> backend/artifacts/
    python -m ml.eda --no-figures    # JSON only

``run_eda(df, out_dir)`` is importable (used by the notebook and tests). Nothing is written if
the real dataset is missing. Figures are drawn with the object-oriented matplotlib API
(``matplotlib.figure.Figure``) so importing this module never changes the global backend
(safe inside Jupyter) and needs no display (Agg canvas).

Units: ``fraud_pct``, ``hourly[].fraud_rate`` and ``outliers.pct`` are **percentages** (0-100).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from matplotlib.figure import Figure

from ml.config import (
    ARTIFACTS_DIR,
    DATASET_SOURCE,
    EDA_FILE,
    FEATURE_COLUMNS,
    PCA_COLUMNS,
    RAW_CSV,
    TARGET_COLUMN,
)
from ml.preprocessing import amount_outliers_iqr, load_dataset, validate_dataset

TOP_CORR = 15          # features listed in class_correlation
TOP_BOXPLOTS = 6       # discriminative V features shown in box plots
HOURS_WINDOW = 48      # dataset spans two days
FIG_DPI = 120

# Dark-friendly palette (readable on dark UI and when printed).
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

FIGURE_FILES = {
    "class_balance": "eda_class_balance.png",
    "amount_distribution": "eda_amount_distribution.png",
    "hourly_fraud_rate": "eda_hourly_fraud_rate.png",
    "time_series": "eda_time_series.png",
    "class_correlation": "eda_class_correlation.png",
    "correlation_heatmap": "eda_correlation_heatmap.png",
    "feature_boxplots": "eda_feature_boxplots.png",
}

__all__ = ["run_eda", "compute_eda", "save_figures", "to_jsonable", "amount_bin_edges", "main"]


# --------------------------------------------------------------------------------------------
# JSON helpers
# --------------------------------------------------------------------------------------------
def to_jsonable(obj):
    """Recursively convert numpy/pandas scalars to Python types; NaN/inf -> None."""
    if isinstance(obj, dict):
        return {str(k): to_jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_jsonable(v) for v in obj]
    if isinstance(obj, (bool, np.bool_)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        f = float(obj)
        return f if math.isfinite(f) else None
    if obj is None or isinstance(obj, str):
        return obj
    if isinstance(obj, (pd.Timestamp, datetime)):
        return obj.isoformat()
    return str(obj)


def _r(x: float, nd: int = 4) -> float | None:
    x = float(x)
    return round(x, nd) if math.isfinite(x) else None


# --------------------------------------------------------------------------------------------
# Computations
# --------------------------------------------------------------------------------------------
def amount_bin_edges(max_amount: float) -> list[float]:
    """Log-ish 1-2-5 bin edges: 0, 1, 2, 5, 10, 20, 50, ... up to the first edge > max_amount."""
    edges = [0.0, 1.0]
    mantissas = (2, 5, 10)
    decade = 1.0
    while edges[-1] <= max_amount:
        for m in mantissas:
            edges.append(decade * m)
            if edges[-1] > max_amount:
                break
        decade *= 10
    return edges


def _amount_stats(s: pd.Series) -> dict:
    if s.empty:
        return {"count": 0, "mean": None, "median": None, "min": None, "max": None, "std": None}
    return {
        "count": int(s.size),
        "mean": _r(s.mean()),
        "median": _r(s.median()),
        "min": _r(s.min()),
        "max": _r(s.max()),
        "std": _r(s.std()) if s.size > 1 else 0.0,
    }


def compute_eda(df: pd.DataFrame) -> dict:
    """Compute the ``eda.json`` payload (plain Python types) from a validated DataFrame."""
    quality = validate_dataset(df)  # raises ValueError on schema mismatch
    y = pd.to_numeric(df[TARGET_COLUMN]).astype(int)
    is_fraud = y == 1
    amount = df["Amount"].astype(float)

    # Amount histogram (log-spaced bins, left-closed [start, end)).
    edges = amount_bin_edges(float(amount.max()) if len(amount) else 0.0)
    idx = np.clip(np.searchsorted(edges, amount.to_numpy(), side="right") - 1, 0, len(edges) - 2)
    legit_counts = np.bincount(idx[~is_fraud.to_numpy()], minlength=len(edges) - 1)
    fraud_counts = np.bincount(idx[is_fraud.to_numpy()], minlength=len(edges) - 1)
    amount_histogram = [
        {"bin_start": edges[i], "bin_end": edges[i + 1],
         "legit": int(legit_counts[i]), "fraud": int(fraud_counts[i])}
        for i in range(len(edges) - 1)
    ]

    # Hour-of-day (Time is seconds since the first transaction, so this is relative time).
    hour = (df["Time"].astype(float) // 3600).astype(int) % 24
    hourly = []
    for h in range(24):
        m = hour == h
        f, l = int((m & is_fraud).sum()), int((m & ~is_fraud).sum())
        hourly.append({"hour": h, "legit": l, "fraud": f,
                       "fraud_rate": round(100.0 * f / (f + l), 4) if (f + l) else 0.0})

    hour_index = (df["Time"].astype(float) // 3600).astype(int).clip(0, HOURS_WINDOW - 1)
    fraud_by_hi = hour_index[is_fraud].value_counts()
    legit_by_hi = hour_index[~is_fraud].value_counts()
    time_series = [
        {"hour_index": h, "legit": int(legit_by_hi.get(h, 0)), "fraud": int(fraud_by_hi.get(h, 0))}
        for h in range(HOURS_WINDOW)
    ]

    corr = df[FEATURE_COLUMNS].astype(float).corrwith(y.astype(float)).dropna()
    corr = corr.reindex(corr.abs().sort_values(ascending=False).index)[:TOP_CORR]
    class_correlation = [{"feature": str(f), "correlation": _r(c)} for f, c in corr.items()]

    outliers = amount_outliers_iqr(amount)
    lo, hi = outliers["lower"], outliers["upper"]
    if lo is not None:
        out_mask = (amount < lo) | (amount > hi)
        outliers["by_class"] = {"legit": int((out_mask & ~is_fraud).sum()),
                                "fraud": int((out_mask & is_fraud).sum())}

    payload = {
        "rows": quality["rows"],
        "columns": quality["columns"],
        "fraud": quality["fraud"],
        "legit": quality["legit"],
        "fraud_pct": quality["fraud_pct"],
        "missing_values": quality["missing_values"],
        "duplicate_rows": quality["duplicate_rows"],
        "duplicate_fraud_rows": quality["duplicate_fraud_rows"],
        "amount_stats": {"legit": _amount_stats(amount[~is_fraud]), "fraud": _amount_stats(amount[is_fraud])},
        "amount_histogram": amount_histogram,
        "hourly": hourly,
        "time_series": time_series,
        "class_correlation": class_correlation,
        "outliers": outliers,
        "units": {"fraud_pct": "percent", "hourly.fraud_rate": "percent", "outliers.pct": "percent",
                  "Amount": "transaction amount (currency not stated by the source)",
                  "hour": "(Time // 3600) % 24, relative to the first transaction, not wall-clock"},
        "source": DATASET_SOURCE,
        "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    }
    return to_jsonable(payload)


# --------------------------------------------------------------------------------------------
# Figures
# --------------------------------------------------------------------------------------------
def _new_fig(w: float, h: float, nrows: int = 1, ncols: int = 1):
    fig = Figure(figsize=(w, h), dpi=FIG_DPI, facecolor=STYLE["bg"], layout="constrained")
    axes = fig.subplots(nrows, ncols, squeeze=False)
    for ax in axes.flat:
        _style_ax(ax)
    return fig, axes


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


def _legend(ax) -> None:
    leg = ax.legend(facecolor=STYLE["panel"], edgecolor=STYLE["grid"], fontsize=9)
    for t in leg.get_texts():
        t.set_color(STYLE["text"])


def _save(fig: Figure, path: Path) -> str:
    fig.savefig(path, dpi=FIG_DPI, facecolor=fig.get_facecolor())
    return path.name


def save_figures(df: pd.DataFrame, eda: dict, fig_dir: Path) -> dict[str, str]:
    """Render all EDA figures into ``fig_dir``; returns {key: file name}."""
    fig_dir = Path(fig_dir)
    fig_dir.mkdir(parents=True, exist_ok=True)
    y = pd.to_numeric(df[TARGET_COLUMN]).astype(int)
    is_fraud = (y == 1).to_numpy()
    out: dict[str, str] = {}

    # 1. Class balance (log scale so the fraud bar is visible).
    fig, ax = _new_fig(6, 4)
    ax = ax[0, 0]
    counts = [eda["legit"], eda["fraud"]]
    bars = ax.bar(["Legitimate (0)", "Fraud (1)"], counts, color=[STYLE["legit"], STYLE["fraud"]])
    ax.set_yscale("log")
    ax.set_ylim(1, max(max(counts), 10) * 4)  # bars start at 1; headroom for labels
    ax.set_ylabel("Transactions (log scale)")
    ax.set_title(f"Class balance - fraud = {eda['fraud_pct']:.4f}% of rows")
    for b, c in zip(bars, counts):
        ax.annotate(f"{c:,}", (b.get_x() + b.get_width() / 2, max(c, 1)), ha="center", va="bottom",
                    color=STYLE["text"], fontsize=10, xytext=(0, 3), textcoords="offset points")
    out["class_balance"] = _save(fig, fig_dir / FIGURE_FILES["class_balance"])

    # 2. Amount distribution by class (log x, density so classes are comparable).
    fig, ax = _new_fig(8, 4.5)
    ax = ax[0, 0]
    amount = df["Amount"].astype(float).to_numpy()
    shifted = amount + 1.0  # log scale: show Amount + 1 so zero amounts are kept
    bins = np.logspace(0, np.log10(max(shifted.max(), 10.0)), 50)
    for mask, color, label in ((~is_fraud, STYLE["legit"], "Legitimate"), (is_fraud, STYLE["fraud"], "Fraud")):
        vals = shifted[mask]
        if vals.size:  # weights -> each class sums to 1 (comparable despite imbalance)
            ax.hist(vals, bins=bins, weights=np.full(vals.size, 1.0 / vals.size), alpha=0.6,
                    color=color, label=label)
    ax.set_xscale("log")
    ax.set_xlabel("Amount + 1 (log scale)")
    ax.set_ylabel("Share of class's transactions")
    ax.set_title("Transaction amount by class")
    _legend(ax)
    out["amount_distribution"] = _save(fig, fig_dir / FIGURE_FILES["amount_distribution"])

    # 3. Hourly volume + fraud rate.
    fig, ax = _new_fig(9, 4.5)
    ax = ax[0, 0]
    hours = [h["hour"] for h in eda["hourly"]]
    ax.bar(hours, [h["legit"] + h["fraud"] for h in eda["hourly"]], color=STYLE["legit"], alpha=0.35,
           label="All transactions")
    ax.set_xlabel("Hour of day (relative: (Time // 3600) % 24)")
    ax.set_ylabel("Transactions")
    ax2 = ax.twinx()
    ax2.plot(hours, [h["fraud_rate"] for h in eda["hourly"]], color=STYLE["fraud"], marker="o",
             linewidth=2, label="Fraud rate (%)")
    ax2.set_ylabel("Fraud rate (%)", color=STYLE["fraud"])
    ax2.tick_params(colors=STYLE["muted"], labelsize=9)
    ax.set_xticks(range(0, 24, 2))
    ax.set_title("Hourly volume and fraud rate")
    ax.set_ylim(0, max([h["legit"] + h["fraud"] for h in eda["hourly"]] + [1]) * 1.3)
    ax2.set_ylim(0, max([h["fraud_rate"] for h in eda["hourly"]] + [0.01]) * 1.3)
    lines = ax.get_legend_handles_labels()[0] + ax2.get_legend_handles_labels()[0]
    labels = ax.get_legend_handles_labels()[1] + ax2.get_legend_handles_labels()[1]
    leg = ax.legend(lines, labels, facecolor=STYLE["panel"], edgecolor=STYLE["grid"], fontsize=9,
                    loc="upper center", ncol=2)
    for t in leg.get_texts():
        t.set_color(STYLE["text"])
    out["hourly_fraud_rate"] = _save(fig, fig_dir / FIGURE_FILES["hourly_fraud_rate"])

    # 4. 48-hour time series (two panels, different scales).
    fig, axes = _new_fig(10, 5.5, nrows=2)
    hi = [t["hour_index"] for t in eda["time_series"]]
    axes[0, 0].plot(hi, [t["legit"] for t in eda["time_series"]], color=STYLE["legit"], linewidth=2)
    axes[0, 0].set_ylabel("Legitimate / hour")
    axes[0, 0].set_title("Transactions over the 48-hour window")
    axes[1, 0].bar(hi, [t["fraud"] for t in eda["time_series"]], color=STYLE["fraud"])
    axes[1, 0].set_ylabel("Fraud / hour")
    axes[1, 0].set_xlabel("Hours since first transaction")
    out["time_series"] = _save(fig, fig_dir / FIGURE_FILES["time_series"])

    # 5. Correlation with Class (top features, signed bar).
    corr = eda["class_correlation"]
    fig, ax = _new_fig(7, 5.5)
    ax = ax[0, 0]
    feats = [c["feature"] for c in corr][::-1]
    vals = [c["correlation"] or 0.0 for c in corr][::-1]
    ax.barh(feats, vals, color=[STYLE["fraud"] if v > 0 else STYLE["legit"] for v in vals])
    ax.axvline(0, color=STYLE["muted"], linewidth=0.8)
    ax.set_xlabel("Pearson correlation with Class")
    ax.set_title(f"Top {len(corr)} features by |correlation| with Class")
    out["class_correlation"] = _save(fig, fig_dir / FIGURE_FILES["class_correlation"])

    # 6. Correlation heatmap of top features + Class.
    top = [c["feature"] for c in corr[:10]]
    if top:
        cols = [*top, TARGET_COLUMN]
        mat = df[cols].astype(float).corr().to_numpy()
        fig, ax = _new_fig(8, 7)
        ax = ax[0, 0]
        ax.grid(False)
        im = ax.imshow(mat, cmap="coolwarm", vmin=-1, vmax=1)
        ax.set_xticks(range(len(cols)), cols, rotation=45, ha="right")
        ax.set_yticks(range(len(cols)), cols)
        for i in range(len(cols)):
            for j in range(len(cols)):
                v = mat[i, j]
                if np.isfinite(v):
                    ax.text(j, i, f"{v:.2f}", ha="center", va="center", fontsize=7,
                            color="black" if abs(v) < 0.6 else "white")
        cbar = fig.colorbar(im, ax=ax, shrink=0.8)
        cbar.ax.tick_params(colors=STYLE["muted"])
        ax.set_title("Correlation matrix - top features and Class")
        out["correlation_heatmap"] = _save(fig, fig_dir / FIGURE_FILES["correlation_heatmap"])

    # 7. Box plots of the most discriminative V features by class.
    v_top = [c["feature"] for c in corr if c["feature"] in PCA_COLUMNS][:TOP_BOXPLOTS]
    if v_top:
        ncols = 3
        nrows = math.ceil(len(v_top) / ncols)
        fig, axes = _new_fig(11, 3.4 * nrows, nrows=nrows, ncols=ncols)
        for ax, feat in zip(axes.flat, v_top):
            vals = df[feat].astype(float).to_numpy()
            bp = ax.boxplot([vals[~is_fraud], vals[is_fraud]], showfliers=False, patch_artist=True,
                            widths=0.6)
            ax.set_xticks([1, 2], ["Legit", "Fraud"])
            for patch, color in zip(bp["boxes"], (STYLE["legit"], STYLE["fraud"])):
                patch.set_facecolor(color)
                patch.set_alpha(0.7)
            for key in ("whiskers", "caps", "medians"):
                for line in bp[key]:
                    line.set_color(STYLE["text"])
            ax.set_title(feat)
        for ax in list(axes.flat)[len(v_top):]:
            ax.set_visible(False)
        fig.suptitle("Most discriminative PCA features by class (outliers hidden)", color=STYLE["text"])
        out["feature_boxplots"] = _save(fig, fig_dir / FIGURE_FILES["feature_boxplots"])
    return out


# --------------------------------------------------------------------------------------------
# Orchestration
# --------------------------------------------------------------------------------------------
def run_eda(df: pd.DataFrame, out_dir: Path | str = ARTIFACTS_DIR, *, figures: bool = True) -> dict:
    """Compute EDA, write ``out_dir/eda.json`` and (optionally) ``out_dir/figures/eda_*.png``.

    Only call this with the REAL dataset when ``out_dir`` is the project artifacts directory.
    Returns the same dict that is written to JSON.
    """
    out_dir = Path(out_dir)
    eda = compute_eda(df)
    if figures:
        eda["figures"] = save_figures(df, eda, out_dir / "figures")
    eda = to_jsonable(eda)
    out_dir.mkdir(parents=True, exist_ok=True)
    text = json.dumps(eda, indent=2, allow_nan=False)
    (out_dir / EDA_FILE).write_text(text, encoding="utf-8")
    return eda


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ml.eda", description="Run EDA on the real dataset.")
    parser.add_argument("--csv", type=Path, default=RAW_CSV, help=f"dataset path (default {RAW_CSV})")
    parser.add_argument("--out-dir", type=Path, default=ARTIFACTS_DIR, help=f"output dir (default {ARTIFACTS_DIR})")
    parser.add_argument("--no-figures", action="store_true", help="only write eda.json")
    args = parser.parse_args(argv)
    try:
        df = load_dataset(args.csv)
    except FileNotFoundError as exc:
        print(str(exc))
        print("Nothing was written.")
        return 1
    except ValueError as exc:
        print(f"Invalid dataset: {exc}\nNothing was written.")
        return 1
    eda = run_eda(df, args.out_dir, figures=not args.no_figures)
    print(f"Wrote {Path(args.out_dir) / EDA_FILE}")
    print(f"rows={eda['rows']:,} fraud={eda['fraud']:,} legit={eda['legit']:,} fraud_pct={eda['fraud_pct']}% "
          f"duplicates={eda['duplicate_rows']:,} (fraud {eda['duplicate_fraud_rows']})")
    for name in eda.get("figures", {}).values():
        print(f"  figure: {Path(args.out_dir) / 'figures' / name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
