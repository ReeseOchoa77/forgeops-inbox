const badgeBase: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: 4,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.2px'
}

export function BusinessBadge({ category }: { category: string | null }) {
  if (!category) return <span style={{ ...badgeBase, background: 'var(--fo-border-subtle)', color: 'var(--fo-text-muted)' }}>Unclassified</span>
  if (category === 'BUSINESS') {
    return <span style={{ ...badgeBase, background: '#e3f2fd', color: '#1565c0' }}>Business</span>
  }
  return <span style={{ ...badgeBase, background: 'var(--fo-border-subtle)', color: 'var(--fo-text-muted)' }}>Non-Business</span>
}

import { BUSINESS_SUBTYPE_LABELS } from '@forgeops/shared/business-subtypes'

export const businessTypeLabels: Record<string, string> = {
  ...BUSINESS_SUBTYPE_LABELS,
}

const businessTypeColors: Record<string, { bg: string; fg: string }> = {
  BID_OPPORTUNITY: { bg: '#e3f2fd', fg: '#1565c0' },
  BID_UPDATE: { bg: '#e3f2fd', fg: '#1565c0' },
  ESTIMATE_QUOTE: { bg: '#e3f2fd', fg: '#1565c0' },
  PURCHASE_ORDER_CONTRACT: { bg: '#e8f5e9', fg: '#2e7d32' },
  PROJECT_COORDINATION: { bg: '#e0f2f1', fg: '#00695c' },
  RFI_CLARIFICATION: { bg: '#fff3e0', fg: '#e65100' },
  SUBMITTAL_SHOP_DRAWING: { bg: '#f3e5f5', fg: '#6a1b9a' },
  CHANGE_ORDER_SCOPE: { bg: '#fce4ec', fg: '#c62828' },
  FABRICATION_PRODUCTION: { bg: '#e0f2f1', fg: '#00695c' },
  MATERIAL_PURCHASING: { bg: '#e8f5e9', fg: '#2e7d32' },
  DELIVERY_LOGISTICS: { bg: '#e0f2f1', fg: '#00695c' },
  FIELD_INSTALLATION: { bg: '#fff3e0', fg: '#e65100' },
  INVOICE_PAYMENT: { bg: '#e8f5e9', fg: '#2e7d32' },
  COMPLIANCE_LEGAL: { bg: '#fce4ec', fg: '#c62828' },
  INTERNAL_ADMIN: { bg: 'var(--fo-border-subtle)', fg: 'var(--fo-text-secondary)' },
  OTHER_BUSINESS: { bg: 'var(--fo-border-subtle)', fg: 'var(--fo-text-secondary)' }
}

const actionLabels: Record<string, string> = {
  ACTIONABLE_REQUEST: 'Action Needed',
  FYI_UPDATE: 'FYI / Update',
}

export function TypeBadge({
  type,
  businessTypeKey,
  emphasis = 'primary',
}: {
  type: string
  businessTypeKey?: string | null
  /**
   * Visual hierarchy helper for the inbox list:
   * - primary: default badge weight
   * - medium: subtype chip (below Job, above Type)
   * - secondary: most subtle (legacy / fallback type labels)
   */
  emphasis?: 'primary' | 'medium' | 'secondary'
}) {
  const style: React.CSSProperties =
    emphasis === 'medium'
      ? {
          ...badgeBase,
          fontSize: 12,
          fontWeight: 600,
          padding: '4px 9px',
          borderRadius: 6,
          maxWidth: 200,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          verticalAlign: 'middle',
        }
      : emphasis === 'secondary'
        ? {
            ...badgeBase,
            fontSize: 10,
            fontWeight: 500,
            padding: '1px 6px',
            borderRadius: 4,
            opacity: 0.9,
          }
        : badgeBase
  if (businessTypeKey && businessTypeLabels[businessTypeKey]) {
    const c = businessTypeColors[businessTypeKey] ?? { bg: 'var(--fo-border-subtle)', fg: 'var(--fo-text-primary)' }
    const label = businessTypeLabels[businessTypeKey]
    return (
      <span style={{ ...style, background: c.bg, color: c.fg }} title={label}>
        {label}
      </span>
    )
  }
  // Do not surface NEEDS_REVIEW as a type label — show real classification subtypes only.
  if (!type || type === 'NEEDS_REVIEW') return null
  const label = businessTypeLabels[type] ?? actionLabels[type] ?? type.replace(/_/g, ' ')
  const c = businessTypeColors[type] ?? { bg: 'var(--fo-border-subtle)', fg: 'var(--fo-text-primary)' }
  return (
    <span style={{ ...style, background: c.bg, color: c.fg }} title={label}>
      {label}
    </span>
  )
}

