import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Background,
  BackgroundVariant,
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
  type XYPosition
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ChevronLeft, CircleHelp, Maximize2, Minus, Plus, StickyNote } from 'lucide-react'
import { useAppStore } from '../store'
import type { CanvasNote, FileNode, ReferenceLink } from '@shared/types'
import { buildVersionMap } from '../lib/versions'
import { buildVersionStacks, type VersionStackView } from '../lib/versionStacks'
import { metaForNode } from '../lib/nodeMeta'
import { topLevelNodes } from '../lib/selection'
import { hasOpenOverlay } from '../lib/overlay'
import { BatchBar } from './BatchBar'
import { CanvasContextMenu } from './ContextMenu'
import { NodeDialogs, type NodeDialogState, type NodeDialogType } from './NodeDialogs'
import { NodeInfoModal } from './NodeInfoModal'
import { NODE_CREATE_ACTIONS } from './nodeCreateActions'
import { VersionStackDialog } from './VersionStackDialog'
import { MenuSurface } from '../components/MenuSurface'
import { buildLayout, type LayoutNode } from './layout'
import {
  CanvasNoteNode,
  DragTargetContext,
  EntryNode,
  RootNode,
  VersionStackNode,
  type TuluoFlowNode,
  type TuluoNodeData
} from './nodes'
import { ConfirmDialog, Modal, PromptDialog } from '../components/Dialog'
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
  canvasNote: CanvasNoteNode
}

type KindFilter = 'all' | 'doc' | 'sheet' | 'pdf' | 'cad' | 'image' | 'video'

const KIND_FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'doc', label: '文档' },
  { id: 'sheet', label: '表格' },
  { id: 'pdf', label: 'PDF' },
  { id: 'cad', label: '图纸' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' }
]

function kindMatches(kind: FileNode['kind'], filter: KindFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'doc') return kind === 'word' || kind === 'text' || kind === 'code'
  if (filter === 'sheet') return kind === 'excel'
  return kind === filter
}

const BRANCH_COLORS = [
  '#f0b86e',
  '#6ea8fe',
  '#3ddc97',
  '#c084fc',
  '#f87171',
  '#2dd4bf',
  '#facc15',
  '#fb923c'
]

