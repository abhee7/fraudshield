import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/services/api'
import type { ApiError, HealthResponse } from '@/types/api'

export interface HealthState {
  health: HealthResponse | null
  /** `null` until the first check finishes. */
  online: boolean | null
  /** `null` while unknown. */
  modelLoaded: boolean | null
  error: ApiError | null
  refresh: () => void
}

/** Polls GET /api/health (default every 30 s, and when the tab becomes visible again). */
export function useHealth(intervalMs = 30_000): HealthState {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [online, setOnline] = useState<boolean | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  const check = useCallback(() => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    api
      .health({ signal: controller.signal })
      .then((h) => {
        setHealth(h)
        setOnline(true)
        setError(null)
      })
      .catch((e: ApiError) => {
        if (controller.signal.aborted) return
        setError(e)
        setOnline(false)
        setHealth(null)
      })
  }, [])

  useEffect(() => {
    check()
    const id = window.setInterval(check, intervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      inFlight.current?.abort()
    }
  }, [check, intervalMs])

  return {
    health,
    online,
    modelLoaded: health ? health.model_loaded : online === false ? false : null,
    error,
    refresh: check,
  }
}
