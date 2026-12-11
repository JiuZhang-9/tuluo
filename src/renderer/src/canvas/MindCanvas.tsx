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
import { buildLayout } from './layout'
import { EntryNode, RootNode, type TuluoFlowNode, type TuluoNodeData } from './nodes'

const nodeTypes = { tuluoRoot: RootNode, tuluoNode: EntryNode }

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
  const projectData = useAppStore((s) => s.projectData)
  const selectNode = useAppStore((s) => s.selectNode)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const clearFocus = useAppStore((s) => s.clearFocus)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const notify = useAppStore((s) => s.notify)
  const { setCenter } = useReactFlow()
  const [menu, setMenu] = useState<{ node: FileNode; x: number; y: number } | null>(null)

  const nodeMeta = projectData?.nodeMeta ?? {}
  const versionMap = useMemo(
    () => buildVersionMap(childrenByDir, nodeMeta),
    [childrenByDir, nodeMeta]
  )

  const layout = useMemo(
    () => (rootNode ? buildLayout(rootNode, childrenByDir, expandedDirs, loadingDirs) : null),
    [rootNode, childrenByDir, expandedDirs, loadingDirs]
  )

  const overview = useMemo(() => {
    if (!rootNode) return { folders: 0, files: 0 }
    const children = childrenByDir[rootNode.path] ?? []
    return {
      folders: children.filter((child) => child.isDirectory).length,
      files: children.filter((child) => !child.isDirectory).length
    }
  }, [rootNode, childrenByDir])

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

  const flowNodes = useMemo<TuluoFlowNode[]>(() => {
    if (!layout || !rootNode) return []
    return layout.nodes.map((item) => {
      const version = versionMap.get(item.node.path)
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
        overview: item.node.path === rootNode.path ? overview : undefined
      }
      return {
        id: item.node.path,
        type: item.node.path === rootNode.path ? 'tuluoRoot' : 'tuluoNode',
        position: { x: item.x, y: item.y },
        data,
        width: item.width,
        height: item.height,
        style: { width: item.width, height: item.height },
        draggable: false,
        selectable: false,
        connectable: false,
        deletable: false
      }
    })
  }, [layout, rootNode, selectedPath, selectedPaths, overview, nodeMeta, versionMap])

  const flowEdges = useMemo<Edge[]>(() => {
    if (!layout) return []
    return layout.edges.map((edge) => {
      const active = selectedChain.has(edge.source) && selectedChain.has(edge.target)
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: 'r',
        targetHandle: 'l',
        type: 'default',
        style: {
          stroke: active ? 'rgba(61,220,151,0.62)' : 'rgba(110,168,254,0.22)',
          strokeWidth: active ? 2 : 1.3
        }
      }
    })
  }, [layout, selectedChain])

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
        void toggleDir(target)
        return
      }
      void window.tuluo.openFile(target.path).catch((error: unknown) => {
        notify('error', error instanceof Error ? error.message : '打开文件失败')
      })
    },
    [toggleDir, notify]
  )

  const onNodeContextMenu: NodeMouseHandler<TuluoFlowNode> = useCallback((event, node) => {
    event.preventDefault()
    setMenu({ node: node.data.node, x: event.clientX, y: event.clientY })
  }, [])

  const focusHandled = useRef<string | null>(null)
  useEffect(() => {
    if (!focusPath) {
      focusHandled.current = null
      return
    }
    if (focusHandled.current === focusPath) return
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
  }, [focusPath, layout, setCenter, clearFocus])

  if (!rootNode || !layout) {
    return <div className="grid h-full place-items-center text-[12px] text-dim">正在读取项目…</div>
  }

  return (
    <>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onInit={onInit}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneClick={() => {
          setMenu(null)
          clearSelection()
        }}
        nodesDraggable={false}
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
        滚轮缩放 · 拖动平移 · 单击预览 · 双击文件夹展开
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
