/**
 * Recharts theme for FraudShield. Spread these props so every chart looks the same:
 *
 *   <CartesianGrid {...gridProps} />
 *   <XAxis dataKey="hour" {...axisProps} />
 *   <YAxis {...axisProps} tickFormatter={formatCompact} />
 *   <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={formatPercent} />} />
 *   <Legend {...legendProps} />
 *   <Bar dataKey="fraud" fill={classColors.fraud} {...barProps} />
 *
 * Chart chrome (grid, axes, text) uses CSS variables and follows the light/dark theme. Series colours
 * are fixed hex values chosen to keep ≥3:1 contrast on both white (#FFFFFF) and navy (#0B1124) cards,
 * with protan/deutan separation of adjacent slots.
 */
import type { CSSProperties } from 'react'
import type { RiskLevel } from './semantic'

/** Categorical series colours — FIXED ORDER, never cycled. Max 5 series per chart. */
export const seriesColors = ['#3b8beb', '#c8742a', '#b565c6', '#1fa38a', '#b08f1c'] as const

/**
 * Stable colour per ML model: colour follows the entity, never its rank or the current sort.
 * Build the map ONCE from `metrics.models` in the order the API returns them (training order),
 * then look colours up by `model.key` in every chart, table swatch and legend:
 *
 *   const colors = buildModelColorMap(perf.models.map((m) => m.key))
 *   <Bar dataKey={m.key} fill={colors[m.key]} />
 */
export function buildModelColorMap(modelKeys: readonly string[]): Record<string, string> {
  const map: Record<string, string> = {}
  modelKeys.forEach((key, i) => {
    // More than 5 models: reuse is not allowed — fold extras into small multiples instead.
    map[key] = seriesColors[Math.min(i, seriesColors.length - 1)]
  })
  return map
}

/**
 * Fraud vs legitimate *in charts*. Legitimate is teal-green (#19A08A), not the brighter UI green,
 * because the pair must stay separable for red/green colour-blind readers (validated ΔE 9.5 deutan).
 * Fraud series always sits on top / is listed second so it is never visually dominated.
 */
export const classColors = {
  legit: '#19a08a',
  fraud: '#e5484d',
} as const

/** Risk-level fills for charts (darker than text tokens so bars sit calmly on navy). */
export const riskColors: Record<RiskLevel, string> = {
  LOW: '#19a08a',
  MEDIUM: '#b98a12',
  HIGH: '#dc6a2c',
  CRITICAL: '#e5484d',
}

/**
 * Single-hue ramp for heatmaps/magnitude, index 0 = lowest value. Theme-aware CSS variables (src/index.css):
 * light theme runs pale -> deep blue, dark theme dim -> bright. In BOTH themes indices ≥ 4 need
 * `text-canvas` and lower indices `text-fg`, so callers never branch on the theme.
 */
export const sequentialBlue = [
  'var(--seq-0)',
  'var(--seq-1)',
  'var(--seq-2)',
  'var(--seq-3)',
  'var(--seq-4)',
  'var(--seq-5)',
] as const

/**
 * Chrome colours (grid, axes, text, surfaces) as CSS variables, so every chart follows the active
 * light/dark theme without re-rendering. SVG presentation attributes and inline styles both accept var().
 */
export const chartTokens = {
  surface: 'var(--color-surface)',
  surfaceRaised: 'var(--color-surface-2)',
  grid: 'var(--color-line)',
  axis: 'var(--color-line-strong)',
  text: 'var(--color-fg)',
  textMuted: 'var(--color-fg-muted)',
  textSubtle: 'var(--color-fg-subtle)',
  primary: 'var(--color-primary-400)',
  threshold: 'var(--color-fg)',
  fontFamily: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  monoFamily: "'JetBrains Mono', ui-monospace, monospace",
} as const

const tick = { fill: chartTokens.textSubtle, fontSize: 11, fontFamily: chartTokens.fontFamily }

