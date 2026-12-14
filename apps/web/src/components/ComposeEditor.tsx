import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'
import { useEffect, useRef, useState, useCallback, type ClipboardEvent, type CSSProperties } from 'react'
import { businessSubtypeComposeOptions } from '@forgeops/shared/business-subtypes'
import { RecipientField } from './RecipientField'
import { ComposeClipboardPicker } from './ComposeClipboardPicker'
import {
  disarmAttachmentClipboardPaste,
  getCopiedAttachments,
  isAttachmentClipboardPasteArmed,
  subscribeAttachmentClipboard,
  type CopiedAttachmentRef,
} from '../attachment-clipboard'
import {
  clearComposeSession,
  composeSessionHasMeaningfulContent,
  loadComposeSession,
  saveComposeSession,
  type ComposeSessionState,
} from '../compose-session'

export interface SendableMailboxOption {
  id: string
  email: string
  displayName: string | null
  provider: string
}

export interface ComposeSendPayload {
  inboxConnectionId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  html: string
  files: File[]
  existingAttachmentIds: string[]
  /** Canonical business subtype key (e.g. ESTIMATE_QUOTE, GENERAL). */
  businessTypeKey: string
  /** When sending from a saved draft, delete it after successful send. */
  savedDraftId?: string | null
}

export interface ComposeDraftSavePayload {
  draftId: string | null
  inboxConnectionId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  html: string
  files: File[]
  existingAttachmentIds: string[]
  keepDraftAttachmentIds: string[]
  businessTypeKey: string
}

export interface ComposeExistingAttachment {
  id: string
  filename: string
  sizeBytes: number
  mimeType?: string
  /** Uploaded as part of a saved draft (not an EmailAttachment). */
  fromDraft?: boolean
}

interface Props {
  workspaceId: string
  userId?: string
  sendableMailboxes: SendableMailboxOption[]
  mailboxesLoading?: boolean
  onSend: (payload: ComposeSendPayload) => void | Promise<void>
  sending?: boolean
  sendError?: string | null
  sendLabel?: string
  /** Close composer while preserving unfinished composition (no confirm). */
  onClose?: () => void
  /** @deprecated Alias for onClose (reply/forward). */
  onCancel?: () => void
  /** Explicit discard after optional confirm. */
  onDiscarded?: () => void
  onSaveDraft?: (payload: ComposeDraftSavePayload) => void | Promise<void>
  savingDraft?: boolean
  draftError?: string | null
  /** Persist unfinished composition to localStorage (App compose modal). */
  persistUnfinished?: boolean
  /** Seed from restored session / opened draft (takes precedence over initial*). */
  bootstrap?: Partial<ComposeSessionState> | null
  /** Draft attachment rows already on the server for this saved draft. */
  draftAttachments?: ComposeExistingAttachment[]
  initialTo?: string[]
  initialCc?: string[]
  initialBcc?: string[]
  initialSubject?: string
  initialHtml?: string
  initialBusinessTypeKey?: string
  showRecipients?: boolean
  /** When true, hide From (reply uses current connection outside this editor). */
  hideFrom?: boolean
  fixedConnectionId?: string
  /** Forward: original non-inline attachments (included by default). */
  existingAttachments?: ComposeExistingAttachment[]
  /** Max bytes per new file (client-side gate). Default 3MB (Outlook Graph simple limit). */
  maxAttachmentBytes?: number
  compact?: boolean
}

const btnStyle = (active: boolean): CSSProperties => ({
  padding: '3px 6px',
  border: active ? '1px solid var(--fo-border-strong)' : '1px solid var(--fo-border)',
  borderRadius: 3,
  background: active ? 'var(--fo-border-subtle)' : 'var(--fo-bg-card)',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: active ? 600 : 400,
  lineHeight: 1,
  color: 'var(--fo-text-primary)',
  minHeight: 28,
  minWidth: 28,
})

const BLOCKED_EXT = new Set([
  '.exe', '.bat', '.cmd', '.scr', '.msi', '.com', '.vbs', '.js', '.ps1', '.sh', '.pif', '.ws', '.wsf',
])

const DEFAULT_MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024

