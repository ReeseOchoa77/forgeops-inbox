import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { api, type ComposeDraftSummary } from '../api'
import { isAllMailboxesConnectionId } from '../mailbox-selection'

type Props = {
  workspaceId: string
  connectionId: string
  onOpenDraft: (draftId: string) => void
  onComposeNew: () => void
  refreshKey?: number
  /** Keep Inbox Drafts chip in sync (optimistic + restore). */
  onDraftCountChange?: (total: number) => void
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
  onDraftCountChange,
}: Props) {
  const [drafts, setDrafts] = useState<ComposeDraftSummary[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const deletingIds = useRef(new Set<string>())
  const [, bumpDeleting] = useState(0)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onDraftCountChangeRef = useRef(onDraftCountChange)
  onDraftCountChangeRef.current = onDraftCountChange

  const mailboxFilter = isAllMailboxesConnectionId(connectionId) ? undefined : connectionId

  const setTotalAndNotify = useCallback((next: number) => {
    const safe = Math.max(0, next)
    setTotal(safe)
    onDraftCountChangeRef.current?.(safe)
  }, [])

  const showNotice = useCallback((type: 'success' | 'error', message: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice({ type, message })
    noticeTimer.current = setTimeout(() => setNotice(null), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    }
  }, [])

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    api
      .listComposeDrafts(workspaceId, mailboxFilter)
      .then((r) => {
        setDrafts(r.drafts)
        setTotalAndNotify(r.total)
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Failed to load drafts')
        setDrafts([])
        setTotalAndNotify(0)
      })
      .finally(() => setLoading(false))
  }, [workspaceId, mailboxFilter, setTotalAndNotify])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const handleDelete = async (draft: ComposeDraftSummary, e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (deletingIds.current.has(draft.id)) return

    deletingIds.current.add(draft.id)
    bumpDeleting((n) => n + 1)

    let removedIndex = -1
    let previousTotal = 0
    setDrafts((prev) => {
      removedIndex = prev.findIndex((d) => d.id === draft.id)
      return prev.filter((d) => d.id !== draft.id)
    })
    setTotal((prev) => {
      previousTotal = prev
      const next = Math.max(0, prev - 1)
      onDraftCountChangeRef.current?.(next)
      return next
    })

    try {
      await api.deleteComposeDraft(workspaceId, draft.id)
      showNotice('success', 'Draft deleted')
    } catch (err) {
      setDrafts((prev) => {
        if (prev.some((d) => d.id === draft.id)) return prev
        const next = [...prev]
        const insertAt = removedIndex >= 0 ? Math.min(removedIndex, next.length) : next.length
        next.splice(insertAt, 0, draft)
        return next
      })
      setTotalAndNotify(previousTotal)
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Failed to delete draft'
      )
    } finally {
      deletingIds.current.delete(draft.id)
      bumpDeleting((n) => n + 1)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, position: 'relative' }}>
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

      {notice && (
        <div
          role="status"
          data-testid="compose-draft-delete-notice"
          style={{
            position: 'absolute',
            right: 16,
            bottom: 16,
            zIndex: 5,
            padding: '8px 12px',
            borderRadius: 8,
            fontSize: 13,
            border: '1px solid var(--fo-border)',
            background: 'var(--fo-bg-elevated)',
            color: notice.type === 'error' ? 'var(--fo-danger)' : 'var(--fo-text-primary)',
            boxShadow: '0 8px 20px rgba(0,0,0,0.14)',
          }}
        >
          {notice.message}
        </div>
      )}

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
                <th className="inbox-draft-row-cell" style={{ fontWeight: 600, color: 'var(--fo-text-secondary)' }}>Subject</th>
                <th className="inbox-draft-row-cell" style={{ fontWeight: 600, color: 'var(--fo-text-secondary)' }}>To</th>
                <th className="inbox-draft-row-cell" style={{ fontWeight: 600, color: 'var(--fo-text-secondary)' }}>From</th>
                <th className="inbox-draft-row-cell" style={{ fontWeight: 600, color: 'var(--fo-text-secondary)' }}>Modified</th>
                <th className="inbox-draft-row-cell" style={{ width: 80 }} />
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => {
                const busy = deletingIds.current.has(d.id)
                return (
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
                    <td className="inbox-draft-row-cell" style={{ color: 'var(--fo-text-primary)' }}>
                      <div style={{ fontWeight: 600 }}>
                        {d.subject.trim() || '(No subject)'}
                        {d.hasAttachments ? ' 📎' : ''}
                      </div>
                      {d.snippet && (
                        <div
                          className="inbox-row-snippet"
                          style={{
                            fontSize: 12, color: 'var(--fo-text-muted)', marginTop: 2,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 420,
                          }}
                        >
                          {d.snippet}
                        </div>
                      )}
                    </td>
                    <td className="inbox-draft-row-cell" style={{ color: 'var(--fo-text-secondary)' }}>
                      {d.to.length > 0 ? d.to.join(', ') : '—'}
                    </td>
                    <td className="inbox-draft-row-cell" style={{ color: 'var(--fo-text-secondary)' }}>
                      {d.fromDisplayName || d.fromEmail}
                    </td>
                    <td className="inbox-draft-row-cell" style={{ color: 'var(--fo-text-muted)', whiteSpace: 'nowrap' }}>
                      {formatWhen(d.updatedAt)}
                    </td>
                    <td
                      className="inbox-draft-row-cell"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                      }}
                    >
                      <button
                        type="button"
                        data-testid="compose-draft-delete"
                        disabled={busy}
                        onClick={(e) => void handleDelete(d, e)}
                        title="Delete draft"
                        style={{
                          background: 'none', border: '1px solid var(--fo-border)', borderRadius: 4,
                          cursor: busy ? 'wait' : 'pointer', fontSize: 12, color: 'var(--fo-danger)',
                          padding: '4px 8px', opacity: busy ? 0.55 : 1,
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
