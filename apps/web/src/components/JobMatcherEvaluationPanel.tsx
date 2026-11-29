import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  computeJobMatcherPerformanceScore,
  JMPS_TOOLTIP,
} from '@forgeops/shared/jobs/job-match-performance-score'
import {
  filterRunnablePolicyIds,
  getJobMatchPolicyRegistryEntry,
  getProductionJobMatchIdentityPolicy,
} from '@forgeops/shared/jobs/job-match-policy-registry'
import {
  rowMatchesMultiPolicyFilter,
  type MultiPolicyEmailCompareFilter,
} from '@forgeops/shared/jobs/job-match-multi-policy-compare'
import {
  api,
  type JobMatcherEvalFailureCategory,
  type JobMatcherEvalPreview,
  type JobMatcherEvalResult,
  type JobMatcherEvalRow,
  type JobMatcherIdentityPolicy,
  type JobMatcherMultiPolicyCompareReport,
  type JobMatcherV25Diagnostics,
  type JobMatcherTransitionCategory,
  type JobMatcherV2FamilyCompareReport,
  type JobLookup,
} from '../api'
import {
  JobMatcherModelSelectionPanel,
  canRunModelSelection,
  modelSelectionFromLegacyEvalMode,
  type ModelSelectionState,
} from './JobMatcherModelSelectionPanel'
import {
  buildEvalComparisonCsv,
  assertDetailedExportMatchesDashboard,
  buildEvalDetailedCsv,
  buildEvalFullJson,
  buildEvalSummaryCsv,
  buildEvalThreeWayComparisonCsv,
  buildEvalV2FamilyComparisonCsv,
  downloadTextFile,
  jobMatcherEvalExportFilename,
} from '../job-matcher-eval-export'
import {
  correctedPolicyBundles,
  markCorrectEligibility,
  optimisticCorrection,
  selectCorrectedPolicyView,
  type JobMatcherEvalGroundTruthCorrection,
} from '../job-matcher-eval-ground-truth-corrections'
import {
  areMetricSetsComparable,
  computeMetricDelta,
  defaultDeltaBaseline,
  deltaArrow,
  deltaToneColor,
  type MetricDeltaKey,
  type MetricDeltaKind,
  type MetricDeltaDirection,
} from '../job-matcher-eval-metric-deltas'
import type { EvalOutcomeMetricsLite } from '@forgeops/shared/jobs/job-match-eval-exclusions'
import {
  availableEvalPolicies,
  defaultSelectedPolicy,
  policyTabShortLabel,
  shouldShowResultModelTabs,
} from '../job-matcher-eval-policy-view'
import {
  DEFAULT_INTELLIGENCE_STATE,
  getJobMatcherEvalPending,
  getJobMatcherEvalSession,
  patchJobMatcherEvalSessionUi,
  saveSessionScroll,
  sessionScrollKey,
  getSessionScroll,
  setJobMatcherEvalPending,
  setJobMatcherEvalSession,
  clearJobMatcherEvalPending,
  type IntelligencePersistedState,
} from '../workspace-state'
import { SafeEmailBody } from './SafeEmailBody'
import { JobMatcherEvalRestorePanel } from './JobMatcherEvalRestorePanel'

type JobsMode = 'ALL' | 'SPECIFIC' | 'SELECTED'
type Sampling = 'TOTAL' | 'PER_JOB' | 'ALL_ELIGIBLE'
type Lifecycle = 'ALL' | 'CURRENT' | 'ARCHIVED'
type OutcomeFilter =
  | 'ALL'
  | 'CORRECT_MATCH'
  | 'WRONG_MATCH'
  | 'AMBIGUOUS'
  | 'CONFLICT'
  | 'NO_MATCH'
type ResultsView = 'emails' | 'jobs'
type PanelTab = 'emails' | 'jobs' | 'diagnostics'

const TOTAL_PRESETS = [100, 500, 1000] as const
const PER_JOB_PRESETS = [5, 10, 25, 50, 100] as const

