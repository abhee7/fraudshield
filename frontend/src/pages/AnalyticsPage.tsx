import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartLine } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import {
  Alert,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartCard,
  ChartTooltip,
  ErrorState,
  RISK_LEVELS,
  RISK_META,
  SectionHeader,
  Select,
  SourceTag,
  Tab,
  TabList,
  Tabs,
  axisProps,
  barProps,
  buildModelColorMap,
  chartMargin,
  chartTokens,
  classColors,
  formatCompact,
  formatInteger,
  formatPercent,
  gridProps,
  legendProps,
  lineTooltipCursor,
  riskColors,
  seriesColors,
  tooltipProps,
  valueAxisProps,
} from '@/components/ui'
import ClassBalance from '@/components/ClassBalance'
import ConfusionMatrixGrid from '@/components/ConfusionMatrixGrid'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import { useAsync } from '@/hooks/useAsync'
import { formatDay, formatMoney, formatPct100, int, score } from '@/lib/format'
import { REVIEW_META, REVIEW_STATUSES, TRANSACTION_SOURCES, TRANSACTION_SOURCE_META } from '@/lib/labels'
import { api } from '@/services/api'
import type { EdaReport, LiveAnalytics, ModelAnalytics } from '@/types/api'

const DAY_OPTIONS = [7, 30, 90]
/** Explicit 0–1 ticks: auto ticks at 0.25/0.75 were rendered as "0.3"/"0.8" by toFixed(1). */
const UNIT_TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1]

/* ───────────────────────── Dataset section ───────────────────────── */

function binLabel(start: number, end: number) {
  const f = (v: number) => (v >= 1000 ? formatCompact(v) : String(v))
  return `${f(start)}–${f(end)}`
}

