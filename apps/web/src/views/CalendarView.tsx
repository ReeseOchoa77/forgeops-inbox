import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type CalendarFeedItem } from '../api'

interface Props {
  workspaceId: string
  userRole: string
  currentUserId?: string
  onOpenTask?: (taskId: string) => void
  onOpenJob?: (jobId: string) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1)
}

function monthRange(month: Date): { from: string; to: string } {
  const from = new Date(month.getFullYear(), month.getMonth(), 1)
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1)
  return { from: from.toISOString(), to: to.toISOString() }
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dayKey(iso: string): string {
  return localDayKey(new Date(iso))
}

function typeColor(type: string): string {
  switch (type) {
    case 'TASK': return 'var(--fo-accent)'
    case 'BID_DUE': return 'var(--fo-danger)'
    case 'MEETING': return 'var(--fo-success)'
    case 'DEADLINE': return 'var(--fo-danger)'
    case 'NOTE': return 'var(--fo-warning)'
    default: return 'var(--fo-text-secondary)'
  }
}

function assigneeLabel(item: CalendarFeedItem): string | null {
  if (item.kind !== 'task') return null
  if (!item.assignee) return item.assigneeUserId == null ? 'Unassigned' : null
  return item.assignee.name?.trim() || item.assignee.email
}

export function CalendarView({ workspaceId, userRole, currentUserId, onOpenJob }: Props) {
  const isViewer = userRole === 'VIEWER'
  const canInspectWorkspace = userRole === 'OWNER' || userRole === 'ADMIN'
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()))
  /** ME | ALL | UNASSIGNED | userId — query identity; changing clears painted feed. */
  const [calendarFor, setCalendarFor] = useState('ME')
  const [items, setItems] = useState<CalendarFeedItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [editing, setEditing] = useState<CalendarFeedItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<'MEETING' | 'EVENT' | 'NOTE' | 'DEADLINE'>('EVENT')
  const [allDay, setAllDay] = useState(true)
  const [saving, setSaving] = useState(false)
  const [members, setMembers] = useState<
    Array<{ id: string; name: string | null; email: string }>
  >([])
  const requestIdRef = useRef(0)

  useEffect(() => {
    if (!canInspectWorkspace) return
    api
      .getTaskAssignees(workspaceId)
      .then((r) => setMembers(r.members.map((m) => ({ id: m.id, name: m.name, email: m.email }))))
      .catch(() => setMembers([]))
  }, [workspaceId, canInspectWorkspace])

  const load = useCallback(async () => {
    const reqId = ++requestIdRef.current
    setLoading(true)
    setError('')
    // Clear immediately so Kerri → Reese cannot flash stale Task chips.
    setItems([])
    try {
      const range = monthRange(cursor)
      const r = await api.getCalendar(workspaceId, range.from, range.to, calendarFor)
      if (reqId !== requestIdRef.current) return
      const merged: CalendarFeedItem[] = [
        ...r.events.map((e) => ({ ...e, kind: 'event' as const })),
        ...r.taskDueItems.map((t) => ({ ...t, kind: 'task' as const })),
        ...(r.bidDueItems ?? []).map((b) => ({ ...b, kind: 'bid_due' as const })),
      ]
      merged.sort((a, b) => a.startAt.localeCompare(b.startAt))
      setItems(merged)
    } catch (e) {
      if (reqId !== requestIdRef.current) return
      setError(e instanceof Error ? e.message : 'Failed to load calendar')
    } finally {
      if (reqId === requestIdRef.current) setLoading(false)
    }
  }, [workspaceId, cursor, calendarFor])

  useEffect(() => { void load() }, [load])

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarFeedItem[]>()
    for (const item of items) {
      const k = dayKey(item.startAt)
      const list = map.get(k) ?? []
      list.push(item)
      map.set(k, list)
    }
    return map
  }, [items])

  const cells = useMemo(() => {
    const first = startOfMonth(cursor)
    const startPad = first.getDay()
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
    const out: Array<{ key: string; date: Date | null; inMonth: boolean }> = []
    for (let i = 0; i < startPad; i++) out.push({ key: `pad-${i}`, date: null, inMonth: false })
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(cursor.getFullYear(), cursor.getMonth(), d)
      out.push({ key: localDayKey(date), date, inMonth: true })
    }
    while (out.length % 7 !== 0) out.push({ key: `end-${out.length}`, date: null, inMonth: false })
    return out
  }, [cursor])

  const selectedItems = selectedDay ? (byDay.get(selectedDay) ?? []) : []

  const calendarTitle = useMemo(() => {
    if (!canInspectWorkspace || calendarFor === 'ME') return 'My Calendar'
    if (calendarFor === 'ALL') return 'All users'
    if (calendarFor === 'UNASSIGNED') return 'Unassigned'
    const m = members.find((u) => u.id === calendarFor)
    return m ? (m.name?.trim() || m.email) : 'User calendar'
  }, [canInspectWorkspace, calendarFor, members])

  const showAssigneeOnTasks = calendarFor === 'ALL' || calendarFor === 'UNASSIGNED'

  const openCreateForDay = (key: string) => {
    if (isViewer) return
    setSelectedDay(key)
    setCreating(true)
    setEditing(null)
    setTitle('')
    setDescription('')
    setType('EVENT')
    setAllDay(true)
  }

  const openEdit = (item: CalendarFeedItem) => {
    if (item.kind !== 'event') return
    if (isViewer) return
    setCreating(false)
    setEditing(item)
    setTitle(item.title)
    setDescription(item.description ?? '')
    setType((item.type as typeof type) || 'EVENT')
    setAllDay(item.allDay)
  }

  const save = async () => {
    if (!title.trim() || !selectedDay) return
    setSaving(true)
    setError('')
    try {
      const startAt = new Date(`${selectedDay}T12:00:00.000Z`).toISOString()
      if (editing && editing.kind === 'event') {
        await api.updateCalendarEvent(workspaceId, editing.id, {
          title: title.trim(),
          description: description.trim() || null,
          startAt,
          allDay,
          type,
        })
      } else {
        await api.createCalendarEvent(workspaceId, {
          title: title.trim(),
          description: description.trim() || null,
          startAt,
          allDay,
          type,
        })
      }
      setCreating(false)
      setEditing(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!editing || editing.kind !== 'event') return
    if (!confirm('Delete this event?')) return
    setSaving(true)
    try {
      await api.deleteCalendarEvent(workspaceId, editing.id)
      setEditing(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed')
    } finally {
      setSaving(false)
    }
  }

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            Calendar{canInspectWorkspace && calendarFor !== 'ME' ? ` — ${calendarTitle}` : ''}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fo-text-muted)' }}>
            {canInspectWorkspace && calendarFor !== 'ME'
              ? `Viewing ${calendarTitle}. Task deadlines are user-scoped; Job Bid Due and events remain workspace-wide.`
              : 'My Calendar: your assigned Task due dates, plus workspace events and Bid Due.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {canInspectWorkspace && (
            <select
              aria-label="Calendar for"
              data-testid="calendar-for-select"
              value={calendarFor}
              onChange={(e) => setCalendarFor(e.target.value)}
              style={{
                padding: '6px 8px',
                fontSize: 12,
                border: '1px solid var(--fo-border)',
                borderRadius: 6,
                background: 'var(--fo-bg-card)',
                maxWidth: 220,
              }}
            >
              <option value="ME">Calendar for: My Calendar</option>
              <option value="ALL">Calendar for: All users</option>
              <option value="UNASSIGNED">Calendar for: Unassigned</option>
              {members
                .filter((m) => m.id !== currentUserId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    Calendar for: {m.name?.trim() || m.email}
                  </option>
                ))}
            </select>
          )}
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setCursor(addMonths(cursor, -1))}>Prev</button>
          <span style={{ fontSize: 14, fontWeight: 600, minWidth: 140, textAlign: 'center' }}>{monthLabel}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setCursor(addMonths(cursor, 1))}>Next</button>
          <button type="button" className="btn btn-sm" onClick={() => setCursor(startOfMonth(new Date()))}>Today</button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '8px 12px', background: 'var(--fo-danger-bg)', border: '1px solid var(--fo-danger-bg)', borderRadius: 4, fontSize: 13 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 12, minHeight: 0, flex: 1 }}>
        <div style={{ border: '1px solid var(--fo-border)', borderRadius: 8, background: 'var(--fo-bg-card)', overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--fo-border-subtle)', background: 'var(--fo-bg-subtle)' }}>
            {WEEKDAYS.map((d) => (
              <div key={d} style={{ padding: '8px 6px', fontSize: 11, fontWeight: 600, color: 'var(--fo-text-secondary)', textAlign: 'center' }}>{d}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', flex: 1, minHeight: 420 }}>
            {cells.map((cell) => {
              const key = cell.date ? localDayKey(cell.date) : cell.key
              const dayItems = cell.date ? (byDay.get(key) ?? []) : []
              const selected = selectedDay === key
              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!cell.date}
                  onClick={() => cell.date && setSelectedDay(key)}
                  onDoubleClick={() => cell.date && openCreateForDay(key)}
                  style={{
                    border: '1px solid var(--fo-bg-muted)',
                    background: selected ? 'var(--fo-accent-soft)' : cell.inMonth ? 'var(--fo-text-on-solid)' : 'var(--fo-bg-subtle)',
                    textAlign: 'left',
                    padding: 6,
                    minHeight: 84,
                    cursor: cell.date ? 'pointer' : 'default',
                    verticalAlign: 'top',
                  }}
                >
                  {cell.date && (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fo-text-primary)', marginBottom: 4 }}>{cell.date.getDate()}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {dayItems.slice(0, 3).map((item) => {
                          const who = showAssigneeOnTasks ? assigneeLabel(item) : null
                          return (
                            <div
                              key={`${item.kind}-${item.id}`}
                              style={{
                                fontSize: 10,
                                lineHeight: 1.2,
                                color: 'var(--fo-text-on-solid)',
                                background: typeColor(item.type),
                                borderRadius: 3,
                                padding: '1px 4px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                opacity: item.kind === 'task' && item.taskStatus === 'DONE' ? 0.65 : 1,
                              }}
                              title={who ? `${item.title} — ${who}` : item.title}
                            >
                              {item.type === 'TASK' ? 'Task: ' : ''}
                              {item.title}
                              {who ? ` · ${who}` : ''}
                            </div>
                          )
                        })}
                        {dayItems.length > 3 && (
                          <div style={{ fontSize: 10, color: 'var(--fo-text-muted)' }}>+{dayItems.length - 3} more</div>
                        )}
                      </div>
                    </>
                  )}
                </button>
              )
            })}
          </div>
          {loading && (
            <div style={{ padding: 8, fontSize: 12, color: 'var(--fo-text-muted)', borderTop: '1px solid var(--fo-border-subtle)' }}>Loading…</div>
          )}
        </div>

        <div style={{ border: '1px solid var(--fo-border)', borderRadius: 8, background: 'var(--fo-bg-card)', padding: 12, overflow: 'auto', minHeight: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 14 }}>{selectedDay ?? 'Select a day'}</h3>
            {!isViewer && selectedDay && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => openCreateForDay(selectedDay)}>
                Add
              </button>
            )}
          </div>

          {(creating || editing) && !isViewer && (
            <div style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--fo-border-subtle)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>{editing ? 'Edit event' : 'New event'}</div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                style={{ width: '100%', marginBottom: 8, padding: '6px 8px', border: '1px solid var(--fo-border)', borderRadius: 4, fontSize: 13 }}
              />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes"
                rows={3}
                style={{ width: '100%', marginBottom: 8, padding: '6px 8px', border: '1px solid var(--fo-border)', borderRadius: 4, fontSize: 13, resize: 'vertical' }}
              />
              <select
                value={type}
                onChange={(e) => setType(e.target.value as typeof type)}
                style={{ width: '100%', marginBottom: 8, padding: '6px 8px', border: '1px solid var(--fo-border)', borderRadius: 4, fontSize: 13 }}
              >
                <option value="EVENT">Event</option>
                <option value="MEETING">Meeting</option>
                <option value="NOTE">Note</option>
                <option value="DEADLINE">Deadline</option>
              </select>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginBottom: 10 }}>
                <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
                All day
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-sm btn-primary" disabled={saving || !title.trim()} onClick={() => void save()}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className="btn btn-sm btn-outline" onClick={() => { setCreating(false); setEditing(null) }}>
                  Cancel
                </button>
                {editing && (
                  <button type="button" className="btn btn-sm" style={{ color: 'var(--fo-danger)' }} onClick={() => void remove()}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          )}

          {selectedDay && selectedItems.length === 0 && !creating && !editing && (
            <p style={{ fontSize: 12, color: 'var(--fo-text-muted)', margin: 0 }}>No items. Double-click a day or press Add.</p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {selectedItems.map((item) => {
              const who = assigneeLabel(item)
              return (
                <div
                  key={`${item.kind}-${item.id}`}
                  style={{
                    border: '1px solid var(--fo-border-subtle)',
                    borderRadius: 6,
                    padding: 8,
                    borderLeft: `3px solid ${typeColor(item.type)}`,
                    opacity: item.kind === 'task' && item.taskStatus === 'DONE' ? 0.7 : 1,
                  }}
                >
                  <div style={{ fontSize: 11, color: 'var(--fo-text-muted)', marginBottom: 2 }}>
                    {item.type}
                    {item.kind === 'task' && item.taskStatus === 'DONE' ? ' · Completed' : ''}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{item.title}</div>
                  {who && item.kind === 'task' && (
                    <div style={{ fontSize: 11, color: 'var(--fo-text-secondary)', marginTop: 2 }}>
                      {who === 'Unassigned' ? 'Unassigned' : `Assigned to ${who}`}
                    </div>
                  )}
                  {item.description && (
                    <div style={{ fontSize: 12, color: 'var(--fo-text-secondary)', marginTop: 4 }}>{item.description}</div>
                  )}
                  {item.linkedJob && (
                    <button
                      type="button"
                      onClick={() => onOpenJob?.(item.linkedJob!.id)}
                      style={{
                        marginTop: 6,
                        border: '1px solid var(--fo-border)',
                        background: 'var(--fo-bg-subtle)',
                        borderRadius: 4,
                        fontSize: 11,
                        padding: '2px 6px',
                        cursor: onOpenJob ? 'pointer' : 'default',
                      }}
                    >
                      Job {item.linkedJob.jobNumber ?? item.linkedJob.name}
                    </button>
                  )}
                  {item.kind === 'event' && !isViewer && (
                    <div style={{ marginTop: 6 }}>
                      <button type="button" className="btn btn-sm btn-outline" onClick={() => openEdit(item)}>
                        Edit
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
