import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appendCopiedAttachments,
  attachmentClipboardCount,
  clearAttachmentClipboard,
  copyAttachmentToClipboard,
  describeClipboardAddResult,
  disarmAttachmentClipboardPaste,
  getCopiedAttachments,
  hasCopiedAttachment,
  isAttachmentClipboardPasteArmed,
  removeCopiedAttachment,
} from './attachment-clipboard'

describe('attachment clipboard', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    const memory = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
      removeItem: (k: string) => {
        store.delete(k)
      },
      clear: () => store.clear(),
    }
    vi.stubGlobal('localStorage', memory)
    vi.stubGlobal('sessionStorage', memory)
    clearAttachmentClipboard()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const ref = (
    id: string,
    name = 'file.pdf',
    extra: Partial<{
      sourceEmailMessageId: string
      workspaceId: string
      userId: string
    }> = {}
  ) => ({
    attachmentId: id,
    filename: name,
    mimeType: 'application/pdf',
    sizeBytes: 1200,
    sourceEmailMessageId: 'msg-1',
    workspaceId: 'ws-1',
    userId: 'user-1',
    ...extra,
  })

  it('adds a single attachment without storing binary data', () => {
    const result = copyAttachmentToClipboard(ref('a1', 'quote.pdf'))
    expect(result.addedCount).toBe(1)
    expect(getCopiedAttachments('ws-1')).toEqual([
      expect.objectContaining({ attachmentId: 'a1', filename: 'quote.pdf' }),
    ])
    expect(isAttachmentClipboardPasteArmed()).toBe(true)
  })

  it('copy is additive and preserves prior items', () => {
    copyAttachmentToClipboard(ref('a1', 'a.pdf'))
    copyAttachmentToClipboard(ref('a2', 'b.pdf'))
    expect(getCopiedAttachments('ws-1').map((i) => i.attachmentId).sort()).toEqual(['a1', 'a2'])
  })

  it('dedupes by attachmentId and allows identical filenames', () => {
    copyAttachmentToClipboard(ref('a1', 'same.pdf'))
    const dup = copyAttachmentToClipboard(ref('a1', 'same.pdf'))
    expect(dup.addedCount).toBe(0)
    expect(dup.skippedCount).toBe(1)
    expect(hasCopiedAttachment('a1', 'ws-1')).toBe(true)

    copyAttachmentToClipboard(ref('a2', 'same.pdf', { sourceEmailMessageId: 'msg-2' }))
    const items = getCopiedAttachments('ws-1')
    expect(items).toHaveLength(2)
    expect(items.every((i) => i.filename === 'same.pdf')).toBe(true)
  })

  it('appendCopiedAttachments reports added vs skipped', () => {
    copyAttachmentToClipboard(ref('a1'))
    const result = appendCopiedAttachments([ref('a2', 'b.xlsx'), ref('a1', 'quote.pdf')])
    expect(result.addedCount).toBe(1)
    expect(result.skippedCount).toBe(1)
    expect(describeClipboardAddResult(result)).toMatch(/1 added/i)
  })

  it('filters by workspaceId', () => {
    copyAttachmentToClipboard(ref('a1'))
    expect(getCopiedAttachments('ws-other')).toEqual([])
    expect(getCopiedAttachments('ws-1')).toHaveLength(1)
    expect(attachmentClipboardCount('ws-1')).toBe(1)
  })

  it('remove one attachment preserves others', () => {
    appendCopiedAttachments([ref('a1'), ref('a2'), ref('a3')])
    expect(removeCopiedAttachment('a2')).toBe(true)
    expect(getCopiedAttachments('ws-1').map((i) => i.attachmentId).sort()).toEqual(['a1', 'a3'])
  })

  it('clear scoped to workspace leaves other workspaces', () => {
    appendCopiedAttachments([
      ref('a1'),
      ref('b1', 'other.pdf', { workspaceId: 'ws-2' }),
    ])
    clearAttachmentClipboard({ workspaceId: 'ws-1', userId: 'user-1' })
    expect(getCopiedAttachments('ws-1')).toEqual([])
    expect(getCopiedAttachments('ws-2')).toHaveLength(1)
  })

  it('disarm clears pasteArmed but keeps items for button attach', () => {
    copyAttachmentToClipboard(ref('a1'))
    disarmAttachmentClipboardPaste()
    expect(isAttachmentClipboardPasteArmed()).toBe(false)
    expect(getCopiedAttachments('ws-1')).toHaveLength(1)
  })

  it('clear removes everything when unscoped', () => {
    copyAttachmentToClipboard(ref('a1'))
    clearAttachmentClipboard()
    expect(getCopiedAttachments()).toEqual([])
    expect(isAttachmentClipboardPasteArmed()).toBe(false)
  })
})
