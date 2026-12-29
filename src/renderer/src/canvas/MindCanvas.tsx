import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { errorText } from '../lib/format'
import { createPortal } from 'react-dom'
import {
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useOnViewportChange,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnNodeDrag,
  type OnNodesChange,
  type Viewport,
  type XYPosition
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Archive,
  ArrowUpRight,
  ChevronLeft,
  CircleDot,
  CircleHelp,
  Copy,
  ExternalLink,
  FolderOpen,
  Grid2x2,
  Info,
  Maximize2,
  Minus,
  Plus,
  Square,
  StickyNote
} from 'lucide-react'
import {
  DIR_FILTER_KINDS,
  DIR_FILTER_LABELS,
  MAP_PAGE_SIZE,
  resolveDirPageItems,
  useAppStore,
  type DirFilterKey
} from '../store'
import { useAppearance, type CanvasBackground, type CanvasDensity } from '../stores/appearance'
import type { CanvasNote, FileNode, ReferenceLink, TransferMode } from '@shared/types'
import { buildVersionMap } from '../lib/versions'
import { buildVersionStacks, type VersionStackView } from '../lib/versionStacks'
import { pageCount } from '../lib/pagination'
import { metaForNode } from '../lib/nodeMeta'
import { topLevelNodes } from '../lib/selection'
import { runCommand, useCommandHandler } from '../lib/keymap'
import { BatchBar } from './BatchBar'
import { CompressConfirmDialog } from './CompressConfirm'
import { CanvasContextMenu, VersionStackContextMenu } from './ContextMenu'
import { NodeDialogs, type NodeDialogState, type NodeDialogType } from './NodeDialogs'
import { NodeInfoModal } from './NodeInfoModal'
import { NODE_CREATE_ACTIONS } from './nodeCreateActions'
import { VersionStackDialog } from './VersionStackDialog'
import { NoteEditorDialog } from './NoteEditorDialog'
import { ShellContextManager } from './ShellContextManager'
import { ContextSubmenu, MenuSurface } from '../components/MenuSurface'
import {
  buildLayout,
  type FilterBarState,
  type LayoutNode,
  type PagerState
} from './layout'
import {
  CanvasNoteNode,
  DragTargetContext,
  EntryNode,
  FolderFilterNode,
  PagerNode,
  RootNode,
  VersionStackNode,
  type TuluoFlowNode,
  type TuluoNodeData
} from './nodes'
import { ConfirmDialog, PromptDialog } from '../components/Dialog'
import {
  SMOOTH_FIT_DURATION,
  SMOOTH_FOCUS_DURATION,
  SMOOTH_ZOOM_DURATION,
  motionMs,
  smoothViewportOptions
} from './viewport'
import {
  collectSelectableEntries,
  marqueeHitLayoutIds,
  mergeSelection,
  pathsForLayoutIds,
  rangeSelectionPaths,
  visibleSelectablePaths,
  type MarqueeRect,
  type ScreenTransform
} from './selection'
import { mergeDerivedNodes, offsetSiblingPositions, roundPosition } from './nodeState'

const nodeTypes = {
  tuluoRoot: RootNode,
  tuluoNode: EntryNode,
  versionStack: VersionStackNode,
  canvasNote: CanvasNoteNode,
  tuluoPager: PagerNode,
  tuluoFilter: FolderFilterNode
}

type KindFilter = 'all' | DirFilterKey

const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'doc', label: '文档' },
  { id: 'sheet', label: '表格' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音乐' },
  { id: 'app', label: '应用程序' }
]

function kindMatches(kind: FileNode['kind'], filter: KindFilter): boolean {
  if (filter === 'all') return true
  return DIR_FILTER_KINDS[filter].includes(kind)
}

const BRANCH_COLORS = [
  'var(--branch-1)',
  'var(--branch-2)',
  'var(--branch-3)',
  'var(--branch-4)',
  'var(--branch-5)'
]

function branchColorForIndex(index: number): string {
  return BRANCH_COLORS[index % BRANCH_COLORS.length]
}

type AutoFitPlan =
  | { kind: 'all' }
  | { kind: 'toggle'; expanded: string[]; collapsed: string[] }

interface CanvasViewportMemory {
  focusDir: string | null
  viewport?: Viewport
}

function canvasMemoryKey(projectId: string): string {
  return `tuluo.canvasMemory.${projectId}`
}

