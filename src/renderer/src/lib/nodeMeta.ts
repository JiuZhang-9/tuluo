import type { FileNode, NodeMeta } from '@shared/types'

export function metaForNode(
  metaMap: Record<string, NodeMeta>,
  node: FileNode
): NodeMeta | undefined {
  return metaMap[node.id] ?? metaMap[node.path]
}

export function migrateNodesMeta(
  metaMap: Record<string, NodeMeta>,
  nodes: FileNode[]
): { nodeMeta: Record<string, NodeMeta>; changed: boolean } {
  let changed = false
  const next = { ...metaMap }
  for (const node of nodes) {
    if (node.path === node.id) continue
    const legacy = next[node.path]
    if (!legacy) continue
    next[node.id] = { ...legacy, ...(next[node.id] ?? {}) }
    delete next[node.path]
    changed = true
  }
  return { nodeMeta: changed ? next : metaMap, changed }
}