function newEvaluationRunId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `eval-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function JobMatcherEvaluationPanel({
  workspaceId,
  userId,
  groundTruthQuality,
  groundTruthNotes,
  initialUi = DEFAULT_INTELLIGENCE_STATE,
  onUiChange,
}: {
  workspaceId: string
  userId?: string
  groundTruthQuality: string
  groundTruthNotes: string
  initialUi?: IntelligencePersistedState
  onUiChange?: (next: IntelligencePersistedState) => void
}) {
  const [jobsMode, setJobsMode] = useState<JobsMode>(() => initialUi.evalConfig.jobsMode)
  const [sampling, setSampling] = useState<Sampling>(() => initialUi.evalConfig.sampling)
  const [count, setCount] = useState(() => initialUi.evalConfig.count)
  const [lifecycle, setLifecycle] = useState<Lifecycle>(() => initialUi.evalConfig.lifecycle)
  const [modelSelection, setModelSelection] = useState<ModelSelectionState>(() => {
    const ec = initialUi.evalConfig
    if (ec.modelSelectionMode && ec.selectedPolicyIds && ec.selectedPolicyIds.length > 0) {
      const selectedPolicyIds = filterRunnablePolicyIds(ec.selectedPolicyIds)
      if (selectedPolicyIds.length > 0) {
        return {
          mode: ec.modelSelectionMode,
          selectedPolicyIds,
        }
      }
    }
    return modelSelectionFromLegacyEvalMode(ec.evaluationMode)
  })
  const [resultTab, setResultTab] = useState<'comparison' | JobMatcherIdentityPolicy>(
    'comparison'
  )
  const [emailCompareFilter, setEmailCompareFilter] =
    useState<MultiPolicyEmailCompareFilter>('ALL')
  const [transitionFilter, setTransitionFilter] = useState<JobMatcherTransitionCategory | 'ALL'>(
    () =>
      initialUi.transitionFilter
        ? (initialUi.transitionFilter as JobMatcherTransitionCategory)
        : 'ALL'
  )
  const [selectedJobs, setSelectedJobs] = useState<JobLookup[]>([])
  const [jobSearch, setJobSearch] = useState('')
  const [jobOptions, setJobOptions] = useState<JobLookup[]>([])
  const [jobPickerOpen, setJobPickerOpen] = useState(false)
  const [preview, setPreview] = useState<JobMatcherEvalPreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const sessionSeed =
    userId ? getJobMatcherEvalSession(workspaceId, userId) : null
  const pendingSeed = userId ? getJobMatcherEvalPending(workspaceId, userId) : null
  const [busy, setBusy] = useState(() => !!pendingSeed)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<JobMatcherEvalResult | null>(
    () => sessionSeed?.result ?? null
  )
  /**
   * Temporary Mark Correct overrides (in-memory only). Apply to every model on
   * the email for displayed metrics; never write to the database or change
   * production assignments / persisted evaluation snapshots.
   */
  const [groundTruthCorrections, setGroundTruthCorrections] = useState<
    JobMatcherEvalGroundTruthCorrection[]
  >(() => sessionSeed?.temporaryGroundTruthOverrides ?? [])
  const [correctionError, setCorrectionError] = useState<string | null>(null)
  /** Row awaiting Confirm Correct (current GT vs model prediction). */
  const [pendingCorrectionRow, setPendingCorrectionRow] =
    useState<JobMatcherEvalRow | null>(null)
  /** Toggle: show original snapshot labels vs temporary adjusted metrics. */
  const [showOriginalLabels, setShowOriginalLabels] = useState(false)
  /** Matcher version for metrics + email rows (does not re-run evaluation). */
  const [selectedViewPolicy, setSelectedViewPolicy] =
    useState<JobMatcherIdentityPolicy | null>(() =>
      sessionSeed?.result ? defaultSelectedPolicy(sessionSeed.result) : null
    )
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>(
    () => initialUi.outcomeFilter
  )
  const [jobFilterId, setJobFilterId] = useState<string | null>(
    () => sessionSeed?.jobFilterId ?? null
  )
  const [selectedRow, setSelectedRow] = useState<JobMatcherEvalRow | null>(() => {
    const id = initialUi.selectedEmailMessageId
    if (!id || !sessionSeed?.result) return null
    return sessionSeed.result.rows.find((r) => r.emailMessageId === id) ?? null
  })
  const [resultsView, setResultsView] = useState<ResultsView>(() => initialUi.resultsView)
  const [panelTab, setPanelTab] = useState<PanelTab>(() => initialUi.resultsView)
  const [resultsCollapsed, setResultsCollapsed] = useState(() => {
    if (typeof sessionSeed?.resultsCollapsed === 'boolean') {
      return sessionSeed.resultsCollapsed
    }
    if (typeof initialUi.resultsCollapsed === 'boolean') {
      return initialUi.resultsCollapsed
    }
    return true
  })
  const [deltaBaselinePolicy, setDeltaBaselinePolicy] =
    useState<JobMatcherIdentityPolicy | null>(null)
  const [failureFilter, setFailureFilter] = useState<JobMatcherEvalFailureCategory | 'ALL'>('ALL')
  const [resolvingMarkerFilter, setResolvingMarkerFilter] = useState<
    'ALL' | 'NAME' | 'CONTACT' | 'THREAD'
  >('ALL')
  const [exportOpen, setExportOpen] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<'email' | 'match'>(() => initialUi.inspectorTab)
  const [wide, setWide] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1100 : true
  )
  const [runProgress, setRunProgress] = useState<{
    evaluationRunId: string
    phase: string
    emailsCompleted: number
    emailsTotal: number
    policiesCompleted: number
    policiesTotal: number
    elapsedSec: number
  } | null>(null)
  const jobsHydratedRef = useRef(false)
  const skipUiPersistRef = useRef(true)
  const resultsScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 1100)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Rehydrate selected Jobs from persisted IDs once; drop IDs that no longer exist.
  useEffect(() => {
    if (jobsHydratedRef.current) return
    jobsHydratedRef.current = true
    const ids = initialUi.evalConfig.jobIds
    if (ids.length === 0 || initialUi.evalConfig.jobsMode === 'ALL') return
    let cancelled = false
    api
      .getJobsLookup(workspaceId, { showArchived: true })
      .then((r) => {
        if (cancelled) return
        const byId = new Map(r.jobs.map((j) => [j.id, j]))
        setSelectedJobs(ids.map((id) => byId.get(id)).filter(Boolean) as JobLookup[])
      })
      .catch(() => {
        if (!cancelled) setSelectedJobs([])
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, initialUi.evalConfig.jobIds, initialUi.evalConfig.jobsMode])

  // Persist evaluation draft / UI prefs (never result payloads or email bodies).
  useEffect(() => {
    if (!onUiChange) return
    if (skipUiPersistRef.current) {
      skipUiPersistRef.current = false
      return
    }
    onUiChange({
      tab: 'evaluation',
      controlSection: initialUi.controlSection ?? 'overview',
      controlSub: initialUi.controlSub ?? null,
      evalConfig: {
        jobsMode,
        jobIds: selectedJobs.map((j) => j.id),
        sampling,
        count,
        lifecycle,
        evaluationMode:
          modelSelection.mode === 'SINGLE' ? 'CURRENT' : 'COMPARE_ALL',
        modelSelectionMode: modelSelection.mode,
        selectedPolicyIds: [...modelSelection.selectedPolicyIds],
      },
      outcomeFilter,
      transitionFilter: transitionFilter === 'ALL' ? null : transitionFilter,
      resultsView,
      selectedEmailMessageId: selectedRow?.emailMessageId ?? null,
      inspectorTab,
      resultsCollapsed,
    })
  }, [
    onUiChange,
    initialUi.controlSection,
    initialUi.controlSub,
    jobsMode,
    selectedJobs,
    sampling,
    count,
    lifecycle,
    modelSelection,
    outcomeFilter,
    transitionFilter,
    resultsView,
    selectedRow?.emailMessageId,
    inspectorTab,
    resultsCollapsed,
  ])

  // selectedEmailMessageId is restored only while in-memory `result` exists (results are not durable).
  useEffect(() => {
    if (!result || !initialUi.selectedEmailMessageId || selectedRow) return
    const row = result.rows.find((r) => r.emailMessageId === initialUi.selectedEmailMessageId)
    if (row) setSelectedRow(row)
  }, [result, initialUi.selectedEmailMessageId, selectedRow])

  // Keep selected model valid for the loaded evaluation (historical + new runs).
  useEffect(() => {
    if (!result) {
      setSelectedViewPolicy(null)
      return
    }
    const available = availableEvalPolicies(result)
    setSelectedViewPolicy((prev) => {
      if (prev && available.includes(prev)) return prev
      return defaultSelectedPolicy(result)
    })
  }, [result])

  // Re-attach to an in-flight SPA evaluation after navigating away/back.
  useEffect(() => {
    if (!userId) return
    const pending = getJobMatcherEvalPending(workspaceId, userId)
    if (!pending) return
    let cancelled = false
    setBusy(true)
    pending.promise
      .then((evaluation) => {
        if (cancelled) return
        setResult(evaluation)
        setSelectedViewPolicy(defaultSelectedPolicy(evaluation))
        setJobMatcherEvalSession({
          workspaceId,
          userId,
          result: evaluation,
          jobFilterId: null,
        })
        clearJobMatcherEvalPending(workspaceId, userId)
      })
      .catch((e) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : 'Evaluation failed')
        clearJobMatcherEvalPending(workspaceId, userId)
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, userId])

  // Keep completed evaluation in SPA session memory (navigation, not browser reload).
  useEffect(() => {
    if (!userId || !result) return
    setJobMatcherEvalSession({
      workspaceId,
      userId,
      result,
      jobFilterId,
      resultsCollapsed,
    })
  }, [workspaceId, userId, result, jobFilterId, resultsCollapsed])

  useEffect(() => {
    if (!userId || !result) return
    patchJobMatcherEvalSessionUi({
      workspaceId,
      userId,
      jobFilterId,
      resultsCollapsed,
    })
  }, [workspaceId, userId, result, jobFilterId, resultsCollapsed])

  // Restore results list scroll after remount when rows are present.
  useEffect(() => {
    if (!userId || !result || !resultsScrollRef.current) return
    const key = sessionScrollKey({
      workspaceId,
      userId,
      surface: 'job-matcher-results',
    })
    const top = getSessionScroll(key)
    if (top == null) return
    const el = resultsScrollRef.current
    requestAnimationFrame(() => {
      el.scrollTop = top
    })
  }, [workspaceId, userId, result?.dataset.actualEvaluated])

  const dataset = useMemo(() => {
    const jobIds = jobsMode === 'ALL' ? [] : selectedJobs.map((j) => j.id)
    return {
      jobsMode,
      jobIds,
      sampling,
      count: sampling === 'ALL_ELIGIBLE' ? null : count,
      jobLifecycle: lifecycle,
    }
  }, [jobsMode, selectedJobs, sampling, count, lifecycle])

  useEffect(() => {
    if (jobsMode === 'ALL') return
    const t = window.setTimeout(() => {
      api
        .getJobsLookup(workspaceId, {
          search: jobSearch.trim() || undefined,
          showArchived: lifecycle !== 'CURRENT',
        })
        .then((r) => setJobOptions(r.jobs))
        .catch(() => setJobOptions([]))
    }, 200)
    return () => window.clearTimeout(t)
  }, [workspaceId, jobSearch, jobsMode, lifecycle])

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (jobsMode !== 'ALL' && selectedJobs.length === 0) {
        setPreview(null)
        return
      }
      if (jobsMode === 'SPECIFIC' && selectedJobs.length !== 1) {
        setPreview(null)
        return
      }
      setPreviewError(null)
      api
        .previewJobMatcherEvalDataset(workspaceId, { dataset })
        .then((r) => setPreview(r.preview))
        .catch((e) => {
          setPreview(null)
          setPreviewError(e instanceof Error ? e.message : 'Preview failed')
        })
    }, 250)
    return () => window.clearTimeout(t)
  }, [workspaceId, dataset, jobsMode, selectedJobs.length])

  const run = async () => {
    if (!userId) {
      setError('Sign in required to run evaluation.')
      return
    }
    if (!canRunModelSelection(modelSelection)) {
      setError(
        modelSelection.mode === 'COMPARE'
          ? 'Select at least two models to compare.'
          : 'Select one model to evaluate.'
      )
      return
    }
    setBusy(true)
    setError(null)
    setSelectedRow(null)
    setJobFilterId(null)
    setOutcomeFilter('ALL')
    setTransitionFilter('ALL')
    setResultsView('emails')
    setResult(null)
    setGroundTruthCorrections([])
    setCorrectionError(null)
    setPendingCorrectionRow(null)
    const evaluationRunId = newEvaluationRunId()
    const startedAt = Date.now()
    const identityPolicies = [...modelSelection.selectedPolicyIds]
    setRunProgress({
      evaluationRunId,
      phase: 'starting',
      emailsCompleted: 0,
      emailsTotal: preview?.expectedMax ?? preview?.eligibleCount ?? 0,
      policiesCompleted: 0,
      policiesTotal: identityPolicies.length,
      elapsedSec: 0,
    })
    const progressTimer = window.setInterval(() => {
      setRunProgress((prev) =>
        prev
          ? { ...prev, elapsedSec: Math.floor((Date.now() - startedAt) / 1000) }
          : prev
      )
    }, 1000)
    const progressPoll = window.setInterval(() => {
      api
        .getJobMatcherEvalProgress(workspaceId, evaluationRunId)
        .then((res) => {
          const p = res.progress
          setRunProgress((prev) => ({
            evaluationRunId,
            phase: p.phase,
            emailsCompleted: p.emailsCompleted,
            emailsTotal: p.emailsTotal,
            policiesCompleted: p.policiesCompleted,
            policiesTotal: p.policiesTotal,
            elapsedSec: prev?.elapsedSec ?? Math.floor((Date.now() - startedAt) / 1000),
          }))
        })
        .catch(() => {
          /* progress is best-effort while the evaluate request is in flight */
        })
    }, 1500)
    const promise = api
      .evaluateJobMatcherIntelligence(workspaceId, {
        dataset,
        evaluationRunId,
        identityPolicies,
      })
      .then((res) => res.evaluation)
    setJobMatcherEvalPending({ workspaceId, userId, promise })
    try {
      const evaluation = await promise
      setResult(evaluation)
      setGroundTruthCorrections([])
      setResultsCollapsed(true)
      const scored = availableEvalPolicies(evaluation)
      const preferCompare =
        (evaluation.multiPolicyComparison?.policies.length ?? 0) >= 2 ||
        (evaluation.v2FamilyComparison != null) ||
        (evaluation.comparison != null)
      setResultTab(preferCompare ? 'comparison' : (scored[0] ?? 'CONTEXT_AWARE_V2'))
      setSelectedViewPolicy(defaultSelectedPolicy(evaluation))
      setDeltaBaselinePolicy(defaultDeltaBaseline(scored))
      setEmailCompareFilter('ALL')
      setJobMatcherEvalSession({
        workspaceId,
        userId,
        result: evaluation,
        jobFilterId: null,
        resultsCollapsed: true,
        temporaryGroundTruthOverrides: [],
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Evaluation failed')
    } finally {
      window.clearInterval(progressTimer)
      window.clearInterval(progressPoll)
      clearJobMatcherEvalPending(workspaceId, userId)
      setRunProgress(null)
      setBusy(false)
    }
  }

  /** Keep temporary Mark Correct overrides in SPA session memory (not DB / not localStorage). */
  const syncTemporaryOverrides = (
    next: JobMatcherEvalGroundTruthCorrection[]
  ) => {
    setGroundTruthCorrections(next)
    if (userId) {
      patchJobMatcherEvalSessionUi({
        workspaceId,
        userId,
        temporaryGroundTruthOverrides: next,
      })
    }
  }

  const policyView = useMemo(
    () =>
      result
        ? selectCorrectedPolicyView(result, selectedViewPolicy, groundTruthCorrections, {
            useOriginalGroundTruth: showOriginalLabels,
          })
        : null,
    [result, selectedViewPolicy, groundTruthCorrections, showOriginalLabels]
  )

  const viewRows = policyView?.available ? policyView.rows : []
  const viewMetrics = policyView?.available ? policyView.metrics : null
  const rawMetrics = policyView?.available ? policyView.rawMetrics : null
  /** Corrections applied to the displayed rows (0 when showing original labels). */
  const correctionCount = policyView?.available ? policyView.correctionCount : 0
  /** ACTIVE corrections keyed by email (independent of the original-labels toggle). */
  const activeCorrectionByEmail = useMemo(() => {
    const map = new Map<string, JobMatcherEvalGroundTruthCorrection>()
    for (const c of groundTruthCorrections) {
      if (c.verificationStatus === 'ACTIVE') map.set(c.emailMessageId, c)
    }
    return map
  }, [groundTruthCorrections])
  const totalActiveCorrections = activeCorrectionByEmail.size

  /** Result shaped for list/diagnostics/jobs tabs under the selected matcher (corrected). */
  const viewResult = useMemo((): JobMatcherEvalResult | null => {
    if (!result || !policyView?.available) return result
    return {
      ...result,
      rows: policyView.rows,
      metrics: {
        ...result.metrics,
        ...policyView.metrics,
      },
      displayMetrics: {
        ...result.metrics,
        ...policyView.metrics,
      },
      displayIdentityPolicy: policyView.identityPolicy,
      jobBreakdown: policyView.jobBreakdown,
      diagnostics: policyView.diagnostics,
      wrongMatches: policyView.wrongMatches,
    }
  }, [result, policyView])

  // Keep inspector on the same email when switching matchers (update to that policy's row).
  useEffect(() => {
    if (!selectedRow || !policyView?.available) return
    const next = policyView.rows.find((r) => r.emailMessageId === selectedRow.emailMessageId)
    if (next && next !== selectedRow) setSelectedRow(next)
    if (!next) setSelectedRow(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when policy rows change
  }, [policyView])

  const filteredRows = useMemo(() => {
    if (!result || !policyView?.available) return []
    const compareById = new Map(
      (result.comparison?.rows ?? []).map((r) => [r.emailMessageId, r] as const)
    )
    const multiById = new Map(
      (
        result.multiPolicyComparison?.rows ??
        (result.v2FamilyComparison
          ? legacyV2FamilyAsMulti(result.v2FamilyComparison).rows
          : [])
      ).map((r) => [r.emailMessageId, r] as const)
    )
    const baseline =
      result.multiPolicyComparison?.baselinePolicy ??
      getProductionJobMatchIdentityPolicy()
    return viewRows.filter((row) => {
      if (outcomeFilter !== 'ALL' && row.outcome !== outcomeFilter) return false
      if (jobFilterId && row.trueJobId !== jobFilterId) return false
      if (failureFilter !== 'ALL' && row.diagnostics?.failureCategory !== failureFilter) {
        return false
      }
      if (
        resolvingMarkerFilter !== 'ALL' &&
        (row.diagnostics?.resolvingMarker ?? row.resolvingMarker) !== resolvingMarkerFilter
      ) {
        return false
      }
      if (transitionFilter !== 'ALL') {
        const paired = compareById.get(row.emailMessageId)
        if (paired && paired.transition !== transitionFilter) return false
        if (!paired) {
          // Transition chips apply to paired reports only.
        }
      }
      if (emailCompareFilter !== 'ALL') {
        const multi = multiById.get(row.emailMessageId)
        if (
          !multi ||
          !rowMatchesMultiPolicyFilter(
            multi as Parameters<typeof rowMatchesMultiPolicyFilter>[0],
            emailCompareFilter,
            baseline
          )
        ) {
          return false
        }
      }
      return true
    })
  }, [
    result,
    policyView,
    viewRows,
    outcomeFilter,
    jobFilterId,
    failureFilter,
    resolvingMarkerFilter,
    transitionFilter,
    emailCompareFilter,
  ])

  /** Open the confirmation dialog for a MATCH prediction (filters/selection are preserved). */
  const requestMarkCorrect = (row: JobMatcherEvalRow) => {
    if (markCorrectEligibility(row) !== 'eligible') return
    setCorrectionError(null)
    setPendingCorrectionRow(row)
  }

  /**
   * Temporary override only: treat the pending MATCH prediction as effective GT
   * for displayed metrics across all compared models. No database write.
   */
  const confirmMarkCorrect = () => {
    const row = pendingCorrectionRow
    if (!row || !row.predictedJobId) return
    if (row.decision !== 'MATCH') {
      setCorrectionError(
        'Only a MATCH prediction can be marked correct (Ambiguous / Conflict / No Match cannot).'
      )
      setPendingCorrectionRow(null)
      return
    }
    setCorrectionError(null)
    const override = optimisticCorrection({
      row,
      evaluationRunId: result?.evaluationRunId ?? 'session',
      originalGroundTruthJobId: row.originalTrueJobId ?? row.trueJobId,
      userId: userId ?? null,
      sourceModelPolicy: row.identityPolicy ?? selectedViewPolicy,
    })
    syncTemporaryOverrides([
      ...groundTruthCorrections.filter((c) => c.emailMessageId !== row.emailMessageId),
      override,
    ])
    setPendingCorrectionRow(null)
  }

  /** Remove a temporary override (restores original snapshot labels for all models). */
  const undoMarkCorrect = (emailMessageId: string) => {
    setCorrectionError(null)
    syncTemporaryOverrides(
      groundTruthCorrections.filter((c) => c.emailMessageId !== emailMessageId)
    )
  }

  const viewingPolicy =
    policyView?.identityPolicy ??
    result?.displayIdentityPolicy ??
    result?.identityPolicy ??
    null

  const exportMeta = result
    ? {
        policy: viewingPolicy,
        evaluated: viewMetrics?.totalEvaluated ?? result.dataset.actualEvaluated,
        runId: result.evaluationRunId ?? null,
      }
    : undefined

  const detailedExportMeta = result
    ? {
        evaluationRunId: result.evaluationRunId ?? null,
        identityPolicy: viewingPolicy,
        datasetFingerprint: result.datasetFingerprint ?? null,
      }
    : undefined

  const exportFull = (
    kind:
      | 'summary'
      | 'detailed'
      | 'json'
      | 'comparison'
      | 'comparison-3way'
      | 'comparison-v2-family'
  ) => {
    if (!result) return
    setExportOpen(false)
    if (kind === 'summary') {
      downloadTextFile(
        jobMatcherEvalExportFilename('summary', 'csv', exportMeta),
        buildEvalSummaryCsv(viewResult ?? result, {
          rawMetrics,
          groundTruthCorrectionCount: correctionCount,
        }),
        'text/csv;charset=utf-8'
      )
      return
    }
    if (kind === 'comparison') {
      if (!result.comparison) return
      downloadTextFile(
        jobMatcherEvalExportFilename('comparison', 'csv', exportMeta),
        buildEvalComparisonCsv(result.comparison),
        'text/csv;charset=utf-8'
      )
      return
    }
    if (kind === 'comparison-3way') {
      if (!result.threeWayComparison) return
      downloadTextFile(
        jobMatcherEvalExportFilename('comparison-3way', 'csv', exportMeta),
        buildEvalThreeWayComparisonCsv(result.threeWayComparison),
        'text/csv;charset=utf-8'
      )
      return
    }
    if (kind === 'comparison-v2-family') {
      if (!result.v2FamilyComparison) return
      downloadTextFile(
        jobMatcherEvalExportFilename('comparison-v2-family', 'csv', exportMeta),
        buildEvalV2FamilyComparisonCsv(result.v2FamilyComparison),
        'text/csv;charset=utf-8'
      )
      return
    }
    if (kind === 'detailed') {
      if (!policyView?.available) {
        setError(
          `Detailed export unavailable: no scored results for ${
            viewingPolicy ?? 'selected matcher'
          }.`
        )
        return
      }
      const integrity = assertDetailedExportMatchesDashboard(
        {
          ...result,
          displayIdentityPolicy: policyView.identityPolicy,
          displayMetrics: {
            ...result.metrics,
            ...policyView.metrics,
          },
          metrics: {
            ...result.metrics,
            ...policyView.metrics,
          },
        },
        policyView.rows
      )
      if (!integrity.ok) {
        setError(integrity.message)
        return
      }
      // Every row is exported (denominator never reduced by corrections).
      downloadTextFile(
        jobMatcherEvalExportFilename('detailed', 'csv', exportMeta),
        buildEvalDetailedCsv(policyView.rows, detailedExportMeta),
        'text/csv;charset=utf-8'
      )
      return
    }
    downloadTextFile(
      jobMatcherEvalExportFilename('full', 'json', exportMeta),
      buildEvalFullJson(result, {
        groundTruthCorrections,
        rawMetrics,
        adjustedMetrics: viewMetrics,
      }),
      'application/json;charset=utf-8'
    )
  }

  const exportFiltered = () => {
    if (!result) return
    setExportOpen(false)
    // Filtered export is a subset — integrity is against the full dashboard only
    // when exporting the full detailed set. Still stamp the display policy.
    downloadTextFile(
      jobMatcherEvalExportFilename('detailed', 'csv', exportMeta),
      buildEvalDetailedCsv(filteredRows, detailedExportMeta),
      'text/csv;charset=utf-8'
    )
  }

  const canRun =
    !!userId &&
    !busy &&
    canRunModelSelection(modelSelection) &&
    (jobsMode === 'ALL' ||
      (jobsMode === 'SPECIFIC' && selectedJobs.length === 1) ||
      (jobsMode === 'SELECTED' && selectedJobs.length > 0))

  const countPresets: readonly number[] =
    sampling === 'PER_JOB' ? PER_JOB_PRESETS : TOTAL_PRESETS
  const groundTruthParts = parseGroundTruthLabel(preview?.groundTruth ?? '')
  const availablePolicies = result ? availableEvalPolicies(result) : []
  const m = viewMetrics
  const multiCompare =
    result?.multiPolicyComparison ??
    (result?.v2FamilyComparison
      ? legacyV2FamilyAsMulti(result.v2FamilyComparison)
      : null)
  const hasComparisonTab = Boolean(
    multiCompare || result?.comparison || result?.v2FamilyComparison
  )
  const showingComparison = resultTab === 'comparison' && hasComparisonTab

  const adjustedMetricsByPolicy = useMemo(() => {
    if (!result || availablePolicies.length < 2) {
      return {} as Partial<Record<JobMatcherIdentityPolicy, EvalOutcomeMetricsLite>>
    }
    const bundles = correctedPolicyBundles(result, groundTruthCorrections, {
      useOriginalGroundTruth: showOriginalLabels,
    })
    const out: Partial<Record<JobMatcherIdentityPolicy, EvalOutcomeMetricsLite>> =
      {}
    for (const b of bundles) {
      out[b.identityPolicy] = {
        totalEvaluated: b.metrics.totalEvaluated,
        correctMatches: b.metrics.correctMatches,
        wrongMatches: b.metrics.wrongMatches,
        ambiguous: b.metrics.ambiguous,
        conflict: b.metrics.conflict,
        noMatch: b.metrics.noMatch,
        precision: b.metrics.precision,
        correctCoverage: b.metrics.correctCoverage,
        wrongMatchRate: b.metrics.wrongMatchRate,
        ambiguityRate: b.metrics.ambiguityRate,
        conflictRate: b.metrics.conflictRate,
        noMatchRate: b.metrics.noMatchRate,
      }
    }
    return out
  }, [result, groundTruthCorrections, showOriginalLabels, availablePolicies.length])

  const effectiveDeltaBaseline =
    deltaBaselinePolicy && availablePolicies.includes(deltaBaselinePolicy)
      ? deltaBaselinePolicy
      : defaultDeltaBaseline(availablePolicies)

  useEffect(() => {
    if (availablePolicies.length < 2) return
    if (
      deltaBaselinePolicy &&
      availablePolicies.includes(deltaBaselinePolicy)
    ) {
      return
    }
    setDeltaBaselinePolicy(defaultDeltaBaseline(availablePolicies))
  }, [availablePolicies, deltaBaselinePolicy])

  const metricComparability = useMemo(
    () =>
      areMetricSetsComparable(adjustedMetricsByPolicy, availablePolicies),
    [adjustedMetricsByPolicy, availablePolicies]
  )

  const activeModelDelta = useMemo(() => {
    if (
      !m ||
      !effectiveDeltaBaseline ||
      availablePolicies.length < 2 ||
      !metricComparability.comparable ||
      showingComparison
    ) {
      return null
    }
    const baseline = adjustedMetricsByPolicy[effectiveDeltaBaseline]
    const isBaseline = selectedViewPolicy === effectiveDeltaBaseline
    return {
      baseline,
      isBaseline,
    }
  }, [
    m,
    effectiveDeltaBaseline,
    availablePolicies.length,
    metricComparability.comparable,
    showingComparison,
    adjustedMetricsByPolicy,
    selectedViewPolicy,
  ])

  const selectResultTab = (tab: 'comparison' | JobMatcherIdentityPolicy) => {
    setResultTab(tab)
    if (tab !== 'comparison') {
      setSelectedViewPolicy(tab)
    } else if (multiCompare) {
      setSelectedViewPolicy(multiCompare.baselinePolicy)
    } else if (result) {
      setSelectedViewPolicy(defaultSelectedPolicy(result))
    }
  }

  return (
    <div
      data-testid="job-matcher-eval-workspace"
      style={{
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        overflow: 'hidden',
      }}
    >
      {/*
        Config/metrics/comparison may grow tall (esp. after a full compare).
        When Results is expanded, cap chrome height so the Results pane keeps
        a usable share. When Results is collapsed, drop the cap and let chrome
        (Dataset Summary + controls) grow into the freed space.
      */}
      <div
        data-testid="job-matcher-eval-chrome"
        style={{
          flex: resultsCollapsed ? '1 1 auto' : '0 1 auto',
          maxHeight: resultsCollapsed ? undefined : '42%',
          minHeight: 0,
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }} title={groundTruthNotes}>
          Read-only evaluation · Ground truth quality: {groundTruthQuality}
        </div>

        {/* Compact configuration — horizontal controls, not stacked fieldsets */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'flex-end',
            padding: '8px 10px',
            border: '1px solid var(--fo-border)',
            borderRadius: 8,
            background: 'var(--fo-bg-subtle)',
          }}
        >
          <Control label="Jobs">
            <select
              value={jobsMode}
              disabled={busy}
              onChange={(e) => {
                setJobsMode(e.target.value as JobsMode)
                setSelectedJobs([])
                setJobPickerOpen(e.target.value !== 'ALL')
              }}
              style={selectStyle}
            >
              <option value="ALL">All Jobs</option>
              <option value="SPECIFIC">Specific Job</option>
              <option value="SELECTED">Selected Jobs</option>
            </select>
          </Control>
          {jobsMode !== 'ALL' && (
            <Control label="Job pick">
              <button
                type="button"
                disabled={busy}
                onClick={() => setJobPickerOpen((o) => !o)}
                style={{ ...selectStyle, textAlign: 'left', cursor: 'pointer', minWidth: 180 }}
              >
                {selectedJobs.length === 0
                  ? 'Select…'
                  : selectedJobs.length === 1
                    ? `${selectedJobs[0]!.jobNumber ? `${selectedJobs[0]!.jobNumber} — ` : ''}${selectedJobs[0]!.name}`
                    : `${selectedJobs.length} jobs`}
              </button>
            </Control>
          )}
          <Control label="Sampling">
            <select
              value={sampling}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value as Sampling
                setSampling(next)
                if (next === 'PER_JOB' && count > 100) setCount(25)
                if (next === 'TOTAL' && !TOTAL_PRESETS.includes(count as (typeof TOTAL_PRESETS)[number])) {
                  setCount(100)
                }
              }}
              style={selectStyle}
              data-testid="job-matcher-sampling"
            >
              <option value="TOTAL">Total sample</option>
              <option value="PER_JOB">Per Job</option>
              <option value="ALL_ELIGIBLE">
                All available
                {preview ? ` (${preview.eligibleCount.toLocaleString()} eligible)` : ''}
              </option>
            </select>
          </Control>
          {sampling !== 'ALL_ELIGIBLE' && (
            <Control
              label={
                preview
                  ? `Amount (${preview.eligibleCount.toLocaleString()} eligible)`
                  : 'Amount'
              }
            >
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <select
                  value={countPresets.includes(count) ? count : ''}
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.value) setCount(Number(e.target.value))
                  }}
                  style={{ ...selectStyle, minWidth: 88 }}
                  data-testid="job-matcher-amount"
                >
                  {!countPresets.includes(count) && (
                    <option value="">Custom</option>
                  )}
                  {countPresets.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                {sampling === 'PER_JOB' && (
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={count}
                    disabled={busy}
                    onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                    style={{ ...selectStyle, width: 72, minWidth: 72 }}
                    aria-label="Custom amount"
                  />
                )}
              </div>
            </Control>
          )}
          <Control label="Lifecycle">
            <select
              value={lifecycle}
              disabled={busy}
              onChange={(e) => setLifecycle(e.target.value as Lifecycle)}
              style={selectStyle}
            >
              <option value="ALL">Current + Archived</option>
              <option value="CURRENT">Current</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </Control>
        </div>

        <JobMatcherModelSelectionPanel
          value={modelSelection}
          onChange={setModelSelection}
          disabled={busy}
        />

        {jobPickerOpen && jobsMode !== 'ALL' && (
          <div
            style={{
              border: '1px solid var(--fo-border)',
              borderRadius: 8,
              background: 'var(--fo-bg-card)',
              padding: 8,
              maxHeight: 160,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <input
              value={jobSearch}
              onChange={(e) => setJobSearch(e.target.value)}
              placeholder="Search job number or name…"
              disabled={busy}
              style={{ ...inputStyle, maxWidth: 360 }}
            />
            <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
              {jobOptions.map((j) => {
                const checked = selectedJobs.some((s) => s.id === j.id)
                return (
                  <label
                    key={j.id}
                    style={{
                      display: 'flex',
                      gap: 8,
                      padding: '4px 6px',
                      fontSize: 12,
                      cursor: 'pointer',
                      background: checked ? 'var(--fo-info-bg)' : undefined,
                    }}
                  >
                    <input
                      type={jobsMode === 'SPECIFIC' ? 'radio' : 'checkbox'}
                      name="eval-job"
                      checked={checked}
                      disabled={busy}
                      onChange={() => {
                        if (jobsMode === 'SPECIFIC') {
                          setSelectedJobs([j])
                          setJobPickerOpen(false)
                        } else if (checked) {
                          setSelectedJobs(selectedJobs.filter((s) => s.id !== j.id))
                        } else {
                          setSelectedJobs([...selectedJobs, j])
                        }
                      }}
                    />
                    <span>
                      {j.jobNumber ? `${j.jobNumber} — ` : ''}
                      {j.name}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {/* Dataset Summary — keep panel; use horizontal space; Run lives here */}
        <div
          data-testid="job-matcher-dataset-summary"
          style={{
            padding: '10px 12px',
            border: '1px solid var(--fo-border)',
            borderRadius: 8,
            background: 'var(--fo-bg-subtle)',
            fontSize: 13,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'flex-start',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ flex: '1 1 420px', minWidth: 0 }}>
              <div style={{ fontWeight: 650, marginBottom: 4 }}>Dataset summary</div>
              {previewError && <div style={{ color: 'var(--fo-danger)' }}>{previewError}</div>}
              {!preview && !previewError && (
                <div style={{ color: 'var(--fo-text-secondary)' }}>
                  {jobsMode !== 'ALL' && selectedJobs.length === 0
                    ? 'Select one or more Jobs to preview eligibility.'
                    : 'Loading eligibility…'}
                </div>
              )}
              {preview && (
                <>
                  <div style={{ color: 'var(--fo-text-primary)', fontWeight: 600, marginBottom: 8 }}>
                    {preview.summaryLabel}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px 20px',
                      marginBottom: 8,
                    }}
                  >
                    <SummaryStat
                      label="Workspace emails"
                      value={preview.workspaceTotalEmails}
                    />
                    <SummaryStat
                      label="Authoritative GT pool"
                      value={preview.authoritativeEmailCount}
                    />
                    <SummaryStat label="Eligible (filters)" value={preview.eligibleCount} />
                    <SummaryStat label="Jobs in scope" value={preview.jobsInScope} />
                    <SummaryStat
                      label={
                        sampling === 'ALL_ELIGIBLE' ? 'Will evaluate (all)' : 'Will evaluate'
                      }
                      value={preview.expectedMax}
                    />
                  </div>
                  {preview.capped && preview.capReason && (
                    <div style={{ color: 'var(--fo-warning)', fontSize: 12, marginBottom: 6 }}>
                      {preview.capReason}
                    </div>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '4px 16px',
                      fontSize: 12,
                      color: 'var(--fo-text-secondary)',
                    }}
                  >
                    <span>
                      <span style={{ color: 'var(--fo-text-secondary)' }}>Ground truth </span>
                      <strong style={{ fontWeight: 600, color: 'var(--fo-text-primary)' }}>
                        {groundTruthParts.included || preview.groundTruth}
                      </strong>
                    </span>
                    {groundTruthParts.excluded && (
                      <span>
                        <span style={{ color: 'var(--fo-text-secondary)' }}>Excluded </span>
                        <strong style={{ fontWeight: 600, color: 'var(--fo-text-primary)' }}>
                          {groundTruthParts.excluded}
                        </strong>
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
            <div
              style={{
                flex: '0 0 auto',
                alignSelf: 'flex-end',
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              {result && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setExportOpen((o) => !o)}
                    style={{ ...chipBtn, padding: '6px 10px', fontSize: 12 }}
                  >
                    Export ▾
                  </button>
                  {exportOpen && (
                    <div
                      style={{
                        position: 'absolute',
                        right: 0,
                        bottom: '110%',
                        background: 'var(--fo-bg-card)',
                        border: '1px solid var(--fo-border)',
                        borderRadius: 8,
                        boxShadow: 'var(--fo-shadow-lg)',
                        minWidth: 220,
                        zIndex: 20,
                        padding: 4,
                      }}
                    >
                      <button type="button" style={exportItemBtn} onClick={() => exportFull('summary')}>
                        Summary CSV (full evaluation)
                      </button>
                      <button type="button" style={exportItemBtn} onClick={() => exportFull('detailed')}>
                        Detailed CSV (full evaluation)
                      </button>
                      <button type="button" style={exportItemBtn} onClick={() => exportFull('json')}>
                        Full JSON (full evaluation)
                      </button>
                      {result.comparison && (
                        <button
                          type="button"
                          style={exportItemBtn}
                          onClick={() => exportFull('comparison')}
                        >
                          Comparison CSV (paired policies)
                        </button>
                      )}
                      {result.threeWayComparison && (
                        <button
                          type="button"
                          style={exportItemBtn}
                          onClick={() => exportFull('comparison-3way')}
                        >
                          Comparison CSV (BASELINE / V1 / V2)
                        </button>
                      )}
                      {result.v2FamilyComparison && (
                        <button
                          type="button"
                          style={exportItemBtn}
                          onClick={() => exportFull('comparison-v2-family')}
                        >
                          Comparison CSV (V2 / V2.1 / V2.2)
                        </button>
                      )}
                      <button type="button" style={exportItemBtn} onClick={exportFiltered}>
                        Detailed CSV (current filtered results)
                      </button>
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => void run()}
                disabled={!canRun}
                style={{ ...primaryBtn, opacity: canRun ? 1 : 0.5, whiteSpace: 'nowrap' }}
              >
                {busy ? 'Running…' : 'Run Evaluation'}
              </button>
            </div>
          </div>
        </div>

        <JobMatcherEvalRestorePanel
          workspaceId={workspaceId}
          evaluationRunId={result?.evaluationRunId ?? null}
        />

        {busy && runProgress && (
          <div
            data-testid="job-matcher-eval-progress"
            style={{
              fontSize: 12,
              color: 'var(--fo-text-primary)',
              padding: '6px 10px',
              border: '1px solid var(--fo-border)',
              borderRadius: 8,
              background: 'var(--fo-bg-subtle)',
            }}
          >
            Evaluating {runProgress.emailsCompleted.toLocaleString()} /{' '}
            {runProgress.emailsTotal.toLocaleString()} emails
            {runProgress.policiesTotal > 1
              ? ` · policy ${runProgress.policiesCompleted}/${runProgress.policiesTotal}`
              : ''}
            {' · '}
            {runProgress.phase.replace(/_/g, ' ')} · {runProgress.elapsedSec}s
          </div>
        )}

        {error && (
          <div role="alert" style={{ color: 'var(--fo-danger)', fontSize: 12 }}>
            {error}
          </div>
        )}

        {/* Comparison chrome + metric cards. Per-model tabs live in ResultsPane. */}
        {result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div
              data-testid="job-matcher-display-policy"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: 'var(--fo-text-primary)',
                fontWeight: 600,
              }}
            >
              <span style={{ fontWeight: 600 }}>Results</span>
              {hasComparisonTab ? (
                <div
                  data-testid="job-matcher-result-tabs"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}
                >
                  <button
                    type="button"
                    data-testid="job-matcher-tab-comparison"
                    onClick={() => selectResultTab('comparison')}
                    style={{
                      ...chipBtn,
                      background: resultTab === 'comparison' ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
                      color: resultTab === 'comparison' ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
                    }}
                  >
                    Comparison
                  </button>
                </div>
              ) : null}
              {!showingComparison && selectedViewPolicy ? (
                <span
                  data-testid="job-matcher-active-model-label"
                  style={{ fontWeight: 500, color: 'var(--fo-text-secondary)' }}
                >
                  Viewing:{' '}
                  {policyTabShortLabel(
                    selectedViewPolicy,
                    getJobMatchPolicyRegistryEntry(selectedViewPolicy)
                      ?.displayName
                  )}
                  {shouldShowResultModelTabs(availablePolicies)
                    ? ` · ${availablePolicies.length} models`
                    : ''}
                </span>
              ) : null}
              <span style={{ fontWeight: 500, color: 'var(--fo-text-secondary)' }}>
                Production active: {getProductionJobMatchIdentityPolicy()}
                {result.evaluationRunId
                  ? ` · run ${result.evaluationRunId.slice(0, 8)}`
                  : ''}
              </span>
            </div>
            {showingComparison && multiCompare ? (
              <MultiPolicyComparisonPanel
                comparison={multiCompare}
                metricsByPolicy={adjustedMetricsByPolicy}
                baselinePolicy={effectiveDeltaBaseline}
                onBaselinePolicyChange={setDeltaBaselinePolicy}
                comparable={metricComparability.comparable}
                notComparableReason={metricComparability.reason}
              />
            ) : null}
            {showingComparison && !multiCompare && result.comparison ? (
              <ComparisonPanel
                comparison={result.comparison}
                transitionFilter={transitionFilter}
                onTransitionFilter={setTransitionFilter}
              />
            ) : null}
            {!showingComparison && policyView && !policyView.available ? (
              <div
                data-testid="job-matcher-policy-unavailable"
                role="status"
                style={{
                  padding: '8px 10px',
                  border: '1px solid var(--fo-warning-bg)',
                  borderRadius: 8,
                  background: 'var(--fo-warning-bg)',
                  color: 'var(--fo-warning)',
                  fontSize: 12,
                }}
              >
                Results for {policyView.identityPolicy} are unavailable in this
                evaluation run. Select another matcher — metrics are not shown as
                zero.
              </div>
            ) : !showingComparison && m ? (
              (() => {
                const jmps = computeJobMatcherPerformanceScore(m)
                const rawJmps = rawMetrics
                  ? computeJobMatcherPerformanceScore(rawMetrics)
                  : null
                return (
              <>
              <div
                data-testid="job-matcher-metric-cards"
                data-identity-policy={selectedViewPolicy ?? ''}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                  gap: 8,
                }}
              >
                <Metric
                  label="Performance Score"
                  value={jmps.display}
                  strong
                  title={JMPS_TOOLTIP}
                  tone="positive"
                  bar={jmps.clampedForDisplay}
                  delta={
                    activeModelDelta
                      ? computeMetricDelta({
                          key: 'jmps',
                          kind: 'jmps',
                          direction: 'higherBetter',
                          baseline: activeModelDelta.baseline,
                          comparison: m,
                          isBaseline: activeModelDelta.isBaseline,
                        })
                      : null
                  }
                />
                <Metric label="Evaluated" value={m.totalEvaluated} />
                <Metric
                  label="Correct"
                  value={m.correctMatches}
                  tone="positive"
                  delta={cardDelta(activeModelDelta, m, 'correctMatches', 'count', 'higherBetter')}
                />
                <Metric
                  label="Wrong"
                  value={m.wrongMatches}
                  tone="negative"
                  delta={cardDelta(activeModelDelta, m, 'wrongMatches', 'count', 'lowerBetter')}
                />
                <Metric
                  label="Ambiguous"
                  value={m.ambiguous}
                  tone="warning"
                  delta={cardDelta(activeModelDelta, m, 'ambiguous', 'count', 'lowerBetter')}
                />
                <Metric
                  label="Conflict"
                  value={m.conflict}
                  tone="warning"
                  delta={cardDelta(activeModelDelta, m, 'conflict', 'count', 'lowerBetter')}
                />
                <Metric
                  label="No Match"
                  value={m.noMatch}
                  delta={cardDelta(activeModelDelta, m, 'noMatch', 'count', 'lowerBetter')}
                />
                <Metric
                  label="Precision"
                  value={
                    m.precision == null
                      ? '—'
                      : `${(m.precision * 100).toFixed(2)}%`
                  }
                  strong
                  delta={cardDelta(activeModelDelta, m, 'precision', 'rate', 'higherBetter')}
                />
                <Metric
                  label="Coverage"
                  value={`${(m.correctCoverage * 100).toFixed(2)}%`}
                  strong
                  delta={cardDelta(activeModelDelta, m, 'correctCoverage', 'rate', 'higherBetter')}
                />
                <Metric
                  label="Wrong rate"
                  value={`${(m.wrongMatchRate * 100).toFixed(2)}%`}
                  delta={cardDelta(activeModelDelta, m, 'wrongMatchRate', 'rate', 'lowerBetter')}
                />
                <Metric
                  label="Ambiguity"
                  value={`${(m.ambiguityRate * 100).toFixed(2)}%`}
                  delta={cardDelta(activeModelDelta, m, 'ambiguityRate', 'rate', 'lowerBetter')}
                />
                <Metric
                  label="Conflict rate"
                  value={`${(m.conflictRate * 100).toFixed(2)}%`}
                  delta={cardDelta(activeModelDelta, m, 'conflictRate', 'rate', 'lowerBetter')}
                />
                <Metric
                  label="No-match rate"
                  value={`${(m.noMatchRate * 100).toFixed(2)}%`}
                  delta={cardDelta(activeModelDelta, m, 'noMatchRate', 'rate', 'lowerBetter')}
                />
              </div>
            {rawMetrics && totalActiveCorrections > 0 ? (
              <div
                data-testid="job-matcher-gt-corrected-note"
                style={{ fontSize: 11, color: 'var(--fo-text-secondary)', marginTop: 6 }}
              >
                <strong style={{ color: 'var(--fo-success)' }}>
                  {showOriginalLabels
                    ? 'Original metrics'
                    : 'Temporary adjusted metrics'}
                </strong>
                {' · '}
                {totalActiveCorrections} temporary Mark Correct override
                {totalActiveCorrections === 1 ? '' : 's'} (session only; all
                emails stay in the denominator: {rawMetrics.totalEvaluated}).
                Performance Score {jmps.display}
                {rawJmps && !showOriginalLabels
                  ? `; original ${rawJmps.display}`
                  : ''}
                {rawMetrics.precision != null && !showOriginalLabels
                  ? ` · original precision ${(rawMetrics.precision * 100).toFixed(2)}%`
                  : ''}
                {m.precision != null
                  ? ` · ${showOriginalLabels ? 'original' : 'adjusted'} precision ${(m.precision * 100).toFixed(2)}%`
                  : ''}
                . Cleared on reload or new evaluation.
              </div>
            ) : null}
              </>
                )
              })()
            ) : null}
            {totalActiveCorrections > 0 ? (
              <label
                data-testid="job-matcher-show-original-labels"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  color: 'var(--fo-text-secondary)',
                  marginTop: 6,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={showOriginalLabels}
                  onChange={(e) => setShowOriginalLabels(e.target.checked)}
                />
                Show original metrics
              </label>
            ) : null}
            {correctionError ? (
              <div
                role="alert"
                style={{ fontSize: 12, color: 'var(--fo-danger)', marginTop: 6 }}
              >
                {correctionError}
              </div>
            ) : null}
          </div>
        )}

        {result && hasComparisonTab ? (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              alignItems: 'center',
              fontSize: 12,
            }}
          >
            <span style={{ color: 'var(--fo-text-secondary)', fontWeight: 600 }}>
              Email compare filter
            </span>
            {(
              [
                ['ALL', 'All emails'],
                ['DISAGREE', 'Policies disagree'],
                ['AGREE', 'All policies agree'],
                ['EXPERIMENTAL_IMPROVED', 'Experimental improved'],
                ['EXPERIMENTAL_REGRESSED', 'Experimental regressed'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                data-testid={`job-matcher-email-compare-${key}`}
                onClick={() => setEmailCompareFilter(key)}
                style={{
                  ...chipBtn,
                  background: emailCompareFilter === key ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
                  color: emailCompareFilter === key ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Results | Inspector — collapsible; remaining viewport when expanded */}
      <div
        data-testid="job-matcher-results-section"
        style={{
          flex: resultsCollapsed ? '0 0 auto' : '1 1 0',
          minHeight: resultsCollapsed ? undefined : 240,
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid var(--fo-border)',
          borderRadius: 8,
          overflow: 'hidden',
          background: 'var(--fo-bg-card)',
        }}
      >
        <button
          type="button"
          data-testid="job-matcher-results-collapse-toggle"
          aria-expanded={!resultsCollapsed}
          aria-controls="job-matcher-results-body"
          onClick={() => setResultsCollapsed((c) => !c)}
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '8px 10px',
            border: 'none',
            borderBottom: resultsCollapsed ? 'none' : '1px solid var(--fo-border)',
            background: 'var(--fo-bg-subtle)',
            cursor: 'pointer',
            textAlign: 'left',
            fontSize: 13,
            fontWeight: 650,
            color: 'var(--fo-text-primary)',
          }}
        >
          <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>
            {resultsCollapsed ? '▸' : '▾'}
          </span>
          <span>
            Evaluation Results
            {result
              ? ` (${(policyView?.available
                  ? filteredRows.length
                  : result.metrics.totalEvaluated
                ).toLocaleString()})`
              : ''}
          </span>
        </button>
        {!resultsCollapsed ? (
      <div
        id="job-matcher-results-body"
        data-testid="job-matcher-results-split"
        style={{
          flex: '1 1 0',
          minHeight: 0,
          display: 'flex',
          flexDirection: wide ? 'row' : 'column',
          overflow: 'hidden',
          background: 'var(--fo-bg-card)',
        }}
      >
        <div
          style={{
            flex: wide ? '0 0 42%' : '1 1 50%',
            minWidth: 0,
            minHeight: wide ? 0 : 180,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRight: wide ? '1px solid var(--fo-border)' : undefined,
            borderBottom: !wide ? '1px solid var(--fo-border)' : undefined,
          }}
        >
          <ResultsPane
            result={
              policyView && !policyView.available ? null : viewResult
            }
            policyUnavailable={
              policyView && !policyView.available
                ? policyView.identityPolicy
                : null
            }
            modelPolicies={availablePolicies}
            activeModelPolicy={
              resultTab === 'comparison' ? null : selectedViewPolicy
            }
            onSelectModelPolicy={(policy) => selectResultTab(policy)}
            filteredRows={filteredRows}
            outcomeFilter={outcomeFilter}
            setOutcomeFilter={setOutcomeFilter}
            jobFilterId={jobFilterId}
            setJobFilterId={setJobFilterId}
            failureFilter={failureFilter}
            setFailureFilter={setFailureFilter}
            resolvingMarkerFilter={resolvingMarkerFilter}
            setResolvingMarkerFilter={setResolvingMarkerFilter}
            selectedRow={selectedRow}
            setSelectedRow={(row) => {
              setSelectedRow(row)
              setInspectorTab('email')
              setPanelTab('emails')
            }}
            panelTab={panelTab}
            setPanelTab={(tab) => {
              setPanelTab(tab)
              if (tab === 'emails' || tab === 'jobs') setResultsView(tab)
            }}
            scrollRef={resultsScrollRef}
            onScrollSave={(top) => {
              if (!userId) return
              saveSessionScroll(
                sessionScrollKey({
                  workspaceId,
                  userId,
                  surface: 'job-matcher-results',
                }),
                top
              )
            }}
            onApplyFailureFilter={(cat) => {
              setOutcomeFilter('WRONG_MATCH')
              setFailureFilter(cat)
              setPanelTab('emails')
              setResultsView('emails')
            }}
            onApplyConfusion={(actualId, predictedId) => {
              setOutcomeFilter('WRONG_MATCH')
              setJobFilterId(actualId)
              setFailureFilter('ALL')
              setPanelTab('emails')
              setResultsView('emails')
              const row = viewRows.find(
                (r) =>
                  r.outcome === 'WRONG_MATCH' &&
                  r.trueJobId === actualId &&
                  r.predictedJobId === predictedId
              )
              if (row) {
                setSelectedRow(row)
                setInspectorTab('match')
              }
            }}
            correctionByEmailId={activeCorrectionByEmail}
            correctionBusyId={null}
            onMarkCorrect={requestMarkCorrect}
            onUndoCorrect={undoMarkCorrect}
          />
        </div>
        <div
          style={{
            flex: wide ? '1 1 58%' : '1 1 55%',
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {selectedRow ? (
            <EmailInspector
              workspaceId={workspaceId}
              userId={userId}
              row={selectedRow}
              compareRow={
                result?.comparison?.rows.find(
                  (r) => r.emailMessageId === selectedRow.emailMessageId
                ) ?? null
              }
              multiPolicyRow={
                multiCompare?.rows.find(
                  (r) => r.emailMessageId === selectedRow.emailMessageId
                ) ?? null
              }
              groundTruthQuality={groundTruthQuality}
              inspectorTab={inspectorTab}
              setInspectorTab={setInspectorTab}
              onClose={() => setSelectedRow(null)}
              correction={activeCorrectionByEmail.get(selectedRow.emailMessageId) ?? null}
              correctionBusy={false}
              onMarkCorrect={requestMarkCorrect}
              onUndoCorrect={undoMarkCorrect}
            />
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--fo-text-muted)',
                fontSize: 13,
                padding: 24,
                textAlign: 'center',
              }}
            >
              {result
                ? 'Select an email to inspect its content and matcher evidence.'
                : 'Configure the dataset and run evaluation to fill this workspace.'}
            </div>
          )}
        </div>
      </div>
        ) : null}
      </div>
      {pendingCorrectionRow ? (
        <ConfirmCorrectDialog
          row={pendingCorrectionRow}
          busy={false}
          onCancel={() => setPendingCorrectionRow(null)}
          onConfirm={() => confirmMarkCorrect()}
        />
      ) : null}
    </div>
  )
}

type RowCorrectionState = 'verified' | 'eligible' | 'verified-other' | 'none'

/**
 * Per-row Mark Correct state. `verified` = this model's MATCH is the temporary
 * override Job; `verified-other` = email has a temporary override this model
 * did not predict.
 */
function rowCorrectionState(
  row: JobMatcherEvalRow,
  correction: JobMatcherEvalGroundTruthCorrection | null
): RowCorrectionState {
  if (
    correction &&
    row.decision === 'MATCH' &&
    row.predictedJobId === correction.correctedGroundTruthJobId
  ) {
    return 'verified'
  }
  if (markCorrectEligibility(row) === 'eligible') return 'eligible'
  return correction ? 'verified-other' : 'none'
}

function GroundTruthActions(props: {
  row: JobMatcherEvalRow
  state: RowCorrectionState
  busy: boolean
  disabled?: boolean
  onMarkCorrect: () => void
  onUndo: () => void
}) {
  const id = props.row.emailMessageId
  const small: CSSProperties = { ...chipBtn, cursor: props.busy ? 'wait' : 'pointer' }
  if (props.state === 'none') {
    return <span style={{ color: 'var(--fo-text-muted)', fontSize: 11 }}>—</span>
  }
  return (
    <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
      {props.state === 'eligible' ? (
        <button
          type="button"
          data-testid={`eval-mark-correct-${id}`}
          title="Temporarily treat this MATCH prediction as the reference Job for displayed metrics (session only)"
          disabled={props.busy || props.disabled}
          onClick={props.onMarkCorrect}
          style={small}
        >
          Mark Correct
        </button>
      ) : (
        <span
          data-testid={`eval-verified-${id}`}
          title={
            props.state === 'verified'
              ? 'Temporary override uses this prediction'
              : 'Temporary override differs from this model prediction'
          }
          style={{ color: 'var(--fo-success)', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          ✓ {props.state === 'verified' ? 'Temp override' : 'Other override'}
        </span>
      )}
      {props.state !== 'eligible' ? (
        <button
          type="button"
          data-testid={`eval-undo-correct-${id}`}
          title="Undo temporary override"
          disabled={props.busy || props.disabled}
          onClick={props.onUndo}
          style={small}
        >
          Undo
        </button>
      ) : null}
    </div>
  )
}

function ConfirmCorrectDialog(props: {
  row: JobMatcherEvalRow
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const { row } = props
  const jobLabel = (number: string | null | undefined, name: string | null | undefined, id: string | null) =>
    [number, name].filter(Boolean).join(' · ') || id || '—'
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-matcher-mark-correct-title"
      data-testid="job-matcher-mark-correct-dialog"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--fo-bg-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={props.onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--fo-bg-card)',
          borderRadius: 10,
          padding: 18,
          width: 'min(480px, 92vw)',
          boxShadow: 'var(--fo-shadow-lg)',
          fontSize: 13,
          color: 'var(--fo-text-primary)',
        }}
      >
        <h3 id="job-matcher-mark-correct-title" style={{ margin: '0 0 8px', fontSize: 15 }}>
          Mark model prediction as correct?
        </h3>
        <div style={{ color: 'var(--fo-text-secondary)', marginBottom: 10 }}>
          {row.subject || '(no subject)'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px' }}>
          <span style={{ color: 'var(--fo-text-secondary)' }}>Current ground truth</span>
          <strong>{jobLabel(row.trueJobNumber, row.trueJobName, row.trueJobId)}</strong>
          <span style={{ color: 'var(--fo-text-secondary)' }}>Model prediction</span>
          <strong>
            {jobLabel(row.predictedJobNumber, row.predictedJobName, row.predictedJobId)}
          </strong>
        </div>
        <p style={{ margin: '10px 0 14px', color: 'var(--fo-text-secondary)', fontSize: 12 }}>
          This creates a temporary session override for displayed metrics across all
          models. The email stays in the denominator. It is not saved to the database,
          does not change historical evaluation snapshots, and does not change production
          Job assignments. Cleared on page reload or a new evaluation.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            data-testid="job-matcher-mark-correct-cancel"
            onClick={props.onCancel}
            disabled={props.busy}
            style={chipBtn}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="job-matcher-mark-correct-confirm"
            onClick={props.onConfirm}
            disabled={props.busy}
            style={{ ...chipBtn, background: 'var(--fo-success)', color: 'var(--fo-text-on-solid)', borderColor: 'var(--fo-success)' }}
          >
            Confirm Correct
          </button>
        </div>
      </div>
    </div>
  )
}

function cardDelta(
  active: {
    baseline: EvalOutcomeMetricsLite | null | undefined
    isBaseline: boolean
  } | null,
  comparison: EvalOutcomeMetricsLite,
  key: MetricDeltaKey,
  kind: MetricDeltaKind,
  direction: MetricDeltaDirection
) {
  if (!active) return null
  return computeMetricDelta({
    key,
    kind,
    direction,
    baseline: active.baseline,
    comparison,
    isBaseline: active.isBaseline,
  })
}

function ResultsPane(props: {
  result: JobMatcherEvalResult | null
  /** When set, show unavailable instead of empty/zero rows for a missing policy. */
  policyUnavailable?: JobMatcherIdentityPolicy | null
  /** Models scored in this evaluation (from saved policyResults). */
  modelPolicies: JobMatcherIdentityPolicy[]
  /** Active model for Emails/Jobs/Diagnostics; null while Comparison chrome is open. */
  activeModelPolicy: JobMatcherIdentityPolicy | null
  /** Switch model without rematching — uses saved per-policy bundles. */
  onSelectModelPolicy: (policy: JobMatcherIdentityPolicy) => void
  filteredRows: JobMatcherEvalRow[]
  outcomeFilter: OutcomeFilter
  setOutcomeFilter: (f: OutcomeFilter) => void
  jobFilterId: string | null
  setJobFilterId: (id: string | null) => void
  failureFilter: JobMatcherEvalFailureCategory | 'ALL'
  setFailureFilter: (f: JobMatcherEvalFailureCategory | 'ALL') => void
  resolvingMarkerFilter: 'ALL' | 'NAME' | 'CONTACT' | 'THREAD'
  setResolvingMarkerFilter: (f: 'ALL' | 'NAME' | 'CONTACT' | 'THREAD') => void
  selectedRow: JobMatcherEvalRow | null
  setSelectedRow: (row: JobMatcherEvalRow | null) => void
  panelTab: PanelTab
  setPanelTab: (v: PanelTab) => void
  scrollRef?: RefObject<HTMLDivElement | null>
  onScrollSave?: (scrollTop: number) => void
  onApplyFailureFilter: (cat: JobMatcherEvalFailureCategory) => void
  onApplyConfusion: (actualJobId: string, predictedJobId: string) => void
  correctionByEmailId: ReadonlyMap<string, JobMatcherEvalGroundTruthCorrection>
  correctionBusyId: string | null
  onMarkCorrect: (row: JobMatcherEvalRow) => void
  onUndoCorrect: (emailMessageId: string) => void
}) {
  const showModelTabs = shouldShowResultModelTabs(props.modelPolicies)
  return (
    <>
      <div
        data-testid="job-matcher-results-header"
        style={{
          flexShrink: 0,
          padding: '6px 8px',
          borderBottom: '1px solid var(--fo-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignItems: 'center',
            minWidth: 0,
          }}
        >
          <strong style={{ fontSize: 12, flexShrink: 0 }}>
            Results{props.result ? ` (${props.filteredRows.length})` : ''}
          </strong>
          {props.jobFilterId && (
            <button type="button" onClick={() => props.setJobFilterId(null)} style={linkBtn}>
              Clear Job filter
            </button>
          )}
        </div>
        {showModelTabs ? (
          <div
            data-testid="job-matcher-results-model-tabs"
            role="tablist"
            aria-label="Evaluation model"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 4,
              alignItems: 'center',
              minWidth: 0,
            }}
          >
            {props.modelPolicies.map((p) => {
              const entry = getJobMatchPolicyRegistryEntry(p)
              const short = policyTabShortLabel(p, entry?.displayName)
              const active = props.activeModelPolicy === p
              return (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`job-matcher-results-model-tab-${p}`}
                  onClick={() => props.onSelectModelPolicy(p)}
                  style={{
                    ...chipBtn,
                    flexShrink: 0,
                    background: active ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
                    color: active ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {short}
                  {p === getProductionJobMatchIdentityPolicy() ? ' · prod' : ''}
                </button>
              )
            })}
          </div>
        ) : null}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignItems: 'center',
            minWidth: 0,
          }}
        >
          <Segmented
            value={props.panelTab}
            onChange={props.setPanelTab}
            options={[
              { value: 'emails', label: 'Emails' },
              { value: 'jobs', label: 'Jobs' },
              { value: 'diagnostics', label: 'Diagnostics' },
            ]}
          />
        </div>
        {props.panelTab === 'emails' && (
          <div
            data-testid="job-matcher-results-filters"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              alignItems: 'center',
              minWidth: 0,
              // When wrap still overflows a narrow pane, allow horizontal reach.
              overflowX: 'auto',
              paddingBottom: 2,
            }}
          >
            {(
              [
                ['ALL', 'All'],
                ['WRONG_MATCH', 'Wrong'],
                ['AMBIGUOUS', 'Ambig'],
                ['CONFLICT', 'Conflict'],
                ['NO_MATCH', 'None'],
                ['CORRECT_MATCH', 'Correct'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => props.setOutcomeFilter(value)}
                style={{
                  ...chipBtn,
                  flexShrink: 0,
                  background: props.outcomeFilter === value ? 'var(--fo-btn-primary-bg)' : 'var(--fo-text-on-solid)',
                  color: props.outcomeFilter === value ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
                }}
              >
                {label}
              </button>
            ))}
            <select
              value={props.failureFilter}
              onChange={(e) =>
                props.setFailureFilter(e.target.value as JobMatcherEvalFailureCategory | 'ALL')
              }
              style={{ ...selectStyle, minWidth: 140, flexShrink: 0 }}
              aria-label="Failure type"
            >
              <option value="ALL">Failure: All</option>
              <option value="PROJECT_IDENTITY">Project Identity</option>
              <option value="CONTACT">Contact</option>
              <option value="THREAD">Thread</option>
              <option value="MULTI_MARKER_INTERACTION">Multi-marker</option>
              <option value="OTHER_DETERMINISTIC">Other</option>
            </select>
            <select
              value={props.resolvingMarkerFilter}
              onChange={(e) =>
                props.setResolvingMarkerFilter(
                  e.target.value as 'ALL' | 'NAME' | 'CONTACT' | 'THREAD'
                )
              }
              style={{ ...selectStyle, minWidth: 120, flexShrink: 0 }}
              aria-label="Resolving marker"
            >
              <option value="ALL">Marker: All</option>
              <option value="NAME">Marker 1</option>
              <option value="CONTACT">Marker 2</option>
              <option value="THREAD">Marker 3</option>
            </select>
          </div>
        )}
      </div>
      <div
        ref={props.scrollRef}
        onScroll={(e) => props.onScrollSave?.(e.currentTarget.scrollTop)}
        style={{ flex: 1, minHeight: 0, overflow: 'auto', minWidth: 0 }}
      >
        {props.policyUnavailable && (
          <div
            data-testid="job-matcher-results-unavailable"
            style={{ padding: 16, color: 'var(--fo-warning)', fontSize: 12 }}
          >
            Email results for {props.policyUnavailable} are unavailable in this
            run. Choose another matcher above.
          </div>
        )}
        {!props.result && !props.policyUnavailable && (
          <div style={{ padding: 16, color: 'var(--fo-text-muted)', fontSize: 12 }}>No evaluation yet.</div>
        )}
        {props.result && props.panelTab === 'diagnostics' && (
          <DiagnosticsPane
            result={props.result}
            onApplyFailureFilter={props.onApplyFailureFilter}
            onApplyConfusion={props.onApplyConfusion}
            onSelectJob={(jobId) => {
              props.setJobFilterId(jobId)
              props.setPanelTab('emails')
            }}
          />
        )}
        {props.result && props.panelTab === 'jobs' && (
          <div style={{ overflowX: 'auto', minWidth: 0 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>Job</th>
                <th style={th}>Correct / Eval</th>
                <th style={th}>Wrong</th>
                <th style={th}>Ambig</th>
                <th style={th}>Conflict</th>
                <th style={th}>No match</th>
              </tr>
            </thead>
            <tbody>
              {props.result.jobBreakdown.map((j) => (
                <tr
                  key={j.jobId}
                  onClick={() => {
                    props.setJobFilterId(j.jobId)
                    props.setPanelTab('emails')
                  }}
                  style={{
                    cursor: 'pointer',
                    background: props.jobFilterId === j.jobId ? 'var(--fo-info-bg)' : undefined,
                  }}
                >
                  <td style={td}>
                    {j.jobNumber ? `${j.jobNumber} — ` : ''}
                    {j.jobName}
                  </td>
                  <td style={{ ...td, fontWeight: 650, whiteSpace: 'nowrap' }}>
                    {j.correct} / {j.evaluated}
                  </td>
                  <td style={td}>{j.wrong}</td>
                  <td style={td}>{j.ambiguous}</td>
                  <td style={td}>{j.conflict}</td>
                  <td style={td}>{j.noMatch}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
        {props.result && props.panelTab === 'emails' && (
          <div style={{ overflowX: 'auto', minWidth: 0 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>Result</th>
                <th style={th}>Subject</th>
                <th style={th}>Historical → Predicted</th>
                <th style={th}>Resolved by</th>
                <th style={{ ...th, width: 120, textAlign: 'center' }}>Ground truth</th>
              </tr>
            </thead>
            <tbody>
              {props.filteredRows.map((row) => {
                const selected = props.selectedRow?.emailMessageId === row.emailMessageId
                const d = row.diagnostics
                const correction = props.correctionByEmailId.get(row.emailMessageId) ?? null
                const gtState = rowCorrectionState(row, correction)
                const busy = props.correctionBusyId === row.emailMessageId
                return (
                  <tr
                    key={row.emailMessageId}
                    data-testid={`eval-row-${row.emailMessageId}`}
                    onClick={() => props.setSelectedRow(row)}
                    style={{
                      cursor: 'pointer',
                      background: selected ? 'var(--fo-info-bg)' : undefined,
                    }}
                  >
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      <OutcomePill outcome={row.outcome} />
                    </td>
                    <td style={td}>
                      <div style={{ fontWeight: 550 }}>{(row.subject || '—').slice(0, 72)}</div>
                    </td>
                    <td style={td}>
                      <div style={{ color: 'var(--fo-text-secondary)' }}>
                        {(row.trueJobNumber || row.trueJobName).slice(0, 28)}
                        {' → '}
                        {row.predictedJobName
                          ? (row.predictedJobNumber || row.predictedJobName).slice(0, 28)
                          : '—'}
                      </div>
                    </td>
                    <td style={{ ...td, fontSize: 11, color: 'var(--fo-text-secondary)' }}>
                      {d?.resolvingMarker
                        ? `${markerLabel(d.resolvingMarker)}${
                            d.failureSubcategory ? ` · ${d.failureSubcategory}` : ''
                          }`
                        : '—'}
                      {d?.candidateCountAfterResolving != null && (
                        <div>cand {d.candidateCountAfterResolving}</div>
                      )}
                    </td>
                    <td
                      style={{ ...td, textAlign: 'center', width: 120 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <GroundTruthActions
                        row={row}
                        state={gtState}
                        busy={busy}
                        disabled={!props.result?.evaluationRunId}
                        onMarkCorrect={() => props.onMarkCorrect(row)}
                        onUndo={() => props.onUndoCorrect(row.emailMessageId)}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        )}
        {props.result && props.panelTab === 'emails' && props.filteredRows.length === 0 && (
          <div style={{ padding: 12, color: 'var(--fo-text-secondary)', fontSize: 12 }}>No rows for this filter.</div>
        )}
      </div>
    </>
  )
}

function markerLabel(m: string): string {
  if (m === 'NAME') return 'Marker 1 · Project Identity'
  if (m === 'CONTACT') return 'Marker 2 · Contact'
  if (m === 'THREAD') return 'Marker 3 · Thread'
  return m
}

function DiagnosticsPane({
  result,
  onApplyFailureFilter,
  onApplyConfusion,
  onSelectJob,
}: {
  result: JobMatcherEvalResult
  onApplyFailureFilter: (cat: JobMatcherEvalFailureCategory) => void
  onApplyConfusion: (actualJobId: string, predictedJobId: string) => void
  onSelectJob: (jobId: string) => void
}) {
  const d = result.diagnostics
  const [sub, setSub] = useState<'failure' | 'markers' | 'candidates' | 'confusions'>('failure')
  if (!d) {
    return (
      <div style={{ padding: 16, color: 'var(--fo-text-secondary)', fontSize: 12 }}>
        Diagnostics unavailable for this evaluation.
      </div>
    )
  }
  return (
    <div style={{ padding: 10, fontSize: 12 }} data-testid="job-matcher-diagnostics">
      <Segmented
        value={sub}
        onChange={setSub}
        options={[
          { value: 'failure', label: 'Failure Analysis' },
          { value: 'markers', label: 'Marker Performance' },
          { value: 'candidates', label: 'Candidate Analysis' },
          { value: 'confusions', label: 'Common Confusions' },
        ]}
      />
      {sub === 'failure' && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 650, marginBottom: 8 }}>
            Wrong matches: {d.wrongMatchCount.toLocaleString()}
          </div>
          {d.wrongByFailureCategory.map((row) => (
            <button
              key={row.category}
              type="button"
              onClick={() => onApplyFailureFilter(row.category)}
              style={{
                display: 'grid',
                gridTemplateColumns: '140px 1fr 64px',
                gap: 8,
                width: '100%',
                alignItems: 'center',
                border: 'none',
                background: 'transparent',
                padding: '4px 0',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ color: 'var(--fo-text-primary)' }}>{row.category.replace(/_/g, ' ')}</span>
              <span
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: 'var(--fo-border)',
                  overflow: 'hidden',
                }}
              >
                <span
                  style={{
                    display: 'block',
                    height: '100%',
                    width: `${Math.round(row.pct * 100)}%`,
                    background: 'var(--fo-btn-primary-bg)',
                  }}
                />
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--fo-text-primary)' }}>
                {row.count} · {(row.pct * 100).toFixed(1)}%
              </span>
            </button>
          ))}
          <div style={{ fontWeight: 650, margin: '14px 0 6px' }}>Project Identity errors</div>
          {d.wrongProjectIdentityByEvidence.map((row) => (
            <div
              key={row.family}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '3px 0',
                color: 'var(--fo-text-primary)',
              }}
            >
              <span>{row.family.replace(/_/g, ' ')}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{row.count}</span>
            </div>
          ))}
        </div>
      )}
      {sub === 'markers' && (
        <div style={{ marginTop: 12, overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>Marker</th>
                <th style={th}>Resolved</th>
                <th style={th}>Correct</th>
                <th style={th}>Wrong</th>
                <th style={th}>Precision</th>
              </tr>
            </thead>
            <tbody>
              {d.markerPerformance.map((row) => (
                <tr key={row.marker}>
                  <td style={td}>{markerLabel(row.marker)}</td>
                  <td style={td}>{row.resolved}</td>
                  <td style={td}>{row.correct}</td>
                  <td style={td}>{row.wrong}</td>
                  <td style={td}>
                    {row.precision == null ? '—' : `${(row.precision * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sub === 'candidates' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 650, marginBottom: 6 }}>Ground-truth survival</div>
            {(
              [
                ['Marker 1', d.groundTruthSurvival.afterMarker1],
                ['Marker 2', d.groundTruthSurvival.afterMarker2],
                ['Marker 3', d.groundTruthSurvival.afterMarker3],
              ] as const
            ).map(([label, s]) => (
              <div
                key={label}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}
              >
                <span>{label}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {(s.pct * 100).toFixed(1)}% · {s.count}/{s.applicable}
                </span>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontWeight: 650, marginBottom: 6 }}>First stage correct Job lost</div>
            {d.firstGroundTruthLoss.map((row) => (
              <div
                key={row.stage}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}
              >
                <span>{row.stage.replace(/_/g, ' ')}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{row.count}</span>
              </div>
            ))}
          </div>
          <div>
            <div style={{ fontWeight: 650, marginBottom: 6 }}>
              Wrong matches by candidate count (after resolving marker)
            </div>
            {d.candidateBucketsAfterResolving.map((row) => (
              <div
                key={row.bucket}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}
              >
                <span>{row.bucket}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{row.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {sub === 'confusions' && (
        <div style={{ marginTop: 12 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>Actual</th>
                <th style={th}>Predicted</th>
                <th style={th}>Count</th>
              </tr>
            </thead>
            <tbody>
              {d.commonConfusions.map((row) => (
                <tr
                  key={`${row.actualJobId}-${row.predictedJobId}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onApplyConfusion(row.actualJobId, row.predictedJobId)}
                >
                  <td style={td}>
                    {row.actualJobNumber ? `${row.actualJobNumber} — ` : ''}
                    {row.actualJobName}
                  </td>
                  <td style={td}>
                    {row.predictedJobNumber ? `${row.predictedJobNumber} — ` : ''}
                    {row.predictedJobName}
                  </td>
                  <td style={td}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontWeight: 650, margin: '14px 0 6px' }}>Jobs by wrong count</div>
          {d.jobDiagnostics.slice(0, 15).map((j) => (
            <button
              key={j.jobId}
              type="button"
              onClick={() => onSelectJob(j.jobId)}
              style={{
                display: 'flex',
                width: '100%',
                justifyContent: 'space-between',
                border: 'none',
                background: 'transparent',
                padding: '4px 0',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              <span>
                {j.jobNumber ? `${j.jobNumber} — ` : ''}
                {j.jobName}
              </span>
              <span style={{ color: 'var(--fo-text-secondary)' }}>
                wrong {j.wrong}/{j.evaluated}
                {j.primaryFailureCategory ? ` · ${j.primaryFailureCategory}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function EmailInspector({
  workspaceId,
  userId,
  row,
  compareRow,
  multiPolicyRow,
  groundTruthQuality,
  inspectorTab,
  setInspectorTab,
  onClose,
  correction,
  correctionBusy,
  onMarkCorrect,
  onUndoCorrect,
}: {
  workspaceId: string
  userId?: string
  row: JobMatcherEvalRow
  compareRow?: NonNullable<JobMatcherEvalResult['comparison']>['rows'][number] | null
  multiPolicyRow?: JobMatcherMultiPolicyCompareReport['rows'][number] | null
  groundTruthQuality: string
  inspectorTab: 'email' | 'match'
  setInspectorTab: (t: 'email' | 'match') => void
  onClose: () => void
  correction: JobMatcherEvalGroundTruthCorrection | null
  correctionBusy: boolean
  onMarkCorrect: (row: JobMatcherEvalRow) => void
  onUndoCorrect: (emailMessageId: string) => void
}) {
  const gtState = rowCorrectionState(row, correction)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState<
    Awaited<ReturnType<typeof api.getJobMatcherEvalEmail>>['email'] | null
  >(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setEmail(null)
    api
      .getJobMatcherEvalEmail(workspaceId, row.emailMessageId)
      .then((r) => {
        if (!cancelled) setEmail(r.email)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load email')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, row.emailMessageId])

  useEffect(() => {
    if (!userId || !email || !bodyScrollRef.current) return
    const key = sessionScrollKey({
      workspaceId,
      userId,
      surface: 'job-matcher-inspector',
      context: row.emailMessageId,
    })
    const top = getSessionScroll(key)
    if (top == null) return
    const el = bodyScrollRef.current
    requestAnimationFrame(() => {
      el.scrollTop = top
    })
  }, [workspaceId, userId, row.emailMessageId, email, inspectorTab])

  return (
    <aside
      data-testid="eval-email-inspector"
      style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <div
        style={{
          flexShrink: 0,
          padding: '6px 10px',
          borderBottom: '1px solid var(--fo-border)',
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <strong style={{ fontSize: 12 }}>Inspector</strong>
        <Segmented
          value={inspectorTab}
          onChange={setInspectorTab}
          options={[
            { value: 'email', label: 'Email' },
            { value: 'match', label: 'Match Analysis' },
          ]}
        />
        <OutcomePill outcome={row.outcome} />
        <button type="button" onClick={onClose} style={{ ...linkBtn, marginLeft: 'auto' }}>
          Close
        </button>
      </div>

      <div
        style={{
          flexShrink: 0,
          padding: '6px 10px',
          borderBottom: '1px solid var(--fo-border)',
          fontSize: 12,
          display: 'grid',
          gap: 2,
          background: 'var(--fo-bg-subtle)',
        }}
      >
        <div>
          <span style={{ color: 'var(--fo-text-secondary)' }}>Historical: </span>
          <strong>
            {row.trueJobNumber ? `${row.trueJobNumber} — ` : ''}
            {row.trueJobName}
          </strong>
          <span style={{ color: 'var(--fo-text-muted)' }}> · {row.jobAssignmentSource || '—'} · GT {groundTruthQuality}</span>
          {row.groundTruthCorrected && row.originalTrueJobId ? (
            <span
              data-testid="eval-gt-corrected-note"
              style={{ color: 'var(--fo-success)' }}
              title={`Original ground truth job id: ${row.originalTrueJobId}`}
            >
              {' '}
              · corrected from original ground truth
            </span>
          ) : null}
        </div>
        <div>
          <span style={{ color: 'var(--fo-text-secondary)' }}>Predicted: </span>
          <strong>
            {row.predictedJobName
              ? `${row.predictedJobNumber ? `${row.predictedJobNumber} — ` : ''}${row.predictedJobName}`
              : '—'}
          </strong>
          <span style={{ color: 'var(--fo-text-muted)' }}>
            {' '}
            · {row.decision}
            {row.resolvingMarker ? ` · ${row.resolvingMarker}` : ''}
          </span>
        </div>
        {gtState !== 'none' ? (
          <div data-testid="eval-inspector-ground-truth" style={{ marginTop: 2 }}>
            <GroundTruthActions
              row={row}
              state={gtState}
              busy={correctionBusy}
              onMarkCorrect={() => onMarkCorrect(row)}
              onUndo={() => onUndoCorrect(row.emailMessageId)}
            />
          </div>
        ) : null}
      </div>

      <div
        ref={bodyScrollRef}
        onScroll={(e) => {
          if (!userId) return
          saveSessionScroll(
            sessionScrollKey({
              workspaceId,
              userId,
              surface: 'job-matcher-inspector',
              context: row.emailMessageId,
            }),
            e.currentTarget.scrollTop
          )
        }}
        style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 10px', fontSize: 12 }}
      >
        {inspectorTab === 'email' && (
          <>
            {loading && <div style={{ color: 'var(--fo-text-secondary)' }}>Loading email…</div>}
            {error && (
              <div role="alert" style={{ color: 'var(--fo-danger)' }}>
                {error}
              </div>
            )}
            {email && (
              <>
                <MetaLine label="From" value={formatPerson(email.from)} />
                <MetaLine label="To" value={email.to.map(formatPerson).join(', ') || '—'} />
                {email.cc.length > 0 && (
                  <MetaLine label="Cc" value={email.cc.map(formatPerson).join(', ')} />
                )}
                <MetaLine label="Date" value={String(email.receivedAt || email.sentAt || '—')} />
                <MetaLine label="Subject" value={email.subject || '—'} />
                <div style={{ marginTop: 8, borderTop: '1px solid var(--fo-border-subtle)', paddingTop: 8 }}>
                  <SafeEmailBody bodyHtml={email.bodyHtml} bodyText={email.bodyText} />
                </div>
                {email.attachments.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontWeight: 650, marginBottom: 4 }}>Attachments</div>
                    <ul style={{ margin: 0, paddingLeft: 16 }}>
                      {email.attachments.map((a) => (
                        <li key={a.id}>
                          {a.filename} · {formatBytes(a.sizeBytes)}
                          {a.uploadStatus === 'UPLOADED' && (
                            <>
                              {' '}
                              <a
                                href={api.getStoredAttachmentDownloadUrl(workspaceId, a.id)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                download
                              </a>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {inspectorTab === 'match' && (
          <>
            {multiPolicyRow && (
              <div
                data-testid="eval-multi-policy-sides"
                style={{
                  marginBottom: 12,
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.min(multiPolicyRow.sides.length, 3)}, minmax(0, 1fr))`,
                  gap: 8,
                  fontSize: 11,
                }}
              >
                {multiPolicyRow.sides.map(({ policy, summary }) => {
                  const entry = getJobMatchPolicyRegistryEntry(policy)
                  return (
                    <div
                      key={policy}
                      style={{ border: '1px solid var(--fo-border)', borderRadius: 8, padding: 8 }}
                    >
                      <div style={{ fontWeight: 650, marginBottom: 4 }}>
                        {entry?.displayName ?? policy}
                        {entry?.productionDefault ? ' · prod' : ''}
                        {entry?.experimental ? ' · exp' : ''}
                      </div>
                      <div>{summary.outcome.replace(/_/g, ' ')}</div>
                      <div style={{ color: 'var(--fo-text-secondary)' }}>
                        {summary.predictedJobName || '—'}
                      </div>
                      <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4 }}>
                        {summary.identityDiagnostics?.reason ||
                          summary.resolvingMarker ||
                          '—'}
                      </div>
                    </div>
                  )
                })}
                <div
                  style={{
                    gridColumn: '1 / -1',
                    color: 'var(--fo-text-secondary)',
                    fontSize: 11,
                  }}
                >
                  Ground truth: {multiPolicyRow.trueJobName}
                  {multiPolicyRow.policiesDisagree
                    ? ' · policies disagree'
                    : ' · policies agree'}
                  {multiPolicyRow.groundTruthReviewFlag
                    ? ' · review (wrong present)'
                    : ''}
                </div>
              </div>
            )}
            {compareRow && !multiPolicyRow && (
              <div
                data-testid="eval-compare-sides"
                style={{
                  marginBottom: 12,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  fontSize: 11,
                }}
              >
                <div style={{ border: '1px solid var(--fo-border)', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontWeight: 650, marginBottom: 4 }}>Current (BASELINE)</div>
                  <div>{compareRow.baseline.outcome.replace(/_/g, ' ')}</div>
                  <div style={{ color: 'var(--fo-text-secondary)' }}>
                    {compareRow.baseline.predictedJobName || '—'}
                  </div>
                  <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4 }}>
                    {compareRow.baseline.identityDiagnostics?.reason ||
                      compareRow.baseline.resolvingMarker ||
                      '—'}
                  </div>
                </div>
                <div style={{ border: '1px solid var(--fo-border)', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontWeight: 650, marginBottom: 4 }}>Proposed V1</div>
                  <div>{compareRow.proposed.outcome.replace(/_/g, ' ')}</div>
                  <div style={{ color: 'var(--fo-text-secondary)' }}>
                    {compareRow.proposed.predictedJobName || '—'}
                  </div>
                  <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4 }}>
                    {compareRow.proposed.identityDiagnostics?.reason ||
                      compareRow.proposed.resolvingMarker ||
                      '—'}
                  </div>
                  <div style={{ marginTop: 6, fontWeight: 600 }}>
                    {compareRow.transition.replace(/_TO_/g, ' → ')}
                  </div>
                </div>
              </div>
            )}
            <div style={{ marginBottom: 10, display: 'grid', gap: 4 }}>
              <MetaLine label="Outcome" value={row.outcome.replace(/_/g, ' ')} />
              {row.diagnostics?.failureCategory && (
                <MetaLine
                  label="Failure"
                  value={`${row.diagnostics.failureCategory}${
                    row.diagnostics.failureSubcategory
                      ? ` · ${row.diagnostics.failureSubcategory}`
                      : ''
                  }`}
                />
              )}
              <MetaLine
                label="Resolved"
                value={
                  row.diagnostics?.resolvingMarker
                    ? markerLabel(row.diagnostics.resolvingMarker)
                    : row.resolvingMarker || '—'
                }
              />
              {row.diagnostics?.contributingMarkers?.length ? (
                <MetaLine
                  label="Contrib."
                  value={row.diagnostics.contributingMarkers.map(markerLabel).join(' · ')}
                />
              ) : null}
              {row.diagnostics?.firstGroundTruthLossStage && (
                <MetaLine
                  label="GT lost"
                  value={String(row.diagnostics.firstGroundTruthLossStage).replace(/_/g, ' ')}
                />
              )}
            </div>
            <MarkerStrip row={row} />
            {row.identityDiagnostics?.v25Diagnostics && (
              <V25IdentityInspector
                diagnostics={row.identityDiagnostics.v25Diagnostics}
              />
            )}
            {row.evidence.length > 0 && (
              <>
                <div style={{ fontWeight: 650, margin: '10px 0 4px' }}>Evidence</div>
                <ul style={{ margin: 0, paddingLeft: 16 }}>
                  {row.evidence.slice(0, 40).map((e, i) => (
                    <li key={i}>
                      {e.type}: {e.value}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

function V25IdentityInspector({
  diagnostics,
}: {
  diagnostics: JobMatcherV25Diagnostics
}) {
  const cell: CSSProperties = {
    padding: '3px 6px',
    borderBottom: '1px solid var(--fo-bg-nested)',
    textAlign: 'left',
    verticalAlign: 'top',
  }
  const head: CSSProperties = { ...cell, fontWeight: 650, color: 'var(--fo-text-secondary)' }
  const terms = diagnostics.termAnalyses.slice(0, 40)
  const selected = diagnostics.candidates.find((c) => c.status === 'SELECTED')
  const rejected = diagnostics.candidates.filter((c) => c.status === 'REJECTED')
  return (
    <div data-testid="eval-v25-inspector" style={{ marginTop: 12, fontSize: 11 }}>
      <div style={{ fontWeight: 650, marginBottom: 4 }}>
        V2.5 identity profiles · {diagnostics.reason.replace(/^V25_/, '')}
      </div>
      <div style={{ color: 'var(--fo-text-secondary)', marginBottom: 6 }}>
        {diagnostics.resolutionReason}
        {diagnostics.margin != null ? ` · margin ${diagnostics.margin.toFixed(2)}` : ''}
        {' · evidence scores, not probabilities'}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 4,
          marginBottom: 8,
          color: 'var(--fo-text-secondary)',
        }}
      >
        <span>Decision: {diagnostics.status ?? 'deferred to V2'}</span>
        <span>Winner score: {diagnostics.winnerScore?.toFixed(2) ?? '—'}</span>
        <span>Runner-up: {diagnostics.runnerUpScore?.toFixed(2) ?? '—'}</span>
        <span>Profiles: {diagnostics.profileSource}</span>
        <span>
          Version: {diagnostics.profileVersion} / {diagnostics.scoringRevision}
        </span>
        {diagnostics.fallbackProfileJobIds.length > 0 ? (
          <span>Fallback profiles: {diagnostics.fallbackProfileJobIds.length}</span>
        ) : null}
        {selected ? <span>Selected: {selected.jobLabel}</span> : null}
        {rejected.length > 0 ? (
          <span>Hard rejects: {rejected.length}</span>
        ) : null}
      </div>
      <div style={{ fontWeight: 650, margin: '6px 0 2px' }}>
        Candidate ranking (evidence scores)
      </div>
      {diagnostics.candidates.length === 0 ? (
        <div style={{ color: 'var(--fo-text-secondary)' }}>
          No V2.5 candidates recorded (historical eval may lack diagnostics).
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={head}>#</th>
              <th style={head}>Job</th>
              <th style={head}>Total</th>
              <th style={head}>Family</th>
              <th style={head}>Dist.</th>
              <th style={head}>Status</th>
              <th style={head}>Matched terms</th>
              <th style={head}>Reason</th>
            </tr>
          </thead>
          <tbody>
            {diagnostics.candidates.map((c, i) => (
              <tr key={c.jobId}>
                <td style={cell}>{i + 1}</td>
                <td style={cell}>{c.jobLabel}</td>
                <td style={cell}>{c.score.toFixed(2)}</td>
                <td style={cell}>{c.familyScore.toFixed(2)}</td>
                <td style={cell}>{c.distinguishingScore.toFixed(2)}</td>
                <td
                  style={{
                    ...cell,
                    color:
                      c.status === 'SELECTED'
                        ? 'var(--fo-success)'
                        : c.status === 'REJECTED'
                          ? 'var(--fo-danger)'
                          : 'var(--fo-text-primary)',
                  }}
                >
                  {c.status === 'SELECTED'
                    ? 'selected'
                    : c.status === 'REJECTED'
                      ? 'rejected (contradiction)'
                      : 'candidate'}
                </td>
                <td style={cell}>{c.matchedTerms.join(', ') || '—'}</td>
                <td style={cell}>{c.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div style={{ fontWeight: 650, margin: '8px 0 2px' }}>
        Word / phrase analysis
      </div>
      {terms.length === 0 ? (
        <div style={{ color: 'var(--fo-text-secondary)' }}>No profile terms matched.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={head}>Term</th>
              <th style={head}>Role</th>
              <th style={head}>Semantic</th>
              <th style={head}>Competitive</th>
              <th style={head}>Capability</th>
              <th style={head}>Source</th>
              <th style={head}>Score</th>
              <th style={head}>Match</th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t, i) => (
              <tr key={`${t.term}-${t.source}-${i}`} title={t.note}>
                <td style={cell}>
                  {t.term}
                  {t.usedForResolution ? ' ★' : ''}
                </td>
                <td style={cell}>{t.role.replace(/_/g, ' ').toLowerCase()}</td>
                <td style={cell}>{t.semanticImportance}</td>
                <td style={cell}>
                  {t.competitiveImportance} (DF {t.documentFrequency}
                  {t.scopedDocumentFrequency != null
                    ? ` / scoped ${t.scopedDocumentFrequency}`
                    : ''}
                  )
                </td>
                <td style={cell}>{t.capability}</td>
                <td style={cell}>{t.source}</td>
                <td style={cell}>{t.score.toFixed(2)}</td>
                <td style={cell}>
                  {t.matched
                    ? 'yes'
                    : t.negated
                      ? 'negated'
                      : t.incidental
                        ? 'incidental'
                        : 'no'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function MarkerStrip({ row }: { row: JobMatcherEvalRow }) {
  const markers = row.markerTrace.length
    ? row.markerTrace
    : [{ marker: '—', status: row.decision, candidateJobIds: [], candidateJobNames: [] }]
  const lostHere = row.diagnostics?.firstGroundTruthLossStage

  return (
    <div>
      <div style={{ fontWeight: 650, marginBottom: 8 }}>Marker progression</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'stretch' }}>
        {markers.map((t, i) => {
          const eliminated =
            lostHere === t.marker ||
            (lostHere === 'NAME' && t.marker === 'NAME') ||
            (lostHere === 'CONTACT' && t.marker === 'CONTACT') ||
            (lostHere === 'THREAD' && t.marker === 'THREAD')
          const gtInSet = t.candidateJobIds.includes(row.trueJobId)
          return (
          <div key={`${t.marker}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              style={{
                border: eliminated ? '1px solid var(--fo-danger-bg)' : '1px solid var(--fo-border)',
                borderRadius: 8,
                padding: '8px 10px',
                minWidth: 110,
                background: eliminated
                  ? 'var(--fo-danger-bg)'
                  : t.status === 'MATCH'
                    ? 'var(--fo-success-bg)'
                    : 'var(--fo-bg-subtle)',
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--fo-text-secondary)', letterSpacing: 0.3 }}>
                {t.marker}
              </div>
              <div style={{ fontWeight: 650, marginTop: 2 }}>{t.status}</div>
              <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4, fontSize: 11 }}>
                {t.candidateJobNames.slice(0, 2).join(', ') ||
                  (t.candidateJobIds.length ? `${t.candidateJobIds.length} candidates` : '—')}
              </div>
              <div style={{ fontSize: 10, marginTop: 4, color: eliminated ? 'var(--fo-danger)' : 'var(--fo-text-secondary)' }}>
                {eliminated
                  ? 'Ground truth eliminated here'
                  : gtInSet
                    ? 'GT still in candidates'
                    : 'GT not in candidates'}
              </div>
            </div>
            {i < markers.length - 1 && <span style={{ color: 'var(--fo-text-muted)' }}>→</span>}
          </div>
          )
        })}
        <div
          style={{
            border: '1px solid var(--fo-border)',
            borderRadius: 8,
            padding: '8px 10px',
            minWidth: 110,
            background: 'var(--fo-warning-bg)',
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--fo-text-secondary)' }}>FINAL</div>
          <div style={{ fontWeight: 650, marginTop: 2 }}>{row.decision}</div>
          <div style={{ color: 'var(--fo-text-secondary)', marginTop: 4, fontSize: 11 }}>
            {row.predictedJobName || '—'}
          </div>
        </div>
      </div>
    </div>
  )
}

function fmtJmps(score: number | null): string {
  return score == null ? 'N/A' : score.toFixed(2)
}

function fmtRate(v: number | null | undefined): string {
  if (v == null) return '—'
  return `${(v * 100).toFixed(2)}%`
}

/** Adapt legacy V2-family report into the dynamic multi-policy shape. */
function legacyV2FamilyAsMulti(
  family: JobMatcherV2FamilyCompareReport
): JobMatcherMultiPolicyCompareReport {
  return {
    policies: [...family.policies],
    baselinePolicy: 'CONTEXT_AWARE_V2',
    metricsByPolicy: {
      CONTEXT_AWARE_V2: family.v2Metrics,
      CONTEXT_AWARE_V2_1: family.v21Metrics,
      CONTEXT_AWARE_V2_2: family.v22Metrics,
    },
    performanceScores: {
      CONTEXT_AWARE_V2: family.performanceScores.v2,
      CONTEXT_AWARE_V2_1: family.performanceScores.v21,
      CONTEXT_AWARE_V2_2: family.performanceScores.v22,
    },
    runtimeMsByPolicy: {
      CONTEXT_AWARE_V2: family.runtimeMs.v2,
      CONTEXT_AWARE_V2_1: family.runtimeMs.v21,
      CONTEXT_AWARE_V2_2: family.runtimeMs.v22,
    },
    rows: family.rows.map((r) => ({
      emailMessageId: r.emailMessageId,
      subject: r.subject,
      trueJobId: r.trueJobId,
      trueJobName: r.trueJobName,
      groundTruthSource: r.groundTruthSource,
      sides: [
        { policy: 'CONTEXT_AWARE_V2', summary: r.v2 },
        { policy: 'CONTEXT_AWARE_V2_1', summary: r.v21 },
        { policy: 'CONTEXT_AWARE_V2_2', summary: r.v22 },
      ],
      policiesDisagree: r.policiesDisagree,
      groundTruthReviewFlag: r.groundTruthReviewFlag,
    })),
  }
}

function MultiPolicyComparisonPanel({
  comparison,
  metricsByPolicy,
  baselinePolicy,
  onBaselinePolicyChange,
  comparable,
  notComparableReason,
}: {
  comparison: JobMatcherMultiPolicyCompareReport
  metricsByPolicy: Partial<
    Record<JobMatcherIdentityPolicy, EvalOutcomeMetricsLite | null | undefined>
  >
  baselinePolicy: JobMatcherIdentityPolicy | null
  onBaselinePolicyChange: (p: JobMatcherIdentityPolicy) => void
  comparable: boolean
  notComparableReason: string | null
}) {
  const baseline = baselinePolicy ?? comparison.baselinePolicy
  const cols = comparison.policies.map((policy) => {
    const entry = getJobMatchPolicyRegistryEntry(policy)
    const metrics = metricsByPolicy[policy] ?? comparison.metricsByPolicy[policy]
    const score =
      metrics != null
        ? computeJobMatcherPerformanceScore(metrics).score
        : (comparison.performanceScores[policy] ?? null)
    return {
      policy,
      label:
        entry?.displayName.split('—')[0]?.trim() ??
        policy.replace('CONTEXT_AWARE_', ''),
      prod: entry?.productionDefault ?? false,
      exp: entry?.experimental ?? false,
      metrics,
      score,
      isBaseline: policy === baseline,
    }
  })

  type CmpRow = {
    label: string
    emphasize?: boolean
    key: MetricDeltaKey | 'evaluated'
    kind?: MetricDeltaKind
    direction?: MetricDeltaDirection
    primary: Array<string | number>
  }

  const metricRows: CmpRow[] = [
    {
      label: 'Performance Score',
      key: 'jmps',
      kind: 'jmps',
      direction: 'higherBetter',
      primary: cols.map((c) => fmtJmps(c.score)),
      emphasize: true,
    },
    {
      label: 'Evaluated',
      key: 'evaluated',
      primary: cols.map((c) => c.metrics?.totalEvaluated ?? 'Not evaluated'),
    },
    {
      label: 'Correct',
      key: 'correctMatches',
      kind: 'count',
      direction: 'higherBetter',
      primary: cols.map((c) => c.metrics?.correctMatches ?? '—'),
    },
    {
      label: 'Wrong',
      key: 'wrongMatches',
      kind: 'count',
      direction: 'lowerBetter',
      primary: cols.map((c) => c.metrics?.wrongMatches ?? '—'),
    },
    {
      label: 'Ambiguous',
      key: 'ambiguous',
      kind: 'count',
      direction: 'lowerBetter',
      primary: cols.map((c) => c.metrics?.ambiguous ?? '—'),
    },
    {
      label: 'Conflict',
      key: 'conflict',
      kind: 'count',
      direction: 'lowerBetter',
      primary: cols.map((c) => c.metrics?.conflict ?? '—'),
    },
    {
      label: 'No Match',
      key: 'noMatch',
      kind: 'count',
      direction: 'lowerBetter',
      primary: cols.map((c) => c.metrics?.noMatch ?? '—'),
    },
    {
      label: 'Precision',
      key: 'precision',
      kind: 'rate',
      direction: 'higherBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.precision)),
    },
    {
      label: 'Coverage',
      key: 'correctCoverage',
      kind: 'rate',
      direction: 'higherBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.correctCoverage)),
    },
    {
      label: 'Wrong rate',
      key: 'wrongMatchRate',
      kind: 'rate',
      direction: 'lowerBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.wrongMatchRate)),
    },
    {
      label: 'Ambiguity rate',
      key: 'ambiguityRate',
      kind: 'rate',
      direction: 'lowerBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.ambiguityRate)),
    },
    {
      label: 'Conflict rate',
      key: 'conflictRate',
      kind: 'rate',
      direction: 'lowerBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.conflictRate)),
    },
    {
      label: 'No-match rate',
      key: 'noMatchRate',
      kind: 'rate',
      direction: 'lowerBetter',
      primary: cols.map((c) => fmtRate(c.metrics?.noMatchRate)),
    },
  ]

  const heading = cols.map((c) => c.label).join(' vs ')
  const baselineMetrics = metricsByPolicy[baseline] ?? null

  return (
    <div
      data-testid="job-matcher-multi-policy-comparison"
      style={{
        border: '1px solid var(--fo-border)',
        borderRadius: 8,
        padding: '10px 12px',
        background: 'var(--fo-bg-subtle)',
        fontSize: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <div style={{ fontWeight: 650 }}>Matcher Comparison — {heading}</div>
        <label
          data-testid="job-matcher-delta-baseline-select"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            marginLeft: 'auto',
            fontSize: 11,
            color: 'var(--fo-text-primary)',
            fontWeight: 500,
          }}
        >
          Delta baseline
          <select
            value={baseline}
            onChange={(e) =>
              onBaselinePolicyChange(e.target.value as JobMatcherIdentityPolicy)
            }
            style={{ ...selectStyle, padding: '3px 6px', fontSize: 11 }}
          >
            {comparison.policies.map((p) => {
              const entry = getJobMatchPolicyRegistryEntry(p)
              const short = policyTabShortLabel(p, entry?.displayName)
              return (
                <option key={p} value={p}>
                  {short}
                  {p === getProductionJobMatchIdentityPolicy() ? ' (prod)' : ''}
                </option>
              )
            })}
          </select>
        </label>
      </div>
      {!comparable && notComparableReason ? (
        <div
          data-testid="job-matcher-deltas-not-comparable"
          role="status"
          style={{
            marginBottom: 8,
            padding: '6px 8px',
            borderRadius: 6,
            background: 'var(--fo-warning-bg)',
            border: '1px solid var(--fo-warning-bg)',
            color: 'var(--fo-warning)',
            fontSize: 11,
          }}
        >
          {notComparableReason}
        </div>
      ) : null}
      <div style={{ overflowX: 'auto', marginBottom: 8 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 420 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--fo-text-secondary)' }}>
              <th style={cmpTh}>Metric</th>
              {cols.map((c) => (
                <th key={c.policy} style={{ ...cmpTh, textAlign: 'right' }}>
                  {c.label}
                  {c.prod ? ' (prod)' : c.exp ? ' (exp)' : ''}
                  {c.isBaseline ? ' · baseline' : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metricRows.map((row) => (
              <tr key={row.label}>
                <td
                  style={{
                    ...cmpTd,
                    fontWeight: row.emphasize ? 650 : 400,
                  }}
                  title={
                    row.label === 'Performance Score' ? JMPS_TOOLTIP : undefined
                  }
                >
                  {row.label}
                </td>
                {row.primary.map((v, i) => {
                  const col = cols[i]!
                  const delta =
                    comparable &&
                    row.key !== 'evaluated' &&
                    row.kind &&
                    row.direction
                      ? computeMetricDelta({
                          key: row.key,
                          kind: row.kind,
                          direction: row.direction,
                          baseline: baselineMetrics,
                          comparison: col.metrics,
                          isBaseline: col.isBaseline,
                        })
                      : null
                  return (
                    <td
                      key={`${row.label}-${col.policy}`}
                      style={{
                        ...cmpTd,
                        textAlign: 'right',
                        fontWeight: row.emphasize ? 700 : 400,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <div>
                        {typeof v === 'number' ? v.toLocaleString() : v}
                      </div>
                      {delta ? (
                        <div
                          data-testid={`job-matcher-delta-${row.key}-${col.policy}`}
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            color: deltaToneColor(delta.tone),
                            marginTop: 2,
                          }}
                        >
                          <span aria-hidden="true">
                            {deltaArrow(delta.tone, delta.delta)}{' '}
                          </span>
                          {delta.display}
                        </div>
                      ) : null}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ color: 'var(--fo-text-secondary)', fontSize: 11 }}>
        Same dataset / ground truth / eligibility for every selected policy.
        Delta baseline: {baseline}. Percentage deltas are percentage points
        (pp); JMPS deltas are score points. Performance Score is a weighted
        operator metric (not precision).
      </div>
    </div>
  )
}

function ComparisonPanel({
  comparison,
  transitionFilter,
  onTransitionFilter,
}: {
  comparison: NonNullable<JobMatcherEvalResult['comparison']>
  transitionFilter: JobMatcherTransitionCategory | 'ALL'
  onTransitionFilter: (next: JobMatcherTransitionCategory | 'ALL') => void
}) {
  const d = comparison.metricsDelta
  const fmtPct = (v: number | null) =>
    v == null ? '—' : `${(v * 100).toFixed(2)}%`
  const fmtDelta = (v: number | null, pct = false) => {
    if (v == null) return '—'
    const sign = v > 0 ? '+' : ''
    return pct ? `${sign}${(v * 100).toFixed(2)}pp` : `${sign}${v}`
  }
  const transitionEntries = (
    Object.entries(comparison.transitions) as Array<[JobMatcherTransitionCategory, number]>
  ).filter(([, n]) => n > 0)
  const diag = comparison.diagnostics
  const decisionEntries = diag
    ? Object.entries(diag.decisionTransitions)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
    : []
  const reasonEntries = diag
    ? Object.entries(diag.changeReasonCounts)
        .filter(([k, n]) => n > 0 && k !== 'UNCHANGED')
        .sort((a, b) => b[1] - a[1])
    : []

  return (
    <div
      data-testid="job-matcher-comparison"
      style={{
        border: '1px solid var(--fo-border)',
        borderRadius: 8,
        padding: '10px 12px',
        background: 'var(--fo-bg-subtle)',
        fontSize: 12,
      }}
    >
      <div style={{ fontWeight: 650, marginBottom: 8 }}>
        Matcher comparison ({comparison.baselinePolicy} → {comparison.proposedPolicy})
      </div>
      <div style={{ overflowX: 'auto', marginBottom: 10 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 420 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--fo-text-secondary)' }}>
              <th style={cmpTh}>Metric</th>
              <th style={{ ...cmpTh, textAlign: 'right' }}>{comparison.baselinePolicy}</th>
              <th style={{ ...cmpTh, textAlign: 'right' }}>{comparison.proposedPolicy}</th>
              <th style={{ ...cmpTh, textAlign: 'right' }}>Change</th>
            </tr>
          </thead>
          <tbody>
            <CmpRow label="Correct" a={d.correct.baseline} b={d.correct.proposed} delta={d.correct.delta} />
            <CmpRow label="Wrong" a={d.wrong.baseline} b={d.wrong.proposed} delta={d.wrong.delta} />
            <CmpRow
              label="Precision"
              a={fmtPct(d.precision.baseline)}
              b={fmtPct(d.precision.proposed)}
              delta={fmtDelta(d.precision.delta, true)}
            />
            <CmpRow
              label="Coverage"
              a={fmtPct(d.correctCoverage.baseline)}
              b={fmtPct(d.correctCoverage.proposed)}
              delta={fmtDelta(d.correctCoverage.delta, true)}
            />
            <CmpRow label="Ambiguous" a={d.ambiguous.baseline} b={d.ambiguous.proposed} delta={d.ambiguous.delta} />
            <CmpRow label="Conflict" a={d.conflict.baseline} b={d.conflict.proposed} delta={d.conflict.delta} />
            <CmpRow label="No Match" a={d.noMatch.baseline} b={d.noMatch.proposed} delta={d.noMatch.delta} />
          </tbody>
        </table>
      </div>
      <div style={{ fontWeight: 650, marginBottom: 6 }}>Decision transitions</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        <button
          type="button"
          onClick={() => onTransitionFilter('ALL')}
          style={{
            ...chipBtn,
            background: transitionFilter === 'ALL' ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
            color: transitionFilter === 'ALL' ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
          }}
        >
          All
        </button>
        {transitionEntries.map(([key, n]) => (
          <button
            key={key}
            type="button"
            onClick={() => onTransitionFilter(key)}
            style={{
              ...chipBtn,
              background: transitionFilter === key ? 'var(--fo-text-primary)' : 'var(--fo-text-on-solid)',
              color: transitionFilter === key ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
            }}
          >
            {key.replace(/_TO_/g, ' → ')} ({n})
          </button>
        ))}
      </div>
      <div style={{ color: 'var(--fo-text-secondary)', fontSize: 11 }}>
        Safety regressions: CORRECT→WRONG {comparison.safetyRegressions.correctToWrong},
        UNRESOLVED→WRONG {comparison.safetyRegressions.unresolvedToWrong}. Coverage loss
        CORRECT→UNRESOLVED {comparison.coverageLoss.correctToUnresolved}.
        {comparison.runtimeMs.overheadRatio != null && (
          <>
            {' '}
            Runtime overhead ×{comparison.runtimeMs.overheadRatio.toFixed(2)}.
          </>
        )}
      </div>

      {diag && (
        <div
          data-testid="job-matcher-policy-diagnostics"
          style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontWeight: 650 }}>Policy diagnostics</div>
          {diag.integrityError ? (
            <div
              data-testid="job-matcher-transition-integrity-error"
              style={{
                fontSize: 12,
                color: 'var(--fo-danger)',
                background: 'var(--fo-danger-bg)',
                border: '1px solid var(--fo-danger-bg)',
                borderRadius: 6,
                padding: '8px 10px',
              }}
            >
              {diag.integrityError}
            </div>
          ) : null}
          <div style={{ fontSize: 12, color: 'var(--fo-text-primary)' }}>
            Newly wrong total {diag.newlyWrong.totalNewlyWrong} = CORRECT→WRONG{' '}
            {diag.newlyWrong.correctToWrong} + unresolved→WRONG{' '}
            {diag.newlyWrong.unresolvedToWrong} + WRONG→WRONG different Job{' '}
            {diag.newlyWrong.wrongDifferentJob}. Safety regressions use the same
            CORRECT→WRONG / unresolved→WRONG counts (not the total). Wrong→Correct
            recovered: {diag.newlyWrong.wrongToCorrect}. Coverage-loss /
            conflict regressions are listed separately in the decision matrix
            (e.g. CORRECT→CONFLICT). Regressions:{' '}
            {diag.regressionEmailIds.length}. Improvements:{' '}
            {diag.improvementEmailIds.length}.
          </div>
          {decisionEntries.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 4 }}>
                Granular decision matrix (non-zero)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {decisionEntries.map(([key, n]) => (
                  <span
                    key={key}
                    style={{
                      ...chipBtn,
                      fontSize: 11,
                      cursor: 'default',
                    }}
                  >
                    {key.replace(/_TO_/g, ' → ')} ({n})
                  </span>
                ))}
              </div>
            </div>
          )}
          {reasonEntries.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 4 }}>
                Change attribution
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {reasonEntries.map(([key, n]) => (
                  <span key={key} style={{ ...chipBtn, fontSize: 11, cursor: 'default' }}>
                    {key} ({n})
                  </span>
                ))}
              </div>
            </div>
          )}
          {Object.keys(diag.wrongFailureCategories).length > 0 && (
            <div style={{ fontSize: 12 }}>
              Wrong failure categories:{' '}
              {Object.entries(diag.wrongFailureCategories)
                .filter(([, n]) => n > 0)
                .map(([k, n]) => `${k} ${n}`)
                .join(' · ') || '—'}
            </div>
          )}
          {Object.keys(diag.unresolvedRecoverability).length > 0 && (
            <div style={{ fontSize: 12 }}>
              Baseline unresolved recoverability:{' '}
              {Object.entries(diag.unresolvedRecoverability)
                .filter(([, n]) => n > 0)
                .map(([k, n]) => `${k} ${n}`)
                .join(' · ') || '—'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function CmpRow({
  label,
  a,
  b,
  delta,
}: {
  label: string
  a: string | number
  b: string | number
  delta: string | number
}) {
  return (
    <tr>
      <td style={cmpTd}>{label}</td>
      <td style={{ ...cmpTd, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{a}</td>
      <td style={{ ...cmpTd, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{b}</td>
      <td style={{ ...cmpTd, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{delta}</td>
    </tr>
  )
}

const cmpTh: CSSProperties = {
  padding: '4px 8px',
  borderBottom: '1px solid var(--fo-border)',
  fontWeight: 600,
  fontSize: 11,
}
const cmpTd: CSSProperties = {
  padding: '4px 8px',
  borderBottom: '1px solid var(--fo-bg-nested)',
}

function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'grid', gap: 2, fontSize: 11, color: 'var(--fo-text-secondary)' }}>
      <span>{label}</span>
      {children}
    </label>
  )
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; label: string }>
}) {
  return (
    <div style={{ display: 'inline-flex', border: '1px solid var(--fo-border-strong)', borderRadius: 6, overflow: 'hidden' }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          style={{
            padding: '3px 8px',
            fontSize: 11,
            border: 'none',
            cursor: 'pointer',
            background: value === o.value ? 'var(--fo-btn-primary-bg)' : 'var(--fo-text-on-solid)',
            color: value === o.value ? 'var(--fo-text-on-solid)' : 'var(--fo-text-primary)',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function OutcomePill({ outcome }: { outcome: string }) {
  const colors: Record<string, [string, string]> = {
    CORRECT_MATCH: ['var(--fo-success-bg)', 'var(--fo-success)'],
    WRONG_MATCH: ['var(--fo-danger-bg)', 'var(--fo-danger)'],
    AMBIGUOUS: ['var(--fo-warning-bg)', 'var(--fo-warning)'],
    CONFLICT: ['var(--fo-accent-soft)', 'var(--fo-accent)'],
    NO_MATCH: ['var(--fo-bg-muted)', 'var(--fo-text-secondary)'],
  }
  const [bg, fg] = colors[outcome] ?? ['var(--fo-bg-muted)', 'var(--fo-text-primary)']
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '1px 6px',
        borderRadius: 4,
        fontSize: 10,
        fontWeight: 700,
        background: bg,
        color: fg,
      }}
    >
      {outcome.replace(/_/g, ' ')}
    </span>
  )
}

function parseGroundTruthLabel(raw: string): { included: string; excluded: string | null } {
  const text = raw.trim()
  if (!text) return { included: '', excluded: null }
  const excl = text.match(/JOB_NUMBER_MATCH\s+excluded/i)
  const included = text
    .replace(/\(.*?\)/g, '')
    .replace(/;?\s*JOB_NUMBER_MATCH\s+excluded/i, '')
    .replace(/\bauthoritative\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    included: included || text,
    excluded: excl ? 'JOB_NUMBER_MATCH' : null,
  }
}

function SummaryStat({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ minWidth: 100 }}>
      <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>{label}</div>
      <div
        style={{
          fontSize: 16,
          fontWeight: 700,
          color: 'var(--fo-text-primary)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value.toLocaleString()}
      </div>
    </div>
  )
}

/** Original bordered white metric cards — preferred evaluation scan style. */
function Metric({
  label,
  value,
  tone,
  strong,
  title,
  bar,
  delta,
}: {
  label: string
  value: string | number
  tone?: 'positive' | 'negative' | 'warning'
  strong?: boolean
  title?: string
  /** Optional 0–100 visual bar (clamped display only). */
  bar?: number | null
  delta?: ReturnType<typeof computeMetricDelta> | null
}) {
  const valueColor =
    tone === 'positive'
      ? 'var(--fo-success)'
      : tone === 'negative'
        ? 'var(--fo-danger)'
        : tone === 'warning'
          ? 'var(--fo-warning)'
          : 'var(--fo-text-primary)'
  return (
    <div
      title={title}
      style={{
        border: '1px solid var(--fo-border)',
        borderRadius: 8,
        padding: '10px 12px',
        background: 'var(--fo-bg-card)',
        minHeight: 58,
      }}
    >
      <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>{label}</div>
      <div
        style={{
          fontSize: 16,
          fontWeight: strong ? 750 : 700,
          color: valueColor,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
      {delta ? (
        <div
          data-testid={`job-matcher-metric-delta-${label}`}
          style={{
            marginTop: 2,
            fontSize: 10,
            fontWeight: 650,
            color: deltaToneColor(delta.tone),
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span aria-hidden="true">{deltaArrow(delta.tone, delta.delta)} </span>
          {delta.display}
        </div>
      ) : null}
      {bar != null ? (
        <div
          style={{
            marginTop: 6,
            height: 4,
            borderRadius: 2,
            background: 'var(--fo-border)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${bar}%`,
              height: '100%',
              background: 'var(--fo-success)',
            }}
          />
        </div>
      ) : null}
    </div>
  )
}

function MetaLine({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: 6, marginBottom: 2 }}>
      <span style={{ color: 'var(--fo-text-secondary)' }}>{label}</span>
      <span style={{ color: 'var(--fo-text-primary)', wordBreak: 'break-word' }}>{value}</span>
    </div>
  )
}

function formatPerson(p: { name: string | null; email: string }): string {
  return p.name ? `${p.name} <${p.email}>` : p.email
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

const selectStyle: CSSProperties = {
  padding: '5px 8px',
  border: '1px solid var(--fo-border-strong)',
  borderRadius: 6,
  fontSize: 12,
  background: 'var(--fo-bg-card)',
  color: 'var(--fo-text-primary)',
  minWidth: 120,
}
const inputStyle: CSSProperties = {
  width: '100%',
  padding: '6px 8px',
  border: '1px solid var(--fo-border-strong)',
  borderRadius: 6,
  fontSize: 12,
}
const chipBtn: CSSProperties = {
  padding: '2px 8px',
  border: '1px solid var(--fo-border-strong)',
  borderRadius: 5,
  fontSize: 11,
  cursor: 'pointer',
}
const exportItemBtn: CSSProperties = {
  display: 'block',
  width: '100%',
  textAlign: 'left',
  border: 'none',
  background: 'transparent',
  padding: '8px 10px',
  fontSize: 12,
  cursor: 'pointer',
  color: 'var(--fo-text-primary)',
}
const primaryBtn: CSSProperties = {
  padding: '6px 12px',
  border: '1px solid var(--fo-btn-primary-bg)',
  borderRadius: 6,
  background: 'var(--fo-btn-primary-bg)',
  color: 'var(--fo-text-on-solid)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
}
const linkBtn: CSSProperties = {
  border: 'none',
  background: 'none',
  color: 'var(--fo-info)',
  cursor: 'pointer',
  fontSize: 12,
  padding: 0,
}
const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 12,
}
const th: CSSProperties = {
  textAlign: 'left',
  padding: '5px 8px',
  background: 'var(--fo-bg-subtle)',
  borderBottom: '1px solid var(--fo-border)',
  position: 'sticky',
  top: 0,
  zIndex: 1,
}
const td: CSSProperties = {
  padding: '5px 8px',
  borderBottom: '1px solid var(--fo-bg-nested)',
  verticalAlign: 'top',
}