const ACCEPT_TYPES =
  '.pdf,.docx,.xlsx,.xls,.csv,.txt,.zip,.png,.jpg,.jpeg,.gif,.webp,.pptx,.rtf,.json,.xml,' +
  'application/pdf,text/csv,text/plain,application/zip,image/*'

const emptyHtml = (html: string) => {
  const text = html
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length === 0
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function getExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i).toLowerCase() : ''
}

function resolveBootstrap(props: Props): {
  fromId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  html: string
  businessTypeKey: string
  savedDraftId: string | null
  existingIds: string[]
  existingMeta: ComposeExistingAttachment[]
} {
  const boot = props.bootstrap
  if (boot) {
    return {
      fromId: boot.inboxConnectionId || props.fixedConnectionId || '',
      to: boot.to ?? props.initialTo ?? [],
      cc: boot.cc ?? props.initialCc ?? [],
      bcc: boot.bcc ?? props.initialBcc ?? [],
      subject: boot.subject ?? props.initialSubject ?? '',
      html: boot.bodyHtml ?? props.initialHtml ?? '',
      businessTypeKey: boot.businessTypeKey || props.initialBusinessTypeKey || 'GENERAL',
      savedDraftId: boot.savedDraftId ?? null,
      existingIds: boot.existingAttachmentIds ?? [],
      existingMeta: boot.existingAttachments ?? [],
    }
  }
  return {
    fromId: props.fixedConnectionId || '',
    to: props.initialTo ?? [],
    cc: props.initialCc ?? [],
    bcc: props.initialBcc ?? [],
    subject: props.initialSubject ?? '',
    html: props.initialHtml ?? '',
    businessTypeKey: props.initialBusinessTypeKey || 'GENERAL',
    savedDraftId: null,
    existingIds: (props.existingAttachments ?? []).map((a) => a.id),
    existingMeta: [],
  }
}