function branchColorForIndex(index: number): string {
  return BRANCH_COLORS[index % BRANCH_COLORS.length]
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

function CanvasControls({ onHelp }: { onHelp: () => void }): React.JSX.Element {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const [zoom, setZoom] = useState(1)

  useOnViewportChange({
    onChange: (viewport) => setZoom(viewport.zoom)
  })

  return (
    <div className="canvas-controls">
      <button
        className="icon-btn"
        title="缩小"
        onClick={() => void zoomOut(smoothViewportOptions(SMOOTH_ZOOM_DURATION))}
      >
        <Minus size={14} />
      </button>
      <span className="canvas-zoom-label">{Math.round(zoom * 100)}%</span>
      <button
        className="icon-btn"
        title="放大"
        onClick={() => void zoomIn(smoothViewportOptions(SMOOTH_ZOOM_DURATION))}
      >
        <Plus size={14} />
      </button>
      <div className="mx-0.5 h-4 w-px bg-white/10" />
      <button className="icon-btn" title="快捷键" onClick={onHelp}>
        <CircleHelp size={13.5} />
      </button>
      <button
        className="icon-btn"
        title="适应画布"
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
  const focusPath = useAppStore((s) => s.focusPath)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const searchResults = useAppStore((s) => s.searchResults)
  const focusDir = useAppStore((s) => s.focusDir)
  const setFocusDir = useAppStore((s) => s.setFocusDir)
  const focusUp = useAppStore((s) => s.focusUp)
  const projectData = useAppStore((s) => s.projectData)
  const selectNode = useAppStore((s) => s.selectNode)
  const setSelection = useAppStore((s) => s.setSelection)
  const previewFile = useAppStore((s) => s.previewFile)
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const selectAllVisible = useAppStore((s) => s.selectAllVisible)
  const createFolderAt = useAppStore((s) => s.createFolderAt)
  const collapseAll = useAppStore((s) => s.collapseAll)
  const addReference = useAppStore((s) => s.addReference)
  const removeReference = useAppStore((s) => s.removeReference)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const moveNodesTo = useAppStore((s) => s.moveNodesTo)
  const addNote = useAppStore((s) => s.addNote)
  const updateNote = useAppStore((s) => s.updateNote)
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
  const [canvasMenu, setCanvasMenu] = useState<{ x: number; y: number } | null>(null)
  const [batchMenu, setBatchMenu] = useState<{ x: number; y: number } | null>(null)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  const [dragSourceNode, setDragSourceNode] = useState<FileNode | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [stackView, setStackView] = useState<VersionStackView | null>(null)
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

  const nodeMeta = useMemo(() => projectData?.nodeMeta ?? {}, [projectData?.nodeMeta])
  const versionMap = useMemo(
    () => buildVersionMap(childrenByDir, nodeMeta),
    [childrenByDir, nodeMeta]
  )

  const versionStacks = useMemo(
    () => buildVersionStacks(childrenByDir, versionMap, nodeMeta),
    [childrenByDir, versionMap, nodeMeta]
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
    if (kindFilter === 'all') return childrenWithRefs
    const match = (node: FileNode): boolean => {
      if (node.isDirectory && !node.path.startsWith('stack:')) return true
      const stack = versionStacks.stackById.get(node.path)
      if (stack) {
        return stack.members.some((member) => kindMatches(member.node.kind, kindFilter))
      }
      return kindMatches(node.kind, kindFilter)
    }
    const result: Record<string, FileNode[]> = {}
    for (const [dir, list] of Object.entries(childrenWithRefs)) {
      result[dir] = list.filter(match)
    }
    return result
  }, [childrenWithRefs, kindFilter, versionStacks.stackById])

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
    for (const [dir, list] of Object.entries(childrenByDir)) {
      if (list.length < 4) continue
      const images = list.filter((node) => node.kind === 'image').length
      if (images / list.length >= 0.6) result.add(dir)
    }
    return result
  }, [childrenByDir])

  const fullLayout = useMemo(
    () => (rootNode ? buildLayout(rootNode, filteredChildren, expandedDirs, loadingDirs) : null),
    [rootNode, filteredChildren, expandedDirs, loadingDirs]
  )

  const focusRoot = useMemo(() => {
    if (!rootNode) return null
    if (!focusDir) return rootNode
    return fullLayout?.byPath.get(focusDir)?.node ?? null
  }, [rootNode, focusDir, fullLayout])

  const layout = useMemo(
    () =>
      focusRoot
        ? buildLayout(focusRoot, filteredChildren, expandedDirs, loadingDirs, Boolean(focusDir))
        : null,
    [focusRoot, focusDir, filteredChildren, expandedDirs, loadingDirs]
  )

  const handleCreateAction = useCallback(
    async (action: (typeof NODE_CREATE_ACTIONS)[number]) => {
      const current = addMenu
      if (!current) return
      setAddMenu(null)
      const source = current.node
      if (action.kind === 'note') {
        const item = layout?.byPath.get(source.path)
        let x: number
        let y: number
        if (item) {
          x = item.x + item.width + 90
          y = item.y + Math.max(0, (item.height - 76) / 2)
        } else {
          const rect = flowHostRef.current?.getBoundingClientRect()
          const center = screenToFlowPosition({
            x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
            y: rect ? rect.top + rect.height / 2 : window.innerHeight / 2
          })
          x = center.x - 110
          y = center.y - 38
        }
        const note = addNote({
          text: '',
          color: '#f0b86e',
          x: Math.round(x),
          y: Math.round(y)
        })
        if (note) setNoteEditing(note)
        return
      }
      const targetDir = source.isDirectory ? source.path : source.parentPath
      if (!targetDir) return
      await createItemAt(targetDir, action.kind)
    },
    [addMenu, layout, screenToFlowPosition, addNote, createItemAt]
  )

  const overview = useMemo(() => {
    if (!rootNode) return { folders: 0, files: 0 }
    const children = childrenByDir[rootNode.path] ?? []
    return {
      folders: children.filter((child) => child.isDirectory).length,
      files: children.filter((child) => !child.isDirectory).length
    }
  }, [rootNode, childrenByDir])

  const baseLayoutPath = focusRoot?.path ?? rootNode?.path ?? ''
  const selectableEntries = useMemo(() => {
    if (!layout) return []
    return collectSelectableEntries(layout, baseLayoutPath, (layoutId) => {
      const entry = referenceEntries.get(layoutId)
      return entry
        ? { targetPath: entry.reference.targetPath, targetNode: entry.targetNode }
        : undefined
    })
  }, [layout, baseLayoutPath, referenceEntries])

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
        map.set(item.node.path, '#3ddc97')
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

  const flowNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || !rootNode) return []
    const basePath = focusRoot?.path ?? rootNode.path
    return layout.nodes.map((item) => {
      const stack = versionStacks.stackById.get(item.node.path)
      const reference = referenceEntries.get(item.node.path)
      const realNode = stack?.representative ?? reference?.targetNode ?? item.node
      const version = versionMap.get(item.node.path)
      const isProjectRoot = item.node.path === rootNode.path && !focusDir
      const branchColor = branchColorMap.get(item.node.path) ?? '#6ea8fe'
      const selected = stack
        ? stack.members.some((member) => selectedPaths.includes(member.node.path))
        : reference
          ? selectedPaths.includes(reference.reference.targetPath)
          : selectedPaths.includes(item.node.path)
      const referenceMissing = reference
        ? referenceStatus[reference.reference.targetPath]?.exists === false
        : false
      const rawChildCount = item.node.isDirectory
        ? (childrenByDir[item.node.path]?.length ?? item.childCount)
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
          ? summarizeChildren(childrenByDir[item.node.path])
          : undefined,
        searchMatch:
          searchPaths.has(item.node.path) ||
          Boolean(reference && searchPaths.has(reference.reference.targetPath)) ||
          Boolean(stack && stack.members.some((member) => searchPaths.has(member.node.path))),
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
  }, [layout, rootNode, focusRoot, focusDir, selectedPaths, overview, nodeMeta, versionMap, versionStacks.stackById, referenceEntries, referenceCountByDir, referenceStatus, childrenByDir, albumDirs, deliveredMtimes, dragEpoch, branchColorMap, searchPaths, handleQuickAction, handleOpenAddMenu])

  const noteFlowNodes = useMemo<TuluoFlowNode[]>(() => {
    return (projectData?.notes ?? []).map((note) => {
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
  }, [projectData?.notes])

  const allFlowNodes = useMemo(
    () => [...flowNodes, ...noteFlowNodes],
    [flowNodes, noteFlowNodes]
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
  const fitNowRef = useRef<() => void>(() => undefined)
  fitNowRef.current = () => {
    if (!layout || !rootNode) return
    void fitView({ padding: 0.22, ...smoothViewportOptions(SMOOTH_FIT_DURATION) })
  }
  const autoFitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoFitPendingRef = useRef(false)
  const initialFitDoneRef = useRef(false)
  const prevExpandedDirsRef = useRef(expandedDirs)
  const prevFocusDirRef = useRef(focusDir)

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
    autoFitPendingRef.current = false
    fitNowRef.current()
  }, [])

  const scheduleAutoFit = useCallback(
    (delay = 130) => {
      if (!initialFitDoneRef.current) return
      autoFitPendingRef.current = true
      if (autoFitTimerRef.current) clearTimeout(autoFitTimerRef.current)
      autoFitTimerRef.current = setTimeout(runScheduledFit, delay)
    },
    [runScheduledFit]
  )

  useEffect(() => {
    if (initialFitDoneRef.current) return
    if (projectLoading || focusPath || !layout || renderedNodes.length === 0) return
    const timer = setTimeout(
      () => {
        if (initialFitDoneRef.current) return
        initialFitDoneRef.current = true
        fitNowRef.current()
      },
      nodesInitialized ? 40 : 320
    )
    return () => clearTimeout(timer)
  }, [projectLoading, focusPath, layout, nodesInitialized, renderedNodes.length])

  useEffect(() => {
    if (!autoFitPendingRef.current) return
    scheduleAutoFit(120)
  }, [layout, loadingDirs, scheduleAutoFit])

  useEffect(() => {
    const previous = prevExpandedDirsRef.current
    prevExpandedDirsRef.current = expandedDirs
    if (previous === expandedDirs) return
    if (!initialFitDoneRef.current) return
    if (!canvasAutoFocus) return
    scheduleAutoFit(140)
  }, [expandedDirs, scheduleAutoFit, canvasAutoFocus])

  useEffect(() => {
    if (!canvasAutoFocus) cancelAutoFit()
  }, [canvasAutoFocus, cancelAutoFit])

  useEffect(() => {
    const previous = prevFocusDirRef.current
    prevFocusDirRef.current = focusDir
    if (previous === focusDir) return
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
      const color = branchColorMap.get(edge.target) ?? '#6ea8fe'
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: 'r',
        targetHandle: 'l',
        type: 'default',
        style: {
          stroke: active ? `${color}cc` : `${color}52`,
          strokeWidth: active ? 2 : 1.3
        }
      }
    })
  }, [layout, rootNode, selectedChain, branchColorMap])

  const onNodeClick: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (event, node) => {
      if (node.data.note) {
        setNoteEditing(node.data.note)
        return
      }
      if (node.data.stack) {
        setStackView(node.data.stack)
        return
      }
      const targetPath = node.data.reference?.targetPath ?? node.data.node.path
      if (event.shiftKey && selectionAnchor) {
        const range = rangeSelectionPaths(selectableEntries, selectionAnchor, targetPath)
        if (range) {
          setSelection(range, { anchor: selectionAnchor, active: targetPath })
          return
        }
      }
      const mode = event.metaKey || event.ctrlKey ? 'toggle' : 'single'
      selectNode(node.data.node, mode)
      if (mode === 'single' && !node.data.node.isDirectory) {
        previewFile(node.data.node, { keepSelection: true })
      }
    },
    [selectNode, setSelection, previewFile, selectionAnchor, selectableEntries]
  )

  const onNodeDoubleClick: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (_event, node) => {
      if (node.data.note) {
        setNoteEditing(node.data.note)
        return
      }
      if (node.data.stack) {
        previewFile(node.data.stack.representative)
        return
      }
      const target = node.data.node
      if (target.isDirectory) {
        void (async () => {
          await expandDirectory(target.path)
          setFocusDir(target.path)
        })()
        return
      }
      void window.tuluo.openFile(target.path).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
    },
    [expandDirectory, setFocusDir, previewFile, notify]
  )

  const onNodeContextMenu: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (event, node) => {
      event.preventDefault()
      if (node.data.note) {
        setNoteEditing(node.data.note)
        return
      }
      const targetPath = node.data.reference?.targetPath ?? node.data.node.path
      const stackSelected = Boolean(
        node.data.stack &&
          node.data.stack.members.some((member) => selectedPaths.includes(member.node.path))
      )
      if (selectedPaths.length > 1 && (selectedPaths.includes(targetPath) || stackSelected)) {
        setBatchMenu({ x: event.clientX, y: event.clientY })
        return
      }
      if (selectedPaths.length !== 1 || selectedPaths[0] !== targetPath) {
        if (node.data.reference) {
          setSelection([targetPath], { anchor: targetPath, active: targetPath })
        } else if (!node.data.stack) {
          selectNode(node.data.node, 'single')
        }
      }
      if (node.data.reference) {
        setReferenceMenu({ reference: node.data.reference, x: event.clientX, y: event.clientY })
        return
      }
      if (node.data.stack) {
        setStackView(node.data.stack)
        return
      }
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
        document.body.style.userSelect = previousUserSelect
      }

      const clearPreview = (): void => {
        if (marqueeRef.current) marqueeRef.current.style.display = 'none'
        for (const id of previewedIds) cardById.get(id)?.classList.remove('marquee-preview')
        previewedIds = new Set()
      }

      const onMove = (moveEvent: MouseEvent): void => {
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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      if (hasOpenOverlay()) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable)
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        const input = document.getElementById('project-search-input') as HTMLInputElement | null
        input?.focus()
        input?.select()
        return
      }
      if (typing || helpOpen) return
      if (event.key === '?') {
        event.preventDefault()
        setHelpOpen(true)
        return
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        focusSelectionOrAll()
        return
      }
      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase()
        if (event.shiftKey && key === 'n') {
          event.preventDefault()
          setNewFolderParent(focusRoot?.path ?? rootNode?.path ?? null)
          setNewFolderOpen(true)
          return
        }
        if (key === '0') {
          event.preventDefault()
          cancelAutoFit()
          void zoomTo(1, smoothViewportOptions(SMOOTH_ZOOM_DURATION))
          return
        }
        if (key === '=' || key === '+') {
          event.preventDefault()
          cancelAutoFit()
          void zoomIn(smoothViewportOptions(SMOOTH_ZOOM_DURATION))
          return
        }
        if (key === '-') {
          event.preventDefault()
          cancelAutoFit()
          void zoomOut(smoothViewportOptions(SMOOTH_ZOOM_DURATION))
          return
        }
        return
      }
      if (event.altKey) {
        if (event.key === 'ArrowLeft' && focusDir) {
          event.preventDefault()
          focusUp()
        }
        return
      }
      if (event.key === 'F5') {
        event.preventDefault()
        if (currentProjectId) {
          void (async () => {
            const ok = await refreshProject()
            if (ok) notify('success', '项目已刷新')
          })()
        }
        return
      }

      if (event.key === 'Enter' && selectedPath) {
        event.preventDefault()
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
        return
      }

      const step = event.shiftKey ? 260 : 90
      let dx = 0
      let dy = 0
      if (event.key === 'ArrowLeft') dx = step
      else if (event.key === 'ArrowRight') dx = -step
      else if (event.key === 'ArrowUp') dy = step
      else if (event.key === 'ArrowDown') dy = -step
      else return
      event.preventDefault()
      cancelAutoFit()
      const viewport = getViewport()
      void setViewport({ ...viewport, x: viewport.x + dx, y: viewport.y + dy }, { duration: 0 })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    helpOpen,
    selectedPath,
    versionStacks,
    referenceEntries,
    layout,
    expandDirectory,
    setFocusDir,
    getViewport,
    setViewport,
    zoomIn,
    zoomOut,
    zoomTo,
    focusRoot,
    rootNode,
    focusDir,
    focusUp,
    currentProjectId,
    refreshProject,
    notify,
    cancelAutoFit,
    focusSelectionOrAll
  ])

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

  const addNoteAtCenter = useCallback(() => {
    const rect = flowHostRef.current?.getBoundingClientRect()
    const centerX = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
    const centerY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2
    const position = screenToFlowPosition({
      x: centerX - 110,
      y: centerY - 40
    })
    const note = addNote({
      text: '',
      color: '#f0b86e',
      x: Math.round(position.x),
      y: Math.round(position.y)
    })
    if (note) setNoteEditing(note)
  }, [addNote, screenToFlowPosition])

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
      <DragTargetContext.Provider value={dragTargetPath}>
        <div
          ref={flowHostRef}
          className={`canvas-flow-host ${draggingNode ? 'is-dragging' : ''}`}
          onPointerDownCapture={() => cancelAutoFit()}
          onWheelCapture={() => cancelAutoFit()}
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
            onMouseDown={onPaneMouseDown}
            onPaneContextMenu={onPaneContextMenu}
            onPaneClick={() => {
              setMenu(null)
              setBatchMenu(null)
              setAddMenu(null)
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
            <Background variant={BackgroundVariant.Dots} gap={26} size={1.1} color="#2a3242" />
            {layout.nodes.length > 2 && layout.nodes.length <= 800 ? (
              <MiniMap
                pannable
                zoomable
                nodeColor={(node: Node) => {
                  const data = node.data as TuluoNodeData
                  return data.node?.isDirectory ? '#f0b86e' : '#6ea8fe'
                }}
                maskColor="rgba(14,17,22,0.62)"
                style={{ right: 14, bottom: 56, width: 150, height: 96 }}
              />
            ) : null}
            <CanvasControls onHelp={() => setHelpOpen(true)} />
          </ReactFlow>
        </div>
      </DragTargetContext.Provider>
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
      <BatchBar />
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
        />
      ) : null}
      {addMenu ? (
        <MenuSurface x={addMenu.x} y={addMenu.y} onClose={() => setAddMenu(null)}>
          <div className="context-title" title={addMenu.node.path}>
            {addMenu.node.isDirectory
              ? `在「${addMenu.node.name}」中新建`
              : `在「${
                  addMenu.node.parentPath.split(/[\\/]/).filter(Boolean).pop() ?? '文件夹'
                }」中新建`}
          </div>
          {!addMenu.node.isDirectory ? (
            <div className="px-2.5 pb-1 text-[9.5px] text-dim">
              与「{addMenu.node.name}」同目录
            </div>
          ) : null}
          {NODE_CREATE_ACTIONS.filter(
            (action) =>
              action.kind !== 'note' &&
              (!action.folderOnly || addMenu.node.isDirectory)
          ).map((action) => {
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
        </MenuSurface>
      ) : null}
      <NodeDialogs dialog={nodeDialog} onClose={() => setNodeDialog(null)} />
      <NodeInfoModal node={infoNode} onClose={() => setInfoNode(null)} />
      <VersionStackDialog stack={stackView} onClose={() => setStackView(null)} />
      <Modal
        open={helpOpen}
        title="画布快捷键"
        width={560}
        onClose={() => setHelpOpen(false)}
      >
        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {[
            ['单击节点', '预览文件 / 选中文件夹'],
            ['双击文件', '用系统应用打开'],
            ['双击文件夹', '进入这一层'],
            ['Enter', '打开选中文件 / 进入选中文件夹'],
            ['F', '聚焦选中节点；未选中时聚焦全部节点'],
            ['空格', '预览选中的文件'],
            ['左键拖空白', '框选（拖动时实时高亮）'],
            ['Ctrl / Cmd + 单击', '增加或取消选择'],
            ['Shift + 单击', '从当前节点连选到点击处'],
            ['Ctrl + A', '全选可见节点'],
            ['Esc', '取消框选 / 清空选择 / 返回上一层'],
            ['中键拖动', '平移画布'],
            ['空格 + 左键拖动', '平移画布'],
            ['滚轮', '缩放画布'],
            ['方向键', '平移画布（Shift 加速）'],
            ['拖动节点到文件夹', '移动节点，松手后确认'],
            ['Alt + 拖动文件', '改为引用到目标文件夹，原文件不动'],
            ['节点悬浮按钮', '文件夹新建子文件夹；文件预览；更多菜单'],
            ['右键节点 / 空白', '节点菜单 / 画布菜单（含展开一层、收起全部）'],
            ['Ctrl + Z / Ctrl + Y', '撤销 / 重做'],
            ['Ctrl + F', '聚焦项目搜索框'],
            ['Ctrl + Shift + N', '在当前层新建文件夹'],
            ['F5', '刷新项目目录'],
            ['Ctrl + 0 / + / -', '重置 / 放大 / 缩小'],
            ['Alt + ←', '返回上一级目录'],
            ['Ctrl + K', '命令面板'],
            ['Ctrl + Space', '全局搜索']
          ].map(([keys, action]) => (
            <div
              key={keys}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2"
            >
              <span className="text-[10.5px] text-text">{keys}</span>
              <span className="text-right text-[10px] text-dim">{action}</span>
            </div>
          ))}
        </div>
      </Modal>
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
              addNoteAtCenter()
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
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'move' }))
              setBatchMenu(null)
            }}
          >
            移动到…
          </button>
          <button
            className="context-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'color' }))
              setBatchMenu(null)
            }}
          >
            批量颜色
          </button>
          <button
            className="context-item"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('tuluo:batch-action', { detail: 'deliver' }))
              setBatchMenu(null)
            }}
          >
            打包交付
          </button>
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
      <button className="canvas-add-note" title="添加便签" onClick={addNoteAtCenter}>
        <StickyNote size={13} />
        便签
      </button>
      <PromptDialog
        open={Boolean(noteEditing)}
        title="便签"
        label="只保存在图络里，可以拖动位置"
        defaultValue={noteEditing?.text ?? ''}
        placeholder="写点项目说明、现场提醒…"
        confirmText="保存"
        multiline
        onClose={() => setNoteEditing(null)}
        onConfirm={(value) => {
          if (noteEditing) updateNote(noteEditing.id, { text: value })
          setNoteEditing(null)
        }}
      />
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 text-[10.5px] text-dim">
        左键框选 · Ctrl/Shift 多选 · F 聚焦选中/全部 · 中键或空格拖动平移 · ? 查看全部快捷键
      </div>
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
