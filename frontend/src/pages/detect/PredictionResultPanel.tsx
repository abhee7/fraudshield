import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, CircleX, ExternalLink, ScanSearch, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Card, EmptyState, ProbabilityMeter, RiskBadge, cn } from '@/components/ui'
import { TransactionSourceBadge } from '@/components/TransactionBadges'
import { formatDateTime, formatMoney, pct } from '@/lib/format'
import { labelText } from '@/lib/labels'
import type { PredictionResult } from '@/types/api'

export interface PredictionResultPanelProps {
  result: PredictionResult | null
  /** Sample id when the input was a real dataset row. */
  sampleId?: string | null
  loading?: boolean
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <dt className="text-sm text-fg-subtle">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm text-fg">{children}</dd>
    </div>
  )
}

/** Big verdict banner + probability meter + details for one scored transaction. */
export function PredictionResultPanel({ result, sampleId, loading }: PredictionResultPanelProps) {
  return (
    <Card as="aside" aria-label="Prediction result" className="lg:sticky lg:top-24">
      <div aria-live="polite" aria-atomic="true" aria-busy={loading || undefined}>
        {loading ? (
          <div className="space-y-4" aria-hidden="true">
            <div className="h-28 animate-shimmer rounded-xl bg-surface-2" />
            <div className="h-4 w-2/3 animate-shimmer rounded bg-surface-2" />
            <div className="h-24 animate-shimmer rounded bg-surface-2" />
            <span className="sr-only">Scoring transaction…</span>
          </div>
        ) : !result ? (
          <EmptyState
            size="sm"
            icon={ScanSearch}
            title="No prediction yet"
            description="Fill in the features (or load a real sample) and press “Analyse transaction”."
          />
        ) : (
          <ResultBody result={result} sampleId={sampleId} />
        )}
      </div>
    </Card>
  )
}

function ResultBody({ result, sampleId }: { result: PredictionResult; sampleId?: string | null }) {
  const fraud = result.prediction === 'FRAUD'
  const known = result.actual_label === 0 || result.actual_label === 1
  const match = known && (result.actual_label === 1) === fraud
  const Icon = fraud ? ShieldAlert : ShieldCheck

  return (
    <div className="space-y-5 animate-slide-up" key={result.id}>
      <div
        className={cn(
          'relative flex items-center gap-4 overflow-hidden rounded-xl p-4 ring-1 ring-inset',
          fraud ? 'bg-danger-500/12 ring-danger-400/40' : 'bg-success-500/10 ring-success-400/35',
        )}
      >
        <div className="relative grid size-12 shrink-0 place-items-center">
          {fraud ? (
            <span className="absolute inset-0 rounded-full text-danger-400 opacity-0 animate-pulse-ring" aria-hidden="true" />
          ) : null}
          <span
            className={cn(
              'relative grid size-12 place-items-center rounded-full',
              fraud ? 'bg-danger-600 text-white' : 'bg-success-600 text-white',
            )}
          >
            <Icon size={24} aria-hidden="true" />
          </span>
        </div>
        <div className="min-w-0">
          <p
            className={cn(
              'text-lg leading-tight font-bold tracking-tight sm:text-xl',
              fraud ? 'text-danger-300' : 'text-success-300',
            )}
          >
            {fraud ? 'FRAUD ALERT DETECTED' : 'LEGITIMATE TRANSACTION'}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {fraud
              ? 'P(fraud) is at or above the decision threshold.'
              : 'P(fraud) is below the decision threshold.'}
          </p>
        </div>
      </div>

      <ProbabilityMeter
        probability={result.fraud_probability}
        threshold={result.threshold}
        riskLevel={result.risk_level}
        size="lg"
      />

      {known ? (
        <div
          className={cn(
            'flex items-start gap-2.5 rounded-lg p-3 text-sm ring-1 ring-inset',
            match ? 'bg-success-500/8 ring-success-400/30' : 'bg-danger-500/10 ring-danger-400/35',
          )}
        >
          {match ? (
            <CircleCheck size={17} className="mt-0.5 shrink-0 text-success-400" aria-hidden="true" />
          ) : (
            <CircleX size={17} className="mt-0.5 shrink-0 text-danger-400" aria-hidden="true" />
          )}
          <p className="text-fg-muted">
            <span className="font-medium text-fg">{match ? 'Prediction matches the true label.' : 'Prediction does not match the true label.'}</span>{' '}
            {sampleId ? (
              <>
                Sample <code className="font-mono text-fg">{sampleId}</code> is{' '}
              </>
            ) : (
              'The real transaction is '
            )}
            labelled <span className="font-medium text-fg">{labelText(result.actual_label)}</span> in the dataset.
          </p>
        </div>
      ) : null}

      <dl className="divide-y divide-line">
        <Row label="Risk level">
          <RiskBadge level={result.risk_level} size="sm" />
        </Row>
        <Row label="Confidence">
          <span className="num font-mono">{pct(result.confidence)}</span>
        </Row>
        <Row label="Amount">
          <span className="num font-mono">{formatMoney(result.transaction_amount)}</span>
        </Row>
        <Row label="Reference">
          <span className="font-mono text-[13px]">{result.transaction_reference}</span>
        </Row>
        <Row label="Model">{result.model_name}</Row>
        <Row label="Threshold">
          <span className="num font-mono">{result.threshold.toFixed(3)}</span>
        </Row>
        <Row label="Source">
          <TransactionSourceBadge source={result.source} />
        </Row>
        <Row label="Recorded">{formatDateTime(result.created_at, true)}</Row>
      </dl>

      <Link
        to={`/transactions?open=${result.id}`}
        className="inline-flex items-center gap-1.5 text-sm text-primary-300 hover:underline"
      >
        Open in Transaction History <ExternalLink size={14} aria-hidden="true" />
      </Link>
    </div>
  )
}

export default PredictionResultPanel
