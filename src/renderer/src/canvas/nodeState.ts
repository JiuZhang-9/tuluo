import type { Node, XYPosition } from '@xyflow/react'

/**
 * Merge freshly derived layout nodes into the live controlled node list.
 * Nodes currently being dragged keep their live pointer position (and measured
 * dimensions), so background layout/state updates cannot yank them mid-drag.
 */
export function mergeDerivedNodes<NodeType extends Node>(
  previous: NodeType[],
  derived: NodeType[],
  draggingIds: ReadonlySet<string>,
  livePositions: ReadonlyMap<string, XYPosition>
): NodeType[] {
  if (previous.length === 0) return derived
  const previousById = new Map(previous.map((node) => [node.id, node]))
  return derived.map((node) => {
    const old = previousById.get(node.id)
    if (!old) return node
    const live = draggingIds.has(node.id) ? livePositions.get(node.id) : undefined
    const merged = { ...node } as NodeType
    if (live) {
      merged.position = { x: live.x, y: live.y }
      merged.dragging = true
    }
    if (old.measured && !merged.measured) {
      merged.measured = old.measured
    }
    return merged
  })
}

/** Compute the offset positions for sibling nodes while a multi-selection is dragged. */
export function offsetSiblingPositions(
  siblings: ReadonlyMap<string, XYPosition>,
  delta: XYPosition
): Map<string, XYPosition> {
  const result = new Map<string, XYPosition>()
  for (const [id, position] of siblings) {
    result.set(id, { x: position.x + delta.x, y: position.y + delta.y })
  }
  return result
}

export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

export function roundPosition(position: XYPosition): XYPosition {
  return { x: Math.round(position.x), y: Math.round(position.y) }
}
