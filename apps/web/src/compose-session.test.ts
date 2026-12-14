import { describe, expect, it, beforeEach } from 'vitest'
import {
  clearComposeSession,
  composeSessionHasMeaningfulContent,
  emptyComposeSession,
  loadComposeSession,
  saveComposeSession,
  validateComposeSessionState,
} from './compose-session'

const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v)
    },
    removeItem: (k: string) => {
      memory.delete(k)
    },
  },
})

describe('compose-session', () => {
  const workspaceId = 'ws_test'
  const userId = 'user_test'

  beforeEach(() => {
    memory.clear()
    clearComposeSession({ workspaceId, userId })
  })

  it('validates and round-trips unfinished composition', () => {
    const data = {
      ...emptyComposeSession(),
      inboxConnectionId: 'conn_1',
      to: ['a@example.com'],
      subject: 'Hello',
      bodyHtml: '<p>Hi</p>',
      existingAttachmentIds: ['att_1'],
      existingAttachments: [{ id: 'att_1', filename: 'a.pdf', sizeBytes: 10 }],
    }
    expect(validateComposeSessionState(data)).toEqual(data)
    saveComposeSession({ workspaceId, userId, data })
    const loaded = loadComposeSession({ workspaceId, userId })
    expect(loaded?.subject).toBe('Hello')
    expect(loaded?.to).toEqual(['a@example.com'])
    expect(loaded?.existingAttachmentIds).toEqual(['att_1'])
  })

  it('does not load another user session', () => {
    saveComposeSession({
      workspaceId,
      userId,
      data: { ...emptyComposeSession(), subject: 'mine', bodyHtml: '<p>x</p>' },
    })
    expect(loadComposeSession({ workspaceId, userId: 'other' })).toBeNull()
  })

  it('detects meaningful content', () => {
    expect(composeSessionHasMeaningfulContent(emptyComposeSession())).toBe(false)
    expect(
      composeSessionHasMeaningfulContent({
        ...emptyComposeSession(),
        bodyHtml: '<p><br></p>',
      })
    ).toBe(false)
    expect(
      composeSessionHasMeaningfulContent({
        ...emptyComposeSession(),
        subject: 'x',
      })
    ).toBe(true)
  })

  it('rejects invalid envelopes', () => {
    expect(validateComposeSessionState(null)).toBeNull()
    expect(validateComposeSessionState({ inboxConnectionId: 1 })).toBeNull()
  })
})
