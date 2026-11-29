import {
  DEFAULT_THEME_PREFERENCE,
  THEME_LAST_PREF_KEY,
  isThemePreference,
  themeUserStorageKey,
  type ThemePreference,
} from './tokens'

export function readThemePreference(userId?: string | null): ThemePreference {
  if (typeof localStorage === 'undefined') return DEFAULT_THEME_PREFERENCE
  try {
    if (userId) {
      const scoped = localStorage.getItem(themeUserStorageKey(userId))
      if (isThemePreference(scoped)) return scoped
    }
    const last = localStorage.getItem(THEME_LAST_PREF_KEY)
    if (isThemePreference(last)) return last
  } catch {
    /* ignore */
  }
  return DEFAULT_THEME_PREFERENCE
}

export function writeThemePreference(
  preference: ThemePreference,
  userId?: string | null
): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(THEME_LAST_PREF_KEY, preference)
    if (userId) {
      localStorage.setItem(themeUserStorageKey(userId), preference)
    }
  } catch {
    /* ignore */
  }
}

/** Clear last-user spill when a different user signs in without a saved pref. */
export function clearLastThemePreference(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(THEME_LAST_PREF_KEY)
  } catch {
    /* ignore */
  }
}
