import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  api,
  type JobFabricationItem,
  type JobWorkPackage,
  type JobWorkPackageStatus,
  type JobWorkPackageSummary,
} from '../api'
import { formatHoursNumber, formatOverviewDate, formatQuantity, totalEstimatedHours } from '../job-overview-format'
import {
  JobTabLoadError,
  JobTabLoading,
  jobTabShouldShowLoadError,
} from '../job-tab-async-state'
import { useLatestRef } from '../use-latest-ref'
import {
  JobConfirmDialog,
  JobCrmField,
  JobCrmModal,
  JobCrmPrimaryButton,
  JobCrmSecondaryButton,
  jobCrmInputStyle,
} from '../components/JobCrmModal'

const STATUS_OPTIONS: Array<{ value: JobWorkPackageStatus; label: string }> = [
  { value: 'NOT_STARTED', label: 'Not started' },
  { value: 'DETAILING', label: 'Detailing' },
  { value: 'AWAITING_APPROVAL', label: 'Awaiting approval' },
  { value: 'FIELD_MEASURE', label: 'Field measure' },
  { value: 'READY_FOR_FABRICATION', label: 'Ready for fabrication' },
  { value: 'FABRICATING', label: 'Fabricating' },
  { value: 'READY_TO_SHIP', label: 'Ready to ship' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'INSTALLING', label: 'Installing' },
  { value: 'COMPLETE', label: 'Complete' },
  { value: 'ON_HOLD', label: 'On hold' },
]

const statusColor: Record<JobWorkPackageStatus, { bg: string; fg: string }> = {
  NOT_STARTED: { bg: 'var(--fo-bg-muted)', fg: 'var(--fo-text-secondary)' },
  DETAILING: { bg: 'var(--fo-accent-soft)', fg: 'var(--fo-accent)' },
  AWAITING_APPROVAL: { bg: 'var(--fo-warning-bg)', fg: 'var(--fo-warning)' },
  FIELD_MEASURE: { bg: 'var(--fo-warning-bg)', fg: 'var(--fo-warning)' },
  READY_FOR_FABRICATION: { bg: 'var(--fo-info-bg)', fg: 'var(--fo-info)' },
  FABRICATING: { bg: 'var(--fo-info-bg)', fg: 'var(--fo-info)' },
  READY_TO_SHIP: { bg: 'var(--fo-success-bg)', fg: 'var(--fo-success)' },
  DELIVERED: { bg: 'var(--fo-success-bg)', fg: 'var(--fo-success)' },
  INSTALLING: { bg: 'var(--fo-success-bg)', fg: 'var(--fo-success)' },
  COMPLETE: { bg: 'var(--fo-border)', fg: 'var(--fo-text-primary)' },
  ON_HOLD: { bg: 'var(--fo-danger-bg)', fg: 'var(--fo-danger)' },
}

type Draft = { name: string; quantity: string; hours: string }
const emptyDraft = (): Draft => ({ name: '', quantity: '1', hours: '' })

type Props = {
  workspaceId: string
  jobId: string
  canEdit: boolean
  isPhone: boolean
  onEstimatedHoursChange?: (hours: number) => void
  onSummaryChange?: (summary: JobWorkPackageSummary) => void
}

