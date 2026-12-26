import {
  createContext,
  memo,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent
} from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  FolderPlus,
  Images,
  Layers,
  Link2,
  Loader2,
  MoreHorizontal,
  Network,
  Plus,
  StickyNote,
  X
} from 'lucide-react'
import type { CanvasNote, FileNode, NodeMeta, ReferenceLink } from '@shared/types'
import type { VersionStackView } from '../lib/versionStacks'
import { pageWindow } from '../lib/pagination'
import { KindIcon } from '../lib/fileIcons'
import { DIR_FILTER_OPTIONS } from '../lib/dirFilters'
import { DIR_FILTER_LABELS, useAppStore, type DirFilterKey } from '../store'

export type NodeQuickAction = 'menu' | 'preview' | 'new-folder'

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
  overview?: {
    folders: number
    files: number
    total?: number
    shown?: number
    page?: number
    totalPages?: number
  }
  branchColor?: string
  dateLabel?: string
  isFocusRoot?: boolean
  showTypeTab?: boolean
  stack?: VersionStackView
  reference?: ReferenceLink
  missingReference?: boolean
  note?: CanvasNote
  summary?: string
  searchMatch?: boolean
  manageStack?: (stack: VersionStackView) => void
  pager?: PagerInfo
  filterBar?: FilterBarInfo
  filtered?: boolean
  quickAction?: (
    action: NodeQuickAction,
    node: FileNode,
    event: ReactMouseEvent
  ) => void
  openAddMenu?: (node: FileNode, x: number, y: number) => void
}

export interface PagerInfo {
  dirPath: string
  page: number
  totalPages: number
  total: number
  pageSize: number
  loading: boolean
  onGoPage: (dirPath: string, page: number) => void
}

export interface FilterBarInfo {
  dirPath: string
  active: DirFilterKey | null
  loading: boolean
  total: number | null
  onSelect: (dirPath: string, key: DirFilterKey | 'all') => void
}

export interface TuluoGroupData extends Record<string, unknown> {
  label: string
  count: number
}

export type TuluoFlowNode = Node<
  TuluoNodeData,
  'tuluoRoot' | 'tuluoNode' | 'versionStack' | 'canvasNote' | 'tuluoPager' | 'tuluoFilter'
>

export type TuluoGroupFlowNode = Node<TuluoGroupData, 'versionGroup'>

export const DragTargetContext = createContext<string | null>(null)

function portDotStyle(color: string): CSSProperties {
  return { '--node-dot': color } as CSSProperties
}

const folderCountCache = new Map<string, { files: number; folders: number }>()

function NodeAddButton({
  node,
  onOpen
}: {
  node: FileNode
  onOpen?: (node: FileNode, x: number, y: number) => void
}): React.JSX.Element | null {
  const [dragging, setDragging] = useState(false)
  if (!onOpen) return null

  const openAt = (x: number, y: number): void => {
    onOpen(node, x, y)
  }

  return (
    <button
      type="button"
      className={`node-add-btn ${dragging ? 'dragging' : ''}`}
      title={
        node.isDirectory
          ? '点击或拖出：新建文件夹 / 文件 / 便签'
          : '文件操作：创建副本 / 压缩 / 打开方式…'
      }
      aria-label={node.isDirectory ? '添加节点' : '文件操作'}
      onPointerDown={(event) => {
        event.stopPropagation()
        event.preventDefault()
        const button = event.currentTarget
        const startX = event.clientX
        const startY = event.clientY
        let moved = false
        const previousCursor = document.body.style.cursor
        document.body.style.cursor = 'crosshair'
        setDragging(true)
        const cleanup = (): void => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          window.removeEventListener('pointercancel', onCancel)
          document.body.style.cursor = previousCursor
          setDragging(false)
        }
        const onMove = (moveEvent: PointerEvent): void => {
          if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 4) {
            moved = true
          }
        }
        const onUp = (upEvent: PointerEvent): void => {
          cleanup()
          if (moved) {
            openAt(upEvent.clientX, upEvent.clientY)
          } else {
            const rect = button.getBoundingClientRect()
            openAt(rect.right + 4, rect.top + rect.height / 2)
          }
        }
        const onCancel = (): void => cleanup()
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onCancel)
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          event.stopPropagation()
          const rect = event.currentTarget.getBoundingClientRect()
          openAt(rect.right + 4, rect.top + rect.height / 2)
        }
      }}
    >
      {node.isDirectory ? (
        <Plus size={12} strokeWidth={2.4} />
      ) : (
        <MoreHorizontal size={13} strokeWidth={2.1} />
      )}
    </button>
  )
}

