import type { ReactNode } from 'react'
import { ChartColumn } from 'lucide-react'
import { Card, CardDescription, CardHeader, CardTitle } from './Card'
import { cn } from './cn'
import { EmptyState, ErrorState, Skeleton } from './Feedback'
import type { DataSource } from './semantic'
import { SourceTag } from './SourceTag'
import { InfoTip } from './Tooltip'

export interface ChartCardProps {
  title: ReactNode
  description?: ReactNode
  /** Provenance tag shown in the header (dataset / live / model / simulated). */
  source?: DataSource
  /** Definition / how-to-read text in an (i) tooltip. */
  info?: ReactNode
  /** Header actions: Tabs (pill), Select, Button… */
  actions?: ReactNode
  /** Plot area height in px (the child ResponsiveContainer fills it). Default 280. */
  height?: number
  loading?: boolean
  /** Error message — renders ErrorState instead of the chart. */
  error?: ReactNode
  onRetry?: () => void
  /** True when there is nothing to plot — renders EmptyState. */
  empty?: boolean
  emptyTitle?: ReactNode
  emptyDescription?: ReactNode
  /** Under-chart notes: legend explanation, sample size, data caveats. */
  footer?: ReactNode
  /** Screen-reader summary of what the chart shows (charts are not accessible by themselves). */
  summary?: string
  className?: string
  children: ReactNode
}

/**
 * Standard frame for every Recharts chart: header + provenance + loading/error/empty states.
 *
 * <ChartCard title="Fraud by hour" source="dataset" height={260}>
 *   <ResponsiveContainer width="100%" height="100%"><BarChart …/></ResponsiveContainer>
 * </ChartCard>
 */
export function ChartCard({
  title,
  description,
  source,
  info,
  actions,
  height = 280,
  loading = false,
  error,
  onRetry,
  empty = false,
  emptyTitle = 'No data to display yet',
  emptyDescription,
  footer,
  summary,
  className,
  children,
}: ChartCardProps) {
  return (
    <Card as="section" className={cn('flex min-w-0 flex-col', className)} aria-busy={loading || undefined}>
      <CardHeader
        actions={
          actions || source ? (
            <>
              {actions}
              {source ? <SourceTag source={source} /> : null}
            </>
          ) : undefined
        }
      >
        <div className="flex items-center gap-1">
          <CardTitle>{title}</CardTitle>
          {info ? <InfoTip content={info} /> : null}
        </div>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>

      <div className="relative min-w-0" style={{ height }}>
        {loading ? (
          <div className="flex h-full items-end gap-2 pb-6" aria-hidden="true">
            {[45, 70, 55, 85, 40, 65, 50, 75, 60, 35].map((h, i) => (
              <Skeleton key={i} className="flex-1 rounded-b-none" style={{ height: `${h}%` }} />
            ))}
          </div>
        ) : error ? (
          <ErrorState size="sm" title="Couldn't load this chart" message={error} onRetry={onRetry} className="h-full" />
        ) : empty ? (
          <EmptyState size="sm" icon={ChartColumn} title={emptyTitle} description={emptyDescription} className="h-full" />
        ) : (
          <figure className="h-full w-full" aria-label={summary ?? (typeof title === 'string' ? title : undefined)}>
            {children}
            {summary ? <figcaption className="sr-only">{summary}</figcaption> : null}
          </figure>
        )}
      </div>

      {footer ? <div className="mt-3 border-t border-line pt-3 text-xs text-fg-subtle">{footer}</div> : null}
    </Card>
  )
}
