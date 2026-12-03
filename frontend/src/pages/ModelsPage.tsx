import { useMemo, useState } from 'react'
import { BrainCircuit, Check, Trophy } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Alert,
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartCard,
  ChartTooltip,
  ErrorState,
  InfoTip,
  SectionHeader,
  SourceTag,
  Tab,
  TabList,
  Tabs,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  axisProps,
  buildModelColorMap,
  chartMargin,
  chartTokens,
  cn,
  gridProps,
  legendProps,
  lineProps,
  lineTooltipCursor,
  sequentialBlue,
  seriesColors,
  tooltipProps,
  valueAxisProps,
} from '@/components/ui'
import ConfusionMatrixGrid from '@/components/ConfusionMatrixGrid'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import { useAsync } from '@/hooks/useAsync'
import { useHealthStatus } from '@/hooks/healthContext'
import { formatDateTime, formatSeconds, humanize, int, pct, score } from '@/lib/format'
import { MODEL_DISPLAY_NAMES } from '@/lib/labels'
import { api } from '@/services/api'
import type { ModelMetrics, PerformanceAvailable } from '@/types/api'

type MetricKey = 'accuracy' | 'precision' | 'recall' | 'f1' | 'roc_auc' | 'pr_auc' | 'false_positive_rate'

const METRIC_COLS: { key: MetricKey; label: string; better: 'high' | 'low'; info: string }[] = [
  { key: 'precision', label: 'Precision', better: 'high', info: 'Of the transactions flagged as fraud, the share that really are fraud.' },
  { key: 'recall', label: 'Recall', better: 'high', info: 'Of the actual frauds, the share the model catches.' },
  { key: 'f1', label: 'F1', better: 'high', info: 'Harmonic mean of precision and recall.' },
  { key: 'roc_auc', label: 'ROC-AUC', better: 'high', info: 'Area under the ROC curve (threshold-independent).' },
  { key: 'pr_auc', label: 'PR-AUC', better: 'high', info: 'Area under the precision–recall curve (average precision). Best single score for rare-event detection.' },
  { key: 'false_positive_rate', label: 'FPR', better: 'low', info: 'Share of legitimate transactions wrongly flagged as fraud.' },
  { key: 'accuracy', label: 'Accuracy', better: 'high', info: 'Share of all transactions classified correctly — misleading on this dataset (see note).' },
]

function bestOf(models: ModelMetrics[], key: MetricKey, better: 'high' | 'low'): number | null {
  const vals = models.map((m) => m[key]).filter((v): v is number => v !== null && Number.isFinite(v))
  if (!vals.length) return null
  return better === 'high' ? Math.max(...vals) : Math.min(...vals)
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
}

/* ───────────────────────── Best model ───────────────────────── */

