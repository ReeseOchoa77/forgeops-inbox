import {
  readSystemPrefersDark,
  resolveEffectiveTheme,
  type EffectiveTheme,
  type ThemePreference,
} from './tokens'

export function applyDocumentTheme(
  preference: ThemePreference,
  systemDark = readSystemPrefersDark()
): EffectiveTheme {
  const effective = resolveEffectiveTheme(preference, systemDark)
  const root = document.documentElement
  root.setAttribute('data-theme', effective)
  root.style.colorScheme = effective
  return effective
}
