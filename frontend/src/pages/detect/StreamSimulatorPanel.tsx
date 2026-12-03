import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FlaskConical, History, Play } from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  SourceTag,
  formatInteger,
} from '@/components/ui'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import PredictionResultsTable from '@/components/PredictionResultsTable'
import { api } from '@/services/api'
import type { ApiError, PredictionResult } from '@/types/api'

interface Run {
  at: Date
  count: number
  ratio: number
  items: PredictionResult[]
}

export function StreamSimulatorPanel({ modelUnavailable }: { modelUnavailable: boolean }) {
  const [count, setCount] = useState('20')
  const [ratio, setRatio] = useState(0.2)
  const [seed, setSeed] = useState('')
  const [errors, setErrors] = useState<{ count?: string; seed?: string }>({})
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [run, setRun] = useState<Run | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const n = Number(count)
    const s = seed.trim()
    const errs: typeof errors = {}
    if (!Number.isInteger(n) || n < 1 || n > 50) errs.count = 'Whole number from 1 to 50'
    if (s && (!/^\d+$/.test(s) || Number(s) > 2 ** 32 - 1)) errs.seed = 'Whole number from 0 to 4294967295'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setRunning(true)
    setError(null)
    try {
      const items = await api.simulate({ count: n, fraud_ratio: ratio, ...(s ? { seed: Number(s) } : {}) })
      setRun({ at: new Date(), count: n, ratio, items })
    } catch (err) {
      setError(err as ApiError)
    } finally {
      setRunning(false)
    }
  }

  const items = run?.items ?? []
  const flagged = items.filter((r) => r.prediction === 'FRAUD').length
  const actualFraud = items.filter((r) => r.actual_label === 1).length
  const caught = items.filter((r) => r.actual_label === 1 && r.prediction === 'FRAUD').length
  const falseAlarms = items.filter((r) => r.actual_label === 0 && r.prediction === 'FRAUD').length
  const n = Number(count)
  const expectedFraud = Number.isFinite(n) ? Math.round(n * ratio) : 0

  return (
    <div className="space-y-6">
      {modelUnavailable ? <ModelPendingCallout subject="The stream simulator" compact /> : null}

      <Card>
        <CardHeader actions={<SourceTag source="simulated" />}>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Transaction stream simulator
            <Badge tone="warning" caps size="sm" icon={FlaskConical}>
              Simulated
            </Badge>
          </CardTitle>
          <CardDescription>
            Simulated stream — replays real held-out test transactions. No features are invented: the server draws rows
            from the test split (with their true labels), scores them with the model and stores them with source{' '}
            <code className="font-mono">simulated</code>.
          </CardDescription>
        </CardHeader>

        <form onSubmit={onSubmit} noValidate className="grid gap-4 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,12rem)_auto] md:items-start">
          <Field label="Transactions" hint="1 – 50" error={errors.count} required>
            <Input
              type="number"
              min={1}
              max={50}
              step={1}
              numeric
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sim-ratio" className="text-sm font-medium text-fg-muted">
              Fraud ratio
            </label>
            <div className="flex h-10 items-center gap-3">
              <input
                id="sim-ratio"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={ratio}
                onChange={(e) => setRatio(Number(e.target.value))}
                aria-describedby="sim-ratio-hint"
                className="h-2 w-full cursor-pointer accent-primary-500"
              />
              <span className="num w-12 shrink-0 text-right font-mono text-sm text-fg">{Math.round(ratio * 100)}%</span>
            </div>
            <p id="sim-ratio-hint" className="text-xs text-fg-subtle">
              ≈ {formatInteger(expectedFraud)} drawn from real fraud rows
            </p>
          </div>
          <Field label="Seed (optional)" hint="Same seed = same draw" error={errors.seed}>
            <Input numeric inputMode="numeric" placeholder="random" value={seed} onChange={(e) => setSeed(e.target.value)} />
          </Field>
          <div className="md:pt-7">
            <Button type="submit" leftIcon={Play} loading={running} loadingText="Running…" disabled={modelUnavailable} fullWidth>
              Run simulation
            </Button>
          </div>
        </form>

        <div aria-live="polite" className="mt-4">
          {error ? (
            error.status === 503 ? (
              <ModelPendingCallout subject="The stream simulator" message={error.detail} compact />
            ) : (
              <Alert tone="danger" title="Simulation failed" onDismiss={() => setError(null)}>
                {error.detail}
              </Alert>
            )
          ) : null}
          {run ? (
            <p className="sr-only">
              Simulation finished: {run.items.length} transactions, {flagged} flagged as fraud.
            </p>
          ) : null}
        </div>
      </Card>

      {run ? (
        <section aria-labelledby="sim-results" className="space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 id="sim-results" className="text-lg font-semibold tracking-tight text-fg">
                Simulated stream results
              </h3>
              <p className="text-sm text-fg-subtle">
                {run.items.length} replayed transactions at {run.at.toLocaleTimeString()} · requested fraud ratio{' '}
                {Math.round(run.ratio * 100)}%
              </p>
            </div>
            <Link
              to="/transactions?source=simulated"
              className="inline-flex items-center gap-1.5 text-sm text-primary-300 hover:underline"
            >
              <History size={15} aria-hidden="true" /> All simulated transactions
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(
              [
                ['Flagged as fraud', flagged, 'text-danger-300'],
                ['Actual frauds replayed', actualFraud, 'text-fg'],
                ['Frauds caught', `${caught} / ${actualFraud}`, 'text-success-300'],
                ['False alarms', falseAlarms, 'text-warning-300'],
              ] as const
            ).map(([label, value, cls]) => (
              <Card key={label} padding="sm" className="flex items-center justify-between gap-3">
                <span className="text-sm text-fg-muted">{label}</span>
                <span className={`num font-mono text-xl font-semibold ${cls}`}>{value}</span>
              </Card>
            ))}
          </div>
          <PredictionResultsTable
            items={run.items}
            caption="Simulated stream: replayed held-out test transactions and their predictions"
            showTruth
            showTime={false}
            pageSize={25}
          />
        </section>
      ) : null}
    </div>
  )
}

export default StreamSimulatorPanel
