import { promises as fs } from 'node:fs'
import type { Dirent } from 'node:fs'
import path from 'node:path'
import type {
  FileNode,
  FolderInfo,
  FolderTypeStat,
  NodeKind,
  ScanOptions,
  ScanResult,
  SearchResult
} from '@shared/types'
import { JUNK_NAMES, classify, extensionOf, normalizePath, stableIdFromStat } from './files'

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const SCAN_LIMIT = 20000
export const MAX_SCAN_PAGE = 5000
const DEFAULT_SCAN_PAGE = 5000
const SEARCH_ENTRY_LIMIT = 40000
const SEARCH_RESULT_LIMIT = 200
const SEARCH_TIME_BUDGET_MS = 3500

async function toNode(dirPath: string, entry: Dirent): Promise<FileNode | null> {
  if (entry.isSymbolicLink()) return null
  const fullPath = path.join(dirPath, entry.name)
  try {
    const stat = await fs.stat(fullPath)
    const isDirectory = stat.isDirectory()
    return {
      id: stableIdFromStat(stat, normalizePath(fullPath)),
      path: normalizePath(fullPath),
      name: entry.name,
      parentPath: normalizePath(dirPath),
      isDirectory,
      kind: classify(entry.name, isDirectory),
      ext: extensionOf(entry.name),
      size: isDirectory ? 0 : stat.size,
      mtimeMs: stat.mtimeMs
    }
  } catch {
    return null
  }
}

export async function scanDirectory(
  dirPath: string,
  options: ScanOptions = {}
): Promise<ScanResult> {
  const normalized = normalizePath(dirPath)
  const offset = Math.max(0, Math.floor(Number.isFinite(options.offset) ? (options.offset ?? 0) : 0))
  const limit = Math.min(
    MAX_SCAN_PAGE,
    Math.max(
      1,
      Math.floor(
        Number.isFinite(options.limit) ? (options.limit ?? DEFAULT_SCAN_PAGE) : DEFAULT_SCAN_PAGE
      )
    )
  )
  let entries: Dirent[]
  try {
    entries = await fs.readdir(normalized, { withFileTypes: true })
  } catch {
    return {
      dirPath: normalized,
      children: [],
      truncated: false,
      total: 0,
      offset,
      limit,
      hasMore: false
    }
  }

  const usable = entries
    .filter((entry) => !JUNK_NAMES.has(entry.name) && !entry.isSymbolicLink())
    .slice(0, SCAN_LIMIT)

  // Sort names/types before calling fs.stat: only the requested page needs
  // metadata, so opening a 10,000-file folder costs the same as a 10-file folder.
  usable.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
    return collator.compare(a.name, b.name)
  })

  const page = usable.slice(offset, offset + limit)
  const pageEntries = Array.isArray(options.kinds) && options.kinds.length > 0
    ? usable
        .filter(
          (entry) => !entry.isDirectory() && options.kinds!.includes(classify(entry.name, false))
        )
        .slice(offset, offset + limit)
    : page
  const nodes = (await Promise.all(pageEntries.map((entry) => toNode(normalized, entry)))).filter(
    (node): node is FileNode => node !== null
  )

  const matchedTotal =
    Array.isArray(options.kinds) && options.kinds.length > 0
      ? usable.filter(
          (entry) => !entry.isDirectory() && options.kinds!.includes(classify(entry.name, false))
        ).length
      : usable.length
  const total = matchedTotal
  return {
    dirPath: normalized,
    children: nodes,
    truncated: entries.length > SCAN_LIMIT,
    total,
    offset,
    limit,
    hasMore: offset + pageEntries.length < total
  }
}

export async function scanFolderInfo(dirPath: string): Promise<FolderInfo> {
  const normalized = normalizePath(dirPath)
  const stat = await fs.stat(normalized)
  if (!stat.isDirectory()) throw new Error('目标不是文件夹')
  const raw = await fs.readdir(normalized, { withFileTypes: true })
  const usable = raw
    .filter((entry) => !JUNK_NAMES.has(entry.name) && !entry.isSymbolicLink())
    .slice(0, SCAN_LIMIT)
  let folders = 0
  const counts = new Map<NodeKind, number>()
  for (const entry of usable) {
    if (entry.isDirectory()) {
      folders += 1
      continue
    }
    const kind = classify(entry.name, false)
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  const types: FolderTypeStat[] = [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind))
  return {
    path: normalized,
    total: usable.length,
    folders,
    files: usable.length - folders,
    birthtimeMs: stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.mtimeMs,
    mtimeMs: stat.mtimeMs,
    types
  }
}

function scoreMatch(name: string, query: string): number {  const lower = name.toLowerCase()
  const q = query.toLowerCase()
  if (lower === q) return 0
  if (lower.startsWith(q)) return 1
  const index = lower.indexOf(q)
  if (index >= 0) return 2 + Math.min(index / 100, 1)
  return 99
}

export async function searchProject(rootPath: string, query: string): Promise<SearchResult> {
  const q = query.trim()
  if (!q) return { nodes: [], truncated: false }

  const started = Date.now()
  const results: FileNode[] = []
  const stack: string[] = [normalizePath(rootPath)]
  let visited = 0
  let truncated = false

  while (stack.length > 0) {
    if (Date.now() - started > SEARCH_TIME_BUDGET_MS || visited > SEARCH_ENTRY_LIMIT) {
      truncated = true
      break
    }
    const dir = stack.pop()!
    let entries: Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      visited += 1
      if (visited > SEARCH_ENTRY_LIMIT || results.length >= SEARCH_RESULT_LIMIT) {
        truncated = true
        break
      }
      if (JUNK_NAMES.has(entry.name) || entry.isSymbolicLink()) continue
      const fullPath = path.join(dir, entry.name)
      const isDirectory = entry.isDirectory()
      if (entry.name.toLowerCase().includes(q.toLowerCase())) {
        try {
          const stat = await fs.stat(fullPath)
          results.push({
            id: stableIdFromStat(stat, normalizePath(fullPath)),
            path: normalizePath(fullPath),
            name: entry.name,
            parentPath: normalizePath(dir),
            isDirectory,
            kind: classify(entry.name, isDirectory),
            ext: extensionOf(entry.name),
            size: isDirectory ? 0 : stat.size,
            mtimeMs: stat.mtimeMs
          })
        } catch {
          // ignore entry
        }
      }
      if (isDirectory) stack.push(fullPath)
    }
    if (truncated) break
  }

  results.sort((a, b) => {
    const score = scoreMatch(a.name, q) - scoreMatch(b.name, q)
    if (score !== 0) return score
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return collator.compare(a.name, b.name)
  })

  return { nodes: results, truncated }
}
