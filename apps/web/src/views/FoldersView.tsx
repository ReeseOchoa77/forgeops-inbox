import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  ApiRequestError,
  type ConnectionSummary,
  type DiscoveredFolderItem,
  type JobLookup,
  type ProjectFolderScanSummary,
} from '../api'
import {
  displayedAnalyzeEmailCounts,
  isAnalyzeRunInProgress,
  readRememberedAnalyzeRun,
  rememberAnalyzeRun,
  type AnalyzeRunProgressView,
} from '../analyze-run-memory'
import { JobAssignPicker, formatJobPrimaryLabel, formatJobSecondaryLabel } from '../components/JobAssignPicker'

type MatchUi = 'UNMATCHED' | 'SUGGESTED' | 'VERIFIED' | 'IGNORED' | 'ARCHIVED'

function toMatchUi(status: DiscoveredFolderItem['status']): MatchUi {
  switch (status) {
    case 'DISCOVERED':
      return 'UNMATCHED'
    case 'MATCHED':
      return 'SUGGESTED'
    case 'APPROVED':
      return 'VERIFIED'
    case 'IGNORED':
      return 'IGNORED'
    case 'ARCHIVED':
      return 'ARCHIVED'
  }
}

function matchBadgeStyle(status: MatchUi): { bg: string; color: string } {
  switch (status) {
    case 'VERIFIED':
      return { bg: 'var(--fo-success-bg)', color: 'var(--fo-success)' }
    case 'SUGGESTED':
      return { bg: 'var(--fo-warning-bg)', color: 'var(--fo-warning)' }
    case 'UNMATCHED':
      return { bg: 'var(--fo-border-subtle)', color: 'var(--fo-text-secondary)' }
    case 'IGNORED':
      return { bg: 'var(--fo-bg-muted)', color: 'var(--fo-text-muted)' }
    case 'ARCHIVED':
      return { bg: 'var(--fo-bg-muted)', color: 'var(--fo-text-muted)' }
  }
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

function isOutlookConnection(c: ConnectionSummary): boolean {
  return c.provider.toLowerCase() === 'outlook' && c.status !== 'DISCONNECTED'
}

function isProjectFolderEligible(c: ConnectionSummary): boolean {
  return (
    isOutlookConnection(c) &&
    c.authorizationStatus === 'CONNECTED' &&
    c.capabilities.directProviderAccess
  )
}

function friendlyLoadError(raw: string, cause?: unknown): string {
  const msg = raw.trim()
  const causeObj =
    cause && typeof cause === 'object'
      ? (cause as {
          prismaCode?: string | null
          message?: string
          stage?: string
          name?: string
        })
      : null
  const parts: string[] = []
  if (causeObj?.stage) parts.push(`stage=${causeObj.stage}`)
  if (causeObj?.prismaCode) parts.push(`[${causeObj.prismaCode}]`)
  if (causeObj?.message) parts.push(causeObj.message.slice(0, 240))
  else if (causeObj?.name) parts.push(causeObj.name)
  const causeSuffix = parts.length ? ` — ${parts.join(' ')}` : ''

  // Prefer the server's full message (now includes Unexpected detail / stage).
  if (msg) return msg + (causeSuffix && !msg.includes('stage=') && !msg.includes('[P') ? causeSuffix : '')
  return 'Could not load discovered folders' + causeSuffix
}

/** Human-readable matchReason from matchFolderToExistingJobs / manual actions. */
function formatMatchReason(reason: string | null | undefined): string {
  if (!reason) return '—'
  switch (reason) {
    case 'exact_job_number':
      return 'Exact job number'
    case 'exact_job_name':
      return 'Normalized job name'
    case 'alias':
      return 'Job alias'
    case 'ambiguous_job_number':
      return 'Ambiguous job number'
    case 'ambiguous_job_name':
      return 'Ambiguous job name'
    case 'ambiguous_alias':
      return 'Ambiguous alias'
    case 'manual':
    case 'user_match':
      return 'Manual selection'
    default:
      return reason.replace(/_/g, ' ')
  }
}

interface Props {
  workspaceId: string
  /** Global inbox selection — used as initial mailbox hint only. */
  connectionId: string
  userRole?: string
  /** When true, omit page-level Email Analysis H1 (parent EmailAnalysisView owns it). */
  embedded?: boolean
}

/**
 * Project Folder Analysis: native /Projects folder discovery + Job matching.
 * Scan is explicit — never runs on mount.
 */
export function FoldersView({ workspaceId, connectionId, userRole = 'MEMBER', embedded = false }: Props) {
  const canEdit = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER'].includes(userRole)
  const canAdmin = userRole === 'OWNER' || userRole === 'ADMIN'

  const [connections, setConnections] = useState<ConnectionSummary[]>([])
  const [selectedConnectionId, setSelectedConnectionId] = useState('')
  const [folders, setFolders] = useState<DiscoveredFolderItem[]>([])
  const [jobsWithoutFolder, setJobsWithoutFolder] = useState<JobLookup[]>([])
  const [jobsWithoutFolderTotal, setJobsWithoutFolderTotal] = useState(0)
  const [jobsTotal, setJobsTotal] = useState(0)
  const [loadingList, setLoadingList] = useState(false)
  const [connectionsLoaded, setConnectionsLoaded] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanSummary, setScanSummary] = useState<ProjectFolderScanSummary | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | MatchUi | 'JOBS_WITHOUT_FOLDER'>('all')
  const [matchFolderId, setMatchFolderId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState('')
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set())
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeRunId, setAnalyzeRunId] = useState<string | null>(null)
  const [analyzeProgress, setAnalyzeProgress] = useState<AnalyzeRunProgressView | null>(null)
  const loadSeqRef = useRef(0)
  const pollGenRef = useRef(0)

  const outlookConnections = useMemo(
    () => connections.filter(isOutlookConnection),
    [connections]
  )

  const selectedConn = outlookConnections.find((c) => c.id === selectedConnectionId) ?? null
  const mailboxReady = Boolean(selectedConn && isProjectFolderEligible(selectedConn))
  const mailboxNeedsAuth = Boolean(
    selectedConn &&
      (selectedConn.authorizationStatus === 'REQUIRED' ||
        selectedConn.authorizationStatus === 'REAUTHORIZATION_REQUIRED' ||
        !selectedConn.capabilities.directProviderAccess)
  )

  const loadFolders = useCallback(
    async (connectionIdForScope: string) => {
      const seq = ++loadSeqRef.current
      setLoadingList(true)
      setError('')
      try {
        const res = await api.getDiscoveredFolders(workspaceId, {
          connectionId: connectionIdForScope,
          pageSize: 200,
        })
        // Ignore stale responses from overlapping loads (Strict Mode / connection churn).
        if (seq !== loadSeqRef.current) return
        setFolders(res.folders)
        setError('')

        // Best-effort secondary list — must not blank the folder table if this route
        // is briefly unavailable during a rolling deploy.
        try {
          const unmatchedJobs = await api.getJobsWithoutProjectFolder(
            workspaceId,
            connectionIdForScope,
            200
          )
          if (seq !== loadSeqRef.current) return
          setJobsWithoutFolder(unmatchedJobs.jobs)
          setJobsWithoutFolderTotal(unmatchedJobs.total)
          setJobsTotal(unmatchedJobs.jobsTotal ?? 0)
        } catch (jobsErr) {
          if (seq !== loadSeqRef.current) return
          console.warn('[Email Analysis] jobs-without-folder failed', {
            workspaceId,
            connectionId: connectionIdForScope,
            message: jobsErr instanceof Error ? jobsErr.message : jobsErr,
          })
          setJobsWithoutFolder([])
          setJobsWithoutFolderTotal(0)
          setJobsTotal(0)
        }
      } catch (e) {
        if (seq !== loadSeqRef.current) return
        console.error('[Email Analysis] discovered-folders failed', {
          workspaceId,
          connectionId: connectionIdForScope,
          message: e instanceof Error ? e.message : e,
          status: e instanceof ApiRequestError ? e.status : undefined,
          code: e instanceof ApiRequestError ? e.code : undefined,
          stage: e instanceof ApiRequestError ? e.stage : undefined,
          cause: e instanceof ApiRequestError ? e.causePayload : undefined,
        })
        setFolders([])
        setJobsWithoutFolder([])
        setJobsWithoutFolderTotal(0)
        setJobsTotal(0)
        const causeForUi =
          e instanceof ApiRequestError
            ? {
                ...(typeof e.causePayload === 'object' && e.causePayload
                  ? (e.causePayload as object)
                  : {}),
                ...(e.stage ? { stage: e.stage } : {}),
                ...(e.errorName ? { name: e.errorName } : {}),
              }
            : undefined
        setError(
          friendlyLoadError(
            e instanceof Error ? e.message : 'Could not load discovered folders',
            causeForUi
          )
        )
      } finally {
        if (seq === loadSeqRef.current) setLoadingList(false)
      }
    },
    [workspaceId]
  )

  // Load connections when Email Analysis tab is shown — not a folder scan.
  useEffect(() => {
    let cancelled = false
    setConnectionsLoaded(false)
    api
      .getConnections(workspaceId)
      .then((r) => {
        if (cancelled) return
        setConnections(r.connections)
        const outlook = r.connections.filter(isOutlookConnection)
        const preferred =
          outlook.find((c) => c.id === connectionId)?.id ??
          (outlook.length === 1 ? outlook[0]?.id : undefined) ??
          outlook.find((c) => c.status === 'ACTIVE' && isProjectFolderEligible(c))?.id ??
          ''
        setSelectedConnectionId(preferred || '')
        setConnectionsLoaded(true)
      })
      .catch((e) => {
        if (cancelled) return
        setConnections([])
        setSelectedConnectionId('')
        setConnectionsLoaded(true)
        setError(
          friendlyLoadError(e instanceof Error ? e.message : 'Could not load mailboxes')
        )
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, connectionId])

  // Load persisted folders only for a selected Outlook mailbox (no Graph scan).
  useEffect(() => {
    setSelectedFolderIds(new Set())
    setScanSummary(null)
    if (!selectedConnectionId) {
      setFolders([])
      setJobsWithoutFolder([])
      setJobsWithoutFolderTotal(0)
      setJobsTotal(0)
      return
    }
    if (!outlookConnections.some((c) => c.id === selectedConnectionId)) {
      setFolders([])
      setJobsWithoutFolder([])
      setJobsWithoutFolderTotal(0)
      setJobsTotal(0)
      return
    }
    void loadFolders(selectedConnectionId)
  }, [selectedConnectionId, outlookConnections, loadFolders])

  const handleScan = async () => {
    if (!selectedConnectionId || !selectedConn) {
      setError('No Outlook mailbox selected')
      return
    }
    if (!isProjectFolderEligible(selectedConn)) {
      setError('Outlook authorization required')
      return
    }
    setScanning(true)
    setError('')
    setScanSummary(null)
    try {
      const summary = await api.scanProjectFolders(workspaceId, selectedConnectionId)
      setScanSummary(summary)
      await loadFolders(selectedConnectionId)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Scan failed'
      if (/not authorized|reconnect/i.test(msg)) setError('Outlook authorization required')
      else if (/Projects folder not found/i.test(msg)) setError('Projects folder not found')
      else if (/Multiple top-level Projects/i.test(msg))
        setError('Multiple top-level Projects folders found')
      else if (/migration has not been applied/i.test(msg))
        setError('Required database migration has not been applied')
      else setError(msg)
    } finally {
      setScanning(false)
    }
  }

  const applyAnalyzeRun = useCallback((
    connectionIdForRun: string,
    run: {
      id: string
      status: string
      errorMessage: string | null
      progress: {
        currentFolderName: string | null
        processed: number
        created: number
        existing: number
        assigned: number
        classifyQueued: number
        classifySkipped?: number
        conflicts: number
        failed: number
        unavailable?: number
        foldersDone: number
        foldersTotal: number
      }
    }
  ) => {
    const counts = displayedAnalyzeEmailCounts(run.progress)
    const progress: AnalyzeRunProgressView = {
      status: run.status,
      currentFolderName: run.progress.currentFolderName,
      processed: counts.processed,
      created: counts.created,
      existing: counts.existing,
      assigned: run.progress.assigned,
      classifyQueued: run.progress.classifyQueued,
      classifySkipped: run.progress.classifySkipped ?? 0,
      conflicts: run.progress.conflicts,
      failed: run.progress.failed,
      unavailable: run.progress.unavailable ?? 0,
      foldersDone: run.progress.foldersDone,
      foldersTotal: run.progress.foldersTotal,
      errorMessage: run.errorMessage,
    }
    setAnalyzeRunId(run.id)
    setAnalyzeProgress(progress)
    setAnalyzing(isAnalyzeRunInProgress(run.status))
    rememberAnalyzeRun(workspaceId, connectionIdForRun, { runId: run.id, progress })
    if ((run.status === 'FAILED' || run.status === 'CANCELLED') && run.errorMessage) setError(run.errorMessage)
  }, [workspaceId])

  const pollAnalyzeRun = useCallback(async (runId: string, connectionIdForRun: string, gen: number) => {
    for (;;) {
      if (gen !== pollGenRef.current) return
      const res = await api.getProjectFolderEmailAnalyzeRun(workspaceId, runId)
      if (gen !== pollGenRef.current) return
      applyAnalyzeRun(connectionIdForRun, res.run)
      if (!isAnalyzeRunInProgress(res.run.status)) return
      await new Promise((r) => setTimeout(r, 1500))
    }
  }, [applyAnalyzeRun, workspaceId])

  useEffect(() => {
    if (!selectedConnectionId) return
    const remembered = readRememberedAnalyzeRun(workspaceId, selectedConnectionId)
    if (remembered) {
      setAnalyzeRunId(remembered.runId)
      setAnalyzeProgress(remembered.progress)
      setAnalyzing(isAnalyzeRunInProgress(remembered.progress.status))
    } else {
      setAnalyzeRunId(null)
      setAnalyzeProgress(null)
      setAnalyzing(false)
    }
    const gen = ++pollGenRef.current
    let cancelled = false
    void api.getLatestProjectFolderEmailAnalyzeRun(workspaceId, selectedConnectionId)
      .then(async (res) => {
        if (cancelled || gen !== pollGenRef.current || !res.run) return
        applyAnalyzeRun(selectedConnectionId, res.run)
        if (isAnalyzeRunInProgress(res.run.status)) {
          await pollAnalyzeRun(res.run.id, selectedConnectionId, gen)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
      pollGenRef.current += 1
    }
  }, [applyAnalyzeRun, pollAnalyzeRun, selectedConnectionId, workspaceId])

  const startAnalyzeForFolderIds = async (folderIds: string[]) => {
    if (!selectedConnectionId || !selectedConn) {
      setError('No Outlook mailbox selected')
      return
    }
    if (!isProjectFolderEligible(selectedConn)) {
      setError('Outlook authorization required')
      return
    }
    if (folderIds.length === 0) {
      setError('Select one or more VERIFIED folders to analyze')
      return
    }
    setAnalyzing(true)
    setError('')
    setAnalyzeProgress(null)
    const gen = ++pollGenRef.current
    try {
      const { runId } = await api.analyzeProjectFolderEmails(
        workspaceId,
        selectedConnectionId,
        folderIds
      )
      setAnalyzeRunId(runId)
      await pollAnalyzeRun(runId, selectedConnectionId, gen)
    } catch (e) {
      setAnalyzing(false)
      const msg = e instanceof Error ? e.message : 'Analyze emails failed'
      if (/not authorized|reconnect/i.test(msg)) setError('Outlook authorization required')
      else setError(msg)
    }
  }

  const handleAnalyzeEmails = async (mode: 'selected' | 'all') => {
    const verifiedIds = eligibleVerified.map((f) => f.id)
    const folderIds =
      mode === 'all'
        ? verifiedIds
        : verifiedIds.filter((id) => selectedFolderIds.has(id))
    if (folderIds.length === 0) {
      setError(
        mode === 'selected'
          ? 'Select one or more eligible VERIFIED folders to analyze'
          : 'No eligible VERIFIED folders for this mailbox'
      )
      return
    }
    await startAnalyzeForFolderIds(folderIds)
  }

  const toggleFolderSelected = (folderId: string) => {
    setSelectedFolderIds((prev) => {
      const next = new Set(prev)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }

  const handleConfirm = async (folderId: string) => {
    setBusyId(folderId)
    try {
      await api.approveDiscoveredFolder(workspaceId, folderId)
      if (selectedConnectionId) await loadFolders(selectedConnectionId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Confirm failed')
    } finally {
      setBusyId('')
    }
  }

  const handleUnmatch = async (folderId: string) => {
    if (!confirm('Unmatch this folder from its Job? The Job itself is not deleted.')) return
    setBusyId(folderId)
    try {
      await api.unmatchDiscoveredFolder(workspaceId, folderId)
      if (selectedConnectionId) await loadFolders(selectedConnectionId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unmatch failed')
    } finally {
      setBusyId('')
    }
  }

  const handleManualMatch = async (folderId: string, job: JobLookup) => {
    setBusyId(folderId)
    try {
      await api.matchDiscoveredFolder(workspaceId, folderId, job.id)
      setMatchFolderId(null)
      if (selectedConnectionId) await loadFolders(selectedConnectionId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Match failed')
    } finally {
      setBusyId('')
    }
  }

  const withUi = folders.map((f) => ({ ...f, matchUi: toMatchUi(f.status) }))
  const filtered =
    filter === 'all' || filter === 'JOBS_WITHOUT_FOLDER'
      ? withUi
      : withUi.filter((f) => f.matchUi === filter)

  const mailboxEmailLower = selectedConn?.email.toLowerCase() ?? ''
  const isMailboxSafeFolder = (f: DiscoveredFolderItem) => {
    if (f.missingFromProvider) return false
    if (!f.matchedJobId || !f.providerFolderId) return false
    if (f.inboxConnectionId && selectedConnectionId && f.inboxConnectionId === selectedConnectionId)
      return true
    // Deterministic legacy: same mailbox email, unscoped connection id
    if (
      f.inboxConnectionId == null &&
      mailboxEmailLower &&
      f.mailboxEmail.toLowerCase() === mailboxEmailLower
    ) {
      return true
    }
    return false
  }

  const counts = {
    verified: withUi.filter((f) => f.matchUi === 'VERIFIED').length,
    suggested: withUi.filter((f) => f.matchUi === 'SUGGESTED').length,
    unmatched: withUi.filter((f) => f.matchUi === 'UNMATCHED').length,
  }

  const eligibleVerified = withUi.filter(
    (f) => f.matchUi === 'VERIFIED' && isMailboxSafeFolder(f)
  )
  const verifiedSelectedCount = eligibleVerified.filter((f) =>
    selectedFolderIds.has(f.id)
  ).length

  const scanDisabled =
    scanning || analyzing || !selectedConnectionId || !mailboxReady
  const analyzeSelectedDisabled =
    analyzing || scanning || !selectedConnectionId || !mailboxReady || verifiedSelectedCount === 0
  const analyzeAllDisabled =
    analyzing ||
    scanning ||
    !selectedConnectionId ||
    !mailboxReady ||
    eligibleVerified.length === 0

  return (
    <div>
      {!embedded && (
        <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>
          Project Folder Analysis
          {jobsTotal > 0 ? (
            <span style={{ marginLeft: 8, fontSize: 14, fontWeight: 600, color: 'var(--fo-text-secondary)' }}>
              · {jobsTotal} job{jobsTotal !== 1 ? 's' : ''}
            </span>
          ) : null}
        </h2>
      )}
      {embedded && jobsTotal > 0 ? (
        <p style={{ fontSize: 13, color: 'var(--fo-text-secondary)', margin: '0 0 8px', fontWeight: 600 }}>
          {jobsTotal} job{jobsTotal !== 1 ? 's' : ''}
        </p>
      ) : null}
      <p style={{ fontSize: 13, color: 'var(--fo-text-muted)', margin: '0 0 8px' }}>
        Maps Outlook <code>/Projects</code> children to existing Jobs. Bid Invites / Quotes are
        bidding-workflow folders and are excluded here — use Bidding Folder Analysis for those.
      </p>
      <ol
        style={{
          margin: '0 0 12px',
          paddingLeft: 18,
          fontSize: 12,
          color: 'var(--fo-text-secondary)',
          lineHeight: 1.5,
        }}
      >
        <li>
          <strong>Scan Project Folders</strong> — enumerate /Projects folder names &amp; IDs, match to
          existing Jobs
        </li>
        <li>
          <strong>Review &amp; verify</strong> — accept suggestions or Match Job manually
        </li>
        <li>
          <strong>Analyze Emails</strong> — import/reuse messages from verified project folders only
        </li>
      </ol>

      {error && (
        <div
          style={{
            padding: '8px 12px',
            marginBottom: 10,
            background: 'var(--fo-danger-bg)',
            border: '1px solid var(--fo-danger-bg)',
            borderRadius: 4,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            ×
          </button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 12, padding: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--fo-text-secondary)', minWidth: 220, flex: 1 }}>
            Connected mailbox
            <select
              value={selectedConnectionId}
              onChange={(e) => {
                setSelectedConnectionId(e.target.value)
                setScanSummary(null)
                setError('')
              }}
              style={{ padding: '6px 8px', fontSize: 13, borderRadius: 6, border: '1px solid var(--fo-border)' }}
            >
              <option value="">Select Outlook mailbox…</option>
              {outlookConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.email} ({c.status}
                  {c.authorizationStatus !== 'CONNECTED' ? ` · ${c.authorizationStatus}` : ''})
                </option>
              ))}
            </select>
          </label>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={scanDisabled}
              title={
                !selectedConnectionId
                  ? 'Select an Outlook mailbox first'
                  : mailboxNeedsAuth
                    ? 'Authorize Outlook / Reconnect required'
                    : 'Directory discovery only — does not import emails'
              }
              onClick={() => void handleScan()}
            >
              {scanning ? 'Scanning Projects…' : 'Scan Project Folders'}
            </button>
          )}
          {canEdit && (
            <>
              <button
                type="button"
                className="btn btn-outline"
                disabled={analyzeSelectedDisabled}
                title={
                  !selectedConnectionId
                    ? 'Select an Outlook mailbox first'
                    : verifiedSelectedCount === 0
                      ? 'Select one or more VERIFIED folders'
                      : undefined
                }
                onClick={() => void handleAnalyzeEmails('selected')}
              >
                Analyze Emails (selected)
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={analyzeAllDisabled}
                title={
                  !selectedConnectionId
                    ? 'Select an Outlook mailbox first'
                    : eligibleVerified.length === 0
                      ? 'No eligible VERIFIED folders for this mailbox'
                      : undefined
                }
                onClick={() => void handleAnalyzeEmails('all')}
              >
                Analyze Emails (all verified)
              </button>
            </>
          )}
        </div>

        {mailboxNeedsAuth && selectedConn && (
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--fo-danger)' }}>
            Outlook authorization required for {selectedConn.email}. Use Monitored Mailboxes →
            Authorize Outlook / Reconnect before scanning or analyzing emails.
          </p>
        )}

        {scanning && (
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--fo-info)' }}>
            Folder scan: resolving /Projects directory and matching folder names to Jobs (no email
            import)…
          </p>
        )}

        {scanSummary && (
          <div
            style={{
              marginTop: 10,
              fontSize: 12,
              color: 'var(--fo-text-primary)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <span style={{ fontWeight: 600, width: '100%' }}>Folder scan result</span>
            <span>
              Root: <strong>{scanSummary.projectsRoot.path}</strong>
            </span>
            <span>Found {scanSummary.candidates} folders</span>
            <span>Verified {scanSummary.verified}</span>
            <span>Suggested {scanSummary.suggested}</span>
            <span>Unmatched {scanSummary.unmatched}</span>
            {(scanSummary.created > 0 || scanSummary.updated > 0) && (
              <span style={{ color: 'var(--fo-text-muted)' }}>
                ({scanSummary.created} new · {scanSummary.updated} updated
                {scanSummary.missingMarked ? ` · ${scanSummary.missingMarked} missing` : ''})
              </span>
            )}
          </div>
        )}

        {(analyzing || analyzeProgress) && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--fo-text-primary)' }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              {analyzing
                ? `Email analysis: ${analyzeProgress?.currentFolderName ?? 'verified folders'}…`
                : `Email analysis ${analyzeProgress?.status === 'COMPLETED' ? 'complete' : analyzeProgress?.status}`}
              {analyzeRunId && (
                <span style={{ fontWeight: 400, color: 'var(--fo-text-muted)', marginLeft: 8 }}>
                  run {analyzeRunId.slice(0, 8)}…
                </span>
              )}
            </div>
            {analyzeProgress && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <span title="A folder is completed after every message page in that folder has been handled.">
                  Folders completed: {analyzeProgress.foldersDone} / {analyzeProgress.foldersTotal}
                </span>
                {analyzeProgress.currentFolderName && (
                  <span>Processing: {analyzeProgress.currentFolderName}</span>
                )}
                <span title="Each provider message persisted in this run, counted once.">
                  Emails examined: {analyzeProgress.processed}
                </span>
                <span title="New email records created in ForgeOps.">
                  New: {analyzeProgress.created}
                </span>
                <span title="Emails already in ForgeOps. The existing record was updated instead of creating a duplicate.">
                  Already imported: {analyzeProgress.existing}
                </span>
                <span title="Emails that belong to the folder's job, including ones that were already on that job. A new assignment and an already-correct assignment both count.">
                  On this job: {analyzeProgress.assigned}
                </span>
                <span title="Emails with no classification yet, sent to the classification worker. Emails that already have a classification are not queued again.">
                  Classification queued: {analyzeProgress.classifyQueued}
                </span>
                <span title="Emails that already had a classification, so this run did not queue another one.">
                  Already classified: {analyzeProgress.classifySkipped}
                </span>
                <span title="Emails with a user assignment to a different job. That assignment was left in place.">
                  Conflicts: {analyzeProgress.conflicts}
                </span>
                <span title="Folders or messages that hit an error during this run.">
                  Failed: {analyzeProgress.failed}
                </span>
                {analyzeProgress.unavailable > 0 && (
                  <span title="Imported ids that could not be loaded again for job assignment.">
                    Unavailable: {analyzeProgress.unavailable}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      

      {!selectedConnectionId ? (
        <div className="empty-state" style={{ padding: 24 }}>
          <h3>Select an Outlook mailbox</h3>
          <p>
            Project Folder discovery is mailbox-scoped. Choose a connected Outlook mailbox above
            before viewing discovered folders or running analysis.
            {!connectionsLoaded ? ' Loading mailboxes…' : outlookConnections.length === 0 ? ' No Outlook mailboxes found in this workspace.' : ''}
          </p>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {(
              [
                ['all', `All folders (${withUi.length})`],
                ['VERIFIED', `Verified (${counts.verified})`],
                ['SUGGESTED', `Suggested (${counts.suggested})`],
                ['UNMATCHED', `Unmatched folders (${counts.unmatched})`],
                [
                  'JOBS_WITHOUT_FOLDER',
                  `Jobs without folder (${jobsWithoutFolderTotal})`,
                ],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                style={{
                  padding: '3px 10px',
                  fontSize: 11,
                  fontWeight: 500,
                  borderRadius: 12,
                  border: filter === id ? '1px solid var(--fo-btn-primary-bg)' : '1px solid var(--fo-border)',
                  background: filter === id ? 'var(--fo-btn-primary-bg)' : 'var(--fo-text-on-solid)',
                  color: filter === id ? 'var(--fo-text-on-solid)' : 'var(--fo-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            ))}
            {loadingList && <span style={{ fontSize: 12, color: 'var(--fo-text-muted)' }}>Refreshing…</span>}
          </div>

          {filter === 'JOBS_WITHOUT_FOLDER' ? (
            jobsWithoutFolder.length === 0 && !loadingList ? (
              <div className="empty-state" style={{ padding: 24 }}>
                <h3>All active Jobs have a folder mapping</h3>
                <p>
                  Every non-archived Job is linked to at least one SUGGESTED or VERIFIED project
                  folder for {selectedConn?.email}.
                </p>
              </div>
            ) : (
              <div
                style={{
                  border: '1px solid var(--fo-border)',
                  borderRadius: 6,
                  background: 'var(--fo-bg-card)',
                  overflow: 'auto',
                  maxHeight: 560,
                }}
              >
                <div
                  style={{
                    padding: '8px 12px',
                    fontSize: 12,
                    color: 'var(--fo-text-secondary)',
                    borderBottom: '1px solid var(--fo-border-subtle)',
                    background: 'var(--fo-bg-subtle)',
                  }}
                >
                  Active Jobs with no SUGGESTED/VERIFIED Outlook project folder for this mailbox.
                  {jobsWithoutFolderTotal > jobsWithoutFolder.length
                    ? ` Showing ${jobsWithoutFolder.length} of ${jobsWithoutFolderTotal}.`
                    : null}{' '}
                  Use <strong>Match Job</strong> on an unmatched folder row, or rescan after adding
                  folders in Outlook.
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr
                      style={{
                        background: 'var(--fo-bg-subtle)',
                        borderBottom: '1px solid var(--fo-border)',
                        textAlign: 'left',
                        position: 'sticky',
                        top: 0,
                      }}
                    >
                      <th style={{ padding: '7px 10px' }}>Job #</th>
                      <th style={{ padding: '7px 10px' }}>Job name</th>
                      <th style={{ padding: '7px 10px' }}>Customer</th>
                      <th style={{ padding: '7px 10px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobsWithoutFolder.map((job) => (
                      <tr key={job.id} style={{ borderBottom: '1px solid var(--fo-bg-muted)' }}>
                        <td style={{ padding: '8px 10px', color: 'var(--fo-text-secondary)', whiteSpace: 'nowrap' }}>
                          {job.jobNumber ? `#${job.jobNumber}` : '—'}
                        </td>
                        <td style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--fo-text-brand)' }}>
                          {job.name}
                        </td>
                        <td style={{ padding: '8px 10px', color: 'var(--fo-text-secondary)' }}>
                          {job.customerName ?? '—'}
                        </td>
                        <td style={{ padding: '8px 10px', color: 'var(--fo-text-muted)' }}>{job.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filtered.length === 0 && !loadingList ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <h3>No project folders yet</h3>
              <p>
                Click <strong>Scan Project Folders</strong> to discover folder names/IDs under /Projects for{' '}
                {selectedConn?.email}. Matching uses existing Jobs only.
              </p>
            </div>
          ) : filtered.length > 0 ? (
            <div
              style={{
                border: '1px solid var(--fo-border)',
                borderRadius: 6,
                background: 'var(--fo-bg-card)',
                overflow: 'auto',
                maxHeight: 560,
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr
                    style={{
                      background: 'var(--fo-bg-subtle)',
                      borderBottom: '1px solid var(--fo-border)',
                      textAlign: 'left',
                      position: 'sticky',
                      top: 0,
                    }}
                  >
                    <th style={{ padding: '7px 10px', width: 28 }} />
                    <th style={{ padding: '7px 10px' }}>Folder</th>
                    <th style={{ padding: '7px 10px' }}>Matched Job</th>
                    <th style={{ padding: '7px 10px' }}>Status</th>
                    <th style={{ padding: '7px 10px' }}>Reason</th>
                    <th style={{ padding: '7px 10px' }}>Last Seen</th>
                    <th style={{ padding: '7px 10px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((f) => {
                    const badge = matchBadgeStyle(f.matchUi)
                    const jobLabel = f.matchedJob
                      ? `${formatJobPrimaryLabel(f.matchedJob, 40)}${
                          f.matchedJob.jobNumber ? ` · #${f.matchedJob.jobNumber}` : ''
                        }`
                      : '—'
                    const legacyUnscoped = f.inboxConnectionId == null
                    return (
                      <tr key={f.id} style={{ borderBottom: '1px solid var(--fo-bg-muted)', verticalAlign: 'top' }}>
                        <td style={{ padding: '8px 10px' }}>
                      {f.matchUi === 'VERIFIED' && isMailboxSafeFolder(f) && (
                        <input
                          type="checkbox"
                          checked={selectedFolderIds.has(f.id)}
                          onChange={() => toggleFolderSelected(f.id)}
                          aria-label={`Select ${f.rawFolderName}`}
                        />
                      )}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--fo-text-brand)' }}>{f.rawFolderName}</div>
                          <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 2 }}>{f.folderPath ?? '—'}</div>
                          {legacyUnscoped && (
                            <div style={{ fontSize: 10, color: 'var(--fo-warning)', marginTop: 2 }}>
                              Legacy row (no inboxConnectionId) — matched by mailbox email
                            </div>
                          )}
                          {f.matchUi === 'VERIFIED' && canEdit && isMailboxSafeFolder(f) && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              style={{ marginTop: 6 }}
                              disabled={analyzing || !mailboxReady}
                              onClick={() => void startAnalyzeForFolderIds([f.id])}
                            >
                              Analyze Emails
                            </button>
                          )}
                          {f.matchUi === 'VERIFIED' && canEdit && !isMailboxSafeFolder(f) && (
                            <div style={{ fontSize: 10, color: 'var(--fo-danger)', marginTop: 6 }}>
                              Rescan required before analyze
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          {f.matchedJob ? (
                            <div>
                              <div style={{ fontWeight: 500 }}>{jobLabel}</div>
                              {formatJobSecondaryLabel(f.matchedJob) && (
                                <div style={{ fontSize: 10, color: 'var(--fo-text-muted)' }}>
                                  {formatJobSecondaryLabel(f.matchedJob)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--fo-text-muted)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 4,
                              fontSize: 10,
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                            }}
                          >
                            {f.matchUi}
                          </span>
                          {f.missingFromProvider && (
                            <div style={{ fontSize: 10, color: 'var(--fo-danger)', marginTop: 4 }}>Missing in mailbox</div>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px', fontSize: 11, color: 'var(--fo-text-secondary)' }}>
                          {formatMatchReason(f.matchReason)}
                          {f.matchConfidence != null && (
                            <div style={{ fontSize: 10, color: 'var(--fo-text-muted)' }}>
                              {(Number(f.matchConfidence) * 100).toFixed(0)}%
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px', fontSize: 11, color: 'var(--fo-text-muted)', whiteSpace: 'nowrap' }}>
                          {formatWhen(f.lastSeenAt)}
                        </td>
                        <td style={{ padding: '8px 10px', position: 'relative' }}>
                          {canAdmin && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                              {f.matchUi === 'SUGGESTED' && f.matchedJobId && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-success"
                                  disabled={busyId === f.id}
                                  onClick={() => void handleConfirm(f.id)}
                                >
                                  Confirm
                                </button>
                              )}
                              {f.matchUi !== 'VERIFIED' && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline"
                                  disabled={busyId === f.id}
                                  onClick={() => setMatchFolderId(matchFolderId === f.id ? null : f.id)}
                                >
                                  {f.matchedJobId ? 'Change Job' : 'Match Job'}
                                </button>
                              )}
                              {f.matchUi === 'VERIFIED' && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline"
                                  disabled={busyId === f.id}
                                  onClick={() => setMatchFolderId(matchFolderId === f.id ? null : f.id)}
                                >
                                  Change Job
                                </button>
                              )}
                              {f.matchedJobId && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline"
                                  disabled={busyId === f.id}
                                  onClick={() => void handleUnmatch(f.id)}
                                >
                                  Unmatch
                                </button>
                              )}
                              {matchFolderId === f.id && (
                                <div style={{ marginTop: 4, width: 280 }}>
                                  <JobAssignPicker
                                    workspaceId={workspaceId}
                                    selectedJobId={f.matchedJobId}
                                    variant="panel"
                                    onSelect={(job) => void handleManualMatch(f.id, job)}
                                    onClose={() => setMatchFolderId(null)}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
