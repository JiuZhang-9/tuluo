import { useMemo } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Folder,
  Loader2
} from 'lucide-react'
import type { FileNode } from '@shared/types'
import { formatBytes, formatDate } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { pageCount, pageWindow } from '../lib/pagination'
import { DIR_FILTER_OPTIONS } from '../lib/dirFilters'
import {
  DIR_FILTER_LABELS,
  MAP_PAGE_SIZE,
  resolveDirPageItems,
  useAppStore,
  type DirFilterKey
} from '../store'

function fileLetter(node: FileNode): string {
  if (node.kind === 'word') return 'W'
  if (node.kind === 'excel') return 'X'
  if (node.kind === 'ppt' || node.kind === 'pdf') return 'P'
  if (node.kind === 'cad') return 'D'
  if (node.kind === 'image') return '图'
  if (node.kind === 'archive') return 'Z'
  if (node.kind === 'text' || node.kind === 'code') return 'T'
  if (node.kind === 'audio') return '音'
  if (node.kind === 'app') return '应'
  if (node.kind === 'video') return '视'
  return '·'
}

type TreeRow =
  | {
      kind: 'node'
      node: FileNode
      depth: number
      expanded: boolean
      childCount?: number
      filterLabel?: string
    }
  | {
      kind: 'pager'
      dirPath: string
      depth: number
      page: number
      totalPages: number
      total: number
      loading: boolean
    }
  | {
      kind: 'filter'
      dirPath: string
      depth: number
      active: DirFilterKey | null
      loading: boolean
      total: number | null
    }

