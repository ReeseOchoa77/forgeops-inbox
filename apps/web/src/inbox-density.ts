/**
 * Inbox list display density — personal preference (not tenant-wide).
 * Continuous 0–100 scale; 50 matches the historical Inbox row appearance.
 */

export const INBOX_DENSITY_MIN = 0
export const INBOX_DENSITY_MAX = 100
export const INBOX_DENSITY_DEFAULT = 50

const STORAGE_PREFIX = 'forgeops:inbox-density:u:'

function clampDensity(raw: number): number {
  if (!Number.isFinite(raw)) return INBOX_DENSITY_DEFAULT
  return Math.max(INBOX_DENSITY_MIN, Math.min(INBOX_DENSITY_MAX, Math.round(raw)))
}

/** Piecewise lerp so density 50 lands exactly on the standard (current) values. */
export function mapInboxDensity(
  density: number,
  compact: number,
  standard: number,
  comfortable: number
): number {
  const d = clampDensity(density)
  if (d <= INBOX_DENSITY_DEFAULT) {
    return compact + (standard - compact) * (d / INBOX_DENSITY_DEFAULT)
  }
  return (
    standard +
    (comfortable - standard) *
      ((d - INBOX_DENSITY_DEFAULT) / (INBOX_DENSITY_MAX - INBOX_DENSITY_DEFAULT))
  )
}

export type InboxDensityCssVars = {
  '--fo-inbox-row-pad-y': string
  '--fo-inbox-row-pad-x': string
  '--fo-inbox-row-pad-pin-x': string
  '--fo-inbox-row-pad-date-x': string
  '--fo-inbox-row-pad-y-phone': string
  '--fo-inbox-row-pad-x-phone': string
  '--fo-inbox-row-min-height': string
  '--fo-inbox-row-gap': string
  '--fo-inbox-snippet-display': 'none' | 'block'
  '--fo-inbox-sender-email-display': 'none' | 'block'
  '--fo-inbox-draft-row-pad-y': string
  '--fo-inbox-draft-row-pad-x': string
}

/**
 * Resolve CSS custom properties for the email list surface.
 * Standard (50): table pad 7×12 (current), phone 12×16, draft 10×12.
 */
export function resolveInboxDensityCssVars(density: number): InboxDensityCssVars {
  const padY = mapInboxDensity(density, 3, 7, 16)
  const padX = mapInboxDensity(density, 8, 12, 16)
  const pinX = mapInboxDensity(density, 2, 4, 6)
  const dateX = mapInboxDensity(density, 10, 14, 16)
  const padYPhone = mapInboxDensity(density, 6, 12, 20)
  const padXPhone = mapInboxDensity(density, 10, 16, 20)
  const minHeight = mapInboxDensity(density, 40, 52, 88)
  const gap = mapInboxDensity(density, 2, 4, 8)
  const draftPadY = mapInboxDensity(density, 5, 10, 16)
  const draftPadX = mapInboxDensity(density, 8, 12, 16)
  const d = clampDensity(density)

  return {
    '--fo-inbox-row-pad-y': `${padY.toFixed(1)}px`,
    '--fo-inbox-row-pad-x': `${padX.toFixed(1)}px`,
    '--fo-inbox-row-pad-pin-x': `${pinX.toFixed(1)}px`,
    '--fo-inbox-row-pad-date-x': `${dateX.toFixed(1)}px`,
    '--fo-inbox-row-pad-y-phone': `${padYPhone.toFixed(1)}px`,
    '--fo-inbox-row-pad-x-phone': `${padXPhone.toFixed(1)}px`,
    '--fo-inbox-row-min-height': `${minHeight.toFixed(1)}px`,
    '--fo-inbox-row-gap': `${gap.toFixed(1)}px`,
    '--fo-inbox-snippet-display': d < 34 ? 'none' : 'block',
    '--fo-inbox-sender-email-display': d < 26 ? 'none' : 'block',
    '--fo-inbox-draft-row-pad-y': `${draftPadY.toFixed(1)}px`,
    '--fo-inbox-draft-row-pad-x': `${draftPadX.toFixed(1)}px`,
  }
}

export function inboxDensityLabel(density: number): string {
  const d = clampDensity(density)
  if (d <= 25) return 'Compact'
  if (d >= 75) return 'Comfortable'
  if (d === INBOX_DENSITY_DEFAULT) return 'Standard'
  if (d < INBOX_DENSITY_DEFAULT) return 'More compact'
  return 'More comfortable'
}

export function normalizeInboxDensity(raw: unknown): number {
  if (typeof raw === 'number') return clampDensity(raw)
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw)
    if (Number.isFinite(n)) return clampDensity(n)
  }
  return INBOX_DENSITY_DEFAULT
}

export function inboxDensityStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

export function readInboxDensity(userId?: string | null): number {
  if (!userId || typeof localStorage === 'undefined') return INBOX_DENSITY_DEFAULT
  try {
    const raw = localStorage.getItem(inboxDensityStorageKey(userId))
    if (raw == null) return INBOX_DENSITY_DEFAULT
    return normalizeInboxDensity(raw)
  } catch {
    return INBOX_DENSITY_DEFAULT
  }
}

export function writeInboxDensity(density: number, userId?: string | null): void {
  if (!userId || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(inboxDensityStorageKey(userId), String(clampDensity(density)))
  } catch {
    /* quota / private mode */
  }
}

export function clearInboxDensity(userId?: string | null): void {
  if (!userId || typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(inboxDensityStorageKey(userId))
  } catch {
    /* ignore */
  }
}
