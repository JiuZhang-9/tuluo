import type {
  AgentLogEntry,
  AgentStatus,
  AppClientSettings,
  AppInfo,
  Contact,
  ContextMenuPreset,
  CreateItemKind,
  DeliveryRecord,
  FileNode,
  FolderInfo,
  ImportPathsResult,
  KnowledgePage,
  LanAnnouncement,
  LibraryItem,
  Project,
  ProjectData,
  ProjectPatch,
  ScanOptions,
  ScanResult,
  SearchResult,
  ShellVerb,
  SyncResult,
  SyncStatus,
  TextFileResult,
  TrashEntry,
  TrashRestoreResult,
  UpdateStatus,
  VectorFile,
  ArchiveListing
} from './types'

export interface TuluoApi {
  info: () => Promise<AppInfo>
  selectFolder: () => Promise<string | null>
  listProjects: () => Promise<Project[]>
  createProject: (rootPath: string) => Promise<Project>
  updateProject: (id: string, patch: ProjectPatch) => Promise<Project>
  removeProject: (id: string) => Promise<void>
  openPath: (targetPath: string) => Promise<void>
  scan: (projectId: string, dirPath: string, options?: ScanOptions) => Promise<ScanResult>
  search: (projectId: string, query: string) => Promise<SearchResult>
  folderInfo: (dirPath: string) => Promise<FolderInfo>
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
  setUiScale: (scale: number) => void
  selectExecutable: () => Promise<string | null>
  getAppSettings: () => Promise<AppClientSettings>
  updateAppSettings: (patch: Partial<AppClientSettings>) => Promise<AppClientSettings>
  getStartupEnabled: () => Promise<boolean>
  setStartupEnabled: (enabled: boolean) => Promise<boolean>
  sendLanAnnouncement: (payload: { title: string; body: string }) => Promise<boolean>
  onLanAnnouncement: (callback: (announcement: LanAnnouncement) => void) => () => void
  shellVerbs: (filePath: string) => Promise<ShellVerb[]>
  shellInvokeVerb: (filePath: string, verb: string) => Promise<void>
  openWithMenuItem: (filePath: string, itemId: string) => Promise<void>
  detectContextPresets: () => Promise<ContextMenuPreset[]>
  checkForUpdates: () => Promise<void>
  installUpdate: () => Promise<void>
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
  onWindowMaximized: (callback: (maximized: boolean) => void) => () => void

  getProjectData: (projectId: string) => Promise<ProjectData>
  saveProjectData: (projectId: string, data: ProjectData) => Promise<ProjectData>

  createFolder: (parentPath: string, name: string) => Promise<FileNode>
  createItem: (parentPath: string, kind: CreateItemKind) => Promise<FileNode>
  duplicateNode: (targetPath: string) => Promise<FileNode>
  compressNode: (targetPath: string) => Promise<FileNode>
  copyPaths: (paths: string[], destDir: string) => Promise<FileNode[]>
  importPaths: (
    paths: string[],
    destDir: string,
    mode: 'copy' | 'move' | 'auto'
  ) => Promise<ImportPathsResult>
  startDrag: (paths: string[]) => Promise<void>
  clipboardWriteFiles: (paths: string[]) => Promise<void>
  getPathForFile: (file: unknown) => string
  openWith: (targetPath: string) => Promise<void>
  openTerminal: (dirPath: string) => Promise<void>
  renameNode: (targetPath: string, newName: string) => Promise<FileNode>
  batchRename: (entries: Array<{ path: string; newName: string }>) => Promise<FileNode[]>
  moveNode: (targetPath: string, destDir: string) => Promise<FileNode>
  trashNodes: (paths: string[]) => Promise<void>
  watchProject: (projectId: string) => Promise<void>
  unwatchProject: (projectId: string) => Promise<void>
  onFsChanged: (callback: (payload: { projectId: string; dirs: string[] }) => void) => () => void

  listLibrary: () => Promise<LibraryItem[]>
  saveLibraryItem: (item: Partial<LibraryItem> & { copy?: boolean }) => Promise<LibraryItem>
  removeLibraryItem: (id: string) => Promise<void>
  pickLibraryFiles: () => Promise<string[]>

  listContacts: () => Promise<Contact[]>
  saveContact: (contact: Partial<Contact>) => Promise<Contact>
  removeContact: (id: string) => Promise<void>
  statFiles: (paths: string[]) => Promise<Record<string, { exists: boolean; mtimeMs: number }>>

  listKnowledge: () => Promise<KnowledgePage[]>
  saveKnowledgePage: (page: Partial<KnowledgePage>) => Promise<KnowledgePage>
  removeKnowledgePage: (id: string) => Promise<void>

  exportLedger: (projectId: string, outputPath?: string) => Promise<string | null>
  createDelivery: (
    projectId: string,
    paths: string[],
    options: { name?: string; cleanNames?: boolean; outputPath?: string }
  ) => Promise<DeliveryRecord | null>
  revealDelivery: (projectId: string, deliveryId: string) => Promise<void>
  exportProjectPackage: (
    projectId: string,
    password?: string,
    outputPath?: string
  ) => Promise<string | null>
  importProjectPackage: (password?: string, filePath?: string) => Promise<Project | null>
  openVectorFile: (filePath?: string) => Promise<VectorFile | null>
  listArchive: (filePath: string) => Promise<ArchiveListing>

  agentStatus: () => Promise<AgentStatus>
  agentStart: () => Promise<AgentStatus>
  agentStop: () => Promise<AgentStatus>
  agentSetConfig: (config: { enabled?: boolean; port?: number; allowWrite?: boolean }) => Promise<AgentStatus>
  agentResetToken: () => Promise<string>
  agentLogs: () => Promise<AgentLogEntry[]>
  onAgentLog: (callback: (entry: AgentLogEntry) => void) => () => void

  syncStatus: () => Promise<SyncStatus>
  syncConfigure: (config: {
    folder?: string
    password?: string
    enabled?: boolean
  }) => Promise<SyncStatus>
  syncRun: () => Promise<SyncResult>
  syncDisconnect: () => Promise<SyncStatus>
  onSyncStatus: (callback: (status: SyncStatus) => void) => () => void
  onSyncApplied: (callback: (result: SyncResult) => void) => () => void
  onProjectDataChanged: (callback: (projectId: string) => void) => () => void

  listTrash: (projectId?: string) => Promise<TrashEntry[]>
  moveToTrash: (projectId: string, paths: string[]) => Promise<TrashEntry[]>
  restoreTrash: (entryId: string) => Promise<TrashRestoreResult>
  emptyTrash: (projectId?: string) => Promise<number>
}