export function VersionGroupNode({ data }: NodeProps<TuluoGroupFlowNode>): React.JSX.Element {
  return (
    <div className="version-group-box">
      <span className="version-group-label">
        {data.label} · {data.count}
      </span>
    </div>
  )
}

function VersionStackNodeInner({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { stack, selected, branchColor, manageStack, dateLabel } = data
  const dragTarget = useContext(DragTargetContext)
  const accent = branchColor ?? 'var(--accent-2)'
  if (!stack) return <div />
  const dropActive = dragTarget === stack.id

  return (
    <div
      className={`node-card version-stack ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''} ${data.searchMatch ? 'search-match' : ''}`}
      title={`${stack.representative.name} · ${stack.count} 个版本\n${stack.members.map((member) => member.node.name).join('\n')}`}
      style={{ borderColor: `color-mix(in srgb, ${accent} 32%, var(--node-border))` }}
    >
      <span className="node-accent" style={{ background: accent }} />
      <button
        type="button"
        className="stack-manage-btn nodrag nopan"
        title={`版本管理（${stack.count} 个版本）`}
        aria-label="版本管理"
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          event.preventDefault()
          manageStack?.(stack)
        }}
      >
        <Layers size={14.5} className="flex-none" style={{ color: accent }} />
      </button>
      <span className="node-main">
        <span className="node-name">{stack.representative.name}</span>
      </span>
      {dateLabel ? <span className="node-date">{dateLabel}</span> : null}
      <span className="stack-count">+{stack.count - 1}</span>
      <Handle type="target" position={Position.Left} id="l" style={portDotStyle(accent)} />
    </div>
  )
}

export const VersionStackNode = memo(
  VersionStackNodeInner,
  (previous, next) =>
    previous.data.stack === next.data.stack &&
    previous.data.selected === next.data.selected &&
    previous.data.branchColor === next.data.branchColor &&
    previous.data.dateLabel === next.data.dateLabel &&
    previous.data.searchMatch === next.data.searchMatch &&
    previous.data.manageStack === next.data.manageStack
)

export function PagerNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const pager = data.pager
  if (!pager) return <div />
  const { dirPath, page, totalPages, total, pageSize, loading, onGoPage } = pager
  const go = (target: number): void => {
    if (loading || target === page + 1) return
    onGoPage(dirPath, target - 1)
  }
  const slots = pageWindow(page + 1, totalPages)
  return (
    <div
      className={`canvas-pager nodrag nopan ${loading ? 'is-loading' : ''}`}
      role="navigation"
      aria-label={`文件夹分页，共 ${totalPages} 页`}
      title={`共 ${total} 项，每页 ${pageSize} 项`}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <span className="pager-total">共 {totalPages} 页</span>
      <button
        type="button"
        className="pager-btn"
        title="第一页"
        aria-label="第一页"
        disabled={loading || page <= 0}
        onClick={() => go(1)}
      >
        <ChevronsLeft size={12.5} />
      </button>
      <button
        type="button"
        className="pager-btn"
        title="上一页"
        aria-label="上一页"
        disabled={loading || page <= 0}
        onClick={() => go(page)}
      >
        <ChevronLeft size={12.5} />
      </button>
      {slots.map((slot) =>
        typeof slot === 'number' ? (
          <button
            key={slot}
            type="button"
            className={`pager-btn pager-num ${slot === page + 1 ? 'active' : ''}`}
            aria-label={`第 ${slot} 页`}
            aria-current={slot === page + 1 ? 'page' : undefined}
            disabled={loading}
            onClick={() => go(slot)}
          >
            {slot}
          </button>
        ) : (
          <span key={slot} className="pager-ellipsis" aria-hidden="true">
            …
          </span>
        )
      )}
      <button
        type="button"
        className="pager-btn"
        title="下一页"
        aria-label="下一页"
        disabled={loading || page >= totalPages - 1}
        onClick={() => go(page + 2)}
      >
        <ChevronRight size={12.5} />
      </button>
      <button
        type="button"
        className="pager-btn"
        title="最后一页"
        aria-label="最后一页"
        disabled={loading || page >= totalPages - 1}
        onClick={() => go(totalPages)}
      >
        <ChevronsRight size={12.5} />
      </button>
      {loading ? <Loader2 size={12} className="pager-spinner animate-spin" /> : null}
    </div>
  )
}

