import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { api, type JobLookup } from '../api'

export function formatJobPrimaryLabel(job: Pick<JobLookup, 'name' | 'jobNumber'>, maxLen = 28): string {
  const name = job.name?.trim() || 'Untitled job'
  if (name.length <= maxLen) return name
  return `${name.slice(0, Math.max(1, maxLen - 1))}…`
}

export function formatJobSecondaryLabel(
  job: Pick<JobLookup, 'jobNumber' | 'customerName'> & { status?: string | null }
): string {
  const parts: string[] = []
  if (job.jobNumber) parts.push(`#${job.jobNumber}`)
  if (job.status) parts.push(job.status)
  if (job.customerName) parts.push(job.customerName)
  return parts.join(' · ')
}

export function formatJobTooltip(
  job: Pick<JobLookup, 'name' | 'jobNumber' | 'customerName'> & { status?: string | null }
): string {
  const bits = [job.name]
  if (job.jobNumber) bits.push(`#${job.jobNumber}`)
  if (job.status) bits.push(job.status)
  if (job.customerName) bits.push(job.customerName)
  return bits.filter(Boolean).join(' — ')
}

/** Default truncation for prominent inbox Job tags (name-first). */
export const INBOX_JOB_TAG_MAX_LEN = 40

type InboxJobTagProps = {
  job?:
    | (Pick<JobLookup, 'name' | 'jobNumber' | 'customerName'> & {
        status?: string | null
      })
    | null
  disabled?: boolean
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void
  /** Wider on desktop table; slightly tighter on mobile cards. */
  maxWidth?: number
  maxLen?: number
}

/**
 * Prominent inbox Job assignment chip — name-first, tooltip for full name.
 * Presentation only; assignment logic stays in the parent.
 */
export function InboxJobTag({
  job,
  disabled,
  onClick,
  maxWidth = 260,
  maxLen = INBOX_JOB_TAG_MAX_LEN,
}: InboxJobTagProps) {
  const assigned = Boolean(job)
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={assigned ? 'Change Job assignment' : 'Assign email to Job'}
      onClick={onClick}
      title={job ? formatJobTooltip(job) : 'Assign email to Job'}
      style={{
        fontSize: 13,
        fontWeight: 600,
        padding: '5px 11px',
        borderRadius: 8,
        border: assigned ? '1px solid var(--fo-success-bg)' : '1px solid var(--fo-border)',
        background: assigned ? 'var(--fo-success-bg)' : 'var(--fo-bg-muted)',
        color: assigned ? 'var(--fo-success)' : 'var(--fo-text-secondary)',
        whiteSpace: 'nowrap',
        cursor: disabled ? 'default' : 'pointer',
        maxWidth,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        display: 'inline-block',
        lineHeight: 1.25,
        textAlign: 'left',
        verticalAlign: 'middle',
      }}
    >
      {job ? formatJobPrimaryLabel(job, maxLen) : 'Unassigned'}
    </button>
  )
}

type Props = {
  workspaceId: string
  selectedJobId?: string | null
  onSelect: (job: JobLookup) => void
  onRemove?: () => void
  removeLabel?: string
  disabled?: boolean
  /** Compact absolute dropdown (inbox table) vs panel (detail). */
  variant?: 'dropdown' | 'panel'
  onClose?: () => void
  autoFocus?: boolean
}

/**
 * Searchable job assigner — primary label is job NAME; number/customer secondary.
 * Debounced server lookup (~280ms); does not preload thousands of jobs.
 */
