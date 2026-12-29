export type CreateItemKind = 'folder' | 'docx' | 'xlsx' | 'txt' | 'md'

export type NodeKind =
  | 'folder'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'word'
  | 'excel'
  | 'ppt'
  | 'text'
  | 'code'
  | 'archive'
  | 'cad'
  | 'app'
  | 'other'

export interface FileNode {
  /** Stable identity across rename/move on the same volume (dev:ino), or path fallback. */
  id: string
  /** Absolute, normalized path. Used as the node id. */
  path: string
  name: string
  parentPath: string
  isDirectory: boolean
  kind: NodeKind
  ext: string
  size: number
  mtimeMs: number
}

export interface FolderTypeStat {
  kind: NodeKind
  count: number
}

export interface FolderInfo {
  path: string
  /** Immediate entries (folders + files), excluding junk and symlinks. */
  total: number
  folders: number
  files: number
  birthtimeMs: number
  mtimeMs: number
  /** File counts by kind, sorted by count descending. */
  types: FolderTypeStat[]
}

export interface Project {
  id: string
  name: string
  rootPath: string
  createdAt: number
  updatedAt: number
  lastOpenedAt?: number
  expandedPaths: string[]
  color?: string
}

export interface ProjectPatch {
  name?: string
  expandedPaths?: string[]
  lastOpenedAt?: number
  color?: string
}

export interface AppInfo {
  version: string
  name: string
  platform: string
  arch: string
  electron: string
  node: string
  chrome: string
  userData: string
  isPackaged: boolean
}

export interface ScanOptions {
  offset?: number
  limit?: number
  /** When set, only files whose kind is in this list are returned (folders are excluded). */
  kinds?: NodeKind[]
}

export interface ScanResult {
  dirPath: string
  children: FileNode[]
  /** True only when the directory exceeds the hard entry cap. */
  truncated: boolean
  /** Total usable entries after sorting (bounded by the hard cap). */
  total: number
  offset: number
  limit: number
  hasMore: boolean
}

export interface SearchResult {
  nodes: FileNode[]
  truncated: boolean
}

