import { describe, expect, it, beforeEach } from 'vitest'
import {
  INBOX_DENSITY_DEFAULT,
  clearInboxDensity,
  inboxDensityLabel,
  inboxDensityStorageKey,
  mapInboxDensity,
  normalizeInboxDensity,
  readInboxDensity,
  resolveInboxDensityCssVars,
  writeInboxDensity,
} from './inbox-density'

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

describe('inbox density', () => {
  beforeEach(() => {
    memory.clear()
  })

  it('maps standard density to historical padding values', () => {
    expect(mapInboxDensity(50, 3, 7, 16)).toBe(7)
    expect(mapInboxDensity(0, 3, 7, 16)).toBe(3)
    expect(mapInboxDensity(100, 3, 7, 16)).toBe(16)
  })

  it('resolves CSS vars and hides snippets when compact', () => {
    const standard = resolveInboxDensityCssVars(INBOX_DENSITY_DEFAULT)
    expect(standard['--fo-inbox-row-pad-y']).toBe('7.0px')
    expect(standard['--fo-inbox-snippet-display']).toBe('block')

    const compact = resolveInboxDensityCssVars(0)
    expect(compact['--fo-inbox-snippet-display']).toBe('none')
    expect(compact['--fo-inbox-sender-email-display']).toBe('none')
    expect(Number.parseFloat(compact['--fo-inbox-row-min-height'])).toBe(40)

    const comfortable = resolveInboxDensityCssVars(100)
    expect(Number.parseFloat(comfortable['--fo-inbox-row-min-height'])).toBe(88)
  })

  it('persists per user and isolates preferences', () => {
    writeInboxDensity(20, 'user-a')
    writeInboxDensity(80, 'user-b')
    expect(readInboxDensity('user-a')).toBe(20)
    expect(readInboxDensity('user-b')).toBe(80)
    expect(memory.get(inboxDensityStorageKey('user-a'))).toBe('20')
    clearInboxDensity('user-a')
    expect(readInboxDensity('user-a')).toBe(INBOX_DENSITY_DEFAULT)
  })

  it('normalizes and labels density values', () => {
    expect(normalizeInboxDensity(-5)).toBe(0)
    expect(normalizeInboxDensity(140)).toBe(100)
    expect(normalizeInboxDensity('42')).toBe(42)
    expect(normalizeInboxDensity('nope')).toBe(INBOX_DENSITY_DEFAULT)
    expect(inboxDensityLabel(50)).toBe('Standard')
    expect(inboxDensityLabel(10)).toBe('Compact')
    expect(inboxDensityLabel(90)).toBe('Comfortable')
  })
})
