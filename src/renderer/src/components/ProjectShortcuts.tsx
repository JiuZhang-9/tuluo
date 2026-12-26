import { useMemo, useState } from 'react'
import type { FileNode } from '@shared/types'
import { metaForNode } from '../lib/nodeMeta'
import { useCommandHandler } from '../lib/keymap'
import { topLevelNodes } from '../lib/selection'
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
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const selectionExtraNodes = useAppStore((s) => s.selectionExtraNodes)
  const projectData = useAppStore((s) => s.projectData)
  const previewNode = useAppStore((s) => s.previewNode)
  const previewFile = useAppStore((s) => s.previewFile)
  const closePreview = useAppStore((s) => s.closePreview)
  const trashNodes = useAppStore((s) => s.trashNodes)
  const renameNodeTo = useAppStore((s) => s.renameNodeTo)
  const duplicateNode = useAppStore((s) => s.duplicateNode)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null)
  const [noteTarget, setNoteTarget] = useState<FileNode | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const selectedNodes = useMemo(() => {
    if (!rootNode) return []
    const selected = new Set(selectedPaths)
    const merged = new Map<string, FileNode>()
    for (const node of flatten(rootNode, childrenByDir, expandedDirs)) {
      if (selected.has(node.path) && node.path !== rootNode.path) merged.set(node.path, node)
    }
    for (const path of selectedPaths) {
      const extra = selectionExtraNodes[path]
      if (extra && path !== rootNode.path && !merged.has(path)) merged.set(path, extra)
    }
    return topLevelNodes([...merged.values()])
  }, [rootNode, childrenByDir, expandedDirs, selectedPaths, selectionExtraNodes])

  useCommandHandler('project.rename', () => {
    if (selectedNodes.length === 1) setRenameTarget(selectedNodes[0])
  })

  useCommandHandler('project.delete', () => {
    if (selectedNodes.length > 0) setDeleteOpen(true)
  })

  useCommandHandler('project.note', () => {
    if (selectedNodes.length === 1) setNoteTarget(selectedNodes[0])
  })

  useCommandHandler('project.preview', () => {
    if (previewNode) {
      closePreview()
      return
    }
    const file = selectedNodes.find((node) => !node.isDirectory)
    if (file) previewFile(file, { keepSelection: true })
  })

  useCommandHandler('project.duplicate', () => {
    const target = selectedNodes[0]
    if (target) void duplicateNode(target)
  })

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
