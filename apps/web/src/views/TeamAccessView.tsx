import { useEffect, useState } from 'react'
import { api, type ApprovedAccessEntry } from '../api'

interface Props {
  workspaceId: string
  userRole?: string
  /** When true, omit standalone page title (rendered inside Workspace). */
  embedded?: boolean
}

export function TeamAccessView({ workspaceId, userRole = 'VIEWER', embedded = false }: Props) {
  const canManage = userRole === 'OWNER' || userRole === 'ADMIN'
  const [entries, setEntries] = useState<ApprovedAccessEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState('MEMBER')
  const [adding, setAdding] = useState(false)
  const [revoking, setRevoking] = useState<string | null>(null)
  const [updatingRole, setUpdatingRole] = useState<string | null>(null)

  const allowedRoles = userRole === 'OWNER'
    ? ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']
    : ['ADMIN', 'MEMBER', 'VIEWER']

  const load = () => {
    setLoading(true)
    setError('')
    api.getApprovedAccess(workspaceId)
      .then(r => setEntries(r.entries))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [workspaceId])

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newEmail.trim()) return
    setAdding(true)
    try {
      await api.addApprovedAccess(workspaceId, newEmail.trim(), newRole)
      setNewEmail('')
      setNewRole('MEMBER')
      load()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add')
    } finally {
      setAdding(false)
    }
  }

  const handleRoleChange = async (accessId: string, newRoleValue: string) => {
    setUpdatingRole(accessId)
    try {
      await api.updateAccessRole(workspaceId, accessId, newRoleValue)
      load()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update role')
    } finally {
      setUpdatingRole(null)
    }
  }

  const handleRevoke = async (accessId: string) => {
    if (!confirm('Revoke this user\'s access? They will not be able to sign in until re-approved.')) return
    setRevoking(accessId)
    try {
      await api.revokeApprovedAccess(workspaceId, accessId)
      load()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to revoke')
    } finally {
      setRevoking(null)
    }
  }

  if (loading) return <p>Loading team access...</p>

  if (error) {
    return (
      <div className="empty-state">
        <div className="empty-icon">&var(--fo-success);</div>
        <h3>Cannot Load Team Access</h3>
        <p>{error}</p>
        <p style={{ fontSize: 13, color: 'var(--fo-text-muted)' }}>Admin or Owner role is required to manage team access.</p>
      </div>
    )
  }

  const activeEntries = entries.filter(e => e.status === 'ACTIVE')
  const revokedEntries = entries.filter(e => e.status === 'REVOKED')

  return (
    <div>
      {!embedded && (
        <>
          <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>Team Access</h2>
          <p style={{ fontSize: 13, color: 'var(--fo-text-muted)', margin: '0 0 20px' }}>
            Only people with approved email addresses can sign into this workspace. Add team members here before they try to log in.
          </p>
        </>
      )}
      {embedded && (
        <p style={{ fontSize: 13, color: 'var(--fo-text-muted)', margin: '0 0 16px' }}>
          Only people with approved email addresses can sign into this workspace. Add team members before they try to log in.
        </p>
      )}

      {canManage && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Add a Team Member</h3>
          <form onSubmit={handleAdd} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="email"
              placeholder="colleague@company.com"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              required
              style={{ flex: '1 1 200px', padding: '7px 10px', border: '1px solid var(--fo-border-strong)', borderRadius: 4, fontSize: 14, minHeight: 44 }}
            />
            <select value={newRole} onChange={e => setNewRole(e.target.value)}
              style={{ padding: '7px 10px', border: '1px solid var(--fo-border-strong)', borderRadius: 4, fontSize: 14 }}>
              {userRole === 'OWNER' && <option value="ADMIN">Admin</option>}
              <option value="MEMBER">Member</option>
              <option value="VIEWER">Viewer</option>
            </select>
            <button type="submit" className="btn btn-primary" disabled={adding}>
              {adding ? 'Adding...' : 'Add'}
            </button>
          </form>
        </div>
      )}

      {activeEntries.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon">&var(--fo-success);</div>
          <h3>No team members yet</h3>
          <p>Add email addresses above to approve people for this workspace.</p>
        </div>
      )}

      {activeEntries.length > 0 && (
        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' as never }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 480 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid var(--fo-border)', textAlign: 'left' }}>
              <th style={{ padding: '8px 10px' }}>Email</th>
              <th style={{ padding: '8px 10px' }}>Role</th>
              <th style={{ padding: '8px 10px' }}>Added by</th>
              <th style={{ padding: '8px 10px' }}>Added</th>
              <th style={{ padding: '8px 10px' }}></th>
            </tr>
          </thead>
          <tbody>
            {activeEntries.map(entry => (
              <tr key={entry.id} style={{ borderBottom: '1px solid var(--fo-border-subtle)' }}>
                <td style={{ padding: '8px 10px', fontWeight: 500 }}>{entry.email}</td>
                <td style={{ padding: '8px 10px' }}>
                  {canManage && !(userRole === 'ADMIN' && entry.role === 'OWNER') ? (
                    <select
                      value={entry.role}
                      disabled={updatingRole === entry.id}
                      onChange={e => handleRoleChange(entry.id, e.target.value)}
                      style={{ padding: '2px 6px', fontSize: 12, borderRadius: 3, border: '1px solid var(--fo-border-strong)', background: updatingRole === entry.id ? 'var(--fo-border-subtle)' : 'var(--fo-text-on-solid)', cursor: 'pointer' }}
                    >
                      {allowedRoles.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                  ) : (
                    <span style={{ background: 'var(--fo-border-subtle)', padding: '2px 8px', borderRadius: 3, fontSize: 12 }}>{entry.role}</span>
                  )}
                </td>
                <td style={{ padding: '8px 10px', fontSize: 13, color: 'var(--fo-text-muted)' }}>{entry.invitedBy?.email ?? '—'}</td>
                <td style={{ padding: '8px 10px', fontSize: 13, color: 'var(--fo-text-muted)' }}>
                  {new Date(entry.createdAt).toLocaleDateString()}
                </td>
                <td style={{ padding: '8px 10px' }}>
                  {canManage && (
                    <button className="btn btn-sm btn-danger"
                      disabled={revoking === entry.id}
                      onClick={() => handleRevoke(entry.id)}>
                      {revoking === entry.id ? '...' : 'Revoke'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      {revokedEntries.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--fo-text-muted)' }}>
            {revokedEntries.length} revoked
          </summary>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginTop: 8, opacity: 0.6 }}>
            <tbody>
              {revokedEntries.map(entry => (
                <tr key={entry.id} style={{ borderBottom: '1px solid var(--fo-border-subtle)' }}>
                  <td style={{ padding: '6px 10px' }}>{entry.email}</td>
                  <td style={{ padding: '6px 10px' }}>{entry.role}</td>
                  <td style={{ padding: '6px 10px', color: 'var(--fo-danger)' }}>Revoked</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  )
}
