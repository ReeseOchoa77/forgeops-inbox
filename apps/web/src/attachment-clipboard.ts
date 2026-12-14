/**
 * ForgeOps Attachment Clipboard — application-wide, additive, reference-only.
 *
 * Persistence: browser localStorage (survives refresh + new sessions on this device).
 * Scoped by authenticated userId + workspaceId. Never stores binaries, OAuth tokens,
 * or signed URLs. Server re-authorizes on download/send.
 *
 * Independent of the OS clipboard. Cmd/Ctrl+V only attaches when pasteArmed.
 */

export type CopiedAttachmentRef = {
  attachmentId: string
  filename: string
  mimeType: string
  sizeBytes: number
  sourceEmailMessageId: string
  workspaceId: string
  /** Authenticated user who copied (tenant/user isolation). */
  userId?: string
  sourceSubject?: string | null
  sourceJobLabel?: string | null
  copiedAt?: number
}

export type ClipboardAddResult = {
  added: CopiedAttachmentRef[]
  skippedDuplicates: CopiedAttachmentRef[]
  addedCount: number
  skippedCount: number
}

type ClipboardState = {
  items: CopiedAttachmentRef[]
  /** When true, the next Cmd/Ctrl+V in a composer will attach clipboard items. */
  pasteArmed: boolean
  updatedAt: number
}

const STORAGE_KEY = 'forgeops.attachmentClipboard.v2'
const LEGACY_SESSION_KEY = 'forgeops.attachmentClipboard.v1'

type Listener = () => void
const listeners = new Set<Listener>()

function emptyState(): ClipboardState {
  return { items: [], pasteArmed: false, updatedAt: 0 }
}

function sanitizeItems(items: unknown): CopiedAttachmentRef[] {
  if (!Array.isArray(items)) return []
  return items.filter(
    (i): i is CopiedAttachmentRef =>
      Boolean(
        i &&
          typeof i === 'object' &&
          typeof (i as CopiedAttachmentRef).attachmentId === 'string' &&
          typeof (i as CopiedAttachmentRef).filename === 'string' &&
          typeof (i as CopiedAttachmentRef).workspaceId === 'string'
      )
  )
}

function readRaw(): ClipboardState {
  if (typeof localStorage === 'undefined' && typeof sessionStorage === 'undefined') {
    return emptyState()
  }
  try {
    const raw =
      (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(LEGACY_SESSION_KEY)) ||
      null
    if (!raw) return emptyState()
    const parsed = JSON.parse(raw) as ClipboardState
    if (!parsed || !Array.isArray(parsed.items)) return emptyState()
    return {
      items: sanitizeItems(parsed.items),
      pasteArmed: Boolean(parsed.pasteArmed),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    }
  } catch {
    return emptyState()
  }
}

function writeState(next: ClipboardState) {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* quota */
    }
  }
  // Keep legacy key cleared so stale replace-mode data cannot resurrect.
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(LEGACY_SESSION_KEY)
    } catch {
      /* ignore */
    }
  }
  for (const l of listeners) l()
}

