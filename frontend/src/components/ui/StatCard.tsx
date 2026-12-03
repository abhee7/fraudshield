import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Card } from './Card'
import { cn } from './cn'
import { Skeleton } from './Feedback'
import { TONE_CLASSES, type DataSource, type Tone } from './semantic'
import { SourceTag } from './SourceTag'
import { InfoTip } from './Tooltip'

const GLOW: Record<Tone, string> = {
  neutral: 'from-fg-subtle/10',
  primary: 'from-primary-500/18',
  success: 'from-success-500/14',
  warning: 'from-warning-500/14',
  serious: 'from-serious-500/14',
  danger: 'from-danger-500/18',
}

export interface StatDelta {
  /** Pre-formatted text, e.g. "+3 today" or "12.4%". */
  value: ReactNode
  direction?: 'up' | 'down' | 'flat'
  /** Colour meaning of the delta (decoupled from direction: more fraud "up" is bad). */
  tone?: 'positive' | 'negative' | 'neutral'
}

export interface StatCardProps {
  label: ReactNode
  /** Pre-formatted value. `null`/`undefined` renders an em dash ("not available"). */
  value: ReactNode | null | undefined
  /** Small unit after the value, e.g. "%" or "rows". */
  unit?: ReactNode
  /** Secondary line under the value. */
  hint?: ReactNode
  delta?: StatDelta
  icon?: LucideIcon
  tone?: Tone
  /** Provenance tag — REQUIRED in practice: the app must distinguish dataset vs live figures. */
  source?: DataSource
  /** Definition shown in an (i) tooltip next to the label. */
  info?: ReactNode
  loading?: boolean
  className?: string
}

export function StatCard({
  label,
  value,
  unit,
  hint,
  delta,
  icon: Icon,
  tone = 'primary',
  source,
  info,
  loading = false,
  className,
}: StatCardProps) {
  const t = TONE_CLASSES[tone]
  const empty = value === null || value === undefined || value === ''
  const DeltaIcon = delta?.direction === 'up' ? ArrowUpRight : delta?.direction === 'down' ? ArrowDownRight : ArrowRight

  return (
    <Card
      aria-busy={loading || undefined}
      className={cn('group relative flex flex-col gap-3 overflow-clip animate-slide-up', className)}
    >
      {/* corner glow */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -top-16 -right-16 size-40 rounded-full bg-radial to-transparent to-70% opacity-80 transition-opacity group-hover:opacity-100',
          GLOW[tone],
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1">
          <p className="truncate text-sm font-medium text-fg-muted">{label}</p>
          {info ? <InfoTip content={info} /> : null}
        </div>
        {source ? <SourceTag source={source} /> : null}
      </div>

      <div className="relative flex items-end justify-between gap-3">
        <div className="min-w-0">
          {loading ? (
            <Skeleton className="h-9 w-28" />
          ) : empty ? (
            <p className="num text-3xl font-semibold text-fg-subtle">
              <span aria-hidden="true">—</span>
              <span className="sr-only">Not available</span>
            </p>
          ) : (
            <p className="num truncate text-3xl leading-9 font-semibold tracking-tight text-fg">
              {value}
              {unit ? <span className="ml-1 text-base font-medium text-fg-subtle">{unit}</span> : null}
            </p>
          )}
        </div>
        {Icon ? (
          <div className={cn('grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset', t.iconWrap)}>
            <Icon size={19} aria-hidden="true" />
          </div>
        ) : null}
      </div>

      {(delta || hint) && !loading ? (
        <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {delta ? (
            <span
              className={cn(
                'num inline-flex items-center gap-0.5 font-medium',
                delta.tone === 'positive' && 'text-success-400',
                delta.tone === 'negative' && 'text-danger-400',
                (!delta.tone || delta.tone === 'neutral') && 'text-fg-muted',
              )}
            >
              <DeltaIcon size={13} aria-hidden="true" />
              {delta.value}
            </span>
          ) : null}
          {hint ? <span className="text-fg-subtle">{hint}</span> : null}
        </div>
      ) : null}
      {loading && (delta || hint) ? <Skeleton shape="text" className="w-24" /> : null}
    </Card>
  )
}
