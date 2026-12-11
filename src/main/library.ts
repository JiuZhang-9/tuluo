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

export async function listLibrary(): Promise<LibraryItem[]> {
  const list = await load()
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveLibraryItem(partial: Partial<LibraryItem>): Promise<LibraryItem> {
  const list = await load()
  const now = Date.now()
  const existing = partial.id ? list.find((item) => item.id === partial.id) : undefined
  const filePath = typeof partial.filePath === 'string' ? normalizePath(partial.filePath) : undefined

  if (filePath) {
    const stat = await fs.stat(filePath)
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
    if (filePath !== undefined) existing.filePath = filePath
    existing.updatedAt = now
    await persist()
    return existing
  }

  const item: LibraryItem = {
    id: randomUUID(),
    name:
      (typeof partial.name === 'string' && partial.name.trim()) ||
      (filePath ? path.basename(filePath) : '未命名资料'),
    type: partial.type && TYPES.includes(partial.type) ? partial.type : filePath ? 'other' : 'other',
    category: typeof partial.category === 'string' ? partial.category.slice(0, 120) : undefined,
    tags: Array.isArray(partial.tags)
      ? Array.from(new Set(partial.tags.filter((tag) => typeof tag === 'string'))).slice(0, 30)
      : [],
    filePath,
    description: typeof partial.description === 'string' ? partial.description.slice(0, 8000) : undefined,
    createdAt: now,
    updatedAt: now
  }
  list.push(item)
  await persist()
  return item
}

export async function removeLibraryItem(id: string): Promise<void> {
  const list = await load()
  const next = list.filter((item) => item.id !== id)
  if (next.length === list.length) return
  cache = next
  await persist()
}

export async function isLibraryFilePath(target: string): Promise<boolean> {
  const normalized = normalizePath(target).toLowerCase()
  const list = await load()
  return list.some((item) => item.filePath && normalizePath(item.filePath).toLowerCase() === normalized)
}

export async function reloadLibrary(): Promise<void> {
  cache = null
}
