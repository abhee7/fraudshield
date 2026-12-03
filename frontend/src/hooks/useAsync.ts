import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { normalizeError } from '@/services/api'
import type { ApiError } from '@/types/api'

export interface AsyncState<T> {
  /** Last successful result (kept while a refetch is in flight). */
  data: T | undefined
  error: ApiError | null
  /** A request is in flight. */
  loading: boolean
  /** In flight and nothing to show yet. */
  initialLoading: boolean
  /** Re-run the fetcher with the current dependencies. */
  refetch: () => void
  /** Replace data locally (e.g. after a mutation returned the new record). */
  setData: (updater: T | ((prev: T | undefined) => T)) => void
}

/**
 * Run an async fetcher whenever `deps` change; aborts the previous request.
 * `deps` should be primitives (they are also serialised to track which request is current).
 *
 *   const stats = useAsync((signal) => api.dashboardStats({ signal }), [])
 */
export function useAsync<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  options: { enabled?: boolean } = {},
): AsyncState<T> {
  const { enabled = true } = options
  const [data, setDataState] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiError | null>(null)
  const [tick, setTick] = useState(0)
  // Key of the request that last settled; loading = current key not settled yet.
  const [settledKey, setSettledKey] = useState<string | null>(null)
  const key = JSON.stringify([...deps, tick])

  const fetcherRef = useRef(fetcher)
  useEffect(() => {
    fetcherRef.current = fetcher
  })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let active = true
    fetcherRef
      .current(controller.signal)
      .then((result) => {
        if (!active) return
        setDataState(result)
        setError(null)
        setSettledKey(key)
      })
      .catch((e: unknown) => {
        if (!active) return
        const err = normalizeError(e)
        if (err.detail === 'Request cancelled') return
        setError(err)
        setSettledKey(key)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [key, enabled])

  const refetch = useCallback(() => setTick((t) => t + 1), [])
  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setDataState((prev) => (typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev) : updater))
  }, [])

  const loading = enabled && settledKey !== key
  return { data, error, loading, initialLoading: loading && data === undefined, refetch, setData }
}

/** Debounce a fast-changing value (e.g. a search box). */
export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(id)
  }, [value, delay])
  return debounced
}
