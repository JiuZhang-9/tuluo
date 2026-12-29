import { app, BrowserWindow, net } from 'electron'
import { autoUpdater } from 'electron-updater'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { UpdateStatus } from '@shared/types'
import { parseLatestYml, type UpdateFeedFile } from './update-feed'

const OWNER = 'JiuZhang-9'
const REPO = 'tuluo'
const USER_AGENT = 'tuluo-updater'

interface GitHubReleaseAsset {
  id: number
  name: string
  size: number
  url: string
  browser_download_url: string
}

interface GitHubRelease {
  tag_name?: string
  name?: string
  body?: string
  published_at?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GitHubReleaseAsset[]
}

interface RawUpdateInfo {
  version: string
  files?: UpdateFeedFile[]
  path?: string
  sha512?: string
  [key: string]: unknown
}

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

function log(message: string): void {
  try {
    const file = path.join(app.getPath('userData'), 'updater.log')
    try {
      const info = fs.statSync(file)
      if (info.size > 200 * 1024) fs.truncateSync(file, 0)
    } catch {
      // missing log file is fine
    }
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`, 'utf8')
  } catch {
    // logging must never break updates
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name
  return String(error)
}

/**
 * electron-updater 的 GitHub provider 会访问 github.com 的 releases.atom 和
 * releases/download 链接；部分网络环境只能访问 api.github.com 和
 * release-assets.githubusercontent.com。这里改走 GitHub REST API 获取
 * 最新 Release 和 latest.yml，下载时使用资产 API 地址（会重定向到可用的
 * release-assets 域名），下载校验与 NSIS 安装仍交给 electron-updater。
 */
class GitHubApiProvider {
  private requestHeaders: Record<string, string> | null = null
  private assetsByName = new Map<string, GitHubReleaseAsset>()

  constructor(
    private readonly owner: string,
    private readonly repo: string
  ) {}

  setRequestHeaders(headers: Record<string, string> | null): void {
    this.requestHeaders = headers
  }

  get fileExtraDownloadHeaders(): Record<string, string> {
    return { Accept: 'application/octet-stream', 'User-Agent': USER_AGENT }
  }

  get isUseMultipleRangeRequest(): boolean {
    return false
  }

  async getLatestVersion(): Promise<RawUpdateInfo> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': USER_AGENT,
      ...(this.requestHeaders ?? {})
    }
    const releaseUrl = `https://api.github.com/repos/${this.owner}/${this.repo}/releases/latest`
    const releaseResponse = await net.fetch(releaseUrl, { headers })
    if (!releaseResponse.ok) {
      throw new Error(`GitHub API 返回 ${releaseResponse.status}（${releaseUrl}）`)
    }
    const release = (await releaseResponse.json()) as GitHubRelease
    if (!release || release.draft) throw new Error('没有可用的正式版本')
    const tag = String(release.tag_name ?? '')
    if (!tag) throw new Error('最新 Release 缺少 tag')

    const assets = Array.isArray(release.assets) ? release.assets : []
    this.assetsByName = new Map(assets.map((asset) => [asset.name.toLowerCase(), asset]))
    const latestAsset = assets.find((asset) => asset.name.toLowerCase() === 'latest.yml')
    if (!latestAsset) throw new Error('最新版本缺少 latest.yml')

    const feedResponse = await net.fetch(latestAsset.url, {
      headers: { Accept: 'application/octet-stream', 'User-Agent': USER_AGENT }
    })
    if (!feedResponse.ok) {
      throw new Error(`读取 latest.yml 失败（${feedResponse.status}）`)
    }
    const feed = parseLatestYml(await feedResponse.text())
    const files: UpdateFeedFile[] =
      feed.files.length > 0
        ? feed.files
        : feed.path
          ? [{ url: feed.path, sha512: feed.sha512 }]
          : []
    if (files.length === 0) throw new Error('latest.yml 缺少文件信息')
    const version = feed.version ?? tag.replace(/^v/, '')
    log(`latest release ${tag}, feed version ${version}, files ${files.map((file) => file.url).join(', ')}`)
    return {
      tag,
      version,
      releaseName: release.name || `图络 ${tag}`,
      releaseNotes: release.body ?? null,
      releaseDate: release.published_at ?? feed.releaseDate ?? new Date().toISOString(),
      files,
      path: feed.path ?? files[0].url,
      sha512: feed.sha512 ?? files[0].sha512
    }
  }

  resolveFiles(updateInfo: RawUpdateInfo): Array<{ url: URL; info: UpdateFeedFile }> {
    const infoFiles =
      updateInfo.files && updateInfo.files.length > 0
        ? updateInfo.files
        : updateInfo.path
          ? [{ url: updateInfo.path, sha512: updateInfo.sha512 }]
          : []
    return infoFiles.map((info) => {
      const asset = this.assetsByName.get(info.url.toLowerCase())
      if (!asset) throw new Error(`Release 中缺少更新文件：${info.url}`)
      return { url: new URL(asset.url), info }
    })
  }
}

