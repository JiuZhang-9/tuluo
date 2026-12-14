import type { FileNode } from '@shared/types'
import type { LayoutNode, TreeLayout } from './layout'

export interface SelectableEntry {
  /** React Flow node id (matches the layout node path). */
  layoutId: string
  /** Path stored in the app selection state (reference target paths for references). */
  path: string
  /** Real file/folder node behind the entry. */
  node: FileNode
  /** Layout geometry for the entry. */
  item: LayoutNode
}

export interface ReferenceTarget {
  targetPath: string
  targetNode: FileNode
}

export type ReferenceLookup = (layoutId: string) => ReferenceTarget | undefined

/**
 * Collect the currently visible, selectable nodes in layout order.
 * Excludes the root/current focus root, version stacks and notes.
 * References are mapped to their target path + real target node.
 */
export function collectSelectableEntries(
  layout: TreeLayout,
  basePath: string,
  lookupReference: ReferenceLookup
): SelectableEntry[] {
  const entries: SelectableEntry[] = []
  for (const item of layout.nodes) {
    const layoutId = item.node.path
    if (!layoutId || layoutId === basePath) continue
    if (layoutId.startsWith('stack:') || layoutId.startsWith('note:')) continue
    if (layoutId.startsWith('ref:')) {
      const reference = lookupReference(layoutId)
      if (!reference) continue
      entries.push({
        layoutId,
        path: reference.targetPath,
        node: reference.targetNode,
        item
      })
      continue
    }
    entries.push({ layoutId, path: layoutId, node: item.node, item })
  }
  // Reading order: left-to-right columns, top-to-bottom within a column.
  entries.sort(
    (a, b) =>
      a.item.x - b.item.x ||
      a.item.y - b.item.y ||
      a.item.depth - b.item.depth ||
      a.layoutId.localeCompare(b.layoutId)
  )
  return entries
}

export function visibleSelectablePaths(entries: SelectableEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.path))]
}

export interface MarqueeRect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface ScreenTransform {
  /** Screen coordinates of the flow container's top-left corner. */
  left: number
  top: number
  /** Current React Flow viewport transform. */
  x: number
  y: number
  zoom: number
}

export function nodeScreenRect(item: LayoutNode, transform: ScreenTransform): MarqueeRect {
  const left = transform.left + transform.x + item.x * transform.zoom
  const top = transform.top + transform.y + item.y * transform.zoom
  return {
    left,
    top,
    right: left + item.width * transform.zoom,
    bottom: top + item.height * transform.zoom
  }
}

export function marqueeHitLayoutIds(
  entries: SelectableEntry[],
  rect: MarqueeRect,
  transform: ScreenTransform
): string[] {
  const hits: string[] = []
  for (const entry of entries) {
    const bounds = nodeScreenRect(entry.item, transform)
    if (
      bounds.left < rect.right &&
      bounds.right > rect.left &&
      bounds.top < rect.bottom &&
      bounds.bottom > rect.top
    ) {
      hits.push(entry.layoutId)
    }
  }
  return hits
}

export function pathsForLayoutIds(entries: SelectableEntry[], layoutIds: Iterable<string>): string[] {
  const byId = new Map(entries.map((entry) => [entry.layoutId, entry.path]))
  const result: string[] = []
  for (const layoutId of layoutIds) {
    const path = byId.get(layoutId)
    if (path) result.push(path)
  }
  return [...new Set(result)]
}

export function rangeSelectionPaths(
  entries: SelectableEntry[],
  anchorPath: string | null,
  targetPath: string
): string[] | null {
  if (!anchorPath) return null
  const paths = entries.map((entry) => entry.path)
  const from = paths.indexOf(anchorPath)
  const to = paths.indexOf(targetPath)
  if (from < 0 || to < 0) return null
  const [start, end] = from <= to ? [from, to] : [to, from]
  return [...new Set(paths.slice(start, end + 1))]
}

export function mergeSelection(base: string[], added: string[]): string[] {
  return [...new Set([...base, ...added])]
}
