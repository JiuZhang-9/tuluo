import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Project, ProjectPatch } from '@shared/types'
import { isPathInside, normalizePath } from './files'

const PROJECT_COLORS = ['#3ddc97', '#6ea8fe', '#f0b86e', '#c792ea', '#ff7b8a', '#5ee0d8']

let projects: Project[] | null = null
let writeChain: Promise<void> = Promise.resolve()

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function projectsFile(): string {
  return path.join(dataDir(), 'projects.json')
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(dataDir(), { recursive: true })
}

function normalizeProject(raw: Partial<Project> & { id: string; rootPath: string }): Project {
  const now = Date.now()
  return {
    id: raw.id,
    name: raw.name || path.basename(raw.rootPath) || raw.rootPath,
    rootPath: normalizePath(raw.rootPath),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
    lastOpenedAt: raw.lastOpenedAt,
    expandedPaths: Array.isArray(raw.expandedPaths)
      ? raw.expandedPaths.filter((item): item is string => typeof item === 'string').slice(0, 800)
      : [],
    color: raw.color
  }
}

async function load(): Promise<Project[]> {
  if (projects) return projects
  await ensureDataDir()
  try {
    const text = await fs.readFile(projectsFile(), 'utf-8')
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) throw new Error('invalid projects file')
    projects = parsed
      .filter((p): p is Project => Boolean(p && typeof p === 'object' && typeof (p as Project).id === 'string'))
      .map((p) => normalizeProject(p))
  } catch {
    projects = []
  }
  return projects
}

async function persist(): Promise<void> {
  const list = projects ?? []
  const target = projectsFile()
  const temp = `${target}.${process.pid}.tmp`
  const payload = JSON.stringify(list, null, 2)
  writeChain = writeChain.then(async () => {
    await ensureDataDir()
    await fs.writeFile(temp, payload, 'utf-8')
    await fs.rename(temp, target)
  })
  await writeChain
}

export async function listProjects(): Promise<Project[]> {
  const list = await load()
  return [...list].sort((a, b) => (b.lastOpenedAt ?? b.updatedAt) - (a.lastOpenedAt ?? a.updatedAt))
}

export async function getProject(id: string): Promise<Project | undefined> {
  const list = await load()
  return list.find((p) => p.id === id)
}

export async function createProject(rootPath: string): Promise<Project> {
  const list = await load()
  const normalizedRoot = normalizePath(rootPath)
  const existing = list.find(
    (p) => p.rootPath.toLowerCase() === normalizedRoot.toLowerCase()
  )
  if (existing) return existing

  const now = Date.now()
  const project: Project = {
    id: randomUUID(),
    name: path.basename(normalizedRoot) || normalizedRoot,
    rootPath: normalizedRoot,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    expandedPaths: [],
    color: PROJECT_COLORS[list.length % PROJECT_COLORS.length]
  }
  list.push(project)
  await persist()
  return project
}

const ALLOWED_PATCH_KEYS = new Set(['name', 'expandedPaths', 'lastOpenedAt', 'color'])

export async function updateProject(id: string, patch: ProjectPatch): Promise<Project> {
  const list = await load()
  const project = list.find((p) => p.id === id)
  if (!project) throw new Error('项目不存在')

  if (typeof patch.name === 'string') {
    const name = patch.name.trim()
    if (name) project.name = name.slice(0, 120)
  }
  if (Array.isArray(patch.expandedPaths)) {
    project.expandedPaths = Array.from(new Set(patch.expandedPaths.filter((p) => typeof p === 'string'))).slice(0, 800)
  }
  if (typeof patch.lastOpenedAt === 'number') project.lastOpenedAt = patch.lastOpenedAt
  if (typeof patch.color === 'string') project.color = patch.color

  if (Object.keys(patch).some((key) => ALLOWED_PATCH_KEYS.has(key))) {
    project.updatedAt = Date.now()
    await persist()
  }
  return project
}

export async function removeProject(id: string): Promise<void> {
  const list = await load()
  const next = list.filter((p) => p.id !== id)
  if (next.length === list.length) return
  projects = next
  await persist()
}

export async function isAllowedPath(target: string): Promise<boolean> {
  const list = await load()
  const normalized = normalizePath(target)
  for (const project of list) {
    if (isPathInside(normalized, project.rootPath)) {
      try {
        const [realTarget, realRoot] = await Promise.all([
          fs.realpath(normalized),
          fs.realpath(project.rootPath)
        ])
        if (isPathInside(realTarget, realRoot)) return true
      } catch {
        // Target may not exist yet; fall back to lexical containment.
        return true
      }
    }
  }
  return false
}

export async function requireProject(id: string): Promise<Project> {
  const project = await getProject(id)
  if (!project) throw new Error('项目不存在或已被移除')
  return project
}

export async function reloadProjects(): Promise<void> {
  projects = null
}
