/**
 * Model Selection Panel for Job Matcher historical evaluations.
 * Registry-driven — not hardcoded to exactly three policies.
 */
import type { CSSProperties } from 'react'
import {
  getProductionJobMatchIdentityPolicy,
  listEvaluationSelectablePolicies,
  type JobMatchEvaluationSelectablePolicyId,
  type JobMatchPolicyRegistryEntry,
  type JobMatchRunnablePolicyId,
} from '@forgeops/shared/jobs/job-match-policy-registry'

export type ModelSelectionMode = 'SINGLE' | 'COMPARE'

/**
 * Policies the operator may select for a *new* evaluation.
 * Excludes retired historical ids (e.g. CONTEXT_AWARE_V3).
 * May include legacy BASELINE / V1 via compareWith mapping.
 */
export type ModelSelectionState = {
  mode: ModelSelectionMode
  selectedPolicyIds: JobMatchRunnablePolicyId[]
}

export function defaultModelSelection(): ModelSelectionState {
  const production = getProductionJobMatchIdentityPolicy()
  return { mode: 'SINGLE', selectedPolicyIds: [production] }
}

/** Map legacy evaluationMode dropdown values onto the new panel state. */
export function modelSelectionFromLegacyEvalMode(
  evaluationMode: string | null | undefined
): ModelSelectionState {
  const production = getProductionJobMatchIdentityPolicy()
  switch (evaluationMode) {
    case 'COMPARE_V2_1':
      return {
        mode: 'COMPARE',
        selectedPolicyIds: [production, 'CONTEXT_AWARE_V2_1'],
      }
    case 'COMPARE_V2_2':
      return {
        mode: 'COMPARE',
        selectedPolicyIds: [production, 'CONTEXT_AWARE_V2_2'],
      }
    case 'COMPARE_ALL':
      return {
        mode: 'COMPARE',
        selectedPolicyIds: listEvaluationSelectablePolicies().map((e) => e.id),
      }
    case 'COMPARE_V1':
      return {
        mode: 'COMPARE',
        selectedPolicyIds: ['BASELINE', 'CONTEXT_AWARE_V1'],
      }
    case 'COMPARE_V2':
      return {
        mode: 'COMPARE',
        selectedPolicyIds: ['CONTEXT_AWARE_V1', production],
      }
    default:
      return defaultModelSelection()
  }
}

export function canRunModelSelection(state: ModelSelectionState): boolean {
  if (state.mode === 'SINGLE') return state.selectedPolicyIds.length === 1
  return state.selectedPolicyIds.length >= 2
}

export function JobMatcherModelSelectionPanel({
  value,
  onChange,
  disabled,
}: {
  value: ModelSelectionState
  onChange: (next: ModelSelectionState) => void
  disabled?: boolean
}) {
  const options = listEvaluationSelectablePolicies()
  const production = getProductionJobMatchIdentityPolicy()

  const setMode = (mode: ModelSelectionMode) => {
    if (mode === 'SINGLE') {
      const keep =
        value.selectedPolicyIds.find((id) =>
          options.some((o) => o.id === id)
        ) ?? production
      onChange({ mode: 'SINGLE', selectedPolicyIds: [keep] })
      return
    }
    // Entering compare: keep current selection if ≥2, else production + first other.
    if (value.selectedPolicyIds.length >= 2) {
      onChange({ mode: 'COMPARE', selectedPolicyIds: value.selectedPolicyIds })
      return
    }
    const first = value.selectedPolicyIds[0] ?? production
    const second =
      options.find((o) => o.id !== first)?.id ??
      options.find((o) => o.id === production)?.id ??
      options[0]?.id
    const ids = second && second !== first ? [first, second] : [first]
    onChange({ mode: 'COMPARE', selectedPolicyIds: ids })
  }

  const selectSingle = (id: JobMatchEvaluationSelectablePolicyId) => {
    onChange({ mode: 'SINGLE', selectedPolicyIds: [id] })
  }

  const toggleCompare = (id: JobMatchEvaluationSelectablePolicyId) => {
    const set = new Set(value.selectedPolicyIds)
    if (set.has(id)) set.delete(id)
    else set.add(id)
    const next = options
      .map((o) => o.id)
      .filter((pid) => set.has(pid))
    onChange({ mode: 'COMPARE', selectedPolicyIds: next })
  }

  const compareReady = canRunModelSelection(value)

  return (
    <div
      data-testid="job-matcher-model-selection"
      style={{
        border: '1px solid var(--fo-border)',
        borderRadius: 8,
        padding: '10px 12px',
        background: 'var(--fo-bg-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ fontWeight: 650, fontSize: 12 }}>Model selection</div>
        <div style={{ display: 'flex', gap: 4 }}>
          <ModeChip
            active={value.mode === 'SINGLE'}
            disabled={disabled}
            onClick={() => setMode('SINGLE')}
            label="Single model"
            testId="job-matcher-mode-single"
          />
          <ModeChip
            active={value.mode === 'COMPARE'}
            disabled={disabled}
            onClick={() => setMode('COMPARE')}
            label="Compare models"
            testId="job-matcher-mode-compare"
          />
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: 8,
        }}
      >
        {options.map((entry) =>
          value.mode === 'SINGLE' ? (
            <SingleCard
              key={entry.id}
              entry={entry}
              selected={value.selectedPolicyIds[0] === entry.id}
              disabled={disabled}
              onSelect={() => selectSingle(entry.id)}
            />
          ) : (
            <CompareCard
              key={entry.id}
              entry={entry}
              checked={value.selectedPolicyIds.includes(entry.id)}
              disabled={disabled}
              onToggle={() => toggleCompare(entry.id)}
            />
          )
        )}
      </div>

      {value.mode === 'COMPARE' && !compareReady ? (
        <div
          data-testid="job-matcher-compare-min-hint"
          style={{ fontSize: 11, color: 'var(--fo-warning)' }}
        >
          Select at least two models to run a comparison.
        </div>
      ) : (
        <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>
          Production remains {production}. Experimental models never change
          production assignment.
        </div>
      )}
    </div>
  )
}

