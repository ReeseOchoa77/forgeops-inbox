import type { CSSProperties } from 'react'
import { useTheme } from './ThemeProvider'
import { fo, type ThemePreference } from './tokens'

const OPTIONS: Array<{ id: ThemePreference; label: string; icon: string }> = [
  { id: 'light', label: 'Light', icon: '☀' },
  { id: 'dark', label: 'Dark', icon: '☾' },
]

export function AppearancePicker() {
  const { preference, setPreference } = useTheme()

  return (
    <section
      data-testid="appearance-picker"
      aria-label="Appearance"
      style={row}
    >
      <div style={labelBlock}>
        <span aria-hidden style={paletteIcon}>
          🎨
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={title}>Appearance</div>
          <div style={subtitle}>Application theme</div>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Application theme"
        style={segment}
      >
        {OPTIONS.map((opt) => {
          const selected = preference === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`appearance-${opt.id}`}
              onClick={() => setPreference(opt.id)}
              style={segmentBtn(selected)}
            >
              <span aria-hidden>{opt.icon}</span>
              {opt.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}

const row: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 10,
  background: fo.bgCard,
  border: `1px solid ${fo.border}`,
  borderRadius: 10,
  padding: '10px 12px',
  boxShadow: fo.shadow,
}

const labelBlock: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
}

const paletteIcon: CSSProperties = {
  fontSize: 16,
  lineHeight: 1,
  flexShrink: 0,
}

const title: CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  color: fo.textBrand,
  lineHeight: 1.2,
}

const subtitle: CSSProperties = {
  fontSize: 11,
  color: fo.textMuted,
  marginTop: 1,
  lineHeight: 1.2,
}

const segment: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: 2,
  borderRadius: 8,
  border: `1px solid ${fo.border}`,
  background: fo.bgMuted,
  gap: 2,
}

function segmentBtn(selected: boolean): CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    border: 'none',
    borderRadius: 6,
    padding: '5px 10px',
    fontSize: 12,
    fontWeight: selected ? 700 : 500,
    fontFamily: 'inherit',
    cursor: 'pointer',
    background: selected ? fo.bgElevated : 'transparent',
    color: selected ? fo.textPrimary : fo.textSecondary,
    boxShadow: selected ? fo.shadow : 'none',
    outline: 'none',
    whiteSpace: 'nowrap',
  }
}