export function ProjectFileTree(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirPaging = useAppStore((s) => s.dirPaging)
  const dirPages = useAppStore((s) => s.dirPages)
  const dirPageCache = useAppStore((s) => s.dirPageCache)
  const dirPageLoading = useAppStore((s) => s.dirPageLoading)
  const dirFilters = useAppStore((s) => s.dirFilters)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const loadingDirs = useAppStore((s) => s.loadingDirs)
  const projectData = useAppStore((s) => s.projectData)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const selectNode = useAppStore((s) => s.selectNode)
  const previewFile = useAppStore((s) => s.previewFile)
  const setDirPage = useAppStore((s) => s.setDirPage)
  const setDirFilter = useAppStore((s) => s.setDirFilter)

  const rows = useMemo<TreeRow[]>(() => {
    if (!rootNode) return []
    const result: TreeRow[] = []
    const source = { childrenByDir, dirPages, dirPageCache, dirFilters, pinnedByDir }

    const walkChildren = (dirPath: string, childDepth: number): void => {
      const items = resolveDirPageItems(dirPath, source, MAP_PAGE_SIZE)
      for (const node of items) {
        const expanded = node.isDirectory && Boolean(expandedDirs[node.path])
        const filter = dirFilters[node.path]
        const paging = dirPaging[node.path]
        const total = filter ? filter.total : paging?.total
        result.push({
          kind: 'node',
          node,
          depth: childDepth,
          expanded,
          childCount: total,
          filterLabel: filter ? DIR_FILTER_LABELS[filter.key] : undefined
        })
        if (node.isDirectory && expanded) walkDirectory(node.path, childDepth + 1)
      }
    }

    const walkDirectory = (dirPath: string, childDepth: number): void => {
      const filter = dirFilters[dirPath]
      const paging = dirPaging[dirPath]
      const total = filter ? filter.total : paging?.total
      const totalPages = total !== undefined ? pageCount(total) : 1
      const page = Math.min(Math.max(0, dirPages[dirPath] ?? 0), Math.max(0, totalPages - 1))
      walkChildren(dirPath, childDepth)
      if (total !== undefined && totalPages > 1) {
        result.push({
          kind: 'pager',
          dirPath,
          depth: childDepth,
          page,
          totalPages,
          total,
          loading: Boolean(dirPageLoading[dirPath])
        })
      }
      result.push({
        kind: 'filter',
        dirPath,
        depth: childDepth,
        active: filter?.key ?? null,
        loading: Boolean(dirPageLoading[dirPath]),
        total: filter?.total ?? null
      })
    }

    walkDirectory(rootNode.path, 0)
    return result
  }, [
    rootNode,
    childrenByDir,
    pinnedByDir,
    dirPaging,
    dirPages,
    dirPageCache,
    dirFilters,
    expandedDirs,
    dirPageLoading
  ])

  if (!rootNode) {
    return (
      <div className="proj-file-tree">
        <div className="proj-tree-empty">正在读取项目目录…</div>
      </div>
    )
  }

  const activePath = previewNode?.path ?? selectedPath
  const totalKnown = dirPaging[rootNode.path]?.total
  const rootEmpty =
    (childrenByDir[rootNode.path] ?? []).length === 0 &&
    !dirFilters[rootNode.path] &&
    !loadingDirs[rootNode.path]

  return (
    <section className="proj-file-tree" aria-label="项目文件树">
      <div className="ftv-head">
        <div>
          <h2>{rootNode.name}</h2>
          <div className="meta">
            {rootNode.path} · {totalKnown !== undefined ? `共 ${totalKnown} 项` : '正在读取条目'}
          </div>
        </div>
        <span className="sort">与画布共享选区与预览 · 大文件夹分页显示</span>
      </div>

      <div className="ftv-columns" aria-hidden="true">
        <span>名称</span>
        <span>修改时间</span>
        <span>大小</span>
        <span>状态</span>
      </div>

      <div className="ftv-scroll" role="tree" aria-label="项目目录">
        {rows.length === 0 || rootEmpty ? (
          <div className="proj-tree-empty">这个文件夹是空的。切回导图视图，从根节点右侧的 + 新建内容。</div>
        ) : (
          rows.map((row) => {
            if (row.kind === 'pager') {
              const slots = pageWindow(row.page + 1, row.totalPages)
              const go = (target: number): void => {
                if (row.loading || target === row.page + 1) return
                void setDirPage(row.dirPath, target - 1)
              }
              return (
                <div
                  key={`pager:${row.dirPath}`}
                  className="ftv-control-row"
                  style={{ paddingLeft: 18 + row.depth * 22 }}
                >
                  <div
                    className={`ftv-pager ${row.loading ? 'is-loading' : ''}`}
                    role="navigation"
                    aria-label={`文件夹分页，共 ${row.totalPages} 页`}
                    title={`共 ${row.total} 项，每页 ${MAP_PAGE_SIZE} 项`}
                  >
                    <span className="ftv-pager-total">共 {row.totalPages} 页</span>
                    <button
                      type="button"
                      className="pager-btn ftv-pager-btn"
                      title="第一页"
                      aria-label="第一页"
                      disabled={row.loading || row.page <= 0}
                      onClick={() => go(1)}
                    >
                      <ChevronsLeft size={12.5} />
                    </button>
                    <button
                      type="button"
                      className="pager-btn ftv-pager-btn"
                      title="上一页"
                      aria-label="上一页"
                      disabled={row.loading || row.page <= 0}
                      onClick={() => go(row.page)}
                    >
                      <ChevronLeft size={12.5} />
                    </button>
                    {slots.map((slot) =>
                      typeof slot === 'number' ? (
                        <button
                          key={slot}
                          type="button"
                          className={`pager-btn pager-num ftv-pager-btn ${
                            slot === row.page + 1 ? 'active' : ''
                          }`}
                          aria-label={`第 ${slot} 页`}
                          aria-current={slot === row.page + 1 ? 'page' : undefined}
                          disabled={row.loading}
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
                      className="pager-btn ftv-pager-btn"
                      title="下一页"
                      aria-label="下一页"
                      disabled={row.loading || row.page >= row.totalPages - 1}
                      onClick={() => go(row.page + 2)}
                    >
                      <ChevronRight size={12.5} />
                    </button>
                    <button
                      type="button"
                      className="pager-btn ftv-pager-btn"
                      title="最后一页"
                      aria-label="最后一页"
                      disabled={row.loading || row.page >= row.totalPages - 1}
                      onClick={() => go(row.totalPages)}
                    >
                      <ChevronsRight size={12.5} />
                    </button>
                    {row.loading ? (
                      <Loader2 size={12} className="pager-spinner animate-spin" />
                    ) : null}
                  </div>
                </div>
              )
            }
            if (row.kind === 'filter') {
              return (
                <div
                  key={`filter:${row.dirPath}`}
                  className="ftv-control-row"
                  style={{ paddingLeft: 18 + row.depth * 22 }}
                >
                  <div
                    className={`ftv-filter-bar ${row.active ? 'has-filter' : ''} ${
                      row.loading ? 'is-loading' : ''
                    }`}
                    role="toolbar"
                    aria-label="按文件类型筛选当前文件夹"
                    title={
                      row.active
                        ? `当前筛选：${DIR_FILTER_LABELS[row.active]}，再次点击取消`
                        : '按文件类型筛选这个文件夹'
                    }
                  >
                    <span className="folder-filter-label">
                      {row.active ? `筛选 · ${DIR_FILTER_LABELS[row.active]}` : '筛选'}
                    </span>
                    <div className="folder-filter-icons">
                      {DIR_FILTER_OPTIONS.map(({ id, label, Icon }) => {
                        const selected = row.active === id
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`folder-filter-btn ${selected ? 'active' : ''}`}
                            aria-label={label}
                            aria-pressed={selected}
                            title={selected ? `${label}（点击取消筛选）` : label}
                            disabled={row.loading}
                            onClick={() => {
                              void setDirFilter(row.dirPath, selected ? 'all' : id)
                            }}
                          >
                            <Icon size={13.5} strokeWidth={1.9} />
                          </button>
                        )
                      })}
                    </div>
                    {row.loading ? (
                      <Loader2 size={12.5} className="folder-filter-spinner animate-spin" />
                    ) : row.active ? (
                      <span className="folder-filter-count">{row.total ?? 0} 项</span>
                    ) : null}
                  </div>
                </div>
              )
            }
            const { node, depth, expanded } = row
            const active = activePath === node.path || selectedPaths.includes(node.path)
            const meta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
            const loading = Boolean(loadingDirs[node.path])
            return (
              <button
                key={node.path}
                type="button"
                role="treeitem"
                aria-expanded={node.isDirectory ? expanded : undefined}
                aria-selected={active}
                className={`ftv-row ${node.isDirectory ? 'folder' : 'file'} ${active ? 'selected' : ''}`}
                style={{ paddingLeft: 18 + depth * 22 }}
                title={node.path}
                onClick={() => {
                  if (node.isDirectory) {
                    selectNode(node, 'single')
                    void toggleDir(node)
                  } else previewFile(node)
                }}
              >
                <span className="ftv-name">
                  {node.isDirectory ? (
                    <span className="ftv-chev">
                      {loading ? (
                        <span className="ftv-loading" />
                      ) : expanded ? (
                        <ChevronDown size={13} />
                      ) : (
                        <ChevronRight size={13} />
                      )}
                    </span>
                  ) : (
                    <span className="ftv-chev empty" />
                  )}
                  {node.isDirectory ? (
                    <span className="ftv-tile folder-tile">
                      <Folder size={13.5} strokeWidth={1.7} />
                    </span>
                  ) : (
                    <span className="ftv-tile">{fileLetter(node)}</span>
                  )}
                  <span className="ftv-nm">{node.name}</span>
                  {node.isDirectory && row.childCount !== undefined ? (
                    <span className="ftv-count">
                      {row.filterLabel
                        ? `${row.filterLabel} ${row.childCount}`
                        : `${row.childCount} 项`}
                    </span>
                  ) : null}
                </span>
                <span className="ftv-cell">{formatDate(node.mtimeMs)}</span>
                <span className="ftv-cell">{node.isDirectory ? '—' : formatBytes(node.size)}</span>
                <span className="ftv-cell last">
                  {meta?.finalVersion ? <span className="ftv-tag">定稿</span> : null}
                  {meta?.note ? (
                    <span className="ftv-note" title={meta.note}>
                      备注
                    </span>
                  ) : null}
                </span>
              </button>
            )
          })
        )}
      </div>

      <div className="ftv-foot">
        <span>{rootNode.path}</span>
        <span>点击文件夹展开 / 收起 · 点击文件立即预览 · 每个文件夹 10 项分页</span>
      </div>
    </section>
  )
}
