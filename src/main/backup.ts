import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const KEEP_DAYS = 14

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function backupsDir(): string {
  return path.join(app.getPath('userData'), 'backups')
}

function today(): string {
  const date = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export async function backupDataOncePerDay(): Promise<void> {
  try {
    const source = dataDir()
    const target = path.join(backupsDir(), today())
    const exists = await fs
      .stat(target)
      .then((stat) => stat.isDirectory())
      .catch(() => false)
    if (exists) return

    await fs.mkdir(target, { recursive: true })
    for (const name of ['projects.json', 'library.json', 'knowledge.json', 'settings.json', 'agent-log.json']) {
      const file = path.join(source, name)
      try {
        const stat = await fs.stat(file)
        if (stat.isFile()) await fs.copyFile(file, path.join(target, name))
      } catch {
        // Missing file is fine.
      }
    }
    try {
      await fs.cp(path.join(source, 'projects'), path.join(target, 'projects'), {
        recursive: true
      })
    } catch {
      // No project data yet.
    }

    const entries = await fs.readdir(backupsDir()).catch(() => [])
    const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000
    for (const entry of entries) {
      const full = path.join(backupsDir(), entry)
      try {
        const stat = await fs.stat(full)
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          await fs.rm(full, { recursive: true, force: true })
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // Backup must never block startup.
  }
}
