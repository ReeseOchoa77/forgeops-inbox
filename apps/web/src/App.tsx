import { useEffect, useState, useCallback, useRef } from 'react'
import { api, type SessionResponse, type ConnectionSummary, type JobSummary } from './api'
import {
  ComposeEditor,
  type ComposeDraftSavePayload,
  type ComposeExistingAttachment,
  type ComposeSendPayload,
} from './components/ComposeEditor'
import {
  clearComposeSession,
  composeSessionHasMeaningfulContent,
  loadComposeSession,
  type ComposeSessionState,
} from './compose-session'
import { useBreakpoint } from './hooks/useBreakpoint'
import { uiPx } from './ui-scale'

const API_ORIGIN = import.meta.env.VITE_API_URL ?? ''
const googleSignInUrl = `${API_ORIGIN}/api/v1/auth/google/start?redirect=true`
const microsoftSignInUrl = `${API_ORIGIN}/api/v1/auth/microsoft/start?redirect=true`
import { MessagesView } from './views/MessagesView'
import { MessageDetailView } from './views/MessageDetailView'
import { ReviewQueueView } from './views/ReviewQueueView'
import { SettingsView } from './views/SettingsView'
import { PlatformAdminView } from './views/PlatformAdminView'
import { WorkerJobsView } from './views/WorkerJobsView'
import { TasksView } from './views/TasksView'
import { DashboardView } from './views/DashboardView'
import { WorkspaceView } from './views/WorkspaceView'
import { EmailAnalysisView } from './views/EmailAnalysisView'
import { ReferenceDataView, isReferenceDataTab, type ReferenceDataTab } from './views/ReferenceDataView'
import { IntelligenceView } from './views/IntelligenceView'
import { AiControlCenterView } from './views/AiControlCenterView'
import { JobsView } from './views/JobsView'
import { BiddingView } from './views/BiddingView'
import { JobDetailView } from './views/JobDetailView'
import { CalendarView } from './views/CalendarView'
import {
  ALL_MAILBOXES_CONNECTION_ID,
  isAllMailboxesConnectionId,
  pickDefaultInboxConnectionId,
} from './mailbox-selection'
import { prefetchInboxList } from './inbox-list-cache'
import { shouldShowDevelopmentIndicator } from './app-env'
import { canAccessPlatformOperatorNav } from './system-nav-access'
import {
  clearJobMatcherEvalSessionsForWorkspace,
  clearSessionScrollForWorkspace,
  isRestorablePage,
  loadNavState,
  persistNavState,
  type RestorablePage,
} from './workspace-state'
import { ThemeProvider } from './theme'
import { AttachmentClipboardIndicator } from './components/AttachmentClipboardPanel'

const SHOW_DEV_INDICATOR = shouldShowDevelopmentIndicator(import.meta.env)

type Page = 'dashboard' | 'inbox' | 'message-detail' | 'review' | 'email-analysis' | 'tasks' | 'calendar' | 'bidding' | 'jobs' | 'job-detail' | 'outlook-folders' | 'documents' | 'reference' | 'intelligence' | 'ai-control' | 'team-access' | 'workspace' | 'settings' | 'admin' | 'worker-jobs'

type UserRole = 'OWNER' | 'ADMIN' | 'MANAGER' | 'MEMBER' | 'VIEWER'

const NAV_ITEMS: Array<{ page: Page; label: string; icon: string; section?: string; adminOnly?: boolean; minRole?: UserRole }> = [
  { page: 'inbox', label: 'Inbox', icon: '\u2709' },
  { page: 'tasks', label: 'Tasks', icon: '\u2611' },
  { page: 'calendar', label: 'Calendar', icon: '\uD83D\uDCC5' },
  { page: 'bidding', label: 'Active Bids', icon: '\uD83D\uDCCB' },
  { page: 'jobs', label: 'Jobs', icon: '\uD83D\uDD28' },
  { page: 'dashboard', label: 'Dashboard', icon: '\uD83D\uDCCA', section: 'Manage' },
  { page: 'reference', label: 'Company Data', icon: '\uD83D\uDCDA', section: 'Manage' },
  { page: 'intelligence', label: 'Intelligence', icon: '\uD83E\uDDE0', section: 'Manage', minRole: 'ADMIN' },
  { page: 'workspace', label: 'Workspace', icon: '\uD83C\uDFE2' },
  { page: 'ai-control', label: 'AI Control Center', icon: '\u26A1', section: 'System', minRole: 'ADMIN' },
  { page: 'review', label: 'Email Classification', icon: '\u2696', section: 'System', minRole: 'ADMIN' },
  { page: 'email-analysis', label: 'Email Analysis', icon: '\uD83D\uDCC2', section: 'System', minRole: 'MEMBER' },
  { page: 'worker-jobs', label: 'Worker Jobs', icon: '\u2699', section: 'System', adminOnly: true },
  { page: 'admin', label: 'Platform Admin', icon: '\uD83D\uDD27', section: 'System', adminOnly: true },
]

const PAGE_TITLES: Record<Page, string> = {
  dashboard: 'Dashboard',
  inbox: 'Inbox',
  'message-detail': 'Message',
  review: 'Email Classification',
  'email-analysis': 'Email Analysis',
  tasks: 'Tasks',
  calendar: 'Calendar',
  bidding: 'Active Bids',
  jobs: 'Jobs',
  'job-detail': 'Job Detail',
  'outlook-folders': 'Email Analysis',
  documents: 'Documents',
  reference: 'Company Data',
  intelligence: 'Intelligence',
  'ai-control': 'AI Control Center',
  'team-access': 'Team Access',
  workspace: 'Workspace',
  settings: 'Settings',
  admin: 'Platform Admin',
  'worker-jobs': 'Worker Jobs',
}

const ROLE_HIERARCHY: Record<UserRole, number> = { VIEWER: 0, MEMBER: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 }

function hasMinRole(current: UserRole, required: UserRole): boolean {
  return ROLE_HIERARCHY[current] >= ROLE_HIERARCHY[required]
}

const SIDEBAR_COLLAPSED_KEY = 'forgeops_sidebar_collapsed'

