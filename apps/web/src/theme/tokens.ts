/**
 * ForgeOps appearance tokens.
 * Preference: light | dark | system
 * Effective rendered theme: light | dark
 */

export type ThemePreference = 'light' | 'dark' | 'system'
export type EffectiveTheme = 'light' | 'dark'

export const THEME_PREFERENCES: readonly ThemePreference[] = [
  'light',
  'dark',
  'system',
] as const

export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light'

/** Last-known preference key (pre-auth flash prevention). */
export const THEME_LAST_PREF_KEY = 'forgeops_theme_pref_last'

export function themeUserStorageKey(userId: string): string {
  return `forgeops_theme_pref:${userId}`
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemDark: boolean
): EffectiveTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

export function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * Semantic CSS custom properties. Values are set on <html data-theme="…">.
 * Use these var() strings in CSS and inline styles so both themes resolve live.
 */
export const fo = {
  bgApp: 'var(--fo-bg-app)',
  bgSidebar: 'var(--fo-bg-sidebar)',
  bgCard: 'var(--fo-bg-card)',
  bgElevated: 'var(--fo-bg-elevated)',
  bgSubtle: 'var(--fo-bg-subtle)',
  bgMuted: 'var(--fo-bg-muted)',
  bgInput: 'var(--fo-bg-input)',
  bgHover: 'var(--fo-bg-hover)',
  bgSelected: 'var(--fo-bg-selected)',
  bgModal: 'var(--fo-bg-modal)',
  bgTooltip: 'var(--fo-bg-tooltip)',
  /** Isolated email HTML surface — stays light for readability. */
  bgEmailSurface: 'var(--fo-bg-email-surface)',
  textPrimary: 'var(--fo-text-primary)',
  textSecondary: 'var(--fo-text-secondary)',
  textMuted: 'var(--fo-text-muted)',
  textInverse: 'var(--fo-text-inverse)',
  textLink: 'var(--fo-text-link)',
  textBrand: 'var(--fo-text-brand)',
  border: 'var(--fo-border)',
  borderStrong: 'var(--fo-border-strong)',
  borderSubtle: 'var(--fo-border-subtle)',
  accent: 'var(--fo-accent)',
  accentSoft: 'var(--fo-accent-soft)',
  focus: 'var(--fo-focus)',
  success: 'var(--fo-success)',
  successBg: 'var(--fo-success-bg)',
  warning: 'var(--fo-warning)',
  warningBg: 'var(--fo-warning-bg)',
  danger: 'var(--fo-danger)',
  dangerBg: 'var(--fo-danger-bg)',
  shadow: 'var(--fo-shadow)',
  chart1: 'var(--fo-chart-1)',
  chart2: 'var(--fo-chart-2)',
  chart3: 'var(--fo-chart-3)',
  chart4: 'var(--fo-chart-4)',
  chart5: 'var(--fo-chart-5)',
} as const

export type FoToken = keyof typeof fo
