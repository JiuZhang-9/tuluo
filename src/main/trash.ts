import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { NodeMeta, TrashEntry, TrashRestoreResult } from '@shared/types'
import { isPathInside, normalizePath, stableIdFromStat } from './files'
import { listProjects, requireProject } from './storage'
import { getProjectData, saveProjectData } from './project-data'

interface TrashMeta {
  id: string
  projectId: string
  projectName: string
  name: string
  originalPath: string
  isDirectory: boolean
  deletedAt: number
  nodeMeta?: Record<string, NodeMeta>
}

function trashRoot(): string {
  return path.join(app.getPath('userData'), 'trash')
}

function entryDir(projectId: string, entryId: string): string {
  return path.join(trashRoot(), projectId, entryId)
}

function metaFile(projectId: string, entryId: string): string {
  return path.join(entryDir(projectId, entryId), 'meta.json')
}

function dataFile(projectId: string, entryId: string): string {
  return path.join(entryDir(projectId, entryId), 'data')
}

async function writeMeta(meta: TrashMeta): Promise<void> {
  await fs.mkdir(entryDir(meta.projectId, meta.id), { recursive: true })
  await fs.writeFile(metaFile(meta.projectId, meta.id), JSON.stringify(meta, null, 2), 'utf-8')
}

async function readMeta(projectId: string, entryId: string): Promise<TrashMeta | null> {
  try {
    const raw = await fs.readFile(metaFile(projectId, entryId), 'utf-8')
    return JSON.parse(raw) as TrashMeta
  } catch {
    return null
  }
}

export async function moveToTrash(projectId: string, targets: string[]): Promise<TrashEntry[]> {
  const project = await requireProject(projectId)
  const entries: TrashEntry[] = []
  let firstError: unknown = null

  for (const rawTarget of targets) {
    const target = normalizePath(rawTarget)
    if (!isPathInside(target, project.rootPath)) {
      firstError = firstError ?? new Error(`路径不在项目内：${target}`)
      continue
    }
    if (target.toLowerCase() === project.rootPath.toLowerCase()) {
      firstError = firstError ?? new Error('不能删除项目根目录')
      continue
    }

    const stat = await fs.stat(target)
    const entryId = randomUUID()
    const data = await getProjectData(projectId).catch(() => null)
    const capturedMeta: Record<string, NodeMeta> = {}
    if (data) {
      const identity = stableIdFromStat(stat, target)
      if (data.nodeMeta[identity]) capturedMeta[identity] = data.nodeMeta[identity]
      if (target !== identity && data.nodeMeta[target]) capturedMeta[target] = data.nodeMeta[target]
    }
    const meta: TrashMeta = {
      id: entryId,
      projectId: project.id,
      projectName: project.name,
      name: path.basename(target),
      originalPath: target,
      isDirectory: stat.isDirectory(),
      deletedAt: Date.now(),
      nodeMeta: capturedMeta
    }

    try {
      await writeMeta(meta)
      try {
        await fs.rename(target, dataFile(projectId, entryId))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
        await fs.cp(target, dataFile(projectId, entryId), { recursive: true, errorOnExist: true })
        await fs.rm(target, { recursive: true, force: true })
      }
      entries.push({
        id: entryId,
        projectId: project.id,
        projectName: project.name,
        name: meta.name,
        originalPath: meta.originalPath,
        isDirectory: meta.isDirectory,
        deletedAt: meta.deletedAt
      })
    } catch (error) {
      firstError = firstError ?? error
      try {
        await fs.rm(entryDir(projectId, entryId), { recursive: true, force: true })
      } catch {
        // ignore cleanup failure
      }
    }
  }

  if (entries.length === 0 && firstError) throw firstError
  return entries
}

export async function listTrash(projectId?: string): Promise<TrashEntry[]> {
  const projects = await listProjects()
  const nameById = new Map(projects.map((project) => [project.id, project.name]))
  const root = trashRoot()
  const projectDirs = projectId ? [projectId] : await fs.readdir(root).catch(() => [])
  const entries: TrashEntry[] = []

  for (const dir of projectDirs) {
    const entriesRoot = path.join(root, dir)
    const children = await fs.readdir(entriesRoot).catch(() => [])
    for (const entryId of children) {
      const meta = await readMeta(dir, entryId)
      if (!meta) continue
      const dataExists = await fs
        .stat(dataFile(dir, entryId))
        .then(() => true)
        .catch(() => false)
      if (!dataExists) continue
      entries.push({
        id: meta.id,
        projectId: meta.projectId,
        projectName: meta.projectName || nameById.get(meta.projectId) || '',
        name: meta.name,
        originalPath: meta.originalPath,
        isDirectory: meta.isDirectory,
        deletedAt: meta.deletedAt
      })
    }
  }

  return entries.sort((a, b) => b.deletedAt - a.deletedAt)
}

async function findEntry(entryId: string): Promise<TrashMeta | null> {
  const root = trashRoot()
  const projectDirs = await fs.readdir(root).catch(() => [])
  for (const projectId of projectDirs) {
    const meta = await readMeta(projectId, entryId)
    if (meta) return meta
  }
  return null
}

async function uniqueRestorePath(originalPath: string): Promise<string> {
  const exists = await fs
    .stat(originalPath)
    .then(() => true)
    .catch(() => false)
  if (!exists) return originalPath

  const dir = path.dirname(originalPath)
  const ext = path.extname(originalPath)
  const base = path.basename(originalPath, ext)
  const stamp = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  for (let index = 1; index < 1000; index += 1) {
    const suffix = `-恢复-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(
      stamp.getDate()
    )}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}${
      index > 1 ? `-${index}` : ''
    }`
    const candidate = path.join(dir, `${base}${suffix}${ext}`)
    const taken = await fs
      .stat(candidate)
      .then(() => true)
      .catch(() => false)
    if (!taken) return candidate
  }
  throw new Error('无法找到可用的恢复路径')
}

export async function restoreTrash(entryId: string): Promise<TrashRestoreResult> {
  const meta = await findEntry(entryId)
  if (!meta) throw new Error('回收站条目不存在')
  await requireProject(meta.projectId)

  const target = await uniqueRestorePath(meta.originalPath)
  await fs.mkdir(path.dirname(target), { recursive: true })
  const source = dataFile(meta.projectId, meta.id)
  try {
    await fs.rename(source, target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await fs.cp(source, target, { recursive: true, errorOnExist: true })
    await fs.rm(source, { recursive: true, force: true })
  }
  if (meta.nodeMeta && Object.keys(meta.nodeMeta).length > 0) {
    const data = await getProjectData(meta.projectId)
    for (const [key, value] of Object.entries(meta.nodeMeta)) {
      if (!data.nodeMeta[key]) data.nodeMeta[key] = value
    }
    await saveProjectData(meta.projectId, data)
  }
  await fs.rm(entryDir(meta.projectId, meta.id), { recursive: true, force: true })
  return {
    projectId: meta.projectId,
    originalPath: meta.originalPath,
    restoredPath: target
  }
}

export async function emptyTrash(projectId?: string): Promise<number> {
  const entries = await listTrash(projectId)
  let removed = 0
  for (const entry of entries) {
    try {
      await fs.rm(entryDir(entry.projectId, entry.id), { recursive: true, force: true })
      removed += 1
    } catch {
      // continue
    }
  }
  return removed
}