function BestModelCard({ perf, best }: { perf: PerformanceAvailable; best: ModelMetrics | undefined }) {
  const md = perf.metadata
  const thresholdMethod = perf.threshold_method ?? md?.threshold_method
  return (
    <Card accent padding="lg" as="section" aria-labelledby="best-model">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary" icon={Trophy}>
              Selected model
            </Badge>
            <SourceTag source="model" />
            {perf.model_loaded === false ? (
              <Badge tone="warning">Not loaded by the API</Badge>
            ) : null}
          </div>
          <h2 id="best-model" className="text-2xl font-semibold tracking-tight text-fg">
            {best?.name ?? md?.model_name ?? perf.best_model_key ?? '—'}
          </h2>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-fg-subtle">Imbalance strategy</dt>
              <dd className="text-fg">{humanize(best?.imbalance_strategy ?? md?.imbalance_strategy)}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-xs text-fg-subtle">
                Decision threshold
                {thresholdMethod ? <InfoTip content={`Chosen by: ${thresholdMethod}`} label="How the threshold was chosen" /> : null}
              </dt>
              <dd className="num font-mono text-fg">{perf.threshold !== null ? perf.threshold.toFixed(4) : '—'}</dd>
            </div>
            {md?.trained_at ? (
              <div>
                <dt className="text-xs text-fg-subtle">Trained</dt>
                <dd className="text-fg">{formatDateTime(md.trained_at)}</dd>
              </div>
            ) : null}
          </dl>
          {perf.selection_criterion ? (
            <div className="max-w-3xl rounded-lg bg-surface-2/70 p-4 ring-1 ring-line ring-inset">
              <p className="mb-1 text-xs font-medium tracking-wider text-fg-subtle uppercase">Why this model was chosen</p>
              <p className="text-sm text-pretty text-fg-muted">{perf.selection_criterion}</p>
            </div>
          ) : null}
        </div>
        {best ? (
          <dl className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:w-96 lg:grid-cols-2">
            {(
              [
                ['Recall', best.recall],
                ['Precision', best.precision],
                ['F1', best.f1],
                ['PR-AUC', best.pr_auc],
                ['ROC-AUC', best.roc_auc],
                ['FPR', best.false_positive_rate],
              ] as const
            ).map(([label, v]) => (
              <div key={label} className="rounded-lg bg-surface-2/70 p-3 ring-1 ring-line ring-inset">
                <dt className="text-xs text-fg-subtle">{label}</dt>
                <dd className="num mt-0.5 font-mono text-lg font-semibold text-fg">{score(v, label === 'FPR' ? 5 : 3)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </Card>
  )
}

/* ───────────────────────── Comparison table ───────────────────────── */

function ComparisonTable({ perf, colors }: { perf: PerformanceAvailable; colors: Record<string, string> }) {
  const models = perf.models
  const bests = Object.fromEntries(METRIC_COLS.map((c) => [c.key, bestOf(models, c.key, c.better)]))
  const fastest = Math.min(...models.map((m) => m.train_seconds ?? Infinity))
  const support = perf.test_support
  // Accuracy of "always legitimate" on the same test split the table is computed on (metrics.json);
  // falls back to the whole-dataset share for artifacts written before the key existed.
  const ds = perf.metadata?.dataset
  const baseline =
    perf.baseline_all_legit_accuracy ?? (ds?.rows && ds.fraud !== undefined ? 1 - ds.fraud / ds.rows : null)
  const onTestSplit = perf.baseline_all_legit_accuracy !== null && support !== null

  return (
    <Card padding="none" as="section" aria-labelledby="cmp-title">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4">
        <div className="space-y-1">
          <h3 id="cmp-title" className="text-base font-semibold tracking-tight text-fg">
            Model comparison
          </h3>
          <p className="text-sm text-fg-subtle">
            Held-out test split
            {support ? (
              <>
                {' '}
                (<span className="num">{int(support.total)}</span> transactions, <span className="num">{int(support.fraud)}</span> fraud)
              </>
            ) : null}
            , each model at its own tuned threshold. Best value per column in bold.
          </p>
        </div>
        <SourceTag source="model" />
      </div>
      <div className="space-y-3 px-5 pb-5">
        <Table caption="Test-split metrics for every trained model" density="compact">
          <THead>
            <tr>
              <TH>Model</TH>
              {METRIC_COLS.map((c) => (
                <TH key={c.key} align="right">
                  <span className="inline-flex items-center gap-0.5">
                    {c.label}
                    <InfoTip content={c.info} label={`About ${c.label}`} side="bottom" />
                  </span>
                </TH>
              ))}
              <TH align="right">CV (mean ± std)</TH>
              <TH>Strategy</TH>
              <TH align="right">Threshold</TH>
              <TH align="right">Train time</TH>
            </tr>
          </THead>
          <TBody>
            {models.map((m) => {
              const isBest = m.key === perf.best_model_key
              return (
                <TR key={m.key} selected={isBest}>
                  <TD>
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Swatch color={colors[m.key]} />
                      <span className={cn(isBest && 'font-semibold')}>{m.name}</span>
                      {isBest ? (
                        <Badge size="sm" tone="primary" icon={Trophy}>
                          Best
                        </Badge>
                      ) : null}
                    </span>
                  </TD>
                  {METRIC_COLS.map((c) => {
                    const v = m[c.key]
                    const top = v !== null && bests[c.key] !== null && v === bests[c.key]
                    return (
                      <TD
                        key={c.key}
                        numeric
                        className={cn(top ? 'font-semibold text-fg' : 'text-fg-muted', c.key === 'accuracy' && 'text-fg-subtle')}
                      >
                        {score(v, c.key === 'false_positive_rate' ? 5 : 4)}
                        {top && c.key !== 'accuracy' ? <span className="sr-only"> (best)</span> : null}
                      </TD>
                    )
                  })}
                  <TD numeric muted>
                    {m.cv && m.cv.mean !== null ? (
                      <span title={`${m.cv.folds}-fold ${m.cv.metric}`}>
                        {score(m.cv.mean, 4)} ± {score(m.cv.std, 4)}
                      </span>
                    ) : (
                      <span title="Cross-validation was skipped for this run">—</span>
                    )}
                  </TD>
                  <TD muted className="whitespace-nowrap">
                    {humanize(m.imbalance_strategy)}
                  </TD>
                  <TD numeric muted>
                    {m.threshold.toFixed(4)}
                  </TD>
                  <TD numeric className={cn(m.train_seconds === fastest ? 'font-semibold text-fg' : 'text-fg-muted')}>
                    {formatSeconds(m.train_seconds)}
                  </TD>
                </TR>
              )
            })}
          </TBody>
        </Table>
        <Alert tone="info" title="Why accuracy is not used to pick a model">
          {baseline !== null ? (
            <>
              Only <strong className="num text-fg">{pct(1 - baseline, 2)}</strong> of the transactions{' '}
              {onTestSplit ? 'in the test split' : 'in this dataset'} are fraudulent, so a model that labels everything
              “legitimate” already reaches <strong className="num text-fg">{pct(baseline, 2)}</strong> accuracy
              {onTestSplit ? ' on the same test split' : ''} while catching no fraud at all.
            </>
          ) : (
            <>
              Fraud is a tiny fraction of this dataset, so a model that labels everything “legitimate” already reaches a
              very high accuracy while catching no fraud at all.
            </>
          )}{' '}
          Compare models on recall, precision, F1 and especially PR-AUC instead.
        </Alert>
      </div>
    </Card>
  )
}

/* ───────────────────────── Curves ───────────────────────── */

function CurvesTable({ models, colors, kind }: { models: ModelMetrics[]; colors: Record<string, string>; kind: 'roc' | 'pr' }) {
  return (
    <Table caption={kind === 'roc' ? 'ROC-AUC per model' : 'PR-AUC per model'} density="compact">
      <THead>
        <tr>
          <TH>Model</TH>
          <TH align="right">{kind === 'roc' ? 'ROC-AUC' : 'PR-AUC'}</TH>
          <TH align="right">Points</TH>
        </tr>
      </THead>
      <TBody>
        {models.map((m) => (
          <TR key={m.key}>
            <TD>
              <span className="flex items-center gap-2">
                <Swatch color={colors[m.key]} />
                {m.name}
              </span>
            </TD>
            <TD numeric>{score(kind === 'roc' ? m.roc_auc : m.pr_auc, 4)}</TD>
            <TD numeric muted>
              {(kind === 'roc' ? m.roc_curve : m.pr_curve)?.length ?? 0}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  )
}

function CurveChart({
  kind,
  models,
  colors,
  prevalence,
}: {
  kind: 'roc' | 'pr'
  models: ModelMetrics[]
  colors: Record<string, string>
  prevalence: number | null
}) {
  const [view, setView] = useState('chart')
  const roc = kind === 'roc'
  const hasData = models.some((m) => (roc ? m.roc_curve : m.pr_curve)?.length)
  return (
    <ChartCard
      title={roc ? 'ROC curves' : 'Precision–recall curves'}
      description={roc ? 'True-positive rate vs false-positive rate (test split)' : 'Precision vs recall (test split)'}
      source="model"
      height={320}
      empty={!hasData}
      emptyTitle="No curve points in metrics.json"
      info={
        roc
          ? 'The dashed diagonal is a random classifier. With so few frauds, ROC curves look optimistic — read them together with the PR curves.'
          : 'The dashed horizontal line is the fraud prevalence: the precision of a random classifier.'
      }
      actions={
        <Tabs value={view} onValueChange={setView} variant="pill">
          <TabList aria-label={`${roc ? 'ROC' : 'PR'} view`}>
            <Tab value="chart">Chart</Tab>
            <Tab value="table">Table</Tab>
          </TabList>
        </Tabs>
      }
      summary={
        roc
          ? `ROC curves of ${models.length} models: ${models.map((m) => `${m.name} AUC ${score(m.roc_auc)}`).join(', ')}.`
          : `Precision-recall curves of ${models.length} models: ${models.map((m) => `${m.name} AP ${score(m.pr_auc)}`).join(', ')}.`
      }
    >
      {view === 'table' ? (
        <div className="h-full overflow-auto">
          <CurvesTable models={models} colors={colors} kind={kind} />
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ ...chartMargin, right: 16, bottom: 12 }}>
            <CartesianGrid {...gridProps} vertical />
            <XAxis
              type="number"
              dataKey={roc ? 'fpr' : 'recall'}
              domain={[0, 1]}
              ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]}
              allowDuplicatedCategory={false}
              {...axisProps}
              tickFormatter={(v: number) => v.toFixed(1)}
              label={{
                value: roc ? 'False-positive rate' : 'Recall',
                position: 'insideBottom',
                offset: -10,
                fill: chartTokens.textSubtle,
                fontSize: 11,
              }}
            />
            <YAxis
              type="number"
              domain={[0, 1]}
              ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]}
              {...valueAxisProps}
              tickFormatter={(v: number) => v.toFixed(1)}
            />
            <Tooltip
              {...tooltipProps}
              cursor={lineTooltipCursor}
              content={
                <ChartTooltip
                  labelFormatter={(l) => `${roc ? 'FPR' : 'Recall'} ${Number(l).toFixed(3)}`}
                  valueFormatter={(v) => v.toFixed(3)}
                />
              }
            />
            <Legend {...legendProps} />
            {roc ? (
              <ReferenceLine
                segment={[
                  { x: 0, y: 0 },
                  { x: 1, y: 1 },
                ]}
                stroke={chartTokens.textSubtle}
                strokeDasharray="4 4"
              />
            ) : prevalence !== null ? (
              <ReferenceLine y={prevalence} stroke={chartTokens.textSubtle} strokeDasharray="4 4" />
            ) : null}
            {models.map((m) => (
              <Line
                key={m.key}
                data={roc ? m.roc_curve : m.pr_curve}
                dataKey={roc ? 'tpr' : 'precision'}
                name={`${m.name} (${score(roc ? m.roc_auc : m.pr_auc)})`}
                stroke={colors[m.key]}
                {...lineProps}
                type={roc ? 'linear' : 'stepAfter'}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  )
}

/* ───────────────────────── Imbalance experiments ───────────────────────── */

type ExpMetric = 'pr_auc' | 'recall' | 'precision' | 'f1' | 'roc_auc'
const EXP_METRICS: { key: ExpMetric; label: string }[] = [
  { key: 'pr_auc', label: 'PR-AUC' },
  { key: 'recall', label: 'Recall' },
  { key: 'precision', label: 'Precision' },
  { key: 'f1', label: 'F1' },
  { key: 'roc_auc', label: 'ROC-AUC' },
]

function ImbalanceHeatmap({ perf, colors }: { perf: PerformanceAvailable; colors: Record<string, string> }) {
  const [metric, setMetric] = useState<ExpMetric>('pr_auc')
  const exps = perf.imbalance_experiments
  const strategies = Array.from(new Set(exps.map((e) => e.strategy)))
  const modelKeys = Array.from(new Set(exps.map((e) => e.model_key)))
  const nameOf = (k: string) =>
    perf.models.find((m) => m.key === k)?.name ?? exps.find((e) => e.model_key === k)?.model_name ?? MODEL_DISPLAY_NAMES[k] ?? k
  const vals = exps.map((e) => e[metric]).filter((v): v is number => v !== null && Number.isFinite(v))
  const lo = vals.length ? Math.min(...vals) : 0
  const hi = vals.length ? Math.max(...vals) : 1

  const shade = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) return { bg: 'transparent', dark: false }
    const t = hi > lo ? (v - lo) / (hi - lo) : 1
    const idx = Math.min(sequentialBlue.length - 1, Math.round(t * (sequentialBlue.length - 1)))
    return { bg: sequentialBlue[idx], dark: idx >= 4 }
  }

  return (
    <Card as="section" aria-labelledby="imb-title">
      <CardHeader
        actions={
          <>
            <Tabs value={metric} onValueChange={(v) => setMetric(v as ExpMetric)} variant="pill">
              <TabList aria-label="Experiment metric">
                {EXP_METRICS.map((m) => (
                  <Tab key={m.key} value={m.key}>
                    {m.label}
                  </Tab>
                ))}
              </TabList>
            </Tabs>
            <SourceTag source="model" />
          </>
        }
      >
        <CardTitle id="imb-title">Imbalance strategy experiments</CardTitle>
        <CardDescription>
          Each model trained with each strategy and evaluated on the validation split. ✓ marks the strategy kept for the final
          model. Shade is relative within the selected metric.
        </CardDescription>
      </CardHeader>
      {exps.length === 0 ? (
        <p className="text-sm text-fg-subtle">No imbalance experiments recorded in metrics.json.</p>
      ) : (
        <Table caption={`Imbalance experiments: ${EXP_METRICS.find((m) => m.key === metric)?.label} by model and strategy`} density="compact">
          <THead>
            <tr>
              <TH>Model</TH>
              {strategies.map((s) => (
                <TH key={s} align="center">
                  {humanize(s)}
                </TH>
              ))}
            </tr>
          </THead>
          <TBody>
            {modelKeys.map((k) => (
              <TR key={k}>
                <TD>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Swatch color={colors[k] ?? seriesColors[4]} />
                    {nameOf(k)}
                  </span>
                </TD>
                {strategies.map((s) => {
                  const e = exps.find((x) => x.model_key === k && x.strategy === s)
                  const v = e ? e[metric] : null
                  const sh = shade(v)
                  return (
                    <TD key={s} align="center" className="p-1.5">
                      <span
                        className={cn(
                          'num flex h-10 min-w-20 items-center justify-center gap-1 rounded-md font-mono text-[13px] ring-1 ring-line ring-inset',
                          sh.dark ? 'text-canvas' : 'text-fg',
                          e?.selected && 'ring-2 ring-primary-300',
                        )}
                        style={{ background: sh.bg }}
                      >
                        {score(v, 3)}
                        {e?.selected ? (
                          <>
                            <Check size={13} aria-hidden="true" />
                            <span className="sr-only">(selected)</span>
                          </>
                        ) : null}
                      </span>
                    </TD>
                  )
                })}
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  )
}

/* ───────────────────────── Feature importance ───────────────────────── */

function FeatureImportance({ perf, bestName }: { perf: PerformanceAvailable; bestName: string }) {
  const data = perf.feature_importance
    .filter((f) => f.importance !== null)
    .map((f) => ({ feature: f.feature, importance: f.importance as number }))
  return (
    <ChartCard
      title="Feature importance"
      description={`Top ${data.length} inputs of ${bestName}`}
      source="model"
      height={Math.max(260, data.length * 24)}
      empty={data.length === 0}
      emptyTitle="No feature importance recorded"
      info={`${
        perf.feature_importance_method ? `Method: ${perf.feature_importance_method}. ` : ''
      }Tree models: impurity/gain-based importance. Logistic regression: |coefficient| on scaled features. Values are not comparable across model types.`}
      summary={`Horizontal bars of the ${data.length} most important features: ${data
        .slice(0, 5)
        .map((d) => d.feature)
        .join(', ')}…`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ ...chartMargin, right: 24 }}>
          <CartesianGrid {...gridProps} vertical horizontal={false} />
          <XAxis type="number" {...axisProps} tickFormatter={(v: number) => v.toFixed(2)} />
          <YAxis type="category" dataKey="feature" {...axisProps} width={64} interval={0} />
          <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => v.toFixed(4)} />} />
          <Bar dataKey="importance" name="Importance" fill={seriesColors[0]} radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/* ───────────────────────── Metadata ───────────────────────── */

function MetadataCard({ perf }: { perf: PerformanceAvailable }) {
  const md = perf.metadata
  if (!md) return null
  const sha = md.dataset?.sha256
  const items: [string, string][] = [
    ['Trained at', formatDateTime(md.trained_at)],
    ['Dataset rows', int(md.dataset?.rows)],
    ['Dataset frauds', int(md.dataset?.fraud)],
    ['Dataset SHA-256', sha ? `${sha.slice(0, 12)}…` : '—'],
    ['Train rows', int(md.split?.train_rows)],
    ['Test rows', int(md.split?.test_rows)],
    ['Validation rows', int(md.split?.validation?.rows)],
    ['Test size', md.split?.test_size !== undefined ? pct(md.split.test_size, 0) : '—'],
    ['Random state', md.split?.random_state !== undefined ? String(md.split.random_state) : '—'],
    ['Stratified', md.split?.stratified === undefined ? '—' : md.split.stratified ? 'Yes' : 'No'],
    ['Duplicates removed', int(md.split?.duplicates_removed)],
    ['Threshold method', perf.threshold_method ?? md.threshold_method ?? '—'],
  ]
  const versions = Object.entries(md.library_versions ?? {})
  return (
    <Card as="section" aria-labelledby="md-title">
      <CardHeader actions={<SourceTag source="model" />}>
        <CardTitle id="md-title">Training metadata</CardTitle>
        <CardDescription>From metadata.json written by the training pipeline.</CardDescription>
      </CardHeader>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-fg-subtle">{k}</dt>
            <dd className="truncate text-sm text-fg" title={k === 'Dataset SHA-256' ? sha : v}>
              {k === 'Dataset SHA-256' ? <code className="font-mono text-[13px]">{v}</code> : v}
            </dd>
          </div>
        ))}
      </dl>
      {versions.length ? (
        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-2 text-xs text-fg-subtle">Library versions</p>
          <div className="flex flex-wrap gap-2">
            {versions.map(([lib, v]) => (
              <Badge key={lib} size="sm" variant="outline" className="font-mono">
                {lib} {String(v)}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  )
}

/* ───────────────────────── Page ───────────────────────── */

export default function ModelsPage() {
  const res = useAsync((signal) => api.modelPerformance({ signal }), [])
  const health = useHealthStatus()
  const perf = res.data

  const available = perf && perf.available ? perf : null
  const colors = useMemo(() => buildModelColorMap(available?.models.map((m) => m.key) ?? []), [available])
  const best = available?.models.find((m) => m.key === available.best_model_key)
  const prevalence = useMemo(() => {
    const ts = available?.test_support
    if (ts && ts.total > 0) return ts.fraud / ts.total
    const s = available?.metadata?.split as { test_rows?: number; test_fraud?: number } | undefined
    return s?.test_rows && s.test_fraud !== undefined ? s.test_fraud / s.test_rows : null
  }, [available])

  return (
    <div className="space-y-6 animate-fade-in">
      <SectionHeader
        as="h1"
        eyebrow="Evaluation"
        title="Model Performance"
        icon={BrainCircuit}
        description="How the candidate models compare on the held-out test split, how the best one was selected, and which imbalance techniques worked."
      />

      {res.error && !perf ? (
        <Card>
          <ErrorState title="Couldn't load model metrics" message={res.error.detail} onRetry={res.refetch} retrying={res.loading} />
        </Card>
      ) : res.initialLoading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-48 animate-shimmer rounded-xl bg-surface-2" />
          <div className="h-64 animate-shimmer rounded-xl bg-surface-2" />
        </div>
      ) : perf && !perf.available ? (
        <>
          <ModelPendingCallout
            subject="Model performance"
            message={perf.message}
            onRecheck={() => {
              res.refetch()
              health.refresh()
            }}
            rechecking={res.loading}
          />
          <Card variant="outline">
            <p className="text-sm text-fg-muted">After training, this page will show:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-subtle">
              <li>the selected model, why it was chosen and its decision threshold;</li>
              <li>a comparison table of Logistic Regression, Decision Tree, Random Forest and XGBoost;</li>
              <li>ROC and precision–recall curves, confusion matrices and feature importance;</li>
              <li>the imbalance-strategy experiments (class weights, SMOTE, undersampling) and training metadata.</li>
            </ul>
          </Card>
        </>
      ) : available ? (
        <>
          <BestModelCard perf={available} best={best} />
          <ComparisonTable perf={available} colors={colors} />

          <div className="grid gap-4 xl:grid-cols-2">
            <CurveChart kind="roc" models={available.models} colors={colors} prevalence={prevalence} />
            <CurveChart kind="pr" models={available.models} colors={colors} prevalence={prevalence} />
          </div>

          <Card as="section" aria-labelledby="cms-title">
            <CardHeader actions={<SourceTag source="model" />}>
              <CardTitle id="cms-title">Confusion matrices</CardTitle>
              <CardDescription>Held-out test split, each model at its own threshold. Rows = actual, columns = predicted.</CardDescription>
            </CardHeader>
            <div className="grid gap-6 md:grid-cols-2">
              {available.models.map((m) => (
                <div key={m.key} className="space-y-2">
                  <p className="flex items-center gap-2 text-sm font-medium text-fg">
                    <Swatch color={colors[m.key]} />
                    {m.name}
                    {m.key === available.best_model_key ? (
                      <Badge size="sm" tone="primary" icon={Trophy}>
                        Best
                      </Badge>
                    ) : null}
                    <span className="num ml-auto font-mono text-xs text-fg-subtle">t = {m.threshold.toFixed(3)}</span>
                  </p>
                  {m.confusion_matrix ? <ConfusionMatrixGrid matrix={m.confusion_matrix} compact /> : null}
                </div>
              ))}
            </div>
          </Card>

          <ImbalanceHeatmap perf={available} colors={colors} />

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <FeatureImportance perf={available} bestName={best?.name ?? 'the best model'} />
            <MetadataCard perf={available} />
          </div>
        </>
      ) : null}
    </div>
  )
}
