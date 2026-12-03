/**
 * Display formatters on top of the kit's chartTheme formatters.
 * Units: API percentages (0–100) go through `formatPct100`; ratios (0–1) through `formatPercent`.
 */
import { formatInteger, formatPercent, formatScore } from '@/components/ui'

const dateTimeFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const dateTimeSecFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
const shortDayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const amountFmt = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const featureFmt = new Intl.NumberFormat('en', { maximumFractionDigits: 6 })

const DASH = '—'

/** UTC ISO timestamp (with Z) -> local date + time. */
export function formatDateTime(iso: string | null | undefined, withSeconds = false): string {
  if (!iso) return DASH
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return (withSeconds ? dateTimeSecFmt : dateTimeFmt).format(d)
}

/** "YYYY-MM-DD" (a calendar day, not an instant) -> "Dec 1". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return shortDayFmt.format(new Date(y, m - 1, d))
}

/**
 * Transaction amount. The ULB dataset does not state the currency (the cardholders were
 * European), so amounts are shown as plain numbers rather than with a currency symbol.
 */
export function formatMoney(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return amountFmt.format(v)
}

/** API percentage in 0–100 -> "0.17%". */
export function formatPct100(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return formatPercent(v / 100, digits)
}

/** Ratio 0–1 -> "97.3%" (null-safe). */
export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return formatPercent(v, digits)
}

/** Metric score 0–1 -> "0.973" (null-safe). */
export function score(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return formatScore(v, digits)
}

export function int(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return formatInteger(v)
}

export function formatFeature(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  return featureFmt.format(v)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatSeconds(s: number | null | undefined): string {
  if (s === null || s === undefined || !Number.isFinite(s)) return DASH
  if (s < 60) return `${s.toFixed(s < 10 ? 2 : 1)} s`
  const m = Math.floor(s / 60)
  return `${m} min ${Math.round(s - m * 60)} s`
}

/** Identifiers that are acronyms and must not be sentence-cased ("smote" -> "SMOTE", not "Smote"). */
const ACRONYMS: Record<string, string> = { smote: 'SMOTE' }

/** "class_weight" -> "Class weight". */
export function humanize(v: string | null | undefined): string {
  if (!v) return DASH
  if (ACRONYMS[v.toLowerCase()]) return ACRONYMS[v.toLowerCase()]
  const s = v.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Seconds since the first dataset transaction -> "1 d 02:13:20". */
export function formatElapsed(seconds: number): string {
  if (!Number.isFinite(seconds)) return DASH
  const total = Math.max(0, Math.floor(seconds))
  const d = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const hh = String(h).padStart(2, '0')
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return `${d ? `${d} d ` : ''}${hh}:${mm}:${ss}`
}

/** Today as YYYY-MM-DD in local time (for date inputs). */
export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
