import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { applyDocumentTheme } from './apply-theme'
import { readThemePreference, writeThemePreference } from './storage'
import {
  DEFAULT_THEME_PREFERENCE,
  readSystemPrefersDark,
  resolveEffectiveTheme,
  type EffectiveTheme,
  type ThemePreference,
} from './tokens'

type ThemeContextValue = {
  preference: ThemePreference
  effective: EffectiveTheme
  setPreference: (next: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({
  userId,
  children,
}: {
  userId?: string | null
  children: ReactNode
}) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readThemePreference(userId)
  )
  const [systemDark, setSystemDark] = useState(() => readSystemPrefersDark())

  // When auth user changes, load that user's preference (default light if none).
  useEffect(() => {
    const next = readThemePreference(userId)
    setPreferenceState(next)
    applyDocumentTheme(next, readSystemPrefersDark())
  }, [userId])

  useEffect(() => {
    applyDocumentTheme(preference, systemDark)
    writeThemePreference(preference, userId)
  }, [preference, systemDark, userId])

  useEffect(() => {
    if (preference !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [preference])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    applyDocumentTheme(next, readSystemPrefersDark())
    setSystemDark(readSystemPrefersDark())
  }, [])

  const effective = useMemo(
    () => resolveEffectiveTheme(preference, systemDark),
    [preference, systemDark]
  )

  const value = useMemo(
    () => ({ preference, effective, setPreference }),
    [preference, effective, setPreference]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    return {
      preference: DEFAULT_THEME_PREFERENCE,
      effective: 'light',
      setPreference: () => {},
    }
  }
  return ctx
}
