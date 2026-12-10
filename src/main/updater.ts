import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '@shared/types'

let initialized = false
let startupTimer: NodeJS.Timeout | null = null
let periodicTimer: NodeJS.Timeout | null = null
let downloaded = false

function broadcast(status: UpdateStatus): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updater:status', status)
  }
}

function status(state: UpdateStatus['state'], extra: Partial<UpdateStatus> = {}): UpdateStatus {
  return { state, ...extra }
}

export function initUpdater(): void {
  if (initialized) return
  initialized = true

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false

  autoUpdater.on('checking-for-update', () => broadcast(status('checking')))
  autoUpdater.on('update-available', (info) =>
    broadcast(status('available', { version: info.version }))
  )
  autoUpdater.on('update-not-available', () => broadcast(status('not-available')))
  autoUpdater.on('download-progress', (progress) =>
    broadcast(status('downloading', { percent: Math.round(progress.percent) }))
  )
  autoUpdater.on('update-downloaded', (info) => {
    downloaded = true
    broadcast(status('downloaded', { version: info.version }))
  })
  autoUpdater.on('error', (error) => {
    broadcast(status('error', { message: error?.message?.slice(0, 300) || '检查更新失败' }))
  })

  if (!app.isPackaged) {
    broadcast(status('disabled', { message: '开发模式不检查更新' }))
    return
  }

  startupTimer = setTimeout(() => {
    void checkForUpdates(false)
  }, 8000)
  startupTimer.unref?.()

  periodicTimer = setInterval(() => {
    void checkForUpdates(false)
  }, 4 * 60 * 60 * 1000)
  periodicTimer.unref?.()
}

export async function checkForUpdates(manual: boolean): Promise<void> {
  if (!app.isPackaged) {
    broadcast(status('disabled', { message: '开发模式不检查更新' }))
    return
  }
  try {
    await autoUpdater.checkForUpdates()
  } catch (error) {
    const message = error instanceof Error ? error.message : '检查更新失败'
    broadcast(status('error', { message: manual ? message.slice(0, 300) : undefined }))
  }
}

export async function installUpdate(): Promise<void> {
  if (!downloaded) throw new Error('更新尚未下载完成')
  setImmediate(() => {
    autoUpdater.quitAndInstall(false, true)
  })
}
