import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_LAST_PREF_KEY,
  isThemePreference,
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
  it('defaults to light for existing users', () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('light')
    expect(resolveEffectiveTheme('light', true)).toBe('light')
    expect(resolveEffectiveTheme('dark', false)).toBe('dark')
    expect(resolveEffectiveTheme('system', true)).toBe('dark')
    expect(resolveEffectiveTheme('system', false)).toBe('light')
  })

  it('validates preference values', () => {
    expect(isThemePreference('light')).toBe(true)
    expect(isThemePreference('dark')).toBe(true)
    expect(isThemePreference('system')).toBe(true)
    expect(isThemePreference('neon')).toBe(false)
  })
})

describe('theme storage isolation', () => {
  beforeEach(() => {
    installMemoryLocalStorage()
  })

  afterEach(() => {
    // leave memory storage in place for other suites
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

  it('falls back to light when no preference is stored', () => {
    expect(readThemePreference('unknown')).toBe('light')
  })
})

describe('appearance UI wiring', () => {
  it('Dashboard hosts AppearancePicker and App wraps ThemeProvider', () => {
    const dashboard = readFileSync(join(here, '../views/DashboardView.tsx'), 'utf8')
    const app = readFileSync(join(here, '../App.tsx'), 'utf8')
    const html = readFileSync(join(here, '../../index.html'), 'utf8')
    const css = readFileSync(join(here, '../index.css'), 'utf8')
    const tokensCss = readFileSync(join(here, 'theme-vars.css'), 'utf8')
    const safeEmail = readFileSync(join(here, '../components/SafeEmailBody.tsx'), 'utf8')

    expect(dashboard).toContain('AppearancePicker')
    expect(app).toContain('ThemeProvider')
    expect(html).toContain('forgeops_theme_pref_last')
    expect(html).toContain('data-theme')
    expect(css).toContain("./theme/theme-vars.css")
    expect(css).toContain('email-content-surface')
    expect(tokensCss).toContain("html[data-theme='dark']")
    expect(tokensCss).toContain('--fo-bg-app')
    expect(safeEmail).toContain('email-content-surface')
  })
})
