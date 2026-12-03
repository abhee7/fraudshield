/**
 * TypeScript mirror of the FastAPI schemas (backend/app/schemas/*.py) and the artifact JSON
 * contract (docs/architecture.md §4). The backend is the source of truth.
 */
import type { Prediction, RiskLevel } from '@/components/ui'

export type { Prediction, RiskLevel }

/** Where a stored prediction came from (SQLite `transactions.source`). */
export type TransactionSource = 'manual' | 'dataset_sample' | 'simulated' | 'batch'
export type ReviewStatus = 'PENDING' | 'CONFIRMED_FRAUD' | 'CONFIRMED_LEGITIMATE'
export type SortBy = 'created_at' | 'transaction_amount' | 'fraud_probability' | 'id'
export type SortOrder = 'asc' | 'desc'

/** The 30 model inputs: Time, V1..V28, Amount. */
export type TransactionFeatures = Record<string, number>

/* ───────────────────────── Errors ───────────────────────── */

export interface ApiValidationIssue {
  loc: string[]
  msg: string
  type?: string
}

/** Normalised error thrown by every function in services/api.ts. */
export interface ApiError {
  /** HTTP status; 0 when the server could not be reached. */
  status: number
  /** Human-readable message (`detail` from the API when available). */
  detail: string
  errors?: ApiValidationIssue[]
}

/* ───────────────────────── Health ───────────────────────── */

export interface HealthResponse {
  status: string
  model_loaded: boolean
  model_name: string | null
  dataset_available: boolean
  artifacts_available: boolean
  artifacts: Record<string, boolean>
  version: string
  time: string
}

/* ───────────────────────── Prediction ───────────────────────── */

export interface PredictRequest {
  features: TransactionFeatures
  source?: 'manual' | 'dataset_sample'
  actual_label?: 0 | 1 | null
  reference?: string
}

export interface PredictionResult {
  id: number
  transaction_reference: string
  prediction: Prediction
  is_fraud: boolean
  fraud_probability: number
  confidence: number
  risk_level: RiskLevel
  threshold: number
  model_name: string
  transaction_amount: number
  source: TransactionSource
  actual_label: number | null
  created_at: string
}

export interface TransactionOut extends PredictionResult {
  review_status: ReviewStatus
  reviewed_at: string | null
  review_note: string | null
  batch_id: string | null
  features: TransactionFeatures | null
}

export interface TransactionPage {
  items: TransactionOut[]
  total: number
  page: number
  page_size: number
  /** 0 when there are no results. */
  pages: number
}

export interface TransactionQuery {
  page?: number
  page_size?: number
  search?: string
  prediction?: Prediction
  risk_level?: RiskLevel
  source?: TransactionSource
  review_status?: ReviewStatus
  sort_by?: SortBy
  sort_order?: SortOrder
  /** YYYY-MM-DD (UTC, inclusive) */
  date_from?: string
  date_to?: string
}

export interface FeedbackRequest {
  review_status: 'CONFIRMED_FRAUD' | 'CONFIRMED_LEGITIMATE'
  note?: string
}

export interface ConfusionMatrix {
  tn: number
  fp: number
  fn: number
  tp: number
}

export interface BatchEvaluation {
  precision: number | null
  recall: number | null
  f1: number | null
  accuracy: number | null
  confusion_matrix: ConfusionMatrix
  support: Record<string, number>
}

export interface BatchResult {
  batch_id: string
  total_rows: number
  fraud_count: number
  legit_count: number
  items: PredictionResult[]
  items_truncated: boolean
  evaluation: BatchEvaluation | null
}

/* ───────────────────────── Samples / simulation ───────────────────────── */

export interface SampleTransaction {
  sample_id: string
  label: number
  features: TransactionFeatures
}

export interface SimulateRequest {
  count: number
  fraud_ratio: number
  seed?: number
}

/* ───────────────────────── Dashboard ───────────────────────── */

export interface DatasetSummary {
  rows: number
  fraud: number
  legit: number
  /** Percentage 0–100. */
  fraud_pct: number
}

export interface ActivityDay {
  date: string
  fraud: number
  legitimate: number
}

export interface LiveStats {
  total_analysed: number
  fraud_detected: number
  legitimate: number
  /** Percentage 0–100. */
  fraud_pct: number
  /** Fraction 0–1; null when no labelled frauds exist. */
  detection_rate: number | null
  labelled_count: number
  recent_suspicious: PredictionResult[]
  activity: ActivityDay[]
}

