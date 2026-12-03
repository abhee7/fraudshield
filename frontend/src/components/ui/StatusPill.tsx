import { cn } from './cn'

export interface StatusPillProps {
  /** Backend reachable (`GET /api/health` succeeded). `null`/`undefined` = not checked yet. */
  online?: boolean | null
  /** `health.model_loaded`. */
  modelLoaded?: boolean | null
  /** `health.model_name`, shown when loaded. */
  modelName?: string | null
  /** Hide the text on very small screens (dot stays, label remains for screen readers). */
  compact?: boolean
  className?: string
}

type State = 'unknown' | 'offline' | 'no-model' | 'ready'

const STATE: Record<State, { dot: string; ring: string; text: string; label: string }> = {
  unknown: { dot: 'bg-fg-subtle', ring: 'ring-line-strong', text: 'text-fg-muted', label: 'Checking backend…' },
  offline: { dot: 'bg-danger-400', ring: 'ring-danger-400/40', text: 'text-danger-300', label: 'Backend offline' },
  'no-model': { dot: 'bg-warning-400', ring: 'ring-warning-400/40', text: 'text-warning-300', label: 'Model not loaded' },
  ready: { dot: 'bg-success-400', ring: 'ring-success-400/35', text: 'text-success-300', label: 'Model ready' },
}

/** Backend/model status indicator for the app header. Purely presentational — wire it to /api/health. */
export function StatusPill({ online, modelLoaded, modelName, compact = false, className }: StatusPillProps) {
  const state: State =
    online === null || online === undefined ? 'unknown' : !online ? 'offline' : modelLoaded ? 'ready' : 'no-model'
  const s = STATE[state]
  const label = state === 'ready' && modelName ? `${modelName} ready` : s.label
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-full bg-surface-2/80 px-3 text-xs font-medium ring-1 ring-inset',
        s.ring,
        s.text,
        className,
      )}
    >
      <span className="relative inline-flex size-2" aria-hidden="true">
        {state === 'ready' || state === 'offline' ? (
          <span className={cn('absolute inset-0 rounded-full opacity-0 animate-pulse-ring', s.text)} />
        ) : null}
        <span className={cn('relative size-2 rounded-full', s.dot, state === 'unknown' && 'animate-pulse-dot')} />
      </span>
      <span className={cn(compact && 'sr-only sm:not-sr-only')}>{label}</span>
    </span>
  )
}
