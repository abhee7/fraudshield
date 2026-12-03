"""Tests for ml.preprocessing and ml.data_check (synthetic TEST-ONLY fixtures in tmp_path)."""
from __future__ import annotations

import csv
import pickle

import numpy as np
import pandas as pd
import pytest
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from ml import data_check
from ml.config import EXPECTED_COLUMNS, FEATURE_COLUMNS, RANDOM_STATE, TEST_SIZE
from ml.preprocessing import (
    amount_outliers_iqr,
    build_preprocessor,
    drop_exact_duplicates,
    load_dataset,
    split_data,
    validate_dataset,
)


# ---------------------------------------------------------------- loading & validation
def test_load_dataset_ok(synthetic_creditcard_csv):
    df = load_dataset(synthetic_creditcard_csv)
    assert list(df.columns) == EXPECTED_COLUMNS
    assert df["Class"].dtype.kind == "i"
    assert set(df["Class"].unique()) <= {0, 1}


def test_load_dataset_missing_file_has_guidance(tmp_path):
    with pytest.raises(FileNotFoundError) as exc:
        load_dataset(tmp_path / "nope.csv")
    msg = str(exc.value)
    assert "kaggle.com/datasets/mlg-ulb/creditcardfraud" in msg
    assert "data_check" in msg


def test_load_dataset_accepts_quoted_class(tmp_path, synthetic_creditcard_df):
    # The original Kaggle file stores Class as quoted strings ("0"/"1").
    path = tmp_path / "quoted.csv"
    df = synthetic_creditcard_df.copy()
    df["Class"] = df["Class"].astype(str)
    df.to_csv(path, index=False, quoting=csv.QUOTE_NONNUMERIC)  # Class written as "0"/"1"
    assert '"0"' in path.read_text()
    loaded = load_dataset(path)
    assert loaded["Class"].dtype.kind == "i"


def test_validate_dataset_summary(synthetic_creditcard_df):
    report = validate_dataset(synthetic_creditcard_df)
    df = synthetic_creditcard_df
    assert report["rows"] == len(df)
    assert report["columns"] == 31
    assert report["fraud"] + report["legit"] == len(df)
    assert report["class_counts"] == {"0": report["legit"], "1": report["fraud"]}
    assert report["missing_values"] == 0
    assert report["duplicate_rows"] == 12
    assert report["duplicate_fraud_rows"] == 2
    assert all(type(v) in (int, float, bool, dict) for v in report.values())


def test_validate_counts_missing_values(synthetic_creditcard_df):
    df = synthetic_creditcard_df.copy()
    df.loc[df.index[:3], "V5"] = np.nan
    report = validate_dataset(df)
    assert report["missing_values"] == 3
    assert report["missing_by_column"] == {"V5": 3}


@pytest.mark.parametrize(
    "mutate, fragment",
    [
        (lambda d: d.drop(columns=["V3"]), "missing columns"),
        (lambda d: d.assign(extra=1), "unexpected columns"),
        (lambda d: d[["Amount", *[c for c in d.columns if c != "Amount"]]], "order"),
        (lambda d: d.assign(V7="x"), "non-numeric"),
        (lambda d: d.assign(Class=d["Class"].replace({1: 2})), "Class"),
    ],
)
def test_validate_dataset_schema_errors(synthetic_creditcard_df, mutate, fragment):
    with pytest.raises(ValueError, match=fragment):
        validate_dataset(mutate(synthetic_creditcard_df.copy()))


def test_load_dataset_bad_columns_raises(tmp_path, synthetic_creditcard_df):
    path = tmp_path / "bad.csv"
    synthetic_creditcard_df.drop(columns=["Amount"]).to_csv(path, index=False)
    with pytest.raises(ValueError):
        load_dataset(path)