export function initUpdater(): void {
  if (initialized) return
  initialized = true

  autoUpdater.autoDownload = true
  // 由 installUpdate 先退出应用再启动安装包，避免应用仍占用文件时安装器就开始卸载旧版
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false
  autoUpdater.disableDifferentialDownload = true
  autoUpdater.disableWebInstaller = true
  const updater = autoUpdater as unknown as { clientPromise: Promise<unknown> | null }
  updater.clientPromise = Promise.resolve(new GitHubApiProvider(OWNER, REPO))

  autoUpdater.on('checking-for-update', () => {
    log('checking for update')
    broadcast(status('checking'))
  })
  autoUpdater.on('update-available', (info) => {
    log(`update available: ${info.version}`)
    broadcast(status('available', { version: info.version }))
  })
  autoUpdater.on('update-not-available', () => {
    log('no update available')
    broadcast(status('not-available'))
  })
  autoUpdater.on('download-progress', (progress) => {
    log(`download progress ${Math.round(progress.percent)}%`)
    broadcast(status('downloading', { percent: Math.round(progress.percent) }))
  })
  autoUpdater.on('update-downloaded', (info) => {
    downloaded = true
    log(`update downloaded: ${info.version}`)
    broadcast(status('downloaded', { version: info.version }))
  })
  autoUpdater.on('error', (error) => {
    const message = errorMessage(error)
    log(`updater error: ${message}`)
    broadcast(status('error', { message: message.slice(0, 300) }))
  })

  if (!app.isPackaged) {
    broadcast(status('disabled', { message: '开发模式不检查更新' }))
    return
  }

  startupTimer = setTimeout(() => {
    void checkForUpdates(false)
  }, 8000)
  startupTimer.unref?.()

  periodicTimer = setInterval(
    () => {
      void checkForUpdates(false)
    },
    15 * 60 * 1000
  )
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
    const message = errorMessage(error)
    log(`check failed (manual=${manual}): ${message}`)
    broadcast(status('error', { message: message.slice(0, 300) }))
  }
}

function psQuote(value: string): string {
  return value.replace(/'/g, "''")
}

/**
 * 更新安装必须等旧进程完全退出后再运行安装包。
 * 直接 quitAndInstall 会在 app 退出前就启动 NSIS，
 * 旧卸载器遇到被占用的 TuLuo.exe 会把主程序排进重启删除队列，下次开机就被系统删掉。
 */
export async function installUpdate(): Promise<void> {
  if (!downloaded) throw new Error('更新尚未下载完成')
  const helper = (autoUpdater as unknown as { downloadedUpdateHelper?: { file?: string | null } | null })
    .downloadedUpdateHelper
  const installer = helper?.file ?? ''
  if (!installer || !fs.existsSync(installer)) throw new Error('找不到已下载的更新安装包')

  try {
    const userData = app.getPath('userData')
    const scriptPath = path.join(userData, 'install-update.ps1')
    const helperLogPath = path.join(userData, 'install-update.log')
    const script = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      `$installer = '${psQuote(installer)}'`,
      `$logFile = '${psQuote(helperLogPath)}'`,
      "function Log([string]$message) { Add-Content -Path $logFile -Value ((Get-Date).ToString('o') + ' ' + $message) -Encoding UTF8 }",
      "Log ('helper started; installer exists: ' + (Test-Path -LiteralPath $installer))",
      'try {',
      "  Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue | ForEach-Object { try { $_.WaitForExit(20000) | Out-Null } catch {} }",
      '  $deadline = (Get-Date).AddSeconds(15)',
      "  while ((Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 300 }",
      "  Log 'TuLuo exited; starting installer'",
      "  $proc = Start-Process -FilePath $installer -ArgumentList '/S','--updated','--force-run' -PassThru",
      "  Log ('installer started pid=' + $proc.Id)",
      '} catch {',
      "  Log ('error: ' + $_.Exception.Message)",
      '}'
    ].join('\r\n')
    fs.writeFileSync(scriptPath, `\ufeff${script}`, 'utf8')

    // 不能用 spawn(..., { detached: true }) 直接起 powershell：在 Electron 进程里
    // PowerShell 会以退出码 0 立即返回而不执行脚本；改用 wscript 启动隐藏的 PowerShell，
    // 它不随 Electron 退出而结束，并能等旧进程退出后再运行安装包并自动重启。
    const vbsPath = path.join(userData, 'install-update.vbs')
    const vbs = [
      'Set sh = CreateObject("WScript.Shell")',
      `sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${scriptPath}""", 0, False`
    ].join('\r\n')
    fs.writeFileSync(vbsPath, `\ufeff${vbs}`, 'utf16le')

    const wscript = path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'wscript.exe'
    )
    const child = spawn(wscript, [vbsPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    })
    child.unref()
    log(`update ${app.getVersion()} -> installer scheduled after exit: ${installer}`)
    setImmediate(() => app.quit())
  } catch (error) {
    log(`install helper failed: ${errorMessage(error)}, fallback to quitAndInstall`)
    setImmediate(() => autoUpdater.quitAndInstall(true, true))
  }
}
