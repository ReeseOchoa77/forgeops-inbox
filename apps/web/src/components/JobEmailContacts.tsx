import type { JobEmailContact } from '../api'

const rowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1.4fr auto',
  gap: 8,
  padding: '8px 0',
  borderBottom: '1px solid var(--fo-bg-muted)',
  fontSize: 12,
  alignItems: 'center',
}

type Props = {
  contacts: JobEmailContact[]
  isPhone: boolean
}

export function JobEmailContacts({ contacts, isPhone }: Props) {
  return (
    <div style={{ background: 'var(--fo-bg-card)', border: '1px solid var(--fo-border)', borderRadius: 8, padding: 16, marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fo-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
        Email Contacts
      </div>
      {contacts.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--fo-text-secondary)' }}>No email contacts saved yet.</div>
      ) : (
        <div>
          {!isPhone && (
            <div style={{ ...rowStyle, color: 'var(--fo-text-muted)', fontWeight: 600, borderBottom: '1px solid var(--fo-border)' }}>
              <div>Name</div>
              <div>Email</div>
              <div />
            </div>
          )}
          {contacts.map((c) => (
            <div key={c.id} style={isPhone ? { ...rowStyle, gridTemplateColumns: '1fr' } : rowStyle}>
              <div style={{ fontWeight: 600, color: 'var(--fo-text-primary)' }}>{c.name?.trim() || '—'}</div>
              <div style={{ color: 'var(--fo-text-primary)' }}>{c.email || '—'}</div>
              {c.source === 'LEARNED_FROM_EMAIL' && (
                <div style={{ fontSize: 11, color: 'var(--fo-text-muted)' }}>Saved from email</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
