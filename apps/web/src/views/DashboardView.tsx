import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { api, type TaskListItem, type MessageSummary, type ConnectionSummary } from '../api'
import { PriorityBadge, StatusBadge, TypeBadge } from '../components/Badges'
import type { Breakpoint } from '../hooks/useBreakpoint'
import { AppearancePicker, fo } from '../theme'

interface Props {
  workspaceId: string
  connectionId: string
  connections: ConnectionSummary[]
  onNavigate: (page: 'dashboard' | 'inbox' | 'message-detail' | 'review' | 'tasks' | 'reference' | 'workspace' | 'settings' | 'admin') => void
  breakpoint?: Breakpoint
  currentUserId?: string
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }
  catch { return iso ?? '—' }
}

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

function isOverdue(dueAt: string | null, status: string): boolean {
  if (!dueAt || status === 'DONE' || status === 'CANCELLED') return false
  return new Date(dueAt) < new Date()
}

function isDueToday(dueAt: string | null, status: string): boolean {
  if (!dueAt || status === 'DONE' || status === 'CANCELLED') return false
  const due = new Date(dueAt)
  const now = new Date()
  return due.getFullYear() === now.getFullYear()
    && due.getMonth() === now.getMonth()
    && due.getDate() === now.getDate()
}

const card: CSSProperties = {
  background: fo.bgCard,
  borderRadius: 12,
  border: `1px solid ${fo.border}`,
  overflow: 'hidden',
  boxShadow: fo.shadow,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
}

const cardBody: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  marginTop: 8,
  WebkitOverflowScrolling: 'touch',
}

type DashboardSummary = {
  openTasks: number
  overdueTasks: number
  dueToday: number
  openRequests: number
  unreadBusiness: number
}

type DashboardCacheEntry = {
  summary: DashboardSummary
  tasks: TaskListItem[]
  recentEmails: MessageSummary[]
  at: number
}

const dashboardCache = new Map<string, DashboardCacheEntry>()

