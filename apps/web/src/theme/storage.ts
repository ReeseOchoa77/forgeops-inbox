import {
  DEFAULT_THEME_PREFERENCE,
  THEME_LAST_PREF_KEY,
  normalizeThemePreference,
  themeUserStorageKey,
  type ThemePreference,
} from './tokens'

export function readThemePreference(userId?: string | null): ThemePreference {
  if (typeof localStorage === 'undefined') return DEFAULT_THEME_PREFERENCE
  try {
    if (userId) {
      const scoped = localStorage.getItem(themeUserStorageKey(userId))
      if (scoped != null) {
        const normalized = normalizeThemePreference(scoped)
        // Persist migration away from legacy "system".
        if (scoped !== normalized) {
          localStorage.setItem(themeUserStorageKey(userId), normalized)
          localStorage.setItem(THEME_LAST_PREF_KEY, normalized)
        }
        return normalized
      }
    }
    const last = localStorage.getItem(THEME_LAST_PREF_KEY)
    if (last != null) {
      const normalized = normalizeThemePreference(last)
      if (last !== normalized) {
        localStorage.setItem(THEME_LAST_PREF_KEY, normalized)
      }
      return normalized
    }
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
  const normalized = normalizeThemePreference(preference)
  try {
    localStorage.setItem(THEME_LAST_PREF_KEY, normalized)
    if (userId) {
      localStorage.setItem(themeUserStorageKey(userId), normalized)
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
