import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { FileSpreadsheet, History, Percent, ReceiptText, ShieldAlert, ShieldCheck, Upload, X } from 'lucide-react'
import {
  Alert,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  InfoTip,
  ProgressBar,
  SourceTag,
  StatCard,
  cn,
  formatInteger,
} from '@/components/ui'
import ConfusionMatrixGrid from '@/components/ConfusionMatrixGrid'
import ModelPendingCallout from '@/components/ModelPendingCallout'
import PredictionResultsTable from '@/components/PredictionResultsTable'
import { MAX_BATCH_ROWS, MAX_UPLOAD_MB } from '@/lib/features'
import { formatBytes, pct, score } from '@/lib/format'
import { api } from '@/services/api'
import type { ApiError, BatchResult } from '@/types/api'

type Phase = 'idle' | 'uploading' | 'processing' | 'done'

function checkFile(file: File): string | undefined {
  if (!file.name.toLowerCase().endsWith('.csv')) return 'Only .csv files are accepted.'
  if (file.size === 0) return 'The file is empty.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
    return `The file is ${formatBytes(file.size)}; the limit is ${MAX_UPLOAD_MB} MB.`
  return undefined
}

export function BatchUploadPanel({ modelUnavailable }: { modelUnavailable: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string>()
  const [dragging, setDragging] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<ApiError | null>(null)
  const [result, setResult] = useState<BatchResult | null>(null)

  const choose = (f: File | undefined | null) => {
    if (!f) return
    const err = checkFile(f)
    setFileError(err)
    setFile(err ? null : f)
    setError(null)
  }

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    choose(e.target.files?.[0])
    e.target.value = ''
  }
  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files.length > 1) {
      setFileError('Drop a single CSV file.')
      return
    }
    choose(e.dataTransfer.files[0])
  }

  const upload = async () => {
    if (!file) return
    setPhase('uploading')
    setProgress(0)
    setError(null)
    setResult(null)
    try {
      const res = await api.uploadBatch(file, (r) => {
        setProgress(r)
        if (r >= 1) setPhase('processing')
      })
      setResult(res)
      setPhase('done')
    } catch (e) {
      setError(e as ApiError)
      setPhase('idle')
    }
  }

  const busy = phase === 'uploading' || phase === 'processing'
  const ev = result?.evaluation ?? null

  return (
    <div className="space-y-6">
      {modelUnavailable ? <ModelPendingCallout subject="Batch scoring" compact /> : null}

      <Card>
        <CardHeader>
          <CardTitle>Upload a CSV of transactions</CardTitle>
          <CardDescription>
            Each row is scored by the model and stored with source <code className="font-mono">batch</code>.
          </CardDescription>
        </CardHeader>

        <label
          htmlFor="batch-file"
          onDragOver={(e) => {
            e.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={busy ? (e) => e.preventDefault() : onDrop}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
            dragging ? 'border-primary-400 bg-primary-500/8' : 'border-line-strong hover:border-primary-400/60 hover:bg-surface-2/50',
            busy && 'pointer-events-none opacity-60',
          )}
        >
          <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-primary-300 ring-1 ring-line-strong">
            <Upload size={22} aria-hidden="true" />
          </span>
          <span className="text-sm font-medium text-fg">
            Drag & drop a .csv file here, or <span className="text-primary-300 underline">browse</span>
          </span>
          <span className="max-w-lg text-xs text-fg-subtle">
            Up to {MAX_UPLOAD_MB} MB and {formatInteger(MAX_BATCH_ROWS)} rows. Required columns:{' '}
            <code className="font-mono">Time, V1 … V28, Amount</code>. An optional{' '}
            <code className="font-mono">Class</code> column (0/1) enables evaluation metrics.
          </span>
          <input
            ref={inputRef}
            id="batch-file"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={onInput}
            disabled={busy}
          />
        </label>

        <div className="mt-4 space-y-3" aria-live="polite">
          {fileError ? (
            <Alert tone="danger" title="File rejected" onDismiss={() => setFileError(undefined)}>
              {fileError}
            </Alert>
          ) : null}

          {file ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2/70 p-3 ring-1 ring-line ring-inset">
              <FileSpreadsheet size={18} className="text-primary-400" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">{file.name}</p>
                <p className="num text-xs text-fg-subtle">{formatBytes(file.size)}</p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Remove file"
                onClick={() => setFile(null)}
                disabled={busy}
              >
                <X size={16} aria-hidden="true" />
              </Button>
              <Button leftIcon={Upload} onClick={upload} loading={busy} loadingText="Scoring…" disabled={modelUnavailable}>
                Upload & score
              </Button>
            </div>
          ) : null}

          {busy ? (
            <ProgressBar
              value={phase === 'processing' ? 1 : progress}
              size="md"
              label={phase === 'processing' ? 'Upload complete — the model is scoring the rows…' : 'Uploading…'}
              showValue
              valueText={phase === 'processing' ? 'Processing' : pct(progress, 0)}
            />
          ) : null}

          {error ? (
            error.status === 503 ? (
              <ModelPendingCallout subject="Batch scoring" message={error.detail} compact />
            ) : (
              <Alert tone="danger" title={`Upload failed${error.status ? ` (${error.status})` : ''}`} onDismiss={() => setError(null)}>
                {error.detail}
              </Alert>
            )
          ) : null}
        </div>
      </Card>

      {result ? (
        <section aria-labelledby="batch-results" className="space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 id="batch-results" className="text-lg font-semibold tracking-tight text-fg">
                Batch results
              </h3>
              <p className="text-sm text-fg-subtle">
                Batch <code className="font-mono text-fg-muted">{result.batch_id}</code>
              </p>
            </div>
            <Link
              to={`/transactions?search=${encodeURIComponent(result.batch_id)}`}
              className="inline-flex items-center gap-1.5 text-sm text-primary-300 hover:underline"
            >
              <History size={15} aria-hidden="true" /> View this batch in Transaction History
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Rows scored" value={formatInteger(result.total_rows)} icon={ReceiptText} source="live" />
            <StatCard label="Flagged as fraud" value={formatInteger(result.fraud_count)} icon={ShieldAlert} tone="danger" source="live" />
            <StatCard label="Legitimate" value={formatInteger(result.legit_count)} icon={ShieldCheck} tone="success" source="live" />
            <StatCard
              label="Flagged share"
              value={result.total_rows ? pct(result.fraud_count / result.total_rows, 2) : null}
              icon={Percent}
              tone="warning"
              source="live"
            />
          </div>

          {ev ? (
            <Card>
              <CardHeader actions={<SourceTag source="live" />}>
                <CardTitle className="flex items-center gap-1">
                  Evaluation against the uploaded <code className="font-mono">Class</code> column
                  <InfoTip content="Computed by the backend from the true labels in your file. A metric is shown as — when it is undefined (for example no actual frauds in the file)." />
                </CardTitle>
                <CardDescription>
                  Support: {Object.entries(ev.support)
                    .map(([k, v]) => `${k} ${formatInteger(v)}`)
                    .join(' · ')}
                </CardDescription>
              </CardHeader>
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <dl className="grid grid-cols-2 gap-3 self-start">
                  {(
                    [
                      ['Precision', ev.precision],
                      ['Recall', ev.recall],
                      ['F1 score', ev.f1],
                      ['Accuracy', ev.accuracy],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-surface-2/70 p-3 ring-1 ring-line ring-inset">
                      <dt className="text-xs text-fg-subtle">{label}</dt>
                      <dd className="num mt-1 font-mono text-xl font-semibold text-fg">{score(value)}</dd>
                    </div>
                  ))}
                  <p className="col-span-2 text-xs text-fg-subtle">
                    Accuracy is shown only alongside precision and recall: with very few frauds, predicting “legitimate”
                    for everything already scores high accuracy.
                  </p>
                </dl>
                <ConfusionMatrixGrid matrix={ev.confusion_matrix} caption="Rows: true class from the file. Columns: model prediction." />
              </div>
            </Card>
          ) : (
            <Alert tone="info" title="No evaluation">
              The file had no <code className="font-mono">Class</code> column, so predictions cannot be compared with true
              labels.
            </Alert>
          )}

          <Card padding="none">
            <div className="flex flex-wrap items-start justify-between gap-2 p-5 pb-4">
              <div>
                <h4 className="text-base font-semibold tracking-tight text-fg">Scored rows</h4>
                <p className="text-sm text-fg-subtle">
                  {result.items_truncated
                    ? `Showing the first ${formatInteger(result.items.length)} of ${formatInteger(result.total_rows)} rows (file order). All rows are stored in the history.`
                    : `${formatInteger(result.items.length)} rows in file order.`}
                </p>
              </div>
              <SourceTag source="live" />
            </div>
            <div className="px-5 pb-5">
              <PredictionResultsTable
                items={result.items}
                caption={`Predictions for batch ${result.batch_id}`}
                showTruth={!!ev}
                showTime={false}
                pageSize={25}
              />
            </div>
          </Card>
        </section>
      ) : null}
    </div>
  )
}

export default BatchUploadPanel