export function FolderFilterNode({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const bar = data.filterBar
  if (!bar) return <div />
  const { dirPath, active, loading, total, onSelect } = bar
  return (
    <div
      className={`canvas-folder-filter nodrag nopan ${active ? 'has-filter' : ''} ${
        loading ? 'is-loading' : ''
      }`}
      role="toolbar"
      aria-label="按文件类型筛选当前文件夹"
      title={
        active
          ? `当前筛选：${DIR_FILTER_LABELS[active]}${total !== null ? ` · ${total} 项` : ''}，再次点击取消`
          : '按文件类型筛选这个文件夹'
      }
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <span className="folder-filter-label">
        {active ? `筛选 · ${DIR_FILTER_LABELS[active]}` : '筛选'}
      </span>
      <div className="folder-filter-icons">
        {DIR_FILTER_OPTIONS.map(({ id, label, Icon }) => {
          const selected = active === id
          return (
            <button
              key={id}
              type="button"
              className={`folder-filter-btn ${selected ? 'active' : ''}`}
              aria-label={label}
              aria-pressed={selected}
              title={selected ? `${label}（点击取消筛选）` : label}
              disabled={loading}
              onClick={(event) => {
                event.stopPropagation()
                onSelect(dirPath, selected ? 'all' : id)
              }}
            >
              <Icon size={13.5} strokeWidth={1.9} />
            </button>
          )
        })}
      </div>
      {loading ? (
        <Loader2 size={12.5} className="folder-filter-spinner animate-spin" />
      ) : active ? (
        <span className="folder-filter-count">{total ?? 0} 项</span>
      ) : null}
    </div>
  )
}

function RootNodeInner({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const { node, selected, overview, openAddMenu } = data
  const dragTarget = useContext(DragTargetContext)
  const dropActive = dragTarget === node.path

  return (
    <div className="node-shell">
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
              {overview?.totalPages !== undefined && overview.totalPages > 1 ? (
                <>
                  共 <b className="font-medium text-muted">{overview.total}</b> 项 · 第{' '}
                  {(overview.page ?? 0) + 1}/{overview.totalPages} 页
                </>
              ) : overview?.total !== undefined &&
                overview.total > (overview.folders ?? 0) + (overview.files ?? 0) ? (
                <>
                  共 <b className="font-medium text-muted">{overview.total}</b> 项 · 画布显示前{' '}
                  {overview.shown ?? (overview.folders ?? 0) + (overview.files ?? 0)} 项
                </>
              ) : (
                <>
                  <b className="font-medium text-muted">{overview?.folders ?? 0}</b> 个文件夹 ·{' '}
                  <b className="font-medium text-muted">{overview?.files ?? 0}</b> 个文件
                </>
              )}
            </div>
          </div>
          <span className="badge flex-none">项目</span>
        </div>

        <Handle
          type="source"
          position={Position.Right}
          id="r"
          style={portDotStyle('var(--root-port-border)')}
        />
      </div>
      <span className="node-port-hover" aria-hidden="true" />
      <NodeAddButton node={node} onOpen={openAddMenu} />
    </div>
  )
}

export const RootNode = memo(
  RootNodeInner,
  (previous, next) =>
    previous.data.node === next.data.node &&
    previous.data.selected === next.data.selected &&
    previous.data.overview?.folders === next.data.overview?.folders &&
    previous.data.overview?.files === next.data.overview?.files &&
    previous.data.overview?.total === next.data.overview?.total &&
    previous.data.overview?.page === next.data.overview?.page &&
    previous.data.overview?.totalPages === next.data.overview?.totalPages &&
    previous.data.openAddMenu === next.data.openAddMenu
)

function CanvasNoteNodeInner({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
  const note = data.note
  const removeNote = useAppStore((s) => s.removeNote)
  if (!note) return <div />
  return (
    <div
      className="canvas-note"
      title="双击编辑便签"
      style={{
        borderColor: `${note.color}66`,
        background: `linear-gradient(180deg, ${note.color}1c, ${note.color}0d)`
      }}
    >
      <div className="canvas-note-pin" style={{ background: note.color }} />
      <div className={`canvas-note-text ${note.text ? '' : 'empty'}`}>
        {note.text || '双击编辑便签'}
      </div>
      <button
        className="canvas-note-close"
        title="删除便签"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          removeNote(note.id)
        }}
      >
        <X size={11} />
      </button>
    </div>
  )
}

export const CanvasNoteNode = memo(
  CanvasNoteNodeInner,
  (previous, next) => previous.data.note === next.data.note
)

function EntryNodeInner({ data }: NodeProps<TuluoFlowNode>): React.JSX.Element {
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
    isFocusRoot,
    showTypeTab,
    reference,
    missingReference,
    summary,
    searchMatch,
    filtered,
    quickAction,
    openAddMenu
  } = data
  const toggleDir = useAppStore((s) => s.toggleDir)
  const dragTarget = useContext(DragTargetContext)
  const dropActive = node.isDirectory && dragTarget === node.path

  const isFolder = node.isDirectory
  const accent = meta?.color ?? (isFocusRoot ? 'var(--accent)' : branchColor ?? 'var(--branch-1)')
  const customAccent = meta?.color || isFocusRoot
  const count = childCount ?? null
  const [folderHover, setFolderHover] = useState(false)
  const [folderCount, setFolderCount] = useState<{ files: number; folders: number } | null>(
    null
  )

  useEffect(() => {
    if (!isFolder || !folderHover) return
    const cacheKey = `${node.path}|${Math.round(node.mtimeMs)}`
    const cached = folderCountCache.get(cacheKey)
    if (cached) {
      setFolderCount(cached)
      return
    }
    let active = true
    void window.tuluo
      .folderInfo(node.path)
      .then((info) => {
        const summary = { files: info.files, folders: info.folders }
        folderCountCache.set(cacheKey, summary)
        if (active) setFolderCount(summary)
      })
      .catch(() => {
        if (active) setFolderCount(null)
      })
    return () => {
      active = false
    }
  }, [isFolder, folderHover, node.path, node.mtimeMs])

  const runQuick = (action: NodeQuickAction, event: ReactMouseEvent): void => {
    event.stopPropagation()
    event.preventDefault()
    quickAction?.(action, node, event)
  }

  return (
    <div
      className="node-shell"
      onPointerEnter={() => {
        if (isFolder) setFolderHover(true)
      }}
      onPointerLeave={() => {
        if (isFolder) setFolderHover(false)
      }}
    >
      {folderHover && isFolder ? (
        <div className="node-hover-tip" role="tooltip">
          {folderCount
            ? `文件夹内：${folderCount.files} 个文件${
                folderCount.folders > 0 ? ` · ${folderCount.folders} 个子文件夹` : ''
              }`
            : '正在统计文件数量…'}
        </div>
      ) : null}
      {showTypeTab ? (
        <span className="node-type-tab">{isFolder ? '文件夹' : '文件'}</span>
      ) : null}
      <div
        className={`node-card ${isFolder ? 'folder' : ''} ${selected ? 'selected' : ''} ${dropActive ? 'drop-target' : ''} ${isFocusRoot ? 'focus-root' : ''} ${searchMatch ? 'search-match' : ''}`}
        title={
          [
            node.name,
            isFolder && summary ? summary : '',
            meta?.note ? `备注：${meta.note}` : '',
            isFolder && summary?.includes('仅显示') ? '完整内容请在「文件树」视图中查看' : '',
            node.path
          ]
            .filter(Boolean)
            .join('\n')
        }
        style={
          customAccent
            ? { borderColor: `color-mix(in srgb, ${accent} 58%, var(--node-border))` }
            : undefined
        }
      >
        {customAccent ? <span className="node-accent" style={{ background: accent }} /> : null}

        {isFolder ? (
          <button
            className={`node-chevron ${expanded ? 'open' : ''}`}
            aria-label={expanded ? '收起文件夹' : '展开文件夹'}
            onPointerDown={(event) => event.stopPropagation()}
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

        <KindIcon
          kind={node.kind}
          size={isFolder ? 14.5 : 14}
          className="flex-none"
          color={isFolder ? (customAccent ? accent : undefined) : meta?.color}
        />

        <span className="node-main">
          <span className="node-name">{node.name}</span>
          {isFolder && summary ? <span className="node-sub">{summary}</span> : null}
        </span>

        {reference ? (
          <span className="flex-none text-blue/75" title="引用文件">
            <Link2 size={10.5} />
          </span>
        ) : null}
        {missingReference ? (
          <span
            className="version-badge"
            style={{ borderColor: 'color-mix(in srgb, var(--danger) 40%, transparent)', color: 'var(--danger)' }}
            title="原文件已不存在"
          >
            失效
          </span>
        ) : null}
        {album ? <Images size={10.5} className="flex-none text-blue/80" /> : null}
        {changedSinceDelivery ? (
          <span
            className="version-badge"
            style={{ borderColor: 'color-mix(in srgb, var(--warning) 40%, transparent)', color: 'var(--warning)' }}
            title="交付后又修改过"
          >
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
          <span className={`node-count ${count === 0 && expanded && !filtered ? 'empty' : ''}`}>
            {count === 0 && expanded && !filtered ? '空' : count}
          </span>
        ) : null}

        <span className="node-actions">
          {isFolder ? (
            <button
              className="node-action"
              title="新建子文件夹"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => runQuick('new-folder', event)}
            >
              <FolderPlus size={11.5} />
            </button>
          ) : (
            <button
              className="node-action"
              title="预览"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => runQuick('preview', event)}
            >
              <Eye size={11.5} />
            </button>
          )}
          <button
            className="node-action"
            title="更多操作"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => runQuick('menu', event)}
          >
            <MoreHorizontal size={12} />
          </button>
        </span>

        <Handle type="target" position={Position.Left} id="l" style={portDotStyle(accent)} />
        {isFolder ? (
          <Handle type="source" position={Position.Right} id="r" style={portDotStyle(accent)} />
        ) : null}
      </div>
      <span className="node-port-hover" aria-hidden="true" />
      <NodeAddButton node={node} onOpen={openAddMenu} />
    </div>
  )
}

