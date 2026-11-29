import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { businessTypeLabels } from '../components/Badges'
import { BlindSubtypeReview } from '../components/BlindSubtypeReview'
import {
  api,
  type BlindSubtypePacket,
  type ClassificationAuditItem,
  type ClassificationInspection,
  type SubtypeShadowCase,
  type SubtypeShadowScore,
  type SubtypeValidationSampleItem,
  type SubtypeVerificationResult,
} from '../api'

const SUBTYPE_ERROR_CATEGORIES = [
  'TAXONOMY_BOUNDARY',
  'CURRENT_BODY_PREPROCESSING',
  'MISSING_THREAD_CONTEXT',
  'MISLEADING_THREAD_CONTEXT',
  'SUBJECT_INTERPRETATION',
  'ATTACHMENT_FILENAME',
  'SENDER_HINT',
  'JOB_HINT',
  'MODEL_DECISION',
  'INSUFFICIENT_INFORMATION',
  'HUMAN_LABEL_AMBIGUOUS',
  'OTHER',
] as const

interface Props {
  workspaceId: string
  connectionId: string
}

type StatusFilter = 'ALL' | 'CORRECTED' | 'CONFIRMED'
type CategoryFilter = 'ALL' | 'BUSINESS' | 'PERSONAL'

const PAGE_SIZE = 50

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function pct(confidence: number): string {
  return `${Math.round(confidence * 100)}%`
}

function categoryBadge(cat: string | null | undefined): { bg: string; color: string; label: string } {
  if (cat === 'BUSINESS') return { bg: 'var(--fo-info-bg)', color: 'var(--fo-info)', label: 'Business' }
  if (cat === 'PERSONAL') return { bg: 'var(--fo-accent-soft)', color: 'var(--fo-accent)', label: 'Personal' }
  return { bg: 'var(--fo-border-subtle)', color: 'var(--fo-text-secondary)', label: cat || '—' }
}

function historyBadge(status: ClassificationAuditItem['historyStatus']): { bg: string; color: string; label: string } {
  switch (status) {
    case 'CONFIRMED':
      return { bg: 'var(--fo-success-bg)', color: 'var(--fo-success)', label: 'Confirmed' }
    case 'CORRECTED':
      return { bg: 'var(--fo-accent-soft)', color: 'var(--fo-info)', label: 'Corrected' }
    case 'DISMISSED':
      return { bg: 'var(--fo-bg-muted)', color: 'var(--fo-text-muted)', label: 'Dismissed' }
    default:
      return { bg: 'var(--fo-border-subtle)', color: 'var(--fo-text-muted)', label: 'Auto' }
  }
}

function Badge({ bg, color, label }: { bg: string; color: string; label: string }) {
  return (
    <span style={{
      display: 'inline-block',
      fontSize: 10,
      fontWeight: 700,
      padding: '2px 7px',
      borderRadius: 10,
      background: bg,
      color,
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginBottom: 16 }}>
      <h4 style={{
        margin: '0 0 8px',
        fontSize: 11,
        fontWeight: 700,
        color: 'var(--fo-text-secondary)',
        textTransform: 'uppercase',
        letterSpacing: 0.6,
      }}>
        {title}
      </h4>
      {children}
    </section>
  )
}

