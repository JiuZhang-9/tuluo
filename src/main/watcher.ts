import { BrowserWindow } from 'electron'
import { watch, type FSWatcher } from 'node:fs'
import type { Project } from '@shared/types'
import { isPathInside, normalizePath } from './files'

/**
 * Only directories whose contents we actually loaded get a watcher.
 *
 * The old implementation used chokidar on the whole project tree with
 * depth: 14. Chokidar crawls every nested directory at startup and creates a
 * watcher per file, which made large projects slow and memory-hungry long
 * before the user expanded anything. A single non-recursive fs.watch per
 * loaded directory is enough: when children change, the renderer reloads
 * just that directory.
 */
interface ProjectWatch {
  rootPath: string
  dirs: Map<string, FSWatcher>
  timers: Map<string, NodeJS.Timeout>
}

const projects = new Map<string, ProjectWatch>()
const WATCH_DEBOUNCE_MS = 320

function broadcast(projectId: string, dirPath: string): void {
  const payload = { projectId, dirs: [dirPath] }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('fs:changed', payload)
  }
}

function closeOne(state: ProjectWatch, dirPath: string): void {
  const timer = state.timers.get(dirPath)
  if (timer) clearTimeout(timer)
  state.timers.delete(dirPath)
  const watcher = state.dirs.get(dirPath)
  if (watcher) {
    try {
      watcher.close()
    } catch {
      // already closed
    }
    state.dirs.delete(dirPath)
  }
}

function schedule(projectId: string, state: ProjectWatch, dirPath: string): void {
  const existing = state.timers.get(dirPath)
  if (existing) clearTimeout(existing)
  state.timers.set(
    dirPath,
    setTimeout(() => {
      state.timers.delete(dirPath)
      if (projects.get(projectId) === state) broadcast(projectId, dirPath)
    }, WATCH_DEBOUNCE_MS)
  )
}

function openOne(projectId: string, state: ProjectWatch, dirPath: string): void {
  if (state.dirs.has(dirPath)) return
  try {
    const watcher = watch(dirPath, { persistent: true }, () => {
      schedule(projectId, state, dirPath)
    })
    watcher.on('error', () => {
      if (projects.get(projectId) === state) closeOne(state, dirPath)
    })
    state.dirs.set(dirPath, watcher)
  } catch {
    // Directory disappeared or is not watchable; expansion will retry.
  }
}

export async function watchProject(project: Project): Promise<void> {
  await unwatchProject(project.id)
  const rootPath = normalizePath(project.rootPath)
  const state: ProjectWatch = {
    rootPath,
    dirs: new Map(),
    timers: new Map()
  }
  projects.set(project.id, state)
  openOne(project.id, state, rootPath)
}

/** Start watching a single directory; called for every directory page we scan. */
export function ensureDirectoryWatch(projectId: string, dirPath: string): void {
  const state = projects.get(projectId)
  if (!state) return
  const target = normalizePath(dirPath)
  if (!isPathInside(target, state.rootPath)) return
  openOne(projectId, state, target)
}

/** Keep watchers attached when a watched directory is renamed or moved. */
export function remapWatchedPath(oldPath: string, newPath: string): void {
  const oldNorm = normalizePath(oldPath)
  const newNorm = normalizePath(newPath)
  if (oldNorm === newNorm) return
  for (const [projectId, state] of projects) {
    if (!isPathInside(oldNorm, state.rootPath)) continue
    const separator = oldNorm.includes('\\') ? '\\' : '/'
    const matches = [...state.dirs.keys()].filter(
      (key) => key === oldNorm || key.startsWith(`${oldNorm}${separator}`)
    )
    if (matches.length === 0) continue
    const nextPaths = matches.map((key) =>
      key === oldNorm ? newNorm : `${newNorm}${key.slice(oldNorm.length)}`
    )
    for (const key of matches) closeOne(state, key)
    for (const next of nextPaths) openOne(projectId, state, next)
  }
}

/** Drop watchers for a deleted/trashed directory and everything below it. */
export function dropWatchedPath(targetPath: string): void {
  const norm = normalizePath(targetPath)
  for (const state of projects.values()) {
    if (!isPathInside(norm, state.rootPath)) continue
    const separator = norm.includes('\\') ? '\\' : '/'
    for (const key of [...state.dirs.keys()]) {
      if (key === norm || key.startsWith(`${norm}${separator}`)) closeOne(state, key)
    }
  }
}

export async function unwatchProject(projectId: string): Promise<void> {
  const state = projects.get(projectId)
  if (!state) return
  for (const key of [...state.dirs.keys()]) closeOne(state, key)
  for (const timer of state.timers.values()) clearTimeout(timer)
  state.timers.clear()
  projects.delete(projectId)
}

export async function closeAllWatchers(): Promise<void> {
  for (const projectId of [...projects.keys()]) await unwatchProject(projectId)
}
