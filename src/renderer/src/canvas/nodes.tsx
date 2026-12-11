import { createContext, useContext } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { ChevronRight, Images, Loader2, Network, StickyNote } from 'lucide-react'
import type { FileNode, NodeMeta } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { useAppStore } from '../store'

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
  branchColor?: string
  dateLabel?: string
  isFocusRoot?: boolean
}

export interface TuluoGroupData extends Record<string, unknown> {
  label: string
  count: number
}

export type TuluoFlowNode = Node<TuluoNodeData, 'tuluoRoot' | 'tuluoNode'>

export type TuluoGroupFlowNode = Node<TuluoGroupData, 'versionGroup'>

export const DragTargetContext = createContext<string | null>(null)

export function VersionGroupNode({ data }: NodeProps<TuluoGroupFlowNode>): React.JSX.Element {
  return (
    <div className="version-group-box">
      <span className="version-group-label">
        {data.label} · {data.count}
      </span>
    </div>
  )
}

export function RootNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { node, selected, overview } = data
  const dragTarget = useContext(DragTargetContext)
  const dropActive = dragTarget === node.path

  return (
    <div
      className={`node-root ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''}`}
      title={node.path}
    >
      <div className="relative z-10 flex items-center gap-2.5">
        <div className="grid h-8 w-8 flex-none place-items-center rounded-lg border border-accent/20 bg-accent/10">
          <Network size={16} className="text-accent" strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold tracking-wide text-text">
            {node.name}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-dim">
            <b className="font-medium text-muted">{overview?.folders ?? 0}</b> 个文件夹 ·{' '}
            <b className="font-medium text-muted">{overview?.files ?? 0}</b> 个文件
          </div>
        </div>
        <span className="badge flex-none">项目</span>
      </div>

      <Handle type="source" position={Position.Right} id="r" />
    </div>
  )
}

export function EntryNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const {
    node,
    selected,
    expanded,
    loading,
    childCount,
    meta,
    versionLabel,
    versionCount,
    isFinal,
    album,
    changedSinceDelivery,
    branchColor,
    dateLabel,
    isFocusRoot
  } = data
  const toggleDir = useAppStore((s) => s.toggleDir)
  const dragTarget = useContext(DragTargetContext)
  const dropActive = node.isDirectory && dragTarget === node.path

  const isFolder = node.isDirectory
  const accent = meta?.color ?? (isFocusRoot ? '#3ddc97' : branchColor)
  const count = childCount ?? null

  return (
    <div
      className={`node-card ${isFolder ? 'folder' : ''} ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''} ${isFocusRoot ? 'focus-root' : ''}`}
      title={meta?.note ? `${node.name}\n备注：${meta.note}` : node.path}
      style={
        accent
          ? { borderColor: `${accent}${meta?.color ? '66' : '2e'}` }
          : undefined
      }
    >
      {accent ? (
        <span
          className="node-accent"
          style={{ background: accent }}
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
        <KindIcon
          kind={node.kind}
          size={isFolder ? 14.5 : 14}
          className="flex-none"
          color={isFolder ? accent : undefined}
        />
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
      {dateLabel ? <span className="node-date">{dateLabel}</span> : null}
      {isFolder && count !== null ? (
        <span className={`node-count ${count === 0 && expanded ? 'empty' : ''}`}>
          {count === 0 && expanded ? '空' : count}
        </span>
      ) : null}

      <Handle type="target" position={Position.Left} id="l" />
      {isFolder ? <Handle type="source" position={Position.Right} id="r" /> : null}
    </div>
  )
}