export function JobScopeView({
  workspaceId,
  jobId,
  canEdit,
  isPhone,
  onEstimatedHoursChange,
  onSummaryChange,
}: Props) {
  const [packages, setPackages] = useState<JobWorkPackage[]>([])
  const [items, setItems] = useState<JobFabricationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addingPackage, setAddingPackage] = useState(false)
  const [packageName, setPackageName] = useState('')
  const [packageParentId, setPackageParentId] = useState<string>('')
  const [addingItemFor, setAddingItemFor] = useState<string | 'unassigned' | null>(null)
  const [itemDraft, setItemDraft] = useState<Draft>(emptyDraft)
  const [renameTarget, setRenameTarget] = useState<{ pkg: JobWorkPackage; name: string } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<JobWorkPackage | null>(null)

  const onEstimatedHoursChangeRef = useLatestRef(onEstimatedHoursChange)
  const onSummaryChangeRef = useLatestRef(onSummaryChange)

  const applyScope = useCallback((scope: {
    packages: JobWorkPackage[]
    items: JobFabricationItem[]
    estimatedHours: number
    summary: JobWorkPackageSummary
  }) => {
    setPackages(scope.packages)
    setItems(scope.items)
    onEstimatedHoursChangeRef.current?.(scope.estimatedHours)
    onSummaryChangeRef.current?.(scope.summary)
  }, [onEstimatedHoursChangeRef, onSummaryChangeRef])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const scope = await api.getJobScope(workspaceId, jobId)
      applyScope(scope)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load scope')
    } finally {
      setLoading(false)
    }
  }, [workspaceId, jobId, applyScope])

  useEffect(() => {
    void load()
  }, [load])

  const roots = useMemo(
    () => packages.filter((p) => !p.parentId),
    [packages]
  )
  const childrenByParent = useMemo(() => {
    const map = new Map<string, JobWorkPackage[]>()
    for (const pkg of packages) {
      if (!pkg.parentId) continue
      const list = map.get(pkg.parentId) ?? []
      list.push(pkg)
      map.set(pkg.parentId, list)
    }
    return map
  }, [packages])

  const itemsByPackage = useMemo(() => {
    const map = new Map<string | null, JobFabricationItem[]>()
    for (const item of items) {
      const key = item.workPackageId ?? null
      const list = map.get(key) ?? []
      list.push(item)
      map.set(key, list)
    }
    return map
  }, [items])

  const createPackage = async () => {
    if (!packageName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await api.createJobWorkPackage(workspaceId, jobId, {
        name: packageName.trim(),
        parentId: packageParentId || null,
      })
      applyScope(res)
      setPackageName('')
      setPackageParentId('')
      setAddingPackage(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create package')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (packageId: string, status: JobWorkPackageStatus) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.updateJobWorkPackage(workspaceId, jobId, packageId, { status })
      applyScope(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update status')
    } finally {
      setBusy(false)
    }
  }

  const submitRename = async () => {
    if (!renameTarget) return
    const name = renameTarget.name.trim()
    if (!name || name === renameTarget.pkg.name) {
      setRenameTarget(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await api.updateJobWorkPackage(workspaceId, jobId, renameTarget.pkg.id, { name })
      applyScope(res)
      setRenameTarget(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to rename package')
    } finally {
      setBusy(false)
    }
  }

  const movePackage = async (packageId: string, direction: -1 | 1) => {
    const ordered = packages.map((p) => p.id)
    const index = ordered.indexOf(packageId)
    const swapWith = index + direction
    if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return
    const next = [...ordered]
    const tmp = next[index]!
    next[index] = next[swapWith]!
    next[swapWith] = tmp
    setBusy(true)
    setError(null)
    try {
      const res = await api.reorderJobWorkPackages(workspaceId, jobId, next)
      applyScope(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reorder packages')
    } finally {
      setBusy(false)
    }
  }

  const openDeletePackage = (pkg: JobWorkPackage) => {
    if (pkg.childCount > 0) {
      setError('Move or delete child packages first.')
      return
    }
    setDeleteTarget(pkg)
  }

  const confirmDeletePackage = async () => {
    if (!deleteTarget) return
    setBusy(true)
    setError(null)
    try {
      const res = await api.deleteJobWorkPackage(workspaceId, jobId, deleteTarget.id)
      applyScope(res)
      setDeleteTarget(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete package')
    } finally {
      setBusy(false)
    }
  }

  const assignItem = async (itemId: string, workPackageId: string | null) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.assignFabricationItemWorkPackage(workspaceId, jobId, itemId, workPackageId)
      applyScope(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to move item')
    } finally {
      setBusy(false)
    }
  }

  const addItem = async (workPackageId: string | null) => {
    const quantity = Number(itemDraft.quantity)
    const estimatedHoursPerPiece = Number(itemDraft.hours)
    if (!itemDraft.name.trim() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(estimatedHoursPerPiece) || estimatedHoursPerPiece < 0) {
      setError('Enter a name, quantity, and hours per piece.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await api.createJobFabricationItem(workspaceId, jobId, {
        name: itemDraft.name.trim(),
        quantity,
        estimatedHoursPerPiece,
      })
      let scope = {
        packages,
        items: created.items,
        estimatedHours: created.estimatedHours,
        summary: { total: packages.length, byStatus: [], active: [] } as JobWorkPackageSummary,
      }
      const newItem = created.items.find((i) => !items.some((old) => old.id === i.id))
      if (newItem && workPackageId) {
        scope = await api.assignFabricationItemWorkPackage(workspaceId, jobId, newItem.id, workPackageId)
      } else {
        const full = await api.getJobScope(workspaceId, jobId)
        scope = full
      }
      applyScope(scope)
      setItemDraft(emptyDraft())
      setAddingItemFor(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add item')
    } finally {
      setBusy(false)
    }
  }

  const removeItem = async (itemId: string) => {
    setBusy(true)
    setError(null)
    try {
      await api.deleteJobFabricationItem(workspaceId, jobId, itemId)
      const scope = await api.getJobScope(workspaceId, jobId)
      applyScope(scope)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove item')
    } finally {
      setBusy(false)
    }
  }

  const renderItems = (packageId: string | null) => {
    const rows = itemsByPackage.get(packageId) ?? []
    if (rows.length === 0 && addingItemFor !== (packageId ?? 'unassigned')) {
      return <div style={{ fontSize: 12, color: 'var(--fo-text-muted)', padding: '4px 0 8px' }}>No fabrication items</div>
    }
    return (
      <div style={{ marginTop: 6 }}>
        {!isPhone && rows.length > 0 && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1.4fr 70px 90px 80px 1fr auto',
            gap: 8,
            fontSize: 10,
            color: 'var(--fo-text-muted)',
            fontWeight: 600,
            padding: '0 0 4px',
          }}>
            <div>Item</div>
            <div>Qty</div>
            <div>Hrs / pc</div>
            <div>Total hrs</div>
            <div>Package</div>
            <div />
          </div>
        )}
        {rows.map((item) => (
          <div
            key={item.id}
            style={{
              display: 'grid',
              gridTemplateColumns: isPhone ? '1fr' : '1.4fr 70px 90px 80px 1fr auto',
              gap: 8,
              fontSize: 12,
              padding: '6px 0',
              borderBottom: '1px solid var(--fo-bg-nested)',
              alignItems: 'center',
            }}
          >
            <div style={{ fontWeight: 500 }}>{item.name}</div>
            <div>{formatQuantity(item.quantity)}</div>
            <div>{formatHoursNumber(item.estimatedHoursPerPiece)}</div>
            <div>{formatHoursNumber(item.totalHours)}</div>
            {canEdit ? (
              <select
                value={item.workPackageId ?? ''}
                disabled={busy}
                onChange={(e) => void assignItem(item.id, e.target.value || null)}
                style={{ fontSize: 11, padding: '3px 6px', borderRadius: 4, border: '1px solid var(--fo-border-strong)' }}
              >
                <option value="">Unassigned</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            ) : (
              <div style={{ color: 'var(--fo-text-secondary)' }}>
                {packages.find((p) => p.id === item.workPackageId)?.name ?? 'Unassigned'}
              </div>
            )}
            {canEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void removeItem(item.id)}
                style={{ background: 'none', border: '1px solid var(--fo-border)', borderRadius: 4, fontSize: 11, color: 'var(--fo-danger)', padding: '2px 6px', cursor: 'pointer' }}
              >
                Delete
              </button>
            )}
          </div>
        ))}
      </div>
    )
  }

  const renderPackage = (pkg: JobWorkPackage, depth: number) => {
    const colors = statusColor[pkg.status]
    const kids = childrenByParent.get(pkg.id) ?? []
    return (
      <div key={pkg.id} style={{ marginBottom: 12, marginLeft: depth ? 16 : 0 }}>
        <div style={{
          border: '1px solid var(--fo-border)',
          borderRadius: 8,
          padding: 12,
          background: 'var(--fo-bg-card)',
        }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 700, flex: 1, minWidth: 120 }}>{pkg.name}</div>
            {canEdit ? (
              <select
                value={pkg.status}
                disabled={busy}
                onChange={(e) => void changeStatus(pkg.id, e.target.value as JobWorkPackageStatus)}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: 12,
                  border: '1px solid transparent',
                  background: colors.bg,
                  color: colors.fg,
                }}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            ) : (
              <span style={{
                fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 12,
                background: colors.bg, color: colors.fg,
              }}>
                {pkg.statusLabel}
              </span>
            )}
            <span style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>
              {pkg.itemCount} item{pkg.itemCount === 1 ? '' : 's'} · {formatHoursNumber(pkg.estimatedHours)} hrs
            </span>
            {(pkg.procurementItemCount ?? 0) > 0 && (
              <span style={{
                fontSize: 11,
                color: (pkg.procurementAtRiskCount ?? 0) > 0 ? 'var(--fo-danger)' : 'var(--fo-text-secondary)',
                fontWeight: (pkg.procurementAtRiskCount ?? 0) > 0 ? 600 : 400,
              }}>
                {pkg.procurementItemCount} procurement
                {(pkg.procurementAtRiskCount ?? 0) > 0
                  ? ` · ${pkg.procurementAtRiskCount} at risk`
                  : ''}
              </span>
            )}
            {(pkg.deliveryCount ?? 0) > 0 && (
              <span style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>
                {pkg.deliveryCount} deliver{pkg.deliveryCount === 1 ? 'y' : 'ies'}
                {pkg.lastDeliveryDate
                  ? ` · Last ${formatOverviewDate(pkg.lastDeliveryDate)}`
                  : ''}
              </span>
            )}
            {pkg.nextMilestone && (
              <span style={{
                fontSize: 11,
                color: pkg.nextMilestone.overdue ? 'var(--fo-danger)' : 'var(--fo-text-secondary)',
                fontWeight: pkg.nextMilestone.overdue ? 600 : 400,
              }}>
                Next: {pkg.nextMilestone.name}
                {pkg.nextMilestone.plannedDate
                  ? ` · ${formatOverviewDate(`${pkg.nextMilestone.plannedDate}T00:00:00.000Z`)}`
                  : ' · Date not set'}
              </span>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRenameTarget({ pkg, name: pkg.name })}
                  style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void movePackage(pkg.id, -1)}
                  style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void movePackage(pkg.id, 1)}
                  style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
                  title="Move down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAddingItemFor(pkg.id)
                    setItemDraft(emptyDraft())
                  }}
                  style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
                >
                  + Item
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openDeletePackage(pkg)}
                  style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border)', color: 'var(--fo-danger)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
                >
                  Delete
                </button>
              </>
            )}
          </div>
          {addingItemFor === pkg.id && (
            <ItemDraft
              draft={itemDraft}
              setDraft={setItemDraft}
              busy={busy}
              onSave={() => void addItem(pkg.id)}
              onCancel={() => setAddingItemFor(null)}
            />
          )}
          {renderItems(pkg.id)}
        </div>
        {kids.map((child) => renderPackage(child, depth + 1))}
      </div>
    )
  }

  if (loading) {
    return <JobTabLoading label="Loading scope…" />
  }

  if (jobTabShouldShowLoadError(loading, error, packages.length > 0 || items.length > 0)) {
    return <JobTabLoadError message={error!} onRetry={() => void load()} />
  }

  const unassigned = itemsByPackage.get(null) ?? []
  const jobHours = totalEstimatedHours(items)

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, color: 'var(--fo-text-secondary)' }}>
          {packages.length} package{packages.length === 1 ? '' : 's'} · {items.length} item{items.length === 1 ? '' : 's'} · {formatHoursNumber(jobHours)} est. hrs
        </div>
        <span style={{ flex: 1 }} />
        {canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAddingPackage((v) => !v)}
            style={{
              padding: '6px 12px', fontSize: 12, fontWeight: 600, borderRadius: 6,
              border: '1px solid var(--fo-btn-primary-bg)', background: 'var(--fo-btn-primary-bg)', color: 'var(--fo-text-on-solid)', cursor: 'pointer',
            }}
          >
            {addingPackage ? 'Cancel' : '+ Work Package'}
          </button>
        )}
      </div>

      {error && (
        <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 6, background: 'var(--fo-danger-bg)', color: 'var(--fo-danger)', fontSize: 13 }}>
          {error}
        </div>
      )}

      {addingPackage && (
        <div style={{ marginBottom: 12, padding: 12, border: '1px solid var(--fo-border)', borderRadius: 8, background: 'var(--fo-bg-subtle)' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              placeholder="Package name (e.g. Stair A)"
              style={{ flex: 1, minWidth: 160, padding: '7px 10px', border: '1px solid var(--fo-border-strong)', borderRadius: 6, fontSize: 13 }}
            />
            <select
              value={packageParentId}
              onChange={(e) => setPackageParentId(e.target.value)}
              style={{ padding: '7px 10px', border: '1px solid var(--fo-border-strong)', borderRadius: 6, fontSize: 12 }}
            >
              <option value="">No parent</option>
              {roots.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !packageName.trim()}
              onClick={() => void createPackage()}
              style={{
                padding: '7px 14px', borderRadius: 6, border: 'none', background: 'var(--fo-info)', color: 'var(--fo-text-on-solid)',
                fontSize: 12, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              Create
            </button>
          </div>
        </div>
      )}

      {roots.length === 0 && (
        <div style={{ padding: 28, textAlign: 'center', color: 'var(--fo-text-muted)', fontSize: 13, border: '1px dashed var(--fo-border)', borderRadius: 8, marginBottom: 12 }}>
          No work packages yet. Create packages to organize fabrication scope by area, stair, rails, etc.
        </div>
      )}

      {roots.map((pkg) => renderPackage(pkg, 0))}

      <div style={{ border: '1px solid var(--fo-border)', borderRadius: 8, padding: 12, background: 'var(--fo-bg-subtle)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Unassigned</div>
          <span style={{ fontSize: 11, color: 'var(--fo-text-secondary)' }}>
            {unassigned.length} item{unassigned.length === 1 ? '' : 's'} · {formatHoursNumber(totalEstimatedHours(unassigned))} hrs
          </span>
          <span style={{ flex: 1 }} />
          {canEdit && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAddingItemFor('unassigned')
                setItemDraft(emptyDraft())
              }}
              style={{ fontSize: 11, padding: '3px 8px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}
            >
              + Item
            </button>
          )}
        </div>
        {addingItemFor === 'unassigned' && (
          <ItemDraft
            draft={itemDraft}
            setDraft={setItemDraft}
            busy={busy}
            onSave={() => void addItem(null)}
            onCancel={() => setAddingItemFor(null)}
          />
        )}
        {renderItems(null)}
      </div>

      <JobCrmModal
        title="Rename work package"
        open={renameTarget != null}
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <JobCrmSecondaryButton onClick={() => setRenameTarget(null)} disabled={busy}>
              Cancel
            </JobCrmSecondaryButton>
            <JobCrmPrimaryButton
              onClick={() => void submitRename()}
              disabled={busy || !renameTarget?.name.trim()}
            >
              Save
            </JobCrmPrimaryButton>
          </>
        }
      >
        <JobCrmField label="Name" required>
          <input
            style={jobCrmInputStyle}
            value={renameTarget?.name ?? ''}
            onChange={(e) =>
              setRenameTarget((prev) => (prev ? { ...prev, name: e.target.value } : prev))
            }
          />
        </JobCrmField>
      </JobCrmModal>

      <JobConfirmDialog
        open={deleteTarget != null}
        title="Delete work package"
        message={
          deleteTarget
            ? deleteTarget.itemCount > 0
              ? `Delete “${deleteTarget.name}”? ${deleteTarget.itemCount} fabrication item(s) will become Unassigned. Packages with milestones cannot be deleted.`
              : `Delete “${deleteTarget.name}”?`
            : ''
        }
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void confirmDeletePackage()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}

function ItemDraft({
  draft,
  setDraft,
  busy,
  onSave,
  onCancel,
}: {
  draft: Draft
  setDraft: (d: Draft) => void
  busy: boolean
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0', alignItems: 'center' }}>
      <input
        value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        placeholder="Item name"
        style={{ flex: 1, minWidth: 120, padding: '5px 8px', fontSize: 12, border: '1px solid var(--fo-border-strong)', borderRadius: 4 }}
      />
      <input
        value={draft.quantity}
        onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
        placeholder="Qty"
        style={{ width: 64, padding: '5px 8px', fontSize: 12, border: '1px solid var(--fo-border-strong)', borderRadius: 4 }}
      />
      <input
        value={draft.hours}
        onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
        placeholder="Hrs/pc"
        style={{ width: 72, padding: '5px 8px', fontSize: 12, border: '1px solid var(--fo-border-strong)', borderRadius: 4 }}
      />
      <button type="button" disabled={busy} onClick={onSave} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 4, border: 'none', background: 'var(--fo-info)', color: 'var(--fo-text-on-solid)', cursor: 'pointer' }}>
        Add
      </button>
      <button type="button" onClick={onCancel} style={{ fontSize: 11, padding: '5px 10px', borderRadius: 4, border: '1px solid var(--fo-border-strong)', background: 'var(--fo-bg-card)', cursor: 'pointer' }}>
        Cancel
      </button>
    </div>
  )
}

export function WorkPackageOverviewSummary({
  summary,
}: {
  summary: JobWorkPackageSummary | null | undefined
}) {
  if (!summary || summary.total === 0) {
    return (
      <div style={{ background: 'var(--fo-bg-card)', border: '1px solid var(--fo-border)', borderRadius: 8, padding: 16, marginTop: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fo-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
          Work Packages
        </div>
        <div style={{ fontSize: 13, color: 'var(--fo-text-muted)' }}>No work packages yet. Manage them on the Scope tab.</div>
      </div>
    )
  }
  return (
    <div style={{ background: 'var(--fo-bg-card)', border: '1px solid var(--fo-border)', borderRadius: 8, padding: 16, marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fo-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
        Work Packages ({summary.total})
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: summary.active.length ? 10 : 0 }}>
        {summary.byStatus.map((row) => (
          <span
            key={row.status}
            style={{
              fontSize: 11,
              padding: '3px 8px',
              borderRadius: 12,
              background: statusColor[row.status].bg,
              color: statusColor[row.status].fg,
              fontWeight: 600,
            }}
          >
            {row.label} · {row.count}
          </span>
        ))}
      </div>
      {summary.active.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--fo-text-primary)', lineHeight: 1.5 }}>
          {summary.active.map((row) => (
            <div key={row.id}>
              <strong>{row.name}</strong>
              <span style={{ color: 'var(--fo-text-secondary)' }}> — {row.statusLabel}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
