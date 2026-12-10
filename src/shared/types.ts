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
