import { create } from 'zustand'
import type {
  AppInfo,
  CanvasNote,
  FileNode,
  NodeMeta,
  Project,
  ProjectData,
  TrashEntry,
  UpdateStatus
} from '@shared/types'
import { emptyProjectData } from '@shared/types'
import { errorText, parentDirectories } from './lib/format'
import { migrateNodesMeta } from './lib/nodeMeta'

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

export type ProjectTab = 'canvas' | 'tasks' | 'reviews' | 'timeline' | 'info'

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
  expandedDirs: Record<string, true>
  loadingDirs: Record<string, true>
  selectedPath: string | null
  selectedPaths: string[]
  previewNode: FileNode | null
  focusPath: string | null
  focusDir: string | null
  searchQuery: string
  searchResults: FileNode[]
  searchTruncated: boolean
  searching: boolean
  updateStatus: UpdateStatus
  toast: ToastMessage | null
  projectData: ProjectData | null
  projectTab: ProjectTab
  undoStack: UndoAction[]
  redoStack: UndoAction[]

  bootstrap: () => Promise<void>
  refreshProjects: () => Promise<void>
  createProject: () => Promise<void>
  openProject: (id: string) => Promise<void>
  closeProject: () => void
  removeProject: (id: string) => Promise<void>
  setView: (view: ViewName) => void
  setProjectTab: (tab: ProjectTab) => void
  loadChildren: (dirPath: string) => Promise<void>
  expandDirectory: (dirPath: string) => Promise<void>
  toggleDir: (node: FileNode) => Promise<void>
  collapseAll: (keepPath: string) => void
  selectNode: (node: FileNode, mode?: 'single' | 'toggle' | 'add') => void
  setSelection: (paths: string[]) => void
  selectAllVisible: () => void
  clearSelection: () => void
  previewFile: (node: FileNode) => void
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

  loadProjectData: (id: string) => Promise<void>
  updateProjectData: (updater: (data: ProjectData) => ProjectData) => void
  addReference: (node: FileNode, destDir: string) => boolean
  removeReference: (id: string) => void
  addNote: (note: Omit<CanvasNote, 'id' | 'createdAt' | 'updatedAt'>) => CanvasNote | null
  updateNote: (id: string, patch: Partial<CanvasNote>) => void
  removeNote: (id: string) => void
  setNodeMeta: (node: FileNode, patch: NodeMeta) => void
  setNodesColor: (nodes: FileNode[], color: string | undefined) => void
  markFinalVersion: (node: FileNode, siblings: FileNode[]) => void
  migrateNodeMeta: (nodes: FileNode[]) => void
  reloadDir: (dirPath: string) => Promise<void>
  createFolderAt: (parentPath: string, name: string) => Promise<FileNode | null>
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