# ---------------------------------------------------------------- splitting
def test_split_is_stratified_disjoint_and_ordered(synthetic_creditcard_df):
    df = synthetic_creditcard_df
    X_train, X_test, y_train, y_test = split_data(df)
    assert list(X_train.columns) == FEATURE_COLUMNS
    assert list(X_test.columns) == FEATURE_COLUMNS
    assert isinstance(y_train, pd.Series) and y_train.name == "Class"
    # disjoint by index and by content
    assert set(X_train.index).isdisjoint(X_test.index)
    merged = X_train.merge(X_test, how="inner", on=FEATURE_COLUMNS)
    assert merged.empty, "identical rows found in both train and test"
    # sizes and stratification
    n = len(drop_exact_duplicates(df))
    assert len(X_train) + len(X_test) == n
    assert abs(len(X_test) / n - TEST_SIZE) < 0.01
    overall = df["Class"].mean()
    assert abs(y_train.mean() - overall) < 0.005
    assert abs(y_test.mean() - overall) < 0.005
    assert y_test.sum() >= 1


def test_split_is_reproducible(synthetic_creditcard_df):
    a = split_data(synthetic_creditcard_df, random_state=RANDOM_STATE)
    b = split_data(synthetic_creditcard_df, random_state=RANDOM_STATE)
    assert a[1].index.equals(b[1].index)


def test_split_duplicate_handling(synthetic_creditcard_df):
    df = synthetic_creditcard_df
    X_tr, X_te, _, _ = split_data(df)
    assert len(X_tr) + len(X_te) == len(df) - 12
    X_tr2, X_te2, _, _ = split_data(df, drop_duplicates=False)
    assert len(X_tr2) + len(X_te2) == len(df)


def test_split_does_not_mutate_input(synthetic_creditcard_df):
    before = synthetic_creditcard_df.copy()
    split_data(synthetic_creditcard_df)
    pd.testing.assert_frame_equal(before, synthetic_creditcard_df)


# ---------------------------------------------------------------- preprocessor
def test_preprocessor_output_shape_and_order(synthetic_creditcard_df):
    X_train, X_test, _, _ = split_data(synthetic_creditcard_df)
    pre = build_preprocessor()
    assert isinstance(pre, ColumnTransformer)
    out = pre.fit_transform(X_train)
    assert isinstance(out, pd.DataFrame)
    assert list(out.columns) == FEATURE_COLUMNS
    assert list(pre.get_feature_names_out()) == FEATURE_COLUMNS
    assert out.shape == X_train.shape
    test_out = pre.transform(X_test)
    assert list(test_out.columns) == FEATURE_COLUMNS
    # V columns are untouched
    np.testing.assert_allclose(test_out["V14"].to_numpy(), X_test["V14"].to_numpy())


def test_preprocessor_fit_only_on_train(synthetic_creditcard_df):
    X_train, X_test, _, _ = split_data(synthetic_creditcard_df)
    pre = build_preprocessor().fit(X_train)
    time_scaler = pre.named_transformers_["time"]
    amount_scaler = pre.named_transformers_["amount"]
    assert time_scaler.mean_[0] == pytest.approx(X_train["Time"].mean())
    assert amount_scaler.center_[0] == pytest.approx(X_train["Amount"].median())
    # train output is standardised; test output only approximately
    out = pre.transform(X_train)
    assert out["Time"].mean() == pytest.approx(0.0, abs=1e-9)
    assert pre.n_features_in_ == 30


def test_preprocessor_in_pipeline_is_picklable(synthetic_creditcard_df):
    X_train, X_test, y_train, _ = split_data(synthetic_creditcard_df)
    pipe = Pipeline([("pre", build_preprocessor()), ("clf", LogisticRegression(max_iter=500))])
    pipe.fit(X_train, y_train)
    restored = pickle.loads(pickle.dumps(pipe))
    proba = restored.predict_proba(X_test[FEATURE_COLUMNS])
    assert proba.shape == (len(X_test), 2)


