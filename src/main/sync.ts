import { app, BrowserWindow, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync
} from 'node:crypto'
import type { SyncResult, SyncStatus } from '@shared/types'
import { reloadKnowledge } from './knowledge'
import { reloadLibrary } from './library'
import { getSettings, updateSettings } from './settings'
import { reloadProjects } from './storage'

const MAGIC = Buffer.from('TLSY1')
const SYNC_DIR = 'tuluo-sync'

interface SyncEntry {
  file: string
  updatedAt: number
  deviceId: string
  hash: string
}

interface SyncManifest {
  version: 1
  updatedAt: number
  deviceId: string
  files: Record<string, SyncEntry>
}

interface Domain {
  key: string
  localPath: string
}

let syncRunning = false
let syncTimer: NodeJS.Timeout | null = null
let startupTimer: NodeJS.Timeout | null = null

function dataDir(): string {
  return path.join(app.getPath('userData'), 'data')
}

function projectsFile(): string {
  return path.join(dataDir(), 'projects.json')
}

function libraryFile(): string {
  return path.join(dataDir(), 'library.json')
}

function knowledgeFile(): string {
  return path.join(dataDir(), 'knowledge.json')
}

function projectDataFile(id: string): string {
  return path.join(dataDir(), 'projects', `${id}.json`)
}

function hash(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

function blobName(domain: string): string {
  return `${createHash('sha256').update(domain).digest('hex').slice(0, 32)}.tlus`
}

function encrypt(content: Buffer, password: string): Buffer {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(content), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), ciphertext])
}

function decrypt(payload: Buffer, password: string): Buffer {
  if (payload.subarray(0, 5).toString() !== 'TLSY1') throw new Error('同步文件格式不正确')
  const salt = payload.subarray(5, 21)
  const iv = payload.subarray(21, 33)
  const tag = payload.subarray(33, 49)
  const ciphertext = payload.subarray(49)
  const key = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()])
  } catch {
    throw new Error('同步密码错误或文件已损坏')
  }
}

