import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import { topLevelNodes } from '../selection'

function node(path: string, isDirectory = false): FileNode {
  return {
    id: path,
    path,
    name: path.split('/').pop() ?? path,
    parentPath: path.split('/').slice(0, -1).join('/'),
    isDirectory,
    kind: isDirectory ? 'folder' : 'text',
    ext: '',
    size: 0,
    mtimeMs: 0
  }
}

describe('topLevelNodes', () => {
  it('drops children when their folder is selected', () => {
    const folder = node('C:/demo/01', true)
    const child = node('C:/demo/01/a.txt')
    const sibling = node('C:/demo/b.txt')
    expect(topLevelNodes([folder, child, sibling])).toEqual([folder, sibling])
  })

  it('keeps similarly prefixed siblings', () => {
    const folder = node('C:/demo/01', true)
    const sibling = node('C:/demo/010/a.txt')
    expect(topLevelNodes([folder, sibling])).toEqual([folder, sibling])
  })
})
