"""DDL for the FraudShield SQLite database. Tables match architecture.md section 6 exactly."""

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_reference TEXT UNIQUE NOT NULL,
  transaction_amount REAL NOT NULL,
  prediction TEXT NOT NULL CHECK (prediction IN ('FRAUD','LEGITIMATE')),
  fraud_probability REAL NOT NULL,
  confidence REAL NOT NULL,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  model_name TEXT NOT NULL,
  threshold REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual','dataset_sample','simulated','batch')),
  actual_label INTEGER NULL,
  features_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','CONFIRMED_FRAUD','CONFIRMED_LEGITIMATE')),
  reviewed_at TEXT NULL,
  review_note TEXT NULL,
  batch_id TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions (created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_prediction ON transactions (prediction);
CREATE INDEX IF NOT EXISTS idx_transactions_risk_level ON transactions (risk_level);
CREATE INDEX IF NOT EXISTS idx_transactions_batch_id ON transactions (batch_id);

CREATE TABLE IF NOT EXISTS model_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_key TEXT NOT NULL, model_name TEXT NOT NULL,
  accuracy REAL, precision REAL, recall REAL, f1 REAL, roc_auc REAL, pr_auc REAL,
  is_best INTEGER NOT NULL DEFAULT 0, trained_at TEXT, loaded_at TEXT NOT NULL
);
"""
