import { app, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

const SHORTCUT_NAME = '图络'
const APP_USER_MODEL_ID = 'com.tuluo.app'

function desktopShortcutPath(): string {
  return path.join(app.getPath('desktop'), `${SHORTCUT_NAME}.lnk`)
}

function startMenuShortcutPath(): string {
  return path.join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    `${SHORTCUT_NAME}.lnk`
  )
}

function createShortcut(shortcutPath: string): void {
  shell.writeShortcutLink(shortcutPath, 'create', {
    target: process.execPath,
    cwd: path.dirname(process.execPath),
    description: '图络 TuLuo — 以思维导图管理项目与资料',
    icon: process.execPath,
    iconIndex: 0,
    appUserModelId: APP_USER_MODEL_ID
  })
}

/**
 * 自动更新时旧版卸载器可能清掉快捷方式却没有重建（keep-shortcuts 失效）。
 * 只在升级后首次启动、且桌面和开始菜单快捷方式同时缺失时补建，
 * 避免把用户自己删掉的快捷方式又装回去。
 */
export function ensureShortcutsAfterUpdate(): void {
  if (!app.isPackaged) return
  try {
    const marker = path.join(app.getPath('userData'), 'last-run-version')
    let previous = ''
    try {
      previous = fs.readFileSync(marker, 'utf-8').trim()
    } catch {
      previous = ''
    }
    const current = app.getVersion()
    const updatedLaunch = process.argv.includes('--updated')
    if (previous === current && !updatedLaunch) return
    fs.writeFileSync(marker, current, 'utf-8')
    if (previous === current) return
    const desktop = desktopShortcutPath()
    const startMenu = startMenuShortcutPath()
    if (!fs.existsSync(desktop) && !fs.existsSync(startMenu)) {
      createShortcut(desktop)
      createShortcut(startMenu)
    }
  } catch {
    // 快捷方式修复失败不影响启动
  }
}
