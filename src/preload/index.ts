import { contextBridge, ipcRenderer } from 'electron'
import type { TuluoApi } from '@shared/api'
import type { ProjectPatch, UpdateStatus } from '@shared/types'

const api: TuluoApi = {
  info: () => ipcRenderer.invoke('app:info'),
  selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),
  listProjects: () => ipcRenderer.invoke('project:list'),
  createProject: (rootPath) => ipcRenderer.invoke('project:create', rootPath),
  updateProject: (id, patch: ProjectPatch) => ipcRenderer.invoke('project:update', id, patch),
  removeProject: (id) => ipcRenderer.invoke('project:remove', id),
  openPath: (targetPath) => ipcRenderer.invoke('file:open', targetPath),
  scan: (projectId, dirPath) => ipcRenderer.invoke('project:scan', projectId, dirPath),
  search: (projectId, query) => ipcRenderer.invoke('project:search', projectId, query),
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
  }
}

contextBridge.exposeInMainWorld('tuluo', api)
