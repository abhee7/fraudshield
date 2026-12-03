import { createContext, useContext } from 'react'
import type { HealthState } from './useHealth'

/** Provided once in App.tsx from `useHealth()`; read by pages via `useHealthStatus()`. */
export const HealthContext = createContext<HealthState | null>(null)

const FALLBACK: HealthState = { health: null, online: null, modelLoaded: null, error: null, refresh: () => {} }

export function useHealthStatus(): HealthState {
  return useContext(HealthContext) ?? FALLBACK
}
