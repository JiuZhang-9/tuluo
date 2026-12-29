import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import type { AppClientSettings, CreateItemKind, NodeKind, ProjectData, ProjectPatch } from '@shared/types'
import { isPathInside, normalizePath } from './files'
import { MAX_SCAN_PAGE, scanDirectory, scanFolderInfo, searchProject } from './scan'
import {
  createProject,
  isAllowedPath,
  listProjects,
  removeProject,
  requireProject,
  updateProject
} from './storage'
import { checkForUpdates, installUpdate } from './updater'
import { deleteProjectData, getProjectData, saveProjectData } from './project-data'
import { isLibraryFilePath, listLibrary, removeLibraryItem, saveLibraryItem } from './library'
import { listContacts, removeContact, saveContact } from './contacts'
import { listKnowledge, removeKnowledgePage, saveKnowledgePage } from './knowledge'
import {
  batchRenameNodes,
  compressNode,
  copyPaths,
  createFolder,
  createItem,
  duplicateNode,
  importPaths,
  moveNode,
  renameNode,
  trashNodes
} from './file-ops'
import {
  dropWatchedPath,
  ensureDirectoryWatch,
  remapWatchedPath,
  unwatchProject,
  watchProject
} from './watcher'
import {
  createDelivery,
  exportLedger,
  exportProjectPackage,
  importProjectPackage,
  openVectorFile,
  revealDelivery
} from './exports'
import {
  getAgentStatus,
  listAgentLogs,
  resetAgentToken,
  setMcpConfig,
  startMcpServer,
  stopMcpServer
} from './mcp'
import { configureSync, disconnectSync, getSyncStatus, runSync } from './sync'
import { emptyTrash, listTrash, moveToTrash, restoreTrash } from './trash'
import { listArchive } from './archive'
import { getSettings, updateSettings } from './settings'
import { detectContextPresets } from './context-tools'
import { setMinimizeToTray } from './tray'
import { sendLanAnnouncement, setLanAnnounceEnabled } from './lan-announce'
import { invokeShellVerb, listShellVerbs } from './shell-menu'

const TEXT_LIMIT = 4 * 1024 * 1024

