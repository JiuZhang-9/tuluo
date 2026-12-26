import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'

export interface AppSettings {
  mcpEnabled: boolean
  mcpPort: number
  mcpToken: string
  mcpAllowWrite: boolean
  syncFolder: string
  syncEnabled: boolean
  syncPasswordEnc: string
  deviceId: string
  lastSyncAt: number | null
  lastSyncError: string
  minimizeToTray: boolean
  lanAnnounce: boolean
  fileOpeners: Record<string, string>
}

function normalizeOpeners(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {}
  const result: Record<string, string> = {}
  for (const [rawKey, rawValue] of Object.entries(raw as Record<string, unknown>).slice(0, 200)) {
    const key = String(rawKey).trim().toLowerCase().replace(/^\./, '')
    if (!/^[a-z0-9]{1,16}$/.test(key)) continue
    if (typeof rawValue !== 'string' || !rawValue.trim()) continue
    result[key] = rawValue.trim()
  }
  return result
}

let cache: AppSettings | null = null
let writeChain: Promise<void> = Promise.resolve()

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function fileFor(): string {
  return path.join(dataDir(), 'settings.json')
}

function defaults(): AppSettings {
  return {
    mcpEnabled: false,
    mcpPort: 3921,
    mcpToken: randomBytes(24).toString('hex'),
    mcpAllowWrite: false,
    syncFolder: '',
    syncEnabled: false,
    syncPasswordEnc: '',
    deviceId: randomUUID(),
    lastSyncAt: null,
    lastSyncError: '',
    minimizeToTray: false,
    lanAnnounce: false,
    fileOpeners: {}
  }
}

function normalize(raw: unknown): AppSettings {
  const base = defaults()
  if (!raw || typeof raw !== 'object') return base
  const value = raw as Partial<AppSettings>
  return {
    mcpEnabled: value.mcpEnabled === true,
    mcpPort:
      typeof value.mcpPort === 'number' && value.mcpPort >= 1024 && value.mcpPort <= 65535
        ? value.mcpPort
        : base.mcpPort,
    mcpToken:
      typeof value.mcpToken === 'string' && value.mcpToken.length >= 16
        ? value.mcpToken
        : base.mcpToken,
    mcpAllowWrite: value.mcpAllowWrite === true,
    syncFolder: typeof value.syncFolder === 'string' ? value.syncFolder : '',
    syncEnabled: value.syncEnabled === true,
    syncPasswordEnc: typeof value.syncPasswordEnc === 'string' ? value.syncPasswordEnc : '',
    deviceId:
      typeof value.deviceId === 'string' && value.deviceId.length > 0 ? value.deviceId : base.deviceId,
    lastSyncAt: typeof value.lastSyncAt === 'number' ? value.lastSyncAt : null,
    lastSyncError: typeof value.lastSyncError === 'string' ? value.lastSyncError : '',
    minimizeToTray: value.minimizeToTray === true,
    lanAnnounce: value.lanAnnounce === true,
    fileOpeners: normalizeOpeners(value.fileOpeners)
  }
}

export async function getSettings(): Promise<AppSettings> {
  if (cache) return { ...cache }
  try {
    const raw = await fs.readFile(fileFor(), 'utf-8')
    cache = normalize(JSON.parse(raw))
  } catch {
    cache = defaults()
  }
  return { ...cache }
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings()
  const next = normalize({ ...current, ...patch })
  cache = next
  const target = fileFor()
  const temp = `${target}.${process.pid}.tmp`
  const payload = JSON.stringify(next, null, 2)
  writeChain = writeChain.then(async () => {
    await fs.mkdir(dataDir(), { recursive: true })
    await fs.writeFile(temp, payload, 'utf-8')
    await fs.rename(temp, target)
  })
  await writeChain
  return { ...next }
}

export async function resetMcpToken(): Promise<string> {
  const token = randomBytes(24).toString('hex')
  await updateSettings({ mcpToken: token })
  return token
}
