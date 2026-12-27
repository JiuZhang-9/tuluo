import { create } from 'zustand'
import type {
  AppInfo,
  Bookmark,
  CanvasNote,
  CreateItemKind,
  FileNode,
  NodeKind,
  NodeMeta,
  Project,
  ProjectData,
  ScanResult,
  TrashEntry,
  UpdateStatus
} from '@shared/types'
import { emptyProjectData } from '@shared/types'
import { errorText, parentDirectories } from './lib/format'
import { migrateNodesMeta } from './lib/nodeMeta'
import { MAP_PAGE_SIZE, pageCount } from './lib/pagination'

export { MAP_PAGE_SIZE } from './lib/pagination'

const api = window.tuluo

export type ViewName =
  | 'home'
  | 'projects'
  | 'project'
  | 'trash'
  | 'search'
  | 'library'
  | 'knowledge'
  | 'map'
  | 'contacts'
  | 'agent'
  | 'settings'

export type ProjectTab = 'canvas' | 'tasks' | 'reviews' | 'timeline' | 'info' | 'bookmarks'

const PROJECT_TABS: ProjectTab[] = ['canvas', 'tasks', 'reviews', 'timeline', 'info', 'bookmarks']

function readSavedProjectTab(projectId: string): ProjectTab {
  try {
    const value = window.localStorage.getItem(`tuluo.projectTab.${projectId}`)
    if (value && (PROJECT_TABS as string[]).includes(value)) return value as ProjectTab
  } catch {
    // ignore storage failures
  }
  return 'canvas'
}

function saveProjectTab(projectId: string, tab: ProjectTab): void {
  try {
    window.localStorage.setItem(`tuluo.projectTab.${projectId}`, tab)
  } catch {
    // ignore storage failures
  }
}

/** Initial page loaded when a folder is expanded / project opened. */
export const DIR_PAGE_SIZE = 12
/** Larger page used when browsing in the file-tree view. */
export const TREE_PAGE_SIZE = 200

export interface DirPaging {
  total: number
  nextOffset: number
  hasMore: boolean
}

export type DirFilterKey = 'doc' | 'sheet' | 'pdf' | 'image' | 'video' | 'audio' | 'app'

export const DIR_FILTER_KINDS: Record<DirFilterKey, NodeKind[]> = {
  doc: ['word', 'text', 'code', 'ppt'],
  sheet: ['excel'],
  pdf: ['pdf'],
  image: ['image'],
  video: ['video'],
  audio: ['audio'],
  app: ['app']
}

export const DIR_FILTER_LABELS: Record<DirFilterKey, string> = {
  doc: '文档',
  sheet: '表格',
  pdf: 'PDF',
  image: '图片',
  video: '视频',
  audio: '音乐',
  app: '应用程序'
}

export interface DirFilterState {
  key: DirFilterKey
  total: number
}

export interface DirPageCache {
  page: number
  total: number
  items: FileNode[]
  filter?: DirFilterKey
}

export interface DirPageSource {
  childrenByDir: Record<string, FileNode[]>
  dirPages: Record<string, number>
  dirPageCache: Record<string, DirPageCache>
  dirFilters: Record<string, DirFilterState>
  pinnedByDir: Record<string, FileNode[]>
}

/** Visible items for one folder page on the map/file tree (page size 10). */
export function resolveDirPageItems(
  dir: string,
  source: DirPageSource,
  pageSize = MAP_PAGE_SIZE
): FileNode[] {
  const page = source.dirPages[dir] ?? 0
  const filter = source.dirFilters[dir]
  const filterKey = filter?.key ?? null
  let pageItems: FileNode[]
  if (filterKey === null && page === 0) {
    pageItems = (source.childrenByDir[dir] ?? []).slice(0, pageSize)
  } else {
    const cache = source.dirPageCache[dir]
    pageItems =
      cache && cache.page === page && (cache.filter ?? null) === filterKey ? cache.items : []
  }
  const merged = [...pageItems]
  const seen = new Set(merged.map((node) => node.path))
  for (const item of source.pinnedByDir[dir] ?? []) {
    if (seen.has(item.path)) continue
    if (filterKey !== null && !DIR_FILTER_KINDS[filterKey].includes(item.kind)) continue
    merged.push(item)
    seen.add(item.path)
  }
  return merged
}

export interface BatchRenameEntry {
  node: FileNode
  newName: string
}

export interface BatchRenameResult {
  ok: boolean
  error?: string
  renamed?: FileNode[]
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

const pageRequestTokens = new Map<string, number>()
const allChildrenLoads = new Map<string, Promise<void>>()

function pagingFrom(result: ScanResult): DirPaging {
  return {
    total: result.total,
    nextOffset: Math.min(result.total, result.offset + result.limit),
    hasMore: result.hasMore
  }
}

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastMessage {
  id: number
  kind: ToastKind
  text: string
}

interface UndoAction {
  label: string
  undo: () => Promise<void>
  redo: () => Promise<void>
}

interface AppState {
  booted: boolean
  appInfo: AppInfo | null
  projects: Project[]
  view: ViewName
  currentProjectId: string | null
  rootNode: FileNode | null
  childrenByDir: Record<string, FileNode[]>
  dirPaging: Record<string, DirPaging>
  dirPages: Record<string, number>
  dirPageCache: Record<string, DirPageCache>
  dirPageLoading: Record<string, true>
  dirFilters: Record<string, DirFilterState>
  pinnedByDir: Record<string, FileNode[]>
  /** FileNodes backed by a cross-page selection (e.g. select all in current folder). */
  selectionExtraNodes: Record<string, FileNode>
  expandedDirs: Record<string, true>
  loadingDirs: Record<string, true>
  loadingMoreDirs: Record<string, true>
  selectedPath: string | null
  selectedPaths: string[]
  selectionAnchor: string | null
  previewNode: FileNode | null
  folderDetail: FileNode | null
  focusPath: string | null
  focusDir: string | null
  projectLoading: boolean
  canvasAutoFocus: boolean
  canvasRestoreViewport: boolean
  searchQuery: string
  searchResults: FileNode[]
  searchTruncated: boolean
  searching: boolean
  updateStatus: UpdateStatus
  toasts: ToastMessage[]
  projectData: ProjectData | null
  projectTab: ProjectTab
  undoStack: UndoAction[]
  redoStack: UndoAction[]

  bootstrap: () => Promise<void>
  refreshProjects: () => Promise<void>
  createProject: () => Promise<void>
  openProject: (id: string, options?: { tab?: ProjectTab }) => Promise<void>
  refreshProject: () => Promise<boolean>
  closeProject: () => void
  removeProject: (id: string) => Promise<void>
  setView: (view: ViewName) => void
  showProjectOrList: () => void
  setProjectTab: (tab: ProjectTab) => void
  setCanvasAutoFocus: (enabled: boolean) => void
  setCanvasRestoreViewport: (enabled: boolean) => void
  loadChildren: (dirPath: string) => Promise<void>
  loadMoreChildren: (dirPath: string, limit?: number) => Promise<number>
  loadAllChildren: (dirPath: string) => Promise<void>
  setDirPage: (dirPath: string, page: number) => Promise<boolean>
  setDirFilter: (dirPath: string, key: DirFilterKey | 'all') => Promise<void>
  selectAllInFolder: (dirPath: string) => Promise<number>
  expandDirectory: (dirPath: string) => Promise<void>
  toggleDir: (node: FileNode) => Promise<void>
  collapseAll: (keepPath: string) => void
  selectNode: (node: FileNode, mode?: 'single' | 'toggle' | 'add') => void
  setSelection: (
    paths: string[],
    options?: { anchor?: string | null; active?: string | null }
  ) => void
  selectAllVisible: (paths?: string[]) => void
  clearSelection: () => void
  previewFile: (node: FileNode, options?: { keepSelection?: boolean }) => void
  closePreview: () => void
  setFocusDir: (path: string | null) => void
  focusUp: () => void
  clearFocus: () => void
  runSearch: (query: string) => Promise<void>
  clearSearch: () => void
  jumpToNode: (node: FileNode) => Promise<void>
  checkUpdates: () => Promise<void>
  installUpdate: () => Promise<void>
  notify: (kind: ToastKind, text: string) => void
  dismissToast: (id: number) => void