export function JobAssignPicker({
  workspaceId,
  selectedJobId,
  onSelect,
  onRemove,
  removeLabel,
  disabled,
  variant = 'dropdown',
  onClose,
  autoFocus = true,
}: Props) {
  const [query, setQuery] = useState('')
  const [jobs, setJobs] = useState<JobLookup[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    const seq = ++seqRef.current
    const handle = setTimeout(() => {
      setLoading(true)
      setError(null)
      api
        .getJobsLookup(workspaceId, {
          showArchived: false,
          ...(query.trim() ? { search: query.trim() } : {}),
        })
        .then((r) => {
          if (seq !== seqRef.current) return
          setJobs(r.jobs)
        })
        .catch((e) => {
          if (seq !== seqRef.current) return
          setError(e instanceof Error ? e.message : 'Failed to load jobs')
          setJobs([])
        })
        .finally(() => {
          if (seq === seqRef.current) setLoading(false)
        })
    }, 280)
    return () => clearTimeout(handle)
  }, [workspaceId, query])

  const shellStyle: CSSProperties =
    variant === 'dropdown'
      ? {
          position: 'absolute',
          top: '100%',
          left: 0,
          zIndex: 30,
          background: 'var(--fo-bg-card)',
          border: '1px solid var(--fo-border)',
          borderRadius: 6,
          boxShadow: 'var(--fo-shadow-lg)',
          width: 280,
          maxHeight: 280,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }
      : {
          border: '1px solid var(--fo-border)',
          borderRadius: 8,
          background: 'var(--fo-bg-card)',
          maxHeight: 320,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }

  return (
    <div style={shellStyle} onClick={(e) => e.stopPropagation()}>
      <div style={{ padding: 8, borderBottom: '1px solid var(--fo-bg-muted)' }}>
        <input
          ref={inputRef}
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search job name, #, or customer…"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '6px 8px',
            fontSize: 12,
            border: '1px solid var(--fo-border)',
            borderRadius: 4,
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose?.()
          }}
        />
      </div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {onRemove && (
          <div
            onClick={() => {
              if (disabled) return
              onRemove()
              onClose?.()
            }}
            style={{
              padding: '8px 10px',
              fontSize: 11,
              color: 'var(--fo-danger)',
              cursor: disabled ? 'not-allowed' : 'pointer',
              borderBottom: '1px solid var(--fo-bg-muted)',
            }}
          >
            {removeLabel ?? 'Remove job'}
          </div>
        )}
        {loading && jobs.length === 0 && (
          <div style={{ padding: '10px', fontSize: 11, color: 'var(--fo-text-muted)' }}>Searching…</div>
        )}
        {error && (
          <div style={{ padding: '10px', fontSize: 11, color: 'var(--fo-danger)' }}>{error}</div>
        )}
        {!loading && !error && jobs.length === 0 && (
          <div style={{ padding: '10px', fontSize: 11, color: 'var(--fo-text-muted)' }}>
            {query.trim() ? 'No matching jobs' : 'No jobs available'}
          </div>
        )}
        {jobs.map((j) => {
          const active = selectedJobId === j.id
          const secondary = formatJobSecondaryLabel(j)
          return (
            <div
              key={j.id}
              title={formatJobTooltip(j)}
              onClick={() => {
                if (disabled) return
                onSelect(j)
                onClose?.()
              }}
              style={{
                padding: '8px 10px',
                cursor: disabled ? 'not-allowed' : 'pointer',
                background: active ? 'var(--fo-success-bg)' : 'transparent',
                borderBottom: '1px solid var(--fo-bg-nested)',
              }}
              onMouseOver={(e) => {
                if (!active) e.currentTarget.style.background = 'var(--fo-border-subtle)'
              }}
              onMouseOut={(e) => {
                if (!active) e.currentTarget.style.background = 'transparent'
              }}
            >
              <div style={{ fontSize: 12, fontWeight: active ? 700 : 600, color: 'var(--fo-text-brand)' }}>
                {j.name}
              </div>
              {secondary && (
                <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 2 }}>{secondary}</div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Inbox toolbar job filter — searchable like JobAssignPicker.
 * Values: "" (all), "assigned" (any job), "unassigned", or a job id.
 */
export function JobFilterSelect({
  workspaceId,
  value,
  onChange,
  className,
}: {
  workspaceId: string
  value: string
  onChange: (value: string) => void
  /** Optional class for toolbar styling (e.g. inbox filter bar). */
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [jobs, setJobs] = useState<JobLookup[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedJob, setSelectedJob] = useState<JobLookup | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  useEffect(() => {
    if (!open) return
    const seq = ++seqRef.current
    const handle = window.setTimeout(() => {
      setLoading(true)
      api
        .getJobsLookup(workspaceId, {
          showArchived: false,
          ...(query.trim() ? { search: query.trim() } : {}),
        })
        .then((r) => {
          if (seq !== seqRef.current) return
          setJobs(r.jobs)
          if (value && value !== 'unassigned' && value !== 'assigned') {
            const hit = r.jobs.find((j) => j.id === value)
            if (hit) setSelectedJob(hit)
          }
        })
        .catch(() => {
          if (seq === seqRef.current) setJobs([])
        })
        .finally(() => {
          if (seq === seqRef.current) setLoading(false)
        })
    }, 220)
    return () => window.clearTimeout(handle)
  }, [workspaceId, query, open, value])

  useEffect(() => {
    if (!value || value === 'unassigned' || value === 'assigned') setSelectedJob(null)
  }, [value])

  const buttonLabel =
    value === ''
      ? 'Jobs'
      : value === 'assigned'
        ? 'Any job'
        : value === 'unassigned'
          ? 'No job'
          : selectedJob
            ? `${selectedJob.name}${selectedJob.jobNumber ? ` (#${selectedJob.jobNumber})` : ''}`
            : 'Job…'

  const pick = (next: string, job?: JobLookup | null) => {
    onChange(next)
    setSelectedJob(job ?? null)
    setOpen(false)
    setQuery('')
  }

  const active = Boolean(open || value)
  const chipClass = className
    ? [
        className,
        'inbox-chip',
        'inbox-chip-jobs',
        'has-caret',
        value ? 'is-soft-active' : '',
      ]
        .filter(Boolean)
        .join(' ')
    : undefined

  return (
    <div
      ref={rootRef}
      className={className ? 'inbox-chip-wrap' : undefined}
      style={className ? undefined : { position: 'relative' }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={selectedJob ? formatJobTooltip(selectedJob) : buttonLabel}
        className={chipClass}
        style={
          chipClass
            ? undefined
            : {
                padding: '3px 8px',
                fontSize: 11,
                borderRadius: 6,
                border: active ? '1px solid var(--fo-btn-primary-bg)' : '1px solid var(--fo-border)',
                background: active ? 'var(--fo-btn-primary-bg)' : 'var(--fo-text-on-solid)',
                color: active ? 'var(--fo-text-on-solid)' : 'var(--fo-text-secondary)',
                cursor: 'pointer',
                maxWidth: 180,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }
        }
      >
        {chipClass ? <span className="inbox-chip-label">{buttonLabel}</span> : buttonLabel}
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            zIndex: 40,
            marginTop: 4,
            background: 'var(--fo-bg-card)',
            border: '1px solid var(--fo-border)',
            borderRadius: 6,
            boxShadow: 'var(--fo-shadow-lg)',
            width: 280,
            maxHeight: 300,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: 8, borderBottom: '1px solid var(--fo-bg-muted)' }}>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search job name, #, or customer…"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '6px 8px',
                fontSize: 12,
                border: '1px solid var(--fo-border)',
                borderRadius: 4,
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setOpen(false)
                  setQuery('')
                }
              }}
            />
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {!query.trim() && (
              <>
                <JobFilterRow
                  label="Jobs (all)"
                  active={value === ''}
                  onClick={() => pick('')}
                />
                <JobFilterRow
                  label="Any job"
                  active={value === 'assigned'}
                  onClick={() => pick('assigned')}
                />
                <JobFilterRow
                  label="No job"
                  active={value === 'unassigned'}
                  onClick={() => pick('unassigned')}
                />
              </>
            )}
            {loading && jobs.length === 0 && (
              <div style={{ padding: 10, fontSize: 11, color: 'var(--fo-text-muted)' }}>Searching…</div>
            )}
            {!loading && query.trim() && jobs.length === 0 && (
              <div style={{ padding: 10, fontSize: 11, color: 'var(--fo-text-muted)' }}>No matching jobs</div>
            )}
            {jobs.map((j) => (
              <JobFilterRow
                key={j.id}
                label={j.name}
                secondary={formatJobSecondaryLabel(j)}
                title={formatJobTooltip(j)}
                active={value === j.id}
                onClick={() => pick(j.id, j)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function JobFilterRow({
  label,
  secondary,
  title,
  active,
  onClick,
}: {
  label: string
  secondary?: string
  title?: string
  active: boolean
  onClick: () => void
}) {
  return (
    <div
      title={title}
      onClick={onClick}
      style={{
        padding: '8px 10px',
        cursor: 'pointer',
        background: active ? 'var(--fo-accent-soft)' : 'transparent',
        borderBottom: '1px solid var(--fo-bg-nested)',
      }}
      onMouseOver={(e) => {
        if (!active) e.currentTarget.style.background = 'var(--fo-border-subtle)'
      }}
      onMouseOut={(e) => {
        e.currentTarget.style.background = active ? 'var(--fo-accent-soft)' : 'transparent'
      }}
    >
      <div style={{ fontSize: 12, fontWeight: active ? 700 : 500, color: 'var(--fo-text-brand)' }}>
        {active ? `✓ ${label}` : label}
      </div>
      {secondary && (
        <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 2 }}>{secondary}</div>
      )}
    </div>
  )
}
