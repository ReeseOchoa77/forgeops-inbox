import type { CSSProperties } from 'react'
import { useTheme } from './ThemeProvider'
import { fo, type ThemePreference } from './tokens'

const OPTIONS: Array<{
  id: ThemePreference
  label: string
  description: string
  icon: string
}> = [
  {
    id: 'light',
    label: 'Light',
    description: 'Bright surfaces for daytime work',
    icon: '☀',
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Industrial low-glare interface',
    icon: '☾',
  },
  {
    id: 'system',
    label: 'System',
    description: 'Match your device appearance',
    icon: '🖥',
  },
]

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 10,
}

function previewStyle(selected: boolean): CSSProperties {
  return {
    border: selected
      ? `2px solid ${fo.accent}`
      : `1px solid ${fo.border}`,
    borderRadius: 10,
    padding: 12,
    cursor: 'pointer',
    background: fo.bgCard,
    textAlign: 'left',
    display: 'grid',
    gap: 8,
    boxShadow: selected ? fo.shadow : 'none',
    outline: 'none',
  }
}

function MiniPreview({ mode }: { mode: 'light' | 'dark' | 'system' }) {
  const dark = mode === 'dark'
  const mixed = mode === 'system'
  return (
    <div
      aria-hidden
      style={{
        height: 44,
        borderRadius: 6,
        overflow: 'hidden',
        display: 'flex',
        border: `1px solid ${fo.borderSubtle}`,
      }}
    >
      <div
        style={{
          width: '28%',
          background: dark || mixed ? '#181D25' : '#1a1a2e',
        }}
      />
      <div
        style={{
          flex: 1,
          background: mixed
            ? 'linear-gradient(90deg, #f5f5f6 50%, #101318 50%)'
            : dark
              ? '#101318'
              : '#f5f5f6',
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div
          style={{
            height: 8,
            borderRadius: 3,
            width: '70%',
            background: dark
              ? '#202630'
              : mixed
                ? 'linear-gradient(90deg, #fff 50%, #202630 50%)'
                : '#fff',
            border: `1px solid ${dark ? '#343D4B' : '#e5e5e5'}`,
          }}
        />
        <div
          style={{
            height: 6,
            borderRadius: 3,
            width: '45%',
            background: dark ? '#94A3B8' : mixed ? '#94A3B8' : '#ccc',
            opacity: 0.7,
          }}
        />
      </div>
    </div>
  )
}

export function AppearancePicker() {
  const { preference, effective, setPreference } = useTheme()

  return (
    <section
      data-testid="appearance-picker"
      aria-label="Appearance"
      style={{
        background: fo.bgCard,
        border: `1px solid ${fo.border}`,
        borderRadius: 12,
        padding: 16,
        display: 'grid',
        gap: 12,
        boxShadow: fo.shadow,
      }}
    >
      <div>
        <h3
          style={{
            margin: 0,
            fontSize: 15,
            fontWeight: 700,
            color: fo.textBrand,
          }}
        >
          Appearance
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: fo.textMuted }}>
          Theme applies across ForgeOps immediately. Current view:{' '}
          <strong style={{ color: fo.textSecondary }}>{effective}</strong>
          {preference === 'system' ? ' (from system)' : ''}.
        </p>
      </div>

      <div role="radiogroup" aria-label="Theme preference" style={grid}>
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
              style={previewStyle(selected)}
            >
              <MiniPreview
                mode={opt.id === 'system' ? 'system' : opt.id}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span aria-hidden style={{ fontSize: 14 }}>
                  {opt.icon}
                </span>
                <strong style={{ fontSize: 13, color: fo.textPrimary }}>
                  {opt.label}
                </strong>
              </div>
              <span style={{ fontSize: 11, color: fo.textMuted, lineHeight: 1.35 }}>
                {opt.description}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
