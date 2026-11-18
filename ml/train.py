"""FraudShield training pipeline.

    python ml/train.py

1. Hold out a stratified test set (never used for any decision).
2. On the remaining data, run 5-fold stratified cross-validation for every model
   (SMOTE lives inside the pipeline, so it only ever sees training folds).
3. Tune XGBoost with randomized search (scored by PR-AUC over the same folds).
4. Calibrate the tuned model (isotonic) so its scores are real probabilities.
5. Choose each model's decision threshold from out-of-fold predictions by minimising
   AMOUNT-BASED cost: a missed fraud costs its transaction amount, a false alarm costs $5.
6. Evaluate once on the test set and export everything the API and dashboard need.
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import joblib
import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline
from joblib import Parallel, delayed
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (average_precision_score, brier_score_loss, precision_recall_curve,
                             roc_auc_score, roc_curve)
from sklearn.model_selection import RandomizedSearchCV, StratifiedKFold, train_test_split
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from ml.common import (ART_DIR, COST_FN, COST_FP, FEATURES, RAW_COLS, SEED, best_threshold,
                       load_data, prepare, threshold_table)
from ml.explain import contributions

N_FOLDS = 5
N_ITER = 25                       # randomized-search candidates
SERVED = "XGBoost (tuned + calibrated)"
XGB_BASE = dict(tree_method="hist", random_state=SEED, n_jobs=4)


# ------------------------------------------------------------------ models
def make_models(pos_weight: float) -> dict[str, Pipeline]:
    xgb = dict(n_estimators=300, max_depth=5, learning_rate=0.08, subsample=0.8, colsample_bytree=0.8, **XGB_BASE)
    return {
        "Logistic Regression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", max_iter=2000))]),
        "Logistic Regression + SMOTE": Pipeline([
            ("scaler", StandardScaler()),
            ("smote", SMOTE(sampling_strategy=0.1, random_state=SEED)),
            ("clf", LogisticRegression(max_iter=2000))]),
        "Random Forest": Pipeline([
            ("clf", RandomForestClassifier(n_estimators=150, max_depth=12, min_samples_leaf=2,
                                           class_weight="balanced_subsample", n_jobs=4, random_state=SEED))]),
        "XGBoost": Pipeline([("clf", XGBClassifier(scale_pos_weight=pos_weight, **xgb))]),
        "XGBoost + SMOTE": Pipeline([
            ("smote", SMOTE(sampling_strategy=0.1, random_state=SEED)),
            ("clf", XGBClassifier(**xgb))]),
    }


def param_space(ratio: float) -> dict:
    return {
        "n_estimators": [200, 300, 500], "max_depth": [3, 4, 5, 6, 8],
        "learning_rate": [0.03, 0.05, 0.08, 0.1], "subsample": [0.7, 0.8, 0.9, 1.0],
        "colsample_bytree": [0.6, 0.8, 1.0], "min_child_weight": [1, 3, 5], "gamma": [0, 0.5, 1.0],
        "reg_lambda": [1, 5, 10],
        "scale_pos_weight": [1.0, round(float(np.sqrt(ratio)), 1), round(float(ratio) / 4, 1)],
    }


def tune_xgb(X, y, skf, n_iter: int = N_ITER) -> dict:
    """Randomized search over XGBoost hyper-parameters, scored by PR-AUC across CV folds."""
    ratio = (y == 0).sum() / (y == 1).sum()
    search = RandomizedSearchCV(
        XGBClassifier(**{**XGB_BASE, "n_jobs": 1}), param_space(ratio), n_iter=n_iter,
        scoring="average_precision", cv=skf, n_jobs=-1, random_state=SEED, refit=False)
    search.fit(X, y)
    res = pd.DataFrame(search.cv_results_).sort_values("rank_test_score")
    return {
        "n_iter": n_iter, "cv_folds": skf.get_n_splits(), "scoring": "average_precision (PR-AUC)",
        "best_score": float(search.best_score_), "best_params": search.best_params_,
        "top_trials": [{"params": r.params, "mean": float(r.mean_test_score), "std": float(r.std_test_score)}
                       for r in res.head(5).itertuples()],
        "default_score": None,
    }


# ------------------------------------------------------------- evaluation
def _fit_fold(est, X, y, tr, va):
    model = clone(est).fit(X.iloc[tr], y[tr])
    return va, model.predict_proba(X.iloc[va])[:, 1]


def oof_scores(est, X, y, skf):
    """Out-of-fold scores plus mean/std PR-AUC over the folds."""
    out = Parallel(n_jobs=skf.get_n_splits())(delayed(_fit_fold)(est, X, y, tr, va) for tr, va in skf.split(X, y))
    oof, aps = np.zeros(len(y)), []
    for va, p in out:
        oof[va] = p
        aps.append(average_precision_score(y[va], p))
    return oof, float(np.mean(aps)), float(np.std(aps))


def metrics_at(y, scores, t, amounts):
    pred = scores >= t
    tp = int((pred & (y == 1)).sum()); fp = int((pred & (y == 0)).sum())
    fn = int((~pred & (y == 1)).sum()); tn = int((~pred & (y == 0)).sum())
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    f2 = 5 * prec * rec / (4 * prec + rec) if prec + rec else 0.0
    missed_amount = float(amounts[(~pred) & (y == 1)].sum())
    return dict(tp=tp, fp=fp, fn=fn, tn=tn, precision=prec, recall=rec, f1=f1, f2=f2,
                missed_amount=missed_amount,
                cost=missed_amount + fp * COST_FP,            # amount-based (primary)
                cost_fixed=fn * COST_FN + fp * COST_FP)       # flat $500 per missed fraud


def pr_points(y, scores):
    p, r, _ = precision_recall_curve(y, scores)
    d = pd.DataFrame({"x": r, "y": p}).groupby("x", as_index=False)["y"].max().sort_values("x")
    return [{"x": round(float(a), 5), "y": round(float(b), 5)} for a, b in zip(d.x, d.y)]


def roc_points(y, scores):
    fpr, tpr, _ = roc_curve(y, scores)
    grid = np.unique(np.concatenate([[0.0], np.logspace(-5, 0, 120)]))
    return [{"x": round(float(g), 6), "y": round(float(np.interp(g, fpr, tpr)), 5)} for g in grid]


def reliability(y, p):
    """Predicted probability vs observed fraud rate in fixed probability bins."""
    edges = np.array([0, 0.01, 0.05, 0.1, 0.3, 0.5, 0.7, 0.9, 1.0000001])
    idx = np.digitize(p, edges) - 1
    pts = []
    for b in range(len(edges) - 1):
        m = idx == b
        if m.sum():
            pts.append({"pred": round(float(p[m].mean()), 4), "observed": round(float(y[m].mean()), 4), "n": int(m.sum())})
    return {"points": pts, "brier": float(brier_score_loss(y, p))}


def eda_summary(df: pd.DataFrame) -> dict:
    legit, fraud = df[df.Class == 0], df[df.Class == 1]
    edges = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 1e6]
    labels = ["0-1", "1-5", "5-10", "10-25", "25-50", "50-100", "100-250", "250-500", "500-1k", "1k-5k", "5k+"]
    lh = np.histogram(legit.Amount, bins=edges)[0] / len(legit) * 100
    fh = np.histogram(fraud.Amount, bins=edges)[0] / len(fraud) * 100
    vc = [c for c in RAW_COLS if c.startswith("V")]
    shift = (fraud[vc].mean() - legit[vc].mean()) / legit[vc].std()
    top = shift.reindex(shift.abs().sort_values(ascending=False).index)[:10]
    hl = (legit.Time // 3600 % 24).value_counts(normalize=True).reindex(range(24), fill_value=0) * 100
    hf = (fraud.Time // 3600 % 24).value_counts(normalize=True).reindex(range(24), fill_value=0) * 100
    return {
        "class_counts": {"legit": int(len(legit)), "fraud": int(len(fraud))},
        "amount_hist": [{"bin": b, "legit": round(float(l), 2), "fraud": round(float(f), 2)}
                        for b, l, f in zip(labels, lh, fh)],
        "feature_shift": [{"feature": k, "shift": round(float(v), 3)} for k, v in top.items()],
        "hourly": [{"hour": int(h), "legit": round(float(hl[h]), 2), "fraud": round(float(hf[h]), 2)} for h in range(24)],
        "amount_stats": {
            "legit_median": round(float(legit.Amount.median()), 2), "fraud_median": round(float(fraud.Amount.median()), 2),
            "legit_mean": round(float(legit.Amount.mean()), 2), "fraud_mean": round(float(fraud.Amount.mean()), 2)},
    }


# ------------------------------------------------------------------- main
def main() -> None:
    t0 = time.time()
    ART_DIR.mkdir(exist_ok=True)
    df, source = load_data()
    print(f"Loaded {len(df):,} rows from {source}; frauds={int(df.Class.sum())} ({df.Class.mean():.3%})")

    X, y, amount = prepare(df), df["Class"].to_numpy(), df["Amount"].to_numpy()
    X_full, X_test, y_full, y_test, amt_full, amt_test = train_test_split(
        X, y, amount, test_size=0.2, stratify=y, random_state=SEED)
    X_full, X_test = X_full.reset_index(drop=True), X_test
    skf = StratifiedKFold(n_splits=N_FOLDS, shuffle=True, random_state=SEED)
    ratio = float((y_full == 0).sum() / (y_full == 1).sum())
    print(f"development={len(X_full):,} (frauds={int(y_full.sum())})  test={len(X_test):,} (frauds={int(y_test.sum())})")

    results, test_scores, oof_by_model = [], {}, {}

    def record(name, family, oof, cv_mean, cv_std, s_test):
        t = best_threshold(y_full, oof, amounts=amt_full)
        test_scores[name], oof_by_model[name] = s_test, oof
        results.append({
            "name": name, "family": family, "cv_pr_auc": cv_mean, "cv_pr_auc_std": cv_std,
            "pr_auc": float(average_precision_score(y_test, s_test)), "roc_auc": float(roc_auc_score(y_test, s_test)),
            "threshold": t, **metrics_at(y_test, s_test, t, amt_test)})
        r = results[-1]
        cv_txt = f"CV PR-AUC {cv_mean:.3f}±{cv_std:.3f}" if cv_mean is not None else "unsupervised"
        print(f"  {name:<34} {cv_txt:<24} test PR-AUC={r['pr_auc']:.4f} recall={r['recall']:.3f} cost=${r['cost']:,.0f}")

    print("\n[1/4] Baselines (5-fold cross-validation, then test)")
    for name, pipe in make_models(float(np.sqrt(ratio))).items():
        oof, m, s = oof_scores(pipe, X_full, y_full, skf)
        fitted = clone(pipe).fit(X_full, y_full)
        record(name, "linear" if "Logistic" in name else "tree", oof, m, s, fitted.predict_proba(X_test)[:, 1])

    iso = IsolationForest(n_estimators=200, contamination=float(y_full.mean()), random_state=SEED, n_jobs=-1).fit(X_full)
    raw = -iso.score_samples(X_full); lo, hi = raw.min(), raw.max()
    scale = lambda a: np.clip((-iso.score_samples(a) - lo) / (hi - lo), 0, 1)
    record("Isolation Forest (unsupervised)", "unsupervised", scale(X_full), None, None, scale(X_test))

    print(f"\n[2/4] Hyper-parameter tuning: randomized search, {N_ITER} candidates x {N_FOLDS} folds")
    s = time.time()
    tuning = tune_xgb(X_full, y_full, skf)
    best = tuning["best_params"]
    default_cv = next(r for r in results if r["name"] == "XGBoost")["cv_pr_auc"]
    tuning["default_score"] = default_cv
    print(f"  best CV PR-AUC {tuning['best_score']:.4f} (default XGBoost: {default_cv:.4f}) in {time.time() - s:.0f}s")
    print(f"  best params: {best}")

    tuned = Pipeline([("clf", XGBClassifier(**{**XGB_BASE, **best}))])
    oof, m, sd = oof_scores(tuned, X_full, y_full, skf)
    explainer = clone(tuned).fit(X_full, y_full)       # uncalibrated; used for SHAP explanations
    uncal_test = explainer.predict_proba(X_test)[:, 1]
    record("XGBoost (tuned)", "tree", oof, m, sd, uncal_test)

    print("\n[3/4] Calibration: isotonic regression on top of the tuned model")
    calibrated = CalibratedClassifierCV(XGBClassifier(**{**XGB_BASE, **best}), method="isotonic", cv=N_FOLDS)
    oof, m, sd = oof_scores(calibrated, X_full, y_full, skf)
    final = clone(calibrated).fit(X_full, y_full)       # the served model
    cal_test = final.predict_proba(X_test)[:, 1]
    record(SERVED, "tree", oof, m, sd, cal_test)
    calib = {"uncalibrated": reliability(y_test, uncal_test), "calibrated": reliability(y_test, cal_test)}
    print(f"  Brier score on test: uncalibrated {calib['uncalibrated']['brier']:.5f} -> calibrated {calib['calibrated']['brier']:.5f}")

    print("\n[4/4] Exporting artifacts")
    served = next(r for r in results if r["name"] == SERVED)
    threshold = served["threshold"]
    grid = np.unique(np.round(np.concatenate(
        [[0.001, 0.002, 0.005], np.arange(0.01, 0.1, 0.005), np.arange(0.1, 1.0, 0.01)]), 4))
    tab = threshold_table(y_test, cal_test, grid, amt_test)
    sweep = [{"t": float(g), "tp": int(tab["tp"][i]), "fp": int(tab["fp"][i]), "fn": int(tab["fn"][i]),
              "tn": int(tab["tn"][i]), "fn_amount": round(float(tab["fn_amount"][i]), 2)} for i, g in enumerate(grid)]

    rng = np.random.default_rng(SEED)
    imp_idx = np.concatenate([np.where(y_test == 1)[0], rng.choice(np.where(y_test == 0)[0], 2000, replace=False)])
    contrib, _ = contributions(explainer, X_test.iloc[imp_idx])
    imp = pd.Series(np.abs(contrib).mean(axis=0), index=FEATURES).sort_values(ascending=False)[:12]

    fraud_rows = np.where(y_test == 1)[0]
    order = fraud_rows[np.argsort(-cal_test[fraud_rows])]
    picks = [order[int(len(order) * q)] for q in (0.05, 0.5, 0.85)] + list(rng.choice(np.where(y_test == 0)[0], 3, replace=False))
    samples = [{"label": "fraud" if y_test[i] == 1 else "legit", "score": round(float(cal_test[i]), 4),
                "transaction": {k: round(float(v), 6) for k, v in df.loc[X_test.index[i], RAW_COLS].items()}} for i in picks]

    # A realistic demo file for batch scoring: 2,000 held-out transactions (30 frauds), with labels
    batch_idx = np.concatenate([rng.choice(fraud_rows, 30, replace=False),
                                rng.choice(np.where(y_test == 0)[0], 1970, replace=False)])
    rng.shuffle(batch_idx)
    df.loc[X_test.index[batch_idx], RAW_COLS + ["Class"]].to_csv(ART_DIR / "sample_batch.csv", index=False)

    fraud_amt = float(amt_test[y_test == 1].sum())
    metrics = {
        "dataset": {"source": source, "rows": int(len(df)), "frauds": int(df.Class.sum()),
                    "fraud_rate": float(df.Class.mean()), "test_rows": int(len(y_test)),
                    "test_frauds": int(y_test.sum()), "test_fraud_amount": round(fraud_amt, 2), "features": FEATURES},
        "costs": {"fn": COST_FN, "fp": COST_FP, "mode": "amount"},
        "baseline": {"always_legit_accuracy": float(1 - y_test.mean()), "always_legit_recall": 0.0,
                     "cost": round(fraud_amt, 2), "cost_fixed": float(y_test.sum() * COST_FN)},
        "best_model": SERVED, "threshold": threshold, "models": results,
        "curves": {"pr": {r["name"]: pr_points(y_test, test_scores[r["name"]]) for r in results},
                   "roc": {r["name"]: roc_points(y_test, test_scores[r["name"]]) for r in results}},
        "threshold_sweep": sweep,
        "importance": [{"feature": k, "value": round(float(v), 4)} for k, v in imp.items()],
        "eda": eda_summary(df), "tuning": tuning, "calibration": calib,
    }
    joblib.dump(final, ART_DIR / "model.joblib")
    joblib.dump(explainer, ART_DIR / "explainer.joblib")
    default = lambda o: o.item() if hasattr(o, "item") else str(o)
    (ART_DIR / "metrics.json").write_text(json.dumps(metrics, default=default))
    (ART_DIR / "samples.json").write_text(json.dumps(samples))
    (ART_DIR / "threshold.json").write_text(json.dumps({
        "model": SERVED, "threshold": threshold, "cost_fn": COST_FN, "cost_fp": COST_FP, "review_cost": COST_FP,
        "cost_mode": "amount", "features": FEATURES, "raw_columns": RAW_COLS, "data_source": source}))
    print(f"Saved artifacts to {ART_DIR}  ({time.time() - t0:.0f}s total)")


if __name__ == "__main__":
    main()
