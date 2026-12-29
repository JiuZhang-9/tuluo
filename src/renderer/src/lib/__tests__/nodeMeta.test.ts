import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import { metaForNode, migrateNodesMeta } from '../nodeMeta'

const node: FileNode = {
  id: 'dev:123',
  path: 'C:\demo\a.png',
  parentPath: 'C:\demo',
  name: 'a.png',
  isDirectory: false,
  kind: 'image',
  ext: 'png',
  size: 1,
  mtimeMs: 1
}

describe('node metadata identity', () => {
  it('prefers id metadata', () => {
    expect(
      metaForNode(
        { [node.id]: { note: 'id' }, [node.path]: { note: 'path' } },
        node
      )?.note
    ).toBe('id')
  })

  it('falls back to legacy path metadata', () => {
    expect(metaForNode({ [node.path]: { note: 'legacy' } }, node)?.note).toBe('legacy')
  })

  it('migrates path metadata to id', () => {
    const result = migrateNodesMeta({ [node.path]: { color: '#fff' } }, [node])
    expect(result.changed).toBe(true)
    expect(result.nodeMeta[node.id]?.color).toBe('#fff')
    expect(result.nodeMeta[node.path]).toBeUndefined()
  })
})
