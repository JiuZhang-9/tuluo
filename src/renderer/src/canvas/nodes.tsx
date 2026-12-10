import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { ChevronRight, Loader2, Network } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { formatBytes, shortenPath } from '../lib/format'
import { useAppStore } from '../store'

export interface TuluoNodeData extends Record<string, unknown> {
  node: FileNode
  expanded: boolean
  loading: boolean
  childCount: number | null
  selected: boolean
  overview?: { folders: number; files: number }
}

export type TuluoFlowNode = Node<TuluoNodeData, 'tuluoRoot' | 'tuluoNode'>

export function RootNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { node, selected, overview } = data
  return (
    <div className={`node-root ${selected ? 'selected' : ''}`} title={node.path}>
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
  const { node, selected, expanded, loading, childCount } = data
  const toggleDir = useAppStore((s) => s.toggleDir)

  const isFolder = node.isDirectory
  const meta = loading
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
      className={`node-card ${isFolder ? 'folder' : ''} ${selected ? 'selected' : ''}`}
      title={node.path}
    >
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

      <KindIcon kind={node.kind} size={isFolder ? 14.5 : 14} className="flex-none" />

      <span className="node-name">{node.name}</span>
      {meta ? <span className="node-meta">{meta}</span> : null}

      <Handle type="target" position={Position.Left} id="l" />
      {isFolder ? <Handle type="source" position={Position.Right} id="r" /> : null}
    </div>
  )
}
