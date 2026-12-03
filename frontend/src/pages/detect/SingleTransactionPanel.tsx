import { useState, type FormEvent } from 'react'
import { Database, Info, RotateCcw, ScanSearch, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Alert, Badge, Button, Card, CardDescription, CardHeader, CardTitle, Field, Input, InfoTip } from '@/components/ui'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import {
  FEATURE_COLUMNS,
  REFERENCE_PATTERN,
  V_COLUMNS,
  V_LIMIT,
  emptyFeatureInputs,
  featuresToInputs,
  inputsToFeatures,
  validateAll,
  validateFeature,
  type FeatureInputs,
} from '@/lib/features'
import { formatElapsed } from '@/lib/format'
import { labelText } from '@/lib/labels'
import { api } from '@/services/api'
import type { ApiError, PredictionResult } from '@/types/api'
import PredictionResultPanel from './PredictionResultPanel'

interface LoadedSample {
  sampleId: string
  label: 0 | 1
  /** User edited a value after loading -> no longer the real row. */
  modified: boolean
}

export function SingleTransactionPanel({ modelUnavailable }: { modelUnavailable: boolean }) {
  const [inputs, setInputs] = useState<FeatureInputs>(emptyFeatureInputs)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reference, setReference] = useState('')
  const [referenceError, setReferenceError] = useState<string>()
  const [sample, setSample] = useState<LoadedSample | null>(null)
  const [loadingSample, setLoadingSample] = useState<0 | 1 | null>(null)
  const [sampleError, setSampleError] = useState<ApiError | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<ApiError | null>(null)
  const [result, setResult] = useState<PredictionResult | null>(null)
  const [resultSampleId, setResultSampleId] = useState<string | null>(null)

  const setValue = (name: string, value: string) => {
    setInputs((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev }
        const e = validateFeature(name, value)
        if (e) next[name] = e
        else delete next[name]
        return next
      })
    }
    if (sample && !sample.modified) setSample({ ...sample, modified: true })
  }

  const onBlur = (name: string) => {
    const e = validateFeature(name, inputs[name] ?? '')
    setErrors((prev) => {
      const next = { ...prev }
      if (e) next[name] = e
      else delete next[name]
      return next
    })
  }

  const loadSample = async (label: 0 | 1) => {
    setLoadingSample(label)
    setSampleError(null)
    try {
      const list = await api.samples(label, 1)
      const s = list[0]
      if (!s) throw { status: 404, detail: 'No sample of this class is available.' } satisfies ApiError
      setInputs(featuresToInputs(s.features))
      setErrors({})
      setSample({ sampleId: s.sample_id, label: s.label === 1 ? 1 : 0, modified: false })
    } catch (e) {
      setSampleError(e as ApiError)
    } finally {
      setLoadingSample(null)
    }
  }

  const reset = () => {
    setInputs(emptyFeatureInputs())
    setErrors({})
    setReference('')
    setReferenceError(undefined)
    setSample(null)
    setSubmitError(null)
    setSampleError(null)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const errs = validateAll(inputs)
    setErrors(errs)
    const ref = reference.trim()
    const refErr =
      ref && (!REFERENCE_PATTERN.test(ref) || ref.length > 64)
        ? 'Letters, digits, “.”, “_” or “-” (max 64, must start with a letter or digit)'
        : undefined
    setReferenceError(refErr)
    if (Object.keys(errs).length > 0 || refErr) {
      const first = Object.keys(errs)[0]
      if (first) document.getElementById(`feat-${first}`)?.focus()
      else document.getElementById('txn-reference')?.focus()
      return
    }
    const isSample = sample !== null && !sample.modified
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await api.predict({
        features: inputsToFeatures(inputs),
        source: isSample ? 'dataset_sample' : 'manual',
        actual_label: isSample ? sample.label : null,
        ...(ref ? { reference: ref } : {}),
      })
      setResult(res)
      setResultSampleId(isSample ? sample.sampleId : null)
      if (ref) setReference('')
    } catch (err) {
      setSubmitError(err as ApiError)
    } finally {
      setSubmitting(false)
    }
  }

  const errorCount = Object.keys(errors).length
  const timeNum = Number(inputs.Time)
  const timeHint =
    inputs.Time.trim() !== '' && Number.isFinite(timeNum) && timeNum >= 0
      ? `≈ ${formatElapsed(timeNum)} after the first transaction in the dataset`
      : 'Seconds since the first transaction in the dataset'

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        {modelUnavailable ? <ModelPendingCallout subject="Scoring transactions" compact /> : null}

        <Card>
          <form onSubmit={onSubmit} noValidate aria-describedby="feature-help">
            <CardHeader>
              <CardTitle>Transaction features</CardTitle>
              <CardDescription>All 30 inputs the model was trained on.</CardDescription>
            </CardHeader>
            <div className="mb-5 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={ShieldAlert}
                onClick={() => loadSample(1)}
                loading={loadingSample === 1}
                disabled={loadingSample !== null || submitting}
              >
                Load real fraud sample
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={ShieldCheck}
                onClick={() => loadSample(0)}
                loading={loadingSample === 0}
                disabled={loadingSample !== null || submitting}
              >
                Load real legitimate sample
              </Button>
              <span className="self-center text-xs text-fg-subtle">Real rows from the held-out test split</span>
            </div>

            <div className="space-y-5">
              {sampleError ? (
                sampleError.status === 503 ? (
                  <ModelPendingCallout subject="Loading real samples" message={sampleError.detail} compact />
                ) : (
                  <Alert tone="danger" title="Couldn't load a sample" onDismiss={() => setSampleError(null)}>
                    {sampleError.detail}
                  </Alert>
                )
              ) : null}

              {sample ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-2 rounded-lg bg-primary-500/8 p-3 text-sm ring-1 ring-primary-400/30 ring-inset"
                >
                  <Database size={16} className="text-primary-400" aria-hidden="true" />
                  <span className="text-fg-muted">Loaded real held-out test row</span>
                  <code className="font-mono text-fg">{sample.sampleId}</code>
                  <span className="text-fg-muted">· true label</span>
                  <Badge tone={sample.label === 1 ? 'danger' : 'success'} size="sm">
                    {labelText(sample.label)}
                  </Badge>
                  {sample.modified ? (
                    <span className="w-full text-xs text-warning-300">
                      Values were edited, so this will be submitted as a manual transaction without the true label.
                    </span>
                  ) : (
                    <span className="w-full text-xs text-fg-subtle">
                      Will be submitted with source <code className="font-mono">dataset_sample</code> so the prediction can be
                      checked against the true label.
                    </span>
                  )}
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount" hint="Transaction amount (currency not stated in the dataset)" error={errors.Amount} required>
                  <Input
                    id="feat-Amount"
                    numeric
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="e.g. 149.62"
                    value={inputs.Amount}
                    onChange={(e) => setValue('Amount', e.target.value)}
                    onBlur={() => onBlur('Amount')}
                  />
                </Field>
                <Field label="Time" hint={timeHint} error={errors.Time} required>
                  <Input
                    id="feat-Time"
                    numeric
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="e.g. 406"
                    suffix="s"
                    value={inputs.Time}
                    onChange={(e) => setValue('Time', e.target.value)}
                    onBlur={() => onBlur('Time')}
                  />
                </Field>
              </div>

              <fieldset className="space-y-3">
                <legend className="flex items-center gap-1 text-sm font-medium text-fg-muted">
                  PCA components V1–V28
                  <InfoTip
                    content="Principal components produced by the dataset authors to anonymise the original card data. Their real-world meaning is not published."
                    label="About V1–V28"
                  />
                </legend>
                <p id="feature-help" className="flex gap-2 text-xs text-fg-subtle">
                  <Info size={14} className="mt-px shrink-0" aria-hidden="true" />
                  <span>
                    V1–V28 are anonymised PCA components released by the dataset authors. The dataset contains no card
                    number, merchant, location or customer fields, so none are asked for here. Each value must be between
                    −{V_LIMIT} and {V_LIMIT}.
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4 xl:grid-cols-7">
                  {V_COLUMNS.map((c) => (
                    <Field key={c} label={<span className="font-mono text-xs">{c}</span>} error={errors[c]} required>
                      <Input
                        id={`feat-${c}`}
                        numeric
                        inputSize="sm"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.0"
                        value={inputs[c]}
                        onChange={(e) => setValue(c, e.target.value)}
                        onBlur={() => onBlur(c)}
                      />
                    </Field>
                  ))}
                </div>
              </fieldset>

              <Field
                label="Reference (optional)"
                hint="Your own identifier for this check; leave empty to auto-generate one."
                error={referenceError}
              >
                <Input
                  id="txn-reference"
                  autoComplete="off"
                  maxLength={64}
                  placeholder="e.g. CASE-0042"
                  value={reference}
                  onChange={(e) => {
                    setReference(e.target.value)
                    setReferenceError(undefined)
                  }}
                />
              </Field>

              {errorCount > 0 ? (
                <Alert tone="danger" title={`${errorCount} field${errorCount === 1 ? '' : 's'} need attention`}>
                  Fix the highlighted values ({Object.keys(errors).slice(0, 6).join(', ')}
                  {errorCount > 6 ? ', …' : ''}) before analysing.
                </Alert>
              ) : null}

              {submitError ? (
                submitError.status === 503 ? (
                  <ModelPendingCallout subject="Scoring transactions" message={submitError.detail} compact />
                ) : (
                  <Alert tone="danger" title="Prediction failed" onDismiss={() => setSubmitError(null)}>
                    {submitError.detail}
                  </Alert>
                )
              ) : null}

              <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
                <Button variant="ghost" leftIcon={RotateCcw} onClick={reset} disabled={submitting}>
                  Reset
                </Button>
                <Button
                  type="submit"
                  leftIcon={ScanSearch}
                  loading={submitting}
                  loadingText="Analysing…"
                  disabled={modelUnavailable}
                >
                  Analyse transaction
                </Button>
              </div>
              <p className="sr-only">{FEATURE_COLUMNS.length} features required.</p>
            </div>
          </form>
        </Card>
      </div>

      <PredictionResultPanel result={result} sampleId={resultSampleId} loading={submitting} />
    </div>
  )
}

export default SingleTransactionPanel
