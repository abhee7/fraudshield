"""Shared constants and paths for the FraudShield ML pipeline (owned by the Architect).

All paths are resolved relative to the ``backend/`` directory so the pipeline works no matter
which directory it is launched from. Override via environment variables when needed.
"""
from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent

DATA_DIR = BACKEND_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
PROCESSED_DIR = DATA_DIR / "processed"
RAW_CSV = Path(os.getenv("FRAUDSHIELD_RAW_CSV", RAW_DIR / "creditcard.csv"))

ARTIFACTS_DIR = Path(os.getenv("FRAUDSHIELD_ARTIFACTS_DIR", BACKEND_DIR / "artifacts"))
if not ARTIFACTS_DIR.is_absolute():
    ARTIFACTS_DIR = BACKEND_DIR / ARTIFACTS_DIR
FIGURES_DIR = ARTIFACTS_DIR / "figures"

DOCS_DIR = BACKEND_DIR.parent / "docs"

# ---- Dataset schema (Kaggle mlg-ulb/creditcardfraud) ----
PCA_COLUMNS = [f"V{i}" for i in range(1, 29)]
FEATURE_COLUMNS = ["Time", *PCA_COLUMNS, "Amount"]
TARGET_COLUMN = "Class"
EXPECTED_COLUMNS = [*FEATURE_COLUMNS, TARGET_COLUMN]

EXPECTED_ROWS = 284_807
EXPECTED_FRAUD = 492
EXPECTED_LEGIT = 284_315

DATASET_SOURCE = "Kaggle: mlg-ulb/creditcardfraud (ULB Machine Learning Group & Worldline)"
DATASET_URL = "https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud"
KAGGLE_DATASET = "mlg-ulb/creditcardfraud"

# ---- Experiment settings ----
RANDOM_STATE = 42
TEST_SIZE = 0.20
CV_FOLDS = 5

# ---- Artifact file names ----
MODEL_FILE = "model.joblib"
PREPROCESSOR_FILE = "preprocessor.joblib"
METADATA_FILE = "metadata.json"
METRICS_FILE = "metrics.json"
EDA_FILE = "eda.json"
SAMPLES_FILE = "sample_transactions.json"
