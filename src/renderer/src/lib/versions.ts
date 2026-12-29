import type { FileNode, NodeMeta } from '@shared/types'
import { metaForNode } from './nodeMeta'

export interface VersionMember {
  node: FileNode
  label: string
  isFinal: boolean
}

export interface VersionBadge {
  label: string
  count: number
  isFinal: boolean
  members: VersionMember[]
}

const FINAL_WORDS = /(最终版?|定稿版?|终版|final|FINAL|approved)/

function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

function normalizeBase(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s._\-—–()（）[\]]+/g, '')
    .trim()
}

function extractVersion(rawName: string): {
  base: string
  display: string
  token: string | null
  isFinal: boolean
} {
  let working = baseName(rawName).trim()
  let token: string | null = null
  const isFinal = FINAL_WORDS.test(working)

  working = working.replace(
    /[\s._\-—–]*[\(（]([^()（）]*)[\)）][\s._\-—–]*$/,
    (full, inner: string) => (FINAL_WORDS.test(inner) ? '' : full)
  )

  const patterns: Array<{ re: RegExp; label: (match: RegExpMatchArray) => string }> = [
    { re: /[\s._\-—–]*(?:v|ver|rev|r)\.?\s*(\d+(?:\.\d+)*)$/i, label: (m) => `v${m[1]}` },
    { re: /[\s._\-—–]*第\s*(\d+)\s*版$/, label: (m) => `第${m[1]}版` },
    { re: /[\s._\-—–]*(?:版本|版)\s*(\d+)$/, label: (m) => `版本${m[1]}` },
    {
      re: /[\s._\-—–]*(最终版?|定稿版?|终版|修改稿?|修订稿?|送审稿?|报批稿?|过程稿?|初稿)\s*(\d+)$/,
      label: (m) => `${m[1]}${m[2]}`
    },
    { re: /[\s._\-—–]*(\d{4}[-_.]\d{1,2}[-_.]\d{1,2})$/, label: (m) => m[1] },
    { re: /[\s._\-—–]*(\d{8})$/, label: (m) => m[1] },
    { re: /[\s._\-—–]*[\(（](\d+)[\)）]$/, label: (m) => `(${m[1]})` }
  ]

  for (const pattern of patterns) {
    const match = working.match(pattern.re)
    if (match && match.index !== undefined && match.index > 0) {
      token = pattern.label(match)
      working = working.slice(0, match.index)
      break
    }
  }

  working = working
    .replace(
      /[\s._\-—–]*(最终版?|定稿版?|终版|final|副本|复制|copy|修改稿?|修订稿?|送审稿?|报批稿?|过程稿?|初稿|新版|旧版|备份)\s*\d*[\s._\-—–]*$/gi,
      ''
    )
    .trim()

  const display = working || baseName(rawName).trim()
  return {
    base: normalizeBase(display) || normalizeBase(baseName(rawName)),
    display,
    token,
    isFinal
  }
}

export function versionDisplayName(rawName: string): string {
  return extractVersion(rawName).display
}

function groupFiles(siblings: FileNode[]): Map<string, FileNode[]> {
  const groups = new Map<string, FileNode[]>()
  for (const node of siblings) {
    if (node.isDirectory) continue
    const { base } = extractVersion(node.name)
    const list = groups.get(base) ?? []
    list.push(node)
    groups.set(base, list)
  }
  return groups
}

export function versionGroupMembers(node: FileNode, siblings: FileNode[]): VersionMember[] {
  if (node.isDirectory) return []
  const groups = groupFiles(siblings)
  const { base } = extractVersion(node.name)
  const members = groups.get(base) ?? []
  if (members.length < 2) return []
  const ordered = [...members].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
  return ordered.map((member, index) => {
    const parsed = extractVersion(member.name)
    return {
      node: member,
      label: parsed.token ?? `版本${index + 1}`,
      isFinal: parsed.isFinal
    }
  })
}

export function versionBadge(
  node: FileNode,
  siblings: FileNode[],
  meta: NodeMeta | undefined
): VersionBadge | null {
  const members = versionGroupMembers(node, siblings)
  if (members.length < 2) return null
  const current = members.find((member) => member.node.path === node.path)
  return {
    label: current?.label ?? '',
    count: members.length,
    isFinal: Boolean(meta?.finalVersion) || Boolean(current?.isFinal),
    members
  }
}

export function buildVersionMap(
  childrenByDir: Record<string, FileNode[]>,
  nodeMeta: Record<string, NodeMeta>
): Map<string, VersionBadge> {
  const result = new Map<string, VersionBadge>()
  for (const siblings of Object.values(childrenByDir)) {
    for (const node of siblings) {
      if (node.isDirectory) continue
      const badge = versionBadge(node, siblings, metaForNode(nodeMeta, node))
      if (badge) result.set(node.path, badge)
    }
  }
  return result
}
