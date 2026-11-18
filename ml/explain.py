"""Per-transaction explanations (SHAP-style contributions) for the served model.

* XGBoost  -> native TreeSHAP via pred_contribs (exact, no extra dependency)
* Random Forest -> shap.TreeExplainer
* Logistic Regression -> coefficient x scaled value (exact in log-odds space)
"""
import numpy as np
import pandas as pd


def contributions(pipeline, X: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Return (contribs[n, n_features], base_value[n]) in log-odds (or probability for RF)."""
    clf = pipeline.named_steps["clf"]
    name = type(clf).__name__

    if name == "XGBClassifier":
        import xgboost as xgb

        raw = clf.get_booster().predict(xgb.DMatrix(X, feature_names=list(X.columns)), pred_contribs=True)
        return raw[:, :-1], raw[:, -1]

    if name == "RandomForestClassifier":
        import shap

        explainer = shap.TreeExplainer(clf)
        values = explainer.shap_values(X, check_additivity=False)
        values = np.asarray(values)
        if values.ndim == 3:            # (n, features, classes) or (classes, n, features)
            values = values[..., 1] if values.shape[-1] == 2 else values[1]
        base = np.atleast_1d(explainer.expected_value)
        return values, np.full(len(X), base[-1])

    if name == "LogisticRegression":
        scaler = pipeline.named_steps.get("scaler")
        Z = scaler.transform(X) if scaler is not None else X.to_numpy()
        contrib = Z * clf.coef_[0]
        return contrib, np.full(len(X), clf.intercept_[0])

    raise ValueError(f"No explainer for {name}")
