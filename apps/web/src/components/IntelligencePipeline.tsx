import type { CSSProperties } from 'react'

export type PipelineNodeDto = {
  id: string
  kind: string
  label: string
  description?: string
}

export type PipelineEdgeDto = {
  from: string
  to: string
  label?: string
}

/** Generic renderer — consumes registry pipeline metadata only. */
export function IntelligencePipelineView({
  nodes,
  edges,
}: {
  nodes: PipelineNodeDto[]
  edges: PipelineEdgeDto[]
}) {
  if (!nodes.length) {
    return <div style={{ color: 'var(--fo-text-muted)', fontSize: 13 }}>No pipeline metadata.</div>
  }

  const children = new Map<string, PipelineEdgeDto[]>()
  for (const e of edges) {
    const list = children.get(e.from) ?? []
    list.push(e)
    children.set(e.from, list)
  }
  const targets = new Set(edges.map((e) => e.to))
  const roots = nodes.filter((n) => !targets.has(n.id))
  const start = roots[0] ?? nodes[0]!

  const ordered: Array<{ node: PipelineNodeDto; edgeLabel?: string }> = []
  const visited = new Set<string>()
  const walk = (id: string, edgeLabel?: string) => {
    if (visited.has(id)) return
    visited.add(id)
    const node = nodes.find((n) => n.id === id)
    if (!node) return
    ordered.push({ node, edgeLabel })
    const outs = children.get(id) ?? []
    for (const edge of outs) walk(edge.to, edge.label)
  }
  walk(start.id)
  for (const n of nodes) {
    if (!visited.has(n.id)) ordered.push({ node: n })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, maxWidth: 520 }}>
      {ordered.map((row, i) => (
        <div key={row.node.id}>
          {i > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '2px 0' }}>
              <div style={{ width: 2, height: 14, background: 'var(--fo-border-strong)' }} />
              {row.edgeLabel ? (
                <span style={{ fontSize: 11, color: 'var(--fo-text-secondary)', margin: '2px 0' }}>{row.edgeLabel}</span>
              ) : null}
              <div style={{ width: 2, height: 14, background: 'var(--fo-border-strong)' }} />
            </div>
          )}
          <div style={nodeCard(row.node.kind)}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.4, color: 'var(--fo-text-secondary)', textTransform: 'uppercase' }}>
              {row.node.kind}
            </div>
            <div style={{ fontSize: 14, fontWeight: 650, color: 'var(--fo-text-primary)', marginTop: 2 }}>{row.node.label}</div>
            {row.node.description ? (
              <div style={{ fontSize: 12, color: 'var(--fo-text-secondary)', marginTop: 4 }}>{row.node.description}</div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}

function nodeCard(kind: string): CSSProperties {
  const accent =
    kind === 'MODEL'
      ? 'var(--fo-info-bg)'
      : kind === 'MARKER' || kind === 'RULE'
        ? 'var(--fo-success-bg)'
        : kind === 'DECISION'
          ? 'var(--fo-warning-bg)'
          : kind === 'PERSISTENCE'
            ? 'var(--fo-accent-soft)'
            : 'var(--fo-bg-subtle)'
  return {
    border: '1px solid var(--fo-border)',
    borderRadius: 8,
    padding: '10px 12px',
    background: accent,
  }
}