export function subscribeAttachmentClipboard(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getAttachmentClipboard(): ClipboardState {
  return readRaw()
}

function normalizeScope(
  workspaceIdOrOpts?: string | { workspaceId?: string; userId?: string }
): { workspaceId?: string; userId?: string } {
  if (typeof workspaceIdOrOpts === 'string') return { workspaceId: workspaceIdOrOpts }
  return workspaceIdOrOpts ?? {}
}

/** Pass workspaceId string or `{ workspaceId, userId }` for scoped listing. */
export function getCopiedAttachments(
  workspaceIdOrOpts?: string | { workspaceId?: string; userId?: string }
): CopiedAttachmentRef[] {
  const { workspaceId, userId } = normalizeScope(workspaceIdOrOpts)
  return readRaw().items.filter((i) => {
    if (workspaceId && i.workspaceId !== workspaceId) return false
    if (userId && i.userId && i.userId !== userId) return false
    if (userId && !i.userId) return true // legacy rows without userId
    return true
  })
}

export function hasCopiedAttachment(
  attachmentId: string,
  workspaceIdOrOpts?: string | { workspaceId?: string; userId?: string }
): boolean {
  return getCopiedAttachments(workspaceIdOrOpts).some((i) => i.attachmentId === attachmentId)
}

export function attachmentClipboardCount(
  workspaceIdOrOpts?: string | { workspaceId?: string; userId?: string }
): number {
  return getCopiedAttachments(workspaceIdOrOpts).length
}

export function attachmentClipboardTotalBytes(
  workspaceIdOrOpts?: string | { workspaceId?: string; userId?: string }
): number {
  return getCopiedAttachments(workspaceIdOrOpts).reduce((sum, i) => sum + (i.sizeBytes || 0), 0)
}

export function formatAttachmentBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Additive copy (default). Preserves existing items; dedupes by attachmentId.
 * Returns which refs were newly added vs already present.
 */
export function appendCopiedAttachments(refs: CopiedAttachmentRef[]): ClipboardAddResult {
  if (refs.length === 0) {
    return { added: [], skippedDuplicates: [], addedCount: 0, skippedCount: 0 }
  }
  const prev = readRaw()
  const byId = new Map(prev.items.map((i) => [i.attachmentId, i]))
  const added: CopiedAttachmentRef[] = []
  const skippedDuplicates: CopiedAttachmentRef[] = []
  const now = Date.now()
  for (const ref of refs) {
    if (byId.has(ref.attachmentId)) {
      skippedDuplicates.push(ref)
      continue
    }
    const nextRef: CopiedAttachmentRef = {
      ...ref,
      copiedAt: ref.copiedAt ?? now,
    }
    byId.set(ref.attachmentId, nextRef)
    added.push(nextRef)
  }
  if (added.length > 0) {
    writeState({
      items: [...byId.values()],
      pasteArmed: true,
      updatedAt: now,
    })
  } else if (skippedDuplicates.length > 0) {
    // Still arm paste so composer keyboard paste works for existing set.
    writeState({
      ...prev,
      pasteArmed: true,
      updatedAt: prev.updatedAt || now,
    })
  }
  return {
    added,
    skippedDuplicates,
    addedCount: added.length,
    skippedCount: skippedDuplicates.length,
  }
}

/**
 * Additive single-attachment copy (replaces historical replace-mode behavior).
 */
export function copyAttachmentToClipboard(ref: CopiedAttachmentRef): ClipboardAddResult {
  return appendCopiedAttachments([ref])
}

export function removeCopiedAttachment(attachmentId: string): boolean {
  const prev = readRaw()
  const nextItems = prev.items.filter((i) => i.attachmentId !== attachmentId)
  if (nextItems.length === prev.items.length) return false
  writeState({
    items: nextItems,
    pasteArmed: nextItems.length > 0 ? prev.pasteArmed : false,
    updatedAt: Date.now(),
  })
  return true
}

export function clearAttachmentClipboard(opts?: {
  workspaceId?: string
  userId?: string
}): void {
  const { workspaceId, userId } = opts ?? {}
  if (!workspaceId && !userId) {
    writeState(emptyState())
    return
  }
  const prev = readRaw()
  const nextItems = prev.items.filter((i) => {
    if (workspaceId && i.workspaceId === workspaceId) {
      if (!userId) return false
      if (!i.userId || i.userId === userId) return false
    }
    if (userId && i.userId === userId && (!workspaceId || i.workspaceId === workspaceId)) {
      return false
    }
    return true
  })
  writeState({
    items: nextItems,
    pasteArmed: nextItems.length > 0 ? prev.pasteArmed : false,
    updatedAt: Date.now(),
  })
}

/** After a keyboard paste into the composer, disarm so ordinary text pastes don't re-attach. */
export function disarmAttachmentClipboardPaste(): void {
  const prev = readRaw()
  if (!prev.pasteArmed) return
  writeState({ ...prev, pasteArmed: false })
}

export function isAttachmentClipboardPasteArmed(): boolean {
  return readRaw().pasteArmed
}

export function describeClipboardAddResult(
  result: ClipboardAddResult,
  opts?: { allAttempted?: number }
): string {
  if (result.addedCount === 1 && result.skippedCount === 0) {
    return `${result.added[0]!.filename} added to clipboard.`
  }
  if (result.addedCount === 0 && result.skippedCount === 1) {
    return 'Attachment is already in your clipboard.'
  }
  if (result.addedCount === 0 && result.skippedCount > 1) {
    return 'All selected attachments are already in your clipboard.'
  }
  if (result.addedCount > 0 && result.skippedCount === 0) {
    return `${result.addedCount} attachment${result.addedCount === 1 ? '' : 's'} added to clipboard.`
  }
  const attempted = opts?.allAttempted ?? result.addedCount + result.skippedCount
  return `${result.addedCount} added (${result.skippedCount} already in clipboard${attempted ? '' : ''}).`
}
