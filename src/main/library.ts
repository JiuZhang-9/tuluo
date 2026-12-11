import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { LibraryItem, LibraryType } from '@shared/types'
import { normalizePath } from './files'

const TYPES: LibraryType[] = ['standard', 'template', 'data', 'image', 'case', 'other']

let cache: LibraryItem[] | null = null
let writeChain: Promise<void> = Promise.resolve()

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function fileFor(): string {
  return path.join(dataDir(), 'library.json')
}

async function load(): Promise<LibraryItem[]> {
  if (cache) return cache
  try {
    const raw = await fs.readFile(fileFor(), 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    cache = Array.isArray(parsed)
      ? parsed
          .filter((item): item is LibraryItem => Boolean(item && typeof item === 'object' && typeof (item as LibraryItem).id === 'string'))
          .map((item) => ({
            ...item,
            tags: Array.isArray(item.tags) ? item.tags.filter((tag) => typeof tag === 'string') : [],
            type: TYPES.includes(item.type) ? item.type : 'other',
            createdAt: item.createdAt ?? Date.now(),
            updatedAt: item.updatedAt ?? Date.now()
          }))
      : []
  } catch {
    cache = []
  }
  return cache
}

async function persist(): Promise<void> {
  const list = cache ?? []
  const target = fileFor()
  const temp = `${target}.${process.pid}.tmp`
  const payload = JSON.stringify(list, null, 2)
  writeChain = writeChain.then(async () => {
    await fs.mkdir(dataDir(), { recursive: true })
    await fs.writeFile(temp, payload, 'utf-8')
    await fs.rename(temp, target)
  })
  await writeChain
}

function libraryFilesDir(): string {
  return path.join(app.getPath('userData'), 'library-files')
}

async function copyIntoLibrary(id: string, source: string): Promise<string> {
  const dir = path.join(libraryFilesDir(), id)
  await fs.mkdir(dir, { recursive: true })
  const target = path.join(dir, path.basename(source))
  await fs.copyFile(source, target)
  return target
}

export async function listLibrary(): Promise<LibraryItem[]> {
  const list = await load()
  const result: LibraryItem[] = []
  for (const item of list) {
    if (!item.filePath) {
      result.push({ ...item, missing: false, sourceMtime: undefined })
      continue
    }
    try {
      const stat = await fs.stat(item.filePath)
      result.push({ ...item, missing: false, sourceMtime: stat.mtimeMs })
    } catch {
      result.push({ ...item, missing: true })
    }
  }
  return result.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveLibraryItem(
  partial: Partial<LibraryItem> & { copy?: boolean }
): Promise<LibraryItem> {
  const list = await load()
  const now = Date.now()
  const existing = partial.id ? list.find((item) => item.id === partial.id) : undefined
  const providedPath =
    typeof partial.filePath === 'string' ? normalizePath(partial.filePath) : undefined

  if (providedPath) {
    const stat = await fs.stat(providedPath)
    if (!stat.isFile()) throw new Error('资料文件不存在')
  }

  if (existing) {
    if (typeof partial.name === 'string') existing.name = partial.name.trim().slice(0, 200) || existing.name
    if (partial.type && TYPES.includes(partial.type)) existing.type = partial.type
    if (typeof partial.category === 'string') existing.category = partial.category.slice(0, 120)
    if (Array.isArray(partial.tags)) {
      existing.tags = Array.from(new Set(partial.tags.filter((tag) => typeof tag === 'string'))).slice(0, 30)
    }
    if (typeof partial.description === 'string') existing.description = partial.description.slice(0, 8000)
    if (providedPath !== undefined) {
      if (partial.copy) {
        existing.filePath = await copyIntoLibrary(existing.id, providedPath)
        existing.copied = true
      } else {
        existing.filePath = providedPath
        existing.copied = false
      }
      existing.missing = false
      existing.sourceMtime = (await fs.stat(existing.filePath!)).mtimeMs
    }
    existing.updatedAt = now
    await persist()
    return existing
  }

  const id = randomUUID()
  let storedPath = providedPath
  let copied = false
  if (providedPath && partial.copy) {
    storedPath = await copyIntoLibrary(id, providedPath)
    copied = true
  }
  const item: LibraryItem = {
    id,
    name:
      (typeof partial.name === 'string' && partial.name.trim()) ||
      (storedPath ? path.basename(storedPath) : '未命名资料'),
    type: partial.type && TYPES.includes(partial.type) ? partial.type : 'other',
    category: typeof partial.category === 'string' ? partial.category.slice(0, 120) : undefined,
    tags: Array.isArray(partial.tags)
      ? Array.from(new Set(partial.tags.filter((tag) => typeof tag === 'string'))).slice(0, 30)
      : [],
    filePath: storedPath,
    description: typeof partial.description === 'string' ? partial.description.slice(0, 8000) : undefined,
    copied,
    missing: false,
    sourceMtime: storedPath ? (await fs.stat(storedPath)).mtimeMs : undefined,
    createdAt: now,
    updatedAt: now
  }
  list.push(item)
  await persist()
  return item
}

export async function removeLibraryItem(id: string): Promise<void> {
  const list = await load()
  const item = list.find((entry) => entry.id === id)
  const next = list.filter((entry) => entry.id !== id)
  if (next.length === list.length) return
  cache = next
  await persist()
  if (item?.copied && item.filePath) {
    const root = libraryFilesDir()
    if (item.filePath.startsWith(root)) {
      await fs.rm(path.dirname(item.filePath), { recursive: true, force: true }).catch(() => undefined)
    }
  }
}

export async function isLibraryFilePath(target: string): Promise<boolean> {
  const normalized = normalizePath(target).toLowerCase()
  const list = await load()
  return list.some((item) => item.filePath && normalizePath(item.filePath).toLowerCase() === normalized)
}

export async function reloadLibrary(): Promise<void> {
  cache = null
}
