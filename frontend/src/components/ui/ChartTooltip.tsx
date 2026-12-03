import type { ReactNode } from 'react'

interface TooltipEntry {
  name?: ReactNode
  value?: unknown
  color?: string
  fill?: string
  stroke?: string
  dataKey?: unknown
  payload?: unknown
}

export interface ChartTooltipProps {
  /** Injected by Recharts. */
  active?: boolean
  /** Injected by Recharts. */
  payload?: ReadonlyArray<TooltipEntry>
  /** Injected by Recharts. */
  label?: ReactNode
  /** Format each value (e.g. formatPercent). */
  valueFormatter?: (value: number, name: string) => ReactNode
  /** Format the header label (e.g. hour -> "14:00"). */
  labelFormatter?: (label: ReactNode) => ReactNode
  /** Optional footer, e.g. a total. */
  footer?: (payload: ReadonlyArray<TooltipEntry>) => ReactNode
}

/**
 * Styled Recharts tooltip. Pass as an element so Recharts injects active/payload/label:
 *   <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={formatInteger} />} />
 * Values use text tokens; the colour swatch carries series identity (never coloured text).
 */
export function ChartTooltip({ active, payload, label, valueFormatter, labelFormatter, footer }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="min-w-36 rounded-lg border border-line-strong bg-surface-2/95 px-3 py-2.5 text-xs shadow-pop backdrop-blur">
      {label !== undefined && label !== '' ? (
        <p className="mb-1.5 font-medium text-fg-muted">{labelFormatter ? labelFormatter(label) : label}</p>
      ) : null}
      <ul className="space-y-1">
        {payload.map((entry, i) => {
          const raw = entry.value
          const num = typeof raw === 'number' ? raw : Number(raw)
          const name = String(entry.name ?? entry.dataKey ?? '')
          return (
            <li key={`${name}-${i}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-fg-muted">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: entry.color ?? entry.fill ?? entry.stroke }}
                  aria-hidden="true"
                />
                {entry.name ?? name}
              </span>
              <span className="num font-mono font-medium text-fg">
                {valueFormatter && Number.isFinite(num) ? valueFormatter(num, name) : String(raw ?? '—')}
              </span>
            </li>
          )
        })}
      </ul>
      {footer ? <div className="mt-2 border-t border-line pt-2 text-fg-muted">{footer(payload)}</div> : null}
    </div>
  )
}
