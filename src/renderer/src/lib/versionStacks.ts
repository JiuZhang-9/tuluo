import type { FileNode, NodeMeta } from '@shared/types'
import { metaForNode } from './nodeMeta'
import { versionDisplayName, type VersionBadge, type VersionMember } from './versions'

export interface VersionStackView {
  id: string
  parentPath: string
  label: string
  members: VersionMember[]
  representative: FileNode
  isFinal: boolean
  count: number
}

export interface VersionStackResult {
  childrenByDir: Record<string, FileNode[]>
  stackById: Map<string, VersionStackView>
  stackByMember: Map<string, string>
}

export function buildVersionStacks(
  childrenByDir: Record<string, FileNode[]>,
  versionMap: Map<string, VersionBadge>,
  nodeMeta: Record<string, NodeMeta>
): VersionStackResult {
  const groups = new Map<string, { members: VersionMember[]; dir: string }>()
  for (const badge of versionMap.values()) {
    const key = [...badge.members.map((member) => member.node.path)].sort().join('|')
    if (groups.has(key)) continue
    const dir = badge.members[0]?.node.parentPath
    if (!dir) continue
    groups.set(key, { members: badge.members, dir })
  }

  const stackByFirstPath = new Map<string, VersionStackView>()
  const memberPaths = new Set<string>()
  const stackByMember = new Map<string, string>()
  const stackById = new Map<string, VersionStackView>()

  for (const group of groups.values()) {
    if (group.members.length < 2) continue
    const finalByMeta = group.members.find(
      (member) => metaForNode(nodeMeta, member.node)?.finalVersion
    )
    const finalByName = group.members.find((member) => member.isFinal)
    const representative = finalByMeta ?? finalByName ?? group.members[group.members.length - 1]
    const label =
      versionDisplayName(representative.node.name).trim() || representative.node.name
    const id = `stack:${group.members
      .map((member) => member.node.path)
      .sort()
      .join('|')}`
    const view: VersionStackView = {
      id,
      parentPath: group.dir,
      label,
      members: group.members,
      representative: representative.node,
      isFinal: Boolean(finalByMeta) || group.members.some((member) => member.isFinal),
      count: group.members.length
    }
    stackById.set(id, view)

    const list = childrenByDir[group.dir] ?? []
    const paths = group.members.map((member) => member.node.path)
    const first = list.find((node) => paths.includes(node.path))
    if (first) stackByFirstPath.set(first.path, view)
    for (const member of group.members) {
      memberPaths.add(member.node.path)
      stackByMember.set(member.node.path, id)
    }
  }

  const display: Record<string, FileNode[]> = {}
  for (const [dir, list] of Object.entries(childrenByDir)) {
    const result: FileNode[] = []
    for (const node of list) {
      const stack = stackByFirstPath.get(node.path)
      if (stack) {
        result.push({
          id: stack.id,
          path: stack.id,
          name: stack.label,
          parentPath: dir,
          isDirectory: true,
          kind: 'folder',
          ext: '',
          size: 0,
          mtimeMs: stack.representative.mtimeMs
        })
      } else if (!memberPaths.has(node.path)) {
        result.push(node)
      }
    }
    display[dir] = result
  }

  return { childrenByDir: display, stackById, stackByMember }
}
