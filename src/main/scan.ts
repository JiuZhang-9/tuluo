import { promises as fs } from 'node:fs'
import type { Dirent } from 'node:fs'
import path from 'node:path'
import type { FileNode, ScanResult, SearchResult } from '@shared/types'
import { JUNK_NAMES, classify, extensionOf, normalizePath, stableIdFromStat } from './files'

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const SCAN_LIMIT = 5000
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

export async function scanDirectory(dirPath: string): Promise<ScanResult> {
  const normalized = normalizePath(dirPath)
  let entries: Dirent[]
  try {
    entries = await fs.readdir(normalized, { withFileTypes: true })
  } catch {
    return { dirPath: normalized, children: [], truncated: false }
  }

  const usable = entries
    .filter((entry) => !JUNK_NAMES.has(entry.name) && !entry.isSymbolicLink())
    .slice(0, SCAN_LIMIT)

  const nodes = (await Promise.all(usable.map((entry) => toNode(normalized, entry)))).filter(
    (node): node is FileNode => node !== null
  )

  nodes.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return collator.compare(a.name, b.name)
  })

  return {
    dirPath: normalized,
    children: nodes,
    truncated: entries.length > SCAN_LIMIT
  }
}

function scoreMatch(name: string, query: string): number {
  const lower = name.toLowerCase()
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