def test_amount_outliers_iqr():
    s = pd.Series([1, 2, 3, 4, 5, 6, 7, 8, 1000])
    res = amount_outliers_iqr(s)
    assert res["method"] == "IQR on Amount"
    assert res["count"] == 1
    assert res["pct"] == pytest.approx(100 / 9, rel=1e-3)
    assert res["lower"] < res["q1"] <= res["q3"] < res["upper"]
    assert amount_outliers_iqr(pd.Series([], dtype=float))["count"] == 0


# ---------------------------------------------------------------- data_check
def test_data_check_missing_file(tmp_path, capsys):
    path = tmp_path / "absent.csv"
    assert data_check.dataset_available(path) is False
    report = data_check.verify_dataset(path)
    assert report["ok"] is False and report["exists"] is False
    assert report["issues"]
    assert data_check.main(["--path", str(path)]) == 1
    out = capsys.readouterr().out
    assert "FAILED" in out and "kaggle.com" in out


def test_data_check_valid_synthetic(synthetic_creditcard_csv):
    report = data_check.verify_dataset(synthetic_creditcard_csv)
    assert report["ok"] is True
    assert report["columns"] == 31 and report["column_names_ok"]
    assert len(report["sha256"]) == 64
    assert report["sha256"] == data_check.file_sha256(synthetic_creditcard_csv)
    # synthetic counts differ from the published ones -> warning, not failure
    assert report["counts_match_expected"] is False
    assert any("counts differ" in w for w in report["warnings"])
    assert data_check.main(["--path", str(synthetic_creditcard_csv)]) == 0


def test_data_check_bad_columns(tmp_path, synthetic_creditcard_df):
    path = tmp_path / "bad.csv"
    synthetic_creditcard_df.drop(columns=["V9"]).to_csv(path, index=False)
    report = data_check.verify_dataset(path)
    assert report["ok"] is False
    assert report["column_names_ok"] is False
    assert any("missing columns" in i for i in report["issues"])
    assert data_check.main(["--path", str(path)]) == 1


def test_data_check_bad_class_values(tmp_path, synthetic_creditcard_df):
    path = tmp_path / "bad_class.csv"
    synthetic_creditcard_df.assign(Class=5).to_csv(path, index=False)
    report = data_check.verify_dataset(path)
    assert report["ok"] is False and report["class_values_ok"] is False


def _isolate_kaggle_env(monkeypatch, tmp_path):
    """No Kaggle credentials of any kind: env vars removed, config dir and home point into tmp_path."""
    for var in ("KAGGLE_USERNAME", "KAGGLE_KEY", "KAGGLE_API_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("KAGGLE_CONFIG_DIR", str(tmp_path / "no_kaggle"))
    monkeypatch.setenv("USERPROFILE", str(tmp_path / "home"))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))


def test_data_check_download_without_credentials(tmp_path, monkeypatch, capsys):
    _isolate_kaggle_env(monkeypatch, tmp_path)
    assert data_check.kaggle_credentials_available() is False
    code = data_check.main(["--download", "--path", str(tmp_path / "creditcard.csv")])
    assert code == 2
    out = capsys.readouterr().out
    assert "kaggle.com/settings" in out
    assert not (tmp_path / "creditcard.csv").exists()


