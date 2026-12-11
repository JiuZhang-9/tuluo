import { describe, expect, it } from 'vitest'
import type { FileNode } from '@shared/types'
import {
  buildVersionMap,
  versionBadge,
  versionDisplayName,
  versionGroupMembers
} from '../versions'

function file(name: string, id = name): FileNode {
  return {
    id,
    path: `C:/demo/${name}`,
    parentPath: 'C:/demo',
    name,
    isDirectory: false,
    kind: 'image',
    ext: 'png',
    size: 100,
    mtimeMs: 1
  }
}

const siblings = [
  file('汇报封面.png'),
  file('汇报封面-v1.png'),
  file('汇报封面-v2.png'),
  file('汇报封面-定稿.png')
]

describe('version grouping', () => {
  it('groups version files in one folder', () => {
    const members = versionGroupMembers(siblings[1], siblings)
    expect(members).toHaveLength(4)
    expect(members.some((member) => member.label === 'v1')).toBe(true)
    expect(members.some((member) => member.label === 'v2')).toBe(true)
    expect(members.some((member) => member.isFinal)).toBe(true)
  })

  it('does not group unrelated files', () => {
    expect(versionGroupMembers(file('方案说明.md'), [file('方案说明.md'), file('总平面图.pdf')])).toHaveLength(0)
  })

  it('builds a badge map keyed by path', () => {
    const map = buildVersionMap({ 'C:/demo': siblings }, {})
    expect(map.size).toBe(4)
    const badge = versionBadge(siblings[2], siblings, undefined)
    expect(badge?.label).toBe('v2')
    expect(badge?.count).toBe(4)
  })

  it('respects manual final version meta', () => {
    const badge = versionBadge(siblings[0], siblings, { finalVersion: true })
    expect(badge?.isFinal).toBe(true)
  })

  it('groups semantic version names like 修改稿 / 最终版', () => {
    const list = [
      file('方案.docx'),
      file('方案修改稿.docx'),
      file('方案最终版.docx'),
      file('方案最终版（真的最终版）.docx'),
      file('方案最终版2.docx')
    ]
    const members = versionGroupMembers(list[0], list)
    expect(members).toHaveLength(5)
    expect(versionDisplayName('方案最终版2.docx')).toBe('方案')
    expect(versionDisplayName('方案修改稿.docx')).toBe('方案')
  })
})
