import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { Maximize2, Minus, Plus } from 'lucide-react'
import { useAppStore } from '../store'
import type { FileNode } from '@shared/types'
import { buildVersionMap } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { BatchBar } from './BatchBar'
import { CanvasContextMenu } from './ContextMenu'
import { buildLayout, type LayoutNode } from './layout'
import {
  DragTargetContext,
  EntryNode,
  RootNode,
  VersionGroupNode,
  type TuluoFlowNode,
  type TuluoGroupFlowNode,
  type TuluoNodeData
} from './nodes'

const nodeTypes = { tuluoRoot: RootNode, tuluoNode: EntryNode, versionGroup: VersionGroupNode }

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

function isUnderPath(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes('\\') ? '\\' : '/'
  return child.startsWith(`${parent}${separator}`)
}

function CanvasControls(): React.JSX.Element {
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
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const moveNodesTo = useAppStore((s) => s.moveNodesTo)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const clearFocus = useAppStore((s) => s.clearFocus)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const notify = useAppStore((s) => s.notify)
  const { setCenter, fitView } = useReactFlow()
  const [menu, setMenu] = useState<{ node: FileNode; x: number; y: number } | null>(null)
  const [dragTargetPath, setDragTargetPath] = useState<string | null>(null)
  const [dragEpoch, setDragEpoch] = useState(0)
  const fitDoneFor = useRef<string | null>(null)

  const nodeMeta = projectData?.nodeMeta ?? {}
  const versionMap = useMemo(
    () => buildVersionMap(childrenByDir, nodeMeta),
    [childrenByDir, nodeMeta]
  )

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
    () => (rootNode ? buildLayout(rootNode, childrenByDir, expandedDirs, loadingDirs) : null),
    [rootNode, childrenByDir, expandedDirs, loadingDirs]
  )

  const focusRoot = useMemo(() => {
    if (!rootNode) return null
    if (!focusDir) return rootNode
    return fullLayout?.byPath.get(focusDir)?.node ?? null
  }, [rootNode, focusDir, fullLayout])

  const layout = useMemo(
    () =>
      focusRoot
        ? buildLayout(focusRoot, childrenByDir, expandedDirs, loadingDirs, Boolean(focusDir))
        : null,
    [focusRoot, focusDir, childrenByDir, expandedDirs, loadingDirs]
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
    let current: string | undefined = selectedPath
    while (current) {
      chain.add(current)
      const currentNode: FileNode | undefined = layout.byPath.get(current)?.node
      current = currentNode?.parentPath || undefined
    }
    return chain
  }, [layout, selectedPath])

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
      const first = item.node.path.slice(basePath.length + 1).split(/[\\/]/)[0]
      const firstPath = `${basePath}${separator}${first}`
      map.set(item.node.path, branchColorForIndex(indexByPath.get(firstPath) ?? 0))
    }
    return map
  }, [layout, rootNode, focusRoot, childrenByDir])

  const flowNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || !rootNode) return []
    const basePath = focusRoot?.path ?? rootNode.path
    return layout.nodes.map((item) => {
      const version = versionMap.get(item.node.path)
      const isProjectRoot = item.node.path === rootNode.path && !focusDir
      const branchColor = branchColorMap.get(item.node.path) ?? '#6ea8fe'
      const data: TuluoNodeData = {
        node: item.node,
        expanded: item.expanded,
        loading: item.loading,
        childCount: item.childCount,
        selected: selectedPaths.includes(item.node.path),
        meta: metaForNode(nodeMeta, item.node),
        versionLabel: version?.label,
        versionCount: version?.count,
        isFinal: version?.isFinal,
        album: item.node.isDirectory && albumDirs.has(item.node.path),
        changedSinceDelivery:
          !item.node.isDirectory &&
          (deliveredMtimes.get(item.node.path) ?? 0) > 0 &&
          item.node.mtimeMs > (deliveredMtimes.get(item.node.path) ?? 0) + 500,
        overview: isProjectRoot ? overview : undefined,
        branchColor,
        dateLabel: compactDateTime(item.node.mtimeMs),
        isFocusRoot: Boolean(focusDir) && item.node.path === basePath
      }
      return {
        id: item.node.path,
        type: isProjectRoot ? 'tuluoRoot' : 'tuluoNode',
        position: { x: item.x, y: item.y },
        data,
        width: item.width,
        height: item.height,
        style: { width: item.width, height: item.height },
        draggable: item.node.path !== basePath,
        selectable: false,
        connectable: false,
        deletable: false,
        zIndex: 1
      }
    })
  }, [layout, rootNode, focusRoot, focusDir, selectedPath, selectedPaths, overview, nodeMeta, versionMap, albumDirs, deliveredMtimes, dragEpoch, branchColorMap])

  const groupNodes = useMemo<TuluoGroupFlowNode[]>(() => {
    if (!layout) return []
    const seen = new Set<string>()
    const result: TuluoGroupFlowNode[] = []
    for (const badge of versionMap.values()) {
      const paths = badge.members.map((member) => member.node.path)
      const key = [...paths].sort().join('|')
      if (seen.has(key)) continue
      seen.add(key)
      const members = paths
        .map((target) => layout.byPath.get(target))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
      if (members.length < 2) continue
      const minX = Math.min(...members.map((item) => item.x))
      const minY = Math.min(...members.map((item) => item.y))
      const maxX = Math.max(...members.map((item) => item.x + item.width))
      const maxY = Math.max(...members.map((item) => item.y + item.height))
      result.push({
        id: `group:${key}`,
        type: 'versionGroup',
        position: { x: minX - 10, y: minY - 12 },
        data: { label: '版本组', count: members.length },
        style: {
          width: maxX - minX + 20,
          height: maxY - minY + 22,
          pointerEvents: 'none'
        },
        zIndex: 0,
        draggable: false,
        selectable: false,
        connectable: false,
        deletable: false
      })
    }
    return result
  }, [layout, versionMap])

  const allNodes = useMemo(
    () => [...groupNodes, ...flowNodes] as unknown as TuluoFlowNode[],
    [groupNodes, flowNodes]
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
      const mode = event.metaKey || event.ctrlKey ? 'toggle' : event.shiftKey ? 'add' : 'single'
      selectNode(node.data.node, mode)
    },
    [selectNode]
  )

  const onNodeDoubleClick: NodeMouseHandler<TuluoFlowNode> = useCallback(
    (_event, node) => {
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
    [expandDirectory, setFocusDir, notify]
  )

  const onNodeContextMenu: NodeMouseHandler<TuluoFlowNode> = useCallback((event, node) => {
    event.preventDefault()
    setMenu({ node: node.data.node, x: event.clientX, y: event.clientY })
  }, [])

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

  const onNodeDragStart: OnNodeDrag<TuluoFlowNode> = useCallback(() => {
    setDragTargetPath(null)
  }, [])

  const onNodeDrag: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
      const target = findDropTarget(node)
      const next = target?.path ?? null
      setDragTargetPath((previous) => (previous === next ? previous : next))
    },
    [findDropTarget]
  )

  const onNodeDragStop: OnNodeDrag<TuluoFlowNode> = useCallback(
    (_event, node) => {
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
      if (valid.length === 0) return
      if (valid.length === 1) {
        void moveNodeTo(valid[0], target.path)
      } else {
        void moveNodesTo(valid, target.path)
      }
    },
    [findDropTarget, layout, moveNodeTo, moveNodesTo, rootNode, selectedPaths]
  )

  useEffect(() => {
    if (!layout || !currentProjectId) return
    const fitKey = `${currentProjectId}:${focusDir ?? 'root'}`
    if (fitDoneFor.current === fitKey) return
    const timer = setTimeout(() => {
      fitDoneFor.current = fitKey
      void fitView({ padding: 0.22, duration: 0 })
    }, 500)
    return () => clearTimeout(timer)
  }, [layout, currentProjectId, focusDir, fitView])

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
    const item = layout?.byPath.get(focusPath)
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
  }, [focusPath, focusDir, setFocusDir, layout, setCenter, clearFocus])

  if (!rootNode || !layout) {
    return <div className="grid h-full place-items-center text-[12px] text-dim">正在读取项目…</div>
  }

  return (
    <>
      <DragTargetContext.Provider value={dragTargetPath}>
        <ReactFlow
          nodes={allNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onInit={onInit}
          onNodeClick={onNodeClick}
          onNodeDoubleClick={onNodeDoubleClick}
          onNodeContextMenu={onNodeContextMenu}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          onPaneClick={() => {
            setMenu(null)
            clearSelection()
          }}
          nodesConnectable={false}
          elementsSelectable={false}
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
          <CanvasControls />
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
      <BatchBar />
      {menu ? (
        <CanvasContextMenu
          node={menu.node}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
        />
      ) : null}
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 text-[10.5px] text-dim">
        滚轮缩放 · 拖动节点到文件夹可移动 · 双击文件夹进入 · Esc 返回上一级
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