export default function App() {
  const bp = useBreakpoint()
  const [session, setSession] = useState<SessionResponse | null>(null)
  const [connections, setConnections] = useState<ConnectionSummary[]>([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [connectionId, setConnectionId] = useState('')
  const [messageConnectionId, setMessageConnectionId] = useState('')
  const [pinningMailbox, setPinningMailbox] = useState(false)
  const [page, setPage] = useState<Page>('inbox')
  const [connectionsReady, setConnectionsReady] = useState(false)
  const [selectedMessageId, setSelectedMessageId] = useState('')
  const [error, setError] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)
  const [connectionNotice, setConnectionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [showCompose, setShowCompose] = useState(false)
  const [composeMinimized, setComposeMinimized] = useState(false)
  const [composeExpanded, setComposeExpanded] = useState(false)
  const [composeSending, setComposeSending] = useState(false)
  const [composeSavingDraft, setComposeSavingDraft] = useState(false)
  const [composeError, setComposeError] = useState<string | null>(null)
  const [composeDraftError, setComposeDraftError] = useState<string | null>(null)
  const [composeBootstrap, setComposeBootstrap] = useState<Partial<ComposeSessionState> | null>(null)
  const [composeDraftAttachments, setComposeDraftAttachments] = useState<ComposeExistingAttachment[]>([])
  const [composeEditorKey, setComposeEditorKey] = useState(0)
  const [composeNotice, setComposeNotice] = useState<string | null>(null)
  const [draftsRefreshKey, setDraftsRefreshKey] = useState(0)
  const [sendableMailboxes, setSendableMailboxes] = useState<Array<{
    id: string
    email: string
    displayName: string | null
    provider: string
  }>>([])
  const [sendableLoading, setSendableLoading] = useState(false)
  const [selectedJobId, setSelectedJobId] = useState('')
  const [jobOrigin, setJobOrigin] = useState<'jobs' | 'bidding'>('jobs')
  const [selectedJobSummary, setSelectedJobSummary] = useState<JobSummary | null>(null)
  const [messageBackPage, setMessageBackPage] = useState<Page>('inbox')
  const [workspaceTabHint, setWorkspaceTabHint] = useState<'mailboxes' | 'team'>('mailboxes')
  const [emailAnalysisModeHint, setEmailAnalysisModeHint] = useState<'project' | 'bidding'>('project')
  const [referenceTabHint, setReferenceTabHint] = useState<ReferenceDataTab>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('refTab')
      if (isReferenceDataTab(fromUrl)) return fromUrl
    } catch { /* ignore */ }
    return 'customers'
  })
  const [biddingSelectedIdHint, setBiddingSelectedIdHint] = useState<string | null>(null)
  const [intelligenceId, setIntelligenceId] = useState<string | null>(null)
  const skipNavRestoreRef = useRef(false)
  const navRestoredRef = useRef(false)

  // Legacy Team Access top-level page → Workspace → Team Access tab
  useEffect(() => {
    if (page !== 'team-access') return
    setWorkspaceTabHint('team')
    setPage('workspace')
  }, [page])

  // Legacy Job Discovery / Workspace Email Analysis → Systems → Email Analysis
  useEffect(() => {
    if (page !== 'outlook-folders') return
    setEmailAnalysisModeHint('project')
    setPage('email-analysis')
  }, [page])

  // Legacy Documents top-level page → Company Data → Documents tab
  useEffect(() => {
    if (page !== 'documents') return
    setReferenceTabHint('documents')
    setPage('reference')
  }, [page])

  useEffect(() => {
    if (page !== 'bidding') setBiddingSelectedIdHint(null)
  }, [page])

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true' } catch { return false }
  })
  const [drawerOpen, setDrawerOpen] = useState(false)

  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed)) } catch { /* */ }
  }, [sidebarCollapsed])

  // Close drawer on breakpoint change away from phone
  useEffect(() => {
    if (bp !== 'phone') setDrawerOpen(false)
  }, [bp])

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = 'hidden'
      // Focus the drawer
      setTimeout(() => drawerRef.current?.focus(), 50)
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [drawerOpen])

  // Escape key closes drawer
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false)
        menuBtnRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)

    if (params.get('access') === 'denied') {
      setAccessDenied(true)
      window.history.replaceState({}, '', window.location.pathname)
      return
    }

    if (params.get('connected')) {
      skipNavRestoreRef.current = true
      setConnectionNotice({
        type: 'success',
        message: 'Mailbox authorized and connected. Configure listening from Monitored Mailboxes when ready.',
      })
      setWorkspaceTabHint('mailboxes')
      setPage('workspace')
      window.history.replaceState({}, '', window.location.pathname)
      // Do not auto-trigger inbox sync here. Canonical sync is POST .../sync and
      // requires native listening ON; OAuth reconnect intentionally leaves listening off.
    }

    if (params.get('connection_error')) {
      skipNavRestoreRef.current = true
      setConnectionNotice({ type: 'error', message: decodeURIComponent(params.get('connection_error')!) })
      setPage('workspace')
      window.history.replaceState({}, '', window.location.pathname)
    }

    api.getSession()
      .then(s => {
        if (s.accessRevoked) {
          setAccessDenied(true)
          return
        }
        setSession(s)
        if (s.authenticated && s.memberships.length > 0) {
          const saved = localStorage.getItem('forgeops_workspace')
          const match = s.memberships.find(m => m.workspace.id === saved)
          setWorkspaceId(match ? match.workspace.id : s.memberships[0].workspace.id)
        }
      })
      .catch(e => setError(e.message))
  }, [])

  const prevWorkspaceIdRef = useRef<string>('')
  useEffect(() => {
    if (workspaceId) localStorage.setItem('forgeops_workspace', workspaceId)
    // Workspace switch: drop other workspace session memory (eval results, scrolls).
    if (
      prevWorkspaceIdRef.current &&
      prevWorkspaceIdRef.current !== workspaceId
    ) {
      clearJobMatcherEvalSessionsForWorkspace(prevWorkspaceIdRef.current)
      clearSessionScrollForWorkspace(prevWorkspaceIdRef.current)
    }
    prevWorkspaceIdRef.current = workspaceId
  }, [workspaceId])

  // Restore page / Intelligence selection after refresh (URL wins over localStorage).
  useEffect(() => {
    if (!workspaceId || !session?.user?.id || navRestoredRef.current) return
    navRestoredRef.current = true
    if (skipNavRestoreRef.current) return
    const restored = loadNavState({ workspaceId, userId: session.user.id })
    if (!restored) return
    if (restored.page === 'intelligence' || restored.page === 'ai-control') {
      const role = session.memberships.find((m) => m.workspace.id === workspaceId)?.role as UserRole | undefined
      if (!role || !hasMinRole(role, 'ADMIN')) {
        setPage('inbox')
        setIntelligenceId(null)
        return
      }
    }
    setPage(restored.page)
    setIntelligenceId(restored.page === 'intelligence' ? restored.intelligenceId : null)
  }, [workspaceId, session])

  // Persist restorable navigation (not ephemeral detail shells).
  useEffect(() => {
    if (!workspaceId || !session?.user?.id || !navRestoredRef.current) return
    if (!isRestorablePage(page)) return
    persistNavState({
      workspaceId,
      userId: session.user.id,
      state: {
        page: page as RestorablePage,
        intelligenceId: page === 'intelligence' ? intelligenceId : null,
      },
    })
  }, [page, intelligenceId, workspaceId, session?.user?.id])

  const loadConnections = useCallback(() => {
    if (!workspaceId || !session) return
    setConnectionsReady(false)
    api.getConnections(workspaceId)
      .then(r => {
        setConnections(r.connections)
        const membership = session.memberships.find(m => m.workspace.id === workspaceId)
        setConnectionId(prev => {
          if (isAllMailboxesConnectionId(prev) && r.connections.length > 0) return prev
          if (prev && r.connections.some(c => c.id === prev)) return prev
          return pickDefaultInboxConnectionId({
            connections: r.connections,
            pinnedInboxConnectionId: membership?.pinnedInboxConnectionId,
            signedInEmail: session.user?.email,
          })
        })
      })
      .catch(e => setError(e.message))
      .finally(() => setConnectionsReady(true))
  }, [workspaceId, session])

  useEffect(() => { loadConnections() }, [loadConnections])

  // --- Pre-auth screens ---

  if (accessDenied) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--fo-bg-app)', padding: 16 }}>
        <div style={{ textAlign: 'center', padding: 48, maxWidth: 460 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--fo-danger-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: 28 }}>&var(--fo-success);</div>
          <h2 style={{ margin: '0 0 10px', fontSize: 22, fontWeight: 700 }}>Access Restricted</h2>
          <p style={{ color: 'var(--fo-text-secondary)', margin: '0 0 8px', fontSize: 15, lineHeight: 1.6 }}>Your email address is not authorized for ForgeOps Inbox.</p>
          <p style={{ color: 'var(--fo-text-muted)', margin: '0 0 28px', fontSize: 14, lineHeight: 1.5 }}>This is a private application. Contact your administrator for access.</p>
          <a href={googleSignInUrl} className="btn btn-outline">Try a different account</a>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--fo-bg-app)', padding: 16 }}>
        <div style={{ textAlign: 'center', padding: 48, maxWidth: 460 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>Something went wrong</h2>
          <p style={{ color: 'var(--fo-text-muted)', fontSize: 14, margin: '0 0 20px' }}>{error}</p>
          <a href={googleSignInUrl} className="btn btn-primary">Sign in with Google</a>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--fo-bg-app)' }}>
        <p style={{ color: 'var(--fo-text-muted)', fontSize: 15 }}>Loading...</p>
      </div>
    )
  }

  if (!session.authenticated) {
    const showMicrosoft = session.microsoftAuthAvailable

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--fo-bg-app)', padding: 16 }}>
        <div style={{ textAlign: 'center', padding: 48, maxWidth: 480 }}>
          <div style={{ width: 56, height: 56, borderRadius: 12, background: 'var(--fo-bg-sidebar)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: 24, color: 'var(--fo-text-inverse)' }}>&#9993;</div>
          <h1 style={{ fontSize: 28, margin: '0 0 8px', fontWeight: 700, letterSpacing: '-0.5px', color: 'var(--fo-text-brand)' }}>ForgeOps Inbox</h1>
          <p style={{ color: 'var(--fo-text-secondary)', margin: '0 0 6px', fontSize: 16, lineHeight: 1.5 }}>Multi-provider inbox operations platform.</p>
          <p style={{ color: 'var(--fo-text-muted)', margin: '0 0 32px', fontSize: 14, lineHeight: 1.5 }}>Sync email from Gmail and Outlook, classify messages automatically, and extract actionable tasks for your team.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <a
              href={googleSignInUrl}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 10,
                padding: '12px 28px', fontSize: 15, fontWeight: 500,
                border: '1px solid var(--fo-border)', borderRadius: 6,
                background: 'var(--fo-bg-card)', color: 'var(--fo-text-secondary)',
                textDecoration: 'none', cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                transition: 'box-shadow 0.2s, background 0.2s',
                minWidth: 240, justifyContent: 'center'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 019.5 24c0-1.59.28-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 000 24c0 3.77.9 7.35 2.56 10.53l7.97-5.94z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 5.94C6.51 42.62 14.62 48 24 48z"/></svg>
              Sign in with Google
            </a>
            {showMicrosoft && (
              <a
                href={microsoftSignInUrl}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 10,
                  padding: '12px 28px', fontSize: 15, fontWeight: 500,
                  border: '1px solid var(--fo-border)', borderRadius: 6,
                  background: 'var(--fo-bg-card)', color: 'var(--fo-text-secondary)',
                  textDecoration: 'none', cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                  transition: 'box-shadow 0.2s, background 0.2s',
                  minWidth: 240, justifyContent: 'center'
                }}
              >
                <svg width="18" height="18" viewBox="0 0 21 21"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>
                Sign in with Microsoft
              </a>
            )}
          </div>
          <p style={{ color: 'var(--fo-text-muted)', margin: '20px 0 0', fontSize: 12 }}>Private access only. Contact your administrator for an invite.</p>
        </div>
      </div>
    )
  }

  const handleSignOut = async () => {
    await api.logout()
    window.location.href = '/'
  }

  // --- Zero workspaces ---
  if (session.memberships.length === 0 && !session.user?.isPlatformAdmin) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--fo-bg-app)', padding: 16 }}>
        <div style={{ textAlign: 'center', padding: 48, maxWidth: 480 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700 }}>Access Approved</h2>
          <p style={{ color: 'var(--fo-text-secondary)', margin: '0 0 8px', fontSize: 15, lineHeight: 1.5 }}>Your account has been approved, but you haven't been assigned to a workspace yet.</p>
          <p style={{ color: 'var(--fo-text-muted)', margin: '0 0 24px', fontSize: 14 }}>Contact your administrator to be added to a workspace.</p>
          <button onClick={handleSignOut} className="btn btn-outline">Sign out</button>
        </div>
      </div>
    )
  }

  const navigate = (p: Page) => {
    if (p === 'inbox') {
      try {
        performance.mark('inboxNavigationStart')
      } catch { /* ignore */ }
    }
    if (p === 'team-access') {
      setWorkspaceTabHint('team')
      setPage('workspace')
    } else if (p === 'outlook-folders') {
      setEmailAnalysisModeHint('project')
      setPage('email-analysis')
    } else if (p === 'documents') {
      setReferenceTabHint('documents')
      setPage('reference')
    } else {
      if (p === 'workspace') setWorkspaceTabHint('mailboxes')
      if (p === 'reference') setReferenceTabHint((prev) => prev || 'customers')
      if (p === 'intelligence') setIntelligenceId(null)
      setPage(p)
    }
    // All Mailboxes is Inbox-only; resolve to a concrete mailbox for other pages.
    if (
      p !== 'inbox' &&
      p !== 'message-detail' &&
      isAllMailboxesConnectionId(connectionId)
    ) {
      const membership = session.memberships.find(m => m.workspace.id === workspaceId)
      setConnectionId(
        pickDefaultInboxConnectionId({
          connections,
          pinnedInboxConnectionId: membership?.pinnedInboxConnectionId,
          signedInEmail: session.user?.email,
        })
      )
    }
    if (p !== 'message-detail') setSelectedMessageId('')
    if (bp === 'phone') setDrawerOpen(false)
  }

  const prefetchInboxFirstPage = () => {
    if (!workspaceId || !connectionId || connections.length === 0) return
    prefetchInboxList(workspaceId, connectionId, async () => {
      const r = await api.getMessages(workspaceId, connectionId, 1, 30, {
        businessCategory: 'BUSINESS',
      })
      return {
        messages: r.messages,
        hasMore: r.pagination.hasMore,
        totalCount: r.pagination.totalCount,
        page: 1,
      }
    })
  }

  const openMessage = (id: string, opts?: { connectionId?: string; backPage?: Page }) => {
    const owning =
      opts?.connectionId && !isAllMailboxesConnectionId(opts.connectionId)
        ? opts.connectionId
        : !isAllMailboxesConnectionId(connectionId)
          ? connectionId
          : ''
    if (owning) setMessageConnectionId(owning)
    // Job/detail deep-links may switch the list mailbox; Inbox All view keeps selection.
    if (opts?.connectionId && opts.backPage && opts.backPage !== 'inbox') {
      setConnectionId(opts.connectionId)
    }
    setMessageBackPage(opts?.backPage ?? 'inbox')
    setSelectedMessageId(id)
    setPage('message-detail')
  }

  const pinCurrentMailbox = async () => {
    if (!workspaceId || !connectionId || isAllMailboxesConnectionId(connectionId)) return
    setPinningMailbox(true)
    try {
      const r = await api.patchWorkspacePreferences(workspaceId, {
        pinnedInboxConnectionId: connectionId,
      })
      setSession(prev => {
        if (!prev) return prev
        return {
          ...prev,
          memberships: prev.memberships.map(m =>
            m.workspace.id === workspaceId
              ? { ...m, pinnedInboxConnectionId: r.pinnedInboxConnectionId }
              : m
          ),
        }
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to pin mailbox')
    } finally {
      setPinningMailbox(false)
    }
  }

  const unpinMailbox = async () => {
    if (!workspaceId) return
    setPinningMailbox(true)
    try {
      await api.patchWorkspacePreferences(workspaceId, { pinnedInboxConnectionId: null })
      setSession(prev => {
        if (!prev) return prev
        return {
          ...prev,
          memberships: prev.memberships.map(m =>
            m.workspace.id === workspaceId
              ? { ...m, pinnedInboxConnectionId: null }
              : m
          ),
        }
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to unpin mailbox')
    } finally {
      setPinningMailbox(false)
    }
  }

  const openJob = (id: string, summary?: JobSummary, origin: 'jobs' | 'bidding' = 'jobs') => {
    setSelectedJobId(id)
    setSelectedJobSummary(summary && summary.id === id ? summary : null)
    setJobOrigin(origin)
    setPage('job-detail')
  }

  const ensureSendableMailboxes = () => {
    if (!workspaceId) return
    setSendableLoading(true)
    api.getSendableMailboxes(workspaceId)
      .then((r) => setSendableMailboxes(r.mailboxes))
      .catch(() => setSendableMailboxes([]))
      .finally(() => setSendableLoading(false))
  }

  const openCompose = (opts?: { forceNew?: boolean }) => {
    setComposeError(null)
    setComposeDraftError(null)
    setComposeMinimized(false)
    setComposeExpanded(false)
    const userId = session?.user?.id
    if (!opts?.forceNew && workspaceId && userId) {
      const existing = loadComposeSession({ workspaceId, userId })
      setComposeBootstrap(existing)
      setComposeDraftAttachments(existing?.existingAttachments?.map((a) => ({
        id: a.id,
        filename: a.filename,
        sizeBytes: a.sizeBytes,
        mimeType: a.mimeType,
        fromDraft: Boolean(existing.savedDraftId),
      })) ?? [])
    } else if (opts?.forceNew && workspaceId && userId) {
      clearComposeSession({ workspaceId, userId })
      setComposeBootstrap(null)
      setComposeDraftAttachments([])
    } else {
      setComposeBootstrap(null)
      setComposeDraftAttachments([])
    }
    setShowCompose(true)
    ensureSendableMailboxes()
  }

  const openComposeDraft = async (draftId: string) => {
    const userId = session?.user?.id
    if (!workspaceId || !userId) return
    const unfinished = loadComposeSession({ workspaceId, userId })
    if (unfinished && composeSessionHasMeaningfulContent(unfinished) && unfinished.savedDraftId !== draftId) {
      const proceed = window.confirm(
        'You have an unfinished email. Opening this draft will replace that unfinished composition in the composer. Continue?'
      )
      if (!proceed) return
    }
    setComposeError(null)
    setComposeDraftError(null)
    try {
      const { draft } = await api.getComposeDraft(workspaceId, draftId)
      const boot: Partial<ComposeSessionState> = {
        inboxConnectionId: draft.inboxConnectionId,
        to: draft.to,
        cc: draft.cc,
        bcc: draft.bcc,
        subject: draft.subject,
        bodyHtml: draft.bodyHtml,
        businessTypeKey: draft.businessTypeKey,
        existingAttachmentIds: draft.existingAttachmentIds,
        existingAttachments: draft.existingAttachments,
        savedDraftId: draft.id,
        updatedAt: Date.now(),
      }
      setComposeBootstrap(boot)
      setComposeDraftAttachments(
        draft.draftAttachments.map((a) => ({
          id: a.id,
          filename: a.filename,
          sizeBytes: a.sizeBytes,
          mimeType: a.mimeType,
          fromDraft: true,
        }))
      )
      setComposeMinimized(false)
      setComposeExpanded(false)
      setShowCompose(true)
      ensureSendableMailboxes()
    } catch (e) {
      setComposeNotice(e instanceof Error ? e.message : 'Failed to open draft')
    }
  }

  const closeComposePreserving = () => {
    setShowCompose(false)
    setComposeMinimized(false)
    setComposeExpanded(false)
  }

  const handleComposeDiscarded = () => {
    setComposeBootstrap(null)
    setComposeDraftAttachments([])
    setShowCompose(false)
    setComposeMinimized(false)
  }

  const handleNewComposeSend = async (payload: ComposeSendPayload) => {
    setComposeSending(true)
    setComposeError(null)
    try {
      await api.sendMessage(workspaceId, payload.inboxConnectionId, {
        action: 'new',
        to: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        body: payload.html,
        bodyFormat: 'html',
        files: payload.files,
        existingAttachmentIds: payload.existingAttachmentIds,
        businessTypeKey: payload.businessTypeKey,
        composeDraftId: payload.savedDraftId ?? undefined,
      })
      if (session?.user?.id) {
        clearComposeSession({ workspaceId, userId: session.user.id })
      }
      setComposeBootstrap(null)
      setComposeDraftAttachments([])
      setShowCompose(false)
      setComposeMinimized(false)
      setDraftsRefreshKey((k) => k + 1)
      setComposeNotice('Email sent')
    } catch (e) {
      setComposeError(e instanceof Error ? e.message : 'Failed to send')
    } finally {
      setComposeSending(false)
    }
  }

  const handleSaveComposeDraft = async (payload: ComposeDraftSavePayload) => {
    setComposeSavingDraft(true)
    setComposeDraftError(null)
    try {
      await api.saveComposeDraft(workspaceId, {
        draftId: payload.draftId,
        inboxConnectionId: payload.inboxConnectionId,
        to: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        subject: payload.subject,
        bodyHtml: payload.html,
        businessTypeKey: payload.businessTypeKey,
        existingAttachmentIds: payload.existingAttachmentIds,
        keepDraftAttachmentIds: payload.keepDraftAttachmentIds,
        files: payload.files,
      })
      // Formal draft is saved. Clear unfinished session and reset to a blank composer
      // so the user can immediately write a new email (composer stays open).
      if (session?.user?.id) {
        clearComposeSession({ workspaceId, userId: session.user.id })
      }
      setComposeBootstrap(null)
      setComposeDraftAttachments([])
      setComposeEditorKey((k) => k + 1)
      setComposeMinimized(false)
      setShowCompose(true)
      setDraftsRefreshKey((k) => k + 1)
      setComposeNotice('Draft saved — composer cleared for a new email')
    } catch (e) {
      setComposeDraftError(e instanceof Error ? e.message : 'Failed to save draft')
    } finally {
      setComposeSavingDraft(false)
    }
  }

  const currentWorkspace = session.memberships.find(m => m.workspace.id === workspaceId)
  const currentRole = (currentWorkspace?.role ?? 'VIEWER') as UserRole
  const userEmail = session.user?.email ?? ''
  const pinnedInboxConnectionId = currentWorkspace?.pinnedInboxConnectionId ?? null
  const concreteConnectionId = isAllMailboxesConnectionId(connectionId)
    ? pickDefaultInboxConnectionId({
        connections,
        pinnedInboxConnectionId,
        signedInEmail: userEmail,
      })
    : connectionId
  const detailConnectionId = messageConnectionId || concreteConnectionId
  const needsConnection = ['inbox', 'review', 'message-detail', 'tasks'].includes(page) && connectionsReady && connections.length === 0
  const isPlatformAdmin = session.user?.isPlatformAdmin || session.user?.platformRole === 'PLATFORM_ADMIN'
  // Platform operator pages require platform-admin + workspace ownership.
  // Ownership may be recorded on Membership.role or Membership.workspaceRole.
  const canSeePlatformOperatorNav = canAccessPlatformOperatorNav({
    isPlatformAdmin,
    role: currentWorkspace?.role,
    workspaceRole: currentWorkspace?.workspaceRole,
  })
  const showAllMailboxesOption = page === 'inbox' || (page === 'message-detail' && messageBackPage === 'inbox')
  const isPinnedSelected =
    Boolean(pinnedInboxConnectionId) &&
    pinnedInboxConnectionId === connectionId &&
    !isAllMailboxesConnectionId(connectionId)

  const isPhone = bp === 'phone'
  const isTablet = bp === 'tablet'
  const effectiveCollapsed = isTablet ? true : sidebarCollapsed
  const sidebarWidth = effectiveCollapsed ? 56 : 200

  const filteredNav = NAV_ITEMS.filter(item => {
    if (item.adminOnly && !canSeePlatformOperatorNav) return false
    if (item.minRole && !hasMinRole(currentRole, item.minRole)) return false
    return true
  })

  const sidebarContent = (forDrawer: boolean) => (
    <>
      <div className="sidebar-brand" style={effectiveCollapsed && !forDrawer ? { padding: '16px 0 10px', textAlign: 'center', fontSize: 18 } : undefined}>
        {effectiveCollapsed && !forDrawer ? (
          <span style={{ fontSize: 18 }} title={SHOW_DEV_INDICATOR ? 'Development' : undefined}>&#9993;</span>
        ) : (
          <>
            <span style={{ fontSize: 16, marginRight: 6 }}>&#9993;</span>
            ForgeOps
            {SHOW_DEV_INDICATOR && (
              <span
                data-testid="dev-env-indicator"
                style={{
                  marginLeft: 8,
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--fo-text-muted)',
                  border: '1px solid rgba(154,163,178,0.45)',
                  borderRadius: 3,
                  padding: '1px 5px',
                  verticalAlign: 'middle',
                }}
              >
                Development
              </span>
            )}
          </>
        )}
      </div>

      {/* Workspace switcher */}
      {(!effectiveCollapsed || forDrawer) && (
        <div style={{ padding: '0 14px 10px' }}>
          {session.memberships.length > 1 ? (
            <select
              value={workspaceId}
              onChange={e => { setWorkspaceId(e.target.value); setConnectionId('') }}
              style={{ width: '100%', padding: '6px 8px', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, fontSize: 12, background: 'rgba(255,255,255,0.08)', color: 'var(--fo-border)', cursor: 'pointer' }}
            >
              {session.memberships.map(m => (
                <option key={m.workspace.id} value={m.workspace.id} style={{ color: 'var(--fo-text-primary)' }}>{m.workspace.name}</option>
              ))}
            </select>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--fo-text-muted)', padding: '4px 0', fontWeight: 500 }}>
              {currentWorkspace?.workspace.name ?? 'Workspace'}
            </div>
          )}
        </div>
      )}

      <nav className="sidebar-nav">
        {filteredNav.map((item, i, arr) => (
          <div key={item.page}>
            {item.section && (i === 0 || arr[i - 1]?.section !== item.section) && (
              (!effectiveCollapsed || forDrawer) ? (
                <div className="sidebar-section-label">{item.section}</div>
              ) : (
                <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', margin: '6px 8px' }} />
              )
            )}
            <button
              className={page === item.page || (page === 'message-detail' && item.page === 'inbox') || (page === 'job-detail' && ((jobOrigin === 'bidding' && item.page === 'bidding') || (jobOrigin !== 'bidding' && item.page === 'jobs'))) ? 'active' : ''}
              onClick={() => navigate(item.page)}
              onPointerDown={() => {
                if (item.page === 'inbox') prefetchInboxFirstPage()
              }}
              onMouseEnter={() => {
                if (item.page === 'inbox') prefetchInboxFirstPage()
              }}
              title={effectiveCollapsed && !forDrawer ? item.label : undefined}
              style={effectiveCollapsed && !forDrawer ? { justifyContent: 'center', padding: '10px 0' } : undefined}
            >
              <span className="nav-icon">{item.icon}</span>
              {(!effectiveCollapsed || forDrawer) && item.label}
            </button>
          </div>
        ))}
      </nav>

      {/* Collapse toggle (desktop only, not in drawer) */}
      {!forDrawer && !isTablet && (
        <div style={{ padding: '4px 8px' }}>
          <button
            onClick={() => setSidebarCollapsed(c => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{
              width: '100%', padding: '6px 0', background: 'none', border: 'none',
              color: 'var(--fo-text-muted)', fontSize: 14, cursor: 'pointer', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 4,
            }}
          >
            {sidebarCollapsed ? '\u276F' : '\u276E'}
            {!sidebarCollapsed && <span style={{ fontSize: 11 }}>Collapse</span>}
          </button>
        </div>
      )}

      <div className="sidebar-footer" style={effectiveCollapsed && !forDrawer ? { padding: '10px 4px', textAlign: 'center' } : undefined}>
        {(!effectiveCollapsed || forDrawer) && (
          <>
            <div className="user-email">{session.user?.email}</div>
            {isPlatformAdmin && <div style={{ fontSize: 9, color: 'var(--fo-accent)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>Platform Admin</div>}
          </>
        )}
        <button onClick={handleSignOut} style={effectiveCollapsed && !forDrawer ? { padding: '3px 6px', fontSize: 10 } : undefined}>
          {effectiveCollapsed && !forDrawer ? '✕' : 'Sign out'}
        </button>
      </div>
    </>
  )

  return (
    <ThemeProvider userId={session.user?.id}>
    <div className="app-layout">
      {/* Desktop / Tablet sidebar */}
      {!isPhone && (
        <aside
          className="sidebar"
          style={{ width: uiPx(sidebarWidth), transition: 'width 0.2s ease' }}
        >
          {sidebarContent(false)}
        </aside>
      )}

      {/* Phone drawer overlay */}
      {isPhone && drawerOpen && (
        <div
          className="drawer-backdrop"
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 900,
          }}
          onClick={() => { setDrawerOpen(false); menuBtnRef.current?.focus() }}
        />
      )}

      {/* Phone drawer sidebar */}
      {isPhone && (
        <aside
          ref={drawerRef}
          role="dialog"
          aria-label="Navigation menu"
          aria-modal="true"
          tabIndex={-1}
          className="sidebar"
          style={{
            position: 'fixed', top: 0, left: 0, bottom: 0,
            width: 280, zIndex: 910,
            transform: drawerOpen ? 'translateX(0)' : 'translateX(-100%)',
            transition: 'transform 0.25s ease',
          }}
        >
          {sidebarContent(true)}
        </aside>
      )}

      {/* Main area */}
      <div className="main-content">
        {/* Phone top bar */}
        {isPhone ? (
          <header className="mobile-header" style={{
            height: 52, padding: '0 12px', background: 'var(--fo-bg-card)', borderBottom: '1px solid var(--fo-border)',
            display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
          }}>
            <button
              ref={menuBtnRef}
              onClick={() => setDrawerOpen(o => !o)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              style={{
                background: 'none', border: 'none', fontSize: 22, cursor: 'pointer',
                padding: '4px 6px', color: 'var(--fo-text-primary)', lineHeight: 1,
                minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              &#9776;
            </button>
            <span style={{ flex: 1, fontWeight: 600, fontSize: 15, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {PAGE_TITLES[page]}
            </span>
            {workspaceId && session.user?.id && (
              <AttachmentClipboardIndicator
                workspaceId={workspaceId}
                userId={session.user.id}
                onCompose={connections.length > 0 ? openCompose : undefined}
              />
            )}
            <span style={{
              width: 32, height: 32, borderRadius: '50%', background: 'var(--fo-accent-soft)', color: 'var(--fo-accent)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 13, fontWeight: 600, flexShrink: 0,
            }}>
              {(session.user?.email ?? '?')[0].toUpperCase()}
            </span>
          </header>
        ) : (
          <div className="topbar">
            <span style={{ fontWeight: 600, fontSize: 15 }}>
              {currentWorkspace?.workspace.name ?? 'ForgeOps Inbox'}
            </span>

            <div style={{ flex: 1 }} />

            {workspaceId && session.user?.id && (
              <AttachmentClipboardIndicator
                workspaceId={workspaceId}
                userId={session.user.id}
                onCompose={connections.length > 0 ? openCompose : undefined}
              />
            )}

            {connections.length > 0 && ['inbox', 'tasks', 'review', 'message-detail'].includes(page) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <select
                  value={connectionId}
                  onChange={e => setConnectionId(e.target.value)}
                  style={{ padding: '4px 8px', border: '1px solid var(--fo-border-strong)', borderRadius: 4, fontSize: 12, background: 'var(--fo-bg-card)' }}
                >
                  {showAllMailboxesOption && (
                    <option value={ALL_MAILBOXES_CONNECTION_ID}>All Mailboxes</option>
                  )}
                  {connections.map(c => (
                    <option key={c.id} value={c.id}>
                      {pinnedInboxConnectionId === c.id ? '📌 ' : ''}
                      {c.email}
                    </option>
                  ))}
                </select>
                {page === 'inbox' && !isAllMailboxesConnectionId(connectionId) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={pinningMailbox}
                    title={isPinnedSelected ? 'Unpin default mailbox' : 'Always open this mailbox'}
                    onClick={() => (isPinnedSelected ? void unpinMailbox() : void pinCurrentMailbox())}
                    style={{ fontSize: 11, whiteSpace: 'nowrap' }}
                  >
                    {isPinnedSelected ? 'Unpin' : 'Pin default'}
                  </button>
                )}
              </div>
            )}

          </div>
        )}

        {/* Phone-only topbar extras (connection selector) */}
        {isPhone && connections.length > 0 && ['inbox', 'tasks', 'review', 'message-detail'].includes(page) && (
          <div style={{ padding: '6px 12px', background: 'var(--fo-bg-subtle)', borderBottom: '1px solid var(--fo-border-subtle)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={connectionId}
              onChange={e => setConnectionId(e.target.value)}
              style={{ flex: 1, padding: '6px 8px', border: '1px solid var(--fo-border-strong)', borderRadius: 4, fontSize: 12, background: 'var(--fo-bg-card)' }}
            >
              {showAllMailboxesOption && (
                <option value={ALL_MAILBOXES_CONNECTION_ID}>All Mailboxes</option>
              )}
              {connections.map(c => (
                <option key={c.id} value={c.id}>
                  {pinnedInboxConnectionId === c.id ? '📌 ' : ''}
                  {c.email}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="page-content" style={isPhone ? { padding: '12px' } : undefined}>
          {connectionNotice && (
            <div style={{
              padding: '10px 16px', marginBottom: 16, borderRadius: 6, fontSize: 14,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              background: connectionNotice.type === 'success' ? 'var(--fo-success-bg)' : 'var(--fo-danger-bg)',
              border: `1px solid ${connectionNotice.type === 'success' ? 'var(--fo-success-bg)' : 'var(--fo-danger-bg)'}`
            }}>
              <span>{connectionNotice.message}</span>
              <button onClick={() => setConnectionNotice(null)} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer' }}>&times;</button>
            </div>
          )}

          {needsConnection && (
            <div className="empty-state">
              <div className="empty-icon">&var(--fo-success);</div>
              <h3>No inbox connected</h3>
              <p>Connect a Gmail or Outlook inbox from the Workspace page to start syncing.</p>
              <button className="btn btn-primary" onClick={() => navigate('workspace')}>Go to Workspace</button>
            </div>
          )}

          {page === 'dashboard' && (
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <DashboardView workspaceId={workspaceId} connectionId={concreteConnectionId} connections={connections} onNavigate={(p) => setPage(p)} breakpoint={bp} currentUserId={session.user?.id} />
            </div>
          )}

          {/* Keep Inbox mounted while viewing a message opened from Inbox so back restores
              list state (page, filters, scroll) without remount/refetch. */}
          {!needsConnection && connectionId && (
            page === 'inbox' || (page === 'message-detail' && messageBackPage === 'inbox')
          ) && (
            <div
              style={{
                display: page === 'inbox' ? 'flex' : 'none',
                flex: 1,
                overflow: 'hidden',
                minHeight: 0,
                flexDirection: 'column',
              }}
              aria-hidden={page !== 'inbox'}
            >
              <MessagesView
                workspaceId={workspaceId}
                connectionId={connectionId}
                onSelectMessage={openMessage}
                userRole={currentRole}
                userEmail={userEmail}
                userId={session.user?.id}
                connections={connections}
                breakpoint={bp}
                openedMessageId={
                  page === 'message-detail' && messageBackPage === 'inbox'
                    ? selectedMessageId
                    : null
                }
                onCompose={connections.length > 0 ? () => openCompose() : undefined}
                onOpenComposeDraft={connections.length > 0 ? openComposeDraft : undefined}
                draftsRefreshKey={draftsRefreshKey}
              />
            </div>
          )}
          {!needsConnection && page === 'message-detail' && detailConnectionId && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <MessageDetailView
                workspaceId={workspaceId}
                connectionId={detailConnectionId}
                messageId={selectedMessageId}
                connections={connections}
                onBack={() => setPage(messageBackPage === 'job-detail' && selectedJobId ? 'job-detail' : 'inbox')}
                breakpoint={bp}
              />
            </div>
          )}
          {!needsConnection && page === 'review' && concreteConnectionId && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <ReviewQueueView workspaceId={workspaceId} connectionId={concreteConnectionId} />
            </div>
          )}
          {!needsConnection && page === 'email-analysis' && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <EmailAnalysisView
                workspaceId={workspaceId}
                connectionId={concreteConnectionId || connectionId}
                userRole={currentRole}
                initialMode={emailAnalysisModeHint}
                onOpenMessage={(messageId, inboxConnectionId) =>
                  openMessage(messageId, { connectionId: inboxConnectionId, backPage: 'email-analysis' })
                }
              />
            </div>
          )}
          {!needsConnection && page === 'tasks' && concreteConnectionId && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <TasksView workspaceId={workspaceId} connectionId={concreteConnectionId} connections={connections} onSelectMessage={openMessage} userRole={currentRole} currentUserId={session.user?.id} />
            </div>
          )}

          {page === 'calendar' && (
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <CalendarView
                workspaceId={workspaceId}
                userRole={currentRole}
                currentUserId={session.user?.id}
                onOpenJob={openJob}
              />
            </div>
          )}

          {page === 'bidding' && (
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <BiddingView
                workspaceId={workspaceId}
                userId={session.user?.id}
                breakpoint={bp}
                initialSelectedId={biddingSelectedIdHint}
                onOpenMessage={(messageId, inboxConnectionId) =>
                  openMessage(messageId, {
                    connectionId: inboxConnectionId,
                    backPage: 'bidding',
                  })
                }
                onOpenJob={(jobId) => openJob(jobId, undefined, 'bidding')}
              />
            </div>
          )}

          {page === 'jobs' && (
            <div style={{ flex: 1, overflow: 'hidden', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <JobsView workspaceId={workspaceId} userId={session.user?.id} userRole={currentRole} onSelectJob={openJob} breakpoint={bp} />
            </div>
          )}
          {page === 'job-detail' && selectedJobId && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <JobDetailView
                workspaceId={workspaceId}
                jobId={selectedJobId}
                userRole={currentRole}
                initialJob={
                  selectedJobSummary?.id === selectedJobId ? selectedJobSummary : null
                }
                onBack={() => {
                  setSelectedJobSummary(null)
                  setPage(jobOrigin === 'bidding' ? 'bidding' : 'jobs')
                }}
                onOpenMessage={(messageId, inboxConnectionId) =>
                  openMessage(messageId, { connectionId: inboxConnectionId, backPage: 'job-detail' })
                }
                breakpoint={bp}
              />
            </div>
          )}

          {page === 'workspace' && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <WorkspaceView
                workspaceId={workspaceId}
                workspaceName={currentWorkspace?.workspace.name ?? ''}
                userRole={currentRole}
                connectionId={connectionId}
                initialTab={workspaceTabHint}
              />
            </div>
          )}
          {page === 'reference' && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <ReferenceDataView
                workspaceId={workspaceId}
                userRole={currentRole}
                initialTab={referenceTabHint}
                onOpenJob={(jobId) => openJob(jobId, undefined, 'jobs')}
                onOpenBid={(candidateId) => {
                  setBiddingSelectedIdHint(candidateId)
                  setPage('bidding')
                }}
              />
            </div>
          )}
          {page === 'intelligence' && (
            <div
              style={{
                flex: 1,
                overflow: 'hidden',
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <IntelligenceView
                workspaceId={workspaceId}
                userId={session.user?.id}
                intelligenceId={intelligenceId}
                onOpen={(id) => setIntelligenceId(id)}
                onBack={() => setIntelligenceId(null)}
              />
            </div>
          )}
          {page === 'ai-control' && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <AiControlCenterView workspaceId={workspaceId} />
            </div>
          )}
          {page === 'settings' && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <SettingsView workspaceName={currentWorkspace?.workspace.name ?? ''} />
            </div>
          )}
          {page === 'admin' && canSeePlatformOperatorNav && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <PlatformAdminView />
            </div>
          )}
          {page === 'worker-jobs' && canSeePlatformOperatorNav && (
            <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
              <WorkerJobsView
                currentWorkspaceId={workspaceId}
                onOpenMailbox={(_workspaceId, connectionId) => {
                  setConnectionId(connectionId)
                  setPage('workspace')
                }}
              />
            </div>
          )}
        </div>
      </div>

      {composeNotice && (
        <div
          role="status"
          style={{
            position: 'fixed', bottom: 24, right: 24, zIndex: 1100,
            padding: '10px 14px', borderRadius: 8, fontSize: 13,
            background: 'var(--fo-bg-elevated)', color: 'var(--fo-text-primary)',
            border: '1px solid var(--fo-border)', boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          }}
        >
          {composeNotice}
          <button
            type="button"
            onClick={() => setComposeNotice(null)}
            style={{ marginLeft: 10, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fo-text-muted)' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Minimized compose bar */}
      {showCompose && composeMinimized && (
        <button
          type="button"
          data-testid="compose-minimized-bar"
          onClick={() => setComposeMinimized(false)}
          style={{
            position: 'fixed', right: 16, bottom: 16, zIndex: 1000,
            padding: '10px 16px', borderRadius: 8, cursor: 'pointer',
            background: 'var(--fo-btn-primary-bg)', color: 'var(--fo-btn-primary-text)',
            border: 'none', boxShadow: '0 8px 24px rgba(0,0,0,0.2)', fontSize: 13, fontWeight: 600,
          }}
        >
          Resume compose
        </button>
      )}

      {/* Compose modal — centered */}
      {showCompose && !composeMinimized && (
        <div style={{
          position: 'fixed', inset: 0, background: 'var(--fo-bg-overlay)', zIndex: 1000,
          display: 'flex', alignItems: isPhone ? 'stretch' : 'flex-end', justifyContent: isPhone ? 'center' : 'flex-end',
          padding: isPhone ? 0 : 16,
        }}>
          <div style={{
            width: isPhone ? '100%' : composeExpanded ? 'min(1100px, 96vw)' : 'min(720px, 96vw)',
            maxHeight: isPhone ? '100vh' : composeExpanded ? '94vh' : '85vh',
            height: isPhone ? '100%' : composeExpanded ? '94vh' : 'min(720px, 85vh)',
            background: 'var(--fo-bg-card)', borderRadius: isPhone ? 0 : 12,
            boxShadow: '0 16px 48px rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}>
            <div style={{
              padding: '8px 12px', borderBottom: '1px solid var(--fo-border)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
            }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--fo-text-primary)' }}>Compose Email</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                {!isPhone && (
                  <>
                    <button
                      type="button"
                      title="Minimize"
                      aria-label="Minimize"
                      onClick={() => setComposeMinimized(true)}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer', fontSize: 16,
                        color: 'var(--fo-text-muted)', minWidth: 40, minHeight: 40,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      –
                    </button>
                    <button
                      type="button"
                      title={composeExpanded ? 'Restore size' : 'Expand'}
                      aria-label={composeExpanded ? 'Restore size' : 'Expand'}
                      onClick={() => setComposeExpanded((v) => !v)}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer', fontSize: 14,
                        color: 'var(--fo-text-muted)', minWidth: 40, minHeight: 40,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      {composeExpanded ? '⧉' : '▢'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title="Close (keeps unfinished email)"
                  aria-label="Close"
                  onClick={closeComposePreserving}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer', fontSize: 18,
                    color: 'var(--fo-text-muted)', minWidth: 40, minHeight: 40,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  &times;
                </button>
              </div>
            </div>
            <div style={{ padding: '10px 14px 12px', overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <ComposeEditor
                key={`compose-${composeEditorKey}-${composeBootstrap?.savedDraftId ?? 'session'}-${composeBootstrap?.updatedAt ?? 0}`}
                workspaceId={workspaceId}
                userId={session.user?.id}
                sendableMailboxes={sendableMailboxes}
                mailboxesLoading={sendableLoading}
                onSend={handleNewComposeSend}
                sending={composeSending}
                sendError={composeError}
                sendLabel="Send"
                onClose={closeComposePreserving}
                onDiscarded={handleComposeDiscarded}
                onSaveDraft={handleSaveComposeDraft}
                savingDraft={composeSavingDraft}
                draftError={composeDraftError}
                persistUnfinished
                bootstrap={composeBootstrap}
                draftAttachments={composeDraftAttachments}
              />
            </div>
          </div>
        </div>
      )}
    </div>
    </ThemeProvider>
  )
}