export function ActionBadge({ emailType, requiresReview: _requiresReview }: { emailType: string; requiresReview: boolean }) {
  // TEMP: ignore requiresReview / Needs Review entirely for UI — classification display is independent.
  if (emailType === 'ACTIONABLE_REQUEST') return <span style={{ ...badgeBase, background: '#e3f2fd', color: '#1565c0', fontSize: 10 }}>Action</span>
  return null
}

const priorityLabels: Record<string, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Normal',
  NORMAL: 'Normal',
  LOW: 'Low'
}

/** Email priority badge — application vocabulary LOW | NORMAL | HIGH | URGENT. */
export function PriorityBadge({ priority }: { priority: string | null | undefined }) {
  if (!priority) return null
  const colors: Record<string, { bg: string; fg: string }> = {
    URGENT: { bg: '#c62828', fg: '#fff' },
    HIGH: { bg: '#ef6c00', fg: '#fff' },
    MEDIUM: { bg: '#fdd835', fg: 'var(--fo-text-primary)' },
    NORMAL: { bg: '#fdd835', fg: 'var(--fo-text-primary)' },
    LOW: { bg: '#e8f5e9', fg: '#2e7d32' }
  }
  const c = colors[priority] ?? { bg: 'var(--fo-border-subtle)', fg: 'var(--fo-text-primary)' }
  return <span style={{ ...badgeBase, background: c.bg, color: c.fg }}>{priorityLabels[priority] ?? priority}</span>
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100)
  let bg = '#e8f5e9'
  let fg = '#2e7d32'
  let label = 'High'
  if (confidence < 0.5) { bg = '#fce4ec'; fg = '#c62828'; label = 'Low' }
  else if (confidence < 0.75) { bg = '#fff9c4'; fg = '#f57f17'; label = 'Medium' }
  return <span style={{ ...badgeBase, background: bg, color: fg }}>{pct}% {label}</span>
}

const reviewLabels: Record<string, { label: string; color: string }> = {
  NOT_REQUIRED: { label: 'Auto-approved', color: 'var(--fo-text-muted)' },
  PENDING: { label: 'Pending review', color: '#e65100' },
  IN_REVIEW: { label: 'In review', color: '#1565c0' },
  APPROVED: { label: 'Approved', color: '#2e7d32' },
  REJECTED: { label: 'Rejected', color: '#c62828' }
}

export function ReviewStatusBadge({ status }: { status: string }) {
  const r = reviewLabels[status] ?? { label: status, color: 'var(--fo-text-muted)' }
  return <span style={{ fontSize: 12, color: r.color, fontWeight: 500 }}>{r.label}</span>
}

export function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    OPEN: 'Open',
    IN_PROGRESS: 'In Progress',
    BLOCKED: 'Blocked',
    DONE: 'Done',
    CANCELLED: 'Cancelled'
  }
  return <span style={{ ...badgeBase, background: 'var(--fo-border-subtle)', color: 'var(--fo-text-secondary)' }}>{labels[status] ?? status}</span>
}

/**
 * Passive status tag: Candidate has a canonical displayed quote price.
 * Passive metadata — not a button, not clickable, no Quote actions.
 */
export function QuotedBadge() {
  return (
    <span
      data-testid="bid-candidate-quoted-badge"
      role="status"
      aria-label="Quoted"
      style={{
        ...badgeBase,
        background: '#e8f5e9',
        color: '#2e7d32',
        cursor: 'default',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      Quoted
    </span>
  )
}
