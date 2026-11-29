import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, beforeEach } from 'vitest'
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_LAST_PREF_KEY,
  isThemePreference,
  normalizeThemePreference,
  resolveEffectiveTheme,
  themeUserStorageKey,
} from './tokens'
import {
  readThemePreference,
  writeThemePreference,
} from './storage'

const here = dirname(fileURLToPath(import.meta.url))

function installMemoryLocalStorage() {
  const store = new Map<string, string>()
  const memory = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v))
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
    clear: () => store.clear(),
    get length() {
      return store.size
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: memory,
  })
  return memory
}

describe('theme preference resolution', () => {
  it('defaults to light and only resolves light/dark', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('light')
    expect(resolveEffectiveTheme('light')).toBe('light')
    expect(resolveEffectiveTheme('dark')).toBe('dark')
  })

  it('validates preference values and migrates legacy system to light', () => {
    expect(isThemePreference('light')).toBe(true)
    expect(isThemePreference('dark')).toBe(true)
    expect(isThemePreference('system')).toBe(false)
    expect(normalizeThemePreference('system')).toBe('light')
    expect(normalizeThemePreference('dark')).toBe('dark')
    expect(normalizeThemePreference('neon')).toBe('light')
  })
})

describe('theme storage isolation', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  it('scopes preference per user and keeps last-known for flash prevention', () => {
    writeThemePreference('dark', 'user-a')
    expect(localStorage.getItem(themeUserStorageKey('user-a'))).toBe('dark')
    expect(localStorage.getItem(THEME_LAST_PREF_KEY)).toBe('dark')
    expect(readThemePreference('user-a')).toBe('dark')

    writeThemePreference('light', 'user-b')
    expect(readThemePreference('user-a')).toBe('dark')
    expect(readThemePreference('user-b')).toBe('light')
  })

  it('converts stored system preference to light', () => {
    localStorage.setItem(themeUserStorageKey('user-c'), 'system')
    localStorage.setItem(THEME_LAST_PREF_KEY, 'system')
    expect(readThemePreference('user-c')).toBe('light')
    expect(localStorage.getItem(themeUserStorageKey('user-c'))).toBe('light')
    expect(localStorage.getItem(THEME_LAST_PREF_KEY)).toBe('light')
  })

  it('falls back to light when no preference is stored', () => {
    expect(readThemePreference('unknown')).toBe('light')
  })
})

describe('appearance UI wiring', () => {
  it('Dashboard hosts compact AppearancePicker without System option', () => {
    const dashboard = readFileSync(join(here, '../views/DashboardView.tsx'), 'utf8')
    const app = readFileSync(join(here, '../App.tsx'), 'utf8')
    const html = readFileSync(join(here, '../../index.html'), 'utf8')
    const picker = readFileSync(join(here, 'AppearancePicker.tsx'), 'utf8')
    const provider = readFileSync(join(here, 'ThemeProvider.tsx'), 'utf8')
    const tokens = readFileSync(join(here, 'tokens.ts'), 'utf8')

    expect(dashboard).toContain('AppearancePicker')
    expect(app).toContain('ThemeProvider')
    expect(html).toContain('forgeops_theme_pref_last')
    expect(html).not.toContain('prefers-color-scheme')
    expect(picker).toContain("id: 'light'")
    expect(picker).toContain("id: 'dark'")
    expect(picker).toContain('data-testid={`appearance-${opt.id}`}')
    expect(picker).not.toContain("id: 'system'")
    expect(picker).not.toContain('MiniPreview')
    expect(provider).not.toContain('matchMedia')
    expect(provider).not.toContain("'system'")
    expect(tokens).not.toContain("'system'")
  })

  it('email viewer uses ForcedLightScope without mutating document theme API', () => {
    const detail = readFileSync(join(here, '../views/MessageDetailView.tsx'), 'utf8')
    const scope = readFileSync(join(here, 'ForcedLightScope.tsx'), 'utf8')
    const vars = readFileSync(join(here, 'theme-vars.css'), 'utf8')
    const apply = readFileSync(join(here, 'apply-theme.ts'), 'utf8')

    expect(detail).toContain('ForcedLightScope')
    expect(detail).toContain('email-viewer-light-scope')
    expect(scope).toContain('data-theme="light"')
    expect(scope).toContain('data-fo-theme-scope="light"')
    expect(vars).toContain("[data-theme='light']")
    expect(apply).toContain("root.setAttribute('data-theme', effective)")
    expect(apply).not.toContain('ForcedLightScope')
  })
})
