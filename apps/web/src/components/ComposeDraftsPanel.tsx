import { useCallback, useEffect, useState } from 'react'
import { api, type ComposeDraftSummary } from '../api'
import { isAllMailboxesConnectionId } from '../mailbox-selection'

type Props = {
  workspaceId: string
  connectionId: string
  onOpenDraft: (draftId: string) => void
  onComposeNew: () => void
  refreshKey?: number
}

function formatWhen(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export function ComposeDraftsPanel({
  workspaceId,
  connectionId,
  onOpenDraft,
  onComposeNew,
  refreshKey = 0,
}: Props) {
  const [drafts, setDrafts] = useState<ComposeDraftSummary[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const mailboxFilter = isAllMailboxesConnectionId(connectionId) ? undefined : connectionId

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    api
      .listComposeDrafts(workspaceId, mailboxFilter)
      .then((r) => {
        setDrafts(r.drafts)
        setTotal(r.total)
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Failed to load drafts')
        setDrafts([])
        setTotal(0)
      })
      .finally(() => setLoading(false))
  }, [workspaceId, mailboxFilter])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const handleDelete = async (draft: ComposeDraftSummary) => {
    const label = draft.subject.trim() || '(No subject)'
    if (!window.confirm(`Delete draft "${label}"? This cannot be undone.`)) return
    setDeletingId(draft.id)
    try {
      await api.deleteComposeDraft(workspaceId, draft.id)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete draft')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 14px', borderBottom: '1px solid var(--fo-border)', flexShrink: 0,
      }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--fo-text-primary)' }}>
            Drafts{total > 0 ? ` (${total})` : ''}
          </div>
          <div style={{ fontSize: 12, color: 'var(--fo-text-muted)', marginTop: 2 }}>
            Saved drafts only — unfinished compositions are not listed here.
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={onComposeNew} style={{ minHeight: 36 }}>
          Compose
        </button>
      </div>

      {loading && (
        <div style={{ padding: 24, color: 'var(--fo-text-muted)', fontSize: 13 }}>Loading drafts…</div>
      )}
      {error && (
        <div style={{
          margin: 12, padding: '8px 10px', borderRadius: 6,
          background: 'var(--fo-danger-bg)', color: 'var(--fo-danger)', fontSize: 13,
        }}>
          {error}
          <button type="button" onClick={load} style={{ marginLeft: 8, cursor: 'pointer' }}>Retry</button>
        </div>
      )}
      {!loading && !error && drafts.length === 0 && (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--fo-text-muted)', fontSize: 14 }}>
          No saved drafts.
        </div>
      )}
      {!loading && drafts.length > 0 && (
        <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--fo-bg-nested)', textAlign: 'left' }}>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--fo-text-secondary)' }}>Subject</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--fo-text-secondary)' }}>To</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--fo-text-secondary)' }}>From</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--fo-text-secondary)' }}>Modified</th>
                <th style={{ padding: '8px 12px', width: 80 }} />
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr
                  key={d.id}
                  data-testid="compose-draft-row"
                  onClick={() => onOpenDraft(d.id)}
                  style={{
                    borderBottom: '1px solid var(--fo-border-subtle)',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--fo-bg-subtle)'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent'
                  }}
                >
                  <td style={{ padding: '10px 12px', color: 'var(--fo-text-primary)' }}>
                    <div style={{ fontWeight: 600 }}>
                      {d.subject.trim() || '(No subject)'}
                      {d.hasAttachments ? ' 📎' : ''}
                    </div>
                    {d.snippet && (
                      <div style={{
                        fontSize: 12, color: 'var(--fo-text-muted)', marginTop: 2,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 420,
                      }}>
                        {d.snippet}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', color: 'var(--fo-text-secondary)' }}>
                    {d.to.length > 0 ? d.to.join(', ') : '—'}
                  </td>
                  <td style={{ padding: '10px 12px', color: 'var(--fo-text-secondary)' }}>
                    {d.fromDisplayName || d.fromEmail}
                  </td>
                  <td style={{ padding: '10px 12px', color: 'var(--fo-text-muted)', whiteSpace: 'nowrap' }}>
                    {formatWhen(d.updatedAt)}
                  </td>
                  <td style={{ padding: '10px 12px' }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={deletingId === d.id}
                      onClick={() => void handleDelete(d)}
                      title="Delete draft"
                      style={{
                        background: 'none', border: '1px solid var(--fo-border)', borderRadius: 4,
                        cursor: 'pointer', fontSize: 12, color: 'var(--fo-danger)', padding: '4px 8px',
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
