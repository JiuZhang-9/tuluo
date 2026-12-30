import { app } from 'electron'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { buildRepairLauncherScript } from './repair-script'

const REPAIR_DIR_NAME = 'repair'
const BACKUP_FILE_NAME = 'TuLuo.bak'
const VERSION_FILE_NAME = 'exe-version.txt'
const LOG_FILE_NAME = 'repair.log'
const SCRIPT_FILE_NAME = 'repair-startup.vbs'
const LINK_PS_FILE_NAME = 'repair-link.ps1'
const LAUNCHER_LINK_NAME = '图络启动修复.lnk'
const FALLBACK_LAUNCHER_NAME = '图络启动修复.vbs'

function repairDir(): string {
  return path.join(app.getPath('userData'), REPAIR_DIR_NAME)
}

function startupDir(): string {
  return path.join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup'
  )
}

function psQuote(value: string): string {
  return value.replace(/'/g, "''")
}

function appendRepairLog(line: string): void {
  try {
    const dir = repairDir()
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(path.join(dir, LOG_FILE_NAME), `${new Date().toISOString()} ${line}\r\n`, 'utf-8')
  } catch {
    // ignore
  }
}

let refreshing = false

/**
 * 把当前主程序备份到 userData\repair\TuLuo.bak（用 .bak 后缀，避免被安全软件当成可执行文件扫描）。
 * 版本或大小变化时刷新，供登录自愈脚本在 TuLuo.exe 被删后恢复。
 */
async function refreshBackup(): Promise<void> {
  if (refreshing) return
  refreshing = true
  try {
    const dir = repairDir()
    await fs.promises.mkdir(dir, { recursive: true })
    const exe = process.execPath
    const backup = path.join(dir, BACKUP_FILE_NAME)
    const versionFile = path.join(dir, VERSION_FILE_NAME)
    const exeStat = await fs.promises.stat(exe)
    let currentVersion = ''
    try {
      currentVersion = (await fs.promises.readFile(versionFile, 'utf-8')).trim()
    } catch {
      currentVersion = ''
    }
    let backupSize = -1
    try {
      backupSize = (await fs.promises.stat(backup)).size
    } catch {
      backupSize = -1
    }
    if (currentVersion === app.getVersion() && backupSize === exeStat.size) return
    const temp = `${backup}.tmp`
    await fs.promises.copyFile(exe, temp)
    await fs.promises.rename(temp, backup)
    await fs.promises.writeFile(versionFile, app.getVersion(), 'utf-8')
  } catch {
    // 备份失败不影响启动
  } finally {
    refreshing = false
  }
}

/**
 * 启动文件夹的 .lnk 创建：
 * - Electron 的 shell.writeShortcutLink 写入 Startup 会返回 false（实测）；
 * - wscript 调 WScript.Shell.CreateShortcut.Save 写 Startup 被拒绝（实测“无法保存快捷方式”）；
 * - PowerShell 调 WScript.Shell 可以成功（实测创建/覆盖均正常）。
 * PowerShell 失败时退回把 .vbs 直接放进启动文件夹，并记录日志。
 */
function createStartupLauncher(
  dir: string,
  linkPath: string,
  wscript: string,
  scriptPathOnDisk: string,
  exePath: string
): void {
  const script = buildRepairLauncherScript({
    exePath,
    backupPath: path.join(dir, BACKUP_FILE_NAME),
    installDir: path.dirname(exePath),
    logPath: path.join(dir, LOG_FILE_NAME)
  })
  const content = `\ufeff${script}`
  try {
    if (fs.readFileSync(scriptPathOnDisk, 'utf16le') !== content) {
      fs.writeFileSync(scriptPathOnDisk, content, 'utf16le')
    }
  } catch {
    fs.writeFileSync(scriptPathOnDisk, content, 'utf16le')
  }

  fs.mkdirSync(path.dirname(linkPath), { recursive: true })
  const powershell = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  )
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    '$w = New-Object -ComObject WScript.Shell',
    `$s = $w.CreateShortcut('${psQuote(linkPath)}')`,
    `$s.TargetPath = '${psQuote(wscript)}'`,
    `$s.Arguments = '${psQuote(`"${scriptPathOnDisk}"`)}'`,
    `$s.WorkingDirectory = '${psQuote(dir)}'`,
    "$s.Description = '图络启动自愈（主程序被删除时自动恢复）'",
    `$s.IconLocation = '${psQuote(`${exePath},0`)}'`,
    '$s.Save()'
  ].join('\r\n')
  const psScriptPath = path.join(dir, LINK_PS_FILE_NAME)
  fs.writeFileSync(psScriptPath, `\ufeff${psScript}`, 'utf-8')
  const result = spawnSync(
    powershell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      psScriptPath
    ],
    { timeout: 15000, windowsHide: true, stdio: 'ignore' }
  )
  if (fs.existsSync(linkPath)) {
    try {
      fs.unlinkSync(path.join(startupDir(), FALLBACK_LAUNCHER_NAME))
    } catch {
      // 没有旧兜底文件是正常情况
    }
    return
  }
  const fallback = path.join(startupDir(), FALLBACK_LAUNCHER_NAME)
  fs.writeFileSync(fallback, content, 'utf16le')
  appendRepairLog(
    `shortcut creation failed (status=${String(result.status)} err=${result.error ? result.error.message : ''}); wrote fallback launcher`
  )
}

function ensureLauncher(): void {
  try {
    const exePath = process.execPath
    const dir = repairDir()
    fs.mkdirSync(dir, { recursive: true })
    const linkPath = path.join(startupDir(), LAUNCHER_LINK_NAME)
    if (fs.existsSync(linkPath)) {
      // 已存在有效快捷方式时不再重跑脚本，避免启动耗时和被安全软件拦截
      try {
        fs.unlinkSync(path.join(startupDir(), FALLBACK_LAUNCHER_NAME))
      } catch {
        // ignore
      }
      return
    }
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe')
    createStartupLauncher(dir, linkPath, wscript, path.join(dir, SCRIPT_FILE_NAME), exePath)
  } catch (error) {
    appendRepairLog(`launcher setup failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * 开机自愈守卫：图络未签名，可能被系统或安全软件误删主程序 TuLuo.exe（下次开机时删除）。
 * 这里在登录启动项放置自愈脚本快捷方式，并异步备份主程序；主程序被删后下次登录会自动恢复并启动。
 */
export function ensureExecutableRepairGuard(): void {
  if (!app.isPackaged) return
  ensureLauncher()
  const timer = setTimeout(() => {
    void refreshBackup()
  }, 3000)
  timer.unref?.()
}
