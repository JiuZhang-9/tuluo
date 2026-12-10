import { create } from 'zustand'
import type { AppInfo, FileNode, Project, UpdateStatus } from '@shared/types'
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

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastMessage {
  id: number
  kind: ToastKind
  text: string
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

  bootstrap: () => Promise<void>
  refreshProjects: () => Promise<void>
  createProject: () => Promise<void>
  openProject: (id: string) => Promise<void>
  closeProject: () => void
  removeProject: (id: string) => Promise<void>
  setView: (view: ViewName) => void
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
}

let subscribed = false
let searchToken = 0
let persistTimer: ReturnType<typeof setTimeout> | null = null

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
      searching: false
    })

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
      searching: false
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
