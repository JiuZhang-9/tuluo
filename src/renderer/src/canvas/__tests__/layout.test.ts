import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import { buildLayout, DIR_HEIGHT, FILE_HEIGHT, H_GAP, NODE_WIDTH, ROOT_WIDTH, V_GAP } from '../layout'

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

describe('buildLayout', () => {
  it('keeps siblings at the same depth from overlapping vertically', () => {
    const root = file('root', '', true)
    const alpha = file('alpha', root.path, true)
    const beta = file('beta', root.path, true)
    const gamma = file('gamma', root.path, true)
    const alphaFile = file('one.txt', alpha.path)
    const betaFileA = file('a.txt', beta.path)
    const betaFileB = file('b.txt', beta.path)
    const gammaFile = file('two.txt', gamma.path)

    const childrenByDir: Record<string, FileNode[]> = {
      [root.path]: [alpha, beta, gamma],
      [alpha.path]: [alphaFile],
      [beta.path]: [betaFileA, betaFileB],
      [gamma.path]: [gammaFile]
    }
    const expanded = { [root.path]: true as const, [alpha.path]: true as const, [beta.path]: true as const, [gamma.path]: true as const }

    const layout = buildLayout(root, childrenByDir, expanded, {})
    const columns = new Map<number, Array<{ y: number; height: number }>>()
    for (const layoutNode of layout.nodes) {
      const column = columns.get(layoutNode.x) ?? []
      column.push({ y: layoutNode.y, height: layoutNode.height })
      columns.set(layoutNode.x, column)
    }

    for (const column of columns.values()) {
      column.sort((a, b) => a.y - b.y)
      for (let index = 1; index < column.length; index += 1) {
        const previous = column[index - 1]
        const current = column[index]
        expect(current.y).toBeGreaterThanOrEqual(previous.y + previous.height + V_GAP - 0.01)
      }
    }

    expect(layout.nodes.length).toBe(8)
  })

  it('centers a directory vertically when it has a single shorter child', () => {
    const root = file('root', '', true)
    const folder = file('folder', root.path, true)
    const child = file('child.txt', folder.path)

    const layout = buildLayout(
      root,
      { [root.path]: [folder], [folder.path]: [child] },
      { [root.path]: true, [folder.path]: true },
      {}
    )

    const folderNode = layout.byPath.get(folder.path)
    const childNode = layout.byPath.get(child.path)
    expect(folderNode).toBeDefined()
    expect(childNode).toBeDefined()
    if (!folderNode || !childNode) return

    expect(folderNode.height).toBe(DIR_HEIGHT)
    expect(childNode.height).toBe(FILE_HEIGHT)
    const folderCenter = folderNode.y + folderNode.height / 2
    const childCenter = childNode.y + childNode.height / 2
    expect(Math.abs(folderCenter - childCenter)).toBeLessThan(0.01)
    expect(childNode.y).toBeGreaterThanOrEqual(folderNode.y)
  })

  it('keeps a root with one child inside its own block', () => {
    const root = file('root', '', true)
    const folder = file('folder', root.path, true)

    const layout = buildLayout(
      root,
      { [root.path]: [folder] },
      { [root.path]: true },
      {}
    )

    const rootNode = layout.byPath.get(root.path)
    const folderNode = layout.byPath.get(folder.path)
    expect(rootNode).toBeDefined()
    expect(folderNode).toBeDefined()
    if (!rootNode || !folderNode) return

    expect(Math.abs(rootNode.y + rootNode.height / 2 - (folderNode.y + folderNode.height / 2))).toBeLessThan(0.01)
    expect(folderNode.y).toBeGreaterThanOrEqual(rootNode.y)
  })

  it('renders a focused folder as a compact node', () => {
    const root = file('root', '', true)
    const folder = file('folder', root.path, true)
    const child = file('child.txt', folder.path)

    const layout = buildLayout(
      folder,
      { [folder.path]: [child] },
      { [folder.path]: true },
      {},
      true
    )

    const rootNode = layout.byPath.get(folder.path)
    const childNode = layout.byPath.get(child.path)
    expect(rootNode).toBeDefined()
    expect(childNode).toBeDefined()
    if (!rootNode || !childNode) return

    expect(rootNode.height).toBe(DIR_HEIGHT)
    expect(rootNode.width).toBe(NODE_WIDTH)
    expect(childNode.x).toBe(ROOT_WIDTH + H_GAP)
  })
})
