import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ProjectData } from '@shared/types'
import { emptyProjectData } from '@shared/types'
import { requireProject } from './storage'

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data', 'projects')
}

function fileFor(projectId: string): string {
  return path.join(dataDir(), `${projectId}.json`)
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function sanitize(raw: unknown): ProjectData {
  const base = emptyProjectData()
  if (!raw || typeof raw !== 'object') return base
  const value = raw as Partial<ProjectData>

  const nodeMeta: ProjectData['nodeMeta'] = {}
  if (value.nodeMeta && typeof value.nodeMeta === 'object') {
    for (const [key, meta] of Object.entries(value.nodeMeta).slice(0, 6000)) {
      if (!meta || typeof meta !== 'object') continue
      const item = meta as Record<string, unknown>
      const tags = Array.isArray(item.tags)
        ? Array.from(
            new Set(
              item.tags
                .filter((tag): tag is string => typeof tag === 'string')
                .map((tag) => tag.trim().slice(0, 30))
                .filter(Boolean)
            )
          ).slice(0, 20)
        : []
      const rawLocation = item.location as Record<string, unknown> | undefined
      const location =
        rawLocation && typeof rawLocation === 'object' && typeof rawLocation.path === 'string'
          ? {
              path: rawLocation.path,
              name: typeof rawLocation.name === 'string' ? rawLocation.name : '',
              parentPath: typeof rawLocation.parentPath === 'string' ? rawLocation.parentPath : '',
              isDirectory: rawLocation.isDirectory === true,
              kind: (typeof rawLocation.kind === 'string' ? rawLocation.kind : 'other') as import('@shared/types').NodeKind,
              ext: typeof rawLocation.ext === 'string' ? rawLocation.ext : '',
              size: typeof rawLocation.size === 'number' ? rawLocation.size : 0,
              mtimeMs: typeof rawLocation.mtimeMs === 'number' ? rawLocation.mtimeMs : 0
            }
          : undefined
      nodeMeta[key] = {
        color: typeof item.color === 'string' ? item.color.slice(0, 32) : undefined,
        note: typeof item.note === 'string' ? item.note.slice(0, 8000) : undefined,
        finalVersion: item.finalVersion === true,
        tags: tags.length > 0 ? tags : undefined,
        location,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now()
      }
    }
  }

  return {
    version: 1,
    nodeMeta,
    tasks: asArray<ProjectData['tasks'][number]>(value.tasks).slice(0, 2000),
    reviews: asArray<ProjectData['reviews'][number]>(value.reviews).slice(0, 2000),
    customFields: asArray<ProjectData['customFields'][number]>(value.customFields).slice(0, 200),
    deliveries: asArray<ProjectData['deliveries'][number]>(value.deliveries).slice(0, 500),
    mapPoints: asArray<ProjectData['mapPoints'][number]>(value.mapPoints).slice(0, 2000),
    contacts: asArray<ProjectData['contacts'][number]>(value.contacts).slice(0, 1000),
    references: asArray<ProjectData['references'][number]>(value.references).slice(0, 5000),
    notes: asArray<ProjectData['notes'][number]>(value.notes).slice(0, 1000),
    bookmarks: asArray<ProjectData['bookmarks'][number]>(value.bookmarks)
      .filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof item.path === 'string' &&
          item.path.length > 0
      )
      .slice(0, 500)
      .map((item) => ({
        id: typeof item.id === 'string' && item.id ? item.id : item.path,
        path: item.path,
        name: typeof item.name === 'string' ? item.name : item.path,
        parentPath: typeof item.parentPath === 'string' ? item.parentPath : '',
        isDirectory: item.isDirectory === true,
        kind: (typeof item.kind === 'string' ? item.kind : 'other') as import('@shared/types').NodeKind,
        ext: typeof item.ext === 'string' ? item.ext : '',
        size: typeof item.size === 'number' ? item.size : 0,
        mtimeMs: typeof item.mtimeMs === 'number' ? item.mtimeMs : 0,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now()
      })),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now()
  }
}

export async function getProjectData(projectId: string): Promise<ProjectData> {
  await requireProject(projectId)
  try {
    const raw = await fs.readFile(fileFor(projectId), 'utf-8')
    return sanitize(JSON.parse(raw))
  } catch {
    return emptyProjectData()
  }
}

export async function saveProjectData(projectId: string, data: ProjectData): Promise<ProjectData> {
  await requireProject(projectId)
  const sanitized = sanitize(data)
  sanitized.updatedAt = Date.now()
  const payload = JSON.stringify(sanitized)
  if (payload.length > 24 * 1024 * 1024) throw new Error('项目数据过大，无法保存')

  await fs.mkdir(dataDir(), { recursive: true })
  const target = fileFor(projectId)
  const temp = `${target}.${process.pid}.tmp`
  await fs.writeFile(temp, payload, 'utf-8')
  await fs.rename(temp, target)
  return sanitized
}

export async function deleteProjectData(projectId: string): Promise<void> {
  try {
    await fs.unlink(fileFor(projectId))
  } catch {
    // ignore missing file
  }
}
