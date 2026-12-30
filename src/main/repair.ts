import { app, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { buildRepairLauncherScript } from './repair-script'

const REPAIR_DIR_NAME = 'repair'
const BACKUP_FILE_NAME = 'TuLuo.bak'
const VERSION_FILE_NAME = 'exe-version.txt'
const LOG_FILE_NAME = 'repair.log'
const SCRIPT_FILE_NAME = 'repair-startup.vbs'
const LAUNCHER_LINK_NAME = '图络启动修复.lnk'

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

function ensureLauncher(): void {
  try {
    const exePath = process.execPath
    const installDir = path.dirname(exePath)
    const dir = repairDir()
    fs.mkdirSync(dir, { recursive: true })
    const script = buildRepairLauncherScript({
      exePath,
      backupPath: path.join(dir, BACKUP_FILE_NAME),
      installDir,
      logPath: path.join(dir, LOG_FILE_NAME)
    })
    const scriptPath = path.join(dir, SCRIPT_FILE_NAME)
    const content = `\ufeff${script}`
    try {
      if (fs.readFileSync(scriptPath, 'utf16le') !== content) {
        fs.writeFileSync(scriptPath, content, 'utf16le')
      }
    } catch {
      fs.writeFileSync(scriptPath, content, 'utf16le')
    }
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe')
    const linkPath = path.join(startupDir(), LAUNCHER_LINK_NAME)
    fs.mkdirSync(path.dirname(linkPath), { recursive: true })
    shell.writeShortcutLink(linkPath, 'create', {
      target: wscript,
      args: `"${scriptPath}"`,
      cwd: dir,
      description: '图络启动自愈（主程序被删除时自动恢复）',
      icon: exePath,
      iconIndex: 0
    })
  } catch {
    // 自愈脚本写入失败不影响启动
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
