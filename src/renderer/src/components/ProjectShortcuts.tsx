import { useMemo, useState } from 'react'
import type { FileNode } from '@shared/types'
import { formatBytes } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { useCommandHandler } from '../lib/keymap'
import { topLevelNodes } from '../lib/selection'
import { useAppStore } from '../store'
import { ConfirmDialog, PromptDialog } from './Dialog'

/** Ctrl+D confirm thresholds: folders, large files, or many items. */
const DUPLICATE_CONFIRM_BYTES = 100 * 1024 * 1024
const DUPLICATE_CONFIRM_COUNT = 10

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
  const duplicateNodes = useAppStore((s) => s.duplicateNodes)
  const notify = useAppStore((s) => s.notify)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null)
  const [noteTarget, setNoteTarget] = useState<FileNode | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [duplicateConfirm, setDuplicateConfirm] = useState<FileNode[] | null>(null)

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

  const runDuplicate = (nodes: FileNode[]): void => {
    if (nodes.length === 0) return
    if (nodes.length === 1) void duplicateNode(nodes[0])
    else void duplicateNodes(nodes)
  }

  useCommandHandler('project.duplicate', () => {
    if (selectedNodes.length === 0) return
    const folderCount = selectedNodes.filter((node) => node.isDirectory).length
    const fileCount = selectedNodes.length - folderCount
    const totalBytes = selectedNodes.reduce(
      (sum, node) => sum + (node.isDirectory ? 0 : node.size),
      0
    )
    const needsConfirm =
      folderCount > 0 ||
      selectedNodes.length >= DUPLICATE_CONFIRM_COUNT ||
      totalBytes >= DUPLICATE_CONFIRM_BYTES
    if (needsConfirm) setDuplicateConfirm(selectedNodes)
    else runDuplicate(selectedNodes)
  })

  useCommandHandler('project.copy', () => {
    useAppStore.getState().copySelectedToClipboard()
  })

  useCommandHandler('project.paste', () => {
    if (useAppStore.getState().fileClipboard.length === 0) return
    void useAppStore.getState().pasteClipboard()
  })

  useCommandHandler('project.copyPaths', () => {
    const paths =
      selectedNodes.length > 0
        ? selectedNodes.map((node) => node.path)
        : [useAppStore.getState().focusDir ?? rootNode?.path].filter((value): value is string =>
            Boolean(value)
          )
    if (paths.length === 0) return
    void navigator.clipboard
      .writeText(paths.join('\n'))
      .then(() => notify('success', `已复制 ${paths.length} 条路径`))
      .catch(() => notify('error', '复制路径失败'))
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
        open={Boolean(duplicateConfirm)}
        title="创建副本"
        message={(() => {
          if (!duplicateConfirm) return ''
          const folderCount = duplicateConfirm.filter((node) => node.isDirectory).length
          const fileCount = duplicateConfirm.length - folderCount
          const totalBytes = duplicateConfirm.reduce(
            (sum, node) => sum + (node.isDirectory ? 0 : node.size),
            0
          )
          const details: string[] = []
          if (folderCount > 0) {
            details.push(
              `包含 ${folderCount} 个文件夹：会递归复制文件夹里的全部内容${
                fileCount > 0 ? `，另有 ${fileCount} 个文件` : ''
              }，文件夹内部大小不会预先统计。`
            )
          } else {
            details.push(
              `将复制 ${fileCount} 个文件，总大小约 ${formatBytes(totalBytes)}。`
            )
          }
          return `确定原地创建这 ${duplicateConfirm.length} 项的副本吗？\n\n${details.join('\n')}\n\n副本名称会追加「 - 副本」，可用 Ctrl+Z 撤销。`
        })()}
        confirmText="创建副本"
        onClose={() => setDuplicateConfirm(null)}
        onConfirm={() => {
          const pending = duplicateConfirm
          setDuplicateConfirm(null)
          if (pending) runDuplicate(pending)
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
