/**
 * ForgeOps appearance tokens.
 * Preference / effective theme: light | dark
 */

export type ThemePreference = 'light' | 'dark'
export type EffectiveTheme = 'light' | 'dark'

export const THEME_PREFERENCES: readonly ThemePreference[] = [
  'light',
  'dark',
] as const

export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light'

/** Last-known preference key (pre-auth flash prevention). */
export const THEME_LAST_PREF_KEY = 'forgeops_theme_pref_last'

export function themeUserStorageKey(userId: string): string {
  return `forgeops_theme_pref:${userId}`
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark'
}

/** Legacy "system" prefs migrate to light. */
export function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === 'dark') return 'dark'
  return 'light'
}

export function resolveEffectiveTheme(
  preference: ThemePreference
): EffectiveTheme {
  return preference
}

/**
 * Semantic CSS custom properties. Values are set on <html data-theme="…">.
 * Use these var() strings in CSS and inline styles so both themes resolve live.
 */
export const fo = {
  /* Surfaces */
  bgApp: 'var(--fo-bg-app)',
  bgSidebar: 'var(--fo-bg-sidebar)',
  bgCard: 'var(--fo-bg-card)',
  bgElevated: 'var(--fo-bg-elevated)',
  bgNested: 'var(--fo-bg-nested)',
  bgSubtle: 'var(--fo-bg-subtle)',
  bgMuted: 'var(--fo-bg-muted)',
  bgInput: 'var(--fo-bg-input)',
  bgHover: 'var(--fo-bg-hover)',
  bgSelected: 'var(--fo-bg-selected)',
  bgDisabled: 'var(--fo-bg-disabled)',
  bgModal: 'var(--fo-bg-modal)',
  bgTooltip: 'var(--fo-bg-tooltip)',
  bgOverlay: 'var(--fo-bg-overlay)',
  bgEmailSurface: 'var(--fo-bg-email-surface)',

  /* Typography */
  textPrimary: 'var(--fo-text-primary)',
  textSecondary: 'var(--fo-text-secondary)',
  textMuted: 'var(--fo-text-muted)',
  textDisabled: 'var(--fo-text-disabled)',
  textInverse: 'var(--fo-text-inverse)',
  textOnSolid: 'var(--fo-text-on-solid)',
  textLink: 'var(--fo-text-link)',
  textBrand: 'var(--fo-text-brand)',
  inputPlaceholder: 'var(--fo-input-placeholder)',

  /* Borders */
  border: 'var(--fo-border)',
  borderStrong: 'var(--fo-border-strong)',
  borderSubtle: 'var(--fo-border-subtle)',
  borderFocus: 'var(--fo-border-focus)',
  divider: 'var(--fo-divider)',

  /* Interactive */
  accent: 'var(--fo-accent)',
  accentSoft: 'var(--fo-accent-soft)',
  accentHover: 'var(--fo-accent-hover)',
  focus: 'var(--fo-focus)',
  btnPrimaryBg: 'var(--fo-btn-primary-bg)',
  btnPrimaryFg: 'var(--fo-btn-primary-fg)',
  btnPrimaryHover: 'var(--fo-btn-primary-hover)',

  /* Semantic status */
  success: 'var(--fo-success)',
  successBg: 'var(--fo-success-bg)',
  successBorder: 'var(--fo-success-border)',
  warning: 'var(--fo-warning)',
  warningBg: 'var(--fo-warning-bg)',
  warningBorder: 'var(--fo-warning-border)',
  danger: 'var(--fo-danger)',
  dangerBg: 'var(--fo-danger-bg)',
  dangerBorder: 'var(--fo-danger-border)',
  info: 'var(--fo-info)',
  infoBg: 'var(--fo-info-bg)',
  infoBorder: 'var(--fo-info-border)',
  neutral: 'var(--fo-neutral)',
  neutralBg: 'var(--fo-neutral-bg)',
  pending: 'var(--fo-pending)',
  pendingBg: 'var(--fo-pending-bg)',

  /* Charts */
  chart1: 'var(--fo-chart-1)',
  chart2: 'var(--fo-chart-2)',
  chart3: 'var(--fo-chart-3)',
  chart4: 'var(--fo-chart-4)',
  chart5: 'var(--fo-chart-5)',
  chartGrid: 'var(--fo-chart-grid)',
  chartAxis: 'var(--fo-chart-axis)',

  shadow: 'var(--fo-shadow)',
  shadowLg: 'var(--fo-shadow-lg)',
} as const

export type FoToken = keyof typeof fo

/** Semantic badge/status pair used across shared components. */
export type SemanticTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'pending' | 'accent'

export function toneColors(tone: SemanticTone): { bg: string; fg: string; border: string } {
  switch (tone) {
    case 'success':
      return { bg: fo.successBg, fg: fo.success, border: fo.successBorder }
    case 'warning':
      return { bg: fo.warningBg, fg: fo.warning, border: fo.warningBorder }
    case 'danger':
      return { bg: fo.dangerBg, fg: fo.danger, border: fo.dangerBorder }
    case 'pending':
      return { bg: fo.pendingBg, fg: fo.pending, border: fo.warningBorder }
    case 'accent':
      return { bg: fo.accentSoft, fg: fo.accent, border: fo.accent }
    case 'info':
      return { bg: fo.infoBg, fg: fo.info, border: fo.infoBorder }
    case 'neutral':
    default:
      return { bg: fo.neutralBg, fg: fo.neutral, border: fo.border }
  }
}
