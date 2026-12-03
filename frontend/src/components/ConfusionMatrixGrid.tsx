import { cn, sequentialBlue } from '@/components/ui'
import { int, pct } from '@/lib/format'
import type { ConfusionMatrix } from '@/types/api'

export interface ConfusionMatrixGridProps {
  matrix: ConfusionMatrix
  /** Smaller cells for small multiples. */
  compact?: boolean
  className?: string
  caption?: string
}

interface CellSpec {
  key: keyof ConfusionMatrix
  name: string
  rateLabel: string
  rate: number | null
  correct: boolean
}

/**
 * 2×2 confusion matrix (rows = actual class, columns = predicted class). Cell intensity is the
 * row-normalised rate (sequentialBlue); every cell prints its count and rate as text.
 */
export function ConfusionMatrixGrid({ matrix, compact = false, className, caption }: ConfusionMatrixGridProps) {
  const { tn, fp, fn, tp } = matrix
  const actualLegit = tn + fp
  const actualFraud = fn + tp
  const rate = (n: number, d: number) => (d > 0 ? n / d : null)

  const rows: { label: string; cells: CellSpec[] }[] = [
    {
      label: 'Actual legitimate',
      cells: [
        { key: 'tn', name: 'True negative', rateLabel: 'specificity', rate: rate(tn, actualLegit), correct: true },
        { key: 'fp', name: 'False positive', rateLabel: 'false-positive rate', rate: rate(fp, actualLegit), correct: false },
      ],
    },
    {
      label: 'Actual fraud',
      cells: [
        { key: 'fn', name: 'False negative', rateLabel: 'missed frauds', rate: rate(fn, actualFraud), correct: false },
        { key: 'tp', name: 'True positive', rateLabel: 'recall', rate: rate(tp, actualFraud), correct: true },
      ],
    },
  ]

  const shade = (r: number | null) => {
    if (r === null) return { bg: 'transparent', dark: false }
    const idx = Math.min(sequentialBlue.length - 1, Math.floor(r * sequentialBlue.length))
    return { bg: sequentialBlue[idx], dark: idx >= 4 }
  }

  return (
    <figure className={cn('w-full', className)}>
      <div
        role="table"
        aria-label={caption ?? 'Confusion matrix'}
        className={cn('grid grid-cols-[auto_1fr_1fr] gap-1.5', compact ? 'text-xs' : 'text-sm')}
      >
        <div role="row" className="contents">
          {/* The header cell must stay in the grid flow (an `sr-only` cell is position:absolute and
              shifted every following cell one column to the left); only its text is visually hidden. */}
          <span role="columnheader">
            <span className="sr-only">Actual class</span>
          </span>
          {['Predicted legitimate', 'Predicted fraud'].map((h) => (
            <span
              key={h}
              role="columnheader"
              className="px-1 pb-1 text-center text-[11px] font-medium tracking-wider text-fg-subtle uppercase"
            >
              {compact ? h.replace('Predicted ', 'Pred. ') : h}
            </span>
          ))}
        </div>
        {rows.map((row) => (
          <div role="row" key={row.label} className="contents">
            <span
              role="rowheader"
              className="flex items-center justify-end pr-2 text-right text-[11px] font-medium tracking-wider text-fg-subtle uppercase [writing-mode:horizontal-tb]"
            >
              {compact ? row.label.replace('Actual ', 'Act. ') : row.label}
            </span>
            {row.cells.map((c) => {
              const s = shade(c.rate)
              return (
                <div
                  role="cell"
                  key={c.key}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-lg text-center ring-1 ring-inset',
                    compact ? 'min-h-16 gap-0.5 p-2' : 'min-h-24 gap-1 p-3',
                    c.correct ? 'ring-line-strong' : 'ring-danger-400/30',
                  )}
                  style={{ background: s.bg }}
                  title={`${c.name}: ${int(matrix[c.key])}${c.rate !== null ? ` (${pct(c.rate, 2)} ${c.rateLabel})` : ''}`}
                >
                  <span className={cn('font-mono text-[10px] tracking-wider uppercase', s.dark ? 'text-canvas/80' : 'text-fg-muted')}>
                    {c.key.toUpperCase()} · {c.name}
                  </span>
                  <span className={cn('num font-semibold', compact ? 'text-lg' : 'text-2xl', s.dark ? 'text-canvas' : 'text-fg')}>
                    {int(matrix[c.key])}
                  </span>
                  <span className={cn('num text-[11px]', s.dark ? 'text-canvas/80' : 'text-fg-subtle')}>
                    {c.rate !== null ? `${pct(c.rate, 2)} ${c.rateLabel}` : '—'}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {caption ? <figcaption className="mt-2 text-xs text-fg-subtle">{caption}</figcaption> : null}
    </figure>
  )
}

export default ConfusionMatrixGrid