  loadProjectData: (id: string) => Promise<void>
  updateProjectData: (updater: (data: ProjectData) => ProjectData) => void
  addReference: (node: FileNode, destDir: string) => boolean
  removeReference: (id: string) => void
  addNote: (note: Omit<CanvasNote, 'id' | 'createdAt' | 'updatedAt'>) => CanvasNote | null
  updateNote: (id: string, patch: Partial<CanvasNote>) => void
  removeNote: (id: string) => void
  addBookmarks: (nodes: FileNode[]) => void
  removeBookmark: (path: string) => void
  setNodeMeta: (node: FileNode, patch: NodeMeta) => void
  setNodesColor: (nodes: FileNode[], color: string | undefined) => void
  setNodesTags: (nodes: FileNode[], tags: string[]) => void
  markFinalVersion: (node: FileNode, siblings: FileNode[]) => void
  migrateNodeMeta: (nodes: FileNode[]) => void
  reloadDir: (dirPath: string) => Promise<void>
  createFolderAt: (parentPath: string, name: string) => Promise<FileNode | null>
  createItemAt: (parentPath: string, kind: CreateItemKind) => Promise<FileNode | null>
  duplicateNode: (node: FileNode) => Promise<FileNode | null>
  compressNode: (node: FileNode) => Promise<FileNode | null>
  duplicateNodes: (nodes: FileNode[]) => Promise<FileNode[]>
  compressNodes: (nodes: FileNode[]) => Promise<FileNode[]>
  renameNodesBatch: (entries: BatchRenameEntry[]) => Promise<BatchRenameResult>
  renameNodeTo: (node: FileNode, newName: string) => Promise<FileNode | null>
  moveNodeTo: (node: FileNode, destDir: string) => Promise<FileNode | null>
  moveNodesTo: (nodes: FileNode[], destDir: string) => Promise<boolean>
  trashNode: (node: FileNode) => Promise<void>
  trashNodes: (nodes: FileNode[]) => Promise<void>
  pushUndo: (action: UndoAction) => void
  undo: () => Promise<void>
  redo: () => Promise<void>
}

let subscribed = false
let fsSubscribed = false
let syncSubscribed = false
let dataChangedSubscribed = false
let searchToken = 0
let persistTimer: ReturnType<typeof setTimeout> | null = null
let dataSaveTimer: ReturnType<typeof setTimeout> | null = null
let pendingDataSave: { projectId: string; data: ProjectData } | null = null

function scheduleDataSave(projectId: string, data: ProjectData): void {
  pendingDataSave = { projectId, data }
  if (dataSaveTimer) clearTimeout(dataSaveTimer)
  dataSaveTimer = setTimeout(() => {
    dataSaveTimer = null
    const pending = pendingDataSave
    pendingDataSave = null
    if (!pending) return
    void api.saveProjectData(pending.projectId, pending.data).catch((error: unknown) => {
      useAppStore.getState().notify('error', `保存项目数据失败：${errorText(error)}`)
    })
  }, 500)
}

function flushDataSave(): void {
  if (dataSaveTimer) clearTimeout(dataSaveTimer)
  dataSaveTimer = null
  const pending = pendingDataSave
  pendingDataSave = null
  if (!pending) return
  void api.saveProjectData(pending.projectId, pending.data).catch(() => undefined)
}

function remapValue(value: string, oldPath: string, newPath: string): string {
  if (value === oldPath) return newPath
  const separator = oldPath.includes('\\') ? '\\' : '/'
  if (value.startsWith(`${oldPath}${separator}`)) {
    return `${newPath}${value.slice(oldPath.length)}`
  }
  return value
}

function remapNode(node: FileNode, oldPath: string, newPath: string): FileNode {
  return {
    ...node,
    path: remapValue(node.path, oldPath, newPath),
    parentPath: remapValue(node.parentPath, oldPath, newPath)
  }
}

function dirName(target: string): string {
  const index = Math.max(target.lastIndexOf('\\'), target.lastIndexOf('/'))
  return index > 0 ? target.slice(0, index) : target
}

function isUnder(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes('\\') ? '\\' : '/'
  return child.startsWith(`${parent}${separator}`)
}

function flattenVisible(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>
): FileNode[] {
  const result: FileNode[] = []
  const walk = (node: FileNode): void => {
    result.push(node)
    if (!node.isDirectory) return
    if (node.path !== root.path && !expandedDirs[node.path]) return
    for (const child of childrenByDir[node.path] ?? []) walk(child)
  }
  walk(root)
  return result
}

function makeRootNode(project: Project): FileNode {
  return {
    id: `root:${project.rootPath}`,
    path: project.rootPath,
    name: project.name,
    parentPath: '',
    isDirectory: true,
    kind: 'folder',
    ext: '',
    size: 0,
    mtimeMs: Date.now()
  }
}

type PathBoundFields = Pick<
  AppState,
  | 'childrenByDir'
  | 'dirPaging'
  | 'dirPages'
  | 'dirPageCache'
  | 'dirFilters'
  | 'pinnedByDir'
  | 'selectionExtraNodes'
  | 'expandedDirs'
  | 'loadingDirs'
  | 'projectData'
  | 'selectedPath'
  | 'selectedPaths'
  | 'selectionAnchor'
  | 'previewNode'
  | 'folderDetail'
  | 'focusPath'
  | 'focusDir'
>

function remapPathBoundFields(
  state: PathBoundFields,
  oldPath: string,
  newPath: string
): PathBoundFields {
  const childrenByDir: Record<string, FileNode[]> = {}
  for (const [key, list] of Object.entries(state.childrenByDir)) {
    childrenByDir[remapValue(key, oldPath, newPath)] = list.map((item) =>
      remapNode(item, oldPath, newPath)
    )
  }
  const dirPaging: Record<string, DirPaging> = {}
  for (const [key, value] of Object.entries(state.dirPaging ?? {})) {
    dirPaging[remapValue(key, oldPath, newPath)] = value
  }
  const dirPages: Record<string, number> = {}
  for (const [key, value] of Object.entries(state.dirPages)) {
    dirPages[remapValue(key, oldPath, newPath)] = value
  }
  const dirPageCache: Record<string, DirPageCache> = {}
  for (const [key, value] of Object.entries(state.dirPageCache)) {
    dirPageCache[remapValue(key, oldPath, newPath)] = {
      ...value,
      items: value.items.map((item) => remapNode(item, oldPath, newPath))
    }
  }
  const dirFilters: Record<string, DirFilterState> = {}
  for (const [key, value] of Object.entries(state.dirFilters)) {
    dirFilters[remapValue(key, oldPath, newPath)] = value
  }
  const pinnedByDir: Record<string, FileNode[]> = {}
  for (const [key, list] of Object.entries(state.pinnedByDir)) {
    pinnedByDir[remapValue(key, oldPath, newPath)] = list.map((item) =>
      remapNode(item, oldPath, newPath)
    )
  }
  const selectionExtraNodes: Record<string, FileNode> = {}
  for (const [key, node] of Object.entries(state.selectionExtraNodes)) {
    selectionExtraNodes[remapValue(key, oldPath, newPath)] = remapNode(node, oldPath, newPath)
  }
  const expandedDirs: Record<string, true> = {}
  for (const key of Object.keys(state.expandedDirs)) {
    expandedDirs[remapValue(key, oldPath, newPath)] = true
  }
  const loadingDirs: Record<string, true> = {}
  for (const key of Object.keys(state.loadingDirs)) {
    loadingDirs[remapValue(key, oldPath, newPath)] = true
  }
  const projectData = state.projectData
    ? {
        ...state.projectData,
        nodeMeta: Object.fromEntries(
          Object.entries(state.projectData.nodeMeta).map(([key, meta]) => [
            remapValue(key, oldPath, newPath),
            meta.location
              ? {
                  ...meta,
                  location: {
                    ...meta.location,
                    path: remapValue(meta.location.path, oldPath, newPath),
                    parentPath: remapValue(meta.location.parentPath, oldPath, newPath)
                  }
                }
              : meta
          ])
        ),
        notes: state.projectData.notes.map((note) =>
          note.nodePath
            ? { ...note, nodePath: remapValue(note.nodePath, oldPath, newPath) }
            : note
        ),
        bookmarks: (state.projectData.bookmarks ?? []).map((bookmark) => {
          const mappedPath = remapValue(bookmark.path, oldPath, newPath)
          return {
            ...bookmark,
            path: mappedPath,
            name:
              bookmark.path === oldPath
                ? mappedPath.split(/[\\/]/).pop() || bookmark.name
                : bookmark.name,
            parentPath: remapValue(bookmark.parentPath, oldPath, newPath)
          }
        })
      }
    : null
  return {
    childrenByDir,
    dirPaging,
    dirPages,
    dirPageCache,
    dirFilters,
    pinnedByDir,
    selectionExtraNodes,
    expandedDirs,
    loadingDirs,
    projectData,
    selectedPath: state.selectedPath ? remapValue(state.selectedPath, oldPath, newPath) : null,
    selectedPaths: state.selectedPaths.map((path) => remapValue(path, oldPath, newPath)),
    selectionAnchor: state.selectionAnchor
      ? remapValue(state.selectionAnchor, oldPath, newPath)
      : null,
    previewNode: state.previewNode ? remapNode(state.previewNode, oldPath, newPath) : null,
    folderDetail: state.folderDetail ? remapNode(state.folderDetail, oldPath, newPath) : null,
    focusPath: state.focusPath ? remapValue(state.focusPath, oldPath, newPath) : null,
    focusDir: state.focusDir ? remapValue(state.focusDir, oldPath, newPath) : null
  }
}

interface PathPair {
  from: string
  to: string
}

function remapPathByPairs(value: string, pairs: PathPair[]): string {
  for (const pair of pairs) {
    if (value === pair.from) return pair.to
    const separator = pair.from.includes('\\') ? '\\' : '/'
    if (value.startsWith(`${pair.from}${separator}`)) {
      return `${pair.to}${value.slice(pair.from.length)}`
    }
  }
  return value
}

function remapStateByPairs(state: AppState, rawPairs: PathPair[]): Partial<AppState> {
  const pairs = [...rawPairs].sort((a, b) => b.from.length - a.from.length)
  const mapPath = (value: string): string => remapPathByPairs(value, pairs)
  const mapNode = (node: FileNode): FileNode => ({
    ...node,
    path: mapPath(node.path),
    parentPath: mapPath(node.parentPath)
  })
  const mapRecord = <T,>(record: Record<string, T>, mapValue: (value: T) => T): Record<string, T> => {
    const result: Record<string, T> = {}
    for (const [key, value] of Object.entries(record)) {
      result[mapPath(key)] = mapValue(value)
    }
    return result
  }
  const childrenByDir = mapRecord(state.childrenByDir, (list) => list.map(mapNode))
  const dirPaging = mapRecord(state.dirPaging, (value) => value)
  const dirPages = mapRecord(state.dirPages, (value) => value)
  const dirPageCache = mapRecord(state.dirPageCache, (cache) => ({
    ...cache,
    items: cache.items.map(mapNode)
  }))
  const dirFilters = mapRecord(state.dirFilters, (value) => value)
  const pinnedByDir = mapRecord(state.pinnedByDir, (list) => list.map(mapNode))
  const selectionExtraNodes: Record<string, FileNode> = {}
  for (const node of Object.values(state.selectionExtraNodes)) {
    const next = mapNode(node)
    selectionExtraNodes[next.path] = next
  }
  const expandedDirs: Record<string, true> = {}
  for (const key of Object.keys(state.expandedDirs)) expandedDirs[mapPath(key)] = true
  const loadingDirs: Record<string, true> = {}
  for (const key of Object.keys(state.loadingDirs)) loadingDirs[mapPath(key)] = true
  const loadingMoreDirs: Record<string, true> = {}
  for (const key of Object.keys(state.loadingMoreDirs)) loadingMoreDirs[mapPath(key)] = true
  const projectData = state.projectData
    ? {
        ...state.projectData,
        nodeMeta: mapRecord(state.projectData.nodeMeta, (value) =>
          value.location
            ? {
                ...value,
                location: {
                  ...value.location,
                  path: mapPath(value.location.path),
                  parentPath: mapPath(value.location.parentPath)
                }
              }
            : value
        ),
        notes: state.projectData.notes.map((note) =>
          note.nodePath ? { ...note, nodePath: mapPath(note.nodePath) } : note
        ),
        bookmarks: (state.projectData.bookmarks ?? []).map((bookmark) => {
          const mappedPath = mapPath(bookmark.path)
          const directRename = pairs.find((pair) => pair.from === bookmark.path)
          return {
            ...bookmark,
            path: mappedPath,
            name: directRename
              ? directRename.to.split(/[\\/]/).pop() || bookmark.name
              : bookmark.name,
            parentPath: mapPath(bookmark.parentPath)
          }
        })
      }
    : null
  return {
    childrenByDir,
    dirPaging,
    dirPages,
    dirPageCache,
    dirFilters,
    pinnedByDir,
    selectionExtraNodes,
    expandedDirs,
    loadingDirs,
    loadingMoreDirs,
    projectData,
    selectedPath: state.selectedPath ? mapPath(state.selectedPath) : null,
    selectedPaths: state.selectedPaths.map(mapPath),
    selectionAnchor: state.selectionAnchor ? mapPath(state.selectionAnchor) : null,
    previewNode: state.previewNode ? mapNode(state.previewNode) : null,
    folderDetail: state.folderDetail ? mapNode(state.folderDetail) : null,
    focusPath: state.focusPath ? mapPath(state.focusPath) : null,
    focusDir: state.focusDir ? mapPath(state.focusDir) : null
  }
}

async function performRenamePath(oldPath: string, newName: string): Promise<FileNode> {
  const projectId = useAppStore.getState().currentProjectId
  if (!projectId) throw new Error('项目未打开')
  const updated = await api.renameNode(oldPath, newName)
  const newPath = updated.path
  useAppStore.setState((state) => {
    if (state.currentProjectId !== projectId) return {}
    const next = remapPathBoundFields(state, oldPath, newPath)
    if (next.projectData) scheduleDataSave(projectId, next.projectData)
    return next
  })
  const parent = dirName(oldPath)
  await useAppStore.getState().reloadDir(parent)
  pinNodeInDir(parent, updated)
  schedulePersist()
  return updated
}

async function performMovePath(oldPath: string, destDir: string): Promise<FileNode> {
  const projectId = useAppStore.getState().currentProjectId
  if (!projectId) throw new Error('项目未打开')
  const updated = await api.moveNode(oldPath, destDir)
  const newPath = updated.path
  useAppStore.setState((state) => {
    if (state.currentProjectId !== projectId) return {}
    const next = remapPathBoundFields(state, oldPath, newPath)
    if (next.projectData) scheduleDataSave(projectId, next.projectData)
    return next
  })
  const oldParent = dirName(oldPath)
  await Promise.all([
    useAppStore.getState().reloadDir(oldParent),
    destDir !== oldParent ? useAppStore.getState().reloadDir(destDir) : Promise.resolve()
  ])
  pinNodeInDir(destDir, updated)
  schedulePersist()
  return updated
}

/**
 * A changed/moved node may sort beyond the first page of a huge folder.
 * Pin it into the loaded list so the selection stays visible on the map.
 */
function pinNodeInDir(dirPath: string, node: FileNode): void {  useAppStore.setState((state) => {
    const loaded = state.childrenByDir[dirPath] ?? []
    if (loaded.some((item) => item.path === node.path)) return {}
    const pinned = state.pinnedByDir[dirPath] ?? []
    if (pinned.some((item) => item.path === node.path)) return {}
    return {
      pinnedByDir: {
        ...state.pinnedByDir,
        [dirPath]: [...pinned, node]
      }
    }
  })
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    const { currentProjectId, expandedDirs } = useAppStore.getState()
    if (!currentProjectId) return
    void api
      .updateProject(currentProjectId, { expandedPaths: Object.keys(expandedDirs) })
      .catch(() => undefined)
  }, 600)
}

