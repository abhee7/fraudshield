/**
 * Typed client for the FraudShield REST API (docs/architecture.md §7).
 * Every function rejects with a normalised `ApiError` whose `detail` is safe to show in the UI.
 */
import axios, { AxiosError } from 'axios'
import type {
  AnalyticsResponse,
  ApiError,
  ApiValidationIssue,
  BatchResult,
  DashboardStats,
  FeedbackRequest,
  HealthResponse,
  PerformanceResponse,
  PredictionResult,
  PredictRequest,
  SampleTransaction,
  SimulateRequest,
  TransactionOut,
  TransactionPage,
  TransactionQuery,
} from '@/types/api'

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '/api'

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: { Accept: 'application/json' },
})

const STATUS_FALLBACK: Record<number, string> = {
  400: 'The request was rejected by the server.',
  401: 'Not authorised.',
  403: 'This action is not allowed.',
  404: 'Not found.',
  409: 'Conflict with an existing record.',
  413: 'The upload is too large.',
  415: 'Unsupported file type.',
  422: 'Some values are invalid.',
  500: 'Internal server error.',
  502: 'The FraudShield API is not reachable (bad gateway). Is the backend running on port 8000?',
  503: 'The service is temporarily unavailable.',
  504: 'The FraudShield API did not respond in time.',
}

export function isApiError(value: unknown): value is ApiError {
  return typeof value === 'object' && value !== null && 'detail' in value && 'status' in value
}

/** Convert anything thrown by axios (or elsewhere) into an `ApiError`. */
export function normalizeError(error: unknown): ApiError {
  if (isApiError(error)) return error
  if (axios.isCancel(error)) return { status: 0, detail: 'Request cancelled' }
  if (error instanceof AxiosError) {
    const res = error.response
    if (!res) {
      const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
      return {
        status: 0,
        detail: timedOut
          ? 'The FraudShield API did not respond in time.'
          : 'Cannot reach the FraudShield API. Make sure the backend is running (uvicorn on port 8000).',
      }
    }
    const data = res.data as { detail?: unknown; errors?: unknown } | string | undefined
    let detail: string | undefined
    let errors: ApiValidationIssue[] | undefined
    if (data && typeof data === 'object') {
      if (typeof data.detail === 'string') detail = data.detail
      else if (Array.isArray(data.detail)) {
        // FastAPI default 422 format (should not happen: the backend normalises it, but be safe).
        detail = data.detail
          .map((d: { msg?: string; loc?: unknown[] }) => `${(d.loc ?? []).join('.')}: ${d.msg ?? 'invalid'}`)
          .join('; ')
      }
      if (Array.isArray(data.errors)) errors = data.errors as ApiValidationIssue[]
    }
    return {
      status: res.status,
      detail: detail ?? STATUS_FALLBACK[res.status] ?? `Request failed with status ${res.status}`,
      errors,
    }
  }
  if (error instanceof Error) return { status: 0, detail: error.message }
  return { status: 0, detail: 'Unexpected error' }
}

async function call<T>(promise: Promise<{ data: T }>): Promise<T> {
  try {
    const res = await promise
    return res.data
  } catch (e) {
    throw normalizeError(e)
  }
}

/** Drop undefined / empty-string query params so the URL stays clean. */
function cleanParams<T extends object>(params: T): Partial<T> {
  const out: Partial<T> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') (out as Record<string, unknown>)[k] = v
  }
  return out
}

type Opts = { signal?: AbortSignal }

/* ───────────────────────── Endpoints ───────────────────────── */

export const api = {
  health: (o?: Opts) => call(http.get<HealthResponse>('/health', { signal: o?.signal, timeout: 8_000 })),

  dashboardStats: (o?: Opts) => call(http.get<DashboardStats>('/dashboard/stats', { signal: o?.signal })),

  analytics: (days = 30, o?: Opts) =>
    call(http.get<AnalyticsResponse>('/analytics', { params: { days }, signal: o?.signal })),

  modelPerformance: (o?: Opts) =>
    call(http.get<PerformanceResponse>('/models/performance', { signal: o?.signal })),

  predict: (body: PredictRequest) => call(http.post<PredictionResult>('/predict', body)),

  samples: (label: 0 | 1, limit = 10, o?: Opts) =>
    call(http.get<SampleTransaction[]>('/samples', { params: { label, limit }, signal: o?.signal })),

  simulate: (body: SimulateRequest) => call(http.post<PredictionResult[]>('/simulate', body, { timeout: 60_000 })),

  transactions: (query: TransactionQuery, o?: Opts) =>
    call(http.get<TransactionPage>('/transactions', { params: cleanParams(query), signal: o?.signal })),

  transaction: (id: number, o?: Opts) => call(http.get<TransactionOut>(`/transactions/${id}`, { signal: o?.signal })),

  uploadBatch: (file: File, onProgress?: (ratio: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    return call(
      http.post<BatchResult>('/transactions/batch', form, {
        timeout: 180_000,
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.min(1, e.loaded / e.total))
        },
      }),
    )
  },

  feedback: (id: number, body: FeedbackRequest, reviewToken: string) =>
    call(
      http.post<TransactionOut>(`/transactions/${id}/feedback`, body, {
        headers: { 'X-Review-Token': reviewToken },
      }),
    ),
}

export default api
