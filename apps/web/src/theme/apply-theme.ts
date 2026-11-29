import {
  resolveEffectiveTheme,
  type EffectiveTheme,
  type ThemePreference,
} from './tokens'

export function applyDocumentTheme(
  preference: ThemePreference
): EffectiveTheme {
  const effective = resolveEffectiveTheme(preference)
  const root = document.documentElement
  root.setAttribute('data-theme', effective)
  root.style.colorScheme = effective
  return effective
}
