import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Tag } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { topLevelNodes } from '../lib/selection'
import { useAppStore } from '../store'
import { TagDialog } from './TagDialog'

function fileLetter(node: FileNode): string {
  if (node.isDirectory) return '夹'
  if (node.kind === 'word') return 'W'
  if (node.kind === 'excel') return 'X'
  if (node.kind === 'ppt' || node.kind === 'pdf') return 'P'
  if (node.kind === 'cad') return 'D'
  if (node.kind === 'image') return '图'
  if (node.kind === 'archive') return 'Z'
  if (node.kind === 'text' || node.kind === 'code') return 'T'
  return '·'
}

export function MaterialTray({ variant = 'inline' }: { variant?: 'inline' | 'wide' }): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirPageCache = useAppStore((s) => s.dirPageCache)
  const selectionExtraNodes = useAppStore((s) => s.selectionExtraNodes)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const previewNode = useAppStore((s) => s.previewNode)
  const folderDetail = useAppStore((s) => s.folderDetail)
  const projectData = useAppStore((s) => s.projectData)
  const jumpToNode = useAppStore((s) => s.jumpToNode)
  const notify = useAppStore((s) => s.notify)
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [dialogNodes, setDialogNodes] = useState<FileNode[]>([])

  const nodeIndex = useMemo(() => {
    const byPath = new Map<string, FileNode>()
    const byId = new Map<string, FileNode>()
    const add = (node: FileNode | null | undefined): void => {
      if (!node) return
      byPath.set(node.path, node)
      byId.set(node.id, node)
    }
    add(rootNode)
    for (const list of Object.values(childrenByDir)) for (const node of list) add(node)
    for (const list of Object.values(pinnedByDir)) for (const node of list) add(node)
    for (const cache of Object.values(dirPageCache)) for (const node of cache.items) add(node)
    for (const node of Object.values(selectionExtraNodes)) add(node)
    add(previewNode)
    add(folderDetail)
    return { byPath, byId }
  }, [
    rootNode,
    childrenByDir,
    pinnedByDir,
    dirPageCache,
    selectionExtraNodes,
    previewNode,
    folderDetail
  ])

  const tagged = useMemo(() => {
    const result: Array<{ node: FileNode; tags: string[] }> = []
    for (const [key, meta] of Object.entries(projectData?.nodeMeta ?? {})) {
      const tags = (meta.tags ?? []).filter(Boolean)
      if (tags.length === 0) continue
      let node =
        (meta.location ? nodeIndex.byPath.get(meta.location.path) : undefined) ??
        nodeIndex.byId.get(key) ??
        nodeIndex.byPath.get(key)
      if (!node && meta.location) {
        node = { id: key, ...meta.location }
      }
      if (!node && (key.includes('\\') || key.includes('/'))) {
        const separator = key.includes('\\') ? '\\' : '/'
        const index = key.lastIndexOf(separator)
        const name = index >= 0 ? key.slice(index + 1) : key
        const parentPath = index >= 0 ? key.slice(0, index) : ''
        const dot = name.lastIndexOf('.')
        node = {
          id: key,
          path: key,
          name,
          parentPath,
          isDirectory: false,
          kind: 'other',
          ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : '',
          size: 0,
          mtimeMs: 0
        }
      }
      if (node) result.push({ node, tags })
    }
    return result.sort((a, b) =>
      a.node.name.localeCompare(b.node.name, 'zh-CN', { numeric: true })
    )
  }, [projectData?.nodeMeta, nodeIndex])

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of tagged) {
      for (const tag of entry.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')
    )
  }, [tagged])

  const activeItems = useMemo(
    () => (activeTag ? tagged.filter((entry) => entry.tags.includes(activeTag)).map((entry) => entry.node) : []),
    [activeTag, tagged]
  )

  useEffect(() => {
    if (activeTag && !tagCounts.some(([tag]) => tag === activeTag)) setActiveTag(null)
  }, [activeTag, tagCounts])

  const resolveNodes = useCallback(
    (paths: string[]): FileNode[] => {
      const result: FileNode[] = []
      const seen = new Set<string>()
      for (const path of paths) {
        const node = nodeIndex.byPath.get(path) ?? selectionExtraNodes[path]
        if (!node || seen.has(node.path)) continue
        seen.add(node.path)
        result.push(node)
      }
      return topLevelNodes(result)
    },
    [nodeIndex, selectionExtraNodes]
  )

  const selectedNodes = useMemo(() => {
    const result: FileNode[] = []
    const seen = new Set<string>()
    for (const path of selectedPaths) {
      const node = nodeIndex.byPath.get(path) ?? selectionExtraNodes[path]
      if (!node || seen.has(node.path)) continue
      seen.add(node.path)
      result.push(node)
    }
    return topLevelNodes(result)
  }, [selectedPaths, nodeIndex, selectionExtraNodes])

  useEffect(() => {
    const handler = (event: Event): void => {
      const detail = (
        event as CustomEvent<{ nodes?: FileNode[]; paths?: string[] }>
      ).detail
      let targets: FileNode[] = []
      if (detail?.nodes?.length) targets = topLevelNodes(detail.nodes)
      else if (detail?.paths?.length) targets = resolveNodes(detail.paths)
      if (targets.length > 0) setDialogNodes(targets)
    }
    window.addEventListener('tuluo:edit-tags', handler)
    return () => window.removeEventListener('tuluo:edit-tags', handler)
  }, [resolveNodes])

  const openTagDialog = (nodes: FileNode[]): void => {
    if (nodes.length === 0) {
      notify('info', '请先选中要打标签的文件或文件夹')
      return
    }
    setDialogNodes(nodes)
  }

  const tagFilterRow = (
    <div className="tag-filter-row">
      {tagCounts.length === 0 ? (
        <span className="tray-empty">选中文件或文件夹后点「+ 标签」，点击标签即可快速定位</span>
      ) : (
        tagCounts.map(([tag, count]) => (
          <button
            key={tag}
            type="button"
            className={`tag-chip ${activeTag === tag ? 'active' : ''}`}
            title={`点击${activeTag === tag ? '取消' : ''}定位标签「${tag}」的文件和文件夹`}
            onClick={() => setActiveTag((current) => (current === tag ? null : tag))}
          >
            <Tag size={11} />
            <span>{tag}</span>
            <em>{count}</em>
          </button>
        ))
      )}
    </div>
  )

  const tagResultsRow = activeTag ? (
    <>
      <span className="tag-result-sep" aria-hidden="true" />
      <span className="tag-result-label">{activeTag}</span>
      <div className="tag-results">
        {activeItems.length === 0 ? (
          <span className="tray-empty">暂无</span>
        ) : (
          activeItems.map((node) => (
            <button
              key={node.path}
              type="button"
              className="tag-result"
              title={`定位到 ${node.path}`}
              onClick={() => void jumpToNode(node)}
            >
              <span className="tag-result-kind">{fileLetter(node)}</span>
              <span className="tag-result-name">{node.name}</span>
            </button>
          ))
        )}
      </div>
    </>
  ) : null

  return (
    <>
      {variant === 'wide' ? (
        <div className="tray-right tag-tray-right">
          <div className="tray-head">
            <b>
              <Tag size={12.5} /> 标签
            </b>
            <span className="hint">给文件或文件夹打标签，点击标签快速定位</span>
            <button
              type="button"
              className="t-more"
              title="给当前选中的文件或文件夹打标签"
              onClick={() => openTagDialog(selectedNodes)}
            >
              <Plus size={12} /> 标签
            </button>
          </div>
          {tagFilterRow}
          {tagResultsRow}
        </div>
      ) : (
        <div className="tray-inline tag-tray">
          <span className="t-label">
            <Tag size={12} /> 标签
          </span>
          <button
            type="button"
            className="tag-add-btn"
            title="给选中的文件或文件夹打标签"
            onClick={() => openTagDialog(selectedNodes)}
          >
            <Plus size={11.5} /> 标签
          </button>
          {tagFilterRow}
          {tagResultsRow}
        </div>
      )}

      <TagDialog
        open={dialogNodes.length > 0}
        nodes={dialogNodes}
        onClose={() => setDialogNodes([])}
      />
    </>
  )
}