async function persistExpandedFor(projectId: string): Promise<void> {
  const updated = await api.updateProject(projectId, {
    expandedPaths: Object.keys(useAppStore.getState().expandedDirs)
  })
  useAppStore.setState((state) => ({
    projects: state.projects.map((project) => (project.id === projectId ? updated : project))
  }))
}

async function runBatchCreate(kind: 'duplicate' | 'compress', nodes: FileNode[]): Promise<FileNode[]> {
  const projectId = useAppStore.getState().currentProjectId
  if (!projectId || nodes.length === 0) return []
  const created: FileNode[] = []
  try {
    for (const node of nodes) {
      const result =
        kind === 'duplicate' ? await api.duplicateNode(node.path) : await api.compressNode(node.path)
      created.push(result)
    }
  } catch (error) {
    for (const item of created) {
      await api.moveToTrash(projectId, [item.path]).catch(() => undefined)
    }
    for (const parent of new Set(created.map((item) => item.parentPath))) {
      await useAppStore.getState().reloadDir(parent)
    }
    useAppStore
      .getState()
      .notify(
        'error',
        `${kind === 'duplicate' ? '批量创建副本' : '批量压缩'}失败：${errorText(error)}`
      )
    return []
  }

  const parents = Array.from(new Set(created.map((item) => item.parentPath)))
  for (const parent of parents) await useAppStore.getState().reloadDir(parent)
  if (created.length <= MAP_PAGE_SIZE) {
    for (const item of created) pinNodeInDir(item.parentPath, item)
  }
  const extra: Record<string, FileNode> = {}
  for (const item of created) extra[item.path] = item
  useAppStore.setState({
    selectedPaths: created.map((item) => item.path),
    selectedPath: created[created.length - 1]?.path ?? null,
    selectionAnchor: created[0]?.path ?? null,
    previewNode: null,
    folderDetail: null,
    selectionExtraNodes: extra
  })
  useAppStore.getState().migrateNodeMeta(created)
  const createdPaths = created.map((item) => item.path)
  let trashIds: string[] = []
  useAppStore.getState().pushUndo({
    label: kind === 'duplicate' ? `创建 ${created.length} 个副本` : `压缩 ${created.length} 项为 ZIP`,
    undo: async () => {
      const entries = await api.moveToTrash(projectId, createdPaths)
      trashIds = entries.map((entry) => entry.id)
      for (const parent of parents) await useAppStore.getState().reloadDir(parent)
    },
    redo: async () => {
      for (const id of trashIds) await api.restoreTrash(id)
      for (const parent of parents) await useAppStore.getState().reloadDir(parent)
    }
  })
  useAppStore
    .getState()
    .notify(
      'success',
      kind === 'duplicate'
        ? `已创建 ${created.length} 个副本`
        : `已压缩为 ${created.length} 个 ZIP`
    )
  return created
}

