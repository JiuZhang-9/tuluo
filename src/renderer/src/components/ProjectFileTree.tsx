import { useMemo } from 'react'
import { ChevronDown, ChevronRight, Folder } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { formatBytes, formatDate } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'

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

interface TreeRow {
  node: FileNode
  depth: number
  expanded: boolean
  childCount: number
}

export function ProjectFileTree(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const loadingDirs = useAppStore((s) => s.loadingDirs)
  const projectData = useAppStore((s) => s.projectData)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const toggleDir = useAppStore((s) => s.toggleDir)
  const previewFile = useAppStore((s) => s.previewFile)

  const rows = useMemo<TreeRow[]>(() => {
    if (!rootNode) return []
    const result: TreeRow[] = []
    const walk = (nodes: FileNode[], depth: number): void => {
      for (const node of nodes) {
        const expanded = Boolean(expandedDirs[node.path])
        const children = childrenByDir[node.path] ?? []
        result.push({ node, depth, expanded, childCount: children.length })
        if (node.isDirectory && expanded) walk(children, depth + 1)
      }
    }
    walk(childrenByDir[rootNode.path] ?? [], 0)
    return result
  }, [rootNode, childrenByDir, expandedDirs])

  if (!rootNode) {
    return (
      <div className="proj-file-tree">
        <div className="proj-tree-empty">正在读取项目目录…</div>
      </div>
    )
  }

  const activePath = previewNode?.path ?? selectedPath
  const loadedDirs = Object.keys(expandedDirs).length + 1

  return (
    <section className="proj-file-tree" aria-label="项目文件树">
      <div className="ftv-head">
        <div>
          <h2>{rootNode.name}</h2>
          <div className="meta">
            {rootNode.path} · 已加载 {loadedDirs} 个目录
          </div>
        </div>
        <span className="sort">与画布共享选区与预览</span>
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
          rows.map(({ node, depth, expanded, childCount }) => {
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
                  if (node.isDirectory) void toggleDir(node)
                  else previewFile(node)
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
                  {node.isDirectory && expanded ? (
                    <span className="ftv-count">{childCount} 项</span>
                  ) : null}
                </span>
                <span className="ftv-cell">{formatDate(node.mtimeMs)}</span>
                <span className="ftv-cell">{node.isDirectory ? '—' : formatBytes(node.size)}</span>
                <span className="ftv-cell last">
                  {meta?.finalVersion ? <span className="ftv-tag">定稿</span> : null}
                  {meta?.note ? <span className="ftv-note" title={meta.note}>备注</span> : null}
                </span>
              </button>
            )
          })
        )}
      </div>

      <div className="ftv-foot">
        <span>{rootNode.path}</span>
        <span>点击文件夹展开 / 收起 · 点击文件立即预览</span>
      </div>
    </section>
  )
}
