import { Badge, cn } from '@/components/ui'
import { REVIEW_META, TRANSACTION_SOURCE_META } from '@/lib/labels'
import type { ReviewStatus, TransactionSource } from '@/types/api'
import { CircleCheck, Clock } from 'lucide-react'

export function TransactionSourceBadge({ source, size = 'sm' }: { source: TransactionSource; size?: 'sm' | 'md' }) {
  const meta = TRANSACTION_SOURCE_META[source]
  if (!meta) return <Badge size={size}>{source}</Badge>
  return (
    <Badge size={size} tone={meta.tone} icon={meta.icon} variant="outline" title={meta.description}>
      {meta.label}
    </Badge>
  )
}

export function ReviewStatusBadge({ status, size = 'sm' }: { status: ReviewStatus; size?: 'sm' | 'md' }) {
  const meta = REVIEW_META[status]
  if (!meta) return <Badge size={size}>{status}</Badge>
  return (
    <Badge size={size} tone={meta.tone} icon={status === 'PENDING' ? Clock : CircleCheck}>
      {meta.label}
    </Badge>
  )
}

/** Compact probability readout: mini bar + percentage. */
export function ProbabilityCell({
  probability,
  threshold,
  className,
}: {
  probability: number
  threshold?: number
  className?: string
}) {
  const p = Math.min(1, Math.max(0, probability))
  const flagged = threshold !== undefined ? p >= threshold : p >= 0.5
  return (
    <div className={cn('flex min-w-28 items-center gap-2', className)}>
      <div className="relative h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
        <div
          className={cn('absolute inset-y-0 left-0 rounded-full', flagged ? 'bg-danger-400' : p >= 0.1 ? 'bg-warning-400' : 'bg-success-400')}
          style={{ width: `${Math.max(p * 100, p > 0 ? 3 : 0)}%` }}
        />
        {threshold !== undefined ? (
          <div className="absolute inset-y-0 w-px bg-fg/80" style={{ left: `${threshold * 100}%` }} />
        ) : null}
      </div>
      <span className="num font-mono text-[13px] text-fg">{(p * 100).toFixed(p < 0.001 && p > 0 ? 3 : 1)}%</span>
    </div>
  )
}