function DatasetSection({ eda }: { eda: EdaReport }) {
  const [histMode, setHistMode] = useState<'share' | 'count'>('share')

  const hist = useMemo(() => {
    const totalLegit = eda.amount_histogram.reduce((s, b) => s + b.legit, 0) || 1
    const totalFraud = eda.amount_histogram.reduce((s, b) => s + b.fraud, 0) || 1
    return eda.amount_histogram.map((b) => ({
      bin: binLabel(b.bin_start, b.bin_end),
      legitShare: b.legit / totalLegit,
      fraudShare: b.fraud / totalFraud,
      // log scale cannot show 0 — leave those bars out.
      legit: b.legit > 0 ? b.legit : null,
      fraud: b.fraud > 0 ? b.fraud : null,
    }))
  }, [eda.amount_histogram])

  const hourly = useMemo(() => eda.hourly.map((h) => ({ ...h, rate: h.fraud_rate / 100 })), [eda.hourly])
  const corr = useMemo(
    () =>
      eda.class_correlation
        .filter((c) => c.correlation !== null)
        .map((c) => ({ feature: c.feature, correlation: c.correlation as number })),
    [eda.class_correlation],
  )
  const amountStats = eda.amount_stats

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <ClassBalance fraud={eda.fraud} legit={eda.legit} fraudPct={eda.fraud_pct} height={200} />

        <Card as="section" aria-labelledby="dq-title">
          <CardHeader actions={<SourceTag source="dataset" />}>
            <CardTitle id="dq-title">Data quality & amounts</CardTitle>
            <CardDescription>
              {int(eda.rows)} rows × {int(eda.columns)} columns
              {eda.generated_at ? ` · EDA generated ${new Date(eda.generated_at).toLocaleDateString()}` : ''}
            </CardDescription>
          </CardHeader>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                ['Missing values', int(eda.missing_values)],
                ['Duplicate rows', int(eda.duplicate_rows)],
                ['Duplicate fraud rows', int(eda.duplicate_fraud_rows)],
                ['Amount outliers (IQR)', `${int(eda.outliers.count)} · ${formatPct100(eda.outliers.pct, 2)}`],
                ['Median amount — legit', formatMoney(amountStats.legit.median)],
                ['Median amount — fraud', formatMoney(amountStats.fraud.median)],
                ['Mean amount — legit', formatMoney(amountStats.legit.mean)],
                ['Mean amount — fraud', formatMoney(amountStats.fraud.mean)],
                ['Max amount — fraud', formatMoney(amountStats.fraud.max)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-surface-2/70 p-3 ring-1 ring-line ring-inset">
                <dt className="text-xs text-fg-subtle">{label}</dt>
                <dd className="num mt-1 font-mono text-sm font-semibold text-fg">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <ChartCard
        title="Amount distribution by class"
        description="Log-spaced amount bins (1-2-5 steps)"
        source="dataset"
        height={300}
        info="“Share within class” normalises each class to 100 % so fraud and legitimate shapes can be compared; “Counts” shows raw row counts on a log axis."
        actions={
          <Tabs value={histMode} onValueChange={(v) => setHistMode(v as 'share' | 'count')} variant="pill">
            <TabList aria-label="Histogram scale">
              <Tab value="share">Share within class</Tab>
              <Tab value="count">Counts (log)</Tab>
            </TabList>
          </Tabs>
        }
        summary="Histogram of transaction amounts for legitimate and fraudulent transactions across log-spaced bins."
        footer={histMode === 'count' ? 'Log scale: empty bins are omitted.' : 'Each class sums to 100 %.'}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hist} margin={chartMargin} barGap={2}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="bin" {...axisProps} interval="preserveStartEnd" />
            {histMode === 'share' ? (
              <YAxis {...valueAxisProps} tickFormatter={(v: number) => formatPercent(v, 0)} />
            ) : (
              <YAxis {...valueAxisProps} scale="log" domain={[1, 'auto']} allowDataOverflow tickFormatter={(v: number) => formatCompact(v)} />
            )}
            <Tooltip
              {...tooltipProps}
              content={
                <ChartTooltip
                  labelFormatter={(l) => `Amount ${l}`}
                  valueFormatter={(v) => (histMode === 'share' ? formatPercent(v, 2) : formatInteger(v))}
                />
              }
            />
            <Legend {...legendProps} />
            <Bar
              dataKey={histMode === 'share' ? 'legitShare' : 'legit'}
              name="Legitimate"
              fill={classColors.legit}
              {...barProps}
            />
            <Bar dataKey={histMode === 'share' ? 'fraudShare' : 'fraud'} name="Fraud" fill={classColors.fraud} {...barProps} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Fraud rate by hour"
          description="Hour = (Time ÷ 3600) mod 24, relative to the first transaction — not wall-clock time"
          source="dataset"
          height={260}
          summary="Bar chart of the share of fraudulent transactions in each of the 24 relative hours."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={chartMargin}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="hour" {...axisProps} />
              <YAxis {...valueAxisProps} tickFormatter={(v: number) => formatPercent(v, 1)} />
              <Tooltip
                {...tooltipProps}
                content={
                  <ChartTooltip
                    labelFormatter={(h) => `Hour ${h}`}
                    valueFormatter={(v) => formatPercent(v, 3)}
                    footer={(p) => {
                      const row = p[0]?.payload as { fraud?: number; legit?: number } | undefined
                      return row ? `${formatInteger(row.fraud ?? 0)} fraud of ${formatInteger((row.fraud ?? 0) + (row.legit ?? 0))}` : null
                    }}
                  />
                }
              />
              <ReferenceLine
                y={eda.fraud_pct / 100}
                stroke={chartTokens.textSubtle}
                strokeDasharray="4 4"
                label={{ value: 'overall', position: 'insideTopRight', fill: chartTokens.textSubtle, fontSize: 11 }}
              />
              <Bar dataKey="rate" name="Fraud rate" fill={classColors.fraud} {...barProps} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Transactions over the 48-hour window"
          description="Hourly counts in two panels with separate scales — the classes differ by orders of magnitude"
          source="dataset"
          height={260}
          summary="Two stacked panels: legitimate transactions per hour (top) and fraudulent transactions per hour (bottom) over the two days covered by the dataset."
        >
          <div className="flex h-full flex-col">
            <p className="text-[11px] text-fg-subtle">Legitimate per hour</p>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={eda.time_series} margin={{ ...chartMargin, bottom: 0 }} syncId="ts48">
                  <defs>
                    <linearGradient id="gLegit48" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={classColors.legit} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={classColors.legit} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="hour_index" {...axisProps} hide />
                  <YAxis {...valueAxisProps} tickFormatter={(v: number) => formatCompact(v)} />
                  <Tooltip
                    {...tooltipProps}
                    cursor={lineTooltipCursor}
                    content={<ChartTooltip labelFormatter={(h) => `Hour ${h}`} valueFormatter={(v) => formatInteger(v)} />}
                  />
                  <Area dataKey="legit" name="Legitimate" stroke={classColors.legit} fill="url(#gLegit48)" type="monotone" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-[11px] text-fg-subtle">Fraud per hour</p>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={eda.time_series} margin={chartMargin} syncId="ts48">
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="hour_index" {...axisProps} tickFormatter={(h: number) => `${h}h`} />
                  <YAxis {...valueAxisProps} allowDecimals={false} />
                  <Tooltip
                    {...tooltipProps}
                    content={<ChartTooltip labelFormatter={(h) => `Hour ${h}`} valueFormatter={(v) => formatInteger(v)} />}
                  />
                  <Bar dataKey="fraud" name="Fraud" fill={classColors.fraud} {...barProps} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Features most correlated with fraud"
        description="Pearson correlation of each input with the Class label (top 15 by |r|)"
        source="dataset"
        height={Math.max(260, corr.length * 24)}
        empty={corr.length === 0}
        summary="Horizontal bars of the correlation between each feature and the fraud label; negative values mean lower feature values are associated with fraud."
        footer={
          <span className="flex flex-wrap gap-4">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: seriesColors[0] }} aria-hidden="true" /> Negative correlation
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: seriesColors[1] }} aria-hidden="true" /> Positive correlation
            </span>
          </span>
        }
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={corr} layout="vertical" margin={{ ...chartMargin, right: 24 }}>
            <CartesianGrid {...gridProps} vertical horizontal={false} />
            <XAxis type="number" {...axisProps} domain={[-1, 1]} tickFormatter={(v: number) => v.toFixed(1)} />
            <YAxis type="category" dataKey="feature" {...axisProps} width={56} interval={0} />
            <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => v.toFixed(3)} />} />
            <ReferenceLine x={0} stroke={chartTokens.axis} />
            <Bar dataKey="correlation" name="Correlation" maxBarSize={18} radius={2}>
              {corr.map((c) => (
                <Cell key={c.feature} fill={c.correlation < 0 ? seriesColors[0] : seriesColors[1]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}

/* ───────────────────────── Live section ───────────────────────── */

function LiveSection({
  live,
  days,
  setDays,
  refreshing,
}: {
  live: LiveAnalytics
  days: number
  setDays: (d: number) => void
  refreshing: boolean
}) {
  const empty = live.total === 0
  const risk = RISK_LEVELS.map((r) => ({ level: r, label: RISK_META[r].label, count: live.risk_distribution[r] ?? 0 }))
  const sources = TRANSACTION_SOURCES.map((s) => ({ key: s, label: TRANSACTION_SOURCE_META[s].label, count: live.source_counts[s] ?? 0 }))
  const dailyEmpty = live.daily.every((d) => d.fraud === 0 && d.legitimate === 0)
  const emptyDesc = (
    <>
      Analyse transactions on the <Link to="/detect" className="text-primary-300 underline">Fraud Detection</Link> page to populate live analytics.
    </>
  )

  return (
    <div className="space-y-4">
      <ChartCard
        title="Fraud trend over time"
        description={`Predictions per UTC day, last ${days} days`}
        source="live"
        height={280}
        loading={refreshing}
        empty={dailyEmpty}
        emptyTitle={`No predictions in the last ${days} days`}
        emptyDescription={emptyDesc}
        actions={
          <Select
            selectSize="sm"
            aria-label="Time range"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
            options={DAY_OPTIONS.map((d) => ({ value: String(d), label: `Last ${d} days` }))}
          />
        }
        summary={`Stacked daily counts of fraud and legitimate predictions over the last ${days} days.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={live.daily} margin={chartMargin}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="date" {...axisProps} tickFormatter={(d: string) => formatDay(d)} />
            <YAxis {...valueAxisProps} allowDecimals={false} />
            <Tooltip
              {...tooltipProps}
              content={<ChartTooltip labelFormatter={(l) => formatDay(String(l))} valueFormatter={(v) => formatInteger(v)} />}
            />
            <Legend {...legendProps} />
            <Bar dataKey="legitimate" name="Legitimate" stackId="d" fill={classColors.legit} maxBarSize={28} />
            <Bar dataKey="fraud" name="Fraud" stackId="d" fill={classColors.fraud} {...barProps} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Risk distribution"
          description={`${formatInteger(live.total)} recorded predictions`}
          source="live"
          height={240}
          empty={empty}
          emptyTitle="No predictions yet"
          emptyDescription={emptyDesc}
          summary="Number of recorded predictions in each risk level."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={risk} margin={chartMargin}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...valueAxisProps} allowDecimals={false} />
              <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => formatInteger(v)} />} />
              <Bar dataKey="count" name="Transactions" {...barProps}>
                {risk.map((r) => (
                  <Cell key={r.level} fill={riskColors[r.level]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Amount buckets"
          description="Predictions by transaction amount"
          source="live"
          height={240}
          empty={empty}
          emptyTitle="No predictions yet"
          emptyDescription={emptyDesc}
          summary="Grouped bars of fraud and legitimate predictions per amount range."
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={live.amount_buckets} margin={chartMargin}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="bucket" {...axisProps} interval={0} angle={-30} textAnchor="end" height={44} />
              <YAxis {...valueAxisProps} allowDecimals={false} />
              <Tooltip {...tooltipProps} content={<ChartTooltip labelFormatter={(l) => `Amount ${l}`} valueFormatter={(v) => formatInteger(v)} />} />
              <Legend {...legendProps} />
              <Bar dataKey="legitimate" name="Legitimate" fill={classColors.legit} {...barProps} />
              <Bar dataKey="fraud" name="Fraud" fill={classColors.fraud} {...barProps} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Source breakdown"
          description="Where recorded predictions came from"
          source="live"
          height={240}
          empty={empty}
          emptyTitle="No predictions yet"
          emptyDescription={emptyDesc}
          summary="Number of recorded predictions by source: manual, dataset sample, simulated, batch."
          footer={
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              Reviews:
              {REVIEW_STATUSES.map((s) => (
                <span key={s}>
                  {REVIEW_META[s].label} <span className="num text-fg-muted">{formatInteger(live.review_counts[s] ?? 0)}</span>
                </span>
              ))}
            </span>
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sources} layout="vertical" margin={{ ...chartMargin, right: 24 }}>
              <CartesianGrid {...gridProps} vertical horizontal={false} />
              <XAxis type="number" {...axisProps} allowDecimals={false} />
              <YAxis type="category" dataKey="label" {...axisProps} width={96} />
              <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => formatInteger(v)} />} />
              <Bar dataKey="count" name="Transactions" radius={[0, 4, 4, 0]} maxBarSize={22}>
                {sources.map((s, i) => (
                  <Cell key={s.key} fill={seriesColors[i]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}

/* ───────────────────────── Model section ───────────────────────── */

function ModelSection({ model }: { model: ModelAnalytics }) {
  const rows = model.precision_recall
  const keys = rows.map((r) => r.key ?? r.model)
  const colors = buildModelColorMap(keys)
  const grouped = (['precision', 'recall', 'f1'] as const).map((metric) => ({
    metric: metric === 'f1' ? 'F1' : metric.charAt(0).toUpperCase() + metric.slice(1),
    ...Object.fromEntries(rows.map((r) => [r.key ?? r.model, r[metric]])),
  }))

  return (
    <div className="space-y-4">
      <ChartCard
        title="Model comparison"
        description="Precision, recall and F1 on the held-out test split"
        source="model"
        height={300}
        empty={rows.length === 0}
        summary={`Grouped bars comparing ${rows.length} models on precision, recall and F1.`}
        footer={
          <span>
            Full metrics, curves and imbalance experiments are on the{' '}
            <Link to="/models" className="text-primary-300 underline">
              Model Performance
            </Link>{' '}
            page.
          </span>
        }
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={grouped} margin={chartMargin} barGap={3}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="metric" {...axisProps} />
            <YAxis {...valueAxisProps} domain={[0, 1]} ticks={UNIT_TICKS} tickFormatter={(v: number) => v.toFixed(1)} />
            <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => score(v)} />} />
            <Legend {...legendProps} />
            {rows.map((r) => {
              const k = r.key ?? r.model
              return <Bar key={k} dataKey={k} name={r.model} fill={colors[k]} {...barProps} />
            })}
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section" aria-labelledby="best-cm">
          <CardHeader actions={<SourceTag source="model" />}>
            <CardTitle id="best-cm">Confusion matrix — {model.name ?? 'best model'}</CardTitle>
            <CardDescription>Held-out test split at the selected threshold</CardDescription>
          </CardHeader>
          {model.confusion_matrix ? (
            <ConfusionMatrixGrid matrix={model.confusion_matrix} caption="Rows: actual class. Columns: predicted class. Shade = row-normalised rate." />
          ) : (
            <p className="text-sm text-fg-subtle">Confusion matrix not available in metrics.json.</p>
          )}
        </Card>

        <ChartCard
          title="Precision vs recall"
          description="Each point is one model at its tuned threshold"
          source="model"
          height={300}
          empty={rows.length === 0}
          info="Top-right is best: high recall catches more fraud, high precision means fewer false alarms."
          summary="Scatter plot with recall on the x axis and precision on the y axis, one point per model."
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ ...chartMargin, right: 20 }}>
              <CartesianGrid {...gridProps} vertical />
              <XAxis
                type="number"
                dataKey="recall"
                name="Recall"
                domain={[0, 1]}
                ticks={UNIT_TICKS}
                {...axisProps}
                tickFormatter={(v: number) => v.toFixed(1)}
                label={{ value: 'Recall', position: 'insideBottomRight', offset: -2, fill: chartTokens.textSubtle, fontSize: 11 }}
              />
              <YAxis
                type="number"
                dataKey="precision"
                name="Precision"
                domain={[0, 1]}
                ticks={UNIT_TICKS}
                {...valueAxisProps}
                tickFormatter={(v: number) => v.toFixed(1)}
              />
              <ZAxis range={[90, 90]} />
              <Tooltip {...tooltipProps} cursor={lineTooltipCursor} content={<ChartTooltip valueFormatter={(v) => score(v)} />} />
              <Legend {...legendProps} />
              {rows.map((r) => {
                const k = r.key ?? r.model
                return (
                  <Scatter
                    key={k}
                    name={r.model}
                    data={[{ recall: r.recall ?? 0, precision: r.precision ?? 0 }]}
                    fill={colors[k]}
                  />
                )
              })}
            </ScatterChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}

/* ───────────────────────── Page ───────────────────────── */

export default function AnalyticsPage() {
  const [days, setDays] = useState(30)
  const res = useAsync((signal) => api.analytics(days, { signal }), [days])
  const data = res.data

  return (
    <div className="space-y-8 animate-fade-in">
      <SectionHeader
        as="h1"
        eyebrow="Insights"
        title="Analytics"
        icon={ChartLine}
        description="Patterns in the ULB dataset, in the predictions recorded by this instance, and in the trained models — each in its own clearly labelled section."
      />

      {res.error && !data ? (
        <Card>
          <ErrorState title="Couldn't load analytics" message={res.error.detail} onRetry={res.refetch} retrying={res.loading} />
        </Card>
      ) : res.initialLoading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <ChartCard key={i} title="Loading…" loading height={240}>
              <div />
            </ChartCard>
          ))}
        </div>
      ) : data ? (
        <>
          {res.error ? (
            <Alert tone="danger" title="Refresh failed">
              {res.error.detail}
            </Alert>
          ) : null}

          {!data.dataset || !data.model ? (
            <ModelPendingCallout
              subject={
                !data.dataset && !data.model ? 'The dataset and model sections' : !data.dataset ? 'The dataset section' : 'The model section'
              }
              onRecheck={res.refetch}
              rechecking={res.loading}
            />
          ) : null}

          <section aria-labelledby="an-dataset" className="space-y-4">
            <SectionHeader
              title={<span id="an-dataset">Dataset</span>}
              description="Exploratory analysis of creditcard.csv computed offline (eda.json)."
              actions={<SourceTag source="dataset" />}
            />
            {data.dataset ? (
              <DatasetSection eda={data.dataset} />
            ) : (
              <Card variant="outline" className="text-sm text-fg-subtle">
                Dataset charts will appear here once <code className="font-mono">eda.json</code> has been generated by training.
              </Card>
            )}
          </section>

          <section aria-labelledby="an-live" className="space-y-4">
            <SectionHeader
              title={<span id="an-live">Live predictions</span>}
              description="Aggregates over predictions stored in this instance's database."
              actions={<SourceTag source="live" />}
            />
            <LiveSection live={data.live} days={days} setDays={setDays} refreshing={res.loading} />
          </section>

          <section aria-labelledby="an-model" className="space-y-4">
            <SectionHeader
              title={<span id="an-model">Models</span>}
              description="Held-out test-split metrics of every trained model."
              actions={<SourceTag source="model" />}
            />
            {data.model ? (
              <ModelSection model={data.model} />
            ) : (
              <Card variant="outline" className="text-sm text-fg-subtle">
                Model charts will appear here once <code className="font-mono">metrics.json</code> has been generated by training.
              </Card>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