function ModeChip({
  active,
  disabled,
  onClick,
  label,
  testId,
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  label: string
  testId: string
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...chipStyle,
        background: active ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
        color: active ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {label}
    </button>
  )
}

function SingleCard({
  entry,
  selected,
  disabled,
  onSelect,
}: {
  entry: JobMatchPolicyRegistryEntry
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      data-testid={`job-matcher-model-single-${entry.id}`}
      disabled={disabled}
      onClick={onSelect}
      style={{
        ...cardStyle,
        borderColor: selected ? 'var(--fo-text-primary)' : 'var(--fo-border)',
        background: selected ? 'var(--fo-bg-subtle)' : 'var(--fo-text-on-solid)',
        textAlign: 'left',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <span
          aria-hidden
          style={{
            width: 14,
            height: 14,
            marginTop: 2,
            borderRadius: '50%',
            border: selected ? '4px solid var(--fo-text-primary)' : '2px solid var(--fo-text-muted)',
            flexShrink: 0,
            boxSizing: 'border-box',
          }}
        />
        <CardBody entry={entry} />
      </div>
    </button>
  )
}

function CompareCard({
  entry,
  checked,
  disabled,
  onToggle,
}: {
  entry: JobMatchPolicyRegistryEntry
  checked: boolean
  disabled?: boolean
  onToggle: () => void
}) {
  return (
    <label
      data-testid={`job-matcher-model-compare-${entry.id}`}
      style={{
        ...cardStyle,
        borderColor: checked ? 'var(--fo-text-primary)' : 'var(--fo-border)',
        background: checked ? 'var(--fo-bg-subtle)' : 'var(--fo-text-on-solid)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          style={{ marginTop: 2 }}
        />
        <CardBody entry={entry} />
      </div>
    </label>
  )
}

function CardBody({ entry }: { entry: JobMatchPolicyRegistryEntry }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <span style={{ fontWeight: 650, fontSize: 12 }}>{entry.displayName}</span>
        {entry.productionDefault ? (
          <span style={badge('var(--fo-success-bg)', 'var(--fo-success)')}>Production</span>
        ) : null}
        {entry.experimental ? (
          <span style={badge('var(--fo-warning-bg)', 'var(--fo-warning)')}>Experimental</span>
        ) : null}
      </div>
      <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)', marginTop: 2 }}>
        {entry.description}
      </div>
      <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 2 }}>
        {entry.id}
        {entry.experimentSummary ? ` · ${entry.experimentSummary}` : ''}
      </div>
    </div>
  )
}

function badge(bg: string, color: string): CSSProperties {
  return {
    fontSize: 10,
    fontWeight: 650,
    padding: '1px 6px',
    borderRadius: 4,
    background: bg,
    color,
  }
}

const chipStyle: CSSProperties = {
  padding: '4px 10px',
  border: '1px solid var(--fo-border-strong)',
  borderRadius: 6,
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
}

const cardStyle: CSSProperties = {
  border: '1px solid var(--fo-border)',
  borderRadius: 8,
  padding: '8px 10px',
  display: 'block',
}
