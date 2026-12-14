import { useState, type MouseEvent } from 'react'
import { type StoredAttachment } from '../api'
import {
  appendCopiedAttachments,
  describeClipboardAddResult,
  type CopiedAttachmentRef,
} from '../attachment-clipboard'

export type CopyAttachmentMeta = {
  userId?: string
  sourceSubject?: string | null
  sourceJobLabel?: string | null
}

type Props = {
  workspaceId: string
  attachment: Pick<
    StoredAttachment,
    'id' | 'filename' | 'mimeType' | 'sizeBytes' | 'uploadStatus'
  > & { sourceEmailMessageId?: string; isInline?: boolean }
  sourceEmailMessageId: string
  /** @deprecated Copy is always additive; kept for call-site compatibility. */
  appendOnCopy?: boolean
  meta?: CopyAttachmentMeta
  onCopied?: (message: string) => void
}

function toRef(
  workspaceId: string,
  sourceEmailMessageId: string,
  attachment: Props['attachment'],
  meta?: CopyAttachmentMeta
): CopiedAttachmentRef {
  return {
    attachmentId: attachment.id,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    sourceEmailMessageId,
    workspaceId,
    userId: meta?.userId,
    sourceSubject: meta?.sourceSubject ?? null,
    sourceJobLabel: meta?.sourceJobLabel ?? null,
  }
}

/** Direct Copy control — adds attachment ref to the ForgeOps Attachment Clipboard (additive). */
export function AttachmentActionMenu({
  workspaceId,
  attachment,
  sourceEmailMessageId,
  meta,
  onCopied,
}: Props) {
  const [flash, setFlash] = useState<string | null>(null)
  const canCopy = attachment.uploadStatus === 'UPLOADED'

  const handleCopy = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!canCopy) return
    const result = appendCopiedAttachments([
      toRef(workspaceId, sourceEmailMessageId, attachment, meta),
    ])
    const message = describeClipboardAddResult(result)
    setFlash(message)
    onCopied?.(message)
    window.setTimeout(() => setFlash(null), 2400)
  }

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        disabled={!canCopy}
        aria-label="Copy attachment to clipboard"
        title={
          canCopy
            ? 'Add to Attachment Clipboard (does not replace existing items)'
            : 'Attachment is not available in storage yet'
        }
        onClick={handleCopy}
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: canCopy ? 'var(--fo-info)' : 'var(--fo-text-muted)',
          background: canCopy ? 'var(--fo-bg-card)' : 'transparent',
          border: canCopy ? '1px solid var(--fo-info-bg)' : '1px solid transparent',
          borderRadius: 4,
          cursor: canCopy ? 'pointer' : 'not-allowed',
          padding: '3px 8px',
          lineHeight: 1.2,
          minHeight: 28,
        }}
      >
        Copy
      </button>
      {flash && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: 4,
            zIndex: 60,
            whiteSpace: 'nowrap',
            maxWidth: 280,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            padding: '4px 8px',
            fontSize: 11,
            background: 'var(--fo-btn-primary-bg)',
            color: 'var(--fo-btn-primary-fg)',
            borderRadius: 4,
            boxShadow: 'var(--fo-shadow)',
          }}
        >
          {flash}
        </div>
      )}
    </div>
  )
}

/** Eligible for Copy All: uploaded and not decorative inline images. */
export function isCopyAllEligible(
  a: Pick<StoredAttachment, 'uploadStatus' | 'mimeType'> & { isInline?: boolean }
): boolean {
  if (a.uploadStatus !== 'UPLOADED') return false
  if (a.isInline && (a.mimeType ?? '').toLowerCase().startsWith('image/')) return false
  return true
}

export function CopyAllAttachmentsButton({
  workspaceId,
  sourceEmailMessageId,
  attachments,
  meta,
  onCopied,
}: {
  workspaceId: string
  sourceEmailMessageId: string
  attachments: Array<
    Pick<StoredAttachment, 'id' | 'filename' | 'mimeType' | 'sizeBytes' | 'uploadStatus'> & {
      isInline?: boolean
    }
  >
  meta?: CopyAttachmentMeta
  onCopied?: (message: string) => void
}) {
  const eligible = attachments.filter(isCopyAllEligible)
  if (eligible.length < 2) return null
  return (
    <button
      type="button"
      onClick={() => {
        const result = appendCopiedAttachments(
          eligible.map((a) => toRef(workspaceId, sourceEmailMessageId, a, meta))
        )
        const message = describeClipboardAddResult(result, { allAttempted: eligible.length })
        onCopied?.(message)
      }}
      style={{
        background: 'none',
        border: 'none',
        color: 'var(--fo-info)',
        fontSize: 11,
        cursor: 'pointer',
        padding: '4px 0',
        fontFamily: 'inherit',
      }}
    >
      Copy all attachments ({eligible.length})
    </button>
  )
}
