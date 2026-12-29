import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import type { TuluoApi } from '@shared/api'
import type {
  AgentLogEntry,
  AppClientSettings,
  Contact,
  KnowledgePage,
  LanAnnouncement,
  LibraryItem,
  ProjectData,
  ProjectPatch,
  SyncResult,
  SyncStatus,
  TrashEntry,
  TrashRestoreResult,
  UpdateStatus
} from '@shared/types'

const api: TuluoApi = {
  info: () => ipcRenderer.invoke('app:info'),
  selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),
  listProjects: () => ipcRenderer.invoke('project:list'),
  createProject: (rootPath) => ipcRenderer.invoke('project:create', rootPath),
  updateProject: (id, patch: ProjectPatch) => ipcRenderer.invoke('project:update', id, patch),
  removeProject: (id) => ipcRenderer.invoke('project:remove', id),
  openPath: (targetPath) => ipcRenderer.invoke('file:open', targetPath),
  scan: (projectId, dirPath, options) => ipcRenderer.invoke('project:scan', projectId, dirPath, options),
  search: (projectId, query) => ipcRenderer.invoke('project:search', projectId, query),
  folderInfo: (dirPath) => ipcRenderer.invoke('file:folderInfo', dirPath),
  readText: (filePath) => ipcRenderer.invoke('file:readText', filePath),
  readBinary: (filePath) => ipcRenderer.invoke('file:readBinary', filePath),
  openFile: (filePath) => ipcRenderer.invoke('file:open', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  fileUrl: (filePath) => `tuluo://file/?path=${encodeURIComponent(filePath)}`,
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openDataDir: () => ipcRenderer.invoke('app:openDataDir'),
  windowMinimize: () => {
    void ipcRenderer.invoke('window:minimize')
  },
  windowToggleMaximize: () => {
    void ipcRenderer.invoke('window:toggleMaximize')
  },
  windowClose: () => {
    void ipcRenderer.invoke('window:close')
  },
  setUiScale: (scale) => {
    const clamped = Math.min(1.1, Math.max(0.9, Number.isFinite(scale) ? scale : 1))
    webFrame.setZoomFactor(clamped)
  },
  selectExecutable: () => ipcRenderer.invoke('dialog:selectExecutable'),
  getAppSettings: () => ipcRenderer.invoke('app:settings:get'),
  updateAppSettings: (patch: Partial<AppClientSettings>) =>
    ipcRenderer.invoke('app:settings:update', patch),
  getStartupEnabled: () => ipcRenderer.invoke('app:startup:get'),
  setStartupEnabled: (enabled) => ipcRenderer.invoke('app:startup:set', enabled),
  sendLanAnnouncement: (payload) => ipcRenderer.invoke('lan:send', payload),
  onLanAnnouncement: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: LanAnnouncement): void =>
      callback(payload)
    ipcRenderer.on('lan:announcement', listener)
    return () => ipcRenderer.removeListener('lan:announcement', listener)
  },
  shellVerbs: (filePath) => ipcRenderer.invoke('file:shellVerbs', filePath),
  shellInvokeVerb: (filePath, verb) => ipcRenderer.invoke('file:shellInvokeVerb', filePath, verb),
  openWithMenuItem: (filePath, itemId) =>
    ipcRenderer.invoke('file:openWithMenuItem', filePath, itemId),
  detectContextPresets: () => ipcRenderer.invoke('context-menu:presets'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus): void => callback(status)
    ipcRenderer.on('updater:status', listener)
    return () => ipcRenderer.removeListener('updater:status', listener)
  },
  onWindowMaximized: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean): void =>
      callback(maximized)
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.removeListener('window:maximized', listener)
  },

  getProjectData: (projectId) => ipcRenderer.invoke('project:data:get', projectId),
  saveProjectData: (projectId, data: ProjectData) =>
    ipcRenderer.invoke('project:data:save', projectId, data),

  createFolder: (parentPath, name) => ipcRenderer.invoke('fs:createFolder', parentPath, name),
  createItem: (parentPath, kind) => ipcRenderer.invoke('fs:createItem', parentPath, kind),
  duplicateNode: (targetPath) => ipcRenderer.invoke('fs:duplicate', targetPath),
  compressNode: (targetPath) => ipcRenderer.invoke('fs:compress', targetPath),
  copyPaths: (paths, destDir) => ipcRenderer.invoke('fs:copyPaths', paths, destDir),
  importPaths: (paths, destDir, mode) => ipcRenderer.invoke('fs:importPaths', paths, destDir, mode),
  startDrag: (paths) => ipcRenderer.invoke('file:startDrag', paths),
  clipboardWriteFiles: (paths) => ipcRenderer.invoke('clipboard:writeFiles', paths),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file as File)
    } catch {
      return ''
    }
  },
  openWith: (targetPath) => ipcRenderer.invoke('file:openWith', targetPath),
  openTerminal: (dirPath) => ipcRenderer.invoke('file:openTerminal', dirPath),
  renameNode: (targetPath, newName) => ipcRenderer.invoke('fs:rename', targetPath, newName),
  batchRename: (entries) => ipcRenderer.invoke('fs:batchRename', entries),
  moveNode: (targetPath, destDir) => ipcRenderer.invoke('fs:move', targetPath, destDir),
  trashNodes: (paths) => ipcRenderer.invoke('fs:trash', paths),
  watchProject: (projectId) => ipcRenderer.invoke('project:watch', projectId),
  unwatchProject: (projectId) => ipcRenderer.invoke('project:unwatch', projectId),
  onFsChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { projectId: string; dirs: string[] }
    ): void => callback(payload)
    ipcRenderer.on('fs:changed', listener)
    return () => ipcRenderer.removeListener('fs:changed', listener)
  },

  listLibrary: () => ipcRenderer.invoke('library:list'),
  saveLibraryItem: (item: Partial<LibraryItem> & { copy?: boolean }) =>
    ipcRenderer.invoke('library:save', item),
  removeLibraryItem: (id) => ipcRenderer.invoke('library:remove', id),
  pickLibraryFiles: () => ipcRenderer.invoke('library:pickFiles'),

  listContacts: () => ipcRenderer.invoke('contacts:list'),
  saveContact: (contact: Partial<Contact>) => ipcRenderer.invoke('contacts:save', contact),
  removeContact: (id) => ipcRenderer.invoke('contacts:remove', id),
  statFiles: (paths: string[]) => ipcRenderer.invoke('file:statMany', paths),

  listKnowledge: () => ipcRenderer.invoke('knowledge:list'),
  saveKnowledgePage: (page: Partial<KnowledgePage>) => ipcRenderer.invoke('knowledge:save', page),
  removeKnowledgePage: (id) => ipcRenderer.invoke('knowledge:remove', id),

  exportLedger: (projectId, outputPath) =>
    ipcRenderer.invoke('export:ledger', projectId, outputPath),
  createDelivery: (projectId, paths, options) =>
    ipcRenderer.invoke('delivery:create', projectId, paths, options),
  revealDelivery: (projectId, deliveryId) =>
    ipcRenderer.invoke('delivery:reveal', projectId, deliveryId),
  exportProjectPackage: (projectId, password, outputPath) =>
    ipcRenderer.invoke('package:export', projectId, password, outputPath),
  importProjectPackage: (password, filePath) =>
    ipcRenderer.invoke('package:import', password, filePath),
  openVectorFile: (filePath) => ipcRenderer.invoke('map:openVector', filePath),
  listArchive: (filePath) => ipcRenderer.invoke('archive:list', filePath),

  agentStatus: () => ipcRenderer.invoke('agent:status'),
  agentStart: () => ipcRenderer.invoke('agent:start'),
  agentStop: () => ipcRenderer.invoke('agent:stop'),
  agentSetConfig: (config) => ipcRenderer.invoke('agent:config', config),
  agentResetToken: () => ipcRenderer.invoke('agent:resetToken'),
  agentLogs: () => ipcRenderer.invoke('agent:logs'),
  onAgentLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, entry: AgentLogEntry): void =>
      callback(entry)
    ipcRenderer.on('agent:log', listener)
    return () => ipcRenderer.removeListener('agent:log', listener)
  },

  syncStatus: () => ipcRenderer.invoke('sync:status'),
  syncConfigure: (config) => ipcRenderer.invoke('sync:configure', config),
  syncRun: () => ipcRenderer.invoke('sync:run'),
  syncDisconnect: () => ipcRenderer.invoke('sync:disconnect'),
  onSyncStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: SyncStatus): void =>
      callback(status)
    ipcRenderer.on('sync:status', listener)
    return () => ipcRenderer.removeListener('sync:status', listener)
  },
  onSyncApplied: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, result: SyncResult): void =>
      callback(result)
    ipcRenderer.on('sync:applied', listener)
    return () => ipcRenderer.removeListener('sync:applied', listener)
  },
  onProjectDataChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { projectId: string }): void =>
      callback(payload.projectId)
    ipcRenderer.on('project:data-changed', listener)
    return () => ipcRenderer.removeListener('project:data-changed', listener)
  },

  listTrash: (projectId?: string) => ipcRenderer.invoke('trash:list', projectId),
  moveToTrash: (projectId: string, paths: string[]) =>
    ipcRenderer.invoke('trash:move', projectId, paths),
  restoreTrash: (entryId: string): Promise<TrashRestoreResult> =>
    ipcRenderer.invoke('trash:restore', entryId),
  emptyTrash: (projectId?: string) => ipcRenderer.invoke('trash:empty', projectId)
}

contextBridge.exposeInMainWorld('tuluo', api)
