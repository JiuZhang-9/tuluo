import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useOnViewportChange,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnNodeDrag,
  type ReactFlowInstance
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { CircleHelp, Maximize2, Minus, Plus, StickyNote } from 'lucide-react'
import { useAppStore } from '../store'
import type { CanvasNote, FileNode, ReferenceLink } from '@shared/types'
import { buildVersionMap } from '../lib/versions'
import { buildVersionStacks, type VersionStackView } from '../lib/versionStacks'
import { metaForNode } from '../lib/nodeMeta'
import { BatchBar } from './BatchBar'
import { CanvasContextMenu } from './ContextMenu'
import { VersionStackDialog } from './VersionStackDialog'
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
import { Modal, PromptDialog } from '../components/Dialog'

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
      <button className="icon-btn" title="缩小" onClick={() => void zoomOut({ duration: 150 })}>
        <Minus size={14} />
      </button>
      <span className="canvas-zoom-label">{Math.round(zoom * 100)}%</span>
      <button className="icon-btn" title="放大" onClick={() => void zoomIn({ duration: 150 })}>
        <Plus size={14} />
      </button>
      <div className="mx-0.5 h-4 w-px bg-white/10" />
      <button className="icon-btn" title="快捷键" onClick={onHelp}>
        <CircleHelp size={13.5} />
      </button>
      <button className="icon-btn" title="适应画布" onClick={() => void fitView({ padding: 0.2, duration: 250 })}>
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
  const focusPath = useAppStore((s) => s.focusPath)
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
  const addReference = useAppStore((s) => s.addReference)
  const removeReference = useAppStore((s) => s.removeReference)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const moveNodesTo = useAppStore((s) => s.moveNodesTo)
  const addNote = useAppStore((s) => s.addNote)
  const updateNote = useAppStore((s) => s.updateNote)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const clearFocus = useAppStore((s) => s.clearFocus)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const notify = useAppStore((s) => s.notify)
  const { setCenter, fitView, screenToFlowPosition, getViewport, setViewport } = useReactFlow()
  const [menu, setMenu] = useState<{ node: FileNode; x: number; y: number } | null>(null)
  const [referenceMenu, setReferenceMenu] = useState<{
    reference: ReferenceLink
    x: number
    y: number
  } | null>(null)
  const [noteEditing, setNoteEditing] = useState<CanvasNote | null>(null)
  const [canvasMenu, setCanvasMenu] = useState<{ x: number; y: number } | null>(null)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [dragSourceNode, setDragSourceNode] = useState<FileNode | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [stackView, setStackView] = useState<VersionStackView | null>(null)
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [referenceStatus, setReferenceStatus] = useState<
    Record<string, { exists: boolean; mtimeMs: number }>
  >({})
  const [filterSlot, setFilterSlot] = useState<HTMLElement | null>(null)
  const referenceMenuRef = useRef<HTMLDivElement>(null)
  const canvasMenuRef = useRef<HTMLDivElement>(null)
  const [dragTargetPath, setDragTargetPath] = useState<string | null>(null)
  const [dragEpoch, setDragEpoch] = useState(0)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const marqueeBase = useRef<string[]>([])
  const spaceHeld = useRef(false)

  useEffect(() => {
    setFilterSlot(document.getElementById('canvas-filter-slot'))
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code === 'Space') spaceHeld.current = true
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Space') spaceHeld.current = false
    }
    const onBlur = (): void => {
      spaceHeld.current = false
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

  const nodeMeta = projectData?.nodeMeta ?? {}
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

  useEffect(() => {
    if (!referenceMenu) return
    const onDown = (event: MouseEvent): void => {
      if (!referenceMenuRef.current?.contains(event.target as globalThis.Node)) {
        setReferenceMenu(null)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [referenceMenu])

  useEffect(() => {
    if (!canvasMenu) return
    const onDown = (event: MouseEvent): void => {
      if (!canvasMenuRef.current?.contains(event.target as globalThis.Node)) {
        setCanvasMenu(null)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [canvasMenu])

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

  const overview = useMemo(() => {
    if (!rootNode) return { folders: 0, files: 0 }
    const children = childrenByDir[rootNode.path] ?? []
    return {
      folders: children.filter((child) => child.isDirectory).length,
      files: children.filter((child) => !child.isDirectory).length
    }
  }, [rootNode, childrenByDir])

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
      const data: TuluoNodeData = {
        node: realNode,
        expanded: stack || reference ? false : item.expanded,
        loading: stack || reference ? false : item.loading,
        childCount: stack || reference
          ? null
          : item.node.isDirectory
            ? (childrenByDir[item.node.path]?.length ?? item.childCount ?? 0) +
              (referenceCountByDir.get(item.node.path) ?? 0)
            : item.childCount,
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
        missingReference: referenceMissing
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
  }, [layout, rootNode, focusRoot, focusDir, selectedPath, selectedPaths, overview, nodeMeta, versionMap, versionStacks.stackById, referenceEntries, referenceCountByDir, referenceStatus, childrenByDir, albumDirs, deliveredMtimes, dragEpoch, branchColorMap])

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

  const onInit = useCallback((instance: ReactFlowInstance<TuluoFlowNode>) => {
    requestAnimationFrame(() => {
      void instance.fitView({ padding: 0.22, duration: 200 })
    })
  }, [])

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
      if (event.shiftKey && selectedPath && layout) {
        const basePath = focusRoot?.path ?? rootNode?.path
        const visible = layout.nodes
          .filter(
            (item) =>
              item.node.path !== basePath && !item.node.path.startsWith('stack:')
          )
          .map(
            (item) => referenceEntries.get(item.node.path)?.reference.targetPath ?? item.node.path
          )
        const from = visible.indexOf(selectedPath)
        const to = visible.indexOf(targetPath)
        if (from >= 0 && to >= 0) {
          const [start, end] = from <= to ? [from, to] : [to, from]
          setSelection(visible.slice(start, end + 1))
          return
        }
      }
      const mode = event.metaKey || event.ctrlKey ? 'toggle' : 'single'
      selectNode(node.data.node, mode)
      if (mode === 'single' && !node.data.node.isDirectory) previewFile(node.data.node)
    },
    [
      selectNode,
      setSelection,
      previewFile,
      selectedPath,
      layout,
      focusRoot,
      rootNode,
      referenceEntries
    ]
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
    []
  )

  const onPaneContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    event.preventDefault()
    setCanvasMenu({ x: event.clientX, y: event.clientY })
  }, [])

  const onPaneMouseDown = useCallback(
    (event: React.MouseEvent) => {
      if (event.button !== 0 || spaceHeld.current) return
      event.preventDefault()
      const target = event.target as HTMLElement
      if (!target.closest('.react-flow__pane')) return
      if (target.closest('.react-flow__node')) return
      const startX = event.clientX
      const startY = event.clientY
      const additive = event.ctrlKey || event.metaKey || event.shiftKey
      marqueeBase.current = additive ? [...selectedPaths] : []
      const previousUserSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'

      const selectInRect = (left: number, top: number, width: number, height: number): void => {
        const paths: string[] = []
        document.querySelectorAll<HTMLElement>('.react-flow__node').forEach((element) => {
          if (element.classList.contains('react-flow__node-tuluoRoot')) return
          const id = element.getAttribute('data-id') ?? ''
          if (!id || id.startsWith('stack:') || id.startsWith('note:')) return
          const rect = element.getBoundingClientRect()
          if (
            rect.left < left + width &&
            rect.right > left &&
            rect.top < top + height &&
            rect.bottom > top
          ) {
            const reference = referenceEntries.get(id)
            paths.push(reference?.reference.targetPath ?? id)
          }
        })
        const next = additive
          ? [...new Set([...marqueeBase.current, ...paths])]
          : paths
        setSelection(next)
      }

      const previewInRect = (left: number, top: number, width: number, height: number): void => {
        document.querySelectorAll<HTMLElement>('.marquee-preview').forEach((element) => {
          element.classList.remove('marquee-preview')
        })
        if (width < 3 && height < 3) return
        document.querySelectorAll<HTMLElement>('.react-flow__node').forEach((element) => {
          if (element.classList.contains('react-flow__node-tuluoRoot')) return
          const id = element.getAttribute('data-id') ?? ''
          if (!id || id.startsWith('stack:') || id.startsWith('note:')) return
          const rect = element.getBoundingClientRect()
          if (
            rect.left < left + width &&
            rect.right > left &&
            rect.top < top + height &&
            rect.bottom > top
          ) {
            element.querySelector('.node-card')?.classList.add('marquee-preview')
          }
        })
      }

      const update = (clientX: number, clientY: number): { width: number; height: number } => {
        const left = Math.min(startX, clientX)
        const top = Math.min(startY, clientY)
        const width = Math.abs(clientX - startX)
        const height = Math.abs(clientY - startY)
        const box = marqueeRef.current
        if (box) {
          if (width >= 3 || height >= 3) {
            box.style.display = 'block'
            box.style.left = `${left}px`
            box.style.top = `${top}px`
            box.style.width = `${width}px`
            box.style.height = `${height}px`
          } else {
            box.style.display = 'none'
          }
        }
        previewInRect(left, top, width, height)
        return { width, height }
      }

      const clearPreview = (): void => {
        if (marqueeRef.current) marqueeRef.current.style.display = 'none'
        document.querySelectorAll<HTMLElement>('.marquee-preview').forEach((element) => {
          element.classList.remove('marquee-preview')
        })
      }

      const onMove = (moveEvent: MouseEvent): void => {
        update(moveEvent.clientX, moveEvent.clientY)
      }
      const onUp = (upEvent: MouseEvent): void => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('keydown', onKey, true)
        document.body.style.userSelect = previousUserSelect
        const size = update(upEvent.clientX, upEvent.clientY)
        const left = Math.min(startX, upEvent.clientX)
        const top = Math.min(startY, upEvent.clientY)
        clearPreview()
        if (size.width < 4 && size.height < 4) {
          if (!additive) clearSelection()
          return
        }
        selectInRect(left, top, size.width, size.height)
      }
      const onKey = (keyEvent: KeyboardEvent): void => {
        if (keyEvent.key !== 'Escape') return
        keyEvent.preventDefault()
        keyEvent.stopPropagation()
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('keydown', onKey, true)
        document.body.style.userSelect = previousUserSelect
        clearPreview()
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('keydown', onKey, true)
    },
    [referenceEntries, selectedPaths, setSelection, clearSelection]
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

  const onNodeDragStart: OnNodeDrag<TuluoFlowNode> = useCallback((_event, node) => {
    setDragTargetPath(null)
    setDragSourceNode(node.data.note ? null : node.data.node)
  }, [])

  const onNodeDrag: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
      if (node.data.note) {
        setDragTargetPath(null)
        return
      }
      const target = findDropTarget(node)
      const next = target?.path ?? null
      setDragTargetPath((previous) => (previous === next ? previous : next))
    },
    [findDropTarget]
  )

  const onNodeDragStop: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
      setDragSourceNode(null)
      if (node.data.note) {
        updateNote(node.data.note.id, { x: node.position.x, y: node.position.y })
        return
      }
      const target = findDropTarget(node)
      setDragTargetPath(null)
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
      const topLevel = moving.filter(
        (item) =>
          item.path !== rootNode?.path &&
          !moving.some(
            (other) =>
              other.path !== item.path && other.isDirectory && isUnderPath(item.path, other.path)
          )
      )
      const valid = topLevel.filter(
        (item) => item.path !== target.path && item.parentPath !== target.path
      )
      setDragEpoch((value) => value + 1)
      const wantsMove = 'altKey' in _event && Boolean(_event.altKey)
      if (wantsMove) {
        if (valid.length === 1) void moveNodeTo(valid[0], target.path)
        else if (valid.length > 1) void moveNodesTo(valid, target.path)
      } else {
        for (const item of valid) addReference(item, target.path)
        if (valid.length > 0) void expandDirectory(target.path)
      }
    },
    [
      findDropTarget,
      layout,
      addReference,
      expandDirectory,
      moveNodeTo,
      moveNodesTo,
      rootNode,
      selectedPaths,
      updateNote
    ]
  )

  useEffect(() => {
    if (!layout || !currentProjectId) return
    const timer = setTimeout(() => {
      void fitView({ padding: 0.22, duration: 0 })
    }, 350)
    return () => clearTimeout(timer)
  }, [layout, currentProjectId, focusDir, fitView])

  useEffect(() => {
    const timer = setTimeout(() => {
      void fitView({ padding: 0.22, duration: 180 })
    }, 100)
    return () => clearTimeout(timer)
  }, [kindFilter, fitView])

  useEffect(() => {
    if (focusPath) setKindFilter('all')
  }, [focusPath])

  const focusHandled = useRef<string | null>(null)
  useEffect(() => {
    if (!focusPath) {
      focusHandled.current = null
      return
    }
    if (focusHandled.current === focusPath) return
    if (focusDir && !isUnderPath(focusPath, focusDir)) {
      setFocusDir(null)
      return
    }
    const stackId = versionStacks.stackByMember.get(focusPath)
    const item = layout?.byPath.get(focusPath) ?? (stackId ? layout?.byPath.get(stackId) : undefined)
    if (!item) return
    focusHandled.current = focusPath
    const timer = setTimeout(() => {
      void setCenter(item.x + item.width / 2, item.y + item.height / 2, {
        zoom: 1,
        duration: 420
      })
      clearFocus()
    }, 80)
    return () => clearTimeout(timer)
  }, [focusPath, focusDir, setFocusDir, layout, setCenter, clearFocus, versionStacks.stackByMember])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (typing || helpOpen) return
      if (event.key === '?') {
        event.preventDefault()
        setHelpOpen(true)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return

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
    notify
  ])

  const addNoteAtCenter = useCallback(() => {
    const position = screenToFlowPosition({
      x: window.innerWidth * 0.52,
      y: window.innerHeight * 0.52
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
        <ReactFlow
          nodes={allFlowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onInit={onInit}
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
          }}
          panOnDrag={[1]}
          panActivationKeyCode="Space"
          nodesConnectable={false}
          nodesFocusable={false}
          zoomOnDoubleClick={false}
          minZoom={0.12}
          maxZoom={1.8}
          onlyRenderVisibleElements={layout.nodes.length > 600}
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
      </DragTargetContext.Provider>
      {focusDir && breadcrumbs.length > 0 ? (
        <div className="canvas-breadcrumb">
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
                  onClick={() => setKindFilter(filter.id)}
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
        />
      ) : null}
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
            ['空格', '预览选中的文件'],
            ['左键拖空白', '框选（拖动时实时高亮）'],
            ['Ctrl / Cmd + 单击', '增加或取消选择'],
            ['Shift + 单击', '从当前节点连选到点击处'],
            ['Ctrl + A', '全选可见节点'],
            ['Esc', '取消框选 / 清空选择 / 返回上一级'],
            ['中键拖动', '平移画布'],
            ['空格 + 左键拖动', '平移画布'],
            ['滚轮', '缩放画布'],
            ['方向键', '平移画布（Shift 加速）'],
            ['拖动节点到文件夹', '引用，原文件不动'],
            ['Alt + 松手', '真正移动所选节点'],
            ['右键节点 / 空白', '节点菜单 / 画布菜单'],
            ['Ctrl + Z / Ctrl + Y', '撤销 / 重做'],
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
        <div
          ref={canvasMenuRef}
          className="context-menu"
          style={{
            left: Math.min(canvasMenu.x, window.innerWidth - 230),
            top: Math.min(canvasMenu.y, window.innerHeight - 190)
          }}
        >
          <button
            className="context-item"
            onClick={() => {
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
              selectAllVisible()
              setCanvasMenu(null)
            }}
          >
            全选可见节点
          </button>
          <div className="context-sep" />
          <button
            className="context-item"
            onClick={() => {
              void fitView({ padding: 0.22, duration: 220 })
              setCanvasMenu(null)
            }}
          >
            适应画布
          </button>
        </div>
      ) : null}
      {dragTargetPath ? (
        <div className="canvas-drag-hint">
          {dragSourceNode?.isDirectory
            ? `Alt 松手移动${dragCount > 1 ? ` ${dragCount} 项` : '文件夹'}到「${dragTargetName}」`
            : `松手引用${dragCount > 1 ? ` ${dragCount} 项` : ''}到「${dragTargetName}」· 原文件不移动 · Alt 移动`}
        </div>
      ) : null}
      <PromptDialog
        open={newFolderOpen}
        title="新建文件夹"
        label={`在「${(focusRoot ? focusRoot.name : rootNode.name)}」里创建`}
        defaultValue="新建文件夹"
        confirmText="创建"
        onClose={() => setNewFolderOpen(false)}
        onConfirm={(value) => {
          void createFolderAt(focusRoot?.path ?? rootNode.path, value)
        }}
      />
      {referenceMenu ? (
        <div
          ref={referenceMenuRef}
          className="context-menu"
          style={{
            left: Math.min(referenceMenu.x, window.innerWidth - 240),
            top: Math.min(referenceMenu.y, window.innerHeight - 180)
          }}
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
        </div>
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
        左键框选 · Ctrl/Shift 多选 · 中键或空格拖动平移 · ? 查看全部快捷键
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