export function DashboardView({ workspaceId, connectionId, connections, onNavigate, breakpoint = 'desktop', currentUserId }: Props) {
  const cacheKey = `${workspaceId}:${connectionId}`
  const cached = dashboardCache.get(cacheKey)
  const [summary, setSummary] = useState<DashboardSummary | null>(cached?.summary ?? null)
  const [tasks, setTasks] = useState<TaskListItem[]>(cached?.tasks ?? [])
  const [recentEmails, setRecentEmails] = useState<MessageSummary[]>(cached?.recentEmails ?? [])
  const [loading, setLoading] = useState(!cached)
  const [refreshing, setRefreshing] = useState(false)
  const hasPaintedRef = useRef(Boolean(cached))

  const isPhone = breakpoint === 'phone'
  const monitoredEmails = new Set(connections.map(c => c.email.toLowerCase()))

  useEffect(() => {
    if (!workspaceId || !connectionId) {
      setLoading(false)
      return
    }

    const soft = hasPaintedRef.current || dashboardCache.has(cacheKey)
    if (soft) setRefreshing(true)
    else setLoading(true)

    const mark = `dashboard-load-${connectionId}`
    performance.mark(`${mark}-start`)
    let cancelled = false

    // Summary first (aggregates only — paints metric cards quickly)
    api.getDashboardSummary(workspaceId, connectionId)
      .then((s) => {
        if (cancelled) return
        const next = {
          openTasks: s.openTasks,
          overdueTasks: s.overdueTasks,
          dueToday: s.dueToday,
          openRequests: s.openRequests,
          unreadBusiness: s.unreadBusiness,
        }
        setSummary(next)
        hasPaintedRef.current = true
        setLoading(false)
        performance.mark(`${mark}-summary`)
        try {
          performance.measure('dashboardSummaryPaintMs', `${mark}-start`, `${mark}-summary`)
          const entries = performance.getEntriesByName('dashboardSummaryPaintMs')
          const last = entries[entries.length - 1]
          if (last) console.info('dashboardSummaryPaintMs', { ms: Math.round(last.duration), soft })
          performance.clearMeasures('dashboardSummaryPaintMs')
          performance.clearMarks(`${mark}-summary`)
        } catch { /* ignore */ }
      })
      .catch(() => { if (!cancelled) setLoading(false) })

    // Secondary: My Tasks + Requests + recent mail (independent of summary)
    Promise.all([
      api.getTasks(workspaceId, connectionId, 1, 25, { view: 'MY', statusFilter: 'OPEN' }).catch(() => ({ tasks: [] as TaskListItem[] })),
      api.getTasks(workspaceId, connectionId, 1, 25, { view: 'REQUESTS', statusFilter: 'ALL' }).catch(() => ({ tasks: [] as TaskListItem[] })),
      api.getMessages(workspaceId, connectionId, 1, 6, { businessCategory: 'BUSINESS' }).catch(() => ({ messages: [] as MessageSummary[] })),
    ]).then(([my, reqs, m]) => {
      if (cancelled) return
      const merged = [...my.tasks, ...reqs.tasks]
      setTasks(merged)
      setRecentEmails(m.messages)
      hasPaintedRef.current = true
      setRefreshing(false)
      const prev = dashboardCache.get(cacheKey)
      dashboardCache.set(cacheKey, {
        summary: prev?.summary ?? summary ?? {
          openTasks: 0, overdueTasks: 0, dueToday: 0, openRequests: 0, unreadBusiness: 0,
        },
        tasks: merged,
        recentEmails: m.messages,
        at: Date.now(),
      })
      performance.mark(`${mark}-paint`)
      try {
        performance.measure('dashboardMountToUsefulPaintMs', `${mark}-start`, `${mark}-paint`)
        const entries = performance.getEntriesByName('dashboardMountToUsefulPaintMs')
        const last = entries[entries.length - 1]
        if (last) console.info('dashboardMountToUsefulPaintMs', { ms: Math.round(last.duration), soft })
        performance.clearMarks(`${mark}-start`)
        performance.clearMarks(`${mark}-paint`)
        performance.clearMeasures('dashboardMountToUsefulPaintMs')
      } catch { /* ignore */ }
    }).finally(() => {
      if (!cancelled) setRefreshing(false)
    })

    return () => { cancelled = true }
  }, [workspaceId, connectionId, cacheKey])

  useEffect(() => {
    if (!summary) return
    const prev = dashboardCache.get(cacheKey)
    dashboardCache.set(cacheKey, {
      summary,
      tasks: prev?.tasks ?? tasks,
      recentEmails: prev?.recentEmails ?? recentEmails,
      at: Date.now(),
    })
  }, [summary, cacheKey, tasks, recentEmails])

  if (!workspaceId) {
    return (
      <div className="empty-state" style={{ padding: 48 }}>
        <h3>Welcome to ForgeOps Inbox</h3>
        <p>Select a workspace to get started.</p>
      </div>
    )
  }

  if (loading && !hasPaintedRef.current) {
    return (
      <div style={{ padding: 8 }}>
        <h2 style={{ fontSize: 20, margin: '0 0 8px', fontWeight: 700 }}>Dashboard</h2>
        <p style={{ color: 'var(--fo-text-muted)', fontSize: 13 }}>Loading dashboard…</p>
      </div>
    )
  }

  /** Canonical Requests: requester is current user and assignee is someone else. */
  const isCanonicalRequest = (item: TaskListItem) => {
    const requesterId = item.task.requesterUserId
    const assigneeId = item.task.assigneeUserId
    if (!requesterId || !assigneeId || !currentUserId) return false
    return requesterId === currentUserId && assigneeId !== currentUserId
  }

  /** Legacy outbound-email heuristic (Sent) — labeled separately from Requests. */
  const isOutboundEmailTask = (item: TaskListItem) => {
    const sender = item.sourceMessage?.senderEmail?.toLowerCase()
    return !!sender && monitoredEmails.has(sender)
  }

  const myTasks = tasks.filter(
    (t) =>
      t.task.status !== 'CANCELLED' &&
      (currentUserId
        ? t.task.assigneeUserId === currentUserId
        : !isOutboundEmailTask(t))
  )
  const inboxTasks = myTasks.length > 0 || currentUserId ? myTasks : tasks.filter((t) => !isOutboundEmailTask(t))
  const requestTasks = tasks.filter(
    (t) =>
      t.task.status !== 'CANCELLED' &&
      (currentUserId ? isCanonicalRequest(t) : isOutboundEmailTask(t))
  )
  const openRequests = requestTasks.filter(t => t.task.status === 'OPEN' || t.task.status === 'IN_PROGRESS')

  const pinnedTasks = inboxTasks.filter(t => t.task.isPinned && t.task.status !== 'DONE')
  const overdueTasks = inboxTasks.filter(t => isOverdue(t.task.dueAt, t.task.status))
  const highPriorityTasks = inboxTasks.filter(t =>
    (t.task.priority === 'HIGH' || t.task.priority === 'URGENT') &&
    t.task.status !== 'DONE' &&
    !t.task.isPinned &&
    !isOverdue(t.task.dueAt, t.task.status)
  )
  const openCount = summary?.openTasks ?? inboxTasks.filter(t => t.task.status === 'OPEN' || t.task.status === 'IN_PROGRESS').length
  const dueTodayCount = summary?.dueToday ?? inboxTasks.filter(t => isDueToday(t.task.dueAt, t.task.status)).length
  const overdueCount = summary?.overdueTasks ?? overdueTasks.length
  const unreadBusinessCount = summary?.unreadBusiness ?? 0
  const openRequestsCount = summary?.openRequests ?? openRequests.length

  // New tasks: recently created open inbox tasks
  const newTasks = [...inboxTasks]
    .filter(t => t.task.status === 'OPEN' || t.task.status === 'IN_PROGRESS')
    .sort((a, b) => new Date(b.task.createdAt).getTime() - new Date(a.task.createdAt).getTime())

  // Requests shown: open first, then recent done
  const recentRequests = [...requestTasks]
    .sort((a, b) => {
      const aOpen = a.task.status === 'OPEN' || a.task.status === 'IN_PROGRESS' ? 0 : 1
      const bOpen = b.task.status === 'OPEN' || b.task.status === 'IN_PROGRESS' ? 0 : 1
      if (aOpen !== bOpen) return aOpen - bOpen
      return new Date(b.task.createdAt).getTime() - new Date(a.task.createdAt).getTime()
    })

  // Exclude sent/outbound mail (same rule as inbox All tab)
  const inboxBusinessEmails = recentEmails
    .filter(m => !monitoredEmails.has(m.senderEmail.toLowerCase()))
    .slice(0, 6)

  const priorityItems = [
    ...pinnedTasks,
    ...overdueTasks.filter(t => !t.task.isPinned),
    ...highPriorityTasks,
  ]
  // Dedupe by id while preserving order
  const seen = new Set<string>()
  const priorityTasks = priorityItems.filter(t => {
    if (seen.has(t.task.id)) return false
    seen.add(t.task.id)
    return true
  })

  const priorityTotal = priorityTasks.length

  const emptyState = (symbol: string, text: string) => (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '16px', textAlign: 'center' }}>
      <div style={{ fontSize: 28, opacity: 0.2, marginBottom: 6 }}>{symbol}</div>
      <p style={{ color: 'var(--fo-text-muted)', fontSize: 12, margin: 0 }}>{text}</p>
    </div>
  )

  const sectionHeader = (title: string, count: number | null, countColor: string, countBg: string, nav: Parameters<Props['onNavigate']>[0], linkLabel = 'View all →') => (
    <div style={{ padding: '12px 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--fo-text-brand)' }}>{title}</span>
        {count !== null && count > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: countBg, color: countColor }}>{count}</span>
        )}
      </div>
      <button onClick={() => onNavigate(nav)} style={{ background: 'none', border: 'none', fontSize: 11, color: 'var(--fo-info)', cursor: 'pointer', fontWeight: 600 }}>{linkLabel}</button>
    </div>
  )

  const taskRow = ({ task, sourceMessage }: TaskListItem, opts?: { hidePriority?: boolean; subtitle?: string }) => (
    <div key={task.id} style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px',
      borderBottom: `1px solid ${fo.borderSubtle}`, cursor: 'pointer',
      transition: 'background 0.15s',
    }}
      onClick={() => onNavigate('tasks')}
      onMouseOver={e => (e.currentTarget.style.background = 'var(--fo-bg-hover)')}
      onMouseOut={e => (e.currentTarget.style.background = '')}
    >
      <div style={{
        width: 3, height: 28, borderRadius: 2, flexShrink: 0,
        background: task.isPinned ? fo.warning : isOverdue(task.dueAt, task.status) ? fo.danger : task.priority === 'HIGH' || task.priority === 'URGENT' ? fo.warning : fo.info
      }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: task.status === 'DONE' ? fo.success : fo.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {task.isPinned && <span style={{ color: 'var(--fo-warning)', marginRight: 4, fontSize: 9 }}>●</span>}
          {task.status === 'DONE' && <span style={{ marginRight: 4 }}>✓</span>}
          {task.title}
        </div>
        <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {opts?.subtitle ?? sourceMessage?.senderEmail ?? '—'}
          {task.dueAt && (
            <span style={{ marginLeft: 8, color: isOverdue(task.dueAt, task.status) ? 'var(--fo-danger)' : 'var(--fo-text-muted)', fontWeight: isOverdue(task.dueAt, task.status) ? 600 : 400 }}>
              Due {formatDate(task.dueAt)}
            </span>
          )}
          {!task.dueAt && (
            <span style={{ marginLeft: 8, color: 'var(--fo-border-strong)' }}>{timeAgo(task.createdAt)}</span>
          )}
        </div>
      </div>
      {opts?.hidePriority ? <StatusBadge status={task.status} /> : <PriorityBadge priority={task.priority} />}
    </div>
  )

  const subHeader = (label: string, color: string, bg: string) => (
    <div style={{ fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: 0.8, padding: '8px 16px 4px', background: bg }}>{label}</div>
  )

  const metrics = [
    { label: 'Open Tasks', value: openCount, color: 'var(--fo-info)', bg: 'var(--fo-info-bg)', nav: 'tasks' as const },
    { label: 'Overdue', value: overdueCount, color: 'var(--fo-danger)', bg: 'var(--fo-danger-bg)', nav: 'tasks' as const },
    { label: 'Unread Business', value: unreadBusinessCount, color: 'var(--fo-accent)', bg: 'var(--fo-accent-soft)', nav: 'inbox' as const },
    { label: 'Requests', value: openRequestsCount, color: 'var(--fo-success)', bg: 'var(--fo-success-bg)', nav: 'tasks' as const },
    { label: 'Due Today', value: dueTodayCount, color: 'var(--fo-warning)', bg: 'var(--fo-warning-bg)', nav: 'tasks' as const },
  ]

  const phoneCard = isPhone ? { ...card, maxHeight: 280 } : card

  return (
    <div style={{
      height: '100%',
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      overflow: isPhone ? 'auto' : 'hidden',
    }}>
      <div style={{ flexShrink: 0, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h2 style={{ fontSize: 20, margin: '0 0 2px', fontWeight: 700, color: 'var(--fo-text-brand)', letterSpacing: '-0.3px' }}>Dashboard</h2>
          {refreshing && <span style={{ fontSize: 11, color: 'var(--fo-text-muted)' }}>Updating…</span>}
        </div>
        <p style={{ fontSize: 12, color: 'var(--fo-text-muted)', margin: 0 }}>Priority work, new tasks, requests, and recent business mail.</p>
      </div>

      <div style={{ flexShrink: 0, marginBottom: 12 }}>
        <AppearancePicker />
      </div>

      {/* Metrics */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: isPhone ? 'repeat(2, 1fr)' : 'repeat(5, 1fr)',
        gap: 10,
        marginBottom: 12,
        flexShrink: 0,
      }}>
        {metrics.map((stat, i) => (
          <div key={i} onClick={() => onNavigate(stat.nav)} style={{
            cursor: 'pointer', textAlign: 'center', padding: isPhone ? '12px 8px' : '14px 10px',
            borderRadius: 12, border: `1px solid ${fo.border}`,
            background: stat.value > 0 ? stat.bg : fo.bgSubtle,
            boxShadow: fo.shadow,
            transition: 'transform 0.15s, box-shadow 0.15s',
          }}
            onMouseOver={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = 'var(--fo-shadow-lg)' }}
            onMouseOut={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = 'var(--fo-shadow)' }}
          >
            <div style={{ fontSize: isPhone ? 24 : 28, fontWeight: 800, color: stat.value > 0 ? stat.color : fo.textDisabled, lineHeight: 1 }}>{stat.value}</div>
            <div style={{ fontSize: 10, color: 'var(--fo-text-muted)', marginTop: 6, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.6 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div style={{
        flex: 1,
        minHeight: 0,
        display: 'grid',
        gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr',
        gridTemplateRows: isPhone ? undefined : '1fr 1fr',
        gap: 12,
        overflow: isPhone ? 'visible' : 'hidden',
      }}>
        {/* Priority Tasks */}
        <div style={phoneCard}>
          {sectionHeader('Priority Tasks', priorityTotal, 'var(--fo-text-on-solid)', 'var(--fo-danger)', 'tasks')}

          {priorityTotal === 0 ? emptyState('✓', 'No priority tasks right now') : (
            <div style={cardBody}>
              {pinnedTasks.length > 0 && (
                <>
                  {subHeader('Pinned', 'var(--fo-warning)', 'var(--fo-warning-bg)')}
                  {pinnedTasks.map(t => taskRow(t))}
                </>
              )}
              {overdueTasks.filter(t => !t.task.isPinned).length > 0 && (
                <>
                  {subHeader('Overdue', 'var(--fo-danger)', 'var(--fo-danger-bg)')}
                  {overdueTasks.filter(t => !t.task.isPinned).map(t => taskRow(t))}
                </>
              )}
              {highPriorityTasks.length > 0 && (
                <>
                  {subHeader('High Priority', 'var(--fo-warning)', 'var(--fo-warning-bg)')}
                  {highPriorityTasks.map(t => taskRow(t))}
                </>
              )}
            </div>
          )}
        </div>

        {/* New Tasks */}
        <div style={phoneCard}>
          {sectionHeader('New Tasks', newTasks.length, 'var(--fo-info)', 'var(--fo-info-bg)', 'tasks')}

          {newTasks.length === 0 ? emptyState('📋', 'No new open tasks') : (
            <div style={cardBody}>
              {newTasks.map(item => taskRow(item, {
                subtitle: `${item.sourceMessage?.senderEmail ?? '—'} · ${timeAgo(item.task.createdAt)}`,
              }))}
            </div>
          )}
        </div>

        {/* Requests — tasks you created for someone else */}
        <div style={phoneCard}>
          {sectionHeader('Requests', openRequests.length, 'var(--fo-success)', 'var(--fo-success-bg)', 'tasks')}
          <p style={{ fontSize: 11, color: 'var(--fo-text-muted)', margin: '6px 16px 0', flexShrink: 0 }}>
            Tasks you requested from other people (not self-assigned).
          </p>

          {recentRequests.length === 0 ? emptyState('↗', 'No requests yet') : (
            <div style={cardBody}>
              {recentRequests.map(item => taskRow(item, {
                hidePriority: true,
                subtitle: item.task.assignee?.name || item.task.assignee?.email
                  ? `Assigned to ${item.task.assignee.name?.trim() || item.task.assignee.email} · ${timeAgo(item.task.createdAt)}`
                  : item.sourceMessage?.subject
                    ? item.sourceMessage.subject
                    : `Requested · ${timeAgo(item.task.createdAt)}`,
              }))}
            </div>
          )}
        </div>

        {/* Recent Business Emails */}
        <div style={phoneCard}>
          {sectionHeader('Recent Business Emails', inboxBusinessEmails.length, 'var(--fo-info)', 'var(--fo-info-bg)', 'inbox')}

          {inboxBusinessEmails.length === 0 ? emptyState('✉', 'No recent business emails') : (
            <div style={cardBody}>
              {inboxBusinessEmails.map(message => (
                <div key={message.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px',
                  borderBottom: '1px solid var(--fo-border-subtle)', cursor: 'pointer',
                  transition: 'background 0.15s',
                  background: message.isRead ? undefined : 'var(--fo-accent-soft)',
                  fontWeight: message.isRead ? 400 : 600,
                }}
                  onClick={() => onNavigate('inbox')}
                  onMouseOver={e => (e.currentTarget.style.background = 'var(--fo-bg-hover)')}
                  onMouseOut={e => (e.currentTarget.style.background = message.isRead ? '' : 'var(--fo-accent-soft)')}
                >
                  <div style={{
                    width: 3, height: 28, borderRadius: 2, flexShrink: 0,
                    background: message.isRead ? 'var(--fo-border-strong)' : 'var(--fo-info)'
                  }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: message.isRead ? 500 : 700, color: 'var(--fo-text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {message.subject ?? '(no subject)'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginTop: 2, fontWeight: 400 }}>
                      {message.senderName ?? message.senderEmail}
                      <span style={{ marginLeft: 8, color: 'var(--fo-border-strong)' }}>{timeAgo(message.receivedAt ?? message.sentAt)}</span>
                    </div>
                  </div>
                  {message.classification && (
                    <div style={{ flexShrink: 0 }}>
                      <TypeBadge type={message.classification.emailType} businessTypeKey={message.classification.businessTypeKey} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