export interface ModelSummary {
  key: string | null
  name: string
  recall: number | null
  precision: number | null
  f1: number | null
  roc_auc: number | null
  pr_auc: number | null
  threshold: number | null
}

export interface DashboardStats {
  dataset: DatasetSummary | null
  live: LiveStats
  model: ModelSummary | null
}

/* ───────────────────────── Analytics / EDA ───────────────────────── */

export interface AmountStats {
  count?: number
  mean: number | null
  median: number | null
  min?: number | null
  max: number | null
  std: number | null
}

export interface EdaReport {
  rows: number
  columns: number
  fraud: number
  legit: number
  /** Percentage 0–100. */
  fraud_pct: number
  missing_values: number
  duplicate_rows: number
  duplicate_fraud_rows: number
  amount_stats: { legit: AmountStats; fraud: AmountStats }
  amount_histogram: { bin_start: number; bin_end: number; legit: number; fraud: number }[]
  /** `fraud_rate` is a percentage 0–100. */
  hourly: { hour: number; legit: number; fraud: number; fraud_rate: number }[]
  time_series: { hour_index: number; legit: number; fraud: number }[]
  class_correlation: { feature: string; correlation: number | null }[]
  /** `pct` is a percentage 0–100. */
  outliers: { method: string; count: number; pct: number; lower?: number | null; upper?: number | null; by_class?: { legit: number; fraud: number } }
  source?: string
  generated_at?: string
}

export interface LiveAnalytics {
  total: number
  prediction_counts: Record<string, number>
  risk_distribution: Record<string, number>
  source_counts: Record<string, number>
  review_counts: Record<string, number>
  daily: ActivityDay[]
  amount_buckets: { bucket: string; fraud: number; legitimate: number }[]
}

export interface PrecisionRecallRow {
  model: string
  key: string | null
  precision: number | null
  recall: number | null
  f1: number | null
}

export interface ModelAnalytics {
  name: string | null
  confusion_matrix: ConfusionMatrix | null
  precision_recall: PrecisionRecallRow[]
}

export interface AnalyticsResponse {
  dataset: EdaReport | null
  live: LiveAnalytics
  model: ModelAnalytics | null
}

/* ───────────────────────── Model performance ───────────────────────── */

export interface CvSummary {
  folds: number
  metric: string
  mean: number | null
  std: number | null
  skipped?: boolean
}

export interface ModelMetrics {
  key: string
  name: string
  imbalance_strategy: string
  threshold: number
  accuracy: number | null
  precision: number | null
  recall: number | null
  f1: number | null
  roc_auc: number | null
  pr_auc: number | null
  false_positive_rate: number | null
  confusion_matrix: ConfusionMatrix
  classification_report?: Record<string, unknown>
  cv: CvSummary | null
  roc_curve: { fpr: number; tpr: number }[]
  pr_curve: { recall: number; precision: number }[]
  train_seconds: number | null
}

export interface ImbalanceExperiment {
  model_key: string
  model_name?: string
  strategy: string
  threshold?: number
  precision: number | null
  recall: number | null
  f1: number | null
  pr_auc: number | null
  roc_auc: number | null
  selected?: boolean
}

export interface ModelMetadata {
  model_name?: string
  model_key?: string
  imbalance_strategy?: string
  threshold?: number
  threshold_method?: string
  trained_at?: string
  dataset?: { rows?: number; fraud?: number; legit?: number; sha256?: string; source?: string; url?: string }
  split?: {
    test_size?: number
    random_state?: number
    train_rows?: number
    test_rows?: number
    stratified?: boolean
    deduplicated?: boolean
    duplicates_removed?: number
    validation?: { rows?: number; fraction_of_train?: number }
  }
  library_versions?: Record<string, string>
  [key: string]: unknown
}

export interface PerformanceUnavailable {
  available: false
  message: string | null
  model_loaded: boolean | null
}

export interface PerformanceAvailable {
  available: true
  model_loaded: boolean | null
  best_model_key: string | null
  selection_criterion: string | null
  threshold: number | null
  threshold_method: string | null
  /** Rows of the held-out test split (metrics.json `test_support`). */
  test_support: { total: number; fraud: number; legit: number } | null
  /** Ratio 0–1: accuracy of always predicting LEGITIMATE on the test split. */
  baseline_all_legit_accuracy: number | null
  models: ModelMetrics[]
  imbalance_experiments: ImbalanceExperiment[]
  feature_importance: { feature: string; importance: number | null }[]
  feature_importance_method: string | null
  metadata: ModelMetadata | null
}

export type PerformanceResponse = PerformanceAvailable | PerformanceUnavailable
