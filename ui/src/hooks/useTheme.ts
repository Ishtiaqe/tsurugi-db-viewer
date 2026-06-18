import { createContext, useContext, useEffect, useState } from 'react'

export type ThemeMode = 'dark' | 'light' | 'system'
const THEME_KEY = 'tsurugi_theme'

function systemIsDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
}

export function useThemeSetup() {
  const [mode, setMode] = useState<ThemeMode>(
    () => (localStorage.getItem(THEME_KEY) as ThemeMode | null) ?? 'system'
  )

  const isDark = mode === 'system' ? systemIsDark() : mode === 'dark'

  // index.html inline script applied the initial class synchronously.
  // This effect only needs to re-apply when the user changes preference.
  useEffect(() => {
    applyTheme(isDark)
  }, [isDark])

  // Track system preference changes when mode is 'system'
  useEffect(() => {
    if (mode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => applyTheme(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [mode])

  const setTheme = (m: ThemeMode) => {
    setMode(m)
    localStorage.setItem(THEME_KEY, m)
  }

  return { mode, isDark, setTheme }
}

export interface ThemeCtx {
  isDark: boolean
  mode: ThemeMode
  setTheme: (m: ThemeMode) => void
}

export const ThemeContext = createContext<ThemeCtx>({
  isDark: true,
  mode: 'system',
  setTheme: () => {},
})

export function useTheme() {
  return useContext(ThemeContext)
}
