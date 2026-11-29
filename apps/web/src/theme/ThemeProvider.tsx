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

  // When auth user changes, load that user's preference (default light if none).
  useEffect(() => {
    const next = readThemePreference(userId)
    setPreferenceState(next)
    applyDocumentTheme(next)
  }, [userId])

  useEffect(() => {
    applyDocumentTheme(preference)
    writeThemePreference(preference, userId)
  }, [preference, userId])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    applyDocumentTheme(next)
  }, [])

  const effective = useMemo(
    () => resolveEffectiveTheme(preference),
    [preference]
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