function windowOf(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

async function assertAllowed(target: string): Promise<string> {
  const normalized = normalizePath(target)
  if (!(await isAllowedPath(normalized)) && !(await isLibraryFilePath(normalized))) {
    throw new Error('没有权限访问该路径')
  }
  return normalized
}

function looksBinary(buffer: Buffer): boolean {
  const limit = Math.min(buffer.length, 8192)
  let zeros = 0
  for (let i = 0; i < limit; i += 1) {
    if (buffer[i] === 0) zeros += 1
  }
  return zeros > 0
}

/** Split optional tool arguments, keeping quoted groups intact. */
function splitProgramArgs(input: string | undefined): string[] {
  if (!input) return []
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let active = false
  for (const char of input) {
    if (quote) {
      if (char === quote) quote = null
      else current += char
      active = true
    } else if (char === '"' || char === "'") {
      quote = char
      active = true
    } else if (/\s/.test(char)) {
      if (active) {
        args.push(current)
        current = ''
        active = false
      }
    } else {
      current += char
      active = true
    }
  }
  if (active) args.push(current)
  return args
}

export function registerIpc(): void {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    name: '图络',
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    userData: app.getPath('userData'),
    isPackaged: app.isPackaged
  }))

  ipcMain.handle('dialog:selectFolder', async (event) => {
    const win = windowOf(event)
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: '选择项目文件夹',
          buttonLabel: '作为项目打开',
          properties: ['openDirectory', 'createDirectory']
        })
      : await dialog.showOpenDialog({
          title: '选择项目文件夹',
          properties: ['openDirectory', 'createDirectory']
        })
    if (result.canceled || result.filePaths.length === 0) return null
    return normalizePath(result.filePaths[0])
  })

  ipcMain.handle('dialog:selectExecutable', async (event) => {
    const win = windowOf(event)
    const options: Electron.OpenDialogOptions = {
      title: '选择用于打开文件的程序',
      buttonLabel: '使用此程序',
      properties: ['openFile'],
      filters: [{ name: '可执行程序', extensions: ['exe'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return normalizePath(result.filePaths[0])
  })

  const clientSettings = (settings: Awaited<ReturnType<typeof getSettings>>): AppClientSettings => ({
    minimizeToTray: settings.minimizeToTray,
    lanAnnounce: settings.lanAnnounce,
    fileOpeners: settings.fileOpeners,
    contextMenuItems: settings.contextMenuItems,
    shellContextItems: settings.shellContextItems
  })

  ipcMain.handle('app:settings:get', async () => clientSettings(await getSettings()))

  ipcMain.handle(
    'app:settings:update',
    async (_event, patch: Partial<AppClientSettings>) => {
      if (!patch || typeof patch !== 'object') throw new Error('参数无效')
      const update: Partial<import('./settings').AppSettings> = {}
      if (typeof patch.minimizeToTray === 'boolean') update.minimizeToTray = patch.minimizeToTray
      if (typeof patch.lanAnnounce === 'boolean') update.lanAnnounce = patch.lanAnnounce
      if (patch.fileOpeners && typeof patch.fileOpeners === 'object') {
        update.fileOpeners = patch.fileOpeners
      }
      if (Array.isArray(patch.contextMenuItems)) {
        update.contextMenuItems = patch.contextMenuItems
      }
      if (Array.isArray(patch.shellContextItems)) {
        update.shellContextItems = patch.shellContextItems
      }
      const next = await updateSettings(update)
      if (typeof patch.minimizeToTray === 'boolean') {
        await setMinimizeToTray(next.minimizeToTray)
      }
      if (typeof patch.lanAnnounce === 'boolean') {
        await setLanAnnounceEnabled(next.lanAnnounce)
      }
      return clientSettings(next)
    }
  )

  ipcMain.handle('app:startup:get', () => app.getLoginItemSettings().openAtLogin)
  ipcMain.handle('app:startup:set', (_event, enabled: boolean) => {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
      args: app.isPackaged ? [] : [app.getAppPath()]
    })
    return app.getLoginItemSettings().openAtLogin
  })

  ipcMain.handle(
    'lan:send',
    async (_event, payload: { title?: string; body?: string } | undefined) => {
      if (!payload || typeof payload !== 'object') throw new Error('参数无效')
      return sendLanAnnouncement(payload)
    }
  )

  ipcMain.handle('project:list', () => listProjects())

  ipcMain.handle('project:create', async (_event, rootPath: string) => {
    if (typeof rootPath !== 'string' || !rootPath.trim()) throw new Error('路径无效')
    const normalized = normalizePath(rootPath)
    const stat = await fs.stat(normalized)
    if (!stat.isDirectory()) throw new Error('请选择一个文件夹')
    return createProject(normalized)
  })

  ipcMain.handle('project:update', async (_event, id: string, patch: ProjectPatch) => {
    if (typeof id !== 'string' || !patch || typeof patch !== 'object') throw new Error('参数无效')
    return updateProject(id, patch)
  })

  ipcMain.handle('project:remove', async (_event, id: string) => {
    if (typeof id !== 'string') throw new Error('参数无效')
    await unwatchProject(id)
    await removeProject(id)
    await deleteProjectData(id)
  })

  ipcMain.handle('project:openFolder', async (_event, id: string) => {
    const project = await requireProject(id)
    const error = await shell.openPath(project.rootPath)
    if (error) throw new Error(error)
  })

  ipcMain.handle(
    'project:scan',
    async (
      _event,
      projectId: string,
      dirPath: string,
      options?: { offset?: number; limit?: number; kinds?: NodeKind[] }
    ) => {
      const project = await requireProject(projectId)
      if (typeof dirPath !== 'string') throw new Error('参数无效')
      const target = normalizePath(dirPath)
      if (!isPathInside(target, project.rootPath)) throw new Error('路径不在项目内')
      const stat = await fs.stat(target)
      if (!stat.isDirectory()) throw new Error('目标不是文件夹')
      const offset =
        typeof options?.offset === 'number' && Number.isFinite(options.offset)
          ? Math.max(0, Math.floor(options.offset))
          : 0
      const limit =
        typeof options?.limit === 'number' && Number.isFinite(options.limit)
          ? Math.max(1, Math.floor(options.limit))
          : undefined
      const kinds = Array.isArray(options?.kinds)
        ? (options!.kinds.filter((kind): kind is NodeKind => typeof kind === 'string').slice(0, 20))
        : undefined
      const result = await scanDirectory(target, { offset, limit, kinds })
      ensureDirectoryWatch(projectId, target)
      return result
    }
  )

  ipcMain.handle('project:search', async (_event, projectId: string, query: string) => {
    const project = await requireProject(projectId)
    if (typeof query !== 'string') throw new Error('参数无效')
    return searchProject(project.rootPath, query)
  })

  ipcMain.handle('file:folderInfo', async (_event, dirPath: string) => {
    if (typeof dirPath !== 'string') throw new Error('参数无效')
    const target = await assertAllowed(dirPath)
    return scanFolderInfo(target)
  })

  ipcMain.handle('file:readText', async (_event, filePath: string) => {
    const target = await assertAllowed(filePath)
    const stat = await fs.stat(target)
    if (!stat.isFile()) throw new Error('不是文件')
    const handle = await fs.open(target, 'r')
    try {
      const length = Math.min(stat.size, TEXT_LIMIT)
      const buffer = Buffer.alloc(length)
      await handle.read(buffer, 0, length, 0)
      if (looksBinary(buffer)) throw new Error('该文件不是文本文件')
      let content = buffer.toString('utf-8')
      if (content.charCodeAt(0) === 0xfeff) content = content.slice(1)
      return { content, truncated: stat.size > TEXT_LIMIT, size: stat.size }
    } finally {
      await handle.close()
    }
  })

  ipcMain.handle('file:readBinary', async (_event, filePath: string) => {
    const target = await assertAllowed(filePath)
    const stat = await fs.stat(target)
    if (!stat.isFile()) throw new Error('不是文件')
    if (stat.size > 200 * 1024 * 1024) throw new Error('文件超过 200 MB，暂不支持内嵌预览')
    const buffer = await fs.readFile(target)
    return new Uint8Array(buffer)
  })

  ipcMain.handle('file:statMany', async (_event, paths: string[]) => {
    const result: Record<string, { exists: boolean; mtimeMs: number }> = {}
    for (const candidate of paths.slice(0, 5000)) {
      if (typeof candidate !== 'string') continue
      try {
        const target = await assertAllowed(candidate)
        const stat = await fs.stat(target)
        result[candidate] = { exists: true, mtimeMs: stat.mtimeMs }
      } catch {
        result[candidate] = { exists: false, mtimeMs: 0 }
      }
    }
    return result
  })

  ipcMain.handle('file:open', async (_event, filePath: string) => {
    const target = await assertAllowed(filePath)
    try {
      const stat = await fs.stat(target)
      if (!stat.isDirectory()) {
        const ext = path.extname(target).slice(1).toLowerCase()
        const settings = await getSettings()
        const opener = settings.fileOpeners[ext]
        if (opener && existsSync(opener)) {
          const child = spawn(opener, [target], {
            detached: true,
            stdio: 'ignore'
          })
          child.unref()
          return
        }
      }
    } catch {
      // fall through to shell.openPath so the real error is reported
    }
    const error = await shell.openPath(target)
    if (error) throw new Error(error)
  })

  ipcMain.handle('file:shellVerbs', async (_event, filePath: string) => {
    const target = await assertAllowed(filePath)
    return listShellVerbs(target)
  })

  ipcMain.handle('file:shellInvokeVerb', async (_event, filePath: string, verb: string) => {
    if (typeof verb !== 'string' || !verb.trim()) throw new Error('参数无效')
    const target = await assertAllowed(filePath)
    await invokeShellVerb(target, verb)
  })

  ipcMain.handle('file:reveal', async (_event, filePath: string) => {
    const target = await assertAllowed(filePath)
    shell.showItemInFolder(target)
  })

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    if (typeof url !== 'string') throw new Error('参数无效')
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new Error('链接无效')
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('只允许打开网页链接')
    }
    await shell.openExternal(parsed.toString())
  })

  ipcMain.handle('app:openDataDir', async () => {
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    const error = await shell.openPath(app.getPath('userData'))
    if (error) throw new Error(error)
  })

  ipcMain.handle('window:minimize', (event) => {
    windowOf(event)?.minimize()
  })

  ipcMain.handle('window:toggleMaximize', (event) => {
    const win = windowOf(event)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })

  ipcMain.handle('window:close', (event) => {
    windowOf(event)?.close()
  })

  ipcMain.handle('updater:check', async () => {
    await checkForUpdates(true)
  })

  ipcMain.handle('updater:install', async () => {
    await installUpdate()
  })

  ipcMain.handle('project:data:get', async (_event, projectId: string) => getProjectData(projectId))
  ipcMain.handle('project:data:save', async (_event, projectId: string, data: ProjectData) =>
    saveProjectData(projectId, data)
  )

  ipcMain.handle('fs:createFolder', async (_event, parentPath: string, name: string) =>
    createFolder(parentPath, name)
  )
  ipcMain.handle('fs:createItem', async (_event, parentPath: string, kind: CreateItemKind) =>
    createItem(parentPath, kind)
  )
  ipcMain.handle('fs:duplicate', async (_event, targetPath: string) => duplicateNode(targetPath))
  ipcMain.handle('fs:compress', async (_event, targetPath: string) => compressNode(targetPath))
  ipcMain.handle('fs:copyPaths', async (_event, paths: string[], destDir: string) => {
    if (!Array.isArray(paths)) throw new Error('参数无效')
    return copyPaths(paths, destDir)
  })
  ipcMain.handle(
    'fs:importPaths',
    async (_event, paths: string[], destDir: string, mode: 'copy' | 'move' | 'auto') => {
      if (!Array.isArray(paths)) throw new Error('参数无效')
      return importPaths(paths, destDir, mode)
    }
  )
  ipcMain.handle('clipboard:writeFiles', async (_event, paths: string[]) => {
    if (!Array.isArray(paths)) throw new Error('参数无效')
    const allowed: string[] = []
    for (const item of paths.slice(0, 500)) {
      if (typeof item !== 'string' || !item.trim()) continue
      const target = await assertAllowed(item)
      if (!existsSync(target)) continue
      if (!allowed.includes(target)) allowed.push(target)
    }
    if (allowed.length === 0) throw new Error('没有可复制的文件')
    // 写入 Windows 系统剪贴板的文件列表（CF_HDROP），
    // 资源管理器、微信、QQ 等软件即可在图络之外直接 Ctrl+V 粘贴这些文件。
    const quoted = allowed.map((item) => `'${item.replace(/'/g, "''")}'`).join(',')
    const script = `Set-Clipboard -Path @(${quoted})`
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { windowsHide: true, stdio: 'ignore' }
      )
      child.on('error', (error) => reject(new Error(`写入系统剪贴板失败：${error.message}`)))
      child.on('exit', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`写入系统剪贴板失败（退出码 ${code}）`))
      })
    })
  })
  ipcMain.handle('file:startDrag', async (event, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) throw new Error('没有可拖出的文件')
    const allowed: string[] = []
    for (const item of paths.slice(0, 500)) {
      if (typeof item !== 'string' || !item.trim()) continue
      const target = await assertAllowed(item)
      if (!existsSync(target)) continue
      if (!allowed.includes(target)) allowed.push(target)
    }
    if (allowed.length === 0) throw new Error('没有可拖出的文件')
    const icon = app.isPackaged
      ? path.join(process.resourcesPath, 'icon.png')
      : path.join(app.getAppPath(), 'build', 'icon.png')
    event.sender.startDrag({ file: allowed[0], files: allowed, icon })
  })
  ipcMain.handle('file:openWith', async (_event, targetPath: string) => {
    const target = await assertAllowed(targetPath)
    const stat = await fs.stat(target)
    if (stat.isDirectory()) throw new Error('只能对文件使用打开方式')
    const child = spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', target], {
      detached: true,
      stdio: 'ignore'
    })
    child.unref()
  })
  ipcMain.handle('file:openTerminal', async (_event, dirPath: string) => {
    const target = await assertAllowed(dirPath)
    const stat = await fs.stat(target)
    if (!stat.isDirectory()) throw new Error('只能对文件夹打开终端')
    const child = spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/K'], {
      cwd: target,
      detached: true,
      stdio: 'ignore'
    })
    child.unref()
  })
  ipcMain.handle('context-menu:presets', () => detectContextPresets())
  ipcMain.handle('file:openWithMenuItem', async (_event, filePath: string, itemId: string) => {
    if (typeof itemId !== 'string' || !itemId.trim()) throw new Error('参数无效')
    const target = await assertAllowed(filePath)
    const settings = await getSettings()
    const item = settings.contextMenuItems.find((entry) => entry.id === itemId)
    if (!item) throw new Error('这个自定义工具已不存在，请在设置中重新添加')
    const stat = await fs.stat(target)
    if (stat.isDirectory() ? item.target === 'file' : item.target === 'folder') {
      throw new Error('这个工具不适用于当前选中的项目类型')
    }
    if (!existsSync(item.program)) {
      throw new Error('找不到程序文件，请在设置中重新选择程序')
    }
    const args = [...splitProgramArgs(item.args), target]
    try {
      const child = spawn(item.program, args, {
        cwd: stat.isDirectory() ? target : path.dirname(target),
        detached: true,
        stdio: 'ignore'
      })
      child.on('error', () => undefined)
      child.unref()
    } catch (error) {
      throw new Error(`启动程序失败：${error instanceof Error ? error.message : String(error)}`)
    }
  })
  ipcMain.handle('fs:rename', async (_event, targetPath: string, newName: string) => {
    const updated = await renameNode(targetPath, newName)
    if (updated.isDirectory) remapWatchedPath(targetPath, updated.path)
    return updated
  })
  ipcMain.handle(
    'fs:batchRename',
    async (_event, entries: Array<{ path: string; newName: string }>) => {
      const updated = await batchRenameNodes(entries)
      entries.forEach((entry, index) => {
        const next = updated[index]
        if (next?.isDirectory) remapWatchedPath(entry.path, next.path)
      })
      return updated
    }
  )
  ipcMain.handle('fs:move', async (_event, targetPath: string, destDir: string) => {
    const updated = await moveNode(targetPath, destDir)
    if (updated.isDirectory) remapWatchedPath(targetPath, updated.path)
    return updated
  })
  ipcMain.handle('fs:trash', async (_event, paths: string[]) => {
    if (!Array.isArray(paths)) throw new Error('参数无效')
    await trashNodes(paths)
    for (const target of paths) {
      if (typeof target === 'string') dropWatchedPath(target)
    }
  })

  ipcMain.handle('project:watch', async (_event, projectId: string) => {
    const project = await requireProject(projectId)
    await watchProject(project)
  })
  ipcMain.handle('project:unwatch', async (_event, projectId: string) => {
    await unwatchProject(projectId)
  })

  ipcMain.handle('library:list', () => listLibrary())
  ipcMain.handle('library:save', async (_event, item: Parameters<typeof saveLibraryItem>[0]) =>
    saveLibraryItem(item)
  )
  ipcMain.handle('library:remove', async (_event, id: string) => removeLibraryItem(id))
  ipcMain.handle('contacts:list', () => listContacts())
  ipcMain.handle('contacts:save', async (_event, item: Parameters<typeof saveContact>[0]) =>
    saveContact(item)
  )
  ipcMain.handle('contacts:remove', async (_event, id: string) => removeContact(id))
  ipcMain.handle('library:pickFiles', async (event) => {
    const win = windowOf(event)
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: '选择资料文件',
          properties: ['openFile', 'multiSelections']
        })
      : await dialog.showOpenDialog({
          title: '选择资料文件',
          properties: ['openFile', 'multiSelections']
        })
    if (result.canceled) return []
    return result.filePaths.map((item) => normalizePath(item))
  })

  ipcMain.handle('knowledge:list', () => listKnowledge())
  ipcMain.handle('knowledge:save', async (_event, page: Parameters<typeof saveKnowledgePage>[0]) =>
    saveKnowledgePage(page)
  )
  ipcMain.handle('knowledge:remove', async (_event, id: string) => removeKnowledgePage(id))

  ipcMain.handle('export:ledger', async (event, projectId: string, outputPath?: string) =>
    exportLedger(event, projectId, outputPath)
  )
  ipcMain.handle(
    'delivery:create',
    async (
      event,
      projectId: string,
      paths: string[],
      options: { name?: string; cleanNames?: boolean; outputPath?: string }
    ) => createDelivery(event, projectId, paths, options)
  )
  ipcMain.handle('delivery:reveal', async (_event, projectId: string, deliveryId: string) =>
    revealDelivery(projectId, deliveryId)
  )
  ipcMain.handle(
    'package:export',
    async (event, projectId: string, password?: string, outputPath?: string) =>
      exportProjectPackage(event, projectId, password, outputPath)
  )
  ipcMain.handle('package:import', async (event, password?: string, filePath?: string) =>
    importProjectPackage(event, password, filePath)
  )
  ipcMain.handle('map:openVector', async (event, filePath?: string) =>
    openVectorFile(event, filePath)
  )
  ipcMain.handle('archive:list', async (_event, filePath: string) => listArchive(filePath))

  ipcMain.handle('agent:status', () => getAgentStatus())
  ipcMain.handle('agent:start', () => setMcpConfig({ enabled: true }))
  ipcMain.handle('agent:stop', () => setMcpConfig({ enabled: false }))
  ipcMain.handle(
    'agent:config',
    async (_event, config: { enabled?: boolean; port?: number; allowWrite?: boolean }) =>
    setMcpConfig(config)
  )
  ipcMain.handle('agent:resetToken', async () => resetAgentToken())
  ipcMain.handle('agent:logs', () => listAgentLogs())
  ipcMain.handle('agent:stopServer', () => stopMcpServer())
  ipcMain.handle('agent:startServer', () => startMcpServer())

  ipcMain.handle('sync:status', () => getSyncStatus())
  ipcMain.handle('sync:configure', async (_event, config: Parameters<typeof configureSync>[0]) =>
    configureSync(config)
  )
  ipcMain.handle('sync:run', () => runSync())
  ipcMain.handle('sync:disconnect', () => disconnectSync())

  ipcMain.handle('trash:list', async (_event, projectId?: string) => listTrash(projectId))
  ipcMain.handle('trash:move', async (_event, projectId: string, paths: string[]) => {
    if (!Array.isArray(paths)) throw new Error('参数无效')
    return moveToTrash(projectId, paths)
  })
  ipcMain.handle('trash:restore', async (_event, entryId: string) => restoreTrash(entryId))
  ipcMain.handle('trash:empty', async (_event, projectId?: string) => emptyTrash(projectId))
}