function ClassificationInspectorPanel({
  workspaceId,
  connectionId,
  row,
  onClose,
  onCorrected,
}: {
  workspaceId: string
  connectionId: string
  row: ClassificationAuditItem
  onClose: () => void
  onCorrected: () => void
}) {
  const [data, setData] = useState<ClassificationInspection | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showBody, setShowBody] = useState(false)
  const [bodyLoading, setBodyLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [subtypeChoice, setSubtypeChoice] = useState('')
  const [subtypeBusy, setSubtypeBusy] = useState(false)

  const load = useCallback(async (includeBody = false) => {
    if (includeBody) setBodyLoading(true)
    else setLoading(true)
    setError('')
    try {
      const r = await api.getClassificationInspection(
        workspaceId,
        connectionId,
        row.classificationId,
        { includeBody }
      )
      setData(r)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load inspection')
    } finally {
      setLoading(false)
      setBodyLoading(false)
    }
  }, [workspaceId, connectionId, row.classificationId])

  useEffect(() => {
    void load(false)
  }, [load])

  const expandBody = async () => {
    setShowBody(true)
    if (data && data.email.bodyText === undefined) {
      await load(true)
    }
  }

  const handleConfirm = async () => {
    const classification = row.finalCategory === 'BUSINESS' ? 'BUSINESS' : 'PERSONAL'
    setActionLoading(true)
    setNotice(null)
    try {
      await api.confirmSenderEvidence(
        workspaceId,
        row.senderEmail,
        row.senderName,
        classification
      )
      await api.reviewClassification(workspaceId, row.classificationId, 'APPROVED')
      setNotice(
        classification === 'BUSINESS'
          ? `Updated ${row.senderEmail} to Confirmed Business in Company Data.`
          : `Updated ${row.senderEmail} to Confirmed Personal in Company Data.`
      )
      onCorrected()
      await load(showBody)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to confirm sender')
    } finally {
      setActionLoading(false)
    }
  }

  const handleReclassify = async () => {
    const newCategory = row.finalCategory === 'BUSINESS' ? 'PERSONAL' : 'BUSINESS'
    setActionLoading(true)
    try {
      await api.reclassifyMessage(workspaceId, row.messageId, { mailboxCategory: newCategory })
      onCorrected()
      await load(showBody)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Reclassify failed')
    } finally {
      setActionLoading(false)
    }
  }

  const verifySubtype = async (action: 'confirm' | 'change') => {
    setSubtypeBusy(true)
    setNotice(null)
    try {
      const result = await api.verifySubtype(workspaceId, row.classificationId, {
        action,
        ...(action === 'change' ? { businessType: subtypeChoice } : {}),
      })
      setNotice(
        action === 'confirm'
          ? `Subtype confirmed as ${result.humanLabel}. The stored classification was not changed.`
          : `Expected subtype saved as ${result.humanLabel}. The stored classification was not changed.`
      )
      setSubtypeChoice('')
      await load(showBody)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Subtype verification failed')
    } finally {
      setSubtypeBusy(false)
    }
  }

  const latestSubtypeLabel = data?.corrections.find((correction) =>
    correction.reason?.startsWith('subtype-verify:')
  )
  const fin = categoryBadge(data?.classification.mailboxCategory ?? row.finalCategory)

  return (
    <aside style={{
      width: 420,
      maxWidth: '100%',
      borderLeft: '1px solid var(--fo-border)',
      background: 'var(--fo-bg-card)',
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
      flexShrink: 0,
    }}>
      <div style={{
        padding: '12px 14px',
        borderBottom: '1px solid var(--fo-border-subtle)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 8,
      }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Classification Inspector</div>
          <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 2 }}>
            Why ForgeOps classified this email
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, lineHeight: 1, color: 'var(--fo-text-muted)' }}
          aria-label="Close inspector"
        >
          &times;
        </button>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 14 }}>
        {loading && !data ? (
          <p style={{ color: 'var(--fo-text-muted)', fontSize: 13 }}>Loading evidence…</p>
        ) : error && !data ? (
          <p style={{ color: 'var(--fo-danger)', fontSize: 13 }}>{error}</p>
        ) : data ? (
          <>
            {notice && (
              <div style={{
                padding: '8px 10px', marginBottom: 12, fontSize: 12, borderRadius: 6,
                background: 'var(--fo-success-bg)', border: '1px solid var(--fo-success-bg)', color: 'var(--fo-success)',
              }}>
                {notice}
              </div>
            )}

            <Section title="Final classification">
              <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                <div><strong>Business / Personal:</strong> <Badge {...fin} /></div>
                <div><strong>Type / subtype:</strong> {data.classification.businessTypeKey ?? '—'}</div>
                <div>
                  <strong>Subtype confidence:</strong>{' '}
                  {data.subtypeDecision
                    ? `${pct(data.subtypeDecision.confidence)} (${data.subtypeDecision.band})`
                    : data.classification.businessTypeConfidence != null
                      ? pct(data.classification.businessTypeConfidence)
                      : '—'}
                </div>
                <div>
                  <strong>Classifier:</strong>{' '}
                  {data.subtypeDecision?.classifierVersion ?? data.classification.modelVersion ?? '—'}
                  {data.classification.modelName ? ` · ${data.classification.modelName}` : ''}
                  {data.classification.processedAt
                    ? ` · ${formatDate(data.classification.processedAt)}`
                    : ''}
                </div>
                {data.subtypeDecision?.competingType && (
                  <div><strong>Competing subtype:</strong> {data.subtypeDecision.competingType}</div>
                )}
                {data.subtypeDecision && data.subtypeDecision.evidence.length > 0 && (
                  <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                    {data.subtypeDecision.evidence.map((marker) => (
                      <li key={marker}>{marker}</li>
                    ))}
                  </ul>
                )}
                {data.classification.mailboxCategory === 'BUSINESS' && data.classification.businessTypeKey && (
                  <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                    <div style={{ color: 'var(--fo-text-secondary)' }}>
                      Human subtype label
                      {latestSubtypeLabel
                        ? `: ${latestSubtypeLabel.correctedBusinessType ?? '—'}`
                        : ': not set'}
                      . Confirm or Change records the expected subtype and does not change the stored classification, job, or tasks.
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <button
                        type="button"
                        disabled={subtypeBusy}
                        onClick={() => void verifySubtype('confirm')}
                        style={{ fontSize: 11, fontWeight: 700, padding: '5px 10px', borderRadius: 4, border: '1px solid var(--fo-success)', background: 'var(--fo-success-bg)', color: 'var(--fo-success)', cursor: 'pointer' }}
                      >
                        Confirm
                      </button>
                      <select
                        value={subtypeChoice}
                        onChange={(event) => setSubtypeChoice(event.target.value)}
                        style={{ fontSize: 11, padding: '4px 6px' }}
                        aria-label="Correct subtype"
                      >
                        <option value="">Change to…</option>
                        {Object.entries(businessTypeLabels)
                          .filter(([key]) => key !== data.classification.businessTypeKey)
                          .map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={subtypeBusy || !subtypeChoice}
                        onClick={() => void verifySubtype('change')}
                        style={{ fontSize: 11, fontWeight: 700, padding: '5px 10px', borderRadius: 4, border: '1px solid var(--fo-info)', background: 'var(--fo-accent-soft)', color: 'var(--fo-info)', cursor: 'pointer' }}
                      >
                        Change
                      </button>
                    </div>
                  </div>
                )}
                <div>
                  <strong>Job:</strong>{' '}
                  {data.entities.job
                    ? `${data.entities.job.jobNumber ?? ''} ${data.entities.job.name}`.trim()
                    : 'None'}
                </div>
                <div><strong>Priority:</strong> {data.classification.priority ?? '—'}</div>
                <div><strong>Confidence:</strong> {pct(data.classification.confidence)}</div>
                {data.classification.summary && (
                  <div style={{ color: 'var(--fo-text-secondary)', lineHeight: 1.4 }}>{data.classification.summary}</div>
                )}
              </div>
            </Section>

            <Section title="Business / Personal signals">
              {data.decision ? (
                <div style={{ fontSize: 12, marginBottom: 10, lineHeight: 1.45 }}>
                  <div><strong>Decision rule:</strong> {data.decision.title ?? data.decision.rule ?? '—'}</div>
                  {data.decision.summary && (
                    <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4 }}>{data.decision.summary}</div>
                  )}
                  {data.decision.cumulative && data.decision.cumulative.total != null && (
                    <div style={{ color: 'var(--fo-text-muted)', marginTop: 4, fontSize: 11 }}>
                      Cumulative score {data.decision.cumulative.total}
                      {data.decision.cumulative.threshold != null
                        ? ` / threshold ${data.decision.cumulative.threshold}`
                        : ''}
                    </div>
                  )}
                </div>
              ) : (
                <p style={{ fontSize: 12, color: 'var(--fo-text-muted)', margin: '0 0 8px' }}>
                  No persisted decision evidence for this classification.
                </p>
              )}
              {data.signals.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--fo-text-muted)', margin: 0 }}>No signal markers stored.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {data.signals.map((s) => (
                    <div key={s.key} style={{
                      border: '1px solid var(--fo-border-subtle)',
                      borderRadius: 6,
                      padding: '8px 10px',
                      background: 'var(--fo-bg-subtle)',
                      fontSize: 12,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong>{s.label}</strong>
                        <span style={{ color: 'var(--fo-text-secondary)' }}>
                          {s.direction ? `${s.direction} — ` : ''}
                          {s.probabilityPct != null ? `${s.probabilityPct}%` : s.status ?? '—'}
                          {s.strongFlag ? ' · strong' : ''}
                        </span>
                      </div>
                      {s.explanation && (
                        <div style={{ color: 'var(--fo-text-muted)', marginTop: 4, fontSize: 11 }}>{s.explanation}</div>
                      )}
                      {s.cumulativeAdjustment != null && s.cumulativeAdjustment !== 0 && (
                        <div style={{ color: 'var(--fo-text-muted)', marginTop: 2, fontSize: 11 }}>
                          Cumulative adjustment: {s.cumulativeAdjustment > 0 ? '+' : ''}{s.cumulativeAdjustment}
                        </div>
                      )}
                      {!s.includedInDecision && (
                        <div style={{ color: 'var(--fo-text-muted)', marginTop: 2, fontSize: 10 }}>Not included in decision</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Job association">
              {data.jobAssociation.status === 'CONFIRMED' ? (
                <div style={{
                  border: '1px solid var(--fo-success-bg)',
                  background: 'var(--fo-success-bg)',
                  borderRadius: 6,
                  padding: '10px 12px',
                  fontSize: 12,
                  marginBottom: 8,
                }}>
                  <div style={{ fontWeight: 700, color: 'var(--fo-success)', marginBottom: 4 }}>
                    CONFIRMED BUSINESS
                  </div>
                  <div>
                    <strong>Matched Job:</strong>{' '}
                    {[
                      data.jobAssociation.jobNumber
                        ? `#${data.jobAssociation.jobNumber}`
                        : null,
                      data.jobAssociation.name,
                    ]
                      .filter(Boolean)
                      .join(' — ')}
                  </div>
                  <div style={{ marginTop: 6, color: 'var(--fo-success)' }}>
                    <strong>Decision effect:</strong> {data.jobAssociation.decisionEffect}
                  </div>
                  {data.jobAssociation.forcedDecision && (
                    <div style={{ marginTop: 4, fontSize: 11, color: 'var(--fo-success)' }}>
                      This association forced the final category to BUSINESS.
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--fo-text-muted)', marginBottom: 8 }}>
                  No confirmed ForgeOps job attached to this email.
                </div>
              )}
              {data.jobCandidate.status === 'CANDIDATE' ? (
                <div style={{
                  border: '1px solid var(--fo-border-subtle)',
                  background: 'var(--fo-bg-subtle)',
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 12,
                }}>
                  <div style={{ fontWeight: 600, marginBottom: 2 }}>Job candidate (probabilistic)</div>
                  <div style={{ color: 'var(--fo-text-secondary)' }}>
                    {data.jobCandidate.confidencePct != null
                      ? `${data.jobCandidate.confidencePct}% job-reference confidence`
                      : 'AI/job hint only'}
                    {data.jobCandidate.hintedJobId
                      ? ` · hinted job ${data.jobCandidate.hintedJobId}`
                      : ''}
                  </div>
                  {data.jobCandidate.explanation && (
                    <div style={{ color: 'var(--fo-text-muted)', marginTop: 4, fontSize: 11 }}>
                      {data.jobCandidate.explanation}
                    </div>
                  )}
                  <div style={{ color: 'var(--fo-text-muted)', marginTop: 4, fontSize: 10 }}>
                    Candidate alone does not confirm BUSINESS — only a persisted Job association does.
                  </div>
                </div>
              ) : null}
            </Section>

            <Section title="Reference data">
              <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.senderEvidence ? (
                  <div>
                    <strong>Sender:</strong> {data.senderEvidence.status.replace(/_/g, ' ')}
                    {' · '}{pct(data.senderEvidence.confidence)}
                    {data.senderEvidence.displayName ? ` · ${data.senderEvidence.displayName}` : ''}
                  </div>
                ) : (
                  <div style={{ color: 'var(--fo-text-muted)' }}>Sender evidence: none stored</div>
                )}
                {data.domainEvidence ? (
                  <div>
                    <strong>Domain:</strong> {data.domainEvidence.domain} · {data.domainEvidence.status.replace(/_/g, ' ')}
                    {' · '}{pct(data.domainEvidence.confidence)}
                  </div>
                ) : (
                  <div style={{ color: 'var(--fo-text-muted)' }}>Domain evidence: none stored</div>
                )}
                {data.entities.customer && (
                  <div><strong>Customer:</strong> {data.entities.customer.name}</div>
                )}
                {data.entities.vendor && (
                  <div><strong>Vendor:</strong> {data.entities.vendor.name}</div>
                )}
                {data.entities.entityMatchConfidence != null && (
                  <div>Entity match confidence: {pct(data.entities.entityMatchConfidence)}</div>
                )}
                {data.entities.matchEvidence.length > 0 && (
                  <div style={{ color: 'var(--fo-text-secondary)', fontSize: 11 }}>
                    Match evidence entries: {data.entities.matchEvidence.length}
                  </div>
                )}
              </div>
            </Section>

            {data.availableStages.includes('tasks') && (
              <Section title="Tasks">
                {data.tasks.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--fo-text-muted)', margin: 0 }}>None</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>
                    {data.tasks.map((t) => (
                      <li key={t.id} style={{ marginBottom: 4 }}>
                        {t.title}
                        {t.dueAt ? ` · due ${formatDate(t.dueAt)}` : ''}
                        {' · '}{t.priority}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}

            {data.priorityDecision && (
              <Section title="Priority">
                <div style={{ fontSize: 12 }}>
                  <div><strong>{data.priorityDecision.displayLabel}</strong> — {data.priorityDecision.reason}</div>
                  {data.priorityDecision.showJobConfidence && data.priorityDecision.jobConfidencePct != null && (
                    <div style={{ color: 'var(--fo-text-muted)', marginTop: 4 }}>
                      Job confidence {data.priorityDecision.jobConfidencePct}%
                      {data.priorityDecision.jobThresholdPct != null
                        ? ` (threshold ${data.priorityDecision.jobThresholdPct}%)`
                        : ''}
                    </div>
                  )}
                </div>
              </Section>
            )}

            {data.corrections.length > 0 && (
              <Section title="Correction history">
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>
                  {data.corrections.map((c) => (
                    <li key={c.id} style={{ marginBottom: 4 }}>
                      {c.originalMailboxCategory ?? '?'} → {c.correctedMailboxCategory ?? '?'}
                      {c.originalBusinessType || c.correctedBusinessType
                        ? ` · subtype ${c.originalBusinessType ?? '—'} → ${c.correctedBusinessType ?? '—'}`
                        : ''}
                      {' · '}{formatDate(c.reviewedAt)}
                      {c.reason ? ` · ${c.reason}` : ''}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Email content">
              <button
                type="button"
                onClick={() => void (showBody ? setShowBody(false) : expandBody())}
                style={{
                  fontSize: 12, fontWeight: 600, padding: '6px 10px', borderRadius: 6,
                  border: '1px solid var(--fo-border)', background: 'var(--fo-bg-card)', cursor: 'pointer',
                }}
              >
                {showBody ? 'Hide Email Content' : 'View Email Content'}
              </button>
              {showBody && (
                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--fo-text-secondary)', lineHeight: 1.45 }}>
                  {bodyLoading && <div style={{ color: 'var(--fo-text-muted)' }}>Loading body…</div>}
                  <div><strong>From:</strong> {data.email.fromName ? `${data.email.fromName} <${data.email.fromEmail}>` : data.email.fromEmail}</div>
                  <div><strong>Subject:</strong> {data.email.subject || '(no subject)'}</div>
                  <div><strong>Date:</strong> {formatDate(data.email.date)}</div>
                  {data.email.snippet && !data.email.bodyText && (
                    <div style={{ marginTop: 8, color: 'var(--fo-text-secondary)' }}>{data.email.snippet}</div>
                  )}
                  {data.email.bodyText != null && (
                    <pre style={{
                      marginTop: 10,
                      whiteSpace: 'pre-wrap',
                      fontFamily: 'inherit',
                      fontSize: 12,
                      background: 'var(--fo-bg-subtle)',
                      border: '1px solid var(--fo-border-subtle)',
                      borderRadius: 6,
                      padding: 10,
                      maxHeight: 280,
                      overflow: 'auto',
                    }}>
                      {data.email.bodyText || '(empty body)'}
                    </pre>
                  )}
                </div>
              )}
            </Section>
          </>
        ) : null}
      </div>

      <div style={{
        borderTop: '1px solid var(--fo-border-subtle)',
        padding: 12,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
      }}>
        <button
          type="button"
          disabled={actionLoading}
          onClick={() => void handleConfirm()}
          style={{
            fontSize: 11, fontWeight: 600, padding: '6px 10px', borderRadius: 4,
            border: '1px solid var(--fo-success)', background: 'var(--fo-success-bg)', color: 'var(--fo-success)', cursor: 'pointer',
          }}
        >
          Confirm {row.finalCategory === 'BUSINESS' ? 'Business' : 'Personal'}
        </button>
        <button
          type="button"
          disabled={actionLoading}
          onClick={() => void handleReclassify()}
          style={{
            fontSize: 11, fontWeight: 600, padding: '6px 10px', borderRadius: 4,
            border: '1px solid var(--fo-border)', background: 'var(--fo-bg-card)', color: 'var(--fo-text-secondary)', cursor: 'pointer',
          }}
        >
          Switch to {row.finalCategory === 'BUSINESS' ? 'Personal' : 'Business'}
        </button>
      </div>
    </aside>
  )
}

export function ReviewQueueView({ workspaceId, connectionId }: Props) {
  const [items, setItems] = useState<ClassificationAuditItem[]>([])
  const [summary, setSummary] = useState({ total: 0, corrected: 0, confirmed: 0 })
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [totalCount, setTotalCount] = useState(0)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [selected, setSelected] = useState<ClassificationAuditItem | null>(null)
  const [sampleItems, setSampleItems] = useState<SubtypeValidationSampleItem[]>([])
  const [sampleNote, setSampleNote] = useState('')
  const [sampleBusy, setSampleBusy] = useState(false)
  const [blindIndex, setBlindIndex] = useState<number | null>(null)
  const [blindPacket, setBlindPacket] = useState<BlindSubtypePacket | null>(null)
  const [blindReveal, setBlindReveal] = useState<SubtypeVerificationResult | null>(null)
  const [blindLoading, setBlindLoading] = useState(false)
  const [blindBusy, setBlindBusy] = useState(false)
  const [blindProgress, setBlindProgress] = useState({
    reviewed: 0, labeled: 0, ambiguous: 0, target: 200, remaining: 0,
  })
  const [shadowBusy, setShadowBusy] = useState(false)
  const [shadowNote, setShadowNote] = useState('')
  const [shadowCases, setShadowCases] = useState<SubtypeShadowCase[]>([])
  const [shadowScore, setShadowScore] = useState<SubtypeShadowScore | null>(null)

  const load = useCallback(async () => {
    const soft = items.length > 0
    if (soft) setRefreshing(true)
    else setLoading(true)
    try {
      const r = await api.getClassificationAudit(workspaceId, connectionId, {
        page,
        pageSize: PAGE_SIZE,
        status: statusFilter,
        category: categoryFilter,
      })
      setItems(r.items)
      setSummary(r.summary)
      setTotalPages(r.pagination.totalPages)
      setTotalCount(r.pagination.totalCount)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- soft refresh uses items.length intentionally
  }, [workspaceId, connectionId, page, statusFilter, categoryFilter])

  useEffect(() => { setPage(1) }, [connectionId, statusFilter, categoryFilter])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setSelected(null) }, [connectionId, statusFilter, categoryFilter, page])

  const loadSample = async () => {
    setSampleBusy(true)
    setSampleNote('')
    try {
      const sample = await api.getSubtypeValidationSample(workspaceId, connectionId, 200)
      setSampleItems(sample.items)
      setBlindProgress(sample.progress)
      setBlindReveal(null)
      setBlindIndex(sample.items.length > 0 ? 0 : null)
      setSampleNote(
        sample.items.length === 0
          ? 'No unlabeled business emails left in this sample.'
          : `${sample.items.length} unlabeled emails ready. Labels already saved stay saved if you leave.`
      )
    } catch (e) {
      setSampleNote(e instanceof Error ? e.message : 'Sample failed')
    } finally {
      setSampleBusy(false)
    }
  }

  const runShadow = async () => {
    setShadowBusy(true)
    setShadowNote('')
    setShadowScore(null)
    setShadowCases([])
    try {
      const verified = await api.listVerifiedSubtypes(workspaceId)
      if (verified.total === 0) {
        setShadowNote('No independent blind subtype labels yet. Save a label in Subtype validation first.')
        return
      }
      const collected: SubtypeShadowCase[] = []
      const ids = verified.items.map((item) => item.classificationId)
      for (let i = 0; i < ids.length; i += 10) {
        const batch = ids.slice(i, i + 10)
        setShadowNote(`Evaluating ${Math.min(i + batch.length, ids.length)} of ${ids.length}…`)
        const result = await api.runSubtypeShadow(workspaceId, batch)
        collected.push(...result.cases)
        setShadowCases([...collected])
      }
      const score = await api.scoreSubtypeShadow(workspaceId, collected.map((row) => ({
        classificationId: row.classificationId,
        expected: row.expected,
        predicted: row.predicted,
        confidence: row.confidence,
        competingType: row.competingType,
        inputChars: row.inputChars,
      })))
      setShadowScore(score)
      const accuracy = score.accuracy == null ? 'n/a' : `${Math.round(score.accuracy * 100)}%`
      setShadowNote(
        `${score.correct} of ${score.total} correct (${accuracy}). ` +
        `${score.input.modelCalls} subtype model calls. ` +
        `Average input ${score.input.averageInputChars == null ? 'n/a' : Math.round(score.input.averageInputChars)} characters. ` +
        'Stored classifications were not changed.'
      )
    } catch (e) {
      setShadowNote(e instanceof Error ? e.message : 'Shadow evaluation failed')
    } finally {
      setShadowBusy(false)
    }
  }

  useEffect(() => {
    if (blindIndex == null) {
      setBlindPacket(null)
      return
    }
    const item = sampleItems[blindIndex]
    if (!item) return
    let cancelled = false
    setBlindLoading(true)
    setBlindReveal(null)
    setBlindPacket(null)
    void api.getBlindSubtypePacket(workspaceId, item.classificationId)
      .then((packet) => {
        if (!cancelled) setBlindPacket(packet)
      })
      .catch((error: unknown) => {
        if (!cancelled) setSampleNote(error instanceof Error ? error.message : 'Could not load email evidence')
      })
      .finally(() => {
        if (!cancelled) setBlindLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [blindIndex, sampleItems, workspaceId])

  const submitBlind = async (body: { action: 'blind' | 'ambiguous'; businessType?: string; ambiguityReason?: string }) => {
    if (blindIndex == null) return
    const item = sampleItems[blindIndex]
    if (!item) return
    setBlindBusy(true)
    try {
      const result = await api.verifySubtype(workspaceId, item.classificationId, body)
      setBlindReveal(result)
      setBlindProgress((prev) => ({
        ...prev,
        reviewed: prev.reviewed + 1,
        labeled: prev.labeled + (result.ambiguous ? 0 : 1),
        ambiguous: prev.ambiguous + (result.ambiguous ? 1 : 0),
        remaining: Math.max(0, prev.remaining - 1),
      }))
    } catch (error) {
      setSampleNote(error instanceof Error ? error.message : 'Could not save the label')
    } finally {
      setBlindBusy(false)
    }
  }

  const nextBlind = () => {
    if (blindIndex == null) return
    const next = blindIndex + 1
    if (next >= sampleItems.length) {
      setBlindIndex(null)
      setSampleNote('End of this sample. Load the sample again to pick up any emails you have not labeled.')
      return
    }
    setBlindIndex(next)
  }

  const filterBtn = (active: boolean) => ({
    padding: '5px 12px',
    fontSize: 12,
    fontWeight: 600 as const,
    borderRadius: 6,
    border: active ? '1px solid var(--fo-btn-primary-bg)' : '1px solid var(--fo-border)',
    background: active ? 'var(--fo-btn-primary-bg)' : 'var(--fo-text-on-solid)',
    color: active ? 'var(--fo-text-on-solid)' : 'var(--fo-text-secondary)',
    cursor: 'pointer' as const,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ flexShrink: 0, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700 }}>Email Classification Review</h2>
          {refreshing && <span style={{ fontSize: 11, color: 'var(--fo-text-muted)' }}>Updating…</span>}
        </div>
        <p style={{ fontSize: 13, color: 'var(--fo-text-muted)', margin: '0 0 12px' }}>
          Classification history and evidence inspector. Click a row to see why ForgeOps classified it —
          not an inbox review queue.
        </p>

        <div style={{ marginBottom: 12, padding: 10, border: '1px solid var(--fo-border)', borderRadius: 8, background: 'var(--fo-bg-subtle)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Subtype validation</div>
          <p style={{ fontSize: 12, color: 'var(--fo-text-secondary)', margin: '0 0 8px' }}>
            Loads a stratified sample and hides the stored subtype until you choose a purpose.
            Saved labels stay on the correction history and do not change the classification.
            Reviewed {blindProgress.reviewed} / {blindProgress.target}. Remaining in this queue: {blindProgress.remaining}.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <button type="button" disabled={sampleBusy} onClick={() => void loadSample()} style={filterBtn(false)}>
              {sampleBusy ? 'Sampling…' : 'Load validation sample'}
            </button>
            <button type="button" disabled={shadowBusy} onClick={() => void runShadow()} style={filterBtn(false)}>
              {shadowBusy ? 'Evaluating…' : 'Run shadow evaluation'}
            </button>
          </div>
          {sampleNote && <p style={{ fontSize: 12, color: 'var(--fo-text-secondary)', margin: '0 0 8px' }}>{sampleNote}</p>}
          {shadowNote && <p style={{ fontSize: 12, color: 'var(--fo-text-secondary)', margin: '0 0 8px' }}>{shadowNote}</p>}
          {sampleItems.length > 0 && (
            <div style={{ maxHeight: 160, overflow: 'auto', marginBottom: 8 }}>
              {sampleItems.map((item, index) => (
                <button
                  key={item.classificationId}
                  type="button"
                  onClick={() => setBlindIndex(index)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '4px 0', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  {item.subject || '(no subject)'} · {item.senderName || item.senderEmail}
                </button>
              ))}
            </div>
          )}
          {shadowScore && (
            <div style={{ fontSize: 12, color: 'var(--fo-text-primary)', marginBottom: 8 }}>
              <div>
                Accuracy {shadowScore.accuracy == null ? '—' : `${Math.round(shadowScore.accuracy * 100)}%`}
                {' · '}mistakes {shadowScore.incorrect}
                {' · '}competing recovered {shadowScore.competing.expectedWasCompeting}/{shadowScore.competing.wrongPrimary}
              </div>
              <div>
                {shadowScore.bands.map((band) => (
                  <span key={band.band} style={{ marginRight: 10 }}>
                    {band.band} {band.sampleCount === 0 || band.accuracy == null ? '—' : `${Math.round(band.accuracy * 100)}%`} ({band.sampleCount})
                  </span>
                ))}
              </div>
            </div>
          )}
          {shadowCases.filter((row) => row.predicted !== row.expected).map((row) => (
            <div key={row.classificationId} style={{ fontSize: 11, padding: '6px 0', borderTop: '1px solid var(--fo-border-subtle)' }}>
              <div><strong>{row.expected}</strong> predicted {row.predicted} · {Math.round(row.confidence * 100)}% · competing {row.competingType ?? 'null'} · {row.classifierVersion}</div>
              <div style={{ color: 'var(--fo-text-secondary)' }}>{row.subject}</div>
              <div style={{ color: 'var(--fo-text-secondary)' }}>{row.currentExcerpt}</div>
              {row.threadExcerpts.length > 0 && <div style={{ color: 'var(--fo-text-muted)' }}>Thread: {row.threadExcerpts.join(' · ')}</div>}
              {row.attachmentNames.length > 0 && <div style={{ color: 'var(--fo-text-muted)' }}>Files: {row.attachmentNames.join(', ')}</div>}
              <div>Evidence: {row.evidence.join('; ')}</div>
              <select
                defaultValue=""
                aria-label={`Error category for ${row.classificationId}`}
                onChange={(event) => {
                  const category = event.target.value
                  if (!category) return
                  void api.setSubtypeErrorCategory(workspaceId, row.classificationId, category)
                }}
                style={{ fontSize: 11, marginTop: 4 }}
              >
                <option value="">Why this failed…</option>
                {SUBTYPE_ERROR_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div style={{
            padding: '8px 14px', borderRadius: 8, border: '1px solid var(--fo-border)', background: 'var(--fo-bg-subtle)',
            fontSize: 12, fontWeight: 600, color: 'var(--fo-text-secondary)',
          }}>
            Total: {summary.total}
          </div>
          <div style={{
            padding: '8px 14px', borderRadius: 8, border: '1px solid var(--fo-border)', background: 'var(--fo-accent-soft)',
            fontSize: 12, fontWeight: 600, color: 'var(--fo-info)',
          }}>
            Corrected: {summary.corrected}
          </div>
          <div style={{
            padding: '8px 14px', borderRadius: 8, border: '1px solid var(--fo-border)', background: 'var(--fo-success-bg)',
            fontSize: 12, fontWeight: 600, color: 'var(--fo-success)',
          }}>
            Confirmed: {summary.confirmed}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 11, color: 'var(--fo-text-muted)', fontWeight: 600 }}>History</span>
          {([
            ['ALL', 'All'],
            ['CORRECTED', 'Corrected'],
            ['CONFIRMED', 'Confirmed'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" style={filterBtn(statusFilter === key)} onClick={() => setStatusFilter(key)}>
              {label}
            </button>
          ))}
          <span style={{ color: 'var(--fo-border)', margin: '0 4px' }}>|</span>
          <span style={{ fontSize: 11, color: 'var(--fo-text-muted)', fontWeight: 600 }}>Category</span>
          {([
            ['ALL', 'All'],
            ['BUSINESS', 'Business'],
            ['PERSONAL', 'Personal'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" style={filterBtn(categoryFilter === key)} onClick={() => setCategoryFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 0, border: '1px solid var(--fo-border)', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
          {loading && items.length === 0 ? (
            <p style={{ color: 'var(--fo-text-muted)', padding: 16, fontSize: 13 }}>Loading classifications…</p>
          ) : items.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--fo-text-muted)' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 15, color: 'var(--fo-text-primary)' }}>No classification records</h3>
              <p style={{ margin: 0, fontSize: 13 }}>
                Classified emails for this mailbox will appear here.
              </p>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: 'var(--fo-bg-subtle)', textAlign: 'left', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Date</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Sender</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Subject</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Category</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Type</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Job</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Priority</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>Conf.</th>
                  <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)', borderBottom: '1px solid var(--fo-border-subtle)' }}>History</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const fin = categoryBadge(row.finalCategory)
                  const hist = historyBadge(
                    row.historyStatus ??
                      (row.auditStatus === 'CONFIRMED' ||
                      row.auditStatus === 'CORRECTED' ||
                      row.auditStatus === 'DISMISSED' ||
                      row.auditStatus === 'AUTO'
                        ? row.auditStatus
                        : 'AUTO')
                  )
                  const active = selected?.classificationId === row.classificationId
                  return (
                    <tr
                      key={row.classificationId}
                      style={{
                        borderTop: '1px solid var(--fo-bg-muted)',
                        background: active ? 'var(--fo-accent-soft)' : undefined,
                        cursor: 'pointer',
                      }}
                      onClick={() => setSelected(row)}
                    >
                      <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', color: 'var(--fo-text-secondary)' }}>{formatDate(row.date)}</td>
                      <td style={{ padding: '7px 10px', maxWidth: 150 }}>
                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {row.senderName || row.senderEmail}
                        </div>
                      </td>
                      <td style={{ padding: '7px 10px', maxWidth: 240 }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                          {row.subject || '(no subject)'}
                        </div>
                      </td>
                      <td style={{ padding: '7px 10px' }}><Badge {...fin} /></td>
                      <td style={{ padding: '7px 10px', color: 'var(--fo-text-secondary)', fontSize: 11, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {row.businessTypeKey ?? '—'}
                      </td>
                      <td style={{ padding: '7px 10px', color: 'var(--fo-text-secondary)', fontSize: 11, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {row.job ? (row.job.jobNumber || row.job.name) : '—'}
                      </td>
                      <td style={{ padding: '7px 10px', color: 'var(--fo-text-secondary)' }}>{row.priority ?? '—'}</td>
                      <td style={{ padding: '7px 10px', fontWeight: 600, color: 'var(--fo-text-secondary)' }}>{pct(row.confidence)}</td>
                      <td style={{ padding: '7px 10px' }}><Badge {...hist} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {blindIndex != null && (
          <BlindSubtypeReview
            packet={blindPacket}
            loading={blindLoading}
            busy={blindBusy}
            reveal={blindReveal}
            progress={blindProgress}
            onSubmitSubtype={(businessType) => void submitBlind({ action: 'blind', businessType })}
            onSubmitAmbiguous={(ambiguityReason) => void submitBlind({ action: 'ambiguous', ambiguityReason })}
            onNext={nextBlind}
            onClose={() => setBlindIndex(null)}
          />
        )}

        {blindIndex == null && selected && (
          <ClassificationInspectorPanel
            workspaceId={workspaceId}
            connectionId={connectionId}
            row={selected}
            onClose={() => setSelected(null)}
            onCorrected={() => void load()}
          />
        )}
      </div>

      {totalPages > 1 && (
        <div style={{
          flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '10px 0 0', fontSize: 12, color: 'var(--fo-text-secondary)',
        }}>
          <span>
            Page {page} of {totalPages} · {totalCount} records · {PAGE_SIZE}/page
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} style={{ padding: '4px 12px', fontSize: 12 }}>
              Previous
            </button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} style={{ padding: '4px 12px', fontSize: 12 }}>
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
