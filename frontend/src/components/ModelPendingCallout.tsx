import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Alert, Button } from '@/components/ui'

export interface ModelPendingCalloutProps {
  /** What is missing on this page, e.g. "Dataset statistics and model metrics". */
  subject?: ReactNode
  /** API `detail` / `message`, shown verbatim when present. */
  message?: string | null
  /** Re-check (e.g. refetch the page data / health). */
  onRecheck?: () => void
  rechecking?: boolean
  compact?: boolean
  className?: string
}

function Cmd({ children }: { children: ReactNode }) {
  return (
    <code className="block overflow-x-auto rounded-md bg-canvas/70 px-3 py-2 font-mono text-[12.5px] whitespace-pre text-fg ring-1 ring-line ring-inset">
      {children}
    </code>
  )
}

/**
 * Shown wherever the trained model / artifacts are missing (503s, `dataset: null`, `model: null`,
 * `available: false`). Gives the exact steps instead of rendering empty charts.
 */
export function ModelPendingCallout({
  subject = 'This section',
  message,
  onRecheck,
  rechecking,
  compact = false,
  className,
}: ModelPendingCalloutProps) {
  return (
    <Alert
      tone="warning"
      title="Model training pending"
      className={className}
      actions={
        onRecheck ? (
          <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={onRecheck} loading={rechecking}>
            Check again
          </Button>
        ) : undefined
      }
    >
      <p>
        <span className="text-fg">{subject}</span> — waiting for the trained model artifacts, which have not been
        generated yet.
        {message ? (
          <>
            {' '}
            Server says: <span className="text-fg">“{message}”</span>
          </>
        ) : null}
      </p>
      {compact ? (
        <p className="mt-1">
          Download <code className="font-mono text-fg">creditcard.csv</code> and run{' '}
          <code className="font-mono text-fg">python -m ml.train</code> in <code className="font-mono text-fg">backend/</code>.
        </p>
      ) : (
        <ol className="mt-3 list-decimal space-y-3 pl-5 marker:text-fg-subtle">
          <li>
            Download <code className="font-mono text-fg">creditcard.csv</code> from Kaggle (
            <a href="https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud" target="_blank" rel="noreferrer noopener">
              mlg-ulb/creditcardfraud
            </a>
            ) and save it as:
            <Cmd>backend/data/raw/creditcard.csv</Cmd>
          </li>
          <li>
            Train the models from the <code className="font-mono text-fg">backend/</code> folder:
            <Cmd>{'cd backend\n.venv\\Scripts\\python -m ml.train'}</Cmd>
          </li>
          <li>The running API picks up the new artifacts automatically — then refresh this page.</li>
        </ol>
      )}
    </Alert>
  )
}

export default ModelPendingCallout
