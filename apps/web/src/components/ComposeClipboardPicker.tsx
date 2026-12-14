import { useMemo, useState } from 'react'
import {
  formatAttachmentBytes,
  type CopiedAttachmentRef,
} from '../attachment-clipboard'

type Props = {
  items: CopiedAttachmentRef[]
  /** Attachment ids already on this composition (skip / pre-check). */
  alreadyAttachedIds: Set<string>
  onAttach: (selected: CopiedAttachmentRef[]) => void
  onClose: () => void
  maxAttachmentBytes?: number
}

export function ComposeClipboardPicker({
  items,
  alreadyAttachedIds,
  onAttach,
  onClose,
  maxAttachmentBytes,
}: Props) {
  const selectable = useMemo(
    () => items.filter((i) => !alreadyAttachedIds.has(i.attachmentId)),
    [items, alreadyAttachedIds]
  )
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(selectable.map((i) => i.attachmentId))
  )

  const selectedItems = selectable.filter((i) => selected.has(i.attachmentId))
  const selectedBytes = selectedItems.reduce((s, i) => s + (i.sizeBytes || 0), 0)
  const overLimit =
    typeof maxAttachmentBytes === 'number' &&
    selectedItems.some((i) => (i.sizeBytes || 0) > maxAttachmentBytes)

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div
      role="dialog"
      aria-label="Attach from Clipboard"
      data-testid="compose-clipboard-picker"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'var(--fo-bg-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(480px, 100%)',
          maxHeight: 'min(560px, 90vh)',
          background: 'var(--fo-bg-modal)',
          border: '1px solid var(--fo-border)',
          borderRadius: 12,
          boxShadow: 'var(--fo-shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <header
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid var(--fo-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--fo-text-primary)' }}>
              Attach from Clipboard
            </div>
            <div style={{ fontSize: 12, color: 'var(--fo-text-muted)', marginTop: 2 }}>
              {selectable.length === 0
                ? 'No new clipboard attachments to add'
                : `${selectedItems.length} selected · ${formatAttachmentBytes(selectedBytes)}`}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontSize: 16,
              color: 'var(--fo-text-secondary)',
            }}
          >
            ✕
          </button>
        </header>

        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--fo-border-subtle)', display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={selectable.length === 0}
            onClick={() => setSelected(new Set(selectable.map((i) => i.attachmentId)))}
          >
            Select all
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            Deselect all
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 10 }}>
          {items.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--fo-text-muted)', fontSize: 13 }}>
              Clipboard is empty.
            </div>
          ) : selectable.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--fo-text-muted)', fontSize: 13 }}>
              All clipboard attachments are already on this email.
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {selectable.map((item) => {
                const checked = selected.has(item.attachmentId)
                const tooBig =
                  typeof maxAttachmentBytes === 'number' &&
                  (item.sizeBytes || 0) > maxAttachmentBytes
                return (
                  <li key={item.attachmentId}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: `1px solid ${checked ? 'var(--fo-accent)' : 'var(--fo-border)'}`,
                        background: checked ? 'var(--fo-accent-soft)' : 'var(--fo-bg-card)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(item.attachmentId)}
                        style={{ marginTop: 2 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: 'var(--fo-text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.filename}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 2 }}>
                          {formatAttachmentBytes(item.sizeBytes || 0)}
                          {tooBig ? ' · exceeds provider limit' : ''}
                        </div>
                        {item.sourceSubject && (
                          <div
                            style={{
                              fontSize: 10,
                              color: 'var(--fo-text-secondary)',
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.sourceSubject}
                          </div>
                        )}
                      </div>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          {items
            .filter((i) => alreadyAttachedIds.has(i.attachmentId))
            .map((item) => (
              <div
                key={`attached-${item.attachmentId}`}
                style={{
                  marginTop: 6,
                  padding: '6px 10px',
                  fontSize: 11,
                  color: 'var(--fo-text-muted)',
                  borderRadius: 6,
                  background: 'var(--fo-bg-muted)',
                }}
              >
                Already attached: {item.filename}
              </div>
            ))}
        </div>

        <footer
          style={{
            padding: '12px 14px',
            borderTop: '1px solid var(--fo-border)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            background: 'var(--fo-bg-nested)',
          }}
        >
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="compose-clipboard-attach-selected"
            disabled={selectedItems.length === 0 || overLimit}
            title={overLimit ? 'One or more files exceed the attachment size limit' : undefined}
            onClick={() => {
              onAttach(selectedItems)
              onClose()
            }}
          >
            Attach selected ({selectedItems.length})
          </button>
        </footer>
      </div>
    </div>
  )
}
