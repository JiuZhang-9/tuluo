import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import { buildVersionMap } from '../versions'
import { buildVersionStacks } from '../versionStacks'

function file(name: string, parentPath = 'C:/demo'): FileNode {
  return {
    id: `${parentPath}/${name}`,
    path: `${parentPath}/${name}`,
    parentPath,
    name,
    isDirectory: false,
    kind: 'word',
    ext: 'docx',
    size: 100,
    mtimeMs: 1
  }
}

describe('buildVersionStacks', () => {
  it('replaces a version group with one stack at the first member position', () => {
    const list = [
      file('方案.docx'),
      file('总平面图.pdf'),
      file('方案修改稿.docx'),
      file('方案最终版.docx')
    ]
    const childrenByDir = { 'C:/demo': list }
    const versionMap = buildVersionMap(childrenByDir, {})
    const result = buildVersionStacks(childrenByDir, versionMap, {})

    expect(result.childrenByDir['C:/demo']).toHaveLength(2)
    const stackNode = result.childrenByDir['C:/demo'][0]
    expect(stackNode.path).toBe('stack:' + [...list.filter((n) => n.name.startsWith('方案')).map((n) => n.path)].sort().join('|'))
    expect(stackNode.name).toBe('方案')
    const stack = result.stackById.get(stackNode.path)
    expect(stack?.count).toBe(3)
    expect(stack?.isFinal).toBe(true)
    expect(stack?.representative.name).toBe('方案最终版.docx')
    expect(result.stackByMember.get(list[2].path)).toBe(stackNode.path)
  })

  it('keeps folders and unrelated files untouched', () => {
    const folder: FileNode = {
      id: 'C:/demo/图纸',
      path: 'C:/demo/图纸',
      parentPath: 'C:/demo',
      name: '图纸',
      isDirectory: true,
      kind: 'folder',
      ext: '',
      size: 0,
      mtimeMs: 1
    }
    const list = [file('汇报封面.png'), file('汇报封面-v1.png'), folder]
    const versionMap = buildVersionMap({ 'C:/demo': list }, {})
    const result = buildVersionStacks({ 'C:/demo': list }, versionMap, {})
    expect(result.childrenByDir['C:/demo']).toHaveLength(2)
    expect(result.childrenByDir['C:/demo'][1]).toBe(folder)
  })

  it('respects a manually marked final version', () => {
    const list = [file('方案v1.docx'), file('方案v2.docx')]
    const versionMap = buildVersionMap({ 'C:/demo': list }, {})
    const result = buildVersionStacks({ 'C:/demo': list }, versionMap, {
      [list[0].id]: { finalVersion: true }
    })
    const stack = [...result.stackById.values()][0]
    expect(stack.representative.path).toBe(list[0].path)
  })
})
