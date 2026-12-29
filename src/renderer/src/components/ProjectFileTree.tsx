import { useEffect, useMemo, useRef, useState } from 'react'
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
import { pageWindow } from '../lib/pagination'
import { useAppStore } from '../store'

const ROW_HEIGHT = 40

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

interface TreeRow {
  node: FileNode
  depth: number
  expanded: boolean
  childCount?: number
}

export function ProjectFileTree(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirPaging = useAppStore((s) => s.dirPaging)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const loadingDirs = useAppStore((s) => s.loadingDirs)
  const projectData = useAppStore((s) => s.projectData)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const focusPath = useAppStore((s) => s.focusPath)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const loadAllChildren = useAppStore((s) => s.loadAllChildren)
  const selectNode = useAppStore((s) => s.selectNode)
  const previewFile = useAppStore((s) => s.previewFile)

  const scrollRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(8)
  const lastActiveRef = useRef<string | null>(null)
  const initialActiveRef = useRef(true)
  const pendingFocusRef = useRef<string | null>(null)

  // The tree is one flat list; the paginator sits at the bottom of the whole
  // view. Measure the visible list height so a page never needs inner scrolling.
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const measure = (): void => {
      const height = element.clientHeight
      if (height > 0) setPageSize(Math.max(3, Math.floor(height / ROW_HEIGHT)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // The tree view flattens all expanded folders and pages them as one list.
  // Load remaining entries of expanded folders so page counts cover everything.
  useEffect(() => {
    if (!rootNode) return
    const dirs = new Set([rootNode.path, ...Object.keys(expandedDirs)])
    for (const dir of dirs) {
      if (dir !== rootNode.path && !childrenByDir[dir]) continue
      if (dirPaging[dir]?.hasMore) void loadAllChildren(dir)
    }
  }, [rootNode, expandedDirs, childrenByDir, dirPaging, loadAllChildren])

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
    const walk = (nodes: FileNode[], depth: number): void => {
      for (const node of nodes) {
        const expanded = Boolean(node.isDirectory && expandedDirs[node.path])
        result.push({
          node,
          depth,
          expanded,
          childCount: node.isDirectory ? dirPaging[node.path]?.total : undefined
        })
        if (node.isDirectory && expanded) walk(mergedChildren(node.path), depth + 1)
      }
    }
    walk(mergedChildren(rootNode.path), 0)
    return result
  }, [rootNode, childrenByDir, pinnedByDir, dirPaging, expandedDirs])

  const preparing = useMemo(() => {
    if (!rootNode) return false
    const dirs = new Set([rootNode.path, ...Object.keys(expandedDirs)])
    return [...dirs].some(
      (dir) => (dir === rootNode.path || childrenByDir[dir]) && Boolean(dirPaging[dir]?.hasMore)
    )
  }, [rootNode, expandedDirs, childrenByDir, dirPaging])

  useEffect(() => {
    setPage(1)
    lastActiveRef.current = null
    initialActiveRef.current = true
  }, [rootNode?.path])

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)

  useEffect(() => {
    if (page !== safePage) setPage(safePage)
  }, [page, safePage])

  const activePath = previewNode?.path ?? selectedPath
  useEffect(() => {
    if (focusPath) pendingFocusRef.current = focusPath
  }, [focusPath])
  useEffect(() => {
    if (initialActiveRef.current) {
      initialActiveRef.current = false
      lastActiveRef.current = activePath
      pendingFocusRef.current = null
      return
    }
    const focusedTarget = pendingFocusRef.current
    const target = focusedTarget ?? activePath
    if (!target) return
    if (!focusedTarget && lastActiveRef.current === target) return
    if (preparing) return
    const index = rows.findIndex((row) => row.node.path === target)
    if (index >= 0) {
      const targetPage = Math.floor(index / pageSize) + 1
      lastActiveRef.current = target
      if (targetPage !== safePage) setPage(targetPage)
      if (focusedTarget) pendingFocusRef.current = null
    } else if (focusedTarget) {
      pendingFocusRef.current = null
    }
  }, [activePath, focusPath, rows, pageSize, preparing, safePage])

  if (!rootNode) {
    return (
      <div className="proj-file-tree">
        <div className="proj-tree-empty">正在读取项目目录…</div>
      </div>
    )
  }

  const visibleRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize)
  const totalKnown = dirPaging[rootNode.path]?.total
  const rootEmpty = (childrenByDir[rootNode.path] ?? []).length === 0 && !loadingDirs[rootNode.path]
  const slots = pageWindow(safePage, totalPages)

  return (
    <section className="proj-file-tree" aria-label="项目文件树">
      <div className="ftv-head">
        <div>
          <h2>{rootNode.name}</h2>
          <div className="meta">
            {rootNode.path} · {totalKnown !== undefined ? `共 ${totalKnown} 项` : '正在读取条目'}
          </div>
        </div>
        <span className="sort">
          {preparing ? '正在载入完整列表…' : '与画布共享选区与预览 · 整页分页浏览'}
        </span>
      </div>

      <div className="ftv-columns" aria-hidden="true">
        <span>名称</span>
        <span>修改时间</span>
        <span>大小</span>
        <span>状态</span>
      </div>

      <div ref={scrollRef} className="ftv-scroll" role="tree" aria-label="项目目录">
        {rows.length === 0 || rootEmpty ? (
          <div className="proj-tree-empty">这个文件夹是空的。切回导图视图，从根节点右侧的 + 新建内容。</div>
        ) : (
          visibleRows.map((row) => {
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
                    <span className="ftv-count">{row.childCount} 项</span>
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

      {totalPages > 1 ? (
        <div className="ftv-pagination" role="navigation" aria-label="文件树分页">
          <span className="ftv-page-info">
            第 {safePage} / {totalPages} 页 · 共 {rows.length} 条
          </span>
          <div className="ftv-page-buttons">
            <button
              type="button"
              className="pager-btn ftv-pager-btn"
              title="第一页"
              aria-label="第一页"
              disabled={safePage <= 1}
              onClick={() => setPage(1)}
            >
              <ChevronsLeft size={12.5} />
            </button>
            <button
              type="button"
              className="pager-btn ftv-pager-btn"
              title="上一页"
              aria-label="上一页"
              disabled={safePage <= 1}
              onClick={() => setPage(safePage - 1)}
            >
              <ChevronLeft size={12.5} />
            </button>
            {slots.map((slot) =>
              typeof slot === 'number' ? (
                <button
                  key={slot}
                  type="button"
                  className={`pager-btn pager-num ftv-pager-btn ${slot === safePage ? 'active' : ''}`}
                  aria-label={`第 ${slot} 页`}
                  aria-current={slot === safePage ? 'page' : undefined}
                  onClick={() => setPage(slot)}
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
              disabled={safePage >= totalPages}
              onClick={() => setPage(safePage + 1)}
            >
              <ChevronRight size={12.5} />
            </button>
            <button
              type="button"
              className="pager-btn ftv-pager-btn"
              title="最后一页"
              aria-label="最后一页"
              disabled={safePage >= totalPages}
              onClick={() => setPage(totalPages)}
            >
              <ChevronsRight size={12.5} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="ftv-foot">
        <span>{rootNode.path}</span>
        <span>
          {rows.length > pageSize
            ? `每页约 ${pageSize} 条 · 用底部分页器翻看整个文件树`
            : '点击文件夹展开 / 收起 · 点击文件立即预览'}
        </span>
      </div>
    </section>
  )
}
