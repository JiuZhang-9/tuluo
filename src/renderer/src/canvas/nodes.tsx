import { useState } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { ChevronRight, Images, Loader2, Network, StickyNote } from 'lucide-react'
import type { FileNode, NodeMeta } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { formatBytes, shortenPath } from '../lib/format'
import { useAppStore } from '../store'
import { clearDraggedNode, getDraggedNode, setDraggedNode } from './drag'

export interface TuluoNodeData extends Record<string, unknown> {
  node: FileNode
  expanded: boolean
  loading: boolean
  childCount: number | null
  selected: boolean
  meta?: NodeMeta
  versionLabel?: string
  versionCount?: number
  isFinal?: boolean
  album?: boolean
  changedSinceDelivery?: boolean
  overview?: { folders: number; files: number }
}

export interface TuluoGroupData extends Record<string, unknown> {
  label: string
  count: number
}

export type TuluoFlowNode = Node<TuluoNodeData, 'tuluoRoot' | 'tuluoNode'>

export type TuluoGroupFlowNode = Node<TuluoGroupData, 'versionGroup'>

export function VersionGroupNode({ data }: NodeProps<TuluoGroupFlowNode>): React.JSX.Element {
  return (
    <div className="version-group-box">
      <span className="version-group-label">
        {data.label} · {data.count}
      </span>
    </div>
  )
}

function isUnderPath(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes(String.fromCharCode(92)) ? String.fromCharCode(92) : '/'
  return child.startsWith(`${parent}${separator}`)
}

export function RootNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { node, selected, overview } = data
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const [dropActive, setDropActive] = useState(false)

  const acceptsDrop = (event: React.DragEvent): boolean =>
    event.dataTransfer.types.includes('text/tuluo-path')

  return (
    <div
      className={`node-root ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''}`}
      title={node.path}
      onDragOver={(event) => {
        if (!acceptsDrop(event)) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        setDropActive(true)
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(event) => {
        if (!acceptsDrop(event)) return
        event.preventDefault()
        event.stopPropagation()
        setDropActive(false)
        const dragged = getDraggedNode()
        clearDraggedNode()
        if (!dragged || dragged.path === node.path) return
        if (dragged.isDirectory && isUnderPath(node.path, dragged.path)) return
        void moveNodeTo(dragged, node.path)
      }}
    >
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-8 w-8 flex-none place-items-center rounded-lg border border-accent/20 bg-accent/10">
            <Network size={16} className="text-accent" strokeWidth={1.9} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold tracking-wide text-text">
              {node.name}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-dim">
              {shortenPath(node.path, 44)}
            </div>
          </div>
        </div>
        <span className="badge flex-none">项目</span>
      </div>

      <div className="relative z-10 flex items-center gap-3 text-[10.5px] text-muted">
        <span>
          <b className="font-semibold text-text">{overview?.folders ?? 0}</b> 个文件夹
        </span>
        <span className="h-2.5 w-px bg-white/10" />
        <span>
          <b className="font-semibold text-text">{overview?.files ?? 0}</b> 个文件
        </span>
        <span className="ml-auto text-[10px] text-dim">双击文件夹展开</span>
      </div>

      <Handle type="source" position={Position.Right} id="r" />
    </div>
  )
}

export function EntryNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { node, selected, expanded, loading, childCount, meta, versionLabel, versionCount, isFinal, album, changedSinceDelivery } =
    data
  const toggleDir = useAppStore((s) => s.toggleDir)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const [dropActive, setDropActive] = useState(false)

  const acceptsDrop = (event: React.DragEvent): boolean =>
    node.isDirectory && event.dataTransfer.types.includes('text/tuluo-path')

  const isFolder = node.isDirectory
  const metaText = loading
    ? '…'
    : isFolder
      ? childCount === null
        ? ''
        : childCount === 0 && expanded
          ? '空'
          : String(childCount)
      : formatBytes(node.size)

  return (
    <div
      className={`node-card ${isFolder ? 'folder' : ''} ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''}`}
      title={meta?.note ? `${node.name}\n备注：${meta.note}` : node.path}
      style={meta?.color && !selected ? { borderColor: `${meta.color}66` } : undefined}
      draggable
      onDragStart={(event) => {
        event.stopPropagation()
        event.dataTransfer.setData('text/tuluo-path', node.path)
        event.dataTransfer.effectAllowed = 'move'
        setDraggedNode(node)
      }}
      onDragEnd={() => clearDraggedNode()}
      onDragOver={(event) => {
        if (!acceptsDrop(event)) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        setDropActive(true)
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(event) => {
        if (!acceptsDrop(event)) return
        event.preventDefault()
        event.stopPropagation()
        setDropActive(false)
        const dragged = getDraggedNode()
        clearDraggedNode()
        if (!dragged || dragged.path === node.path) return
        if (dragged.isDirectory && isUnderPath(node.path, dragged.path)) return
        void moveNodeTo(dragged, node.path)
      }}
    >
      {meta?.color ? (
        <span
          className="absolute left-0 top-1/2 h-3.5 w-[3px] -translate-y-1/2 rounded-full"
          style={{ background: meta.color }}
        />
      ) : null}

      {isFolder ? (
        <button
          className={`node-chevron ${expanded ? 'open' : ''}`}
          aria-label={expanded ? '收起文件夹' : '展开文件夹'}
          onClick={(event) => {
            event.stopPropagation()
            void toggleDir(node)
          }}
        >
          {loading ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <ChevronRight size={13} strokeWidth={2.1} />
          )}
        </button>
      ) : (
        <span className="w-[16px] flex-none" />
      )}

      {node.kind === 'image' ? (
        <img
          className="node-thumb"
          src={window.tuluo.fileUrl(node.path)}
          alt=""
          loading="lazy"
          draggable={false}
        />
      ) : (
        <KindIcon kind={node.kind} size={isFolder ? 14.5 : 14} className="flex-none" />
      )}

      <span className="node-name">{node.name}</span>

      {album ? <Images size={10.5} className="flex-none text-blue/80" /> : null}
      {changedSinceDelivery ? (
        <span className="version-badge" style={{ borderColor: 'rgba(240,184,110,.35)', color: '#f0b86e' }} title="交付后又修改过">
          改
        </span>
      ) : null}

      {versionCount && versionCount > 1 ? (
        <span className={`version-badge ${isFinal ? 'final' : ''}`}>
          {isFinal ? '定稿' : versionLabel}
        </span>
      ) : null}

      {meta?.note ? <StickyNote size={10.5} className="flex-none text-amber/80" /> : null}
      {metaText ? <span className="node-meta">{metaText}</span> : null}

      <Handle type="target" position={Position.Left} id="l" />
      {isFolder ? <Handle type="source" position={Position.Right} id="r" /> : null}
    </div>
  )
}