/** Spread on <XAxis>/<YAxis>. */
export const axisProps = {
  tick,
  tickLine: false,
  axisLine: { stroke: chartTokens.axis },
  tickMargin: 8,
  minTickGap: 12,
} as const

/** Y axis without the axis line (recommended for value axes). */
export const valueAxisProps = { ...axisProps, axisLine: false, width: 48 } as const

/** Spread on <CartesianGrid>. Horizontal-only, recessive. */
export const gridProps = {
  stroke: chartTokens.grid,
  strokeDasharray: '3 4',
  vertical: false,
} as const

/** Spread on <Tooltip>; combine with `content={<ChartTooltip />}` for the styled card. */
export const tooltipProps = {
  cursor: { fill: 'rgba(63, 106, 216, 0.08)', stroke: 'rgba(63, 106, 216, 0.35)', strokeWidth: 1 },
  wrapperStyle: { outline: 'none', zIndex: 20 } as CSSProperties,
  contentStyle: {
    background: chartTokens.surfaceRaised,
    border: `1px solid ${chartTokens.axis}`,
    borderRadius: 10,
    color: chartTokens.text,
    fontSize: 12,
    boxShadow: 'var(--shadow-pop)',
  } as CSSProperties,
  labelStyle: { color: chartTokens.textMuted, marginBottom: 4 } as CSSProperties,
  itemStyle: { color: chartTokens.text, padding: 0 } as CSSProperties,
  animationDuration: 150,
} as const

/** Line-chart cursor (crosshair) instead of the bar-band highlight. */
export const lineTooltipCursor = { stroke: chartTokens.textSubtle, strokeWidth: 1, strokeDasharray: '3 3' } as const

/** Spread on <Legend>. */
export const legendProps = {
  iconType: 'circle' as const,
  iconSize: 8,
  wrapperStyle: { fontSize: 12, color: chartTokens.textMuted, paddingTop: 8 } as CSSProperties,
}

/** Spread on <Bar>: rounded data end, thin bars. Use radius [0,4,4,0] for horizontal bars. */
export const barProps = {
  radius: [4, 4, 0, 0] as [number, number, number, number],
  maxBarSize: 36,
}

/** Spread on <Line>: 2px, no dots until hover. */
export const lineProps = {
  type: 'monotone' as const,
  strokeWidth: 2,
  dot: false,
  activeDot: { r: 5, strokeWidth: 2, stroke: chartTokens.surface },
}

/** Spread on <Area> (pair with a vertical gradient fill: see docs/design-system.md). */
export const areaProps = {
  type: 'monotone' as const,
  strokeWidth: 2,
  fillOpacity: 1,
  activeDot: { r: 4, strokeWidth: 2, stroke: chartTokens.surface },
}

/** Dashed vertical/horizontal marker for the decision threshold (<ReferenceLine {...thresholdLineProps} x={t} />). */
export const thresholdLineProps = {
  stroke: chartTokens.threshold,
  strokeDasharray: '4 4',
  strokeWidth: 1.5,
  ifOverflow: 'extendDomain' as const,
}

/** Default chart margins (leave room for axis labels without wasting space). */
export const chartMargin = { top: 8, right: 12, bottom: 0, left: 0 }

/* ── Number formatters for ticks / tooltips ───────────────────────── */

const compactFmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const intFmt = new Intl.NumberFormat('en')

export const formatCompact = (v: number | string) => compactFmt.format(Number(v))
export const formatInteger = (v: number | string) => intFmt.format(Number(v))
/** 0.9734 -> "97.3%" (input is a 0..1 ratio). */
export const formatPercent = (v: number | string, digits = 1) => `${(Number(v) * 100).toFixed(digits)}%`
/** Metric scores 0..1 -> "0.973". */
export const formatScore = (v: number | string, digits = 3) => Number(v).toFixed(digits)
/**
 * Transaction amount as a plain number with 2 decimals ("1,234.50"). The dataset does not state the
 * currency, so no currency symbol is shown (same output as `lib/format.formatMoney`).
 */
const amountFmt = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatAmount = (v: number | string) => amountFmt.format(Number(v))