def test_data_check_credentials_never_printed(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KAGGLE_USERNAME", "someuser")
    monkeypatch.setenv("KAGGLE_KEY", "supersecretkey123")
    assert data_check.kaggle_credentials_available() is True

    # Simulate a failing download without touching the network.
    monkeypatch.setattr(data_check, "_download_with_cli", lambda tmp: (False, "error supersecretkey123"))
    monkeypatch.setattr(data_check, "_download_with_http", lambda tmp, u, k: (False, f"401 for {k}"))
    code = data_check.main(["--download", "--path", str(tmp_path / "creditcard.csv")])
    assert code == 2
    assert "supersecretkey123" not in capsys.readouterr().out


def test_data_check_download_moves_csv(tmp_path, monkeypatch, synthetic_creditcard_df):
    monkeypatch.setenv("KAGGLE_USERNAME", "someuser")
    monkeypatch.setenv("KAGGLE_KEY", "k")

    def fake_cli(tmp):
        import zipfile

        csv = tmp / "src.csv"
        synthetic_creditcard_df.to_csv(csv, index=False)
        with zipfile.ZipFile(tmp / "creditcardfraud.zip", "w") as zf:
            zf.write(csv, "creditcard.csv")
        csv.unlink()
        return True, "ok"

    monkeypatch.setattr(data_check, "_download_with_cli", fake_cli)
    dest = tmp_path / "raw" / "creditcard.csv"
    assert data_check.main(["--download", "--path", str(dest)]) == 0
    assert dest.is_file()


# ---------------------------------------------------------------- data_check: kaggle >= 1.8 tokens (QA)
TOKEN = "dummy-kaggle-api-token-for-tests-only"  # fake; never a real credential


@pytest.mark.parametrize("where", ["env_value", "env_path", "config_file", "home_file_txt"])
def test_data_check_detects_api_token(tmp_path, monkeypatch, where):
    _isolate_kaggle_env(monkeypatch, tmp_path)
    if where == "env_value":
        monkeypatch.setenv("KAGGLE_API_TOKEN", TOKEN)
    elif where == "env_path":
        f = tmp_path / "tok.txt"
        f.write_text(TOKEN + "\n", encoding="utf-8")
        monkeypatch.setenv("KAGGLE_API_TOKEN", str(f))
    elif where == "config_file":
        (tmp_path / "no_kaggle").mkdir()
        (tmp_path / "no_kaggle" / "access_token").write_text(TOKEN, encoding="utf-8")
    else:
        (tmp_path / "home" / ".kaggle").mkdir(parents=True)
        (tmp_path / "home" / ".kaggle" / "access_token.txt").write_text(TOKEN, encoding="utf-8")
    assert data_check.kaggle_credentials_available() is True
    assert data_check._read_access_token()[0] == TOKEN
    assert all(TOKEN not in s for s in data_check.kaggle_credential_sources())


def test_data_check_token_download_falls_back_to_bearer_http(tmp_path, monkeypatch, capsys):
    _isolate_kaggle_env(monkeypatch, tmp_path)
    monkeypatch.setenv("KAGGLE_API_TOKEN", TOKEN)
    seen = {}
    monkeypatch.setattr(data_check, "_download_with_cli", lambda tmp: (False, f"cli error {TOKEN}"))

    def fake_http(tmp, authorization):
        seen["auth"] = authorization
        return False, f"401 Unauthorized for {authorization}"

    monkeypatch.setattr(data_check, "_http_download", fake_http)
    code = data_check.main(["--download", "--path", str(tmp_path / "creditcard.csv")])
    assert code == 2
    assert seen["auth"] == f"Bearer {TOKEN}"
    out = capsys.readouterr().out
    assert TOKEN not in out
    assert "KAGGLE_API_TOKEN environment variable" in out


def test_data_check_oauth_only_uses_cli(tmp_path, monkeypatch, capsys):
    _isolate_kaggle_env(monkeypatch, tmp_path)
    (tmp_path / "home" / ".kaggle").mkdir(parents=True)
    (tmp_path / "home" / ".kaggle" / "credentials.json").write_text('{"refresh_token": "x"}', encoding="utf-8")
    assert data_check.kaggle_credentials_available() is True
    monkeypatch.setattr(data_check, "_download_with_cli", lambda tmp: (False, "cli failed"))
    monkeypatch.setattr(data_check, "_http_download", lambda *a: pytest.fail("no REST fallback for OAuth"))
    assert data_check.main(["--download", "--path", str(tmp_path / "creditcard.csv")]) == 2
    assert "kaggle auth login" in capsys.readouterr().out
