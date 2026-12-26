import { useMemo } from 'react'
import { ChevronDown, ChevronRight, Folder, Loader2, Plus } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { formatBytes, formatDate } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { TREE_PAGE_SIZE, useAppStore } from '../store'

function fileLetter(node: FileNode): string {
  if (node.kind === 'word') return 'W'
  if (node.kind === 'excel') return 'X'
  if (node.kind === 'ppt' || node.kind === 'pdf') return 'P'
  if (node.kind === 'cad') return 'D'
  if (node.kind === 'image') return '图'
  if (node.kind === 'archive') return 'Z'
  if (node.kind === 'text' || node.kind === 'code') return 'T'
  return '·'
}

type TreeRow =
  | { kind: 'node'; node: FileNode; depth: number; expanded: boolean; childCount: number }
  | { kind: 'more'; dirPath: string; depth: number; remaining: number; loading: boolean }

export function ProjectFileTree(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirPaging = useAppStore((s) => s.dirPaging)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const loadingDirs = useAppStore((s) => s.loadingDirs)
  const loadingMoreDirs = useAppStore((s) => s.loadingMoreDirs)
  const projectData = useAppStore((s) => s.projectData)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const selectNode = useAppStore((s) => s.selectNode)
  const previewFile = useAppStore((s) => s.previewFile)
  const loadMoreChildren = useAppStore((s) => s.loadMoreChildren)

  const rows = useMemo<TreeRow[]>(() => {
    if (!rootNode) return []
    const result: TreeRow[] = []
    const mergedChildren = (dirPath: string): FileNode[] => {
      const loaded = childrenByDir[dirPath] ?? []
      const pinned = pinnedByDir[dirPath] ?? []
      if (pinned.length === 0) return loaded
      const seen = new Set(loaded.map((node) => node.path))
      const extras = pinned.filter((node) => !seen.has(node.path))
      return extras.length > 0 ? [...loaded, ...extras] : loaded
    }
    const pushMore = (dirPath: string, depth: number): void => {
      const paging = dirPaging[dirPath]
      if (!paging?.hasMore) return
      const loaded = childrenByDir[dirPath] ?? []
      const loadedPaths = new Set(loaded.map((node) => node.path))
      const extraPinned = (pinnedByDir[dirPath] ?? []).filter(
        (node) => !loadedPaths.has(node.path)
      ).length
      const remaining = Math.max(0, paging.total - paging.nextOffset - extraPinned)
      if (remaining <= 0) return
      result.push({
        kind: 'more',
        dirPath,
        depth,
        remaining,
        loading: Boolean(loadingMoreDirs[dirPath])
      })
    }
    const walk = (nodes: FileNode[], depth: number): void => {
      for (const node of nodes) {
        const expanded = Boolean(expandedDirs[node.path])
        const children = mergedChildren(node.path)
        const paging = dirPaging[node.path]
        result.push({
          kind: 'node',
          node,
          depth,
          expanded,
          childCount: paging?.total ?? children.length
        })
        if (node.isDirectory && expanded) {
          walk(children, depth + 1)
          pushMore(node.path, depth + 1)
        }
      }
    }
    walk(mergedChildren(rootNode.path), 0)
    pushMore(rootNode.path, 0)
    return result
  }, [rootNode, childrenByDir, pinnedByDir, dirPaging, expandedDirs, loadingMoreDirs])

  if (!rootNode) {
    return (
      <div className="proj-file-tree">
        <div className="proj-tree-empty">正在读取项目目录…</div>
      </div>
    )
  }

  const activePath = previewNode?.path ?? selectedPath
  const totalKnown = dirPaging[rootNode.path]?.total

  return (
    <section className="proj-file-tree" aria-label="项目文件树">
      <div className="ftv-head">
        <div>
          <h2>{rootNode.name}</h2>
          <div className="meta">
            {rootNode.path} · {totalKnown !== undefined ? `共 ${totalKnown} 项` : '正在读取条目'}
          </div>
        </div>
        <span className="sort">与画布共享选区与预览 · 大文件夹分批加载</span>
      </div>

      <div className="ftv-columns" aria-hidden="true">
        <span>名称</span>
        <span>修改时间</span>
        <span>大小</span>
        <span>状态</span>
      </div>

      <div className="ftv-scroll" role="tree" aria-label="项目目录">
        {rows.length === 0 ? (
          <div className="proj-tree-empty">这个文件夹是空的。切回导图视图，从根节点右侧的 + 新建内容。</div>
        ) : (
          rows.map((row) => {
            if (row.kind === 'more') {
              return (
                <button
                  key={`more:${row.dirPath}`}
                  type="button"
                  className="ftv-row ftv-more-row"
                  style={{ paddingLeft: 30 + row.depth * 22 }}
                  disabled={row.loading}
                  onClick={() => void loadMoreChildren(row.dirPath, TREE_PAGE_SIZE)}
                >
                  <span className="ftv-name">
                    {row.loading ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Plus size={13} />
                    )}
                    <span className="ftv-nm">
                      {row.loading
                        ? '正在加载更多…'
                        : `加载更多（还有 ${row.remaining} 项 · 每次 ${TREE_PAGE_SIZE} 项）`}
                    </span>
                  </span>
                  <span className="ftv-cell" />
                  <span className="ftv-cell" />
                  <span className="ftv-cell last" />
                </button>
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
                  {node.isDirectory && dirPaging[node.path] ? (
                    <span className="ftv-count">{row.childCount} 项</span>
                  ) : null}
                </span>
                <span className="ftv-cell">{formatDate(node.mtimeMs)}</span>
                <span className="ftv-cell">{node.isDirectory ? '—' : formatBytes(node.size)}</span>
                <span className="ftv-cell last">
                  {meta?.finalVersion ? <span className="ftv-tag">定稿</span> : null}
                  {meta?.tags?.length ? (
                    <span className="ftv-tag ftv-tag-label" title={meta.tags.join('、')}>
                      #{meta.tags[0]}
                    </span>
                  ) : null}
                  {meta?.note ? <span className="ftv-note" title={meta.note}>备注</span> : null}
                </span>
              </button>
            )
          })
        )}
      </div>

      <div className="ftv-foot">
        <span>{rootNode.path}</span>
        <span>点击文件夹展开 / 收起 · 点击文件立即预览 · 大文件夹分批加载</span>
      </div>
    </section>
  )
}
