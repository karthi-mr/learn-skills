import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const KEY = 'skillforge_theme'          // 'system' | 'light' | 'dark'
const ThemeContext = createContext(null)
const media = () => window.matchMedia('(prefers-color-scheme: light)')

function readPref() {
  try { return localStorage.getItem(KEY) || 'system' } catch { return 'system' }
}

export function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref
  return media().matches ? 'light' : 'dark'
}

function apply(pref) {
  const root = document.documentElement
  root.dataset.theme = resolveTheme(pref)
  root.dataset.themePref = pref
}

export function ThemeProvider({ children }) {
  const [pref, setPref] = useState(readPref)

  useEffect(() => {
    apply(pref)
    if (pref !== 'system') return
    const mq = media()
    const onChange = () => apply('system')       // follow the OS while in "system" mode
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])

  const choose = useCallback((next) => {
    try { localStorage.setItem(KEY, next) } catch { /* private mode: still apply for this session */ }
    setPref(next)
  }, [])

  return <ThemeContext.Provider value={{ pref, theme: resolveTheme(pref), setTheme: choose }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
