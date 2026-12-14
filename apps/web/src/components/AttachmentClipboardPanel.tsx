import { useEffect, useState, type CSSProperties } from 'react'
import {
  attachmentClipboardTotalBytes,
  clearAttachmentClipboard,
  formatAttachmentBytes,
  getCopiedAttachments,
  removeCopiedAttachment,
  subscribeAttachmentClipboard,
  type CopiedAttachmentRef,
} from '../attachment-clipboard'

function fileIcon(mimeType: string | null | undefined): string {
  if (!mimeType) return '📎'
  if (mimeType.startsWith('image/')) return '🖼'
  if (mimeType.includes('pdf')) return '📕'
  if (mimeType.includes('zip') || mimeType.includes('compressed')) return '📦'
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel') || mimeType.includes('csv')) return '📊'
  if (mimeType.includes('document') || mimeType.includes('word')) return '📝'
  return '📎'
}

type Props = {
  workspaceId: string
  userId: string
  open: boolean
  onClose: () => void
  /** Optional: open compose so user can attach from clipboard. */
  onCompose?: () => void
  anchorStyle?: CSSProperties
}

export function AttachmentClipboardPanel({
  workspaceId,
  userId,
  open,
  onClose,
  onCompose,
  anchorStyle,
}: Props) {
  const [items, setItems] = useState<CopiedAttachmentRef[]>(() =>
    getCopiedAttachments({ workspaceId, userId })
  )
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    const sync = () => setItems(getCopiedAttachments({ workspaceId, userId }))
    sync()
    return subscribeAttachmentClipboard(sync)
  }, [workspaceId, userId])

  useEffect(() => {
    if (!open) setConfirmClear(false)
  }, [open])

  if (!open) return null

  const totalBytes = attachmentClipboardTotalBytes({ workspaceId, userId })

  return (
    <div
      role="dialog"
      aria-label="Attachment Clipboard"
      data-testid="attachment-clipboard-panel"
      style={{
        position: 'absolute',
        top: '100%',
        right: 0,
        marginTop: 8,
        width: 'min(380px, calc(100vw - 24px))',
        maxHeight: 'min(480px, 70vh)',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--fo-bg-elevated)',
        border: '1px solid var(--fo-border)',
        borderRadius: 10,
        boxShadow: 'var(--fo-shadow-lg)',
        zIndex: 80,
        overflow: 'hidden',
        ...anchorStyle,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 8,
          padding: '12px 14px',
          borderBottom: '1px solid var(--fo-border)',
          flexShrink: 0,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fo-text-primary)' }}>
            Attachment Clipboard
          </div>
          <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 2 }}>
            {items.length === 0
              ? 'Empty'
              : `${items.length} file${items.length === 1 ? '' : 's'} · ${formatAttachmentBytes(totalBytes)}`}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close clipboard"
          onClick={onClose}
          style={iconBtn}
        >
          ✕
        </button>
      </header>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: items.length ? '8px 10px' : 0 }}>
        {items.length === 0 ? (
          <div
            style={{
              padding: '28px 18px',
              textAlign: 'center',
              fontSize: 13,
              color: 'var(--fo-text-muted)',
              lineHeight: 1.45,
            }}
          >
            Your clipboard is empty. Copy attachments from emails to collect them here.
          </div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {items.map((item) => (
              <li
                key={item.attachmentId}
                data-testid={`clipboard-item-${item.attachmentId}`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--fo-border)',
                  background: 'var(--fo-bg-card)',
                }}
              >
                <span aria-hidden style={{ fontSize: 16, lineHeight: 1.2, flexShrink: 0 }}>
                  {fileIcon(item.mimeType)}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--fo-text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={item.filename}
                  >
                    {item.filename}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 2 }}>
                    {formatAttachmentBytes(item.sizeBytes || 0)}
                  </div>
                  {(item.sourceSubject || item.sourceJobLabel) && (
                    <div
                      style={{
                        fontSize: 10,
                        color: 'var(--fo-text-secondary)',
                        marginTop: 3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={[item.sourceSubject, item.sourceJobLabel].filter(Boolean).join(' · ')}
                    >
                      {item.sourceSubject ? `✉ ${item.sourceSubject}` : null}
                      {item.sourceSubject && item.sourceJobLabel ? ' · ' : null}
                      {item.sourceJobLabel ? `🔨 ${item.sourceJobLabel}` : null}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.filename} from clipboard`}
                  title="Remove from clipboard"
                  onClick={() => removeCopiedAttachment(item.attachmentId)}
                  style={{ ...iconBtn, color: 'var(--fo-text-muted)' }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '10px 12px',
          borderTop: '1px solid var(--fo-border)',
          flexShrink: 0,
          background: 'var(--fo-bg-nested)',
        }}
      >
        {confirmClear ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', width: '100%' }}>
            <span style={{ fontSize: 12, color: 'var(--fo-text-secondary)', flex: 1 }}>
              Clear {items.length} attachment{items.length === 1 ? '' : 's'}?
            </span>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              data-testid="clipboard-confirm-clear"
              onClick={() => {
                clearAttachmentClipboard({ workspaceId, userId })
                setConfirmClear(false)
              }}
            >
              Clear
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              disabled={items.length === 0}
              data-testid="clipboard-clear"
              onClick={() => {
                if (items.length === 0) return
                setConfirmClear(true)
              }}
            >
              Clear clipboard
            </button>
            {onCompose && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={items.length === 0}
                onClick={() => {
                  onClose()
                  onCompose()
                }}
              >
                Compose
              </button>
            )}
          </>
        )}
      </footer>
    </div>
  )
}

const iconBtn: CSSProperties = {
  background: 'transparent',
  border: 'none',
  cursor: 'pointer',
  padding: 4,
  fontSize: 14,
  lineHeight: 1,
  color: 'var(--fo-text-secondary)',
  flexShrink: 0,
  fontFamily: 'inherit',
}

/** Compact header control with count badge + panel. */
export function AttachmentClipboardIndicator({
  workspaceId,
  userId,
  onCompose,
}: {
  workspaceId: string
  userId: string
  onCompose?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(() =>
    getCopiedAttachments({ workspaceId, userId }).length
  )

  useEffect(() => {
    const sync = () => setCount(getCopiedAttachments({ workspaceId, userId }).length)
    sync()
    return subscribeAttachmentClipboard(sync)
  }, [workspaceId, userId])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node | null
      const root = document.querySelector('[data-testid="attachment-clipboard-root"]')
      if (root && t && !root.contains(t)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  return (
    <div data-testid="attachment-clipboard-root" style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        data-testid="attachment-clipboard-indicator"
        aria-label={`Attachment Clipboard${count ? `, ${count} items` : ''}`}
        aria-expanded={open}
        title="Attachment Clipboard"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 10px',
          borderRadius: 6,
          border: '1px solid var(--fo-border-strong)',
          background: open ? 'var(--fo-bg-selected)' : 'var(--fo-bg-card)',
          color: 'var(--fo-text-primary)',
          cursor: 'pointer',
          fontSize: 12,
          fontWeight: 600,
          fontFamily: 'inherit',
          minHeight: 32,
        }}
      >
        <span aria-hidden>📎</span>
        <span>Clipboard</span>
        {count > 0 && (
          <span
            data-testid="attachment-clipboard-count"
            style={{
              minWidth: 18,
              height: 18,
              padding: '0 5px',
              borderRadius: 9,
              background: 'var(--fo-accent)',
              color: 'var(--fo-btn-primary-fg)',
              fontSize: 11,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      <AttachmentClipboardPanel
        workspaceId={workspaceId}
        userId={userId}
        open={open}
        onClose={() => setOpen(false)}
        onCompose={onCompose}
      />
    </div>
  )
}
