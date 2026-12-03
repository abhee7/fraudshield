/** Model input contract (docs/architecture.md §3) and client-side validation mirroring the backend. */

export const V_COLUMNS: readonly string[] = Array.from({ length: 28 }, (_, i) => `V${i + 1}`)

/** Order used everywhere: Time, V1..V28, Amount. */
export const FEATURE_COLUMNS: readonly string[] = ['Time', ...V_COLUMNS, 'Amount']

/** |V*| bound enforced by the backend (app/schemas/prediction.py V_LIMIT). */
export const V_LIMIT = 1000

/** Same pattern as the backend's optional `reference` field. */
export const REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

export type FeatureInputs = Record<string, string>

export function emptyFeatureInputs(): FeatureInputs {
  return Object.fromEntries(FEATURE_COLUMNS.map((c) => [c, '']))
}

export function featuresToInputs(features: Record<string, number>): FeatureInputs {
  return Object.fromEntries(FEATURE_COLUMNS.map((c) => [c, features[c] === undefined ? '' : String(features[c])]))
}

/** Validate one value; returns an error message or undefined. */
export function validateFeature(name: string, raw: string): string | undefined {
  const text = raw.trim()
  if (text === '') return 'Required'
  // Number('') / Number(' ') are 0 and Number('0x1') parses hex; require a plain decimal literal.
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)) return 'Enter a number'
  const v = Number(text)
  if (!Number.isFinite(v)) return 'Must be a finite number'
  if ((name === 'Amount' || name === 'Time') && v < 0) return 'Must be ≥ 0'
  if (name.startsWith('V') && Math.abs(v) > V_LIMIT) return `Max ±${V_LIMIT}`
  return undefined
}

export function validateAll(inputs: FeatureInputs): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const c of FEATURE_COLUMNS) {
    const e = validateFeature(c, inputs[c] ?? '')
    if (e) errors[c] = e
  }
  return errors
}

export function inputsToFeatures(inputs: FeatureInputs): Record<string, number> {
  return Object.fromEntries(FEATURE_COLUMNS.map((c) => [c, Number(inputs[c].trim())]))
}

/** Maximum upload size / rows (backend defaults MAX_UPLOAD_MB / MAX_BATCH_ROWS). */
export const MAX_UPLOAD_MB = 10
export const MAX_BATCH_ROWS = 10_000
