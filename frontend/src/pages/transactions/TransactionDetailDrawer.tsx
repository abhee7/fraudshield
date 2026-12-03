import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, CircleX, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react'
import {
  Alert,
  Button,
  ErrorState,
  Field,
  Input,
  PredictionBadge,
  ProbabilityMeter,
  RiskBadge,
  Textarea,
  cn,
} from '@/components/ui'
import Modal from '@/components/Modal'
import { ReviewStatusBadge, TransactionSourceBadge } from '@/components/TransactionBadges'
import { useAsync } from '@/hooks/useAsync'
import { FEATURE_COLUMNS } from '@/lib/features'
import { formatDateTime, formatFeature, formatMoney, pct } from '@/lib/format'
import { labelText } from '@/lib/labels'
import { api } from '@/services/api'
import type { ApiError, FeedbackRequest, TransactionOut } from '@/types/api'

const TOKEN_KEY = 'fraudshield.reviewToken'

function readToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
function writeToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
    else window.sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable: token lives only for this request */
  }
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="text-sm text-fg">{children}</dd>
    </div>
  )
}

export interface TransactionDetailDrawerProps {
  id: number | null
  onClose: () => void
  /** Called with the updated record after a successful review. */
  onUpdated: (t: TransactionOut) => void
}

export function TransactionDetailDrawer({ id, onClose, onUpdated }: TransactionDetailDrawerProps) {
  const detail = useAsync((signal) => api.transaction(id as number, { signal }), [id], { enabled: id !== null })
  const t = detail.data && detail.data.id === id ? detail.data : undefined

  const [decision, setDecision] = useState<FeedbackRequest['review_status'] | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [reviewError, setReviewError] = useState<ApiError | null>(null)
  const [reviewOk, setReviewOk] = useState(false)
  const [tokenOpen, setTokenOpen] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [tokenError, setTokenError] = useState<string>()
  const tokenRef = useRef<HTMLInputElement>(null)

  const submitReview = async (status: FeedbackRequest['review_status'], token: string) => {
    if (id === null) return
    setSaving(true)
    setReviewError(null)
    setReviewOk(false)
    try {
      const updated = await api.feedback(id, { review_status: status, ...(note.trim() ? { note: note.trim() } : {}) }, token)
      detail.setData(updated)
      onUpdated(updated)
      setReviewOk(true)
      setDecision(null)
      setNote('')
    } catch (e) {
      const err = e as ApiError
      if (err.status === 401) {
        writeToken(null)
        setTokenError(err.detail)
        setTokenInput('')
        setDecision(status)
        setTokenOpen(true)
      } else {
        setReviewError(err)
      }
    } finally {
      setSaving(false)
    }
  }

  const startReview = (status: FeedbackRequest['review_status']) => {
    setDecision(status)
    const token = readToken()
    if (token) void submitReview(status, token)
    else {
      setTokenError(undefined)
      setTokenOpen(true)
    }
  }

  const onTokenSubmit = (e: FormEvent) => {
    e.preventDefault()
    const token = tokenInput.trim()
    if (!token) {
      setTokenError('Enter the review token')
      return
    }
    writeToken(token)
    setTokenOpen(false)
    setTokenInput('')
    if (decision) void submitReview(decision, token)
  }

  const known = t ? t.actual_label === 0 || t.actual_label === 1 : false
  const match = t && known ? (t.actual_label === 1) === (t.prediction === 'FRAUD') : false

  return (
    <>
      <Modal
        open={id !== null}
        onClose={onClose}
        variant="drawer"
        title={t ? <span className="font-mono">{t.transaction_reference}</span> : `Transaction #${id ?? ''}`}
        description={t ? `#${t.id} · recorded ${formatDateTime(t.created_at, true)}` : undefined}
      >
        {detail.loading && !t ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-20 animate-shimmer rounded-xl bg-surface-2" />
            <div className="h-40 animate-shimmer rounded-xl bg-surface-2" />
            <span className="sr-only">Loading transaction…</span>
          </div>
        ) : detail.error && !t ? (
          <ErrorState
            title={detail.error.status === 404 ? 'Transaction not found' : "Couldn't load this transaction"}
            message={detail.error.detail}
            onRetry={detail.error.status === 404 ? undefined : detail.refetch}
          />
        ) : t ? (
          <div className="space-y-6">
            <div
              className={cn(
                'flex flex-wrap items-center gap-3 rounded-xl p-4 ring-1 ring-inset',
                t.prediction === 'FRAUD' ? 'bg-danger-500/10 ring-danger-400/35' : 'bg-success-500/8 ring-success-400/30',
              )}
            >
              <PredictionBadge prediction={t.prediction} size="lg" variant="solid" />
              <RiskBadge level={t.risk_level} size="lg" />
              <span className="ml-auto text-right">
                <span className="block text-xs text-fg-subtle">Amount</span>
                <span className="num font-mono text-lg font-semibold text-fg">{formatMoney(t.transaction_amount)}</span>
              </span>
            </div>

            <ProbabilityMeter probability={t.fraud_probability} threshold={t.threshold} riskLevel={t.risk_level} />

            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Meta label="Confidence">
                <span className="num font-mono">{pct(t.confidence)}</span>
              </Meta>
              <Meta label="Model">{t.model_name}</Meta>
              <Meta label="Threshold">
                <span className="num font-mono">{t.threshold.toFixed(3)}</span>
              </Meta>
              <Meta label="Source">
                <TransactionSourceBadge source={t.source} />
              </Meta>
              <Meta label="True label">
                {known ? (
                  <span className="inline-flex items-center gap-1.5">
                    {match ? (
                      <CircleCheck size={14} className="text-success-400" aria-hidden="true" />
                    ) : (
                      <CircleX size={14} className="text-danger-400" aria-hidden="true" />
                    )}
                    {labelText(t.actual_label)}
                    <span className="text-xs text-fg-subtle">({match ? 'match' : 'mismatch'})</span>
                  </span>
                ) : (
                  <span className="text-fg-subtle">Unknown</span>
                )}
              </Meta>
              <Meta label="Review">
                <ReviewStatusBadge status={t.review_status} />
              </Meta>
              {t.batch_id ? (
                <Meta label="Batch">
                  <Link
                    to={`/transactions?search=${encodeURIComponent(t.batch_id)}`}
                    onClick={onClose}
                    className="font-mono text-[13px] text-primary-300 hover:underline"
                  >
                    {t.batch_id}
                  </Link>
                </Meta>
              ) : null}
              {t.reviewed_at ? <Meta label="Reviewed">{formatDateTime(t.reviewed_at)}</Meta> : null}
              {t.review_note ? (
                <div className="col-span-full space-y-1">
                  <dt className="text-xs text-fg-subtle">Review note</dt>
                  <dd className="rounded-lg bg-surface-2/70 p-3 text-sm whitespace-pre-wrap text-fg-muted ring-1 ring-line ring-inset">
                    {t.review_note}
                  </dd>
                </div>
              ) : null}
            </dl>

            {/* Review */}
            <section aria-labelledby="review-title" className="space-y-3 rounded-xl border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 id="review-title" className="text-sm font-semibold text-fg">
                  Analyst review
                </h3>
                {readToken() ? (
                  <button
                    type="button"
                    className="text-xs text-fg-subtle hover:text-fg-muted"
                    onClick={() => {
                      writeToken(null)
                      setReviewOk(false)
                    }}
                  >
                    Forget review token
                  </button>
                ) : null}
              </div>
              <p className="text-xs text-fg-subtle">
                Confirm the real outcome. Reviews require the server’s review token (kept in this browser tab’s session
                storage only) and feed the live detection rate.
              </p>
              <Field label="Note (optional)" hint="Up to 500 characters">
                <Textarea
                  maxLength={500}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Customer confirmed the purchase"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={ShieldAlert}
                  loading={saving && decision === 'CONFIRMED_FRAUD'}
                  disabled={saving}
                  onClick={() => startReview('CONFIRMED_FRAUD')}
                >
                  Confirm fraud
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={ShieldCheck}
                  loading={saving && decision === 'CONFIRMED_LEGITIMATE'}
                  disabled={saving}
                  onClick={() => startReview('CONFIRMED_LEGITIMATE')}
                >
                  Confirm legitimate
                </Button>
              </div>
              <div aria-live="polite">
                {reviewOk ? (
                  <Alert tone="success" title="Review saved" onDismiss={() => setReviewOk(false)}>
                    Marked as {t.review_status === 'CONFIRMED_FRAUD' ? 'confirmed fraud' : 'confirmed legitimate'}.
                  </Alert>
                ) : null}
                {reviewError ? (
                  <Alert
                    tone={reviewError.status === 403 ? 'warning' : 'danger'}
                    title={reviewError.status === 403 ? 'Reviews are disabled on this server' : 'Review failed'}
                    onDismiss={() => setReviewError(null)}
                  >
                    {reviewError.detail}
                    {reviewError.status === 403 ? (
                      <>
                        . An administrator must configure the token in the backend environment and restart the API.
                      </>
                    ) : null}
                  </Alert>
                ) : null}
              </div>
            </section>

            {/* Features */}
            <section aria-labelledby="features-title" className="space-y-3">
              <h3 id="features-title" className="text-sm font-semibold text-fg">
                Input features
              </h3>
              {t.features ? (
                <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {FEATURE_COLUMNS.map((c) => (
                    <div
                      key={c}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-md bg-surface-2/60 px-2.5 py-1.5 ring-1 ring-line ring-inset',
                        (c === 'Time' || c === 'Amount') && 'col-span-2 sm:col-span-3 bg-surface-2',
                      )}
                    >
                      <dt className="font-mono text-xs text-fg-subtle">{c}</dt>
                      <dd className="num truncate font-mono text-[13px] text-fg">{formatFeature(t.features?.[c])}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-fg-subtle">Features are not available for this record.</p>
              )}
            </section>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={tokenOpen}
        onClose={() => {
          setTokenOpen(false)
          setDecision(null)
        }}
        size="sm"
        title="Review token required"
        description="Enter the value of FRAUDSHIELD_REVIEW_TOKEN configured on the server."
        initialFocusRef={tokenRef}
      >
        <form onSubmit={onTokenSubmit} className="space-y-4">
          <Field label="Review token" error={tokenError} hint="Stored in sessionStorage for this tab only.">
            <Input
              ref={tokenRef}
              type="password"
              autoComplete="off"
              leftIcon={KeyRound}
              value={tokenInput}
              onChange={(e) => {
                setTokenInput(e.target.value)
                setTokenError(undefined)
              }}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setTokenOpen(false)
                setDecision(null)
              }}
            >
              Cancel
            </Button>
            <Button type="submit">Save & submit review</Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

export default TransactionDetailDrawer