export const useAppStore = create<AppState>()((set, get) => ({
  booted: false,
  appInfo: null,
  projects: [],
  view: 'home',
  currentProjectId: null,
  rootNode: null,
  childrenByDir: {},
  expandedDirs: {},
  loadingDirs: {},
  selectedPath: null,
  selectedPaths: [],
  previewNode: null,
  focusPath: null,
  focusDir: null,
  searchQuery: '',
  searchResults: [],
  searchTruncated: false,
  searching: false,
  updateStatus: { state: 'idle' },
  toast: null,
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

  openProject: async (id) => {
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
    set({
      currentProjectId: id,
      view: 'project',
      rootNode: makeRootNode(project),
      childrenByDir: {},
      expandedDirs: { [project.rootPath]: true },
      loadingDirs: {},
      selectedPath: null,
      selectedPaths: [],
      previewNode: null,
      focusPath: null,
      focusDir: null,
      searchQuery: '',
      searchResults: [],
      searchTruncated: false,
      searching: false,
      projectData: null,
      projectTab: 'canvas',
      undoStack: sameProject ? get().undoStack : [],
      redoStack: sameProject ? get().redoStack : []
    })

    void api.watchProject(id).catch(() => undefined)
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
    if (!root) return

    try {
      const result = await api.scan(id, root.path)
      if (get().currentProjectId !== id) return
      set((state) => ({ childrenByDir: { ...state.childrenByDir, [root.path]: result.children } }))
      get().migrateNodeMeta(result.children)
      if (result.truncated) {
        get().notify('info', '项目根目录文件太多，已加载前 5000 项')
      }
    } catch (error) {
      get().notify('error', `读取项目文件夹失败：${errorText(error)}`)
      return
    }

    const saved = project.expandedPaths
      .filter((p) => p && p !== project.rootPath)
      .sort((a, b) => a.split(/[\\/]/).length - b.split(/[\\/]/).length)
      .slice(0, 120)

    for (const dirPath of saved) {
      if (get().currentProjectId !== id) return
      if (get().childrenByDir[dirPath]) {
        set((state) => ({ expandedDirs: { ...state.expandedDirs, [dirPath]: true } }))
        continue
      }
      try {
        const result = await api.scan(id, dirPath)
        if (get().currentProjectId !== id) return
        set((state) => ({
          childrenByDir: { ...state.childrenByDir, [dirPath]: result.children },
          expandedDirs: { ...state.expandedDirs, [dirPath]: true }
        }))
        get().migrateNodeMeta(result.children)
      } catch {
        // Folder may have been moved or deleted; skip it.
      }
    }
  },

  closeProject: () => {
    searchToken += 1
    flushDataSave()
    const projectId = get().currentProjectId
    if (projectId) void api.unwatchProject(projectId)
    set({
      view: 'projects',
      currentProjectId: null,
      rootNode: null,
      childrenByDir: {},
      expandedDirs: {},
      loadingDirs: {},
      selectedPath: null,
      selectedPaths: [],
      previewNode: null,
      focusPath: null,
      focusDir: null,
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

  loadChildren: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    if (get().childrenByDir[dirPath] || get().loadingDirs[dirPath]) return

    set((state) => ({ loadingDirs: { ...state.loadingDirs, [dirPath]: true } }))
    try {
      const result = await api.scan(projectId, dirPath)
      if (get().currentProjectId !== projectId) return
      set((state) => ({
        childrenByDir: { ...state.childrenByDir, [dirPath]: result.children }
      }))
      get().migrateNodeMeta(result.children)
      if (result.truncated) {
        get().notify('info', '这个文件夹文件太多，已加载前 5000 项')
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

  expandDirectory: async (dirPath) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    if (!get().childrenByDir[dirPath]) {
      await get().loadChildren(dirPath)
    }
    set((state) => ({ expandedDirs: { ...state.expandedDirs, [dirPath]: true } }))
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

  setSelection: (paths) => {
    const unique = [...new Set(paths.filter(Boolean))]
    const current = get().selectedPaths
    if (
      unique.length === current.length &&
      unique.every((path, index) => current[index] === path)
    ) {
      return
    }
    const preview = get().previewNode
    set({
      selectedPaths: unique,
      selectedPath: unique[unique.length - 1] ?? null,
      previewNode:
        unique.length === 1 && preview?.path === unique[0] ? preview : null
    })
  },

  collapseAll: (keepPath) => {
    set({ expandedDirs: { [keepPath]: true } })
    schedulePersist()
  },

  selectNode: (node, mode = 'single') => {
    const current = get().selectedPaths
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
    let previewNode = get().previewNode
    if (stillSelected && !node.isDirectory) previewNode = node
    if (!stillSelected && previewNode?.path === node.path) previewNode = null
    if (mode === 'single' && node.isDirectory) previewNode = null

    set({
      selectedPaths: next,
      selectedPath: stillSelected ? node.path : (next[next.length - 1] ?? null),
      previewNode
    })
  },

  selectAllVisible: () => {
    const { rootNode, childrenByDir, expandedDirs } = get()
    if (!rootNode) return
    const nodes = flattenVisible(rootNode, childrenByDir, expandedDirs).filter(
      (node) => node.path !== rootNode.path
    )
    set({
      selectedPaths: nodes.map((node) => node.path),
      selectedPath: nodes[nodes.length - 1]?.path ?? null,
      previewNode: null
    })
  },

  clearSelection: () => set({ selectedPath: null, selectedPaths: [], previewNode: null }),

  previewFile: (node) => {
    if (node.isDirectory) return
    set({ selectedPath: node.path, selectedPaths: [node.path], previewNode: node })
  },

  closePreview: () => set({ previewNode: null }),

  setFocusDir: (path) =>
    set({
      focusDir: path,
      selectedPath: null,
      selectedPaths: [],
      previewNode: null
    }),

  focusUp: () => {
    const { focusDir, rootNode } = get()
    if (!focusDir || !rootNode) return
    const parent = dirName(focusDir)
    set({
      focusDir: parent === rootNode.path ? null : parent,
      selectedPath: null,
      selectedPaths: [],
      previewNode: null
    })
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
    set({
      selectedPath: node.path,
      selectedPaths: [node.path],
      previewNode: node.isDirectory ? null : node,
      focusPath: node.path,
      searchQuery: '',
      searchResults: [],
      searchTruncated: false
    })
    schedulePersist()
  },

  setProjectTab: (tab) => set({ projectTab: tab }),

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
      const result = await api.scan(projectId, dirPath)
      if (get().currentProjectId !== projectId) return
      set((state) => ({
        childrenByDir: { ...state.childrenByDir, [dirPath]: result.children }
      }))
      get().migrateNodeMeta(result.children)
      if (result.truncated) {
        get().notify('info', '这个文件夹文件太多，已加载前 5000 项')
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
        selectedPaths: [node.path]
      }))
      await get().reloadDir(parentPath)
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

  renameNodeTo: async (node, newName) => {
    const projectId = get().currentProjectId
    if (!projectId) return null
    const oldPath = node.path
    try {
      const updated = await api.renameNode(oldPath, newName)
      const newPath = updated.path

      set((state) => {
        const childrenByDir: Record<string, FileNode[]> = {}
        for (const [key, list] of Object.entries(state.childrenByDir)) {
          childrenByDir[remapValue(key, oldPath, newPath)] = list.map((item) =>
            remapNode(item, oldPath, newPath)
          )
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
                  meta
                ])
              )
            }
          : null
        if (projectData) scheduleDataSave(projectId, projectData)
        return {
          childrenByDir,
          expandedDirs,
          loadingDirs,
          projectData,
          selectedPath: state.selectedPath
            ? remapValue(state.selectedPath, oldPath, newPath)
            : null,
          selectedPaths: state.selectedPaths.map((path) => remapValue(path, oldPath, newPath)),
          previewNode: state.previewNode
            ? remapNode(state.previewNode, oldPath, newPath)
            : null,
          focusPath: state.focusPath ? remapValue(state.focusPath, oldPath, newPath) : null
        }
      })

      await get().reloadDir(dirName(oldPath))
      schedulePersist()
      get().pushUndo({
        label: `重命名 ${node.name} → ${updated.name}`,
        undo: async () => {
          await api.renameNode(newPath, node.name)
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
        },
        redo: async () => {
          await api.renameNode(oldPath, updated.name)
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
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
      const updated = await api.moveNode(node.path, destDir)
      await persistExpandedFor(projectId)
      await get().openProject(projectId)
      get().pushUndo({
        label: `移动 ${node.name}`,
        undo: async () => {
          await api.moveNode(updated.path, node.parentPath)
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
        },
        redo: async () => {
          await api.moveNode(node.path, destDir)
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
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
        const updated = await api.moveNode(node.path, destDir)
        moved.push({ from: node.path, to: updated.path, parent: node.parentPath })
      }
      await persistExpandedFor(projectId)
      await get().openProject(projectId)
      get().pushUndo({
        label: `移动 ${nodes.length} 项`,
        undo: async () => {
          for (const item of [...moved].reverse()) {
            await api.moveNode(item.to, item.parent)
          }
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
        },
        redo: async () => {
          for (const item of moved) {
            await api.moveNode(item.from, destDir)
          }
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
        }
      })
      get().notify('success', `已移动 ${nodes.length} 项`)
      return true
    } catch (error) {
      for (const item of [...moved].reverse()) {
        await api.moveNode(item.to, item.parent).catch(() => undefined)
      }
      if (moved.length > 0) {
        await persistExpandedFor(projectId)
        await get().openProject(projectId)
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

      const entries = await api.moveToTrash(projectId, paths)
      let currentEntries = entries
      let currentPaths = paths

      set((state) => ({
        selectedPath:
          state.selectedPath && paths.some((target) => isUnder(state.selectedPath!, target))
            ? null
            : state.selectedPath,
        selectedPaths: state.selectedPaths.filter(
          (path) => !paths.some((target) => isUnder(path, target))
        ),
        previewNode:
          state.previewNode && paths.some((target) => isUnder(state.previewNode!.path, target))
            ? null
            : state.previewNode
      }))
      get().updateProjectData((current) => ({ ...current, nodeMeta: nextMeta }))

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
          get().updateProjectData((current) => ({ ...current, nodeMeta: previousMeta }))
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
        },
        redo: async () => {
          currentEntries = await api.moveToTrash(projectId, currentPaths)
          get().updateProjectData((current) => ({ ...current, nodeMeta: nextMeta }))
          await persistExpandedFor(projectId)
          await get().openProject(projectId)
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
    set({ toast: { id, kind, text } })
    setTimeout(() => {
      if (useAppStore.getState().toast?.id === id) set({ toast: null })
    }, 3600)
  }
}))
