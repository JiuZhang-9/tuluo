import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Contact } from '@shared/types'

let cache: Contact[] | null = null
let writeChain: Promise<void> = Promise.resolve()

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function fileFor(): string {
  return path.join(dataDir(), 'contacts.json')
}

function sanitize(raw: unknown): Contact | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Contact>
  if (typeof value.id !== 'string' || typeof value.name !== 'string') return null
  return {
    id: value.id,
    name: value.name.slice(0, 80),
    title: typeof value.title === 'string' ? value.title.slice(0, 80) : undefined,
    unit: typeof value.unit === 'string' ? value.unit.slice(0, 120) : undefined,
    phone: typeof value.phone === 'string' ? value.phone.slice(0, 60) : undefined,
    email: typeof value.email === 'string' ? value.email.slice(0, 120) : undefined,
    color: typeof value.color === 'string' ? value.color.slice(0, 32) : undefined,
    tags: Array.isArray(value.tags)
      ? value.tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 20)
      : [],
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now()
  }
}

async function load(): Promise<Contact[]> {
  if (cache) return cache
  try {
    const raw = await fs.readFile(fileFor(), 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    cache = Array.isArray(parsed)
      ? parsed.map(sanitize).filter((item): item is Contact => Boolean(item))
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

export async function listContacts(): Promise<Contact[]> {
  const list = await load()
  return [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function saveContact(partial: Partial<Contact>): Promise<Contact> {
  const list = await load()
  const now = Date.now()
  const existing = partial.id ? list.find((item) => item.id === partial.id) : undefined
  const name = partial.name?.trim()
  if (!name) throw new Error('联系人姓名不能为空')

  if (existing) {
    Object.assign(existing, {
      name: name.slice(0, 80),
      title: partial.title?.trim().slice(0, 80) || undefined,
      unit: partial.unit?.trim().slice(0, 120) || undefined,
      phone: partial.phone?.trim().slice(0, 60) || undefined,
      email: partial.email?.trim().slice(0, 120) || undefined,
      color: partial.color,
      tags: Array.isArray(partial.tags) ? partial.tags.slice(0, 20) : existing.tags,
      updatedAt: now
    })
    await persist()
    return existing
  }

  const contact: Contact = {
    id: randomUUID(),
    name: name.slice(0, 80),
    title: partial.title?.trim().slice(0, 80) || undefined,
    unit: partial.unit?.trim().slice(0, 120) || undefined,
    phone: partial.phone?.trim().slice(0, 60) || undefined,
    email: partial.email?.trim().slice(0, 120) || undefined,
    color: partial.color,
    tags: Array.isArray(partial.tags) ? partial.tags.slice(0, 20) : [],
    createdAt: now,
    updatedAt: now
  }
  list.push(contact)
  await persist()
  return contact
}

export async function removeContact(id: string): Promise<void> {
  const list = await load()
  const next = list.filter((item) => item.id !== id)
  if (next.length === list.length) return
  cache = next
  await persist()
}