function readCanvasMemory(projectId: string | null): CanvasViewportMemory | null {
  if (!projectId) return null
  try {
    const raw = window.localStorage.getItem(canvasMemoryKey(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return null
    const value = parsed as Record<string, unknown>
    const focusDir = typeof value.focusDir === 'string' && value.focusDir ? value.focusDir : null
    const rawViewport = value.viewport as Record<string, unknown> | undefined
    let viewport: Viewport | undefined
    if (rawViewport && typeof rawViewport === 'object') {
      const { x, y, zoom } = rawViewport
      if (
        typeof x === 'number' &&
        Number.isFinite(x) &&
        typeof y === 'number' &&
        Number.isFinite(y) &&
        typeof zoom === 'number' &&
        Number.isFinite(zoom) &&
        zoom >= 0.05 &&
        zoom <= 4
      ) {
        viewport = { x, y, zoom }
      }
    }
    return { focusDir, ...(viewport ? { viewport } : {}) }
  } catch {
    return null
  }
}

function writeCanvasMemory(projectId: string, memory: CanvasViewportMemory): void {
  try {
    window.localStorage.setItem(canvasMemoryKey(projectId), JSON.stringify(memory))
  } catch {
    // ignore storage failures
  }
}

function compactDateTime(timestamp: number): string {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function summarizeChildren(children: FileNode[] | undefined): string | undefined {
  if (!children || children.length === 0) return undefined
  const folders = children.filter((child) => child.isDirectory).length
  const counts = new Map<string, number>()
  for (const child of children) {
    if (child.isDirectory) continue
    const label =
      child.kind === 'pdf'
        ? 'PDF'
        : child.kind === 'word'
          ? '文档'
          : child.kind === 'excel'
            ? '表格'
            : child.kind === 'ppt'
              ? '演示'
              : child.kind === 'image'
                ? '图片'
                : child.kind === 'cad'
                  ? '图纸'
                  : child.kind === 'video'
                    ? '视频'
                    : child.kind === 'archive'
                      ? '压缩包'
                      : '其他'
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  const parts: string[] = []
  if (folders > 0) parts.push(`文件夹 ${folders}`)
  for (const [label, count] of [...counts.entries()].slice(0, 3)) {
    parts.push(`${label} ${count}`)
  }
  return parts.length > 0 ? parts.join(' · ') : `${children.length} 项`
}

function referenceToNode(reference: ReferenceLink): FileNode {
  return {
    id: reference.targetPath,
    path: reference.targetPath,
    name: reference.name,
    parentPath: reference.dirPath,
    isDirectory: false,
    kind: reference.kind,
    ext: reference.ext,
    size: reference.size,
    mtimeMs: reference.mtimeMs
  }
}

function isUnderPath(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes('\\') ? '\\' : '/'
  return child.startsWith(`${parent}${separator}`)
}

const BG_MODES: Array<{
  id: CanvasBackground
  label: string
  hint: string
  Icon: typeof CircleDot
}> = [
  { id: 'dots', label: '点点', hint: '点点背景（圆点）', Icon: CircleDot },
  { id: 'blank', label: '纯空白', hint: '纯空白背景', Icon: Square },
  { id: 'grid', label: '格格纸', hint: '格格纸背景（横竖线条）', Icon: Grid2x2 }
]

function CanvasBackgroundControls(): React.JSX.Element {
  const canvasBg = useAppearance((s) => s.canvasBg)
  const canvasDensity = useAppearance((s) => s.canvasDensity)
  const setCanvasBg = useAppearance((s) => s.setCanvasBg)
  const setCanvasDensity = useAppearance((s) => s.setCanvasDensity)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const levels: Array<{ value: CanvasDensity; hint: string }> = [
    { value: 1, hint: '疏密 1 级（当前默认）' },
    { value: 2, hint: '疏密 2 级（间距 ×1.5）' },
    { value: 3, hint: '疏密 3 级（间距 ×2）' }
  ]
  const active = BG_MODES.find((mode) => mode.id === canvasBg) ?? BG_MODES[0]
  const ActiveIcon = active.Icon

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as globalThis.Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={rootRef} className="canvas-bg-controls nodrag nopan">
      <button
        type="button"
        className="canvas-bg-toggle"
        title={`画布背景：${active.label} · 疏密 ${canvasDensity} 级（点击设置）`}
        aria-label="画布背景设置"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ActiveIcon size={14.5} strokeWidth={1.9} />
        <span>{active.label}</span>
      </button>
      {open ? (
        <div className="canvas-bg-popover" role="dialog" aria-label="画布背景设置">
          <div className="canvas-bg-pop-row">
            <span className="canvas-bg-pop-label">背景</span>
            <div className="canvas-bg-modes" role="group" aria-label="背景模式">
              {BG_MODES.map(({ id, label, hint, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`canvas-bg-mode-btn ${canvasBg === id ? 'active' : ''}`}
                  title={hint}
                  aria-pressed={canvasBg === id}
                  onClick={() => setCanvasBg(id)}
                >
                  <Icon size={13.5} strokeWidth={1.9} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="canvas-bg-pop-row">
            <span className="canvas-bg-pop-label">疏密</span>
            <div className="canvas-bg-density" role="group" aria-label="背景疏密">
              {levels.map((level) => (
                <button
                  key={level.value}
                  type="button"
                  className={`canvas-bg-level ${canvasDensity === level.value ? 'active' : ''}`}
                  title={level.hint}
                  aria-pressed={canvasDensity === level.value}
                  disabled={canvasBg === 'blank'}
                  onClick={() => setCanvasDensity(level.value)}
                >
                  {level.value} 级
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function CanvasControls(): React.JSX.Element {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const [zoom, setZoom] = useState(1)

  useOnViewportChange({
    onChange: (viewport) => setZoom(viewport.zoom)
  })

  return (
    <div className="canvas-controls">
      <button
        className="icon-btn"
        title="缩小 (Ctrl+-)"
        onClick={() => void zoomOut(smoothViewportOptions(SMOOTH_ZOOM_DURATION))}
      >
        <Minus size={14} />
      </button>
      <span className="canvas-zoom-label">{Math.round(zoom * 100)}%</span>
      <button
        className="icon-btn"
        title="放大 (Ctrl+=)"
        onClick={() => void zoomIn(smoothViewportOptions(SMOOTH_ZOOM_DURATION))}
      >
        <Plus size={14} />
      </button>
      <div className="mx-0.5 h-4 w-px bg-white/10" />
      <button className="icon-btn" title="快捷键与操作帮助 (F1)" onClick={() => runCommand('global.help')}>
        <CircleHelp size={13.5} />
      </button>
      <button
        className="icon-btn"
        title="适应画布 (Shift+1)"
        onClick={() => void fitView({ padding: 0.2, ...smoothViewportOptions(260) })}
      >
        <Maximize2 size={13.5} />
      </button>
    </div>
  )
}

function CanvasInner(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const loadingDirs = useAppStore((s) => s.loadingDirs)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const selectionAnchor = useAppStore((s) => s.selectionAnchor)
  const projectLoading = useAppStore((s) => s.projectLoading)
  const canvasAutoFocus = useAppStore((s) => s.canvasAutoFocus)
  const canvasRestoreViewport = useAppStore((s) => s.canvasRestoreViewport)
  const projectTab = useAppStore((s) => s.projectTab)
  const canvasView = useAppearance((s) => s.canvasView)
  const canvasVisible = projectTab === 'canvas' && canvasView === 'map'
  const focusPath = useAppStore((s) => s.focusPath)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const searchResults = useAppStore((s) => s.searchResults)
  const focusDir = useAppStore((s) => s.focusDir)
  const setFocusDir = useAppStore((s) => s.setFocusDir)
  const focusUp = useAppStore((s) => s.focusUp)
  const projectData = useAppStore((s) => s.projectData)
  const dirPaging = useAppStore((s) => s.dirPaging)
  const dirPages = useAppStore((s) => s.dirPages)
  const dirPageCache = useAppStore((s) => s.dirPageCache)
  const dirPageLoading = useAppStore((s) => s.dirPageLoading)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirFilters = useAppStore((s) => s.dirFilters)
  const setDirPage = useAppStore((s) => s.setDirPage)
  const setDirFilter = useAppStore((s) => s.setDirFilter)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectNode = useAppStore((s) => s.selectNode)
  const setSelection = useAppStore((s) => s.setSelection)
  const previewFile = useAppStore((s) => s.previewFile)
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const duplicateNode = useAppStore((s) => s.duplicateNode)
  const compressNodes = useAppStore((s) => s.compressNodes)
  const selectCurrentLevel = useAppStore((s) => s.selectCurrentLevel)
  const selectAllVisible = useAppStore((s) => s.selectAllVisible)
  const createFolderAt = useAppStore((s) => s.createFolderAt)
  const collapseAll = useAppStore((s) => s.collapseAll)
  const addReference = useAppStore((s) => s.addReference)
  const removeReference = useAppStore((s) => s.removeReference)
  const selectionExtraNodes = useAppStore((s) => s.selectionExtraNodes)
  const importExternalPaths = useAppStore((s) => s.importExternalPaths)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const moveNodesTo = useAppStore((s) => s.moveNodesTo)
  const addNote = useAppStore((s) => s.addNote)
  const updateNote = useAppStore((s) => s.updateNote)
  const removeNote = useAppStore((s) => s.removeNote)
  const createItemAt = useAppStore((s) => s.createItemAt)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const refreshProject = useAppStore((s) => s.refreshProject)
  const clearFocus = useAppStore((s) => s.clearFocus)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const notify = useAppStore((s) => s.notify)
  const {
    setCenter,
    fitView,
    screenToFlowPosition,
    getViewport,
    setViewport,
    zoomIn,
    zoomOut,
    zoomTo
  } = useReactFlow()
  const [menu, setMenu] = useState<{ node: FileNode; x: number; y: number } | null>(null)
  const [referenceMenu, setReferenceMenu] = useState<{
    reference: ReferenceLink
    x: number
    y: number
  } | null>(null)
  const [noteEditing, setNoteEditing] = useState<CanvasNote | null>(null)
  const [compressConfirm, setCompressConfirm] = useState<FileNode[] | null>(null)
  const [shellManagerNode, setShellManagerNode] = useState<FileNode | null>(null)
  const [notePlacing, setNotePlacing] = useState(false)
  const [notePointer, setNotePointer] = useState<{ x: number; y: number } | null>(null)
  const newNoteIdRef = useRef<string | null>(null)
  const notePlacementClickGuardRef = useRef(false)
  const [canvasMenu, setCanvasMenu] = useState<{ x: number; y: number } | null>(null)
  const [batchMenu, setBatchMenu] = useState<{ x: number; y: number } | null>(null)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  const [dragSourceNode, setDragSourceNode] = useState<FileNode | null>(null)
  const [stackView, setStackView] = useState<VersionStackView | null>(null)
  const [stackMenu, setStackMenu] = useState<{
    stack: VersionStackView
    x: number
    y: number
  } | null>(null)
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [referenceStatus, setReferenceStatus] = useState<
    Record<string, { exists: boolean; mtimeMs: number }>
  >({})
  const [filterSlot, setFilterSlot] = useState<HTMLElement | null>(null)
  const [nodeDialog, setNodeDialog] = useState<NodeDialogState | null>(null)
  const [addMenu, setAddMenu] = useState<{ node: FileNode; x: number; y: number } | null>(null)
  const [infoNode, setInfoNode] = useState<FileNode | null>(null)
  const [moveConfirm, setMoveConfirm] = useState<{
    items: FileNode[]
    destDir: string
    destName: string
  } | null>(null)
  const [dragTargetPath, setDragTargetPath] = useState<string | null>(null)
  const [externalDrop, setExternalDrop] = useState<{
    targetPath: string
    highlightPath: string | null
    name: string
    hint: string
  } | null>(null)
  const [dragEpoch, setDragEpoch] = useState(0)
  const [draggingNode, setDraggingNode] = useState(false)
  const [altHeld, setAltHeld] = useState(false)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const flowHostRef = useRef<HTMLDivElement>(null)
  const spaceHeld = useRef(false)
  const dragSessionRef = useRef<{
    id: string
    startPrimary: XYPosition
    siblings: Map<string, XYPosition>
    isNote: boolean
  } | null>(null)
  const draggingIdsRef = useRef<Set<string>>(new Set())
  const livePositionsRef = useRef<Map<string, XYPosition>>(new Map())
  const pageFetchAttemptsRef = useRef<Set<string>>(new Set())
  const externalDragCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    setFilterSlot(document.getElementById('canvas-filter-slot'))
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code === 'Space') spaceHeld.current = true
      if (event.key === 'Alt') setAltHeld(true)
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Space') spaceHeld.current = false
      if (event.key === 'Alt') setAltHeld(false)
    }
    const onBlur = (): void => {
      spaceHeld.current = false
      setAltHeld(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // The map renders one page (10 items) per expanded directory. Page 0 comes
  // from the initial scan already in childrenByDir; later pages are fetched
  // on demand into dirPageCache. Pinned nodes (search jump, just-created or
  // just-moved items) are merged in so they never disappear behind a page.
  const mapChildrenByDir = useMemo(() => {
    const result: Record<string, FileNode[]> = {}
    const source = { childrenByDir, dirPages, dirPageCache, dirFilters, pinnedByDir }
    const dirs = new Set([...Object.keys(childrenByDir), ...Object.keys(pinnedByDir)])
    for (const dir of dirs) result[dir] = resolveDirPageItems(dir, source, MAP_PAGE_SIZE)
    return result
  }, [childrenByDir, dirPages, dirFilters, dirPageCache, pinnedByDir])

  // After a reload/rename/refresh invalidates a cached page, or after switching
  // a folder's type filter, fetch the needed page again.
  useEffect(() => {
    if (!rootNode) return
    const dirs = new Set<string>([rootNode.path, ...Object.keys(expandedDirs)])
    for (const dir of dirs) {
      const filter = dirFilters[dir]
      const page = dirPages[dir] ?? 0
      const cache = dirPageCache[dir]
      const cacheMatches =
        cache !== undefined &&
        cache.page === page &&
        (cache.filter ?? null) === (filter?.key ?? null)
      if (cacheMatches) continue
      if (!filter && page === 0) continue
      if (!filter && !dirPaging[dir]) continue
      if (dirPageLoading[dir]) continue
      const attemptKey = `${dir}|${page}|${filter?.key ?? ''}`
      if (pageFetchAttemptsRef.current.has(attemptKey)) continue
      pageFetchAttemptsRef.current.add(attemptKey)
      void setDirPage(dir, page).then((ok) => {
        if (ok) pageFetchAttemptsRef.current.delete(attemptKey)
      })
    }
  }, [
    rootNode,
    dirPages,
    expandedDirs,
    dirPaging,
    dirPageCache,
    dirFilters,
    dirPageLoading,
    setDirPage
  ])

  const nodeMeta = useMemo(() => projectData?.nodeMeta ?? {}, [projectData?.nodeMeta])
  const versionMap = useMemo(
    () => buildVersionMap(mapChildrenByDir, nodeMeta),
    [mapChildrenByDir, nodeMeta]
  )

  const versionStacks = useMemo(
    () => buildVersionStacks(mapChildrenByDir, versionMap, nodeMeta),
    [mapChildrenByDir, versionMap, nodeMeta]
  )

  const stackedChildren = versionStacks.childrenByDir

  const referenceEntries = useMemo(() => {
    const map = new Map<
      string,
      { reference: ReferenceLink; node: FileNode; targetNode: FileNode }
    >()
    for (const reference of projectData?.references ?? []) {
      const targetNode: FileNode = {
        id: reference.targetPath,
        path: reference.targetPath,
        name: reference.name,
        parentPath: reference.dirPath,
        isDirectory: false,
        kind: reference.kind,
        ext: reference.ext,
        size: reference.size,
        mtimeMs: reference.mtimeMs
      }
      const path = `ref:${reference.id}`
      map.set(path, {
        reference,
        targetNode,
        node: { ...targetNode, id: path, path }
      })
    }
    return map
  }, [projectData?.references])

  const referenceCountByDir = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of referenceEntries.values()) {
      const dir = entry.reference.dirPath
      counts.set(dir, (counts.get(dir) ?? 0) + 1)
    }
    return counts
  }, [referenceEntries])

  const childrenWithRefs = useMemo(() => {
    if (referenceEntries.size === 0) return stackedChildren
    const result: Record<string, FileNode[]> = {}
    for (const [dir, list] of Object.entries(stackedChildren)) {
      result[dir] = [...list]
    }
    for (const entry of referenceEntries.values()) {
      const list = result[entry.node.parentPath]
      if (list) list.push(entry.node)
    }
    return result
  }, [stackedChildren, referenceEntries])

  useEffect(() => {
    const paths = [...new Set((projectData?.references ?? []).map((item) => item.targetPath))]
    if (paths.length === 0) {
      setReferenceStatus({})
      return
    }
    let cancelled = false
    void window.tuluo
      .statFiles(paths)
      .then((status) => {
        if (!cancelled) setReferenceStatus(status)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [projectData?.references])

  const searchPaths = useMemo(
    () => new Set(searchResults.map((result) => result.path)),
    [searchResults]
  )

  const handleQuickAction = useCallback(
    (action: 'menu' | 'preview' | 'new-folder', node: FileNode, event: React.MouseEvent) => {
      if (action === 'preview') {
        previewFile(node)
        return
      }
      if (action === 'new-folder') {
        setNewFolderParent(node.path)
        setNewFolderOpen(true)
        return
      }
      const reference = [...referenceEntries.values()].find(
        (entry) => entry.reference.targetPath === node.path
      )
      if (reference) {
        setReferenceMenu({
          reference: reference.reference,
          x: event.clientX,
          y: event.clientY
        })
        return
      }
      setMenu({ node, x: event.clientX, y: event.clientY })
    },
    [previewFile, referenceEntries]
  )

  const handleOpenAddMenu = useCallback((node: FileNode, x: number, y: number) => {
    setAddMenu({ node, x, y })
  }, [])

  const filteredChildren = useMemo(() => {
    const hasActiveDirFilter = Object.keys(dirFilters).length > 0
    if (kindFilter === 'all' && !hasActiveDirFilter) return childrenWithRefs
    const match = (node: FileNode, dirPath: string): boolean => {
      const dirFilter = dirFilters[dirPath]
      if (node.isDirectory && !node.path.startsWith('stack:')) {
        return dirFilter === undefined
      }
      const stack = versionStacks.stackById.get(node.path)
      if (dirFilter) {
        const kinds = DIR_FILTER_KINDS[dirFilter.key]
        if (stack) {
          return (
            stack.members.some((member) => kinds.includes(member.node.kind)) &&
            (kindFilter === 'all' ||
              stack.members.some((member) => kindMatches(member.node.kind, kindFilter)))
          )
        }
        return kinds.includes(node.kind) && kindMatches(node.kind, kindFilter)
      }
      if (stack) {
        return stack.members.some((member) => kindMatches(member.node.kind, kindFilter))
      }
      return kindMatches(node.kind, kindFilter)
    }
    const result: Record<string, FileNode[]> = {}
    for (const [dir, list] of Object.entries(childrenWithRefs)) {
      result[dir] = list.filter((node) => match(node, dir))
    }
    return result
  }, [childrenWithRefs, kindFilter, dirFilters, versionStacks.stackById])

  const deliveredMtimes = useMemo(() => {
    const map = new Map<string, number>()
    for (const delivery of projectData?.deliveries ?? []) {
      for (const file of delivery.files) {
        const previous = map.get(file.path)
        if (previous === undefined || file.mtimeMs > previous) map.set(file.path, file.mtimeMs)
      }
    }
    return map
  }, [projectData])

  const albumDirs = useMemo(() => {
    const result = new Set<string>()
    for (const [dir, list] of Object.entries(mapChildrenByDir)) {
      if (list.length < 4) continue
      const images = list.filter((node) => node.kind === 'image').length
      if (images / list.length >= 0.6) result.add(dir)
    }
    return result
  }, [mapChildrenByDir])

  const pagerStates = useMemo<Record<string, PagerState>>(() => {
    const map: Record<string, PagerState> = {}
    const dirs = new Set([
      ...Object.keys(dirPaging),
      ...Object.keys(dirFilters)
    ])
    if (rootNode) dirs.add(rootNode.path)
    for (const dir of dirs) {
      const filter = dirFilters[dir]
      const total = filter ? filter.total : dirPaging[dir]?.total
      if (total === undefined) continue
      const totalPages = pageCount(total)
      if (totalPages <= 1) continue
      map[dir] = {
        page: Math.min(Math.max(0, dirPages[dir] ?? 0), totalPages - 1),
        totalPages,
        total,
        loading: Boolean(dirPageLoading[dir])
      }
    }
    return map
  }, [dirPaging, dirFilters, dirPages, dirPageLoading, rootNode])

  const filterBarStates = useMemo<Record<string, FilterBarState>>(() => {
    const map: Record<string, FilterBarState> = {}
    for (const [dir, paging] of Object.entries(dirPaging)) {
      const filter = dirFilters[dir]
      // Same threshold as the paginator: only folders with more than one
      // page (over 10 items) need a type filter bar. Once a filter is active
      // keep the bar reachable so it can always be cleared.
      if (!filter && paging.total <= MAP_PAGE_SIZE) continue
      map[dir] = {
        key: filter?.key ?? null,
        total: filter?.total ?? null,
        loading: Boolean(dirPageLoading[dir])
      }
    }
    for (const [dir, filter] of Object.entries(dirFilters)) {
      if (map[dir]) continue
      map[dir] = {
        key: filter.key,
        total: filter.total,
        loading: Boolean(dirPageLoading[dir])
      }
    }
    return map
  }, [dirPaging, dirFilters, dirPageLoading])

  const displayedChildren = filteredChildren

  const fullLayout = useMemo(
    () =>
      rootNode
        ? buildLayout(
            rootNode,
            displayedChildren,
            expandedDirs,
            loadingDirs,
            false,
            pagerStates,
            filterBarStates
          )
        : null,
    [rootNode, displayedChildren, expandedDirs, loadingDirs, pagerStates, filterBarStates]
  )

  const focusRoot = useMemo(() => {
    if (!rootNode) return null
    if (!focusDir) return rootNode
    return fullLayout?.byPath.get(focusDir)?.node ?? null
  }, [rootNode, focusDir, fullLayout])

  const layout = useMemo(
    () =>
      focusRoot
        ? buildLayout(
            focusRoot,
            displayedChildren,
            expandedDirs,
            loadingDirs,
            Boolean(focusDir),
            pagerStates,
            filterBarStates
          )
        : null,
    [
      focusRoot,
      focusDir,
      displayedChildren,
      expandedDirs,
      loadingDirs,
      pagerStates,
      filterBarStates
    ]
  )

  const requestCompress = useCallback((nodes: FileNode[]) => {
    if (nodes.length > 0) setCompressConfirm(nodes)
  }, [])

  const startNotePlacement = useCallback(() => {
    setMenu(null)
    setCanvasMenu(null)
    setAddMenu(null)
    setBatchMenu(null)
    setStackMenu(null)
    setNotePointer(null)
    setNotePlacing(true)
  }, [])

  const cancelNotePlacement = useCallback(() => {
    setNotePlacing(false)
    setNotePointer(null)
  }, [])

  const placeNoteAt = useCallback(
    (clientX: number, clientY: number): void => {
      const position = screenToFlowPosition({ x: clientX, y: clientY })
      const note = addNote({
        text: '',
        color: '#f0b86e',
        x: Math.round(position.x - 110),
        y: Math.round(position.y - 38),
        nodePath: focusDir ?? rootNode?.path
      })
      setNotePlacing(false)
      setNotePointer(null)
      window.setTimeout(() => {
        notePlacementClickGuardRef.current = false
      }, 600)
      if (!note) return
      newNoteIdRef.current = note.id
      setNoteEditing(note)
    },
    [addNote, screenToFlowPosition, focusDir, rootNode?.path]
  )

  const handleCreateAction = useCallback(
    async (action: (typeof NODE_CREATE_ACTIONS)[number]) => {
      const current = addMenu
      if (!current) return
      setAddMenu(null)
      const source = current.node
      if (action.kind === 'note') {
        startNotePlacement()
        return
      }
      const targetDir = source.isDirectory ? source.path : source.parentPath
      if (!targetDir) return
      await createItemAt(targetDir, action.kind)
    },
    [addMenu, createItemAt, startNotePlacement]
  )

  useEffect(() => {
    if (!notePlacing) return
    const previousCursor = document.body.style.cursor
    document.body.style.cursor = 'crosshair'
    const onPointerMove = (event: PointerEvent): void => {
      setNotePointer({ x: event.clientX, y: event.clientY })
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (event.button === 2) {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        cancelNotePlacement()
        return
      }
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      const host = flowHostRef.current
      if (host) {
        const rect = host.getBoundingClientRect()
        const inside =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        if (!inside) {
          cancelNotePlacement()
          return
        }
      }
      notePlacementClickGuardRef.current = true
      placeNoteAt(event.clientX, event.clientY)
    }
    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      cancelNotePlacement()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      cancelNotePlacement()
    }
    window.addEventListener('pointermove', onPointerMove, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('contextmenu', onContextMenu, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.body.style.cursor = previousCursor
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('contextmenu', onContextMenu, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [notePlacing, cancelNotePlacement, placeNoteAt])

  const overview = useMemo(() => {
    if (!rootNode) {
      return { folders: 0, files: 0, total: undefined, shown: 0, page: 0, totalPages: 1 }
    }
    const children = mapChildrenByDir[rootNode.path] ?? []
    const paging = dirPaging[rootNode.path]
    const activeFilter = dirFilters[rootNode.path]
    const total = activeFilter ? activeFilter.total : paging?.total
    const totalPages = total !== undefined ? pageCount(total) : 1
    return {
      folders: children.filter((child) => child.isDirectory).length,
      files: children.filter((child) => !child.isDirectory).length,
      total,
      shown: children.length,
      page: Math.min(Math.max(0, dirPages[rootNode.path] ?? 0), Math.max(0, totalPages - 1)),
      totalPages
    }
  }, [rootNode, mapChildrenByDir, dirPaging, dirFilters, dirPages])

  const baseLayoutPath = focusRoot?.path ?? rootNode?.path ?? ''
  const selectableEntries = useMemo(() => {
    if (!layout) return []
    return collectSelectableEntries(
      layout,
      baseLayoutPath,
      (layoutId) => {
        const entry = referenceEntries.get(layoutId)
        return entry
          ? { targetPath: entry.reference.targetPath, targetNode: entry.targetNode }
          : undefined
      },
      (layoutId) => {
        const stack = versionStacks.stackById.get(layoutId)
        return stack ? { path: stack.representative.path, node: stack.representative } : undefined
      }
    )
  }, [layout, baseLayoutPath, referenceEntries, versionStacks.stackById])

  useEffect(() => {
    if (focusDir && rootNode && fullLayout && !fullLayout.byPath.has(focusDir)) {
      setFocusDir(null)
    }
  }, [focusDir, rootNode, fullLayout, setFocusDir])

  const breadcrumbs = useMemo(() => {
    if (!focusDir || !rootNode) return []
    const separator = rootNode.path.includes('\\') ? '\\' : '/'
    const relative = focusDir.slice(rootNode.path.length).split(/[\\/]/).filter(Boolean)
    const result: Array<{ name: string; path: string }> = []
    let current = rootNode.path
    for (const part of relative) {
      current = `${current}${separator}${part}`
      result.push({ name: part, path: current })
    }
    return result
  }, [focusDir, rootNode])

  const selectedChain = useMemo(() => {
    const chain = new Set<string>()
    if (!layout || !selectedPath) return chain
    let current: string | undefined =
      versionStacks.stackByMember.get(selectedPath) ?? selectedPath
    while (current) {
      chain.add(current)
      const currentNode: FileNode | undefined = layout.byPath.get(current)?.node
      current = currentNode?.parentPath || undefined
    }
    return chain
  }, [layout, selectedPath, versionStacks.stackByMember])

  const branchColorMap = useMemo(() => {
    const map = new Map<string, string>()
    if (!layout || !rootNode || !focusRoot) return map
    const basePath = focusRoot.path
    const separator = basePath.includes('\\') ? '\\' : '/'
    const topChildren = childrenByDir[basePath] ?? []
    const indexByPath = new Map<string, number>()
    topChildren.forEach((child, index) => indexByPath.set(child.path, index))
    for (const item of layout.nodes) {
      if (item.node.path === basePath) {
        map.set(item.node.path, 'var(--accent-2)')
        continue
      }
      const stack = versionStacks.stackById.get(item.node.path)
      const reference = referenceEntries.get(item.node.path)
      let anchorPath = item.node.path
      if (stack) {
        anchorPath = stack.members[0].node.path
      } else if (reference) {
        anchorPath =
          reference.reference.dirPath === basePath
            ? reference.reference.targetPath
            : `${reference.reference.dirPath}${separator}ref`
      }
      const first = anchorPath.slice(basePath.length + 1).split(/[\\/]/)[0]
      const firstPath = `${basePath}${separator}${first}`
      map.set(item.node.path, branchColorForIndex(indexByPath.get(firstPath) ?? 0))
    }
    return map
  }, [layout, rootNode, focusRoot, childrenByDir, versionStacks.stackById, referenceEntries])

  const openStackDialog = useCallback((view: VersionStackView) => {
    setStackMenu(null)
    setStackView(view)
  }, [])

  const flowNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || !rootNode) return []
    const basePath = focusRoot?.path ?? rootNode.path
    return layout.nodes.map((item) => {
      const stack = versionStacks.stackById.get(item.node.path)
      const reference = referenceEntries.get(item.node.path)
      const realNode = stack?.representative ?? reference?.targetNode ?? item.node
      const version = versionMap.get(item.node.path)
      const isProjectRoot = item.node.path === rootNode.path && !focusDir
      const branchColor = branchColorMap.get(item.node.path) ?? 'var(--accent-2)'
      const selected = stack
        ? stack.members.some((member) => selectedPaths.includes(member.node.path))
        : reference
          ? selectedPaths.includes(reference.reference.targetPath)
          : selectedPaths.includes(item.node.path)
      const referenceMissing = reference
        ? referenceStatus[reference.reference.targetPath]?.exists === false
        : false
      const pagingInfo = item.node.isDirectory ? dirPaging[item.node.path] : undefined
      const activeFilter = item.node.isDirectory ? dirFilters[item.node.path] : undefined
      const folderTotal = activeFilter ? activeFilter.total : pagingInfo?.total
      const totalPages = folderTotal !== undefined ? pageCount(folderTotal) : 1
      const page = Math.min(Math.max(0, dirPages[item.node.path] ?? 0), Math.max(0, totalPages - 1))
      const rawChildCount = item.node.isDirectory
        ? activeFilter
          ? activeFilter.total
          : (pagingInfo?.total ?? childrenByDir[item.node.path]?.length ?? item.childCount)
        : item.childCount
      const referenceCount = referenceCountByDir.get(item.node.path) ?? 0
      const data: TuluoNodeData = {
        node: realNode,
        expanded: stack || reference ? false : item.expanded,
        loading: stack || reference ? false : item.loading,
        childCount:
          stack || reference
            ? null
            : rawChildCount === null || rawChildCount === undefined
              ? (referenceCount > 0 ? referenceCount : null)
              : rawChildCount + referenceCount,
        selected,
        meta: metaForNode(nodeMeta, realNode),
        versionLabel: stack || reference ? undefined : version?.label,
        versionCount: stack || reference ? undefined : version?.count,
        isFinal: stack || reference ? undefined : version?.isFinal,
        album: !stack && !reference && item.node.isDirectory && albumDirs.has(item.node.path),
        changedSinceDelivery:
          !stack &&
          !reference &&
          !item.node.isDirectory &&
          (deliveredMtimes.get(item.node.path) ?? 0) > 0 &&
          item.node.mtimeMs > (deliveredMtimes.get(item.node.path) ?? 0) + 500,
        overview: isProjectRoot ? overview : undefined,
        branchColor,
        dateLabel: compactDateTime(
          referenceStatus[reference?.reference.targetPath ?? '']?.mtimeMs || realNode.mtimeMs
        ),
        showTypeTab: selected && selectedPaths.length === 1 && !stack && !reference,
        isFocusRoot: Boolean(focusDir) && item.node.path === basePath,
        stack,
        reference: reference?.reference,
        missingReference: referenceMissing,
        summary: item.node.isDirectory
          ? activeFilter
            ? totalPages > 1
              ? `筛选${DIR_FILTER_LABELS[activeFilter.key]} · 共 ${activeFilter.total} 个 · 第 ${page + 1}/${totalPages} 页`
              : `筛选${DIR_FILTER_LABELS[activeFilter.key]} · ${activeFilter.total} 个`
            : pagingInfo && totalPages > 1
              ? `共 ${pagingInfo.total} 项 · 第 ${page + 1}/${totalPages} 页`
              : summarizeChildren(childrenByDir[item.node.path])
          : undefined,
        searchMatch:
          searchPaths.has(item.node.path) ||
          Boolean(reference && searchPaths.has(reference.reference.targetPath)) ||
          Boolean(stack && stack.members.some((member) => searchPaths.has(member.node.path))),
        filtered: Boolean(activeFilter),
        manageStack: stack ? openStackDialog : undefined,
        quickAction: stack ? undefined : handleQuickAction,
        openAddMenu: stack || reference ? undefined : handleOpenAddMenu
      }
      return {
        id: item.node.path,
        type: isProjectRoot ? 'tuluoRoot' : stack ? 'versionStack' : 'tuluoNode',
        position: { x: item.x, y: item.y },
        data,
        width: item.width,
        height: item.height,
        style: { width: item.width, height: item.height },
        draggable: item.node.path !== basePath && !stack && !reference,
        selectable: false,
        connectable: false,
        deletable: false,
        zIndex: 1
      }
    })
  }, [
    layout,
    rootNode,
    focusRoot,
    focusDir,
    selectedPaths,
    overview,
    nodeMeta,
    versionMap,
    versionStacks.stackById,
    referenceEntries,
    referenceCountByDir,
    referenceStatus,
    childrenByDir,
    dirPaging,
    dirFilters,
    dirPages,
    kindFilter,
    albumDirs,
    deliveredMtimes,
    dragEpoch,
    branchColorMap,
    searchPaths,
    handleQuickAction,
    handleOpenAddMenu,
    openStackDialog
  ])

  const noteFlowNodes = useMemo<TuluoFlowNode[]>(() => {
    const levelPath = focusDir ?? rootNode?.path ?? ''
    return (projectData?.notes ?? [])
      .filter((note) => (note.nodePath ?? rootNode?.path ?? '') === levelPath)
      .map((note) => {
      const placeholder: FileNode = {
        id: `note:${note.id}`,
        path: `note:${note.id}`,
        name: '便签',
        parentPath: '',
        isDirectory: false,
        kind: 'text',
        ext: '',
        size: 0,
        mtimeMs: note.updatedAt
      }
      return {
        id: `note:${note.id}`,
        type: 'canvasNote',
        position: { x: note.x, y: note.y },
        data: {
          node: placeholder,
          note,
          expanded: false,
          loading: false,
          childCount: null,
          selected: false
        },
        width: 220,
        style: { width: 220 },
        draggable: true,
        selectable: false,
        connectable: false,
        deletable: false,
        zIndex: 3
      }
    })
  }, [projectData?.notes, focusDir, rootNode?.path])

  const handleGoPage = useCallback(
    (dirPath: string, page: number) => {
      void setDirPage(dirPath, page)
    },
    [setDirPage]
  )

  const pagerNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || layout.pagers.length === 0) return []
    return layout.pagers.map((pager) => {
      const id = `pager:${pager.dirPath}`
      const placeholder: FileNode = {
        id,
        path: id,
        name: '分页',
        parentPath: pager.dirPath,
        isDirectory: false,
        kind: 'text',
        ext: '',
        size: 0,
        mtimeMs: 0
      }
      return {
        id,
        type: 'tuluoPager',
        position: { x: pager.x, y: pager.y },
        data: {
          node: placeholder,
          expanded: false,
          loading: pager.loading,
          childCount: null,
          selected: false,
          pager: {
            dirPath: pager.dirPath,
            page: pager.page,
            totalPages: pager.totalPages,
            total: pager.total,
            pageSize: MAP_PAGE_SIZE,
            loading: pager.loading,
            onGoPage: handleGoPage
          }
        },
        width: pager.width,
        height: pager.height,
        style: { width: pager.width, height: pager.height },
        draggable: false,
        selectable: false,
        connectable: false,
        deletable: false,
        focusable: false,
        zIndex: 2
      }
    })
  }, [layout, handleGoPage])

  const handleFilterSelect = useCallback(
    (dirPath: string, key: DirFilterKey | 'all') => {
      void setDirFilter(dirPath, key)
    },
    [setDirFilter]
  )

  const filterFlowNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || layout.filters.length === 0) return []
    return layout.filters.map((bar) => {
      const id = `filter:${bar.dirPath}`
      const placeholder: FileNode = {
        id,
        path: id,
        name: '筛选',
        parentPath: bar.dirPath,
        isDirectory: false,
        kind: 'text',
        ext: '',
        size: 0,
        mtimeMs: 0
      }
      return {
        id,
        type: 'tuluoFilter',
        position: { x: bar.x, y: bar.y },
        data: {
          node: placeholder,
          expanded: false,
          loading: bar.loading,
          childCount: null,
          selected: false,
          filterBar: {
            dirPath: bar.dirPath,
            active: bar.active as DirFilterKey | null,
            loading: bar.loading,
            total: bar.total,
            onSelect: handleFilterSelect
          }
        },
        width: bar.width,
        height: bar.height,
        style: { width: bar.width, height: bar.height },
        draggable: false,
        selectable: false,
        connectable: false,
        deletable: false,
        focusable: false,
        zIndex: 2
      }
    })
  }, [layout, handleFilterSelect])

  const allFlowNodes = useMemo(
    () => [...flowNodes, ...pagerNodes, ...filterFlowNodes, ...noteFlowNodes],
    [flowNodes, pagerNodes, filterFlowNodes, noteFlowNodes]
  )

  const [renderedNodes, setRenderedNodes] = useState<TuluoFlowNode[]>(allFlowNodes)
  const lastDerivedNodesRef = useRef(allFlowNodes)
  useLayoutEffect(() => {
    if (lastDerivedNodesRef.current === allFlowNodes) return
    lastDerivedNodesRef.current = allFlowNodes
    setRenderedNodes((previous) =>
      mergeDerivedNodes(previous, allFlowNodes, draggingIdsRef.current, livePositionsRef.current)
    )
  }, [allFlowNodes])

  const onNodesChange: OnNodesChange<TuluoFlowNode> = useCallback((changes) => {
    for (const change of changes) {
      if (change.type === 'position' && change.position) {
        livePositionsRef.current.set(change.id, change.position)
      }
    }
    setRenderedNodes((previous) => changes.applyTo(previous))
  }, [])

  const nodesInitialized = useNodesInitialized()
  const fitNowRef = useRef<() => Promise<unknown>>(() => Promise.resolve())
  fitNowRef.current = () => {
    if (!layout || !rootNode) return Promise.resolve()
    const plan = autoFitPlanRef.current
    if (plan.kind === 'toggle') {
      const ids = new Set<string>()
      // 展开：聚焦被展开的节点以及它展开出来的可见节点（整棵可见子树）。
      for (const dirPath of plan.expanded) {
        const dirItem = layout.byPath.get(dirPath)
        if (dirItem) ids.add(dirItem.node.path)
        for (const item of layout.nodes) {
          if (item.node.path === dirPath || isUnderPath(item.node.path, dirPath)) {
            ids.add(item.node.path)
          }
        }
      }
      // 收起：聚焦收起后仍可见的同层节点（收起节点本身及其同级节点）。
      for (const dirPath of plan.collapsed) {
        const dirItem = layout.byPath.get(dirPath)
        if (!dirItem) continue
        ids.add(dirItem.node.path)
        for (const item of layout.nodes) {
          if (item.node.parentPath === dirItem.node.parentPath) ids.add(item.node.path)
        }
      }
      if (ids.size > 0) {
        return fitView({
          nodes: [...ids].map((id) => ({ id })),
          padding: 0.32,
          maxZoom: 1,
          ...smoothViewportOptions(SMOOTH_FOCUS_DURATION)
        })
      }
    }
    return fitView({ padding: 0.22, ...smoothViewportOptions(SMOOTH_FIT_DURATION) })
  }
  const autoFitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoFitPendingRef = useRef(false)
  const autoFitPlanRef = useRef<AutoFitPlan>({ kind: 'all' })
  const loadingDirsRef = useRef(loadingDirs)
  loadingDirsRef.current = loadingDirs
  const initialFitDoneRef = useRef(false)
  const prevExpandedDirsRef = useRef(expandedDirs)
  const prevFocusDirRef = useRef(focusDir)
  const projectIdRef = useRef(currentProjectId)
  projectIdRef.current = currentProjectId
  const focusDirRef = useRef(focusDir)
  focusDirRef.current = focusDir
  const memoryRef = useRef<CanvasViewportMemory | null>(null)
  if (memoryRef.current === null) {
    memoryRef.current = readCanvasMemory(currentProjectId) ?? { focusDir: null }
  }
  const latestViewportRef = useRef<Viewport | null>(null)
  const initialScopeCheckedRef = useRef(false)
  const skipNextFocusFitRef = useRef(false)
  const viewportReadyRef = useRef(false)
  const restoringViewportRef = useRef(false)
  const restoreEnabledRef = useRef(canvasRestoreViewport)
  restoreEnabledRef.current = canvasRestoreViewport
  const canvasVisibleRef = useRef(canvasVisible)
  canvasVisibleRef.current = canvasVisible

  const persistViewport = useCallback((viewport: Viewport): void => {
    latestViewportRef.current = viewport
    if (!canvasVisibleRef.current) return
    if (!initialFitDoneRef.current || !viewportReadyRef.current || restoringViewportRef.current) {
      return
    }
    const projectId = projectIdRef.current
    if (!projectId) return
    const memory: CanvasViewportMemory = {
      focusDir: focusDirRef.current ?? null,
      viewport
    }
    memoryRef.current = memory
    writeCanvasMemory(projectId, memory)
  }, [])

  const handleViewportMove = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport): void => {
      latestViewportRef.current = viewport
    },
    []
  )

  const handleViewportMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport): void => {
      persistViewport(viewport)
    },
    [persistViewport]
  )

  const cancelAutoFit = useCallback(() => {
    autoFitPendingRef.current = false
    if (autoFitTimerRef.current) {
      clearTimeout(autoFitTimerRef.current)
      autoFitTimerRef.current = null
    }
  }, [])

  const runScheduledFit = useCallback(() => {
    autoFitTimerRef.current = null
    if (!autoFitPendingRef.current) return
    const plan = autoFitPlanRef.current
    if (
      plan.kind === 'toggle' &&
      plan.expanded.some((dirPath) => loadingDirsRef.current[dirPath])
    ) {
      autoFitPendingRef.current = true
      autoFitTimerRef.current = setTimeout(runScheduledFit, 120)
      return
    }
    autoFitPendingRef.current = false
    fitNowRef.current()
  }, [])

  const scheduleAutoFit = useCallback(
    (delay = 130, plan: AutoFitPlan = { kind: 'all' }) => {
      if (!initialFitDoneRef.current) return
      autoFitPlanRef.current = plan
      autoFitPendingRef.current = true
      if (autoFitTimerRef.current) clearTimeout(autoFitTimerRef.current)
      autoFitTimerRef.current = setTimeout(runScheduledFit, delay)
    },
    [runScheduledFit]
  )

  // Apply the remembered subgraph scope once after the saved expanded folders
  // have been restored, then restore that scope's viewport (or fit on first open).
  useEffect(() => {
    if (initialScopeCheckedRef.current) return
    if (!canvasVisible) return
    if (projectLoading || !rootNode || !fullLayout) return
    initialScopeCheckedRef.current = true
    const memory = memoryRef.current ?? { focusDir: null }
    if (!restoreEnabledRef.current) {
      memoryRef.current = { focusDir: null }
      return
    }
    const savedFocus = memory.focusDir
    if (
      savedFocus &&
      savedFocus !== rootNode.path &&
      expandedDirs[savedFocus] &&
      fullLayout.byPath.has(savedFocus)
    ) {
      skipNextFocusFitRef.current = true
      setFocusDir(savedFocus)
    } else if (savedFocus) {
      // The remembered folder no longer exists; its viewport is not valid for root.
      memoryRef.current = { focusDir: null }
    }
  }, [canvasVisible, projectLoading, rootNode, fullLayout, expandedDirs, setFocusDir])

  useEffect(() => {
    if (initialFitDoneRef.current) return
    if (!canvasVisible) return
    if (!initialScopeCheckedRef.current) return
    if (projectLoading || focusPath || !layout || renderedNodes.length === 0) return
    const targetFocus = memoryRef.current?.focusDir ?? null
    if ((focusDir ?? null) !== targetFocus) return
    const timer = setTimeout(
      () => {
        if (initialFitDoneRef.current) return
        initialFitDoneRef.current = true
        const memory = memoryRef.current
        const savedViewport =
          restoreEnabledRef.current &&
          memory &&
          (memory.focusDir ?? null) === (focusDirRef.current ?? null)
            ? memory.viewport
            : undefined
        if (savedViewport) {
          restoringViewportRef.current = true
          latestViewportRef.current = savedViewport
          void setViewport(savedViewport, { duration: 0 })
          window.requestAnimationFrame(() => {
            window.setTimeout(() => {
              restoringViewportRef.current = false
              viewportReadyRef.current = true
              const latest = latestViewportRef.current
              const projectId = projectIdRef.current
              if (latest && projectId) {
                const next: CanvasViewportMemory = {
                  focusDir: focusDirRef.current ?? null,
                  viewport: latest
                }
                memoryRef.current = next
                writeCanvasMemory(projectId, next)
              }
            }, 90)
          })
        } else {
          // Wait for the fit animation before marking the viewport ready so
          // an early move-end event cannot persist the pre-fit {0,0,1} view.
          void fitNowRef.current().then(() => {
            if (restoringViewportRef.current) return
            viewportReadyRef.current = true
            persistViewport(getViewport())
          })
        }
      },
      nodesInitialized ? 60 : 320
    )
    return () => clearTimeout(timer)
  }, [
    canvasVisible,
    projectLoading,
    focusPath,
    layout,
    nodesInitialized,
    renderedNodes.length,
    focusDir,
    setViewport,
    getViewport,
    persistViewport
  ])

  useEffect(() => {
    if (!initialFitDoneRef.current || !viewportReadyRef.current) return
    const projectId = projectIdRef.current
    if (!projectId) return
    const nextFocus = focusDir ?? null
    if ((memoryRef.current?.focusDir ?? null) === nextFocus) return
    const memory: CanvasViewportMemory = { focusDir: nextFocus }
    memoryRef.current = memory
    writeCanvasMemory(projectId, memory)
  }, [focusDir])

  useEffect(
    () => () => {
      const projectId = projectIdRef.current
      const viewport = latestViewportRef.current
      if (!projectId || !viewport || !initialFitDoneRef.current) return
      if (restoringViewportRef.current || !canvasVisibleRef.current) return
      writeCanvasMemory(projectId, {
        focusDir: focusDirRef.current ?? null,
        viewport
      })
    },
    []
  )

  useEffect(() => {
    if (!autoFitPendingRef.current) return
    scheduleAutoFit(120, autoFitPlanRef.current)
  }, [layout, loadingDirs, scheduleAutoFit])

  useEffect(() => {
    const previous = prevExpandedDirsRef.current
    prevExpandedDirsRef.current = expandedDirs
    if (previous === expandedDirs) return
    if (!initialFitDoneRef.current) return
    if (!canvasAutoFocus) return
    const prev = previous as Record<string, true | undefined>
    const next = expandedDirs as Record<string, true | undefined>
    const expanded = Object.keys(next).filter((dirPath) => next[dirPath] && !prev[dirPath])
    const collapsed = Object.keys(prev).filter((dirPath) => prev[dirPath] && !next[dirPath])
    if (expanded.length === 0 && collapsed.length === 0) return
    scheduleAutoFit(140, { kind: 'toggle', expanded, collapsed })
  }, [expandedDirs, scheduleAutoFit, canvasAutoFocus])

  useEffect(() => {
    if (!canvasAutoFocus) cancelAutoFit()
  }, [canvasAutoFocus, cancelAutoFit])

  useEffect(() => {
    const previous = prevFocusDirRef.current
    prevFocusDirRef.current = focusDir
    if (previous === focusDir) return
    if (skipNextFocusFitRef.current) {
      skipNextFocusFitRef.current = false
      return
    }
    if (!initialFitDoneRef.current) return
    if (focusPath) return
    scheduleAutoFit(140)
  }, [focusDir, focusPath, scheduleAutoFit])

  useEffect(() => cancelAutoFit, [cancelAutoFit])

  const focusSelectionOrAll = useCallback(() => {
    if (!layout) return
    cancelAutoFit()
    initialFitDoneRef.current = true
    const selectedItems = layout.nodes.filter((item) => {
      const stack = versionStacks.stackById.get(item.node.path)
      if (stack) return stack.members.some((member) => selectedPaths.includes(member.node.path))
      const reference = referenceEntries.get(item.node.path)
      if (reference) return selectedPaths.includes(reference.reference.targetPath)
      return selectedPaths.includes(item.node.path)
    })
    if (selectedPaths.length > 0 && selectedItems.length > 0) {
      void fitView({
        nodes: selectedItems.map((item) => ({ id: item.node.path })),
        padding: 0.35,
        maxZoom: 1,
        ...smoothViewportOptions(SMOOTH_FOCUS_DURATION)
      })
    } else {
      void fitView({ padding: 0.22, ...smoothViewportOptions(SMOOTH_FIT_DURATION) })
    }
  }, [layout, selectedPaths, versionStacks, referenceEntries, fitView, cancelAutoFit])

  const flowEdges = useMemo<Edge[]>(() => {
    if (!layout || !rootNode) return []
    return layout.edges.map((edge) => {
      const active = selectedChain.has(edge.source) && selectedChain.has(edge.target)
      const color = branchColorMap.get(edge.target) ?? 'var(--accent-2)'
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: 'r',
        targetHandle: 'l',
        type: 'default',
        style: {
          stroke: color,
          strokeWidth: active ? 2 : 1.4,
          strokeOpacity: active ? 1 : 0.55,
          strokeLinecap: 'round'
        }
      }
    })
  }, [layout, rootNode, selectedChain, branchColorMap])

  const onNodeClick: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (event, node) => {
      if (node.type === 'tuluoPager' || node.type === 'tuluoFilter') return
      if (node.data.note) return
      const targetNode = node.data.stack?.representative ?? node.data.node
      const targetPath = node.data.reference?.targetPath ?? targetNode.path
      if (event.shiftKey && selectionAnchor) {
        const range = rangeSelectionPaths(selectableEntries, selectionAnchor, targetPath)
        if (range) {
          setSelection(range, { anchor: selectionAnchor, active: targetPath })
          return
        }
      }
      const mode = event.metaKey || event.ctrlKey ? 'toggle' : 'single'
      selectNode(targetNode, mode)
      if (mode === 'single' && !targetNode.isDirectory) {
        previewFile(targetNode, { keepSelection: true })
      }
    },
    [selectNode, setSelection, previewFile, selectionAnchor, selectableEntries]
  )

  const onNodeDoubleClick: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (_event, node) => {
      if (node.type === 'tuluoPager' || node.type === 'tuluoFilter') return
      if (node.data.note) {
        newNoteIdRef.current = null
        setNoteEditing(node.data.note)
        return
      }
      if (node.data.stack) {
        const representative = node.data.stack.representative
        void window.tuluo.openFile(representative.path).catch((error: unknown) => {
          notify('error', error instanceof Error ? error.message : '打开文件失败')
        })
        return
      }
      const target = node.data.node
      if (target.isDirectory) {
        void toggleDir(target)
        return
      }
      void window.tuluo.openFile(target.path).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
    },
    [toggleDir, notify]
  )

  const onNodeContextMenu: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (event, node) => {
      event.preventDefault()
      if (node.type === 'tuluoPager' || node.type === 'tuluoFilter') return
      if (node.data.note) {
        newNoteIdRef.current = null
        setNoteEditing(node.data.note)
        return
      }
      if (node.data.stack) {
        const stack = node.data.stack
        const memberPaths = new Set(stack.members.map((member) => member.node.path))
        const stackSelected = stack.members.some((member) =>
          selectedPaths.includes(member.node.path)
        )
        if (selectedPaths.length > 1 && stackSelected) {
          setMenu(null)
          setStackMenu(null)
          setReferenceMenu(null)
          setBatchMenu({ x: event.clientX, y: event.clientY })
          return
        }
        if (selectedPaths.length !== 1 || !memberPaths.has(selectedPaths[0])) {
          setSelection([stack.representative.path], {
            anchor: stack.representative.path,
            active: stack.representative.path
          })
        }
        setMenu(null)
        setReferenceMenu(null)
        setBatchMenu(null)
        setStackMenu({ stack, x: event.clientX, y: event.clientY })
        return
      }
      const targetPath = node.data.reference?.targetPath ?? node.data.node.path
      if (selectedPaths.length > 1 && selectedPaths.includes(targetPath)) {
        setStackMenu(null)
        setBatchMenu({ x: event.clientX, y: event.clientY })
        return
      }
      if (selectedPaths.length !== 1 || selectedPaths[0] !== targetPath) {
        if (node.data.reference) {
          setSelection([targetPath], { anchor: targetPath, active: targetPath })
        } else {
          selectNode(node.data.node, 'single')
        }
      }
      if (node.data.reference) {
        setStackMenu(null)
        setMenu(null)
        setReferenceMenu({ reference: node.data.reference, x: event.clientX, y: event.clientY })
        return
      }
      setStackMenu(null)
      setMenu({ node: node.data.node, x: event.clientX, y: event.clientY })
    },
    [selectedPaths, setSelection, selectNode]
  )

  const onPaneContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    event.preventDefault()
    setCanvasMenu({ x: event.clientX, y: event.clientY })
  }, [])

  const onPaneMouseDown = useCallback(
    (event: React.MouseEvent) => {
      if (event.button !== 0 || spaceHeld.current) return
      const target = event.target as HTMLElement
      if (!target.closest('.react-flow__pane')) return
      if (target.closest('.react-flow__node')) return
      const host = flowHostRef.current
      if (!host) return
      cancelAutoFit()
      event.preventDefault()
      const startX = event.clientX
      const startY = event.clientY
      const additive = event.ctrlKey || event.metaKey || event.shiftKey
      const baseSelection = additive ? [...selectedPaths] : []
      const hostRect = host.getBoundingClientRect()
      const viewport = getViewport()
      const transform: ScreenTransform = {
        left: hostRect.left,
        top: hostRect.top,
        x: viewport.x,
        y: viewport.y,
        zoom: viewport.zoom
      }
      const previousUserSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'
      window.getSelection()?.removeAllRanges()
      const onSelectStart = (selectEvent: Event): void => {
        selectEvent.preventDefault()
      }
      document.addEventListener('selectstart', onSelectStart, true)

      const cardById = new Map<string, HTMLElement>()
      host.querySelectorAll<HTMLElement>('.react-flow__node').forEach((element) => {
        const id = element.getAttribute('data-id')
        if (!id) return
        const card = element.querySelector<HTMLElement>('.node-card')
        if (card) cardById.set(id, card)
      })
      let previewedIds = new Set<string>()
      const entries = selectableEntries

      const rectFrom = (clientX: number, clientY: number): MarqueeRect => ({
        left: Math.min(startX, clientX),
        top: Math.min(startY, clientY),
        right: Math.max(startX, clientX),
        bottom: Math.max(startY, clientY)
      })

      const applyPreview = (ids: string[]): void => {
        const next = new Set(ids)
        for (const id of previewedIds) {
          if (!next.has(id)) cardById.get(id)?.classList.remove('marquee-preview')
        }
        for (const id of next) {
          if (!previewedIds.has(id)) cardById.get(id)?.classList.add('marquee-preview')
        }
        previewedIds = next
      }

      const update = (clientX: number, clientY: number): { width: number; height: number } => {
        const rect = rectFrom(clientX, clientY)
        const width = rect.right - rect.left
        const height = rect.bottom - rect.top
        const box = marqueeRef.current
        if (box) {
          if (width >= 3 || height >= 3) {
            box.style.display = 'block'
            box.style.left = `${rect.left}px`
            box.style.top = `${rect.top}px`
            box.style.width = `${width}px`
            box.style.height = `${height}px`
          } else {
            box.style.display = 'none'
          }
        }
        if (width >= 3 || height >= 3) {
          applyPreview(marqueeHitLayoutIds(entries, rect, transform))
        } else {
          applyPreview([])
        }
        return { width, height }
      }

      const stopListening = (): void => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('keydown', onKey, true)
        document.removeEventListener('selectstart', onSelectStart, true)
        document.body.style.userSelect = previousUserSelect
        window.getSelection()?.removeAllRanges()
      }

      const clearPreview = (): void => {
        if (marqueeRef.current) marqueeRef.current.style.display = 'none'
        for (const id of previewedIds) cardById.get(id)?.classList.remove('marquee-preview')
        previewedIds = new Set()
      }

      const onMove = (moveEvent: MouseEvent): void => {
        const selection = window.getSelection()
        if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
          selection.removeAllRanges()
        }
        update(moveEvent.clientX, moveEvent.clientY)
      }
      const onUp = (upEvent: MouseEvent): void => {
        const size = update(upEvent.clientX, upEvent.clientY)
        const rect = rectFrom(upEvent.clientX, upEvent.clientY)
        const isClick = size.width < 4 && size.height < 4
        const hitIds = isClick ? [] : marqueeHitLayoutIds(entries, rect, transform)
        stopListening()
        clearPreview()
        if (isClick) {
          if (!additive) clearSelection()
          return
        }
        const hitPaths = pathsForLayoutIds(entries, hitIds)
        const next = additive ? mergeSelection(baseSelection, hitPaths) : hitPaths
        const anchor = additive ? (selectionAnchor ?? next[0] ?? null) : (next[0] ?? null)
        const active = additive
          ? (selectedPath ?? next[next.length - 1] ?? null)
          : (next[next.length - 1] ?? null)
        setSelection(next, {
          anchor: anchor && next.includes(anchor) ? anchor : (next[0] ?? null),
          active: active && next.includes(active) ? active : (next[next.length - 1] ?? null)
        })
      }
      const onKey = (keyEvent: KeyboardEvent): void => {
        if (keyEvent.key !== 'Escape') return
        keyEvent.preventDefault()
        keyEvent.stopPropagation()
        stopListening()
        clearPreview()
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('keydown', onKey, true)
    },
    [
      selectedPaths,
      selectionAnchor,
      selectedPath,
      selectableEntries,
      getViewport,
      setSelection,
      clearSelection,
      cancelAutoFit
    ]
  )

  const findDropTarget = useCallback(
    (node: TuluoFlowNode): FileNode | null => {
      if (!layout || !rootNode) return null
      const dragged = node.data.node
      if (dragged.path === rootNode.path) return null
      const item = layout.byPath.get(dragged.path)
      const width = item?.width ?? node.measured?.width ?? 232
      const height = item?.height ?? node.measured?.height ?? 34
      const centerX = node.position.x + width / 2
      const centerY = node.position.y + height / 2

      let best: LayoutNode | null = null
      for (const candidate of layout.nodes) {
        if (!candidate.node.isDirectory) continue
        if (candidate.node.path.startsWith('stack:')) continue
        if (candidate.node.path === dragged.path) continue
        if (candidate.node.path === dragged.parentPath) continue
        if (dragged.isDirectory && isUnderPath(candidate.node.path, dragged.path)) continue
        if (
          centerX < candidate.x ||
          centerX > candidate.x + candidate.width ||
          centerY < candidate.y ||
          centerY > candidate.y + candidate.height
        ) {
          continue
        }
        if (!best || candidate.depth > best.depth) best = candidate
      }
      return best?.node ?? null
    },
    [layout, rootNode]
  )

  const clearDragState = useCallback(() => {
    dragSessionRef.current = null
    draggingIdsRef.current.clear()
    livePositionsRef.current.clear()
    setDraggingNode(false)
  }, [])

  const onNodeDragStart: OnNodeDrag<TuluoFlowNode> = useCallback(
    (event, node) => {
      cancelAutoFit()
      setDragTargetPath(null)
      setDragSourceNode(node.data.note ? null : node.data.node)
      setDraggingNode(true)
      setAltHeld('altKey' in event ? Boolean(event.altKey) : false)
      draggingIdsRef.current.add(node.id)
      livePositionsRef.current.set(node.id, node.position)
      const siblings = new Map<string, XYPosition>()
      if (!node.data.note && selectedPaths.includes(node.id) && layout && rootNode) {
        const basePath = focusRoot?.path ?? rootNode.path
        const selected = topLevelNodes(
          selectedPaths
            .map((path) => layout.byPath.get(path)?.node)
            .filter((item): item is FileNode => Boolean(item))
        )
        for (const item of selected) {
          if (item.path === node.id || item.path === basePath) continue
          const layoutItem = layout.byPath.get(item.path)
          if (!layoutItem) continue
          siblings.set(item.path, { x: layoutItem.x, y: layoutItem.y })
          draggingIdsRef.current.add(item.path)
          livePositionsRef.current.set(item.path, { x: layoutItem.x, y: layoutItem.y })
        }
      }
      dragSessionRef.current = {
        id: node.id,
        startPrimary: { ...node.position },
        siblings,
        isNote: Boolean(node.data.note)
      }
    },
    [cancelAutoFit, selectedPaths, layout, rootNode, focusRoot]
  )

  const onNodeDrag: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
      if (node.data.note) {
        setDragTargetPath(null)
        return
      }
      const session = dragSessionRef.current
      if (session && session.id === node.id && session.siblings.size > 0) {
        const delta = {
          x: node.position.x - session.startPrimary.x,
          y: node.position.y - session.startPrimary.y
        }
        const updates = offsetSiblingPositions(session.siblings, delta)
        for (const [id, position] of updates) livePositionsRef.current.set(id, position)
        setRenderedNodes((previous) =>
          previous.map((item) => {
            const position = updates.get(item.id)
            return position ? { ...item, position } : item
          })
        )
      }
      livePositionsRef.current.set(node.id, node.position)
      draggingIdsRef.current.add(node.id)
      const target = findDropTarget(node)
      const next = target?.path ?? null
      setDragTargetPath((previous) => (previous === next ? previous : next))
    },
    [findDropTarget]
  )

  const onNodeDragStop: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
      setDragSourceNode(null)
      setAltHeld(false)
      if (node.data.note) {
        updateNote(node.data.note.id, roundPosition(node.position))
        clearDragState()
        return
      }
      const target = findDropTarget(node)
      setDragTargetPath(null)
      clearDragState()
      const dragged = node.data.node
      if (!target || target.path === dragged.parentPath) {
        setDragEpoch((value) => value + 1)
        return
      }

      const moving = selectedPaths.includes(dragged.path)
        ? selectedPaths
            .map((targetPath) => layout?.byPath.get(targetPath)?.node)
            .filter((item): item is FileNode => Boolean(item))
        : [dragged]
      const topLevel = topLevelNodes(moving).filter((item) => item.path !== rootNode?.path)
      const valid = topLevel.filter(
        (item) => item.path !== target.path && item.parentPath !== target.path
      )
      setDragEpoch((value) => value + 1)
      if (valid.length === 0) return
      const wantsReference =
        !dragged.isDirectory && 'altKey' in _event && Boolean(_event.altKey)
      if (wantsReference) {
        for (const item of valid) addReference(item, target.path)
        void expandDirectory(target.path)
        return
      }
      setMoveConfirm({
        items: valid,
        destDir: target.path,
        destName: target.name
      })
    },
    [
      findDropTarget,
      clearDragState,
      layout,
      addReference,
      expandDirectory,
      rootNode,
      selectedPaths,
      updateNote
    ]
  )

  const resolveExternalDragPaths = useCallback(
    (flowNode: TuluoFlowNode): string[] => {
      if (!rootNode) return []
      if (flowNode.data.note) return []
      if (flowNode.type === 'tuluoPager' || flowNode.type === 'tuluoFilter') return []
      const stack = flowNode.data.stack
      const reference = flowNode.data.reference
      const clickedPath = stack?.representative.path ?? reference?.targetPath ?? flowNode.data.node.path
      if (!clickedPath || clickedPath === rootNode.path) return []
      if (stack) return [stack.representative.path]
      let nodes: FileNode[] = []
      if (selectedPaths.length > 1 && selectedPaths.includes(clickedPath)) {
        const refByTarget = new Map<string, FileNode>()
        for (const entry of referenceEntries.values()) {
          refByTarget.set(entry.reference.targetPath, entry.targetNode)
        }
        nodes = selectedPaths
          .map((path) => {
            const stackId = versionStacks.stackByMember.get(path)
            const stackView = stackId ? versionStacks.stackById.get(stackId) : undefined
            if (stackView) return stackView.representative
            const refNode = refByTarget.get(path)
            if (refNode) return refNode
            const layoutItem = layout?.byPath.get(path)
            if (
              layoutItem &&
              !layoutItem.node.path.startsWith('stack:') &&
              !layoutItem.node.path.startsWith('ref:')
            ) {
              return layoutItem.node
            }
            return selectionExtraNodes[path] ?? (path === clickedPath ? flowNode.data.node : undefined)
          })
          .filter((node): node is FileNode => Boolean(node))
      } else {
        nodes = [flowNode.data.node]
      }
      const paths = topLevelNodes(nodes)
        .filter(
          (node) =>
            node.path &&
            node.path !== rootNode.path &&
            !node.path.startsWith('stack:') &&
            !node.path.startsWith('ref:')
        )
        .map((node) => node.path)
      return [...new Set(paths)]
    },
    [
      rootNode,
      selectedPaths,
      referenceEntries,
      versionStacks.stackByMember,
      versionStacks.stackById,
      layout,
      selectionExtraNodes
    ]
  )

  const handleFlowMouseDownCapture = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      cancelAutoFit()
      if (event.button !== 0 || !event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (!target || typeof target.closest !== 'function') return
      if (target.closest('button, input, textarea, select, a, .node-add-btn, .node-action')) return
      const nodeElement = target.closest('.react-flow__node') as HTMLElement | null
      if (!nodeElement) return
      const nodeId = nodeElement.getAttribute('data-id')
      if (!nodeId) return
      const flowNode = renderedNodes.find((item) => item.id === nodeId)
      if (!flowNode) return
      const paths = resolveExternalDragPaths(flowNode)
      if (paths.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      externalDragCleanupRef.current?.()
      const startX = event.clientX
      const startY = event.clientY
      let started = false
      const cleanup = (): void => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('blur', onUp)
        document.body.style.cursor = ''
        if (externalDragCleanupRef.current === cleanup) externalDragCleanupRef.current = null
      }
      const onMove = (moveEvent: MouseEvent): void => {
        if (started) return
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) return
        started = true
        cleanup()
        void window.tuluo
          .startDrag(paths)
          .catch((error: unknown) => notify('error', `开始拖拽失败：${errorText(error)}`))
      }
      const onUp = (): void => cleanup()
      document.body.style.cursor = 'copy'
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('blur', onUp)
      externalDragCleanupRef.current = cleanup
    },
    [cancelAutoFit, renderedNodes, resolveExternalDragPaths, notify]
  )

  useEffect(
    () => () => {
      externalDragCleanupRef.current?.()
    },
    []
  )

  const resolveExternalDropTarget = useCallback(
    (
      clientX: number,
      clientY: number
    ): { targetPath: string; highlightPath: string; name: string } | null => {
      if (!rootNode) return null
      const element = document.elementFromPoint(clientX, clientY) as HTMLElement | null
      const nodeElement = element?.closest('.react-flow__node') as HTMLElement | null
      if (nodeElement) {
        const id = nodeElement.getAttribute('data-id') ?? ''
        const layoutItem = layout?.byPath.get(id)
        if (layoutItem?.node.isDirectory && !id.startsWith('stack:') && !id.startsWith('ref:')) {
          return {
            targetPath: layoutItem.node.path,
            highlightPath: layoutItem.node.path,
            name: layoutItem.node.name
          }
        }
        if (
          layoutItem &&
          !layoutItem.node.isDirectory &&
          !id.startsWith('stack:') &&
          !id.startsWith('ref:') &&
          layoutItem.node.parentPath
        ) {
          const parent =
            layout?.byPath.get(layoutItem.node.parentPath)?.node ??
            fullLayout?.byPath.get(layoutItem.node.parentPath)?.node
          if (parent?.isDirectory) {
            return {
              targetPath: parent.path,
              highlightPath: parent.path,
              name: parent.name
            }
          }
          if (layoutItem.node.parentPath === rootNode.path) {
            return {
              targetPath: rootNode.path,
              highlightPath: rootNode.path,
              name: rootNode.name
            }
          }
        }
      }
      const focused = focusDir
        ? (layout?.byPath.get(focusDir)?.node ?? fullLayout?.byPath.get(focusDir)?.node)
        : undefined
      const target = focused?.isDirectory ? focused : rootNode
      return { targetPath: target.path, highlightPath: target.path, name: target.name }
    },
    [focusDir, fullLayout, layout, rootNode]
  )

  const handleExternalDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      const resolved = resolveExternalDropTarget(event.clientX, event.clientY)
      if (!resolved) return
      event.preventDefault()
      event.dataTransfer.dropEffect = event.ctrlKey ? 'copy' : 'move'
      const hint = event.ctrlKey
        ? `松开：复制到「${resolved.name}」`
        : event.shiftKey
          ? `松开：移动到「${resolved.name}」`
          : `松开：导入到「${resolved.name}」（Ctrl 复制 · Shift 移动）`
      setExternalDrop((previous) =>
        previous &&
        previous.targetPath === resolved.targetPath &&
        previous.highlightPath === resolved.highlightPath &&
        previous.name === resolved.name &&
        previous.hint === hint
          ? previous
          : {
              targetPath: resolved.targetPath,
              highlightPath: resolved.highlightPath,
              name: resolved.name,
              hint
            }
      )
    },
    [resolveExternalDropTarget]
  )

  const handleExternalDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    const host = flowHostRef.current
    if (!host) return
    const rect = host.getBoundingClientRect()
    if (
      event.clientX > rect.left &&
      event.clientX < rect.right &&
      event.clientY > rect.top &&
      event.clientY < rect.bottom
    ) {
      return
    }
    setExternalDrop(null)
  }, [])

  const handleExternalDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault()
      event.stopPropagation()
      const resolved = resolveExternalDropTarget(event.clientX, event.clientY)
      setExternalDrop(null)
      if (!resolved) return
      const files = Array.from(event.dataTransfer.files)
      const paths = files
        .map((file) => window.tuluo.getPathForFile(file))
        .filter((value): value is string => Boolean(value))
      if (paths.length === 0) {
        notify('error', '无法读取拖入的文件路径')
        return
      }
      const mode: TransferMode = event.ctrlKey ? 'copy' : event.shiftKey ? 'move' : 'auto'
      void importExternalPaths(paths, resolved.targetPath, mode)
    },
    [resolveExternalDropTarget, importExternalPaths, notify]
  )

  useEffect(() => {
    if (focusPath) setKindFilter('all')
  }, [focusPath])

  useEffect(() => {
    const handler = (): void => {
      if (selectableEntries.length === 0) return
      selectAllVisible(visibleSelectablePaths(selectableEntries))
    }
    window.addEventListener('tuluo:select-all-visible', handler)
    return () => window.removeEventListener('tuluo:select-all-visible', handler)
  }, [selectableEntries, selectAllVisible])

  const focusTokenRef = useRef(0)
  useEffect(() => {
    if (!focusPath) {
      focusTokenRef.current += 1
      return
    }
    if (focusDir && !isUnderPath(focusPath, focusDir)) {
      setFocusDir(null)
      return
    }
    const stackId = versionStacks.stackByMember.get(focusPath)
    const item = layout?.byPath.get(focusPath) ?? (stackId ? layout?.byPath.get(stackId) : undefined)
    if (!item) return
    initialFitDoneRef.current = true
    cancelAutoFit()
    const token = ++focusTokenRef.current
    const timer = setTimeout(() => {
      if (focusTokenRef.current !== token) return
      focusTokenRef.current += 1
      void setCenter(item.x + item.width / 2, item.y + item.height / 2, {
        zoom: 1,
        ...smoothViewportOptions(SMOOTH_FOCUS_DURATION)
      })
      clearFocus()
    }, 60)
    return () => clearTimeout(timer)
  }, [
    focusPath,
    focusDir,
    setFocusDir,
    layout,
    setCenter,
    clearFocus,
    versionStacks.stackByMember,
    cancelAutoFit
  ])

  const panViewport = useCallback(
    (dx: number, dy: number, step = 90) => {
      cancelAutoFit()
      const viewport = getViewport()
      void setViewport(
        { ...viewport, x: viewport.x + dx * step, y: viewport.y + dy * step },
        { duration: 0 }
      )
    },
    [cancelAutoFit, getViewport, setViewport]
  )

  useCommandHandler('project.open', () => {
    if (!selectedPath) return
    const stackId = versionStacks.stackByMember.get(selectedPath)
    const reference = referenceEntries.get(selectedPath)
    const stack = stackId ? versionStacks.stackById.get(stackId) : undefined
    if (stack) {
      void window.tuluo.openFile(stack.representative.path).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
      return
    }
    if (reference) {
      void window.tuluo.openFile(reference.reference.targetPath).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
      return
    }
    const node = layout?.byPath.get(selectedPath)?.node
    if (!node) return
    if (node.isDirectory) {
      void (async () => {
        await expandDirectory(node.path)
        setFocusDir(node.path)
      })()
    } else {
      void window.tuluo.openFile(node.path).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
    }
  })

  useCommandHandler('project.toggleExpand', () => {
    if (!selectedPath) return
    if (versionStacks.stackByMember.has(selectedPath)) return
    const node = layout?.byPath.get(selectedPath)?.node
    if (!node || !node.isDirectory) return
    if (node.path.startsWith('stack:') || node.path.startsWith('ref:')) return
    void toggleDir(node)
  })

  useCommandHandler('project.newFolder', () => {
    setNewFolderParent(focusRoot?.path ?? rootNode?.path ?? null)
    setNewFolderOpen(true)
  })

  useCommandHandler('project.selectAll', () => {
    void selectCurrentLevel()
  })

  useCommandHandler('project.focus', () => {
    focusSelectionOrAll()
  })

  useCommandHandler('canvas.fit', () => {
    cancelAutoFit()
    initialFitDoneRef.current = true
    void fitView({ padding: 0.2, ...smoothViewportOptions(260) })
  })

  useCommandHandler('canvas.zoomIn', () => {
    cancelAutoFit()
    void zoomIn(smoothViewportOptions(SMOOTH_ZOOM_DURATION))
  })

  useCommandHandler('canvas.zoomOut', () => {
    cancelAutoFit()
    void zoomOut(smoothViewportOptions(SMOOTH_ZOOM_DURATION))
  })

  useCommandHandler('canvas.zoomReset', () => {
    cancelAutoFit()
    void zoomTo(1, smoothViewportOptions(SMOOTH_ZOOM_DURATION))
  })

  useCommandHandler('canvas.panLeft', (event) => panViewport(1, 0, event?.shiftKey ? 260 : 90))
  useCommandHandler('canvas.panRight', (event) => panViewport(-1, 0, event?.shiftKey ? 260 : 90))
  useCommandHandler('canvas.panUp', (event) => panViewport(0, 1, event?.shiftKey ? 260 : 90))
  useCommandHandler('canvas.panDown', (event) => panViewport(0, -1, event?.shiftKey ? 260 : 90))

  const expandOneLevel = useCallback(() => {
    if (!layout) return
    const targets = layout.nodes
      .filter(
        (item) =>
          item.node.isDirectory &&
          !item.expanded &&
          !item.node.path.startsWith('stack:') &&
          item.childCount !== 0
      )
      .slice(0, 40)
    for (const item of targets) void expandDirectory(item.node.path)
    if (canvasAutoFocus) scheduleAutoFit(160)
  }, [layout, expandDirectory, scheduleAutoFit, canvasAutoFocus])

  const dragCount =
    dragSourceNode && selectedPaths.includes(dragSourceNode.path)
      ? Math.max(1, selectedPaths.length)
      : 1
  const dragTargetName = dragTargetPath
    ? (layout?.byPath.get(dragTargetPath)?.node.name ??
      dragTargetPath.split(/[\/]/).filter(Boolean).pop() ??
      '目标文件夹')
    : null

  if (!rootNode || !layout) {
    return <div className="grid h-full place-items-center text-[12px] text-dim">正在读取项目…</div>
  }

  return (
    <>
      <DragTargetContext.Provider value={dragTargetPath ?? externalDrop?.highlightPath ?? null}>
        <div
          ref={flowHostRef}
          className={`canvas-flow-host ${draggingNode ? 'is-dragging' : ''} ${notePlacing ? 'is-placing-note' : ''}`}
          onPointerDownCapture={() => cancelAutoFit()}
          onClickCapture={(event) => {
            if (!notePlacementClickGuardRef.current) return
            notePlacementClickGuardRef.current = false
            event.preventDefault()
            event.stopPropagation()
          }}
          onMouseDownCapture={handleFlowMouseDownCapture}
          onWheelCapture={() => cancelAutoFit()}
          onDragOver={handleExternalDragOver}
          onDragLeave={handleExternalDragLeave}
          onDrop={handleExternalDrop}
        >
          <ReactFlow
            nodes={renderedNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={onNodeClick}
            onNodeDoubleClick={onNodeDoubleClick}
            onNodeContextMenu={onNodeContextMenu}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onMove={handleViewportMove}
            onMoveEnd={handleViewportMoveEnd}
            onMouseDown={onPaneMouseDown}
            onPaneContextMenu={onPaneContextMenu}
            onPaneClick={() => {
              setMenu(null)
              setBatchMenu(null)
              setAddMenu(null)
              setStackMenu(null)
            }}
            panOnDrag={[1]}
            panActivationKeyCode="Space"
            nodesConnectable={false}
            nodesFocusable={false}
            selectionKeyCode={null}
            multiSelectionKeyCode={null}
            deleteKeyCode={null}
            zoomOnDoubleClick={false}
            minZoom={0.12}
            maxZoom={1.8}
            onlyRenderVisibleElements={layout.nodes.length > 250}
            proOptions={{ hideAttribution: true }}
            className="fade-in"
          >
            {layout.nodes.length > 2 && layout.nodes.length <= 800 ? (
              <MiniMap
                pannable
                zoomable
                nodeColor={(node: Node) => {
                  if (node.type === 'tuluoPager' || node.type === 'tuluoFilter') return 'transparent'
                  const data = node.data as TuluoNodeData
                  return data.node?.isDirectory ? '#f0b86e' : '#6ea8fe'
                }}
                maskColor="rgba(14,17,22,0.62)"
                style={{ right: 14, bottom: 56, width: 150, height: 96 }}
              />
            ) : null}
            <CanvasControls />
            <CanvasBackgroundControls />
          </ReactFlow>
        </div>
      </DragTargetContext.Provider>
      {focusDir && focusRoot ? (
        <div className="canvas-subgraph-watermark" aria-hidden="true">
          {focusRoot.name}
        </div>
      ) : null}
      {focusDir && breadcrumbs.length > 0 ? (
        <div className="canvas-breadcrumb">
          <button
            className="crumb-back"
            title="返回上一层（Esc / Alt+←）"
            onClick={focusUp}
          >
            <ChevronLeft size={12.5} strokeWidth={2.2} />
            返回上一层
          </button>
          <button className="crumb" onClick={() => setFocusDir(null)}>
            项目
          </button>
          {breadcrumbs.map((crumb, index) => (
            <span key={crumb.path} className="crumb-group">
              <span className="crumb-sep">›</span>
              <button
                className={`crumb ${index === breadcrumbs.length - 1 ? 'active' : ''}`}
                title={crumb.path}
                onClick={() => setFocusDir(crumb.path)}
              >
                {crumb.name}
              </button>
            </span>
          ))}
          <button className="crumb-esc" title="返回上一层" onClick={focusUp}>
            Esc
          </button>
        </div>
      ) : null}
      {filterSlot
        ? createPortal(
            <div className="canvas-filters inline">
              {KIND_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  className={`canvas-filter ${kindFilter === filter.id ? 'active' : ''}`}
                  onClick={() => {
                    if (filter.id === kindFilter) return
                    setKindFilter(filter.id)
                    scheduleAutoFit(140)
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>,
            filterSlot
          )
        : null}
      <div ref={marqueeRef} className="canvas-marquee" style={{ display: 'none' }} />
      <BatchBar onRequestCompress={requestCompress} />
      {menu ? (
        <CanvasContextMenu
          node={menu.node}
          x={menu.x}
          y={menu.y}
          selectionCount={selectedPaths.length}
          onClose={() => setMenu(null)}
          onRequestDialog={(type: NodeDialogType) => {
            setNodeDialog({ type, node: menu.node })
          }}
          onOpenInfo={(node) => setInfoNode(node)}
          onRequestCompress={requestCompress}
          onOpenShellManager={(node) => setShellManagerNode(node)}
        />
      ) : null}
      {addMenu ? (
        <MenuSurface x={addMenu.x} y={addMenu.y} onClose={() => setAddMenu(null)}>
          {addMenu.node.isDirectory ? (
            <>
              <div className="context-title" title={addMenu.node.path}>
                在「{addMenu.node.name}」中新建
              </div>
              {NODE_CREATE_ACTIONS.filter((action) => action.kind !== 'note').map((action) => {
                const Icon = action.Icon
                return (
                  <button
                    key={action.id}
                    className="context-item"
                    title={action.hint}
                    onClick={() => void handleCreateAction(action)}
                  >
                    <Icon size={13.5} /> {action.label}
                  </button>
                )
              })}
              {NODE_CREATE_ACTIONS.some((action) => action.kind === 'note') ? (
                <div className="context-sep" />
              ) : null}
              {NODE_CREATE_ACTIONS.filter((action) => action.kind === 'note').map((action) => {
                const Icon = action.Icon
                return (
                  <button
                    key={action.id}
                    className="context-item"
                    title={action.hint}
                    onClick={() => void handleCreateAction(action)}
                  >
                    <Icon size={13.5} /> {action.label}
                  </button>
                )
              })}
            </>
          ) : (
            <>
              <div className="context-title" title={addMenu.node.path}>
                {addMenu.node.name}
              </div>
              <div className="px-2.5 pb-1 text-[9.5px] text-dim">文件操作</div>
              <button
                className="context-item"
                title="在当前文件夹创建副本 (Ctrl+D)"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  void duplicateNode(target)
                }}
              >
                <Copy size={13.5} /> 创建副本
              </button>
              <button
                className="context-item"
                title="使用图络内置 ZIP 压缩（archiver，最高压缩级别 level 9），不调用 Windows 系统压缩对话框"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  requestCompress([target])
                }}
              >
                <Archive size={13.5} /> 压缩为 ZIP
              </button>
              <div className="context-sep" />
              <button
                className="context-item"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  void window.tuluo.openFile(target.path).catch((error: unknown) => {
                    notify('error', error instanceof Error ? error.message : '打开文件失败')
                  })
                }}
              >
                <ArrowUpRight size={13.5} /> 用系统应用打开
              </button>
              <button
                className="context-item"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  void window.tuluo.openWith(target.path).catch((error: unknown) => {
                    notify('error', error instanceof Error ? error.message : '打开方式失败')
                  })
                }}
              >
                <ExternalLink size={13.5} /> 打开方式…
              </button>
              <button
                className="context-item"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  void window.tuluo.revealFile(target.path).catch((error: unknown) => {
                    notify('error', error instanceof Error ? error.message : '定位文件失败')
                  })
                }}
              >
                <FolderOpen size={13.5} /> 在文件夹中显示
              </button>
              <div className="context-sep" />
              <button
                className="context-item"
                onClick={() => {
                  const target = addMenu.node
                  setAddMenu(null)
                  setInfoNode(target)
                }}
              >
                <Info size={13.5} /> 属性…
              </button>
            </>
          )}
        </MenuSurface>
      ) : null}
      <NodeDialogs dialog={nodeDialog} onClose={() => setNodeDialog(null)} />
      <CompressConfirmDialog
        nodes={compressConfirm}
        onClose={() => setCompressConfirm(null)}
        onConfirm={() => {
          const pending = compressConfirm
          setCompressConfirm(null)
          if (pending) void compressNodes(pending)
        }}
      />
      <NodeInfoModal node={infoNode} onClose={() => setInfoNode(null)} />
      {stackMenu ? (
        <VersionStackContextMenu
          stack={stackMenu.stack}
          x={stackMenu.x}
          y={stackMenu.y}
          onClose={() => setStackMenu(null)}
          onManage={openStackDialog}
          onOpenShellManager={(node) => setShellManagerNode(node)}
        />
      ) : null}
      <VersionStackDialog stack={stackView} onClose={() => setStackView(null)} />
      {canvasMenu ? (
        <MenuSurface x={canvasMenu.x} y={canvasMenu.y} onClose={() => setCanvasMenu(null)}>
          <button
            className="context-item"
            onClick={() => {
              setNewFolderParent(focusRoot?.path ?? rootNode.path)
              setNewFolderOpen(true)
              setCanvasMenu(null)
            }}
          >
            新建文件夹
          </button>
          <button
            className="context-item"
            onClick={() => {
              startNotePlacement()
              setCanvasMenu(null)
            }}
          >
            添加便签
          </button>
          <button
            className="context-item"
            onClick={() => {
              selectAllVisible(visibleSelectablePaths(selectableEntries))
              setCanvasMenu(null)
            }}
          >
            全选可见节点
          </button>
          <div className="context-sep" />
          <button
            className="context-item"
            onClick={() => {
              expandOneLevel()
              setCanvasMenu(null)
            }}
          >
            展开一层
          </button>
          <button
            className="context-item"
            onClick={() => {
              collapseAll(focusRoot?.path ?? rootNode.path)
              setCanvasMenu(null)
            }}
          >
            收起全部
          </button>
          <button
            className="context-item"
            onClick={() => {
              cancelAutoFit()
              void fitView({ padding: 0.22, ...smoothViewportOptions(260) })
              setCanvasMenu(null)
            }}
          >
            适应画布
          </button>
        </MenuSurface>
      ) : null}
      {batchMenu ? (
        <MenuSurface x={batchMenu.x} y={batchMenu.y} onClose={() => setBatchMenu(null)}>
          <div className="context-title">{selectedPaths.length} 项已选择</div>
          <div className="px-2.5 pb-1 text-[9.5px] text-dim">批量操作作用于所有选中项</div>
          <button
            className="context-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'rename' }))
              setBatchMenu(null)
            }}
          >
            批量改名…
          </button>
          <button
            className="context-item"
            title="在当前文件夹创建每个选中项的副本"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'duplicate' }))
              setBatchMenu(null)
            }}
          >
            创建副本
          </button>
          <button
            className="context-item"
            title="把选中的文件和文件夹加入底部书签栏；单击书签跳转，双击直接打开"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('tuluo:bookmark-action', { detail: { paths: selectedPaths } })
              )
              setBatchMenu(null)
            }}
          >
            添加书签
          </button>
          <ContextSubmenu label="批量处理" Icon={Archive} hint="压缩、移动、打包交付与批量颜色">
            <button
              type="button"
              className="context-item"
              title="使用图络内置 ZIP 压缩（archiver，最高压缩级别 level 9），不调用 Windows 系统压缩对话框"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'compress' }))
                setBatchMenu(null)
              }}
            >
              压缩为 ZIP
            </button>
            <button
              type="button"
              className="context-item"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'move' }))
                setBatchMenu(null)
              }}
            >
              移动到…
            </button>
            <button
              type="button"
              className="context-item"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'deliver' }))
                setBatchMenu(null)
              }}
            >
              打包交付
            </button>
            <button
              type="button"
              className="context-item"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'color' }))
                setBatchMenu(null)
              }}
            >
              批量颜色
            </button>
          </ContextSubmenu>
          <div className="context-sep" />
          <button
            className="context-item danger"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'delete' }))
              setBatchMenu(null)
            }}
          >
            删除所选
          </button>
          <button
            className="context-item"
            onClick={() => {
              clearSelection()
              setBatchMenu(null)
            }}
          >
            取消选择
          </button>
        </MenuSurface>
      ) : null}
      {dragSourceNode ? (
        <div className="canvas-drag-hint">
          {dragTargetPath && dragTargetName ? (
            dragSourceNode.isDirectory ? (
              `松开左键：移动${dragCount > 1 ? ` ${dragCount} 项` : '文件夹'}到「${dragTargetName}」`
            ) : altHeld ? (
              `松开左键：引用${dragCount > 1 ? ` ${dragCount} 项` : ''}到「${dragTargetName}」· 原文件不移动`
            ) : (
              `松开左键：移动${dragCount > 1 ? ` ${dragCount} 项` : ''}到「${dragTargetName}」`
            )
          ) : dragSourceNode.isDirectory ? (
            '拖到文件夹上后松开即可移动 · 松开空白处取消'
          ) : (
            `拖到文件夹上后松开即可移动 · 按住 Alt 改为引用 · 松开空白处取消`
          )}
        </div>
      ) : null}
      {!dragSourceNode && externalDrop ? (
        <div className="canvas-drag-hint external-drop-hint">
          {externalDrop.hint}
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(moveConfirm)}
        title="确认移动"
        message={
          moveConfirm
            ? moveConfirm.items.length === 1
              ? `确定把「${moveConfirm.items[0].name}」移动到「${moveConfirm.destName}」吗？\n\n文件/文件夹会从原位置移动到目标文件夹，可用 Ctrl+Z 撤销。`
              : `确定把选中的 ${moveConfirm.items.length} 项移动到「${moveConfirm.destName}」吗？\n\n${moveConfirm.items
                  .slice(0, 6)
                  .map((item) => item.name)
                  .join('、')}${
                  moveConfirm.items.length > 6 ? ' 等' : ''
                }\n\n文件/文件夹会从原位置移动到目标文件夹，可用 Ctrl+Z 撤销。`
            : ''
        }
        confirmText="移动到这里"
        onClose={() => setMoveConfirm(null)}
        onConfirm={() => {
          const pending = moveConfirm
          setMoveConfirm(null)
          if (!pending) return
          if (pending.items.length === 1) void moveNodeTo(pending.items[0], pending.destDir)
          else void moveNodesTo(pending.items, pending.destDir)
        }}
      />
      <PromptDialog
        open={newFolderOpen}
        title="新建文件夹"
        label={`在「${
          newFolderParent
            ? (layout?.byPath.get(newFolderParent)?.node.name ?? '文件夹')
            : (focusRoot?.name ?? rootNode.name)
        }」里创建`}
        defaultValue="新建文件夹"
        confirmText="创建"
        onClose={() => {
          setNewFolderOpen(false)
          setNewFolderParent(null)
        }}
        onConfirm={(value) => {
          void createFolderAt(newFolderParent ?? focusRoot?.path ?? rootNode.path, value)
          setNewFolderParent(null)
        }}
      />
      {referenceMenu ? (
        <MenuSurface
          x={referenceMenu.x}
          y={referenceMenu.y}
          onClose={() => setReferenceMenu(null)}
        >
          <div className="context-title" title={referenceMenu.reference.targetPath}>
            {referenceMenu.reference.name}
          </div>
          <div className="px-2.5 pb-1 text-[9.5px] text-dim">引用文件 · 原文件未移动</div>
          <button
            className="context-item"
            onClick={() => {
              previewFile(referenceToNode(referenceMenu.reference))
              setReferenceMenu(null)
            }}
          >
            预览原文件
          </button>
          <button
            className="context-item"
            onClick={() => {
              void window.tuluo
                .revealFile(referenceMenu.reference.targetPath)
                .catch((error: unknown) => notify('error', error instanceof Error ? error.message : '无法定位'))
              setReferenceMenu(null)
            }}
          >
            在资源管理器中显示
          </button>
          <div className="context-sep" />
          <button
            className="context-item danger"
            onClick={() => {
              removeReference(referenceMenu.reference.id)
              setReferenceMenu(null)
            }}
          >
            移除引用
          </button>
        </MenuSurface>
      ) : null}
      {notePlacing ? (
        <div
          className="canvas-note canvas-note-placement-preview"
          style={{
            position: 'fixed',
            left: notePointer?.x ?? -9999,
            top: notePointer?.y ?? -9999,
            transform: 'translate(-50%, -50%)',
            width: 220,
            minHeight: 76,
            zIndex: 80,
            pointerEvents: 'none',
            borderColor: '#f0b86e99'
          }}
        >
          <div className="canvas-note-pin" style={{ background: '#f0b86e' }} />
          <div className="canvas-note-text empty">便签 · 单击放置 · 右键取消</div>
        </div>
      ) : null}
      <button
        className={`canvas-add-note ${notePlacing ? 'active' : ''}`}
        title="添加便签（点击后在画布上左键放置，右键取消）"
        onClick={() => {
          if (notePlacing) cancelNotePlacement()
          else startNotePlacement()
        }}
      >
        <StickyNote size={13} />
        便签
      </button>
      <ShellContextManager
        node={shellManagerNode}
        onClose={() => setShellManagerNode(null)}
      />
      <NoteEditorDialog
        open={Boolean(noteEditing)}
        note={noteEditing}
        onClose={() => {
          const current = noteEditing
          if (current && newNoteIdRef.current === current.id) {
            const live = useAppStore
              .getState()
              .projectData?.notes.find((item) => item.id === current.id)
            if (!(live?.text ?? current.text ?? '').trim()) removeNote(current.id)
            newNoteIdRef.current = null
          }
          setNoteEditing(null)
        }}
        onSave={(text) => {
          if (!noteEditing) return
          const isNew = newNoteIdRef.current === noteEditing.id
          if (isNew) {
            newNoteIdRef.current = null
            if (!text.trim()) {
              removeNote(noteEditing.id)
              setNoteEditing(null)
              return
            }
          }
          updateNote(noteEditing.id, { text })
        }}
      />
      {overview.folders + overview.files === 0 ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <div className="rounded-xl border border-white/10 bg-panel/85 px-5 py-3 text-[12px] text-muted shadow-xl">
            这个文件夹是空的，往里面放点资料再刷新
          </div>
        </div>
      ) : null}
    </>
  )
}

export function MindCanvas(): React.JSX.Element {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  )
}
