import { describe, expect, it } from 'vitest'
import type { Node } from '@xyflow/react'
import { mergeDerivedNodes, offsetSiblingPositions, roundPosition } from '../nodeState'

type TestNode = Node<Record<string, unknown>>

function node(id: string, x: number, y: number, extra: Partial<TestNode> = {}): TestNode {
  return { id, position: { x, y }, data: {}, ...extra }
}

describe('controlled node state helpers', () => {
  it('keeps live drag position while dragged node is preserved', () => {
    const previous = [node('a', 100, 100), node('b', 200, 200, { measured: { width: 300, height: 38 } })]
    const dragging = new Set(['b'])
    const live = new Map([['b', { x: 250, y: 260 }]])
    const derived = [node('a', 100, 100), node('b', 0, 0)]
    const merged = mergeDerivedNodes(previous, derived, dragging, live)
    expect(merged[0].position).toEqual({ x: 100, y: 100 })
    expect(merged[1].position).toEqual({ x: 250, y: 260 })
    expect(merged[1].dragging).toBe(true)
    expect(merged[1].measured).toEqual({ width: 300, height: 38 })
  })

  it('uses derived positions for non-dragged nodes and new nodes', () => {
    const previous = [node('a', 10, 10)]
    const derived = [node('a', 20, 30), node('b', 40, 50)]
    const merged = mergeDerivedNodes(previous, derived, new Set(), new Map())
    expect(merged.map((item) => item.position)).toEqual([
      { x: 20, y: 30 },
      { x: 40, y: 50 }
    ])
    expect(merged[0].dragging).toBeUndefined()
  })

  it('offsets sibling preview positions and rounds drop positions', () => {
    const siblings = new Map([['a', { x: 1.2, y: 2.8 }]])
    const result = offsetSiblingPositions(siblings, { x: 10, y: -4 })
    expect(result.get('a')?.x).toBeCloseTo(11.2, 6)
    expect(result.get('a')?.y).toBeCloseTo(-1.2, 6)
    expect(roundPosition({ x: 11.6, y: -1.2 })).toEqual({ x: 12, y: -1 })
  })
})
