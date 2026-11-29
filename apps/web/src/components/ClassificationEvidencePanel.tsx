import {
  buildClassificationEvidenceViewModel,
  extractN8nReviewReasons,
  type ClassificationEvidenceRecord,
} from '../../../../packages/shared/src/reference/classification-evidence-display'

type Props = {
  evidence: unknown
  mailboxCategory?: string | null
  routingHints?: unknown
  /** Shown next to confidence when no evidence-specific label applies. */
  confidence?: number | null
}

function formatSenderStatus(status: string | null): string {
  if (!status) return 'Unknown'
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function formatAdjustment(value: number | null): string {
  if (value == null) return '0'
  if (value > 0) return `+${value}`
  return String(value)
}

/** Email Review evidence panel — presents n8n decision evidence only (no recompute). */
export function ClassificationEvidencePanel({
  evidence,
  mailboxCategory,
  routingHints,
  confidence,
}: Props) {
  const vm = buildClassificationEvidenceViewModel(evidence, mailboxCategory)
  const n8nReasons = extractN8nReviewReasons(routingHints)

  if (!vm && n8nReasons.length === 0) return null

  return (
    <div style={{ background: 'var(--fo-bg-nested)', border: '1px solid var(--fo-border-subtle)', borderRadius: 6, padding: '10px 12px', marginBottom: 10 }}>
      {vm && vm.format === 'legacy_weighted' && (
        <LegacyWeightedEvidence evidence={evidence as ClassificationEvidenceRecord} vm={vm} />
      )}

      {vm && vm.format === 'new_flags' && (
        <NewFlagEvidence vm={vm} confidence={confidence} />
      )}

      {vm && vm.format === 'unknown' && (
        <div style={{ fontSize: 12, color: 'var(--fo-text-secondary)' }}>Classification evidence present (unrecognized format).</div>
      )}

      {n8nReasons.length > 0 && (
        <div style={{ marginTop: vm ? 10 : 0, paddingTop: vm ? 8 : 0, borderTop: vm ? '1px solid var(--fo-border-subtle)' : undefined }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Review reasons
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--fo-text-secondary)', lineHeight: 1.5 }}>
            {n8nReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function LegacyWeightedEvidence({
  evidence,
  vm,
}: {
  evidence: ClassificationEvidenceRecord
  vm: NonNullable<ReturnType<typeof buildClassificationEvidenceViewModel>>
}) {
  return (
    <>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        Classification Evidence (legacy weighted)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
        {(['content', 'sender', 'signature', 'job', 'subject'] as const).map((key) => {
          const signal = evidence[key]
          if (!signal || typeof signal !== 'object') return null
          const s = signal as { probability?: number; weight?: number; contribution?: number; explanation?: string; status?: string }
          const pct = Math.round((s.probability ?? 0) * 100)
          const contrib = Math.round((s.contribution ?? 0) * 100)
          const weight = s.weight ?? 0
          const barColor = pct >= 70 ? 'var(--fo-success)' : pct >= 40 ? 'var(--fo-warning)' : 'var(--fo-border)'
          return (
            <div key={key} style={{ fontSize: 11 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span style={{ fontWeight: 600, textTransform: 'capitalize', color: 'var(--fo-text-secondary)' }}>{key}</span>
                <span style={{ color: 'var(--fo-text-muted)' }}>
                  {pct}% <span style={{ color: 'var(--fo-text-muted)', fontSize: 10 }}>({Math.round(weight * 100)}% wt)</span>
                </span>
              </div>
              <div style={{ height: 6, background: 'var(--fo-border-subtle)', borderRadius: 3, overflow: 'hidden', marginBottom: 3 }}>
                <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 3 }} />
              </div>
              <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', lineHeight: 1.3 }}>
                {s.explanation ?? `Contributes ${contrib}%`}
                {key === 'sender' && s.status && (
                  <span style={{ marginLeft: 4, fontWeight: 500, color: 'var(--fo-text-secondary)' }}>({s.status})</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {vm.legacyFinalBusinessProbability != null && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--fo-border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fo-text-primary)' }}>Final Business Probability</span>
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              color:
                vm.legacyFinalBusinessProbability >= 0.85
                  ? 'var(--fo-success)'
                  : vm.legacyFinalBusinessProbability <= 0.2
                    ? 'var(--fo-accent)'
                    : 'var(--fo-warning)',
            }}
          >
            {Math.round(vm.legacyFinalBusinessProbability * 100)}%
          </span>
        </div>
      )}
    </>
  )
}

function NewFlagEvidence({
  vm,
  confidence,
}: {
  vm: NonNullable<ReturnType<typeof buildClassificationEvidenceViewModel>>
  confidence?: number | null
}) {
  const semantic = vm.signals.filter((s) => s.key === 'content' || s.key === 'subject' || s.key === 'job')
  const sender = vm.signals.find((s) => s.key === 'sender')
  const signature = vm.signals.find((s) => s.key === 'signature')

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
            Classification
          </div>
          {vm.categoryLabel && (
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: 12,
                fontWeight: 700,
                background: vm.categoryLabel === 'BUSINESS' ? 'var(--fo-info-bg)' : 'var(--fo-accent-soft)',
                color: vm.categoryLabel === 'BUSINESS' ? 'var(--fo-info)' : 'var(--fo-accent)',
              }}
            >
              {vm.categoryLabel}
            </span>
          )}
        </div>
        {confidence != null && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginBottom: 2 }}>{vm.confidenceLabel}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fo-text-primary)' }}>{Math.round(confidence * 100)}%</div>
          </div>
        )}
      </div>

      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 2 }}>Decision</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fo-text-primary)' }}>{vm.decisionTitle}</div>
        <div style={{ fontSize: 12, color: 'var(--fo-text-secondary)', marginTop: 2, lineHeight: 1.4 }}>{vm.decisionSummary}</div>
      </div>

      {vm.showOverrideBanner && (
        <div
          style={{
            background: 'var(--fo-warning-bg)',
            border: '1px solid var(--fo-warning-bg)',
            borderRadius: 6,
            padding: '8px 10px',
            marginBottom: 8,
            fontSize: 12,
            color: 'var(--fo-warning)',
            fontWeight: 600,
          }}
        >
          Confirmed personal sender overridden
        </div>
      )}

      {vm.showConfirmedSenderBanner && !vm.showOverrideBanner && (
        <div style={{ fontSize: 12, color: 'var(--fo-text-secondary)', marginBottom: 8 }}>
          {sender?.status ? formatSenderStatus(sender.status) : 'Confirmed sender'} determined classification.
          Cumulative scoring was not used.
        </div>
      )}

      {vm.showStrongSignals && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 4 }}>Strong signals</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {semantic.map((s) => (
              <div key={s.key} style={{ fontSize: 12, color: 'var(--fo-text-secondary)', display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ width: 14, textAlign: 'center', color: s.strongFlag ? 'var(--fo-success)' : 'var(--fo-text-muted)' }}>
                  {s.strongFlag ? '✓' : '○'}
                </span>
                <span style={{ fontWeight: 600, minWidth: 64 }}>{s.label}</span>
                <span style={{ color: 'var(--fo-text-secondary)' }}>
                  {s.probabilityPct != null ? `${s.probabilityPct}%` : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {sender && (
        <div style={{ marginBottom: 8, fontSize: 12, color: 'var(--fo-text-secondary)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 2 }}>Sender</div>
          <div>
            {formatSenderStatus(sender.status)}
            {vm.showCumulativeBreakdown && (
              <span style={{ color: 'var(--fo-text-muted)' }}>
                {' '}
                · Adjustment: {formatAdjustment(sender.cumulativeAdjustment)}
              </span>
            )}
          </div>
        </div>
      )}

      {vm.showCumulativeBreakdown && vm.cumulative && (
        <div
          style={{
            background: 'var(--fo-bg-card)',
            border: '1px solid var(--fo-border)',
            borderRadius: 6,
            padding: '8px 10px',
            marginBottom: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Cumulative evidence score
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px', fontSize: 12, color: 'var(--fo-text-secondary)' }}>
            <span>Content</span>
            <span style={{ fontWeight: 600 }}>{vm.cumulative.contentPoints ?? '—'} points</span>
            <span>Subject</span>
            <span style={{ fontWeight: 600 }}>{vm.cumulative.subjectPoints ?? '—'} points</span>
            <span>Job</span>
            <span style={{ fontWeight: 600 }}>{vm.cumulative.jobPoints ?? '—'} points</span>
            <span>Sender adjustment</span>
            <span style={{ fontWeight: 600 }}>{formatAdjustment(vm.cumulative.senderAdjustment)}</span>
          </div>
          <div
            style={{
              marginTop: 8,
              paddingTop: 8,
              borderTop: '1px solid var(--fo-border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              fontSize: 13,
            }}
          >
            <span style={{ fontWeight: 600, color: 'var(--fo-text-primary)' }}>
              {vm.cumulative.total ?? '—'} / {vm.cumulative.threshold ?? 150} required
            </span>
            <span style={{ fontWeight: 700, color: vm.categoryLabel === 'BUSINESS' ? 'var(--fo-info)' : 'var(--fo-accent)' }}>
              → {vm.categoryLabel === 'BUSINESS' ? 'Business' : vm.categoryLabel === 'PERSONAL' ? 'Personal' : '—'}
            </span>
          </div>
          <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 4 }}>
            Evidence score (not a probability percentage)
          </div>
        </div>
      )}

      {signature && !signature.includedInDecision && (
        <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 4 }}>
          Signature excluded from classification
          {signature.probabilityPct != null ? ` (${signature.probabilityPct}%)` : ''}.
        </div>
      )}
    </>
  )
}
