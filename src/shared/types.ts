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

export interface ScanResult {
  dirPath: string
  children: FileNode[]
  truncated: boolean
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
  updatedAt?: number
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
  notes?: string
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

export interface ProjectData {
  version: 1
  nodeMeta: Record<string, NodeMeta>
  tasks: Task[]
  reviews: Review[]
  customFields: CustomField[]
  deliveries: DeliveryRecord[]
  mapPoints: MapPoint[]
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