export const useAppStore = create<AppState>()((set, get) => ({
  booted: false,
  appInfo: null,
  projects: [],
  view: 'home',
  currentProjectId: null,
  rootNode: null,
  childrenByDir: {},
  dirPaging: {},
  dirPages: {},
  dirPageCache: {},
  dirPageLoading: {},
  dirFilters: {},
  pinnedByDir: {},
  selectionExtraNodes: {},
  expandedDirs: {},
  loadingDirs: {},
  loadingMoreDirs: {},
  selectedPath: null,
  selectedPaths: [],
  selectionAnchor: null,
  previewNode: null,
  folderDetail: null,
  focusPath: null,
  focusDir: null,
  projectLoading: false,
  canvasAutoFocus: (() => {
    try {
      return window.localStorage.getItem('tuluo.canvasAutoFocus') !== 'false'
    } catch {
      return true
    }
  })(),
  canvasRestoreViewport: (() => {
    try {
      return window.localStorage.getItem('tuluo.canvasRestoreViewport') !== 'false'
    } catch {
      return true
    }
  })(),
  searchQuery: '',
  searchResults: [],
  searchTruncated: false,
  searching: false,
  updateStatus: { state: 'idle' },
  toasts: [],
  projectData: null,
  projectTab: 'canvas',
  undoStack: [],
  redoStack: [],

  bootstrap: async () => {
    if (get().booted) return
    try {
      const [appInfo, projects] = await Promise.all([api.info(), api.listProjects()])
      set({ appInfo, projects, booted: true })
    } catch (error) {
      set({ booted: true })
      get().notify('error', `启动失败：${errorText(error)}`)
    }
    if (!subscribed) {
      subscribed = true
      api.onUpdateStatus((status) => set({ updateStatus: status }))
    }
    if (!fsSubscribed) {
      fsSubscribed = true
      api.onFsChanged((payload) => {
        const state = get()
        if (state.currentProjectId !== payload.projectId) return
        for (const dir of payload.dirs) {
          if (state.childrenByDir[dir]) void get().reloadDir(dir)
        }
      })
    }
    if (!dataChangedSubscribed) {
      dataChangedSubscribed = true
      api.onProjectDataChanged((projectId) => {
        if (get().currentProjectId === projectId) {
          void get().loadProjectData(projectId)
        }
      })
    }
    if (!syncSubscribed) {
      syncSubscribed = true
      api.onSyncApplied((result) => {
        void get().refreshProjects()
        const currentId = get().currentProjectId
        if (currentId) void get().loadProjectData(currentId)
        if (result.downloaded > 0) {
          get().notify(
            'info',
            `加密同步已更新 ${result.downloaded} 项本机数据${
              result.conflicts ? `，${result.conflicts} 项有冲突/错误` : ''
            }`
          )
        }
      })
    }
  },

  refreshProjects: async () => {
    try {
      const projects = await api.listProjects()
      set({ projects })
    } catch (error) {
      get().notify('error', errorText(error))
    }
  },

  createProject: async () => {
    try {
      const rootPath = await api.selectFolder()
      if (!rootPath) return
      const project = await api.createProject(rootPath)
      const projects = await api.listProjects()
      set({ projects })
      await get().openProject(project.id)
      get().notify('success', `项目「${project.name}」已打开`)
    } catch (error) {
      get().notify('error', `创建项目失败：${errorText(error)}`)
    }
  },

  openProject: async (id, options) => {
    const project = get().projects.find((p) => p.id === id)
    if (!project) {
      get().notify('error', '项目不存在')
      return
    }

    const previousId = get().currentProjectId
    const sameProject = previousId === id
    flushDataSave()
    if (previousId && previousId !== id) {
      void api.unwatchProject(previousId)
    }

    searchToken += 1
    pageRequestTokens.clear()
    set({
      currentProjectId: id,
      view: 'project',
      rootNode: makeRootNode(project),
      childrenByDir: {},
      dirPaging: {},
      dirPages: {},
      dirPageCache: {},
      dirPageLoading: {},
      dirFilters: {},
      pinnedByDir: {},
      selectionExtraNodes: {},
      expandedDirs: { [project.rootPath]: true },
      loadingDirs: {},
      loadingMoreDirs: {},
      selectedPath: null,
      selectedPaths: [],
      selectionAnchor: null,
      previewNode: null,
      folderDetail: null,
      focusPath: null,
      focusDir: null,
      projectLoading: true,
      searchQuery: '',
      searchResults: [],
      searchTruncated: false,
      searching: false,
      projectData: null,
      projectTab: options?.tab ?? readSavedProjectTab(id),
      undoStack: sameProject ? get().undoStack : [],
      redoStack: sameProject ? get().redoStack : []
    })

    await api.watchProject(id).catch(() => undefined)
    void get().loadProjectData(id)

    void api
      .updateProject(id, { lastOpenedAt: Date.now() })
      .then((updated) => {
        set((state) => ({
          projects: state.projects.map((p) => (p.id === id ? updated : p))
        }))
      })
      .catch(() => undefined)

    const root = get().rootNode
    if (!root) {
      if (get().currentProjectId === id) set({ projectLoading: false })
      return
    }

    try {
      try {
        const result = await api.scan(id, root.path, { offset: 0, limit: DIR_PAGE_SIZE })
        if (get().currentProjectId !== id) return
        set((state) => ({
          childrenByDir: { ...state.childrenByDir, [root.path]: result.children },
          dirPaging: { ...state.dirPaging, [root.path]: pagingFrom(result) }
        }))
        get().migrateNodeMeta(result.children)
        if (result.truncated) {
          get().notify('info', `项目根目录条目非常多，只读取前 ${result.total} 项`)
        }
      } catch (error) {
        get().notify('error', `读取项目文件夹失败：${errorText(error)}`)
        return
      }

      const saved = project.expandedPaths
        .filter((p) => p && p !== project.rootPath)
        .sort((a, b) => a.split(/[\\/]/).length - b.split(/[\\/]/).length)
        .slice(0, 120)

      // Restore saved expanded folders a few at a time; sequential scans made
      // projects with many expanded directories slow to open.
      const queue = [...saved]
      const restoreDir = async (): Promise<void> => {
        while (queue.length > 0) {
          if (get().currentProjectId !== id) return
          const dirPath = queue.shift()
          if (!dirPath) return
          if (get().childrenByDir[dirPath]) {
            set((state) => ({ expandedDirs: { ...state.expandedDirs, [dirPath]: true } }))
            continue
          }
          try {
            const result = await api.scan(id, dirPath, { offset: 0, limit: DIR_PAGE_SIZE })
            if (get().currentProjectId !== id) return
            set((state) => ({
              childrenByDir: { ...state.childrenByDir, [dirPath]: result.children },
              dirPaging: { ...state.dirPaging, [dirPath]: pagingFrom(result) },
              expandedDirs: { ...state.expandedDirs, [dirPath]: true }
            }))
            get().migrateNodeMeta(result.children)
          } catch {
            // Folder may have been moved or deleted; skip it.
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(6, queue.length) }, () => restoreDir())
      )
    } finally {
      if (get().currentProjectId === id) set({ projectLoading: false })
    }
  },

  refreshProject: async () => {
    const state = get()
    const projectId = state.currentProjectId
    const rootNode = state.rootNode
    if (!projectId || !rootNode) return false
    try {
      const dirs = new Set<string>([
        rootNode.path,
        ...Object.keys(state.expandedDirs),
        ...Object.keys(state.childrenByDir)
      ])
      const scans = await Promise.all(
        [...dirs].map(async (dir) => {
          try {
            const limit = Math.min(
              5000,
              Math.max(DIR_PAGE_SIZE, state.dirPaging[dir]?.nextOffset ?? DIR_PAGE_SIZE)
            )
            const result = await api.scan(projectId, dir, { offset: 0, limit })
            return { dir, result }
          } catch {
            return null
          }
        })
      )
      if (get().currentProjectId !== projectId) return false
      const childrenByDir: Record<string, FileNode[]> = {}
      const dirPaging: Record<string, DirPaging> = {}
      for (const item of scans) {
        if (item) {
          childrenByDir[item.dir] = item.result.children
          dirPaging[item.dir] = pagingFrom(item.result)
        }
      }
      if (!childrenByDir[rootNode.path]) {
        get().notify('error', '刷新项目失败：无法读取项目根目录')
        return false
      }
      const expandedDirs: Record<string, true> = {}
      for (const dir of Object.keys(get().expandedDirs)) {
        if (dir === rootNode.path || childrenByDir[dir]) expandedDirs[dir] = true
      }
      const dirPages: Record<string, number> = {}
      for (const [dir, page] of Object.entries(state.dirPages)) {
        const paging = dirPaging[dir]
        if (!paging) continue
        const maxPage = Math.max(0, pageCount(paging.total) - 1)
        const clamped = Math.min(Math.max(0, page), maxPage)
        if (clamped > 0) dirPages[dir] = clamped
      }
      set({
        childrenByDir,
        dirPaging,
        expandedDirs,
        dirPages,
        dirPageCache: {},
        dirFilters: {},
        pinnedByDir: {}
      })
      get().migrateNodeMeta(childrenByDir[rootNode.path])
      return true
    } catch (error) {
      get().notify('error', `刷新项目失败：${errorText(error)}`)
      return false
    }
  },

  closeProject: () => {
    searchToken += 1
    pageRequestTokens.clear()
    flushDataSave()
    const projectId = get().currentProjectId
    if (projectId) void api.unwatchProject(projectId)
    set({
      view: 'projects',
      currentProjectId: null,
      rootNode: null,
      childrenByDir: {},
      dirPaging: {},
      dirPages: {},
      dirPageCache: {},
      dirPageLoading: {},
      dirFilters: {},
      pinnedByDir: {},
      selectionExtraNodes: {},
      expandedDirs: {},
      loadingDirs: {},
      loadingMoreDirs: {},
      selectedPath: null,
      selectedPaths: [],
      selectionAnchor: null,
      previewNode: null,
      folderDetail: null,
      focusPath: null,
      focusDir: null,
      projectLoading: false,
      searchQuery: '',
      searchResults: [],
      searching: false,
      projectData: null,
      projectTab: 'canvas',
      undoStack: [],
      redoStack: []
    })
  },

  removeProject: async (id) => {
    try {
      await api.removeProject(id)
      const projects = await api.listProjects()
      set({ projects })
      if (get().currentProjectId === id) get().closeProject()
      get().notify('success', '已从图络移除项目，原文件夹不受影响')
    } catch (error) {
      get().notify('error', errorText(error))
    }
  },

  setView: (view) => set({ view }),

  showProjectOrList: () => {
    const state = get()
    if (state.view === 'project') {
      set({ view: 'projects' })
      return
    }
    if (
      state.currentProjectId &&
      state.projects.some((project) => project.id === state.currentProjectId)
    ) {
      set({ view: 'project' })
      return
    }
    set({ view: 'projects' })
  },

  loadChildren: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    if (get().childrenByDir[dirPath] || get().loadingDirs[dirPath]) return

    set((state) => ({ loadingDirs: { ...state.loadingDirs, [dirPath]: true } }))
    try {
      const result = await api.scan(projectId, dirPath, { offset: 0, limit: DIR_PAGE_SIZE })
      if (get().currentProjectId !== projectId) return
      set((state) => ({
        childrenByDir: { ...state.childrenByDir, [dirPath]: result.children },
        dirPaging: { ...state.dirPaging, [dirPath]: pagingFrom(result) }
      }))
      get().migrateNodeMeta(result.children)
      if (result.truncated) {
        get().notify('info', `这个文件夹条目非常多，只读取前 ${result.total} 项`)
      }
    } catch (error) {
      get().notify('error', `读取文件夹失败：${errorText(error)}`)
    } finally {
      set((state) => {
        const loadingDirs = { ...state.loadingDirs }
        delete loadingDirs[dirPath]
        return { loadingDirs }
      })
    }
  },

  loadMoreChildren: async (dirPath, limit = TREE_PAGE_SIZE) => {
    const projectId = get().currentProjectId
    if (!projectId) return 0
    if (get().loadingMoreDirs[dirPath] || get().loadingDirs[dirPath]) return 0
    let paging = get().dirPaging[dirPath]
    if (!paging) {
      await get().loadChildren(dirPath)
      paging = get().dirPaging[dirPath]
      if (!paging) return 0
    }
    if (!paging.hasMore) return 0

    set((state) => ({ loadingMoreDirs: { ...state.loadingMoreDirs, [dirPath]: true } }))
    try {
      const result = await api.scan(projectId, dirPath, {
        offset: paging.nextOffset,
        limit
      })
      if (get().currentProjectId !== projectId) return 0
      const existing = get().childrenByDir[dirPath] ?? []
      const seen = new Set(existing.map((node) => node.path))
      const fresh = result.children.filter((node) => !seen.has(node.path))
      set((state) => ({
        childrenByDir: {
          ...state.childrenByDir,
          [dirPath]: [...existing, ...fresh]
        },
        dirPaging: {
          ...state.dirPaging,
          [dirPath]: pagingFrom(result)
        }
      }))
      get().migrateNodeMeta(fresh)
      if (result.truncated) {
        get().notify('info', `这个文件夹条目非常多，只读取前 ${result.total} 项`)
      }
      return fresh.length
    } catch (error) {
      get().notify('error', `加载更多失败：${errorText(error)}`)
      return 0
    } finally {
      set((state) => {
        const loadingMoreDirs = { ...state.loadingMoreDirs }
        delete loadingMoreDirs[dirPath]
        return { loadingMoreDirs }
      })
    }
  },

  loadAllChildren: (dirPath) => {
    const existing = allChildrenLoads.get(dirPath)
    if (existing) return existing
    const job = (async () => {
      const projectId = get().currentProjectId
      if (!projectId) return
      for (let guard = 0; guard < 24; guard += 1) {
        if (get().currentProjectId !== projectId) return
        let paging = get().dirPaging[dirPath]
        if (!paging) {
          await get().loadChildren(dirPath)
          paging = get().dirPaging[dirPath]
          if (!paging) return
        }
        if (!paging.hasMore) return
        if (get().loadingMoreDirs[dirPath] || get().loadingDirs[dirPath]) {
          await new Promise((resolve) => setTimeout(resolve, 120))
          continue
        }
        const loaded = await get().loadMoreChildren(dirPath, 5000)
        if (loaded === 0) return
      }
    })()
    allChildrenLoads.set(dirPath, job)
    void job.finally(() => {
      if (allChildrenLoads.get(dirPath) === job) allChildrenLoads.delete(dirPath)
    })
    return job
  },

  setDirPage: async (dirPath, page) => {
    const projectId = get().currentProjectId
    if (!projectId) return false
    const state = get()
    const filter = state.dirFilters[dirPath]
    const filterKey = filter?.key
    const total = filter
      ? filter.total
      : state.dirPaging[dirPath]?.total ?? state.dirPageCache[dirPath]?.total ?? 0
    const totalPages = pageCount(total)
    const target = Math.min(totalPages - 1, Math.max(0, Math.floor(page)))
    const current = state.dirPages[dirPath] ?? 0
    if (!filter && target === 0) {
      pageRequestTokens.delete(dirPath)
      set((latest) => ({
        dirPages: { ...latest.dirPages, [dirPath]: 0 },
        dirPageCache: withoutKey(latest.dirPageCache, dirPath),
        dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
      }))
      return true
    }
    if (
      target === current &&
      state.dirPageCache[dirPath]?.page === target &&
      state.dirPageCache[dirPath]?.filter === filterKey
    ) {
      return true
    }

    const token = (pageRequestTokens.get(dirPath) ?? 0) + 1
    pageRequestTokens.set(dirPath, token)
    set((latest) => ({
      dirPageLoading: { ...latest.dirPageLoading, [dirPath]: true }
    }))
    try {
      const result = await api.scan(projectId, dirPath, {
        offset: target * MAP_PAGE_SIZE,
        limit: MAP_PAGE_SIZE,
        ...(filter ? { kinds: DIR_FILTER_KINDS[filter.key] } : {})
      })
      if (get().currentProjectId !== projectId) return true
      if (pageRequestTokens.get(dirPath) !== token) return true
      const latestTotalPages = pageCount(result.total)
      if (target > latestTotalPages - 1) {
        set((latest) => ({
          dirPages: { ...latest.dirPages, [dirPath]: latestTotalPages - 1 },
          dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
        }))
        void get().setDirPage(dirPath, latestTotalPages - 1)
        return true
      }
      set((latest) => ({
        dirPaging: filter
          ? latest.dirPaging
          : {
              ...latest.dirPaging,
              [dirPath]: {
                ...(latest.dirPaging[dirPath] ?? {
                  total: result.total,
                  nextOffset: 0,
                  hasMore: false
                }),
                total: result.total
              }
            },
        dirPages: { ...latest.dirPages, [dirPath]: target },
        dirPageCache: {
          ...latest.dirPageCache,
          [dirPath]: {
            page: target,
            total: result.total,
            items: result.children,
            ...(filterKey ? { filter: filterKey } : {})
          }
        },
        dirFilters: filterKey
          ? {
              ...latest.dirFilters,
              [dirPath]: { key: filterKey, total: result.total }
            }
          : latest.dirFilters,
        dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
      }))
      get().migrateNodeMeta(result.children)
      return true
    } catch (error) {
      if (pageRequestTokens.get(dirPath) === token) {
        set((latest) => ({
          dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
        }))
        get().notify('error', `加载分页失败：${errorText(error)}`)
        return false
      }
      return true
    }
  },

  setDirFilter: async (dirPath, key) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    const state = get()
    const currentKey = state.dirFilters[dirPath]?.key ?? 'all'
    const nextKey: DirFilterKey | 'all' = key === 'all' || key === currentKey ? 'all' : key
    if (nextKey === 'all') {
      pageRequestTokens.delete(dirPath)
      set((latest) => ({
        dirFilters: withoutKey(latest.dirFilters, dirPath),
        dirPages: { ...latest.dirPages, [dirPath]: 0 },
        dirPageCache: withoutKey(latest.dirPageCache, dirPath),
        dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
      }))
      return
    }
    const token = (pageRequestTokens.get(dirPath) ?? 0) + 1
    pageRequestTokens.set(dirPath, token)
    set((latest) => ({
      dirFilters: {
        ...latest.dirFilters,
        [dirPath]: { key: nextKey, total: latest.dirFilters[dirPath]?.total ?? 0 }
      },
      dirPages: { ...latest.dirPages, [dirPath]: 0 },
      dirPageCache: withoutKey(latest.dirPageCache, dirPath),
      dirPageLoading: { ...latest.dirPageLoading, [dirPath]: true }
    }))
    try {
      const result = await api.scan(projectId, dirPath, {
        offset: 0,
        limit: MAP_PAGE_SIZE,
        kinds: DIR_FILTER_KINDS[nextKey]
      })
      if (get().currentProjectId !== projectId) return
      if (pageRequestTokens.get(dirPath) !== token) return
      const active = get().dirFilters[dirPath]
      if (!active || active.key !== nextKey) return
      set((latest) => ({
        dirFilters: {
          ...latest.dirFilters,
          [dirPath]: { key: nextKey, total: result.total }
        },
        dirPages: { ...latest.dirPages, [dirPath]: 0 },
        dirPageCache: {
          ...latest.dirPageCache,
          [dirPath]: { page: 0, total: result.total, items: result.children, filter: nextKey }
        },
        dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
      }))
      get().migrateNodeMeta(result.children)
    } catch (error) {
      if (pageRequestTokens.get(dirPath) === token) {
        set((latest) => ({
          dirFilters: withoutKey(latest.dirFilters, dirPath),
          dirPageCache: withoutKey(latest.dirPageCache, dirPath),
          dirPageLoading: withoutKey(latest.dirPageLoading, dirPath)
        }))
        get().notify('error', `筛选失败：${errorText(error)}`)
      }
    }
  },

  selectAllInFolder: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return 0
    try {
      const activeFilter = get().dirFilters[dirPath]
      const filterKinds = activeFilter ? DIR_FILTER_KINDS[activeFilter.key] : undefined
      const files: FileNode[] = []
      let offset = 0
      let guard = 0
      while (guard < 8) {
        guard += 1
        const page = await api.scan(projectId, dirPath, {
          offset,
          limit: 5000,
          ...(filterKinds ? { kinds: filterKinds } : {})
        })
        if (get().currentProjectId !== projectId) return 0
        for (const child of page.children) {
          if (!child.isDirectory) files.push(child)
        }
        if (!page.hasMore || page.limit <= 0) break
        offset = page.offset + page.limit
      }
      if (files.length === 0) {
        get().notify(
          'info',
          activeFilter
            ? `当前层级没有${DIR_FILTER_LABELS[activeFilter.key]}文件可选`
            : '当前层级没有文件可选'
        )
        return 0
      }
      const extra: Record<string, FileNode> = {}
      const paths: string[] = []
      for (const file of files) {
        if (extra[file.path]) continue
        extra[file.path] = file
        paths.push(file.path)
      }
      set({
        selectedPaths: paths,
        selectedPath: paths[paths.length - 1] ?? null,
        selectionAnchor: paths[0] ?? null,
        previewNode: null,
        folderDetail: null,
        selectionExtraNodes: extra
      })
      get().migrateNodeMeta(files)
      get().notify(
        'success',
        `已选择当前层级${activeFilter ? `全部${DIR_FILTER_LABELS[activeFilter.key]}` : '全部'} ${paths.length} 个文件`
      )
      return paths.length
    } catch (error) {
      get().notify('error', `全选当前层级失败：${errorText(error)}`)
      return 0
    }
  },

  expandDirectory: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    if (!get().childrenByDir[dirPath]) {
      await get().loadChildren(dirPath)
    }
    set((state) => ({ expandedDirs: { ...state.expandedDirs, [dirPath]: true } }))
    schedulePersist()
  },

  toggleDir: async (node) => {
    if (!node.isDirectory) return
    if (get().expandedDirs[node.path]) {
      set((state) => {
        const expandedDirs = { ...state.expandedDirs }
        delete expandedDirs[node.path]
        return { expandedDirs }
      })
      schedulePersist()
      return
    }

    set((state) => ({ expandedDirs: { ...state.expandedDirs, [node.path]: true } }))
    if (!get().childrenByDir[node.path]) {
      await get().loadChildren(node.path)
    }
    schedulePersist()
  },

  setSelection: (paths, options) => {
    const unique = [...new Set(paths.filter(Boolean))]
    const current = get().selectedPaths
    const currentAnchor = get().selectionAnchor
    const anchor =
      options && 'anchor' in options
        ? (options.anchor && unique.includes(options.anchor) ? options.anchor : (unique[0] ?? null))
        : currentAnchor && unique.includes(currentAnchor)
          ? currentAnchor
          : (unique[0] ?? null)
    const active =
      options?.active && unique.includes(options.active)
        ? options.active
        : (unique[unique.length - 1] ?? null)
    const samePaths =
      unique.length === current.length &&
      unique.every((path, index) => current[index] === path)
    const preview = get().previewNode
    const nextPreview = unique.length === 1 && preview?.path === unique[0] ? preview : null
    if (
      samePaths &&
      active === get().selectedPath &&
      anchor === currentAnchor &&
      nextPreview === preview &&
      get().folderDetail === null &&
      Object.keys(get().selectionExtraNodes).length === 0
    ) {
      return
    }
    set({
      selectedPaths: unique,
      selectedPath: active,
      selectionAnchor: anchor,
      previewNode: nextPreview,
      folderDetail: null,
      selectionExtraNodes: {}
    })
  },

  collapseAll: (keepPath) => {
    set({ expandedDirs: { [keepPath]: true } })
    schedulePersist()
  },

  selectNode: (node, mode = 'single') => {
    const current = get().selectedPaths
    const currentAnchor = get().selectionAnchor
    let next: string[]
    if (mode === 'toggle') {
      next = current.includes(node.path)
        ? current.filter((path) => path !== node.path)
        : [...current, node.path]
    } else if (mode === 'add') {
      next = Array.from(new Set([...current, node.path]))
    } else {
      next = [node.path]
    }

    const stillSelected = next.includes(node.path)
    const previewNode = get().previewNode
    const nextPreview =
      next.length === 1 && previewNode?.path === next[0] ? previewNode : null

    let anchor: string | null
    if (mode === 'single') anchor = node.path
    else if (stillSelected) anchor = node.path
    else if (currentAnchor === node.path) anchor = next[next.length - 1] ?? null
    else anchor = currentAnchor && next.includes(currentAnchor) ? currentAnchor : (next[0] ?? null)

    const currentExtra = get().selectionExtraNodes
    const nextExtra: Record<string, FileNode> = {}
    if (mode !== 'single' && Object.keys(currentExtra).length > 0) {
      for (const path of next) {
        if (currentExtra[path]) nextExtra[path] = currentExtra[path]
      }
    }

    set({
      selectedPaths: next,
      selectedPath: stillSelected ? node.path : (next[next.length - 1] ?? null),
      selectionAnchor: anchor,
      previewNode: nextPreview,
      folderDetail: mode === 'single' && node.isDirectory ? node : null,
      selectionExtraNodes: nextExtra
    })
  },

  selectAllVisible: (paths) => {
    let selected: string[]
    if (paths) {
      selected = [...new Set(paths.filter(Boolean))]
    } else {
      const { rootNode, childrenByDir, expandedDirs } = get()
      if (!rootNode) return
      selected = flattenVisible(rootNode, childrenByDir, expandedDirs)
        .filter((node) => node.path !== rootNode.path)
        .map((node) => node.path)
    }
    set({
      selectedPaths: selected,
      selectedPath: selected[selected.length - 1] ?? null,
      selectionAnchor: selected[0] ?? null,
      previewNode: null,
      folderDetail: null,
      selectionExtraNodes: {}
    })
  },

  clearSelection: () =>
    set({
      selectedPath: null,
      selectedPaths: [],
      selectionAnchor: null,
      previewNode: null,
      folderDetail: null,
      selectionExtraNodes: {}
    }),

  previewFile: (node, options) => {
    if (node.isDirectory) return
    if (options?.keepSelection) {
      set({ previewNode: node, folderDetail: null })
      return
    }
    set({
      selectedPath: node.path,
      selectedPaths: [node.path],
      selectionAnchor: node.path,
      previewNode: node,
      folderDetail: null,
      selectionExtraNodes: {}
    })
  },

  closePreview: () => set({ previewNode: null }),

  setFocusDir: (path) => {
    set({
      focusDir: path,
      selectedPath: null,
      selectedPaths: [],
      selectionAnchor: null,
      previewNode: null,
      folderDetail: null,
      selectionExtraNodes: {}
    })
    schedulePersist()
  },

  focusUp: () => {
    const { focusDir, rootNode } = get()
    if (!focusDir || !rootNode) return
    const parent = dirName(focusDir)
    set({
      focusDir: parent === rootNode.path ? null : parent,
      selectedPath: null,
      selectedPaths: [],
      selectionAnchor: null,
      previewNode: null,
      folderDetail: null,
      selectionExtraNodes: {}
    })
    schedulePersist()
  },

  clearFocus: () => set({ focusPath: null }),

  runSearch: async (query) => {
    const projectId = get().currentProjectId
    set({ searchQuery: query })
    if (!projectId || !query.trim()) {
      searchToken += 1
      set({ searchResults: [], searchTruncated: false, searching: false })
      return
    }

    const token = ++searchToken
    set({ searching: true })
    try {
      const result = await api.search(projectId, query)
      if (token !== searchToken) return
      set({
        searchResults: result.nodes,
        searchTruncated: result.truncated,
        searching: false
      })
    } catch (error) {
      if (token !== searchToken) return
      set({ searching: false })
      get().notify('error', `搜索失败：${errorText(error)}`)
    }
  },

  clearSearch: () => {
    searchToken += 1
    set({ searchQuery: '', searchResults: [], searchTruncated: false, searching: false })
  },

  jumpToNode: async (node) => {
    const { currentProjectId, rootNode } = get()
    if (!currentProjectId || !rootNode) return
    const chain = parentDirectories(node.path, rootNode.path)
    for (const dirPath of chain) {
      if (get().currentProjectId !== currentProjectId) return
      await get().expandDirectory(dirPath)
    }
    const ancestors = new Set([...chain, node.parentPath])
    const stateBeforeJump = get()
    const clearDirs = (record: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(Object.entries(record).filter(([dir]) => !ancestors.has(dir)))
    set({
      dirFilters: clearDirs(stateBeforeJump.dirFilters) as Record<string, DirFilterState>,
      dirPages: clearDirs(stateBeforeJump.dirPages) as Record<string, number>,
      dirPageCache: clearDirs(stateBeforeJump.dirPageCache) as Record<string, DirPageCache>,
      dirPageLoading: clearDirs(stateBeforeJump.dirPageLoading) as Record<string, true>
    })
    // Large folders only load the first page. If the search hit lives beyond
    // that page, pin it into the parent's visible list so it can be focused.
    const siblings = get().childrenByDir[node.parentPath] ?? []
    const pinned = get().pinnedByDir[node.parentPath] ?? []
    if (
      chain.length > 0 &&
      !siblings.some((item) => item.path === node.path) &&
      !pinned.some((item) => item.path === node.path)
    ) {
      pinNodeInDir(node.parentPath, node)
      get().migrateNodeMeta([node])
    }
    set({
      selectedPath: node.path,
      selectedPaths: [node.path],
      selectionAnchor: node.path,
      previewNode: node.isDirectory ? null : node,
      folderDetail: node.isDirectory ? node : null,
      selectionExtraNodes: {},
      focusPath: node.path,
      searchQuery: '',
      searchResults: [],
      searchTruncated: false
    })
    schedulePersist()
  },

  setProjectTab: (tab) => {
    const projectId = get().currentProjectId
    if (projectId) saveProjectTab(projectId, tab)
    set({ projectTab: tab })
  },

  loadProjectData: async (id) => {
    try {
      const data = await api.getProjectData(id)
      if (get().currentProjectId !== id) return
      set({ projectData: data })
      const state = get()
      const nodes = state.rootNode ? [state.rootNode] : []
      for (const list of Object.values(state.childrenByDir)) nodes.push(...list)
      get().migrateNodeMeta(nodes)
    } catch (error) {
      get().notify('error', `读取项目数据失败：${errorText(error)}`)
    }
  },

  updateProjectData: (updater) => {
    const { currentProjectId, projectData } = get()
    if (!currentProjectId) return
    const next = updater(projectData ?? emptyProjectData())
    set({ projectData: next })
    scheduleDataSave(currentProjectId, next)
  },

  addReference: (node, destDir) => {
    const data = get().projectData
    if (!data) return false
    if (node.isDirectory) {
      get().notify('info', '文件夹暂不支持引用，请用右键「移动到」')
      return false
    }
    if (data.references.some((item) => item.targetPath === node.path && item.dirPath === destDir)) {
      get().notify('info', '这个文件已经引用到该文件夹了')
      return false
    }
    const link = {
      id: crypto.randomUUID(),
      dirPath: destDir,
      targetPath: node.path,
      name: node.name,
      kind: node.kind,
      ext: node.ext,
      size: node.size,
      mtimeMs: node.mtimeMs,
      createdAt: Date.now()
    }
    get().updateProjectData((current) => ({
      ...current,
      references: [...current.references, link]
    }))
    const folderName = destDir.split(/[\\/]/).filter(Boolean).pop() ?? destDir
    get().notify('success', `已引用到「${folderName}」，文件仍在原来的位置`)
    return true
  },

  removeReference: (id) => {
    get().updateProjectData((current) => ({
      ...current,
      references: current.references.filter((item) => item.id !== id)
    }))
    get().notify('success', '引用已移除，原文件未动')
  },

  addNote: (input) => {
    const data = get().projectData
    if (!data) return null
    const now = Date.now()
    const note: CanvasNote = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now
    }
    get().updateProjectData((current) => ({ ...current, notes: [...current.notes, note] }))
    return note
  },

  updateNote: (id, patch) => {
    get().updateProjectData((current) => ({
      ...current,
      notes: current.notes.map((note) =>
        note.id === id ? { ...note, ...patch, updatedAt: Date.now() } : note
      )
    }))
  },

  removeNote: (id) => {
    get().updateProjectData((current) => ({
      ...current,
      notes: current.notes.filter((note) => note.id !== id)
    }))
  },

  addBookmarks: (nodes) => {
    if (nodes.length === 0) return
    const data = get().projectData ?? emptyProjectData()
    const previous = data.bookmarks ?? []
    const existing = new Set(previous.map((bookmark) => bookmark.path))
    const now = Date.now()
    const next: Bookmark[] = [...previous]
    for (const node of nodes) {
      if (existing.has(node.path)) continue
      existing.add(node.path)
      next.push({
        id: crypto.randomUUID(),
        path: node.path,
        name: node.name,
        parentPath: node.parentPath,
        isDirectory: node.isDirectory,
        kind: node.kind,
        ext: node.ext,
        size: node.size,
        mtimeMs: node.mtimeMs,
        createdAt: now
      })
    }
    if (next.length === previous.length) {
      get().notify('info', '所选项目已经在书签中')
      return
    }
    get().updateProjectData((current) => ({ ...current, bookmarks: next }))
    get().pushUndo({
      label: `添加 ${next.length - previous.length} 个书签`,
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, bookmarks: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, bookmarks: next }))
      }
    })
    get().notify('success', `已添加 ${next.length - previous.length} 个书签`)
  },

  removeBookmark: (path) => {
    const data = get().projectData ?? emptyProjectData()
    const previous = data.bookmarks ?? []
    const next = previous.filter((bookmark) => bookmark.path !== path)
    if (next.length === previous.length) return
    get().updateProjectData((current) => ({ ...current, bookmarks: next }))
    get().pushUndo({
      label: '移除书签',
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, bookmarks: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, bookmarks: next }))
      }
    })
    get().notify('success', '已移除书签')
  },

  setNodeMeta: (node, patch) => {
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta
    const nodeMeta: ProjectData['nodeMeta'] = { ...previous }
    if (node.path !== node.id && nodeMeta[node.path]) {
      nodeMeta[node.id] = { ...nodeMeta[node.path], ...(nodeMeta[node.id] ?? {}) }
      delete nodeMeta[node.path]
    }
    const nextMeta: NodeMeta = { ...(nodeMeta[node.id] ?? {}), ...patch, updatedAt: Date.now() }
    if (!nextMeta.note) delete nextMeta.note
    if (!nextMeta.color) delete nextMeta.color
    if (!nextMeta.finalVersion) delete nextMeta.finalVersion
    nodeMeta[node.id] = nextMeta
    const next = { ...data, nodeMeta }

    get().updateProjectData((current) => ({ ...current, nodeMeta }))
    get().pushUndo({
      label: '修改节点信息',
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: next.nodeMeta }))
      }
    })
  },

  setNodesColor: (nodes, color) => {
    if (nodes.length === 0) return
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta
    const nodeMeta: ProjectData['nodeMeta'] = { ...previous }
    const now = Date.now()
    for (const node of nodes) {
      if (node.path !== node.id && nodeMeta[node.path]) {
        nodeMeta[node.id] = { ...nodeMeta[node.path], ...(nodeMeta[node.id] ?? {}) }
        delete nodeMeta[node.path]
      }
      const current = { ...(nodeMeta[node.id] ?? {}) }
      if (color) current.color = color
      else delete current.color
      current.updatedAt = now
      if (Object.keys(current).length === 0) delete nodeMeta[node.id]
      else nodeMeta[node.id] = current
    }
    get().updateProjectData((current) => ({ ...current, nodeMeta }))
    get().pushUndo({
      label: color ? `设置 ${nodes.length} 个节点颜色` : `清除 ${nodes.length} 个节点颜色`,
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta }))
      }
    })
  },

  setNodesTags: (nodes, tags) => {
    if (nodes.length === 0) return
    const cleaned = Array.from(
      new Set(
        tags
          .map((tag) => tag.trim().slice(0, 30))
          .filter(Boolean)
      )
    ).slice(0, 20)
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta
    const nodeMeta: ProjectData['nodeMeta'] = { ...previous }
    const now = Date.now()
    for (const node of nodes) {
      if (node.path !== node.id && nodeMeta[node.path]) {
        nodeMeta[node.id] = { ...nodeMeta[node.path], ...(nodeMeta[node.id] ?? {}) }
        delete nodeMeta[node.path]
      }
      const current = { ...(nodeMeta[node.id] ?? {}) }
      if (cleaned.length > 0) {
        current.tags = cleaned
        current.location = {
          path: node.path,
          name: node.name,
          parentPath: node.parentPath,
          isDirectory: node.isDirectory,
          kind: node.kind,
          ext: node.ext,
          size: node.size,
          mtimeMs: node.mtimeMs
        }
      } else {
        delete current.tags
        delete current.location
      }
      current.updatedAt = now
      if (Object.keys(current).length === 0) delete nodeMeta[node.id]
      else nodeMeta[node.id] = current
    }
    get().updateProjectData((current) => ({ ...current, nodeMeta }))
    get().pushUndo({
      label: cleaned.length > 0 ? `设置 ${nodes.length} 个节点标签` : `清除 ${nodes.length} 个节点标签`,
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta }))
      }
    })
  },

  markFinalVersion: (node, siblings) => {
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta
    const nodeMeta: ProjectData['nodeMeta'] = { ...previous }
    const migrate = (item: FileNode): string => {
      if (item.path !== item.id && nodeMeta[item.path]) {
        nodeMeta[item.id] = { ...nodeMeta[item.path], ...(nodeMeta[item.id] ?? {}) }
        delete nodeMeta[item.path]
      }
      return item.id
    }
    const targetId = migrate(node)
    for (const sibling of siblings) {
      const id = migrate(sibling)
      if (id === targetId) continue
      if (nodeMeta[id]) {
        delete nodeMeta[id].finalVersion
        if (Object.keys(nodeMeta[id]).length === 0) delete nodeMeta[id]
      }
    }
    nodeMeta[targetId] = {
      ...(nodeMeta[targetId] ?? {}),
      finalVersion: true,
      updatedAt: Date.now()
    }
    get().updateProjectData((current) => ({ ...current, nodeMeta }))
    get().pushUndo({
      label: '标记定稿版本',
      undo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: previous }))
      },
      redo: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta }))
      }
    })
  },

  migrateNodeMeta: (nodes) => {
    const data = get().projectData
    if (!data || nodes.length === 0) return
    const migrated = migrateNodesMeta(data.nodeMeta, nodes)
    if (!migrated.changed) return
    get().updateProjectData((current) => ({ ...current, nodeMeta: migrated.nodeMeta }))
  },

  reloadDir: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    try {
      const limit = Math.min(
        5000,
        Math.max(DIR_PAGE_SIZE, get().dirPaging[dirPath]?.nextOffset ?? DIR_PAGE_SIZE)
      )
      const result = await api.scan(projectId, dirPath, { offset: 0, limit })
      if (get().currentProjectId !== projectId) return
      const loadedPaths = new Set(result.children.map((node) => node.path))
      const extraPinned = (get().pinnedByDir[dirPath] ?? []).filter(
        (node) => node.parentPath === dirPath && !loadedPaths.has(node.path)
      )
      let keptPinned: FileNode[] = []
      if (extraPinned.length > 0) {
        try {
          const stats = await api.statFiles(extraPinned.map((node) => node.path))
          if (get().currentProjectId !== projectId) return
          keptPinned = extraPinned.filter((node) => stats[node.path]?.exists)
        } catch {
          keptPinned = []
        }
      }
      pageRequestTokens.delete(dirPath)
      set((state) => {
        const maxPage = Math.max(0, pageCount(result.total) - 1)
        const page = Math.min(state.dirPages[dirPath] ?? 0, maxPage)
        return {
          childrenByDir: { ...state.childrenByDir, [dirPath]: result.children },
          dirPaging: { ...state.dirPaging, [dirPath]: pagingFrom(result) },
          dirPages: { ...state.dirPages, [dirPath]: page },
          dirPageCache: withoutKey(state.dirPageCache, dirPath),
          pinnedByDir:
            keptPinned.length > 0
              ? { ...state.pinnedByDir, [dirPath]: keptPinned }
              : withoutKey(state.pinnedByDir, dirPath),
          dirPageLoading: withoutKey(state.dirPageLoading, dirPath)
        }
      })
      get().migrateNodeMeta(result.children)
      if (result.truncated) {
        get().notify('info', `这个文件夹条目非常多，只读取前 ${result.total} 项`)
      }
    } catch {
      // Directory may have disappeared; the parent reload will remove it.
    }
  },

  createFolderAt: async (parentPath, name) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    try {
      const node = await api.createFolder(parentPath, name)
      set((state) => ({
        expandedDirs: { ...state.expandedDirs, [parentPath]: true },
        selectedPath: node.path,
        selectedPaths: [node.path],
        selectionAnchor: node.path,
        previewNode: null
      }))
      await get().reloadDir(parentPath)
      pinNodeInDir(parentPath, node)
      schedulePersist()
      let trashId: string | null = null
      get().pushUndo({
        label: `新建文件夹 ${node.name}`,
        undo: async () => {
          const entries = await api.moveToTrash(projectId, [node.path])
          trashId = entries[0]?.id ?? null
          await get().reloadDir(parentPath)
        },
        redo: async () => {
          if (!trashId) throw new Error('找不到可恢复的文件夹')
          await api.restoreTrash(trashId)
          await get().reloadDir(parentPath)
        }
      })
      return node
    } catch (error) {
      get().notify('error', `新建文件夹失败：${errorText(error)}`)
      return null
    }
  },

  createItemAt: async (parentPath, kind) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    try {
      const node = await api.createItem(parentPath, kind)
      set((state) => ({
        expandedDirs: state.expandedDirs[parentPath]
          ? state.expandedDirs
          : { ...state.expandedDirs, [parentPath]: true },
        selectedPath: node.path,
        selectedPaths: [node.path],
        selectionAnchor: node.path,
        previewNode: null
      }))
      await get().reloadDir(parentPath)
      pinNodeInDir(parentPath, node)
      schedulePersist()
      let trashId: string | null = null
      const label =
        kind === 'folder'
          ? `新建文件夹 ${node.name}`
          : `新建文件 ${node.name}`
      get().pushUndo({
        label,
        undo: async () => {
          const entries = await api.moveToTrash(projectId, [node.path])
          trashId = entries[0]?.id ?? null
          await get().reloadDir(parentPath)
          set((state) => ({
            selectedPaths: state.selectedPaths.filter((path) => path !== node.path),
            selectedPath: state.selectedPath === node.path ? null : state.selectedPath,
            selectionAnchor:
              state.selectionAnchor === node.path ? null : state.selectionAnchor,
            previewNode: state.previewNode?.path === node.path ? null : state.previewNode
          }))
        },
        redo: async () => {
          if (!trashId) throw new Error('找不到可恢复的新建项')
          await api.restoreTrash(trashId)
          await get().reloadDir(parentPath)
        }
      })
      return node
    } catch (error) {
      get().notify('error', `新建失败：${errorText(error)}`)
      return null
    }
  },

  duplicateNode: async (node) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    try {
      const created = await api.duplicateNode(node.path)
      const parent = node.parentPath
      set({
        selectedPath: created.path,
        selectedPaths: [created.path],
        selectionAnchor: created.path,
        previewNode: null
      })
      await get().reloadDir(parent)
      pinNodeInDir(parent, created)
      let trashId: string | null = null
      get().pushUndo({
        label: `创建副本 ${created.name}`,
        undo: async () => {
          const entries = await api.moveToTrash(projectId, [created.path])
          trashId = entries[0]?.id ?? null
          await get().reloadDir(parent)
        },
        redo: async () => {
          if (!trashId) throw new Error('找不到可恢复的副本')
          await api.restoreTrash(trashId)
          await get().reloadDir(parent)
        }
      })
      get().notify('success', `已创建副本：${created.name}`)
      return created
    } catch (error) {
      get().notify('error', `创建副本失败：${errorText(error)}`)
      return null
    }
  },

  compressNode: async (node) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    try {
      const created = await api.compressNode(node.path)
      const parent = node.parentPath
      set({
        selectedPath: created.path,
        selectedPaths: [created.path],
        selectionAnchor: created.path,
        previewNode: null
      })
      await get().reloadDir(parent)
      pinNodeInDir(parent, created)
      let trashId: string | null = null
      get().pushUndo({
        label: `压缩为 ZIP ${created.name}`,
        undo: async () => {
          const entries = await api.moveToTrash(projectId, [created.path])
          trashId = entries[0]?.id ?? null
          await get().reloadDir(parent)
        },
        redo: async () => {
          if (!trashId) throw new Error('找不到可恢复的压缩包')
          await api.restoreTrash(trashId)
          await get().reloadDir(parent)
        }
      })
      get().notify('success', `已压缩为 ZIP：${created.name}`)
      return created
    } catch (error) {
      get().notify('error', `压缩失败：${errorText(error)}`)
      return null
    }
  },

  duplicateNodes: async (nodes) => runBatchCreate('duplicate', nodes),

  compressNodes: async (nodes) => runBatchCreate('compress', nodes),

  renameNodesBatch: async (entries) => {
    const projectId = get().currentProjectId
    if (!projectId) return { ok: false, error: '项目未打开' }
    if (entries.length === 0) return { ok: false, error: '没有需要改名的项目' }
    try {
      const payload = entries.map((entry) => ({
        path: entry.node.path,
        newName: entry.newName.trim()
      }))
      const renamed = await api.batchRename(payload)
      if (get().currentProjectId !== projectId) return { ok: false, error: '项目已切换' }
      const applyPairs = (pairs: PathPair[], targets: FileNode[]): void => {
        useAppStore.setState((state) => {
          if (state.currentProjectId !== projectId) return {}
          const remapped = remapStateByPairs(state, pairs)
          if (remapped.projectData) scheduleDataSave(projectId, remapped.projectData)
          const extra: Record<string, FileNode> = {}
          for (const target of targets) extra[target.path] = target
          return {
            ...remapped,
            selectedPaths: targets.map((target) => target.path),
            selectedPath: targets[targets.length - 1]?.path ?? null,
            selectionAnchor: targets[0]?.path ?? null,
            previewNode: null,
            folderDetail: null,
            selectionExtraNodes: extra
          }
        })
      }
      applyPairs(
        entries.map((entry, index) => ({ from: entry.node.path, to: renamed[index].path })),
        renamed
      )
      const parents = Array.from(new Set(renamed.map((item) => item.parentPath)))
      for (const parent of parents) await get().reloadDir(parent)
      get().migrateNodeMeta(renamed)
      const originalNames = entries.map((entry) => entry.node.name)
      get().pushUndo({
        label: `批量重命名 ${renamed.length} 项`,
        undo: async () => {
          const restored = await api.batchRename(
            renamed.map((item, index) => ({ path: item.path, newName: originalNames[index] }))
          )
          applyPairs(
            renamed.map((item, index) => ({ from: item.path, to: restored[index].path })),
            restored
          )
          for (const parent of new Set(restored.map((item) => item.parentPath))) {
            await get().reloadDir(parent)
          }
        },
        redo: async () => {
          const again = await api.batchRename(payload)
          applyPairs(
            entries.map((entry, index) => ({ from: entry.node.path, to: again[index].path })),
            again
          )
          for (const parent of new Set(again.map((item) => item.parentPath))) {
            await get().reloadDir(parent)
          }
        }
      })
      get().notify('success', `已重命名 ${renamed.length} 项`)
      return { ok: true, renamed }
    } catch (error) {
      return { ok: false, error: errorText(error) }
    }
  },

  renameNodeTo: async (node, newName) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    const oldPath = node.path
    try {
      const updated = await performRenamePath(oldPath, newName)
      get().pushUndo({
        label: `重命名 ${node.name} → ${updated.name}`,
        undo: async () => {
          await performRenamePath(updated.path, node.name)
        },
        redo: async () => {
          await performRenamePath(oldPath, updated.name)
        }
      })
      return updated
    } catch (error) {
      get().notify('error', `重命名失败：${errorText(error)}`)
      return null
    }
  },

  moveNodeTo: async (node, destDir) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    try {
      const updated = await performMovePath(node.path, destDir)
      get().pushUndo({
        label: `移动 ${node.name}`,
        undo: async () => {
          await performMovePath(updated.path, node.parentPath)
        },
        redo: async () => {
          await performMovePath(node.path, destDir)
        }
      })
      return updated
    } catch (error) {
      get().notify('error', `移动失败：${errorText(error)}`)
      return null
    }
  },

  moveNodesTo: async (nodes, destDir) => {
    const projectId = get().currentProjectId
    if (!projectId || nodes.length === 0) return false
    const moved: Array<{ from: string; to: string; parent: string }> = []
    try {
      for (const node of nodes) {
        const updated = await performMovePath(node.path, destDir)
        moved.push({ from: node.path, to: updated.path, parent: node.parentPath })
      }
      get().pushUndo({
        label: `移动 ${nodes.length} 项`,
        undo: async () => {
          for (const item of [...moved].reverse()) {
            await performMovePath(item.to, item.parent)
          }
        },
        redo: async () => {
          for (const item of moved) {
            await performMovePath(item.from, destDir)
          }
        }
      })
      get().notify('success', `已移动 ${nodes.length} 项`)
      return true
    } catch (error) {
      for (const item of [...moved].reverse()) {
        await performMovePath(item.to, item.parent).catch(() => undefined)
      }
      get().notify('error', `批量移动失败：${errorText(error)}`)
      return false
    }
  },

  trashNode: async (node) => {
    await get().trashNodes([node])
  },

  trashNodes: async (nodes) => {
    const projectId = get().currentProjectId
    if (!projectId || nodes.length === 0) return
    const paths = nodes.map((node) => node.path)
    try {
      const data = get().projectData ?? emptyProjectData()
      const previousMeta = data.nodeMeta
      const affectedIds = new Set<string>()
      const { rootNode, childrenByDir, expandedDirs } = get()
      if (rootNode) {
        for (const candidate of flattenVisible(rootNode, childrenByDir, expandedDirs)) {
          if (paths.some((target) => isUnder(candidate.path, target))) {
            affectedIds.add(candidate.id)
            affectedIds.add(candidate.path)
          }
        }
      }
      for (const node of nodes) {
        affectedIds.add(node.id)
        affectedIds.add(node.path)
      }
      const nextMeta = Object.fromEntries(
        Object.entries(previousMeta).filter(([key]) => !affectedIds.has(key))
      )
      const previousBookmarks = data.bookmarks ?? []
      const nextBookmarks = previousBookmarks.filter(
        (bookmark) => !paths.some((target) => isUnder(bookmark.path, target))
      )

      const entries = await api.moveToTrash(projectId, paths)
      let currentEntries = entries
      let currentPaths = paths

      set((state) => {
        const nextSelectedPaths = state.selectedPaths.filter(
          (path) => !paths.some((target) => isUnder(path, target))
        )
        const selectedPathRemoved = Boolean(
          state.selectedPath && paths.some((target) => isUnder(state.selectedPath!, target))
        )
        const nextSelectedPath = selectedPathRemoved
          ? (nextSelectedPaths[nextSelectedPaths.length - 1] ?? null)
          : state.selectedPath
        const anchorRemoved = Boolean(
          state.selectionAnchor && paths.some((target) => isUnder(state.selectionAnchor!, target))
        )
        const nextAnchor = anchorRemoved
          ? (nextSelectedPaths[0] ?? null)
          : state.selectionAnchor && nextSelectedPaths.includes(state.selectionAnchor)
            ? state.selectionAnchor
            : (nextSelectedPaths[0] ?? null)
        return {
          selectedPath: nextSelectedPath,
          selectedPaths: nextSelectedPaths,
          selectionAnchor: nextAnchor,
          previewNode:
            state.previewNode && paths.some((target) => isUnder(state.previewNode!.path, target))
              ? null
              : state.previewNode,
          folderDetail:
            state.folderDetail && paths.some((target) => isUnder(state.folderDetail!.path, target))
              ? null
              : state.folderDetail,
          selectionExtraNodes: Object.fromEntries(
            Object.entries(state.selectionExtraNodes).filter(([key]) =>
              nextSelectedPaths.includes(key)
            )
          )
        }
      })
      get().updateProjectData((current) => ({
        ...current,
        nodeMeta: nextMeta,
        bookmarks: nextBookmarks
      }))

      const parents = Array.from(new Set(nodes.map((node) => dirName(node.path))))
      for (const parent of parents) await get().reloadDir(parent)

      get().pushUndo({
        label: `删除 ${nodes.length} 项到图络回收站`,
        undo: async () => {
          const restored: string[] = []
          for (const entry of currentEntries) {
            const result = await api.restoreTrash(entry.id)
            restored.push(result.restoredPath)
          }
          currentPaths = restored
          get().updateProjectData((current) => ({
            ...current,
            nodeMeta: previousMeta,
            bookmarks: previousBookmarks
          }))
          await get().refreshProject()
          if (restored.length > 0) {
            get().setSelection(restored, {
              anchor: restored[0],
              active: restored[restored.length - 1]
            })
          }
        },
        redo: async () => {
          currentEntries = await api.moveToTrash(projectId, currentPaths)
          get().updateProjectData((current) => ({
            ...current,
            nodeMeta: nextMeta,
            bookmarks: nextBookmarks
          }))
          set((state) => {
            const nextSelectedPaths = state.selectedPaths.filter(
              (path) => !currentPaths.some((target) => isUnder(path, target))
            )
            return {
              selectedPaths: nextSelectedPaths,
              selectedPath:
                state.selectedPath && nextSelectedPaths.includes(state.selectedPath)
                  ? state.selectedPath
                  : (nextSelectedPaths[nextSelectedPaths.length - 1] ?? null),
              selectionAnchor:
                state.selectionAnchor && nextSelectedPaths.includes(state.selectionAnchor)
                  ? state.selectionAnchor
                  : (nextSelectedPaths[0] ?? null),
              previewNode:
                state.previewNode && currentPaths.some((target) => isUnder(state.previewNode!.path, target))
                  ? null
                  : state.previewNode,
              folderDetail:
                state.folderDetail && currentPaths.some((target) => isUnder(state.folderDetail!.path, target))
                  ? null
                  : state.folderDetail,
              selectionExtraNodes: Object.fromEntries(
                Object.entries(state.selectionExtraNodes).filter(([key]) =>
                  nextSelectedPaths.includes(key)
                )
              )
            }
          })
          await get().refreshProject()
        }
      })
      get().notify('success', `已把 ${nodes.length} 项移到图络回收站`)
    } catch (error) {
      get().notify('error', `删除失败：${errorText(error)}`)
    }
  },

  pushUndo: (action) => {
    set((state) => ({
      undoStack: [...state.undoStack.slice(-29), action],
      redoStack: []
    }))
  },

  undo: async () => {
    const stack = [...get().undoStack]
    const action = stack.pop()
    if (!action) return
    try {
      await action.undo()
      set((state) => ({
        undoStack: stack,
        redoStack: [...state.redoStack.slice(-29), action]
      }))
      get().notify('success', `已撤销：${action.label}`)
    } catch (error) {
      get().notify('error', `撤销失败：${errorText(error)}`)
    }
  },

  redo: async () => {
    const stack = [...get().redoStack]
    const action = stack.pop()
    if (!action) return
    try {
      await action.redo()
      set((state) => ({
        redoStack: stack,
        undoStack: [...state.undoStack.slice(-29), action]
      }))
      get().notify('success', `已重做：${action.label}`)
    } catch (error) {
      get().notify('error', `重做失败：${errorText(error)}`)
    }
  },

  checkUpdates: async () => {
    try {
      set({ updateStatus: { state: 'checking' } })
      await api.checkForUpdates()
    } catch (error) {
      set({ updateStatus: { state: 'error', message: errorText(error) } })
    }
  },
  installUpdate: async () => {
    try {
      await api.installUpdate()
    } catch (error) {
      get().notify('error', errorText(error))
    }
  },

  notify: (kind, text) => {
    const id = Date.now() + Math.random()
    const next: ToastMessage = { id, kind, text }
    set((state) => ({ toasts: [...state.toasts.slice(-2), next] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, 3600)
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }))
  },

  setCanvasAutoFocus: (enabled) => {
    try {
      window.localStorage.setItem('tuluo.canvasAutoFocus', enabled ? 'true' : 'false')
    } catch {
      // ignore storage errors
    }
    set({ canvasAutoFocus: enabled })
  },

  setCanvasRestoreViewport: (enabled) => {
    try {
      window.localStorage.setItem('tuluo.canvasRestoreViewport', enabled ? 'true' : 'false')
    } catch {
      // ignore storage errors
    }
    set({ canvasRestoreViewport: enabled })
  }
}))
