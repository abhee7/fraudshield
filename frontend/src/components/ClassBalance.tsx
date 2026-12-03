import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ChartCard,
  ChartTooltip,
  axisProps,
  chartMargin,
  classColors,
  formatCompact,
  formatInteger,
  gridProps,
  tooltipProps,
} from '@/components/ui'
import { formatPct100 } from '@/lib/format'

export interface ClassBalanceProps {
  fraud: number | undefined
  legit: number | undefined
  /** Percentage 0–100 (API unit). */
  fraudPct: number | undefined
  loading?: boolean
  error?: string
  onRetry?: () => void
  empty?: boolean
  emptyDescription?: string
  height?: number
  className?: string
}

/**
 * Fraud vs legitimate in the dataset: a 100 % proportion strip (shows how small the minority is)
 * plus a log-scale bar chart of the counts (a linear axis would make the fraud bar invisible).
 */
export function ClassBalance({
  fraud,
  legit,
  fraudPct,
  loading,
  error,
  onRetry,
  empty,
  emptyDescription,
  height = 220,
  className,
}: ClassBalanceProps) {
  const ready = fraud !== undefined && legit !== undefined
  const data = ready
    ? [
        { name: 'Legitimate', count: legit, fill: classColors.legit },
        { name: 'Fraud', count: fraud, fill: classColors.fraud },
      ]
    : []
  const fraudShare = fraudPct !== undefined ? Math.max(fraudPct, 0) : 0

  return (
    <ChartCard
      title="Fraud vs legitimate"
      description="Class balance of the ULB dataset"
      source="dataset"
      height={height}
      loading={loading}
      error={error}
      onRetry={onRetry}
      empty={empty || !ready}
      emptyTitle="Dataset statistics not available"
      emptyDescription={emptyDescription}
      className={className}
      info="Counts are plotted on a logarithmic axis: on a linear axis the fraud bar would be thinner than one pixel."
      summary={
        ready
          ? `${formatInteger(legit)} legitimate and ${formatInteger(fraud)} fraudulent transactions; fraud is ${formatPct100(fraudPct, 3)} of all rows.`
          : undefined
      }
      footer={
        ready ? (
          <div className="space-y-2">
            <div className="flex h-3 w-full overflow-hidden rounded-full ring-1 ring-line ring-inset" aria-hidden="true">
              <div style={{ width: `${100 - fraudShare}%`, background: classColors.legit }} />
              <div style={{ width: `max(${fraudShare}%, 3px)`, background: classColors.fraud }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: classColors.legit }} aria-hidden="true" />
                Legitimate <span className="num text-fg-muted">{formatPct100(100 - fraudShare, 3)}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: classColors.fraud }} aria-hidden="true" />
                Fraud <span className="num text-fg-muted">{formatPct100(fraudPct, 3)}</span>
              </span>
            </div>
            <p>Bar lengths use a log scale.</p>
          </div>
        ) : undefined
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ ...chartMargin, right: 24 }}>
          <CartesianGrid {...gridProps} vertical horizontal={false} />
          <XAxis
            type="number"
            scale="log"
            domain={[1, 'auto']}
            allowDataOverflow
            {...axisProps}
            tickFormatter={(v: number) => formatCompact(v)}
          />
          <YAxis type="category" dataKey="name" {...axisProps} width={84} />
          <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => formatInteger(v)} />} />
          <Bar dataKey="count" name="Transactions" radius={[0, 4, 4, 0]} maxBarSize={36}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export default ClassBalance
