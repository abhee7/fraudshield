import { useCallback, useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

/** localStorage key; index.html reads the same key before first paint to avoid a theme flash. */
export const THEME_STORAGE_KEY = 'fraudshield-theme'

function readInitialTheme(): Theme {
  const attr = document.documentElement.dataset.theme
  if (attr === 'dark' || attr === 'light') return attr
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

/**
 * Light (default, ArchitectUI-style) / dark-navy theme switch. The theme lives on
 * `<html data-theme="…">`; every colour is a CSS variable (src/index.css), so switching needs no re-render
 * of charts or components.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readInitialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      /* storage unavailable (private mode) — theme still applies for this session */
    }
  }, [theme])

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])

  return { theme, setTheme, toggleTheme }
}