export interface TextFileResult {
  content: string
  truncated: boolean
  size: number
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error'
  | 'disabled'

export interface UpdateStatus {
  state: UpdateState
  version?: string
  percent?: number
  message?: string
}

export interface NodeMeta {
  color?: string
  note?: string
  finalVersion?: boolean
  tags?: string[]
  location?: {
    path: string
    name: string
    parentPath: string
    isDirectory: boolean
    kind: NodeKind
    ext: string
    size: number
    mtimeMs: number
  }
  updatedAt?: number
}

export type ContextMenuItemTarget = 'file' | 'folder' | 'both'

export interface ContextMenuItem {
  id: string
  label: string
  program: string
  args?: string
  target: ContextMenuItemTarget
}

export interface ContextMenuPreset {
  id: string
  label: string
  description: string
  program: string
  target: ContextMenuItemTarget
}

export type ShellContextTarget = 'file' | 'folder'

export interface ShellContextItem {
  id: string
  /** 规范化标签路径（\u001f 分隔），调用时用于匹配 Windows 菜单项 */
  verbId: string
  /** 展示用标签模板（{name} / {stem} 会被替换成当前节点名称） */
  label: string
  /** 应用对象：文件节点或文件夹节点 */
  target: ShellContextTarget
  /** 文件节点的扩展名（小写、不含点）；文件夹为空字符串 */
  ext: string
}

export interface AppClientSettings {
  minimizeToTray: boolean
  lanAnnounce: boolean
  fileOpeners: Record<string, string>
  contextMenuItems: ContextMenuItem[]
  shellContextItems: ShellContextItem[]
}

export interface LanAnnouncement {
  title: string
  body: string
  fromName: string
  ts: number
}

export type TransferMode = 'copy' | 'move' | 'auto'

export interface ImportPathsResult {
  nodes: FileNode[]
  copied: number
  moved: number
  skipped: number
  errors?: string[]
}

export interface ShellVerb {
  id: string
  label: string
  /** 原始标签路径，如 ["7-Zip", "添加到压缩包..."] */
  labels?: string[]
}

export type TaskStatus = 'todo' | 'doing' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high'

export interface Task {
  id: string
  title: string
  description?: string
  status: TaskStatus
  priority: TaskPriority
  startDate?: string
  dueDate?: string
  assignees: string[]
  dependencies?: string[]
  createdAt: number
  updatedAt: number
}

export type ReviewStatus = 'pending' | 'passed' | 'rejected'

export interface Review {
  id: string
  title: string
  reviewer?: string
  date?: string
  status: ReviewStatus
  stage?: string
  location?: string
  result?: 'pending' | 'passed' | 'passed-with-changes' | 'rejected'
  participants?: string[]
  notes?: string
  createdAt: number
  updatedAt: number
}

export interface Contact {
  id: string
  name: string
  title?: string
  unit?: string
  phone?: string
  email?: string
  color?: string
  tags: string[]
  createdAt: number
  updatedAt: number
}

export interface ProjectContact {
  contactId: string
  role?: string
}

export interface ReferenceLink {
  id: string
  dirPath: string
  targetPath: string
  name: string
  kind: NodeKind
  ext: string
  size: number
  mtimeMs: number
  createdAt: number
}

export interface CanvasNote {
  id: string
  text: string
  color: string
  x: number
  y: number
  nodePath?: string
  createdAt: number
  updatedAt: number
}

export interface CustomField {
  id: string
  name: string
  value: string
}

export interface DeliveryFile {
  path: string
  mtimeMs: number
}

export interface DeliveryRecord {
  id: string
  name: string
  outputPath: string
  fileCount: number
  createdAt: number
  files: DeliveryFile[]
}

export interface MapPoint {
  id: string
  name: string
  lat: number
  lng: number
}

export interface Bookmark {
  id: string
  path: string
  name: string
  parentPath: string
  isDirectory: boolean
  kind: NodeKind
  ext: string
  size: number
  mtimeMs: number
  createdAt: number
}

export interface ProjectData {
  version: 1
  nodeMeta: Record<string, NodeMeta>
  tasks: Task[]
  reviews: Review[]
  customFields: CustomField[]
  deliveries: DeliveryRecord[]
  mapPoints: MapPoint[]
  contacts: ProjectContact[]
  references: ReferenceLink[]
  notes: CanvasNote[]
  bookmarks: Bookmark[]
  updatedAt: number
}

export function emptyProjectData(): ProjectData {
  return {
    version: 1,
    nodeMeta: {},
    tasks: [],
    reviews: [],
    customFields: [],
    deliveries: [],
    mapPoints: [],
    contacts: [],
    references: [],
    notes: [],
    bookmarks: [],
    updatedAt: Date.now()
  }
}

export type LibraryType = 'standard' | 'template' | 'data' | 'image' | 'case' | 'other'

export interface LibraryItem {
  id: string
  name: string
  type: LibraryType
  category?: string
  tags: string[]
  filePath?: string
  description?: string
  copied?: boolean
  missing?: boolean
  sourceMtime?: number
  status?: 'active' | 'replaced' | 'stopped'
  createdAt: number
  updatedAt: number
}

export interface KnowledgeVersion {
  at: number
  title: string
  content: string
}

export interface KnowledgePage {
  id: string
  title: string
  content: string
  parentId: string | null
  createdAt: number
  updatedAt: number
  versions: KnowledgeVersion[]
}

export type VectorKind = 'geojson' | 'kml' | 'kmz' | 'shp' | 'zip'

export interface VectorFile {
  kind: VectorKind
  name: string
  data: Uint8Array
  dbf?: Uint8Array
  prj?: string
}

export interface AgentLogEntry {
  id: string
  at: number
  tool: string
  args: string
  ok: boolean
  error?: string
  durationMs: number
}

export interface AgentStatus {
  running: boolean
  enabled: boolean
  allowWrite: boolean
  port: number
  endpoint: string
  token: string
  requestCount: number
  lastError?: string
  startedAt?: number
}

export interface SyncStatus {
  configured: boolean
  enabled: boolean
  folder: string
  passwordSet: boolean
  running: boolean
  lastSyncAt: number | null
  lastError: string
  deviceId: string
}

export interface SyncResult {
  uploaded: number
  downloaded: number
  skipped: number
  conflicts: number
  message?: string
}

export interface TrashEntry {
  id: string
  projectId: string
  projectName?: string
  name: string
  originalPath: string
  isDirectory: boolean
  deletedAt: number
}

export interface TrashRestoreResult {
  projectId: string
  originalPath: string
  restoredPath: string
}

export interface ArchiveEntry {
  name: string
  size: number
  isDirectory: boolean
}

export interface ArchiveListing {
  entries: ArchiveEntry[]
  truncated: boolean
}


