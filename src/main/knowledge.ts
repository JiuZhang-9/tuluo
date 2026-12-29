import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { KnowledgePage } from '@shared/types'

let cache: KnowledgePage[] | null = null
let writeChain: Promise<void> = Promise.resolve()

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function fileFor(): string {
  return path.join(dataDir(), 'knowledge.json')
}

async function load(): Promise<KnowledgePage[]> {
  if (cache) return cache
  try {
    const raw = await fs.readFile(fileFor(), 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    cache = Array.isArray(parsed)
      ? parsed
          .filter((page): page is KnowledgePage => Boolean(page && typeof page === 'object' && typeof (page as KnowledgePage).id === 'string'))
          .map((page) => ({
            id: page.id,
            title: typeof page.title === 'string' ? page.title : '未命名页面',
            content: typeof page.content === 'string' ? page.content : '',
            parentId: typeof page.parentId === 'string' ? page.parentId : null,
            createdAt: page.createdAt ?? Date.now(),
            updatedAt: page.updatedAt ?? Date.now(),
            versions: Array.isArray(page.versions) ? page.versions.slice(-20) : []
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
  const payload = JSON.stringify(list)
  writeChain = writeChain.then(async () => {
    await fs.mkdir(dataDir(), { recursive: true })
    await fs.writeFile(temp, payload, 'utf-8')
    await fs.rename(temp, target)
  })
  await writeChain
}

export async function listKnowledge(): Promise<KnowledgePage[]> {
  const list = await load()
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveKnowledgePage(partial: Partial<KnowledgePage>): Promise<KnowledgePage> {
  const list = await load()
  const now = Date.now()
  const existing = partial.id ? list.find((page) => page.id === partial.id) : undefined

  if (existing) {
    const nextTitle =
      typeof partial.title === 'string' ? partial.title.trim().slice(0, 300) || '未命名页面' : existing.title
    const nextContent =
      typeof partial.content === 'string' ? partial.content.slice(0, 5_000_000) : existing.content
    if (nextTitle !== existing.title || nextContent !== existing.content) {
      existing.versions = [
        ...existing.versions,
        { at: existing.updatedAt, title: existing.title, content: existing.content }
      ].slice(-20)
    }
    existing.title = nextTitle
    existing.content = nextContent
    if (partial.parentId === null || typeof partial.parentId === 'string') {
      existing.parentId = partial.parentId === existing.id ? null : partial.parentId
    }
    existing.updatedAt = now
    await persist()
    return existing
  }

  const page: KnowledgePage = {
    id: randomUUID(),
    title:
      (typeof partial.title === 'string' && partial.title.trim()) || '未命名页面',
    content: typeof partial.content === 'string' ? partial.content.slice(0, 5_000_000) : '',
    parentId: typeof partial.parentId === 'string' ? partial.parentId : null,
    createdAt: now,
    updatedAt: now,
    versions: []
  }
  list.push(page)
  await persist()
  return page
}

export async function removeKnowledgePage(id: string): Promise<void> {
  const list = await load()
  const toRemove = new Set<string>([id])
  let changed = true
  while (changed) {
    changed = false
    for (const page of list) {
      if (page.parentId && toRemove.has(page.parentId) && !toRemove.has(page.id)) {
        toRemove.add(page.id)
        changed = true
      }
    }
  }
  cache = list.filter((page) => !toRemove.has(page.id))
  await persist()
}

export async function reloadKnowledge(): Promise<void> {
  cache = null
}