function stamp(): string {
  const date = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function writeAtomic(target: string, content: Buffer | string): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.tmp`
  await fs.writeFile(temp, content)
  await fs.rename(temp, target)
}

async function backupLocal(domain: string, content: Buffer): Promise<void> {
  const dir = path.join(dataDir(), 'sync-backups', stamp())
  await fs.mkdir(dir, { recursive: true })
  const safe = domain.replace(/[^a-zA-Z0-9._-]/g, '_')
  await fs.writeFile(path.join(dir, `${safe}.json`), content)
}

async function getSyncPassword(): Promise<string | null> {
  const settings = await getSettings()
  if (!settings.syncPasswordEnc) return null
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(settings.syncPasswordEnc, 'base64'))
    }
    return Buffer.from(settings.syncPasswordEnc, 'base64').toString('utf-8')
  } catch {
    return null
  }
}

async function encodePassword(password: string): Promise<string> {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(password).toString('base64')
  }
  return Buffer.from(password, 'utf-8').toString('base64')
}

function syncRoot(folder: string): string {
  return path.join(folder, SYNC_DIR)
}

function manifestFile(folder: string): string {
  return path.join(syncRoot(folder), 'manifest.json')
}

function blobsDir(folder: string): string {
  return path.join(syncRoot(folder), 'blobs')
}

async function readManifest(folder: string): Promise<SyncManifest> {
  try {
    const raw = await fs.readFile(manifestFile(folder), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<SyncManifest>
    if (!parsed || typeof parsed !== 'object' || !parsed.files) throw new Error('invalid manifest')
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
      files: parsed.files as Record<string, SyncEntry>
    }
  } catch {
    return { version: 1, updatedAt: 0, deviceId: '', files: {} }
  }
}

async function writeManifest(folder: string, manifest: SyncManifest): Promise<void> {
  await fs.mkdir(syncRoot(folder), { recursive: true })
  await writeAtomic(manifestFile(folder), JSON.stringify(manifest, null, 2))
}

async function collectDomains(folder: string, manifest: SyncManifest): Promise<Domain[]> {
  const domains: Domain[] = [
    { key: 'projects', localPath: projectsFile() },
    { key: 'library', localPath: libraryFile() },
    { key: 'knowledge', localPath: knowledgeFile() }
  ]

  const projectIds = new Set<string>()
  try {
    const raw = await fs.readFile(projectsFile(), 'utf-8')
    const list = JSON.parse(raw) as Array<{ id?: string }>
    for (const item of list) if (item.id) projectIds.add(item.id)
  } catch {
    // No local projects file yet.
  }
  for (const key of Object.keys(manifest.files)) {
    if (key.startsWith('project:')) projectIds.add(key.slice('project:'.length))
  }
  for (const id of projectIds) {
    domains.push({ key: `project:${id}`, localPath: projectDataFile(id) })
  }
  return domains
}

async function syncDomain(
  folder: string,
  manifest: SyncManifest,
  domain: Domain,
  password: string,
  deviceId: string,
  result: SyncResult
): Promise<void> {
  const remote = manifest.files[domain.key]
  const existsLocal = await fs
    .stat(domain.localPath)
    .then((stat) => stat.isFile())
    .catch(() => false)

  if (!existsLocal && !remote) return
  if (!existsLocal && remote) {
    const remotePath = path.join(blobsDir(folder), remote.file)
    const payload = await fs.readFile(remotePath)
    const plain = decrypt(payload, password)
    if (hash(plain) !== remote.hash) throw new Error('同步文件校验失败')
    await writeAtomic(domain.localPath, plain)
    const stat = await fs.stat(domain.localPath)
    manifest.files[domain.key] = {
      file: remote.file,
      updatedAt: Math.max(remote.updatedAt, stat.mtimeMs),
      deviceId,
      hash: hash(plain)
    }
    result.downloaded += 1
    return
  }

  const localContent = await fs.readFile(domain.localPath)
  const localStat = await fs.stat(domain.localPath)
  const localHash = hash(localContent)

  if (!remote) {
    const file = blobName(domain.key)
    const payload = encrypt(localContent, password)
    await writeAtomic(path.join(blobsDir(folder), file), payload)
    manifest.files[domain.key] = {
      file,
      updatedAt: localStat.mtimeMs,
      deviceId,
      hash: localHash
    }
    result.uploaded += 1
    return
  }

  if (remote.hash === localHash) {
    result.skipped += 1
    return
  }

  const remoteBlobPath = path.join(blobsDir(folder), remote.file)
  const remoteExists = await fs
    .stat(remoteBlobPath)
    .then((stat) => stat.isFile())
    .catch(() => false)

  if (!remoteExists) {
    const file = blobName(domain.key)
    const payload = encrypt(localContent, password)
    await writeAtomic(path.join(blobsDir(folder), file), payload)
    manifest.files[domain.key] = {
      file,
      updatedAt: localStat.mtimeMs,
      deviceId,
      hash: localHash
    }
    result.uploaded += 1
    return
  }

  const remoteNewer = remote.updatedAt > localStat.mtimeMs + 1000 && remote.deviceId !== deviceId
  const localNewer = localStat.mtimeMs > remote.updatedAt + 1000

  if (remoteNewer) {
    await backupLocal(domain.key, localContent)
    const payload = await fs.readFile(remoteBlobPath)
    const plain = decrypt(payload, password)
    await writeAtomic(domain.localPath, plain)
    const stat = await fs.stat(domain.localPath)
    manifest.files[domain.key] = {
      file: remote.file,
      updatedAt: Math.max(remote.updatedAt, stat.mtimeMs),
      deviceId,
      hash: hash(plain)
    }
    result.downloaded += 1
    return
  }

  if (localNewer || remote.deviceId === deviceId) {
    const file = remote.file || blobName(domain.key)
    const payload = encrypt(localContent, password)
    await writeAtomic(path.join(blobsDir(folder), file), payload)
    manifest.files[domain.key] = {
      file,
      updatedAt: localStat.mtimeMs,
      deviceId,
      hash: localHash
    }
    result.uploaded += 1
    return
  }

  // Same-ish timestamp, different devices and different content: remote wins, local is backed up.
  await backupLocal(domain.key, localContent)
  const payload = await fs.readFile(remoteBlobPath)
  const plain = decrypt(payload, password)
  await writeAtomic(domain.localPath, plain)
  const stat = await fs.stat(domain.localPath)
  manifest.files[domain.key] = {
    file: remote.file,
    updatedAt: Math.max(remote.updatedAt, stat.mtimeMs),
    deviceId,
    hash: hash(plain)
  }
  result.conflicts += 1
  result.downloaded += 1
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const settings = await getSettings()
  return {
    configured: Boolean(settings.syncFolder),
    enabled: settings.syncEnabled,
    folder: settings.syncFolder,
    passwordSet: Boolean(settings.syncPasswordEnc),
    running: syncRunning,
    lastSyncAt: settings.lastSyncAt,
    lastError: settings.lastSyncError,
    deviceId: settings.deviceId
  }
}

function broadcastStatus(status: SyncStatus): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('sync:status', status)
  }
}

function broadcastApplied(result: SyncResult): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('sync:applied', result)
  }
}

export async function runSync(): Promise<SyncResult> {
  if (syncRunning) throw new Error('同步正在进行中')
  const settings = await getSettings()
  if (!settings.syncFolder) throw new Error('还没有选择同步文件夹')
  const password = await getSyncPassword()
  if (!password) throw new Error('还没有设置同步密码')

  syncRunning = true
  broadcastStatus(await getSyncStatus())
  const result: SyncResult = { uploaded: 0, downloaded: 0, skipped: 0, conflicts: 0 }

  try {
    const folder = settings.syncFolder
    const stat = await fs.stat(folder)
    if (!stat.isDirectory()) throw new Error('同步文件夹不存在')
    await fs.mkdir(blobsDir(folder), { recursive: true })

    const manifest = await readManifest(folder)
    const domains = await collectDomains(folder, manifest)

    for (const domain of domains) {
      try {
        await syncDomain(folder, manifest, domain, password, settings.deviceId, result)
      } catch (error) {
        result.conflicts += 1
        result.message = `${result.message ? `${result.message}\n` : ''}${
          domain.key
        }: ${error instanceof Error ? error.message : String(error)}`
      }
    }

    manifest.version = 1
    manifest.updatedAt = Date.now()
    manifest.deviceId = settings.deviceId
    await writeManifest(folder, manifest)

    if (result.downloaded > 0) {
      await reloadProjects()
      reloadLibrary()
      reloadKnowledge()
      broadcastApplied(result)
    }

    await updateSettings({ lastSyncAt: Date.now(), lastSyncError: result.message ?? '' })
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSettings({ lastSyncError: message })
    throw error
  } finally {
    syncRunning = false
    broadcastStatus(await getSyncStatus())
  }
}

export async function configureSync(config: {
  folder?: string
  password?: string
  enabled?: boolean
}): Promise<SyncStatus> {
  const settings = await getSettings()
  const patch: { syncFolder?: string; syncPasswordEnc?: string; syncEnabled?: boolean } = {}
  let folder = settings.syncFolder

  if (config.folder !== undefined) {
    const normalized = path.resolve(config.folder)
    const stat = await fs.stat(normalized)
    if (!stat.isDirectory()) throw new Error('同步位置不是文件夹')
    await fs.mkdir(syncRoot(normalized), { recursive: true })
    patch.syncFolder = normalized
    folder = normalized
  }

  if (config.password !== undefined) {
    if (!config.password.trim()) throw new Error('同步密码不能为空')
    patch.syncPasswordEnc = await encodePassword(config.password)
  }

  if (config.enabled !== undefined) patch.syncEnabled = config.enabled

  await updateSettings(patch)
  await startSyncScheduler()

  if (config.enabled === true && folder) {
    void runSync().catch(() => undefined)
  }
  return getSyncStatus()
}

export async function disconnectSync(): Promise<SyncStatus> {
  if (syncTimer) clearInterval(syncTimer)
  if (startupTimer) clearTimeout(startupTimer)
  syncTimer = null
  startupTimer = null
  await updateSettings({
    syncFolder: '',
    syncEnabled: false,
    syncPasswordEnc: '',
    lastSyncAt: null,
    lastSyncError: ''
  })
  return getSyncStatus()
}

export async function startSyncScheduler(): Promise<void> {
  if (syncTimer) clearInterval(syncTimer)
  if (startupTimer) clearTimeout(startupTimer)
  syncTimer = null
  startupTimer = null

  const settings = await getSettings()
  if (!settings.syncEnabled || !settings.syncFolder || !settings.syncPasswordEnc) return

  startupTimer = setTimeout(() => {
    void runSync().catch(() => undefined)
  }, 8000)
  startupTimer.unref?.()

  syncTimer = setInterval(() => {
    void runSync().catch(() => undefined)
  }, 60_000)
  syncTimer.unref?.()
}
