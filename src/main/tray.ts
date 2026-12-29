import { app, BrowserWindow, Menu, Tray, nativeImage } from 'electron'
import path from 'node:path'
import { getSettings } from './settings'

let tray: Tray | null = null
let minimizeToTray = false
let quitting = false

function iconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(app.getAppPath(), 'build', 'icon.png')
}

function showMainWindow(): void {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

export function ensureTray(): void {
  if (tray) return
  try {
    const image = nativeImage.createFromPath(iconPath())
    tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16 }))
    tray.setToolTip('图络 TuLuo')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '显示图络', click: showMainWindow },
        { type: 'separator' },
        {
          label: '退出图络',
          click: () => {
            quitting = true
            app.quit()
          }
        }
      ])
    )
    tray.on('click', showMainWindow)
    tray.on('double-click', showMainWindow)
  } catch {
    tray = null
  }
}

export function destroyTray(): void {
  if (!tray) return
  try {
    tray.destroy()
  } catch {
    // ignore
  }
  tray = null
}

export async function initWindowBehavior(): Promise<void> {
  const settings = await getSettings()
  minimizeToTray = settings.minimizeToTray
  if (minimizeToTray) ensureTray()
}

export async function setMinimizeToTray(enabled: boolean): Promise<void> {
  minimizeToTray = enabled
  if (enabled) ensureTray()
  else destroyTray()
}

export function markAppQuitting(): void {
  quitting = true
}

export function shouldHideOnClose(): boolean {
  return minimizeToTray && !quitting
}
