import { BUSINESS_SUBTYPE_LABELS } from '@forgeops/shared/business-subtypes'
import { fo, toneColors, type SemanticTone } from '../theme'

const badgeBase: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: 4,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.2px',
}

export function BusinessBadge({ category }: { category: string | null }) {
  if (!category) {
    return (
      <span style={{ ...badgeBase, background: fo.neutralBg, color: fo.textMuted }}>
        Unclassified
      </span>
    )
  }
  if (category === 'BUSINESS') {
    const c = toneColors('info')
    return <span style={{ ...badgeBase, background: c.bg, color: c.fg }}>Business</span>
  }
  return (
    <span style={{ ...badgeBase, background: fo.neutralBg, color: fo.textMuted }}>
      Non-Business
    </span>
  )
}

export const businessTypeLabels: Record<string, string> = {
  ...BUSINESS_SUBTYPE_LABELS,
}

const businessTypeTones: Record<string, SemanticTone> = {
  BID_OPPORTUNITY: 'info',
  BID_UPDATE: 'info',
  ESTIMATE_QUOTE: 'info',
  PURCHASE_ORDER_CONTRACT: 'success',
  PROJECT_COORDINATION: 'success',
  RFI_CLARIFICATION: 'warning',
  SUBMITTAL_SHOP_DRAWING: 'accent',
  CHANGE_ORDER_SCOPE: 'danger',
  FABRICATION_PRODUCTION: 'success',
  MATERIAL_PURCHASING: 'success',
  DELIVERY_LOGISTICS: 'success',
  FIELD_INSTALLATION: 'warning',
  INVOICE_PAYMENT: 'success',
  COMPLIANCE_LEGAL: 'danger',
  INTERNAL_ADMIN: 'neutral',
  OTHER_BUSINESS: 'neutral',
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
    const tone = businessTypeTones[businessTypeKey] ?? 'neutral'
    const c = toneColors(tone)
    const label = businessTypeLabels[businessTypeKey]
    return (
      <span style={{ ...style, background: c.bg, color: c.fg }} title={label}>
        {label}
      </span>
    )
  }
  if (!type || type === 'NEEDS_REVIEW') return null
  const label = businessTypeLabels[type] ?? actionLabels[type] ?? type.replace(/_/g, ' ')
  const tone = businessTypeTones[type] ?? 'neutral'
  const c = toneColors(tone)
  return (
    <span style={{ ...style, background: c.bg, color: c.fg }} title={label}>
      {label}
    </span>
  )
}

export function ActionBadge({
  emailType,
  requiresReview: _requiresReview,
}: {
  emailType: string
  requiresReview: boolean
}) {
  if (emailType === 'ACTIONABLE_REQUEST') {
    const c = toneColors('info')
    return (
      <span style={{ ...badgeBase, background: c.bg, color: c.fg, fontSize: 10 }}>
        Action
      </span>
    )
  }
  return null
}

const priorityLabels: Record<string, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Normal',
  NORMAL: 'Normal',
  LOW: 'Low',
}

/** Email priority badge — application vocabulary LOW | NORMAL | HIGH | URGENT. */
export function PriorityBadge({ priority }: { priority: string | null | undefined }) {
  if (!priority) return null
  const colors: Record<string, { bg: string; fg: string }> = {
    URGENT: { bg: fo.danger, fg: fo.textOnSolid },
    HIGH: { bg: fo.warning, fg: fo.textOnSolid },
    MEDIUM: { bg: fo.pendingBg, fg: fo.pending },
    NORMAL: { bg: fo.pendingBg, fg: fo.pending },
    LOW: { bg: fo.successBg, fg: fo.success },
  }
  const c = colors[priority] ?? { bg: fo.neutralBg, fg: fo.textPrimary }
  return (
    <span style={{ ...badgeBase, background: c.bg, color: c.fg }}>
      {priorityLabels[priority] ?? priority}
    </span>
  )
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100)
  let tone: SemanticTone = 'success'
  let label = 'High'
  if (confidence < 0.5) {
    tone = 'danger'
    label = 'Low'
  } else if (confidence < 0.75) {
    tone = 'warning'
    label = 'Medium'
  }
  const c = toneColors(tone)
  return (
    <span style={{ ...badgeBase, background: c.bg, color: c.fg }}>
      {pct}% {label}
    </span>
  )
}

const reviewLabels: Record<string, { label: string; color: string }> = {
  NOT_REQUIRED: { label: 'Auto-approved', color: fo.textMuted },
  PENDING: { label: 'Pending review', color: fo.warning },
  IN_REVIEW: { label: 'In review', color: fo.info },
  APPROVED: { label: 'Approved', color: fo.success },
  REJECTED: { label: 'Rejected', color: fo.danger },
}

export function ReviewStatusBadge({ status }: { status: string }) {
  const r = reviewLabels[status] ?? { label: status, color: fo.textMuted }
  return <span style={{ fontSize: 12, color: r.color, fontWeight: 500 }}>{r.label}</span>
}

export function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    OPEN: 'Open',
    IN_PROGRESS: 'In Progress',
    BLOCKED: 'Blocked',
    DONE: 'Done',
    CANCELLED: 'Cancelled',
  }
  return (
    <span style={{ ...badgeBase, background: fo.neutralBg, color: fo.textSecondary }}>
      {labels[status] ?? status}
    </span>
  )
}

/**
 * Text status tag: Candidate has a canonical displayed quote price.
 * Text metadata — not a button, not clickable, no Quote actions.
 */
export function QuotedBadge() {
  const c = toneColors('success')
  return (
    <span
      data-testid="bid-candidate-quoted-badge"
      role="status"
      aria-label="Quoted"
      style={{
        ...badgeBase,
        background: c.bg,
        color: c.fg,
        cursor: 'default',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      Quoted
    </span>
  )
}
