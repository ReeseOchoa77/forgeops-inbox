/**
 * Unfinished composition persistence (NOT saved drafts).
 *
 * Closing Compose Email keeps this session. It must never appear in Drafts.
 * Scoped by workspaceId + userId. Stores HTML body + attachment *references*
 * only — never OAuth tokens or raw File binaries.
 *
 * New local File uploads do not survive page refresh until Save as Draft
 * uploads them to server-side draft storage.
 */

export type ComposeSessionAttachmentRef = {
  id: string
  filename: string
  sizeBytes: number
  mimeType?: string
}

export type ComposeSessionState = {
  inboxConnectionId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  bodyHtml: string
  businessTypeKey: string
  /** Existing EmailAttachment IDs (clipboard / forward / draft uploads). */
  existingAttachmentIds: string[]
  existingAttachments: ComposeSessionAttachmentRef[]
  /** When editing a saved draft, keep its id so Save updates the same row. */
  savedDraftId: string | null
  updatedAt: number
}

type Envelope = {
  v: number
  workspaceId: string
  userId: string
  data: ComposeSessionState
}

const VERSION = 1
const SURFACE = 'compose-session'

function storageKey(workspaceId: string, userId: string): string {
  return `forgeops:compose:${SURFACE}:v${VERSION}:${workspaceId}:${userId}`
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string')
}

function sanitizeAttachmentRefs(raw: unknown): ComposeSessionAttachmentRef[] {
  if (!Array.isArray(raw)) return []
  const out: ComposeSessionAttachmentRef[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.filename !== 'string') continue
    out.push({
      id: r.id,
      filename: r.filename,
      sizeBytes: typeof r.sizeBytes === 'number' ? r.sizeBytes : 0,
      mimeType: typeof r.mimeType === 'string' ? r.mimeType : undefined,
    })
  }
  return out
}

export function validateComposeSessionState(raw: unknown): ComposeSessionState | null {
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  if (typeof d.inboxConnectionId !== 'string') return null
  if (!isStringArray(d.to) || !isStringArray(d.cc) || !isStringArray(d.bcc)) return null
  if (typeof d.subject !== 'string' || typeof d.bodyHtml !== 'string') return null
  if (typeof d.businessTypeKey !== 'string') return null
  if (!isStringArray(d.existingAttachmentIds)) return null
  return {
    inboxConnectionId: d.inboxConnectionId,
    to: d.to,
    cc: d.cc,
    bcc: d.bcc,
    subject: d.subject,
    bodyHtml: d.bodyHtml,
    businessTypeKey: d.businessTypeKey || 'GENERAL',
    existingAttachmentIds: d.existingAttachmentIds,
    existingAttachments: sanitizeAttachmentRefs(d.existingAttachments),
    savedDraftId: typeof d.savedDraftId === 'string' ? d.savedDraftId : null,
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Date.now(),
  }
}

export function emptyComposeSession(): ComposeSessionState {
  return {
    inboxConnectionId: '',
    to: [],
    cc: [],
    bcc: [],
    subject: '',
    bodyHtml: '',
    businessTypeKey: 'GENERAL',
    existingAttachmentIds: [],
    existingAttachments: [],
    savedDraftId: null,
    updatedAt: Date.now(),
  }
}

/** True when the composition has content worth preserving / confirming discard. */
export function composeSessionHasMeaningfulContent(state: ComposeSessionState): boolean {
  const text = state.bodyHtml
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return (
    state.to.length > 0 ||
    state.cc.length > 0 ||
    state.bcc.length > 0 ||
    state.subject.trim().length > 0 ||
    text.length > 0 ||
    state.existingAttachmentIds.length > 0 ||
    Boolean(state.savedDraftId)
  )
}

export function loadComposeSession(input: {
  workspaceId: string
  userId: string
}): ComposeSessionState | null {
  if (!input.workspaceId || !input.userId) return null
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(storageKey(input.workspaceId, input.userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Envelope>
    if (parsed.v !== VERSION) return null
    if (parsed.workspaceId !== input.workspaceId) return null
    if (parsed.userId !== input.userId) return null
    return validateComposeSessionState(parsed.data)
  } catch {
    return null
  }
}

export function saveComposeSession(input: {
  workspaceId: string
  userId: string
  data: ComposeSessionState
}): void {
  if (!input.workspaceId || !input.userId) return
  if (typeof localStorage === 'undefined') return
  try {
    const envelope: Envelope = {
      v: VERSION,
      workspaceId: input.workspaceId,
      userId: input.userId,
      data: { ...input.data, updatedAt: Date.now() },
    }
    localStorage.setItem(storageKey(input.workspaceId, input.userId), JSON.stringify(envelope))
  } catch {
    /* quota / private mode */
  }
}

export function clearComposeSession(input: {
  workspaceId: string
  userId: string
}): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(storageKey(input.workspaceId, input.userId))
  } catch {
    /* ignore */
  }
}
