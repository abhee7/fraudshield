/**
 * Shared semantic vocabulary for the UI: tones, risk levels, predictions and data sources.
 * Mirrors docs/architecture.md §5 — the backend is the source of truth for risk levels;
 * `getRiskLevel` exists only to render previews/markers consistently on the client.
 */
import {
  Activity,
  Cpu,
  Database,
  FlaskConical,
  CircleAlert,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'

/** Visual tone shared by Badge, StatCard, Alert, ProgressBar … */
export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'serious' | 'danger'

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type Prediction = 'FRAUD' | 'LEGITIMATE'

/** Where a figure comes from — the UI must always make this explicit. */
export type DataSource = 'dataset' | 'live' | 'model' | 'simulated'

export const RISK_LEVELS: readonly RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

export interface RiskMeta {
  label: string
  tone: Tone
  icon: LucideIcon
  /** Text colour class (AA on all surfaces). */
  textClass: string
  /** Hex for SVG / charts. */
  color: string
  description: string
}

export const RISK_META: Record<RiskLevel, RiskMeta> = {
  LOW: {
    label: 'Low',
    tone: 'success',
    icon: ShieldCheck,
    textClass: 'text-success-400',
    color: '#34d399',
    description: 'P(fraud) below 10% and below the decision threshold.',
  },
  MEDIUM: {
    label: 'Medium',
    tone: 'warning',
    icon: CircleAlert,
    textClass: 'text-warning-400',
    color: '#f7b93e',
    description: 'P(fraud) of at least 10% but still below the decision threshold.',
  },
  HIGH: {
    label: 'High',
    tone: 'serious',
    icon: TriangleAlert,
    textClass: 'text-serious-400',
    color: '#ff8b4d',
    description: 'P(fraud) at or above the decision threshold and below 90%.',
  },
  CRITICAL: {
    label: 'Critical',
    tone: 'danger',
    icon: ShieldX,
    textClass: 'text-danger-400',
    color: '#ff5d6c',
    description: 'P(fraud) of 90% or more and at or above the decision threshold.',
  },
}

export interface PredictionMeta {
  label: string
  tone: Tone
  icon: LucideIcon
  color: string
}

export const PREDICTION_META: Record<Prediction, PredictionMeta> = {
  FRAUD: { label: 'Fraud', tone: 'danger', icon: ShieldAlert, color: '#e5484d' },
  LEGITIMATE: { label: 'Legitimate', tone: 'success', icon: ShieldCheck, color: '#19a08a' },
}

export interface SourceMeta {
  label: string
  icon: LucideIcon
  description: string
}

export const SOURCE_META: Record<DataSource, SourceMeta> = {
  dataset: {
    label: 'Dataset',
    icon: Database,
    description: 'Computed offline from the ULB credit-card fraud dataset (static).',
  },
  live: {
    label: 'Live',
    icon: Activity,
    description: 'Computed from predictions recorded by this FraudShield instance.',
  },
  model: {
    label: 'Model',
    icon: Cpu,
    description: 'Evaluation metrics of the trained model on the held-out test split.',
  },
  simulated: {
    label: 'Simulated',
    icon: FlaskConical,
    description: 'Stream simulated by replaying real held-out test transactions.',
  },
}

/**
 * Client-side mirror of the risk rule (architecture.md §5). Use for previews such as the
 * ProbabilityMeter zones; always display the backend's `risk_level` for real results.
 */
export function getRiskLevel(p: number, threshold: number): RiskLevel {
  if (p >= threshold) return p >= 0.9 ? 'CRITICAL' : 'HIGH'
  return p >= 0.1 ? 'MEDIUM' : 'LOW'
}

/** Tone -> class fragments. Kept as full literal strings so Tailwind can detect them. */
export const TONE_CLASSES: Record<
  Tone,
  { soft: string; outline: string; solid: string; text: string; dot: string; bar: string; iconWrap: string }
> = {
  neutral: {
    soft: 'bg-surface-3 text-fg-muted ring-line-strong',
    outline: 'text-fg-muted ring-line-strong',
    solid: 'bg-fg-muted text-canvas ring-transparent',
    text: 'text-fg-muted',
    dot: 'bg-fg-subtle',
    bar: 'bg-fg-subtle',
    iconWrap: 'bg-surface-3 text-fg-muted ring-line-strong',
  },
  primary: {
    soft: 'bg-primary-500/15 text-primary-200 ring-primary-400/30',
    outline: 'text-primary-300 ring-primary-400/50',
    solid: 'bg-primary-600 text-white ring-transparent',
    text: 'text-primary-400',
    dot: 'bg-primary-400',
    bar: 'bg-primary-500',
    iconWrap: 'bg-primary-500/12 text-primary-300 ring-primary-400/25',
  },
  success: {
    soft: 'bg-success-500/15 text-success-300 ring-success-400/30',
    outline: 'text-success-400 ring-success-400/50',
    solid: 'bg-success-600 text-white ring-transparent',
    text: 'text-success-400',
    dot: 'bg-success-400',
    bar: 'bg-success-500',
    iconWrap: 'bg-success-500/12 text-success-300 ring-success-400/25',
  },
  warning: {
    soft: 'bg-warning-500/15 text-warning-300 ring-warning-400/30',
    outline: 'text-warning-400 ring-warning-400/50',
    solid: 'bg-warning-400 text-canvas ring-transparent',
    text: 'text-warning-400',
    dot: 'bg-warning-400',
    bar: 'bg-warning-500',
    iconWrap: 'bg-warning-500/12 text-warning-300 ring-warning-400/25',
  },
  serious: {
    soft: 'bg-serious-500/15 text-serious-300 ring-serious-400/30',
    outline: 'text-serious-400 ring-serious-400/50',
    solid: 'bg-serious-400 text-canvas ring-transparent',
    text: 'text-serious-400',
    dot: 'bg-serious-400',
    bar: 'bg-serious-500',
    iconWrap: 'bg-serious-500/12 text-serious-300 ring-serious-400/25',
  },
  danger: {
    soft: 'bg-danger-500/15 text-danger-300 ring-danger-400/30',
    outline: 'text-danger-400 ring-danger-400/50',
    solid: 'bg-danger-600 text-white ring-transparent',
    text: 'text-danger-400',
    dot: 'bg-danger-400',
    bar: 'bg-danger-500',
    iconWrap: 'bg-danger-500/12 text-danger-300 ring-danger-400/25',
  },
}
