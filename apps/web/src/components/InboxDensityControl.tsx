import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import {
  INBOX_DENSITY_DEFAULT,
  INBOX_DENSITY_MAX,
  INBOX_DENSITY_MIN,
  inboxDensityLabel,
} from '../inbox-density'

type Props = {
  value: number
  onChange: (next: number) => void
}

export function InboxDensityControl({ value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const headingId = useId()
  const sliderId = useId()

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const isDefault = value === INBOX_DENSITY_DEFAULT

  return (
    <div ref={rootRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        data-testid="inbox-density-toggle"
        aria-label="Inbox density"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Inbox density"
        onClick={() => setOpen((v) => !v)}
        className={`inbox-chip${open || !isDefault ? ' is-soft-active' : ''}`}
        style={{ minWidth: 36, padding: '0 8px', fontSize: 14 }}
      >
        <span aria-hidden style={{ letterSpacing: -1 }}>☰</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-labelledby={headingId}
          data-testid="inbox-density-popover"
          style={popover}
        >
          <div id={headingId} style={heading}>
            Inbox Density
          </div>
          <div style={labels}>
            <span>Compact</span>
            <span style={{ color: 'var(--fo-text-secondary)', fontWeight: 600 }}>
              {inboxDensityLabel(value)}
            </span>
            <span>Comfortable</span>
          </div>
          <input
            id={sliderId}
            data-testid="inbox-density-slider"
            type="range"
            min={INBOX_DENSITY_MIN}
            max={INBOX_DENSITY_MAX}
            step={1}
            value={value}
            aria-valuemin={INBOX_DENSITY_MIN}
            aria-valuemax={INBOX_DENSITY_MAX}
            aria-valuenow={value}
            aria-valuetext={inboxDensityLabel(value)}
            aria-label="Inbox density"
            onChange={(e) => onChange(Number(e.target.value))}
            style={slider}
          />
          <button
            type="button"
            data-testid="inbox-density-reset"
            disabled={isDefault}
            onClick={() => onChange(INBOX_DENSITY_DEFAULT)}
            style={{
              ...resetBtn,
              opacity: isDefault ? 0.45 : 1,
              cursor: isDefault ? 'default' : 'pointer',
            }}
          >
            Reset to Default
          </button>
        </div>
      )}
    </div>
  )
}

const popover: CSSProperties = {
  position: 'absolute',
  top: 'calc(100% + 6px)',
  right: 0,
  zIndex: 40,
  width: 260,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--fo-border)',
  background: 'var(--fo-bg-elevated)',
  boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
  color: 'var(--fo-text-primary)',
}

const heading: CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  color: 'var(--fo-text-primary)',
  marginBottom: 10,
}

const labels: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  fontSize: 11,
  color: 'var(--fo-text-muted)',
  marginBottom: 6,
  gap: 8,
}

const slider: CSSProperties = {
  width: '100%',
  accentColor: 'var(--fo-accent)',
  cursor: 'pointer',
  margin: '0 0 10px',
}

const resetBtn: CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--fo-border)',
  background: 'var(--fo-bg-card)',
  color: 'var(--fo-text-secondary)',
  fontSize: 12,
  fontWeight: 600,
}
