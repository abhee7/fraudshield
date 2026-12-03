import { Database, FileSpreadsheet, FlaskConical, Hand, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/components/ui'
import type { ReviewStatus, TransactionSource } from '@/types/api'

export const TRANSACTION_SOURCE_META: Record<TransactionSource, { label: string; icon: LucideIcon; tone: Tone; description: string }> = {
  manual: { label: 'Manual', icon: Hand, tone: 'neutral', description: 'Entered by hand in the detection form' },
  dataset_sample: {
    label: 'Dataset sample',
    icon: Database,
    tone: 'primary',
    description: 'A real row from the held-out test split, with its known label',
  },
  simulated: {
    label: 'Simulated',
    icon: FlaskConical,
    tone: 'warning',
    description: 'Simulated stream: a replayed real held-out test transaction',
  },
  batch: { label: 'Batch CSV', icon: FileSpreadsheet, tone: 'neutral', description: 'Uploaded in a CSV batch' },
}

export const TRANSACTION_SOURCES: readonly TransactionSource[] = ['manual', 'dataset_sample', 'simulated', 'batch']

export const REVIEW_META: Record<ReviewStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending review', tone: 'neutral' },
  CONFIRMED_FRAUD: { label: 'Confirmed fraud', tone: 'danger' },
  CONFIRMED_LEGITIMATE: { label: 'Confirmed legitimate', tone: 'success' },
}

export const REVIEW_STATUSES: readonly ReviewStatus[] = ['PENDING', 'CONFIRMED_FRAUD', 'CONFIRMED_LEGITIMATE']

export const MODEL_DISPLAY_NAMES: Record<string, string> = {
  logistic_regression: 'Logistic Regression',
  decision_tree: 'Decision Tree',
  random_forest: 'Random Forest',
  xgboost: 'XGBoost',
}

/** True-label text for a 0/1 label. */
export function labelText(label: number | null | undefined): string {
  if (label === 1) return 'Fraud'
  if (label === 0) return 'Legitimate'
  return 'Unknown'
}