function sameEntryProps(
  previous: NodeProps<TuluoFlowNode>,
  next: NodeProps<TuluoFlowNode>
): boolean {
  const a = previous.data
  const b = next.data
  return (
    a.node === b.node &&
    a.selected === b.selected &&
    a.expanded === b.expanded &&
    a.loading === b.loading &&
    a.childCount === b.childCount &&
    a.meta?.color === b.meta?.color &&
    a.meta?.note === b.meta?.note &&
    a.meta?.finalVersion === b.meta?.finalVersion &&
    a.meta?.tags === b.meta?.tags &&
    a.versionLabel === b.versionLabel &&
    a.versionCount === b.versionCount &&
    a.isFinal === b.isFinal &&
    a.album === b.album &&
    a.changedSinceDelivery === b.changedSinceDelivery &&
    a.branchColor === b.branchColor &&
    a.dateLabel === b.dateLabel &&
    a.isFocusRoot === b.isFocusRoot &&
    a.showTypeTab === b.showTypeTab &&
    a.stack === b.stack &&
    a.reference === b.reference &&
    a.missingReference === b.missingReference &&
    a.summary === b.summary &&
    a.searchMatch === b.searchMatch &&
    a.filtered === b.filtered &&
    a.manageStack === b.manageStack &&
    a.quickAction === b.quickAction &&
    a.openAddMenu === b.openAddMenu
  )
}

export const EntryNode = memo(EntryNodeInner, sameEntryProps)
