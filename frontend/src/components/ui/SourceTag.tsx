import { cn } from './cn'
import { SOURCE_META, type DataSource } from './semantic'

const STYLE: Record<DataSource, string> = {
  // Dataset = static, archival -> neutral slate, square corners.
  dataset: 'bg-surface-3 text-fg-muted ring-line-strong',
  // Live = recorded predictions -> electric blue + pulsing dot.
  live: 'bg-primary-500/12 text-primary-300 ring-primary-400/35',
  // Model = evaluation metrics -> orchid (chart-3 family), distinct from status colours.
  model: 'bg-orchid-500/12 text-orchid-300 ring-orchid-500/35',
  simulated: 'bg-warning-500/10 text-warning-300 ring-warning-400/30',
}

export interface SourceTagProps {
  source: DataSource
  className?: string
  /** Hide the text label (icon only). The label is still exposed to screen readers. */
  compact?: boolean
}

/**
 * Tiny provenance tag. Every statistic in FraudShield must say whether it is a
 * **Dataset** figure (offline EDA), a **Live** figure (recorded predictions), a **Model**
 * evaluation metric, or **Simulated** activity.
 */
export function SourceTag({ source, className, compact = false }: SourceTagProps) {
  const meta = SOURCE_META[source]
  const Icon = meta.icon
  return (
    <span
      title={meta.description}
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 font-mono text-[10px] font-medium tracking-wider whitespace-nowrap uppercase ring-1 ring-inset',
        STYLE[source],
        className,
      )}
    >
      {source === 'live' ? (
        <span className="relative inline-flex size-1.5" aria-hidden="true">
          <span className="absolute inset-0 rounded-full text-primary-400 opacity-0 animate-pulse-ring" />
          <span className="relative size-1.5 rounded-full bg-primary-400" />
        </span>
      ) : (
        <Icon size={11} aria-hidden="true" />
      )}
      <span className={compact ? 'sr-only' : undefined}>{meta.label}</span>
      <span className="sr-only"> data</span>
    </span>
  )
}
