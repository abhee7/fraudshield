"""Tests for ml.eda using TEST-ONLY synthetic data; all output goes to tmp_path."""
from __future__ import annotations

import json

import pytest

from ml import eda as eda_mod
from ml.config import ARTIFACTS_DIR, EDA_FILE, FEATURE_COLUMNS

REQUIRED_KEYS = {
    "rows", "columns", "fraud", "legit", "fraud_pct", "missing_values", "duplicate_rows",
    "duplicate_fraud_rows", "amount_stats", "amount_histogram", "hourly", "time_series",
    "class_correlation", "outliers", "generated_at",
}


@pytest.fixture
def eda_result(synthetic_creditcard_df, tmp_path):
    out_dir = tmp_path / "artifacts"
    return eda_mod.run_eda(synthetic_creditcard_df, out_dir=out_dir), out_dir


def test_eda_json_keys_and_counts(eda_result, synthetic_creditcard_df):
    eda, out_dir = eda_result
    assert REQUIRED_KEYS <= set(eda)
    df = synthetic_creditcard_df
    assert eda["rows"] == len(df) and eda["columns"] == 31
    assert eda["fraud"] == int(df["Class"].sum())
    assert eda["legit"] == len(df) - eda["fraud"]
    assert eda["fraud_pct"] == pytest.approx(100 * eda["fraud"] / len(df), abs=1e-4)
    assert eda["duplicate_rows"] == 12 and eda["duplicate_fraud_rows"] == 2
    assert eda["generated_at"].endswith("Z")


def test_eda_json_written_and_serialisable(eda_result):
    eda, out_dir = eda_result
    path = out_dir / EDA_FILE
    assert path.is_file()
    loaded = json.loads(path.read_text(encoding="utf-8"))
    assert loaded == eda
    # strict JSON: no NaN / numpy types
    json.dumps(eda, allow_nan=False)


def test_eda_sections(eda_result, synthetic_creditcard_df):
    eda, _ = eda_result
    df = synthetic_creditcard_df
    for cls in ("legit", "fraud"):
        assert {"mean", "median", "max", "std"} <= set(eda["amount_stats"][cls])

    hist = eda["amount_histogram"]
    assert hist[0]["bin_start"] == 0
    assert all(h["bin_end"] > h["bin_start"] for h in hist)
    assert all(a["bin_end"] == b["bin_start"] for a, b in zip(hist, hist[1:]))
    assert sum(h["legit"] + h["fraud"] for h in hist) == len(df)
    assert hist[-1]["bin_end"] > df["Amount"].max()

    assert [h["hour"] for h in eda["hourly"]] == list(range(24))
    assert sum(h["fraud"] for h in eda["hourly"]) == eda["fraud"]
    assert all(0 <= h["fraud_rate"] <= 100 for h in eda["hourly"])

    assert [t["hour_index"] for t in eda["time_series"]] == list(range(48))
    assert sum(t["legit"] + t["fraud"] for t in eda["time_series"]) == len(df)

    corr = eda["class_correlation"]
    assert len(corr) == 15
    assert all(c["feature"] in FEATURE_COLUMNS for c in corr)
    mags = [abs(c["correlation"]) for c in corr]
    assert mags == sorted(mags, reverse=True)
    # the synthetic fraud signal lives in V14/V12/V17/V10/V4/V11
    assert corr[0]["feature"] in {"V14", "V12", "V17", "V10", "V4", "V11"}

    out = eda["outliers"]
    assert out["method"] == "IQR on Amount"
    assert 0 <= out["count"] <= len(df) and 0 <= out["pct"] <= 100


def test_eda_figures_written(eda_result):
    eda, out_dir = eda_result
    figures = eda["figures"]
    assert set(figures) == set(eda_mod.FIGURE_FILES)
    for name in figures.values():
        f = out_dir / "figures" / name
        assert f.is_file() and f.stat().st_size > 1000


def test_eda_no_figures(synthetic_creditcard_df, tmp_path):
    eda = eda_mod.run_eda(synthetic_creditcard_df, out_dir=tmp_path, figures=False)
    assert "figures" not in eda
    assert not (tmp_path / "figures").exists()


def test_amount_bin_edges():
    edges = eda_mod.amount_bin_edges(25691.16)
    assert edges[:6] == [0, 1, 2, 5, 10, 20]
    assert edges[-1] > 25691.16 and edges[-2] <= 25691.16
    assert eda_mod.amount_bin_edges(0) == [0, 1]


def test_to_jsonable_handles_numpy_and_nan():
    import numpy as np

    out = eda_mod.to_jsonable({"a": np.int64(3), "b": np.float32(1.5), "c": float("nan"),
                               "d": [np.bool_(True)], 5: np.inf})
    assert out == {"a": 3, "b": 1.5, "c": None, "d": [True], "5": None}
    json.dumps(out, allow_nan=False)


def test_eda_cli_missing_dataset_writes_nothing(tmp_path, capsys):
    out_dir = tmp_path / "out"
    code = eda_mod.main(["--csv", str(tmp_path / "missing.csv"), "--out-dir", str(out_dir)])
    assert code == 1
    assert not out_dir.exists()
    assert "Nothing was written" in capsys.readouterr().out


def test_eda_cli_on_csv(synthetic_creditcard_csv, tmp_path):
    out_dir = tmp_path / "cli_out"
    assert eda_mod.main(["--csv", str(synthetic_creditcard_csv), "--out-dir", str(out_dir), "--no-figures"]) == 0
    assert (out_dir / EDA_FILE).is_file()
    assert out_dir.resolve() != ARTIFACTS_DIR.resolve()
