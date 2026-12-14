import { useEffect, useMemo, useState } from 'react'
import type { FileNode } from '@shared/types'
import { metaForNode } from '../lib/nodeMeta'
import { topLevelNodes } from '../lib/selection'
import { hasOpenOverlay } from '../lib/overlay'
import { useAppStore } from '../store'
import { ConfirmDialog, PromptDialog } from './Dialog'

function flatten(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>
): FileNode[] {
  const result: FileNode[] = []
  const walk = (node: FileNode): void => {
    result.push(node)
    if (!node.isDirectory) return
    if (node.path !== root.path && !expandedDirs[node.path]) return
    for (const child of childrenByDir[node.path] ?? []) walk(child)
  }
  walk(root)
  return result
}

export function ProjectShortcuts(): React.JSX.Element {
  const projectTab = useAppStore((s) => s.projectTab)
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const projectData = useAppStore((s) => s.projectData)
  const selectAllVisible = useAppStore((s) => s.selectAllVisible)
  const previewFile = useAppStore((s) => s.previewFile)
  const trashNodes = useAppStore((s) => s.trashNodes)
  const renameNodeTo = useAppStore((s) => s.renameNodeTo)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null)
  const [noteTarget, setNoteTarget] = useState<FileNode | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const selectedNodes = useMemo(() => {
    if (!rootNode) return []
    const selected = new Set(selectedPaths)
    return topLevelNodes(
      flatten(rootNode, childrenByDir, expandedDirs).filter(
        (node) => selected.has(node.path) && node.path !== rootNode.path
      )
    )
  }, [rootNode, childrenByDir, expandedDirs, selectedPaths])

  useEffect(() => {
    if (projectTab !== 'canvas') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable)
      if (typing || hasOpenOverlay()) return
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() === 'a') {
          event.preventDefault()
          window.dispatchEvent(new CustomEvent('tuluo:select-all-visible'))
        }
        return
      }
      if (event.key === 'Delete') {
        if (selectedNodes.length === 0) return
        event.preventDefault()
        setDeleteOpen(true)
        return
      }
      if (event.key === 'F2') {
        if (selectedNodes.length !== 1) return
        event.preventDefault()
        setRenameTarget(selectedNodes[0])
        return
      }
      if (event.code === 'Space') {
        const file = selectedNodes.find((node) => !node.isDirectory)
        if (!file) return
        event.preventDefault()
        previewFile(file, { keepSelection: true })
        return
      }
      if (event.key.toLowerCase() === 'n') {
        if (selectedNodes.length !== 1) return
        event.preventDefault()
        setNoteTarget(selectedNodes[0])
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    projectTab,
    selectedNodes,
    previewFile
  ])

  const note = noteTarget
    ? (projectData ? metaForNode(projectData.nodeMeta, noteTarget) : undefined)?.note
    : ''

  return (
    <>
      <PromptDialog
        open={Boolean(renameTarget)}
        title="重命名"
        label="新的名称"
        defaultValue={renameTarget?.name ?? ''}
        confirmText="重命名"
        onClose={() => setRenameTarget(null)}
        onConfirm={(value) => {
          if (renameTarget) void renameNodeTo(renameTarget, value)
          setRenameTarget(null)
        }}
      />
      <PromptDialog
        open={Boolean(noteTarget)}
        title={note ? '编辑备注' : '添加备注'}
        label="只保存在图络里，不会改动文件名"
        defaultValue={note ?? ''}
        placeholder="写点说明…"
        confirmText="保存"
        multiline
        onClose={() => setNoteTarget(null)}
        onConfirm={(value) => {
          if (noteTarget) setNodeMeta(noteTarget, { note: value })
          setNoteTarget(null)
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        title="删除所选项目"
        message={`确定把选中的 ${selectedNodes.length} 项移到图络回收站吗？之后可以从回收站恢复。`}
        confirmText="删除"
        danger
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          void trashNodes(selectedNodes)
          setDeleteOpen(false)
        }}
      />
    </>
  )
}
