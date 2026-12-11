import { BrowserWindow } from 'electron'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { Project } from '@shared/types'

const watchers = new Map<string, FSWatcher>()
const timers = new Map<string, NodeJS.Timeout>()
const pending = new Map<string, Set<string>>()

function broadcast(projectId: string, dirs: Set<string>): void {
  const payload = { projectId, dirs: [...dirs] }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('fs:changed', payload)
  }
}

function queue(projectId: string, target: string): void {
  const parent = path.dirname(target)
  const set = pending.get(projectId) ?? new Set<string>()
  set.add(parent)
  pending.set(projectId, set)

  const existing = timers.get(projectId)
  if (existing) clearTimeout(existing)
  timers.set(
    projectId,
    setTimeout(() => {
      timers.delete(projectId)
      const dirs = pending.get(projectId)
      pending.delete(projectId)
      if (dirs && dirs.size > 0) broadcast(projectId, dirs)
    }, 450)
  )
}

export async function watchProject(project: Project): Promise<void> {
  await unwatchProject(project.id)
  const watcher = chokidar.watch(project.rootPath, {
    ignoreInitial: true,
    depth: 14,
    awaitWriteFinish: { stabilityThreshold: 350, pollInterval: 100 },
    ignored: (target: string) =>
      /(^|[\\/])(node_modules|\.git|\$RECYCLE\.BIN|System Volume Information)([\\/]|$)/.test(target) ||
      /(^|[\\/])~\$/.test(target) ||
      /\.tmp$/i.test(target)
  })

  watcher.on('add', (target) => queue(project.id, target))
  watcher.on('change', (target) => queue(project.id, target))
  watcher.on('unlink', (target) => queue(project.id, target))
  watcher.on('addDir', (target) => queue(project.id, target))
  watcher.on('unlinkDir', (target) => queue(project.id, target))
  watcher.on('error', () => undefined)

  watchers.set(project.id, watcher)
}

export async function unwatchProject(projectId: string): Promise<void> {
  const watcher = watchers.get(projectId)
  if (watcher) {
    try {
      await watcher.close()
    } catch {
      // ignore
    }
    watchers.delete(projectId)
  }
  const timer = timers.get(projectId)
  if (timer) clearTimeout(timer)
  timers.delete(projectId)
  pending.delete(projectId)
}

export async function closeAllWatchers(): Promise<void> {
  for (const projectId of [...watchers.keys()]) await unwatchProject(projectId)
}
