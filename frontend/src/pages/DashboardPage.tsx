import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CircleCheck,
  Crosshair,
  Database,
  FlaskConical,
  Percent,
  ReceiptText,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  ChartCard,
  ChartTooltip,
  EmptyState,
  ErrorState,
  InfoTip,
  LogoMark,
  SectionHeader,
  SourceTag,
  StatCard,
  axisProps,
  barProps,
  chartMargin,
  classColors,
  formatInteger,
  gridProps,
  legendProps,
  tooltipProps,
  valueAxisProps,
} from '@/components/ui'
import ClassBalance from '@/components/ClassBalance'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import PredictionResultsTable from '@/components/PredictionResultsTable'
import { useAsync } from '@/hooks/useAsync'
import { useHealthStatus } from '@/hooks/healthContext'
import { formatDay, formatPct100, int, pct, score } from '@/lib/format'
import { api } from '@/services/api'
import type { ApiError, ModelSummary, PredictionResult } from '@/types/api'

const SIMULATE_COUNT = 10
const SIMULATE_FRAUD_RATIO = 0.2

function ModelOverview({ model }: { model: ModelSummary }) {
  const metrics: { label: string; value: string; info: string }[] = [
    { label: 'Recall', value: score(model.recall), info: 'Share of actual frauds in the held-out test split that the model flags.' },
    { label: 'Precision', value: score(model.precision), info: 'Share of flagged transactions that really are fraud (test split).' },
    { label: 'F1 score', value: score(model.f1), info: 'Harmonic mean of precision and recall.' },
    { label: 'ROC-AUC', value: score(model.roc_auc), info: 'Area under the ROC curve; threshold-independent ranking quality.' },
    {
      label: 'PR-AUC',
      value: score(model.pr_auc),
      info: 'Area under the precision–recall curve (average precision); the most informative single score on imbalanced data.',
    },
    {
      label: 'Threshold',
      value: model.threshold !== null ? model.threshold.toFixed(3) : '—',
      info: 'Decision threshold on P(fraud): a transaction is flagged FRAUD when P(fraud) ≥ threshold.',
    },
  ]
  return (
    <Card as="section" aria-labelledby="model-overview-title" className="animate-slide-up">
      <CardHeader actions={<SourceTag source="model" />}>
        <CardTitle id="model-overview-title" as="h3">
          Model performance overview
        </CardTitle>
        <CardDescription>
          Best model: <span className="font-medium text-fg">{model.name}</span> — metrics on the held-out test split.
        </CardDescription>
      </CardHeader>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-lg bg-surface-2/70 p-3 ring-1 ring-line ring-inset">
            <dt className="flex items-center gap-1 text-xs text-fg-subtle">
              {m.label}
              <InfoTip content={m.info} label={`About ${m.label}`} />
            </dt>
            <dd className="num mt-1 font-mono text-xl font-semibold text-fg">{m.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex justify-end">
        <Link to="/models" className="inline-flex items-center gap-1 text-sm text-primary-300 hover:underline">
          Compare all models <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </Card>
  )
}

export default function DashboardPage() {
  const stats = useAsync((signal) => api.dashboardStats({ signal }), [])
  const health = useHealthStatus()
  const [simulating, setSimulating] = useState(false)
  const [simResult, setSimResult] = useState<PredictionResult[] | null>(null)
  const [simError, setSimError] = useState<ApiError | null>(null)

  const data = stats.data
  const dataset = data?.dataset ?? null
  const live = data?.live
  const model = data?.model ?? null
  const loading = stats.initialLoading
  const failed = !data && stats.error
  const pending = !!data && (!dataset || !model)
  const modelUnavailable = health.modelLoaded === false

  const runSimulation = async () => {
    setSimulating(true)
    setSimError(null)
    setSimResult(null)
    try {
      const res = await api.simulate({ count: SIMULATE_COUNT, fraud_ratio: SIMULATE_FRAUD_RATIO })
      setSimResult(res)
      stats.refetch()
    } catch (e) {
      setSimError(e as ApiError)
    } finally {
      setSimulating(false)
    }
  }

  const activity = live?.activity ?? []
  const activityEmpty = activity.every((d) => d.fraud === 0 && d.legitimate === 0)
  const simFlagged = simResult?.filter((r) => r.prediction === 'FRAUD').length ?? 0

  return (
    <div className="space-y-8 animate-fade-in">
      {/* ── Page title (ArchitectUI app-page-title band) ── */}
      <SectionHeader
        as="h1"
        iconElement={<LogoMark size={38} title="FraudShield" />}
        title={
          <>
            <span className="text-gradient-brand font-semibold">FraudShield</span> — Detect Fraud. Protect Every
            Transaction.
          </>
        }
        description="Machine-learning models trained on the public ULB credit-card fraud dataset score each transaction’s probability of fraud. Dataset statistics and live activity of this instance are shown separately below."
        actions={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to="/detect"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-primary-500 hover:shadow-glow"
            >
              <ScanSearch size={16} aria-hidden="true" /> Analyse a transaction
            </Link>
            <Button
              variant="secondary"
              leftIcon={FlaskConical}
              loading={simulating}
              loadingText="Simulating…"
              onClick={runSimulation}
              disabled={modelUnavailable}
              title={
                modelUnavailable
                  ? 'Unavailable until the model is trained'
                  : 'Replays 10 real held-out test transactions through the model (stored as SIMULATED)'
              }
            >
              Simulate {SIMULATE_COUNT} transactions
              <Badge tone="warning" size="sm" caps className="ml-1">
                Simulated
              </Badge>
            </Button>
          </div>
        }
      />
      {/* Live region stays mounted (so screen readers announce results); collapses its gap while empty. */}
      <div aria-live="polite" className="space-y-3 empty:-mt-8">
          {simResult ? (
            <Alert
              tone="success"
              title={`${simResult.length} simulated transactions recorded`}
              onDismiss={() => setSimResult(null)}
              actions={
                <Link to="/transactions?source=simulated" className="text-sm">
                  View them in Transaction History
                </Link>
              }
            >
              Replayed real held-out test rows through the model: {simFlagged} flagged as fraud,{' '}
              {simResult.length - simFlagged} legitimate. Live statistics below have been updated.
            </Alert>
          ) : null}
          {simError ? (
            simError.status === 503 ? (
              <ModelPendingCallout subject="The simulator" message={simError.detail} compact />
            ) : (
              <Alert tone="danger" title="Simulation failed" onDismiss={() => setSimError(null)}>
                {simError.detail}
              </Alert>
            )
          ) : null}
      </div>

      {failed ? (
        <Card>
          <ErrorState
            title="Couldn't load dashboard statistics"
            message={stats.error?.detail}
            onRetry={stats.refetch}
            retrying={stats.loading}
          />
        </Card>
      ) : null}

      {pending ? (
        <ModelPendingCallout
          subject={!dataset && !model ? 'Dataset statistics and model metrics' : !dataset ? 'Dataset statistics' : 'Model metrics'}
          onRecheck={() => {
            stats.refetch()
            health.refresh()
          }}
          rechecking={stats.loading}
        />
      ) : null}

      {/* ── Dataset statistics ── */}
      {!failed ? (
        <section aria-labelledby="dataset-stats" className="space-y-4">
          <SectionHeader
            title={<span id="dataset-stats">Dataset statistics</span>}
            description="Computed offline from the ULB credit-card fraud dataset (eda.json). These never change while the app runs."
            actions={<SourceTag source="dataset" />}
          />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total transactions"
              value={dataset ? formatInteger(dataset.rows) : null}
              source="dataset"
              icon={Database}
              loading={loading}
              hint={!loading && !dataset ? 'Available after training' : 'Rows in creditcard.csv'}
            />
            <StatCard
              label="Fraudulent"
              value={dataset ? formatInteger(dataset.fraud) : null}
              source="dataset"
              icon={ShieldAlert}
              tone="danger"
              loading={loading}
              hint="Class = 1"
            />
            <StatCard
              label="Legitimate"
              value={dataset ? formatInteger(dataset.legit) : null}
              source="dataset"
              icon={ShieldCheck}
              tone="success"
              loading={loading}
              hint="Class = 0"
            />
            <StatCard
              label="Fraud rate"
              value={dataset ? formatPct100(dataset.fraud_pct, 3) : null}
              source="dataset"
              icon={Percent}
              tone="warning"
              loading={loading}
              info="Share of fraudulent rows. The extreme imbalance is why accuracy alone is misleading."
              hint="of all transactions"
            />
          </div>
        </section>
      ) : null}

      {/* ── Live activity ── */}
      {!failed ? (
        <section aria-labelledby="live-stats" className="space-y-4">
          <SectionHeader
            title={<span id="live-stats">Live application activity</span>}
            description="Predictions recorded by this FraudShield instance (manual checks, dataset samples, batches and simulations)."
            actions={<SourceTag source="live" />}
          />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Analysed"
              value={live ? formatInteger(live.total_analysed) : null}
              source="live"
              icon={ReceiptText}
              loading={loading}
              hint="transactions scored"
            />
            <StatCard
              label="Fraud detected"
              value={live ? formatInteger(live.fraud_detected) : null}
              source="live"
              icon={ShieldAlert}
              tone="danger"
              loading={loading}
              hint="predicted FRAUD"
            />
            <StatCard
              label="Legitimate"
              value={live ? formatInteger(live.legitimate) : null}
              source="live"
              icon={CircleCheck}
              tone="success"
              loading={loading}
              hint="predicted LEGITIMATE"
            />
            <StatCard
              label="Fraud share"
              value={live ? formatPct100(live.fraud_pct, 1) : null}
              source="live"
              icon={Percent}
              tone="warning"
              loading={loading}
              hint="of analysed"
            />
            <StatCard
              label="Detection rate"
              value={live && live.detection_rate !== null ? pct(live.detection_rate) : null}
              source="live"
              icon={Crosshair}
              tone="primary"
              loading={loading}
              info="Recall on recorded transactions whose true class is known (dataset samples, simulated replays, labelled batches or analyst reviews)."
              hint={
                live
                  ? live.detection_rate === null
                    ? `No labelled frauds yet (${int(live.labelled_count)} labelled)`
                    : `over ${int(live.labelled_count)} labelled transactions`
                  : undefined
              }
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Activity — last 14 days"
              description="Predictions per day (local view of UTC days)"
              source="live"
              height={260}
              loading={loading}
              empty={!!live && activityEmpty}
              emptyTitle="No predictions in the last 14 days"
              emptyDescription="Analyse a transaction or run the simulator to see activity here."
              summary={`Stacked bars of fraud and legitimate predictions per day for the last ${activity.length} days.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activity} margin={chartMargin}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="date" {...axisProps} tickFormatter={(d: string) => formatDay(d)} />
                  <YAxis {...valueAxisProps} allowDecimals={false} />
                  <Tooltip
                    {...tooltipProps}
                    content={
                      <ChartTooltip
                        valueFormatter={(v) => formatInteger(v)}
                        labelFormatter={(l) => formatDay(String(l))}
                      />
                    }
                  />
                  <Legend {...legendProps} />
                  <Bar dataKey="legitimate" name="Legitimate" stackId="a" fill={classColors.legit} maxBarSize={36} />
                  <Bar dataKey="fraud" name="Fraud" stackId="a" fill={classColors.fraud} {...barProps} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ClassBalance
              fraud={dataset?.fraud}
              legit={dataset?.legit}
              fraudPct={dataset?.fraud_pct}
              loading={loading}
              empty={!loading && !dataset}
              emptyDescription="Train the model to generate eda.json (see the callout above)."
              height={190}
            />
          </div>

          <Card padding="none" as="section" aria-labelledby="recent-suspicious">
            <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4">
              <div className="space-y-1">
                <h3 id="recent-suspicious" className="text-base font-semibold tracking-tight text-fg">
                  Recent suspicious transactions
                </h3>
                <p className="text-sm text-fg-subtle">Latest five predictions flagged as fraud.</p>
              </div>
              <div className="flex items-center gap-2">
                <Link to="/transactions?prediction=FRAUD" className="text-sm text-primary-300 hover:underline">
                  View all
                </Link>
                <SourceTag source="live" />
              </div>
            </div>
            <div className="px-5 pb-5">
              {loading ? (
                <div className="h-32 animate-shimmer rounded-lg bg-surface-2" aria-hidden="true" />
              ) : live && live.recent_suspicious.length > 0 ? (
                <PredictionResultsTable
                  items={live.recent_suspicious}
                  caption="Most recent transactions predicted as fraud"
                  showSource
                  showTruth
                />
              ) : (
                <EmptyState
                  size="sm"
                  icon={ShieldCheck}
                  title="No suspicious transactions recorded"
                  description="Transactions predicted as FRAUD will appear here."
                />
              )}
            </div>
          </Card>
        </section>
      ) : null}

      {/* ── Model ── */}
      {!failed ? (
        <section aria-labelledby="model-stats" className="space-y-4">
          <SectionHeader
            title={<span id="model-stats">Model</span>}
            description="Evaluation of the selected model on the held-out test split."
            icon={BrainCircuit}
            actions={<SourceTag source="model" />}
          />
          {loading ? (
            <Card>
              <div className="h-28 animate-shimmer rounded-lg bg-surface-2" aria-hidden="true" />
            </Card>
          ) : model ? (
            <ModelOverview model={model} />
          ) : (
            <Card variant="outline">
              <EmptyState
                icon={Activity}
                title="No trained model yet"
                description="Model metrics appear here after running python -m ml.train."
              />
            </Card>
          )}
        </section>
      ) : null}
    </div>
  )
}
