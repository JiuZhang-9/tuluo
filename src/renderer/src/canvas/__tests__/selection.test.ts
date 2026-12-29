import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import { buildLayout } from '../layout'
import {
  collectSelectableEntries,
  marqueeHitLayoutIds,
  mergeSelection,
  pathsForLayoutIds,
  rangeSelectionPaths,
  visibleSelectablePaths
} from '../selection'

function file(name: string, parentPath: string, isDirectory = false): FileNode {
  const path = parentPath ? `${parentPath}/${name}` : `/${name}`
  return {
    id: `test:${path}`,
    path,
    name,
    parentPath,
    isDirectory,
    kind: isDirectory ? 'folder' : 'text',
    ext: isDirectory ? '' : '.txt',
    size: 0,
    mtimeMs: 0
  }
}

function sample() {
  const root = file('root', '', true)
  const alpha = file('alpha', root.path, true)
  const beta = file('beta', root.path)
  const target = file('target.txt', '/elsewhere')
  const refNode = { ...target, id: 'ref:1', path: 'ref:1', parentPath: alpha.path, name: 'target.txt' }
  const layout = buildLayout(
    root,
    {
      [root.path]: [alpha, beta],
      [alpha.path]: [refNode]
    },
    { [root.path]: true, [alpha.path]: true },
    {}
  )
  const entries = collectSelectableEntries(layout, root.path, (id) =>
    id === 'ref:1' ? { targetPath: target.path, targetNode: target } : undefined
  )
  return { root, alpha, beta, target, layout, entries }
}

describe('canvas selection helpers', () => {
  it('collects visible entries in layout order and maps references to target paths', () => {
    const { root, alpha, beta, target, entries } = sample()
    expect(entries.map((entry) => entry.path)).toEqual([alpha.path, beta.path, target.path])
    expect(entries.every((entry) => entry.layoutId !== root.path)).toBe(true)
    expect(visibleSelectablePaths(entries)).toEqual([alpha.path, beta.path, target.path])
    expect(entries[2].node).toEqual(target)
  })

  it('finds nodes intersecting a screen-space marquee', () => {
    const { alpha, beta, target, layout, entries } = sample()
    const alphaItem = layout.byPath.get(alpha.path)!
    const betaItem = layout.byPath.get(beta.path)!
    const targetItem = layout.byPath.get('ref:1')!
    const transform = { left: 100, top: 50, x: 0, y: 0, zoom: 1 }
    const alphaRect = {
      left: 100 + alphaItem.x,
      top: 50 + alphaItem.y,
      right: 100 + alphaItem.x + alphaItem.width,
      bottom: 50 + alphaItem.y + alphaItem.height
    }
    const betaRect = {
      left: 100 + betaItem.x,
      top: 50 + betaItem.y,
      right: 100 + betaItem.x + betaItem.width,
      bottom: 50 + betaItem.y + betaItem.height
    }
    const targetRect = {
      left: 100 + targetItem.x,
      top: 50 + targetItem.y,
      right: 100 + targetItem.x + targetItem.width,
      bottom: 50 + targetItem.y + targetItem.height
    }
    const rect = {
      left: alphaRect.left + 10,
      top: betaRect.top + 2,
      right: betaRect.right - 4,
      bottom: betaRect.top + 12
    }
    const hits = marqueeHitLayoutIds(entries, rect, transform)
    expect(hits).toContain(beta.path)
    expect(hits).not.toContain(alpha.path)
    expect(hits).not.toContain(target.path)
    expect(targetRect.left).toBeGreaterThan(betaRect.right)
  })

  it('handles zoomed transforms and zero-size clicks', () => {
    const { beta, layout, entries } = sample()
    const betaItem = layout.byPath.get(beta.path)!
    const transform = { left: 0, top: 0, x: 20, y: 30, zoom: 2 }
    const point = {
      left: 20 + betaItem.x * 2 + 5,
      top: 30 + betaItem.y * 2 + 5,
      right: 20 + betaItem.x * 2 + 6,
      bottom: 30 + betaItem.y * 2 + 6
    }
    expect(marqueeHitLayoutIds(entries, point, transform)).toEqual([beta.path])
  })

  it('builds ranges with a fixed anchor and maps layout ids to unique paths', () => {
    const { alpha, beta, target, entries } = sample()
    expect(rangeSelectionPaths(entries, alpha.path, beta.path)).toEqual([
      alpha.path,
      beta.path
    ])
    expect(rangeSelectionPaths(entries, beta.path, target.path)).toEqual([
      beta.path,
      target.path
    ])
    expect(rangeSelectionPaths(entries, beta.path, alpha.path)).toEqual([
      alpha.path,
      beta.path
    ])
    expect(rangeSelectionPaths(entries, null, beta.path)).toBeNull()
    expect(pathsForLayoutIds(entries, ['ref:1', alpha.path])).toEqual([
      target.path,
      alpha.path
    ])
    expect(mergeSelection([alpha.path], [target.path, alpha.path])).toEqual([
      alpha.path,
      target.path
    ])
  })
})