export function ComposeEditor({
  workspaceId,
  userId,
  sendableMailboxes,
  mailboxesLoading,
  onSend,
  sending,
  sendError,
  sendLabel,
  onClose,
  onCancel,
  onDiscarded,
  onSaveDraft,
  savingDraft,
  draftError,
  persistUnfinished = false,
  bootstrap = null,
  draftAttachments = [],
  initialTo,
  initialCc,
  initialBcc,
  initialSubject,
  initialHtml,
  initialBusinessTypeKey,
  showRecipients = true,
  hideFrom = false,
  fixedConnectionId,
  existingAttachments = [],
  maxAttachmentBytes = DEFAULT_MAX_ATTACHMENT_BYTES,
  compact = true,
}: Props) {
  const seed = resolveBootstrap({
    workspaceId,
    userId,
    sendableMailboxes,
    onSend,
    bootstrap,
    fixedConnectionId,
    initialTo,
    initialCc,
    initialBcc,
    initialSubject,
    initialHtml,
    initialBusinessTypeKey,
    existingAttachments,
  })

  const [fromId, setFromId] = useState(seed.fromId)
  const [to, setTo] = useState<string[]>(seed.to)
  const [cc, setCc] = useState<string[]>(seed.cc)
  const [bcc, setBcc] = useState<string[]>(seed.bcc)
  const [showCc, setShowCc] = useState(seed.cc.length > 0)
  const [showBcc, setShowBcc] = useState(seed.bcc.length > 0)
  const [subject, setSubject] = useState(seed.subject)
  const [files, setFiles] = useState<File[]>([])
  const [pastedExisting, setPastedExisting] = useState<ComposeExistingAttachment[]>(() => {
    const fromBoot = seed.existingMeta.filter(
      (a) => !existingAttachments.some((e) => e.id === a.id) && !draftAttachments.some((d) => d.id === a.id)
    )
    return fromBoot
  })
  const [includedExistingIds, setIncludedExistingIds] = useState<Set<string>>(
    () => new Set([
      ...existingAttachments.map((a) => a.id),
      ...seed.existingIds,
      ...draftAttachments.map((a) => a.id),
    ])
  )
  const [keptDraftAttachmentIds, setKeptDraftAttachmentIds] = useState<Set<string>>(
    () => new Set(draftAttachments.map((a) => a.id))
  )
  const [savedDraftId] = useState<string | null>(seed.savedDraftId)
  const [clipboardCount, setClipboardCount] = useState(() => getCopiedAttachments(workspaceId).length)
  const [clipboardPickerOpen, setClipboardPickerOpen] = useState(false)
  const [localError, setLocalError] = useState('')
  const [businessTypeKey, setBusinessTypeKey] = useState(seed.businessTypeKey)
  const [discardConfirm, setDiscardConfirm] = useState(false)
  const composeTypeOptions = businessSubtypeComposeOptions()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sendingLock = useRef(false)
  const draftLock = useRef(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hydratedHtml = useRef(false)
  /** When true, unmount must not re-write unfinished session (send / save draft / discard). */
  const skipUnfinishedFlushRef = useRef(false)

  useEffect(() => {
    setIncludedExistingIds((prev) => {
      const next = new Set(prev)
      for (const a of existingAttachments) next.add(a.id)
      for (const a of draftAttachments) next.add(a.id)
      return next
    })
    setKeptDraftAttachmentIds((prev) => {
      const next = new Set(prev)
      for (const a of draftAttachments) next.add(a.id)
      return next
    })
  }, [existingAttachments, draftAttachments])

  useEffect(() => {
    const sync = () => setClipboardCount(getCopiedAttachments(workspaceId).length)
    sync()
    return subscribeAttachmentClipboard(sync)
  }, [workspaceId])

  const applyCopiedRefs = useCallback((refs: CopiedAttachmentRef[]) => {
    if (refs.length === 0) return 0
    let added = 0
    setPastedExisting((prev) => {
      const byId = new Map(prev.map((a) => [a.id, a]))
      for (const ref of refs) {
        if (byId.has(ref.attachmentId)) continue
        if (existingAttachments.some((a) => a.id === ref.attachmentId)) continue
        if (draftAttachments.some((a) => a.id === ref.attachmentId)) continue
        byId.set(ref.attachmentId, {
          id: ref.attachmentId,
          filename: ref.filename,
          sizeBytes: ref.sizeBytes,
          mimeType: ref.mimeType,
        })
        added += 1
      }
      return [...byId.values()]
    })
    setIncludedExistingIds((prev) => {
      const next = new Set(prev)
      for (const ref of refs) next.add(ref.attachmentId)
      return next
    })
    setLocalError('')
    return added
  }, [existingAttachments, draftAttachments])

  const openClipboardPicker = useCallback(() => {
    const refs = getCopiedAttachments(workspaceId)
    if (refs.length === 0) {
      setLocalError('Clipboard is empty. Copy attachments from emails first.')
      return
    }
    setClipboardPickerOpen(true)
  }, [workspaceId])

  const applyCopiedRefsRef = useRef(applyCopiedRefs)
  applyCopiedRefsRef.current = applyCopiedRefs
  const workspaceIdRef = useRef(workspaceId)
  workspaceIdRef.current = workspaceId

  useEffect(() => {
    if (fixedConnectionId) {
      setFromId(fixedConnectionId)
      return
    }
    if (sendableMailboxes.length === 1) {
      setFromId(sendableMailboxes[0]!.id)
    } else if (sendableMailboxes.length > 1) {
      setFromId((prev) =>
        sendableMailboxes.some((m) => m.id === prev) ? prev : (prev || sendableMailboxes[0]!.id)
      )
    } else {
      setFromId('')
    }
  }, [sendableMailboxes, fixedConnectionId])

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } }),
      Placeholder.configure({ placeholder: 'Write your message...' })
    ],
    content: seed.html || '',
    editorProps: {
      attributes: {
        style: compact
          ? 'min-height: 100%; outline: none; padding: 10px 12px; font-size: 14px; line-height: 1.55; color: inherit;'
          : 'min-height: min(300px, 42vh); outline: none; padding: 12px; font-size: 14px; line-height: 1.6;',
      },
      handleDOMEvents: {
        paste: () => {
          if (!isAttachmentClipboardPasteArmed()) return false
          const refs = getCopiedAttachments(workspaceIdRef.current)
          if (refs.length === 0) return false
          applyCopiedRefsRef.current(refs)
          disarmAttachmentClipboardPaste()
          return false
        },
      },
    }
  })

  useEffect(() => {
    if (!editor || hydratedHtml.current) return
    if (seed.html) {
      editor.commands.setContent(seed.html, { emitUpdate: false })
    }
    hydratedHtml.current = true
  }, [editor, seed.html])

  const buildSessionSnapshot = useCallback((): ComposeSessionState => {
    const html = editor?.getHTML() ?? seed.html ?? ''
    const draftIds = [...keptDraftAttachmentIds]
    const emailAttIds = [...includedExistingIds].filter((id) => !keptDraftAttachmentIds.has(id))
    const meta: ComposeExistingAttachment[] = [
      ...existingAttachments,
      ...draftAttachments.filter((d) => keptDraftAttachmentIds.has(d.id)),
      ...pastedExisting,
    ].filter((a) => includedExistingIds.has(a.id) || keptDraftAttachmentIds.has(a.id))
    return {
      inboxConnectionId: hideFrom ? (fixedConnectionId || fromId) : fromId,
      to,
      cc,
      bcc,
      subject,
      bodyHtml: html,
      businessTypeKey,
      existingAttachmentIds: [...new Set([...emailAttIds, ...draftIds])],
      existingAttachments: meta.map((a) => ({
        id: a.id,
        filename: a.filename,
        sizeBytes: a.sizeBytes,
        mimeType: a.mimeType,
      })),
      savedDraftId,
      updatedAt: Date.now(),
    }
  }, [
    editor, seed.html, keptDraftAttachmentIds, includedExistingIds, existingAttachments,
    draftAttachments, pastedExisting, hideFrom, fixedConnectionId, fromId, to, cc, bcc,
    subject, businessTypeKey, savedDraftId,
  ])

  const flushUnfinishedRef = useRef<() => void>(() => {})
  flushUnfinishedRef.current = () => {
    if (skipUnfinishedFlushRef.current) return
    if (!persistUnfinished || !userId || !workspaceId) return
    const snap = buildSessionSnapshot()
    // Local File blobs are not durable across refresh; still keep session metadata.
    if (composeSessionHasMeaningfulContent(snap) || files.length > 0) {
      saveComposeSession({ workspaceId, userId, data: snap })
    } else {
      clearComposeSession({ workspaceId, userId })
    }
  }

  // Persist unfinished composition (debounced). Never creates a saved draft.
  useEffect(() => {
    if (!persistUnfinished || !userId || !workspaceId) return
    if (persistTimer.current) clearTimeout(persistTimer.current)
    persistTimer.current = setTimeout(() => {
      flushUnfinishedRef.current()
    }, 400)
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
    }
  }, [
    persistUnfinished, userId, workspaceId, buildSessionSnapshot, files.length,
    to, cc, bcc, subject, businessTypeKey, fromId, includedExistingIds, savedDraftId,
  ])

  // Also flush on editor updates
  useEffect(() => {
    if (!editor || !persistUnfinished || !userId) return
    const onUpdate = () => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
      persistTimer.current = setTimeout(() => {
        flushUnfinishedRef.current()
      }, 400)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
    }
  }, [editor, persistUnfinished, userId, workspaceId])

  // Flush immediately on unmount (close / minimize hide) so reopen restores latest text.
  useEffect(() => {
    if (!persistUnfinished) return
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
      flushUnfinishedRef.current()
    }
  }, [persistUnfinished])

  const noMailbox = !mailboxesLoading && sendableMailboxes.length === 0 && !hideFrom
  const selectedMailbox = sendableMailboxes.find((m) => m.id === fromId) ?? null
  const canSend =
    !sending &&
    !savingDraft &&
    !mailboxesLoading &&
    !noMailbox &&
    Boolean(fromId || hideFrom) &&
    (!showRecipients || to.length > 0) &&
    subject.trim().length > 0

  const canSaveDraft =
    Boolean(onSaveDraft) &&
    !sending &&
    !savingDraft &&
    !mailboxesLoading &&
    !noMailbox &&
    Boolean(fromId || hideFrom)

  const handleSend = async () => {
    if (!editor || sendingLock.current || !canSend) return
    const connectionId = hideFrom ? fixedConnectionId : fromId
    if (!connectionId) {
      setLocalError('Select a From mailbox before sending.')
      return
    }
    if (showRecipients && to.length === 0) {
      setLocalError('Add at least one recipient.')
      return
    }
    if (!subject.trim()) {
      setLocalError('Subject is required.')
      return
    }
    sendingLock.current = true
    setLocalError('')
    try {
      const emailAttIds = [...includedExistingIds].filter((id) => !keptDraftAttachmentIds.has(id))
      await onSend({
        inboxConnectionId: connectionId,
        to,
        cc,
        bcc,
        subject: subject.trim(),
        html: editor.getHTML(),
        files,
        existingAttachmentIds: emailAttIds,
        businessTypeKey,
        savedDraftId,
      })
      skipUnfinishedFlushRef.current = true
      if (persistUnfinished && userId) {
        clearComposeSession({ workspaceId, userId })
      }
    } finally {
      sendingLock.current = false
    }
  }

  const handleSaveDraft = async () => {
    if (!editor || !onSaveDraft || draftLock.current || !canSaveDraft) return
    const connectionId = hideFrom ? fixedConnectionId : fromId
    if (!connectionId) {
      setLocalError('Select a From mailbox before saving a draft.')
      return
    }
    draftLock.current = true
    setLocalError('')
    try {
      const emailAttIds = [...includedExistingIds].filter((id) => !keptDraftAttachmentIds.has(id))
      await onSaveDraft({
        draftId: savedDraftId,
        inboxConnectionId: connectionId,
        to,
        cc,
        bcc,
        subject,
        html: editor.getHTML(),
        files,
        existingAttachmentIds: emailAttIds,
        keepDraftAttachmentIds: [...keptDraftAttachmentIds],
        businessTypeKey,
      })
      // Parent remounts a blank composer; do not flush this content back on unmount.
      skipUnfinishedFlushRef.current = true
      if (persistUnfinished && userId) {
        clearComposeSession({ workspaceId, userId })
      }
      setFiles([])
    } finally {
      draftLock.current = false
    }
  }

  const closePreserving = onClose ?? onCancel

  const performDiscard = () => {
    skipUnfinishedFlushRef.current = true
    if (persistUnfinished && userId) {
      clearComposeSession({ workspaceId, userId })
    }
    setDiscardConfirm(false)
    onDiscarded?.()
    closePreserving?.()
  }

  const handleDiscardClick = () => {
    const snap = buildSessionSnapshot()
    if (composeSessionHasMeaningfulContent(snap) || files.length > 0) {
      setDiscardConfirm(true)
      return
    }
    performDiscard()
  }

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list)
    const next: File[] = []
    for (const file of incoming) {
      const ext = getExt(file.name)
      if (BLOCKED_EXT.has(ext)) {
        setLocalError(`File type ${ext} is not allowed`)
        continue
      }
      if (file.size > maxAttachmentBytes) {
        setLocalError(
          `"${file.name}" exceeds the ${formatBytes(maxAttachmentBytes)} attachment limit`
        )
        continue
      }
      next.push(file)
    }
    if (next.length) {
      setFiles((prev) => [...prev, ...next])
      if (!BLOCKED_EXT.has(getExt(next[0]!.name))) setLocalError('')
    }
  }

  const addLink = () => {
    if (!editor) return
    const url = prompt('Enter URL:')
    if (url) {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    }
  }

  if (!editor) return null

  const allExistingForUi = [
    ...existingAttachments,
    ...draftAttachments.filter((d) => keptDraftAttachmentIds.has(d.id)),
    ...pastedExisting.filter(
      (p) =>
        !existingAttachments.some((e) => e.id === p.id) &&
        !draftAttachments.some((d) => d.id === p.id)
    ),
  ]

  const handleComposerPaste = (e: ClipboardEvent) => {
    if (!isAttachmentClipboardPasteArmed()) return
    const refs = getCopiedAttachments(workspaceId)
    if (refs.length === 0) return
    applyCopiedRefs(refs)
    disarmAttachmentClipboardPaste()
    void e
  }

  const rowLabel: CSSProperties = {
    fontSize: 12,
    color: 'var(--fo-text-muted)',
    fontWeight: 600,
    width: 36,
    flexShrink: 0,
    textAlign: 'right',
  }

  const ccBccToggles = (
    <div style={{ display: 'flex', gap: 2, flexShrink: 0, paddingTop: 2 }}>
      {!showCc && (
        <button
          type="button"
          onClick={() => setShowCc(true)}
          title="Add Cc"
          disabled={noMailbox || sending}
          style={{
            background: 'none', border: 'none', color: 'var(--fo-accent)',
            cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '4px 6px',
          }}
        >
          Cc
        </button>
      )}
      {!showBcc && (
        <button
          type="button"
          onClick={() => setShowBcc(true)}
          title="Add Bcc"
          disabled={noMailbox || sending}
          style={{
            background: 'none', border: 'none', color: 'var(--fo-accent)',
            cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '4px 6px',
          }}
        >
          Bcc
        </button>
      )}
    </div>
  )

  return (
    <div
      ref={rootRef}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 2 : 4,
        minHeight: 0,
        flex: 1,
        height: '100%',
      }}
      onPaste={handleComposerPaste}
    >
      {!hideFrom && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: compact ? 2 : 10 }}>
          <label style={{ ...rowLabel, paddingTop: 0 }}>From</label>
          {mailboxesLoading ? (
            <div style={{ fontSize: 13, color: 'var(--fo-text-muted)' }}>Loading authorized mailboxes…</div>
          ) : noMailbox ? (
            <div style={{
              padding: '6px 10px', borderRadius: 6, background: 'var(--fo-warning-bg)', border: '1px solid var(--fo-warning-bg)',
              color: 'var(--fo-warning)', fontSize: 12, lineHeight: 1.4, flex: 1,
            }}>
              Connect and authorize a monitored mailbox to send from ForgeOps.
            </div>
          ) : sendableMailboxes.length === 1 ? (
            <div style={{
              flex: 1, padding: '4px 8px', border: '1px solid var(--fo-border)', borderRadius: 6,
              background: 'var(--fo-bg-subtle)', fontSize: 13, color: 'var(--fo-text-primary)',
            }}>
              {selectedMailbox?.displayName
                ? `${selectedMailbox.displayName} <${selectedMailbox.email}>`
                : selectedMailbox?.email}
            </div>
          ) : (
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              style={{
                flex: 1, padding: '4px 8px', border: '1px solid var(--fo-border)', borderRadius: 6,
                fontSize: 13, background: 'var(--fo-bg-card)', color: 'var(--fo-text-primary)',
              }}
            >
              {sendableMailboxes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName ? `${m.displayName} <${m.email}>` : m.email}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {showRecipients && (
        <>
          <RecipientField
            label="To"
            workspaceId={workspaceId}
            emails={to}
            onChange={setTo}
            disabled={noMailbox || sending}
            compact={compact}
            trailing={compact ? ccBccToggles : undefined}
          />
          {(showCc || cc.length > 0) && (
            <RecipientField
              label="Cc"
              workspaceId={workspaceId}
              emails={cc}
              onChange={(next) => {
                setCc(next)
                if (next.length > 0) setShowCc(true)
              }}
              disabled={noMailbox || sending}
              placeholder="optional"
              compact={compact}
            />
          )}
          {(showBcc || bcc.length > 0) && (
            <RecipientField
              label="Bcc"
              workspaceId={workspaceId}
              emails={bcc}
              onChange={(next) => {
                setBcc(next)
                if (next.length > 0) setShowBcc(true)
              }}
              disabled={noMailbox || sending}
              placeholder="optional"
              compact={compact}
            />
          )}
          {!compact && !showBcc && (
            <button
              type="button"
              onClick={() => setShowBcc(true)}
              style={{
                alignSelf: 'flex-start', background: 'none', border: 'none',
                color: 'var(--fo-accent)', cursor: 'pointer', fontSize: 12, padding: 0, marginBottom: 8,
              }}
            >
              Add Bcc
            </button>
          )}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            marginBottom: compact ? 2 : 10,
          }}>
            <label style={rowLabel}>Subj</label>
            <input
              type="text"
              value={subject}
              disabled={noMailbox || sending}
              onChange={(e) => setSubject(e.target.value)}
              style={{
                flex: 1, padding: compact ? '4px 8px' : '8px 10px',
                border: '1px solid var(--fo-border)', borderRadius: 6, fontSize: 13,
                background: 'var(--fo-bg-card)', color: 'var(--fo-text-primary)',
              }}
            />
          </div>
        </>
      )}

      <div style={{
        marginBottom: compact ? 2 : 10,
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
      }}>
        <label
          htmlFor="compose-email-type"
          style={{ ...rowLabel, width: 'auto' }}
        >
          Type
        </label>
        <select
          id="compose-email-type"
          data-testid="compose-email-type"
          aria-label="Email Type"
          value={businessTypeKey}
          disabled={noMailbox || sending}
          onChange={(e) => setBusinessTypeKey(e.target.value)}
          style={{
            minWidth: 140,
            maxWidth: 220,
            padding: '3px 8px',
            border: '1px solid var(--fo-border)',
            borderRadius: 6,
            fontSize: 12,
            background: 'var(--fo-bg-card)',
            color: 'var(--fo-text-primary)',
          }}
        >
          {composeTypeOptions.map((o) => (
            <option key={o.key} value={o.key}>{o.label}</option>
          ))}
        </select>
      </div>

      <div style={{
        display: 'flex', gap: 2, padding: compact ? '4px 0' : '6px 0',
        borderBottom: '1px solid var(--fo-border-subtle)', flexWrap: 'wrap', flexShrink: 0,
      }}>
        <button type="button" style={btnStyle(editor.isActive('bold'))} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold"><b>B</b></button>
        <button type="button" style={btnStyle(editor.isActive('italic'))} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic"><i>I</i></button>
        <button type="button" style={btnStyle(editor.isActive('underline'))} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline"><u>U</u></button>
        <div style={{ width: 1, background: 'var(--fo-border)', margin: '0 3px' }} />
        <button type="button" style={btnStyle(editor.isActive('bulletList'))} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullet list">•</button>
        <button type="button" style={btnStyle(editor.isActive('orderedList'))} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list">1.</button>
        <button type="button" style={btnStyle(editor.isActive('blockquote'))} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Blockquote">“</button>
        <div style={{ width: 1, background: 'var(--fo-border)', margin: '0 3px' }} />
        <button type="button" style={btnStyle(editor.isActive('link'))} onClick={addLink} title="Insert link">🔗</button>
        <button type="button" style={btnStyle(false)} onClick={() => fileInputRef.current?.click()} title="Upload from computer" disabled={noMailbox || sending}>📎</button>
        {clipboardCount > 0 && (
          <button
            type="button"
            style={btnStyle(false)}
            onClick={openClipboardPicker}
            title="Attach files from the Attachment Clipboard"
            disabled={noMailbox || sending}
            data-testid="compose-attach-from-clipboard"
          >
            Clipboard ({clipboardCount})
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT_TYPES}
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      {clipboardPickerOpen && (
        <ComposeClipboardPicker
          items={getCopiedAttachments(workspaceId)}
          alreadyAttachedIds={new Set([
            ...includedExistingIds,
            ...existingAttachments.map((a) => a.id),
            ...pastedExisting.map((a) => a.id),
          ])}
          maxAttachmentBytes={maxAttachmentBytes}
          onClose={() => setClipboardPickerOpen(false)}
          onAttach={(refs) => {
            applyCopiedRefs(refs)
          }}
        />
      )}

      <div
        style={{
          border: '1px solid var(--fo-border)',
          borderRadius: '0 0 6px 6px',
          background: 'var(--fo-bg-card)',
          flex: 1,
          minHeight: compact ? 160 : 'min(300px, 42vh)',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
        }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files)
        }}
      >
        <EditorContent editor={editor} style={{ flex: 1, minHeight: '100%' }} />
      </div>

      {allExistingForUi.length > 0 && (
        <div style={{ marginTop: 4, flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {allExistingForUi.map((att) => {
              const isDraftAtt = draftAttachments.some((d) => d.id === att.id) || att.fromDraft
              const included = isDraftAtt
                ? keptDraftAttachmentIds.has(att.id)
                : includedExistingIds.has(att.id)
              const fromForward = existingAttachments.some((e) => e.id === att.id)
              return (
                <div
                  key={att.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px',
                    border: `1px solid ${included ? 'var(--fo-info-bg)' : 'var(--fo-border)'}`,
                    borderRadius: 4,
                    background: included ? 'var(--fo-accent-soft)' : 'var(--fo-bg-subtle)',
                    fontSize: 12,
                    opacity: included ? 1 : 0.55,
                  }}
                >
                  📎 {att.filename}
                  <span style={{ color: 'var(--fo-text-muted)' }}>({formatBytes(att.sizeBytes)})</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (isDraftAtt) {
                        setKeptDraftAttachmentIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(att.id)) next.delete(att.id)
                          else next.add(att.id)
                          return next
                        })
                      } else if (fromForward) {
                        setIncludedExistingIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(att.id)) next.delete(att.id)
                          else next.add(att.id)
                          return next
                        })
                      } else {
                        setPastedExisting((prev) => prev.filter((p) => p.id !== att.id))
                        setIncludedExistingIds((prev) => {
                          const next = new Set(prev)
                          next.delete(att.id)
                          return next
                        })
                      }
                    }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--fo-accent)', padding: 0 }}
                  >
                    {included ? 'Remove' : 'Include'}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {files.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, flexShrink: 0 }}>
          {files.map((f, i) => (
            <div key={`${f.name}-${i}`} style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px',
              border: '1px solid var(--fo-border)', borderRadius: 4, background: 'var(--fo-bg-subtle)', fontSize: 12
            }}>
              📎 {f.name}
              <span style={{ color: 'var(--fo-text-muted)' }}>({formatBytes(f.size)})</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                disabled={sending || savingDraft}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: 'var(--fo-text-muted)', padding: 0 }}
              >
                &times;
              </button>
            </div>
          ))}
        </div>
      )}

      {(localError || sendError || draftError) && (
        <div style={{
          marginTop: 4, padding: '6px 10px', borderRadius: 6, flexShrink: 0,
          background: 'var(--fo-danger-bg)', color: 'var(--fo-danger)', fontSize: 13,
        }}>
          {localError || sendError || draftError}
        </div>
      )}

      {discardConfirm && (
        <div style={{
          marginTop: 6, padding: 10, borderRadius: 8, flexShrink: 0,
          border: '1px solid var(--fo-border)', background: 'var(--fo-bg-elevated)',
        }}>
          <div style={{ fontSize: 13, color: 'var(--fo-text-primary)', marginBottom: 8 }}>
            Discard this email? Unfinished content will be permanently cleared.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => setDiscardConfirm(false)}>
              Keep editing
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={performDiscard}
              style={{ background: 'var(--fo-danger)', borderColor: 'var(--fo-danger)' }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <div style={{
        display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
        paddingTop: 8, flexShrink: 0,
      }}>
        <button
          className="btn btn-primary"
          onClick={() => void handleSend()}
          disabled={!canSend}
          style={{ minHeight: 40 }}
        >
          {sending ? 'Sending...' : sendLabel ?? 'Send'}
        </button>
        {onSaveDraft && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void handleSaveDraft()}
            disabled={!canSaveDraft}
            data-testid="compose-save-draft"
            style={{ minHeight: 40 }}
          >
            {savingDraft ? 'Saving…' : 'Save as Draft'}
          </button>
        )}
        <button
          type="button"
          onClick={handleDiscardClick}
          disabled={sending || savingDraft}
          title="Discard"
          aria-label="Discard"
          data-testid="compose-discard"
          style={{
            marginLeft: 'auto', background: 'none', border: '1px solid var(--fo-border)',
            borderRadius: 6, cursor: 'pointer', fontSize: 16, color: 'var(--fo-text-muted)',
            minWidth: 40, minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          🗑
        </button>
      </div>
    </div>
  )
}

export function useComposeSessionRestore(workspaceId: string, userId: string | undefined) {
  if (!userId) return null
  return loadComposeSession({ workspaceId, userId })
}

void emptyHtml
