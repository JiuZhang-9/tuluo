import { create } from 'zustand'
import type {
  AppInfo,
  FileNode,
  NodeMeta,
  Project,
  ProjectData,
  UpdateStatus
} from '@shared/types'
import { emptyProjectData } from '@shared/types'
import { errorText, parentDirectories } from './lib/format'

const api = window.tuluo

export type ViewName =
  | 'home'
  | 'projects'
  | 'project'
  | 'library'
  | 'knowledge'
  | 'map'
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
  run: () => Promise<void>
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
  previewNode: FileNode | null
  focusPath: string | null
  searchQuery: string
  searchResults: FileNode[]
  searchTruncated: boolean
  searching: boolean
  updateStatus: UpdateStatus
  toast: ToastMessage | null
  projectData: ProjectData | null
  projectTab: ProjectTab
  undoStack: UndoAction[]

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
  selectNode: (node: FileNode) => void
  previewFile: (node: FileNode) => void
  closePreview: () => void
  clearFocus: () => void
  runSearch: (query: string) => Promise<void>
  clearSearch: () => void
  jumpToNode: (node: FileNode) => Promise<void>
  checkUpdates: () => Promise<void>
  installUpdate: () => Promise<void>
  notify: (kind: ToastKind, text: string) => void

  loadProjectData: (id: string) => Promise<void>
  updateProjectData: (updater: (data: ProjectData) => ProjectData) => void
  setNodeMeta: (path: string, patch: NodeMeta) => void
  markFinalVersion: (path: string, siblings: string[]) => void
  reloadDir: (dirPath: string) => Promise<void>
  createFolderAt: (parentPath: string, name: string) => Promise<FileNode | null>
  renameNodeTo: (node: FileNode, newName: string) => Promise<FileNode | null>
  moveNodeTo: (node: FileNode, destDir: string) => Promise<FileNode | null>
  trashNode: (node: FileNode) => Promise<void>
  pushUndo: (action: UndoAction) => void
  undo: () => Promise<void>
}

let subscribed = false
let fsSubscribed = false
let syncSubscribed = false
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

function makeRootNode(project: Project): FileNode {
  return {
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
  previewNode: null,
  focusPath: null,
  searchQuery: '',
  searchResults: [],
  searchTruncated: false,
  searching: false,
  updateStatus: { state: 'idle' },
  toast: null,
  projectData: null,
  projectTab: 'canvas',
  undoStack: [],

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
    if (previousId && previousId !== id) {
      flushDataSave()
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
      previewNode: null,
      focusPath: null,
      searchQuery: '',
      searchResults: [],
      searchTruncated: false,
      searching: false,
      projectData: null,
      projectTab: 'canvas',
      undoStack: []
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
      previewNode: null,
      focusPath: null,
      searchQuery: '',
      searchResults: [],
      searching: false,
      projectData: null,
      projectTab: 'canvas',
      undoStack: []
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

  selectNode: (node) => {
    set({
      selectedPath: node.path,
      previewNode: node.isDirectory ? null : node
    })
  },

  previewFile: (node) => {
    if (node.isDirectory) return
    set({ selectedPath: node.path, previewNode: node })
  },

  closePreview: () => set({ previewNode: null }),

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
      if (get().currentProjectId === id) set({ projectData: data })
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

  setNodeMeta: (path, patch) => {
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta[path] ?? {}
    const nextMeta: NodeMeta = { ...previous, ...patch, updatedAt: Date.now() }
    if (!nextMeta.note) delete nextMeta.note
    if (!nextMeta.color) delete nextMeta.color
    if (!nextMeta.finalVersion) delete nextMeta.finalVersion

    get().updateProjectData((current) => ({
      ...current,
      nodeMeta: { ...current.nodeMeta, [path]: nextMeta }
    }))

    get().pushUndo({
      label: '修改节点信息',
      run: async () => {
        const now = get().projectData ?? emptyProjectData()
        const nodeMeta = { ...now.nodeMeta }
        if (Object.keys(previous).length === 0) delete nodeMeta[path]
        else nodeMeta[path] = previous
        get().updateProjectData((current) => ({ ...current, nodeMeta }))
      }
    })
  },

  markFinalVersion: (path, siblings) => {
    const data = get().projectData ?? emptyProjectData()
    const previous = data.nodeMeta
    const nodeMeta: ProjectData['nodeMeta'] = { ...previous }
    for (const sibling of siblings) {
      if (sibling === path) continue
      const meta = { ...(nodeMeta[sibling] ?? {}) }
      delete meta.finalVersion
      if (Object.keys(meta).length === 0) delete nodeMeta[sibling]
      else nodeMeta[sibling] = meta
    }
    nodeMeta[path] = { ...(nodeMeta[path] ?? {}), finalVersion: true, updatedAt: Date.now() }
    get().updateProjectData((current) => ({ ...current, nodeMeta }))
    get().pushUndo({
      label: '标记定稿版本',
      run: async () => {
        get().updateProjectData((current) => ({ ...current, nodeMeta: previous }))
      }
    })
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
        selectedPath: node.path
      }))
      await get().reloadDir(parentPath)
      schedulePersist()
      get().pushUndo({
        label: `新建文件夹 ${node.name}`,
        run: async () => {
          await api.trashNodes([node.path])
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
        run: async () => {
          await api.renameNode(newPath, node.name)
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
      const project = await api.updateProject(projectId, {
        expandedPaths: Object.keys(get().expandedDirs)
      })
      set((state) => ({
        projects: state.projects.map((item) => (item.id === projectId ? project : item))
      }))
      await get().openProject(projectId)
      get().pushUndo({
        label: `移动 ${node.name}`,
        run: async () => {
          await api.moveNode(updated.path, node.parentPath)
          await get().openProject(projectId)
        }
      })
      return updated
    } catch (error) {
      get().notify('error', `移动失败：${errorText(error)}`)
      return null
    }
  },

  trashNode: async (node) => {
    const projectId = get().currentProjectId
    if (!projectId) return
    try {
      await api.trashNodes([node.path])
      set((state) => ({
        selectedPath:
          state.selectedPath && isUnder(state.selectedPath, node.path) ? null : state.selectedPath,
        previewNode:
          state.previewNode && isUnder(state.previewNode.path, node.path)
            ? null
            : state.previewNode
      }))
      const data = get().projectData
      if (data) {
        const nodeMeta = Object.fromEntries(
          Object.entries(data.nodeMeta).filter(([key]) => !isUnder(key, node.path))
        )
        get().updateProjectData((current) => ({ ...current, nodeMeta }))
      }
      await get().reloadDir(dirName(node.path))
      get().notify('success', `已把「${node.name}」移到回收站`)
    } catch (error) {
      get().notify('error', `删除失败：${errorText(error)}`)
    }
  },

  pushUndo: (action) => {
    set((state) => ({ undoStack: [...state.undoStack.slice(-29), action] }))
  },

  undo: async () => {
    const stack = [...get().undoStack]
    const action = stack.pop()
    if (!action) return
    try {
      await action.run()
      set({ undoStack: stack })
      get().notify('success', `已撤销：${action.label}`)
    } catch (error) {
      get().notify('error', `撤销失败：${errorText(error)}`)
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
