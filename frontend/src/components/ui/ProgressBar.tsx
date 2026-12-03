import type { ReactNode } from 'react'
import { cn } from './cn'
import { RISK_META, TONE_CLASSES, getRiskLevel, type RiskLevel, type Tone } from './semantic'

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)
const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`

export interface ProgressBarProps {
  /** Current value (0..max). */
  value: number
  max?: number
  tone?: Tone
  label?: ReactNode
  /** Show the formatted value on the right of the label row. */
  showValue?: boolean
  /** Custom value text; defaults to a percentage. */
  valueText?: string
  size?: 'xs' | 'sm' | 'md'
  className?: string
}

/** Simple horizontal bar for ratios (recall, share of fraud, upload progress …). */
export function ProgressBar({
  value,
  max = 1,
  tone = 'primary',
  label,
  showValue = false,
  valueText,
  size = 'sm',
  className,
}: ProgressBarProps) {
  const ratio = clamp01(max > 0 ? value / max : 0)
  const text = valueText ?? pct(ratio)
  return (
    <div className={cn('w-full', className)}>
      {label || showValue ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
          {label ? <span className="text-fg-muted">{label}</span> : <span />}
          {showValue ? <span className="num font-medium text-fg">{text}</span> : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 1000) / 10}
        aria-valuetext={text}
        aria-label={typeof label === 'string' ? label : undefined}
        className={cn(
          'w-full overflow-hidden rounded-full bg-surface-3',
          size === 'xs' && 'h-1',
          size === 'sm' && 'h-1.5',
          size === 'md' && 'h-2.5',
        )}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500 ease-out', TONE_CLASSES[tone].bar)}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  )
}

export interface ProbabilityMeterProps {
  /** P(fraud) in 0..1. */
  probability: number
  /** Decision threshold t in 0..1 (metadata.threshold). Enables risk zones + marker. */
  threshold?: number
  /** Risk level from the API. If omitted it is derived from probability + threshold. */
  riskLevel?: RiskLevel
  label?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Show 0 / 25 / 50 / 75 / 100 % scale beneath the track. */
  showScale?: boolean
  /** Show the large percentage readout. */
  showValue?: boolean
  className?: string
}

const ZONE_BG: Record<RiskLevel, string> = {
  LOW: 'bg-success-500/22',
  MEDIUM: 'bg-warning-500/24',
  HIGH: 'bg-serious-500/24',
  CRITICAL: 'bg-danger-500/28',
}
const FILL: Record<RiskLevel, string> = {
  LOW: 'bg-success-400 shadow-[0_0_12px_-2px_var(--color-success-400)]',
  MEDIUM: 'bg-warning-400 shadow-[0_0_12px_-2px_var(--color-warning-400)]',
  HIGH: 'bg-serious-400 shadow-[0_0_12px_-2px_var(--color-serious-400)]',
  CRITICAL: 'bg-danger-400 shadow-[0_0_14px_-1px_var(--color-danger-400)]',
}

/**
 * Gauge-like bar for fraud probability. Track is tinted by the four risk zones of
 * architecture.md §5 (they move with the threshold); a vertical marker shows t.
 */
export function ProbabilityMeter({
  probability,
  threshold,
  riskLevel,
  label = 'Fraud probability',
  size = 'md',
  showScale = true,
  showValue = true,
  className,
}: ProbabilityMeterProps) {
  const p = clamp01(probability)
  const t = threshold === undefined ? undefined : clamp01(threshold)
  const level: RiskLevel | undefined = riskLevel ?? (t === undefined ? undefined : getRiskLevel(p, t))
  const meta = level ? RISK_META[level] : undefined

  // Zone boundaries derived from the risk rule.
  const zones: { level: RiskLevel; from: number; to: number }[] =
    t === undefined
      ? []
      : [
          { level: 'LOW' as const, from: 0, to: Math.min(0.1, t) },
          { level: 'MEDIUM' as const, from: Math.min(0.1, t), to: t },
          { level: 'HIGH' as const, from: t, to: Math.max(0.9, t) },
          { level: 'CRITICAL' as const, from: Math.max(0.9, t), to: 1 },
        ].filter((z) => z.to > z.from)

  const trackH = size === 'sm' ? 'h-2' : size === 'lg' ? 'h-4' : 'h-3'
  const valueText = `${pct(p)} fraud probability${meta ? `, ${meta.label.toLowerCase()} risk` : ''}${
    t !== undefined ? `, threshold ${pct(t)}` : ''
  }`

  return (
    <div className={cn('w-full', className)}>
      {showValue || label ? (
        <div className="mb-2 flex items-end justify-between gap-3">
          {label ? <span className="text-sm text-fg-muted">{label}</span> : <span />}
          {showValue ? (
            <span
              className={cn(
                'num font-mono font-semibold tracking-tight',
                size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-base' : 'text-2xl',
                meta ? meta.textClass : 'text-fg',
              )}
            >
              {pct(p)}
            </span>
          ) : null}
        </div>
      ) : null}

      <div
        role="meter"
        aria-label={typeof label === 'string' ? label : 'Fraud probability'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 1000) / 10}
        aria-valuetext={valueText}
        className="relative"
      >
        <div className={cn('relative w-full overflow-hidden rounded-full bg-surface-3 ring-1 ring-line ring-inset', trackH)}>
          {zones.map((z) => (
            <div
              key={z.level}
              className={cn('absolute inset-y-0', ZONE_BG[z.level])}
              style={{ left: `${z.from * 100}%`, width: `${(z.to - z.from) * 100}%` }}
            />
          ))}
          <div
            className={cn(
              'absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out',
              level ? FILL[level] : 'bg-primary-400',
            )}
            style={{ width: `${Math.max(p * 100, p > 0 ? 1.5 : 0)}%` }}
          />
        </div>

        {t !== undefined ? (
          <div className="pointer-events-none absolute -top-1 -bottom-1 w-0" style={{ left: `${t * 100}%` }} aria-hidden="true">
            <div className="absolute inset-y-0 -left-px w-0.5 rounded-full bg-fg shadow-[0_0_0_2px_var(--color-surface)]" />
          </div>
        ) : null}
      </div>

      {showScale || t !== undefined ? (
        <div className="relative mt-2 h-4 text-[11px] text-fg-subtle" aria-hidden="true">
          {showScale
            ? [0, 0.25, 0.5, 0.75, 1].map((s) => (
                <span
                  key={s}
                  className={cn('num absolute top-0', s === 0 ? 'left-0' : s === 1 ? 'right-0' : '-translate-x-1/2')}
                  style={s === 0 || s === 1 ? undefined : { left: `${s * 100}%` }}
                >
                  {s * 100}%
                </span>
              ))
            : null}
          {t !== undefined ? (
            <span
              className="num absolute top-4 -translate-x-1/2 rounded bg-surface-3 px-1.5 py-0.5 font-mono whitespace-nowrap text-fg-muted ring-1 ring-line-strong"
              style={{ left: `clamp(2.5rem, ${t * 100}%, calc(100% - 2.5rem))` }}
            >
              t = {t.toFixed(2)}
            </span>
          ) : null}
        </div>
      ) : null}
      {t !== undefined ? <div className="h-5" aria-hidden="true" /> : null}
    </div>
  )
}
