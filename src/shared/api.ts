import type {
  AppInfo,
  Project,
  ProjectPatch,
  ScanResult,
  SearchResult,
  TextFileResult,
  UpdateStatus
} from './types'

export interface TuluoApi {
  info: () => Promise<AppInfo>
  selectFolder: () => Promise<string | null>
  listProjects: () => Promise<Project[]>
  createProject: (rootPath: string) => Promise<Project>
  updateProject: (id: string, patch: ProjectPatch) => Promise<Project>
  removeProject: (id: string) => Promise<void>
  openPath: (targetPath: string) => Promise<void>
  scan: (projectId: string, dirPath: string) => Promise<ScanResult>
  search: (projectId: string, query: string) => Promise<SearchResult>
  readText: (filePath: string) => Promise<TextFileResult>
  readBinary: (filePath: string) => Promise<Uint8Array>
  openFile: (filePath: string) => Promise<void>
  revealFile: (filePath: string) => Promise<void>
  fileUrl: (filePath: string) => string
  openExternal: (url: string) => Promise<void>
  openDataDir: () => Promise<void>
  windowMinimize: () => void
  windowToggleMaximize: () => void
  windowClose: () => void
  checkForUpdates: () => Promise<void>
  installUpdate: () => Promise<void>
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
  onWindowMaximized: (callback: (maximized: boolean) => void) => () => void
}
