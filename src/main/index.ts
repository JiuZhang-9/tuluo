import { app, BrowserWindow, Menu, nativeTheme, screen, shell } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { registerFileProtocol, registerFileScheme } from './protocol'
import { registerIpc } from './ipc'
import { initUpdater } from './updater'
import { ensureShortcutsAfterUpdate } from './shortcuts'
import { ensureExecutableRepairGuard } from './repair'
import { startMcpServer } from './mcp'
import { startSyncScheduler } from './sync'
import { backupDataOncePerDay } from './backup'
import { ensureTray, initWindowBehavior, markAppQuitting, shouldHideOnClose } from './tray'
import { initLanAnnounce } from './lan-announce'

registerFileScheme()

if (!app.isPackaged) {
  app.commandLine.appendSwitch('remote-debugging-port', '51234')
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null

interface WindowState {
  x?: number
  y?: number
  width?: number
  height?: number
  maximized?: boolean
}

function windowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function readWindowState(): WindowState {
  try {
    const raw = readFileSync(windowStatePath(), 'utf-8')
    const parsed = JSON.parse(raw) as WindowState
    if (!parsed || typeof parsed !== 'object') return {}
    return {
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? Math.round(parsed.x) : undefined,
      y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? Math.round(parsed.y) : undefined,
      width:
        typeof parsed.width === 'number' && Number.isFinite(parsed.width)
          ? Math.round(parsed.width)
          : undefined,
      height:
        typeof parsed.height === 'number' && Number.isFinite(parsed.height)
          ? Math.round(parsed.height)
          : undefined,
      maximized: parsed.maximized === true
    }
  } catch {
    return {}
  }
}

function resolveWindowBounds(): {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
} {
  const saved = readWindowState()
  const width = Math.max(1080, Math.min(saved.width ?? 1440, 4096))
  const height = Math.max(680, Math.min(saved.height ?? 900, 4096))
  const maximized = Boolean(saved.maximized)
  if (saved.x !== undefined && saved.y !== undefined) {
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea
      const overlapX =
        Math.min(saved.x! + width, area.x + area.width) - Math.max(saved.x!, area.x)
      const overlapY =
        Math.min(saved.y! + height, area.y + area.height) - Math.max(saved.y!, area.y)
      return overlapX >= 120 && overlapY >= 80
    })
    if (visible) return { x: saved.x, y: saved.y, width, height, maximized }
  }
  return { width, height, maximized }
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  try {
    const maximized = win.isMaximized()
    const bounds = win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()
    const state: WindowState = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      maximized
    }
    mkdirSync(path.dirname(windowStatePath()), { recursive: true })
    writeFileSync(windowStatePath(), JSON.stringify(state), 'utf-8')
  } catch {
    // ignore window state persistence failures
  }
}

function createWindow(): BrowserWindow {
  const saved = resolveWindowBounds()
  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 1080,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1114' : '#e9eef2',
    title: '图络',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true
    }
  })

  let stateTimer: NodeJS.Timeout | null = null
  const scheduleStateSave = (): void => {
    if (stateTimer) clearTimeout(stateTimer)
    stateTimer = setTimeout(() => {
      stateTimer = null
      saveWindowState(win)
    }, 300)
  }

  win.once('ready-to-show', () => {
    if (saved.maximized) win.maximize()
    win.show()
  })

  win.on('resize', scheduleStateSave)
  win.on('move', scheduleStateSave)
  win.on('maximize', () => {
    scheduleStateSave()
    win.webContents.send('window:maximized', true)
  })
  win.on('unmaximize', () => {
    scheduleStateSave()
    win.webContents.send('window:maximized', false)
  })
  win.on('close', (event) => {
    if (stateTimer) clearTimeout(stateTimer)
    stateTimer = null
    saveWindowState(win)
    if (shouldHideOnClose()) {
      event.preventDefault()
      ensureTray()
      win.hide()
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    if (url !== current) event.preventDefault()
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.tuluo.app')
  Menu.setApplicationMenu(null)
  registerFileProtocol()
  registerIpc()
  await initWindowBehavior()
  ensureShortcutsAfterUpdate()
  ensureExecutableRepairGuard()

  mainWindow = createWindow()
  initUpdater()
  void initLanAnnounce()
  void startMcpServer()
  void startSyncScheduler()
  void backupDataOncePerDay()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    } else {
      const win = BrowserWindow.getAllWindows()[0]
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })
})

app.on('before-quit', () => {
  markAppQuitting()
})

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
