import type { FileNode } from '@shared/types'
import { ConfirmDialog } from '../components/Dialog'
import { formatBytes } from '../lib/format'

function zipNameFor(node: FileNode): string {
  if (node.isDirectory) return `${node.name}-压缩.zip`
  const dot = node.name.lastIndexOf('.')
  const base = dot > 0 ? node.name.slice(0, dot) : node.name
  return `${base}-压缩.zip`
}

function buildMessage(nodes: FileNode[]): string {
  if (nodes.length === 1) {
    const node = nodes[0]
    const detail = node.isDirectory
      ? '会递归压缩文件夹内的全部内容'
      : `原文件 ${formatBytes(node.size)}`
    return `确定把「${node.name}」压缩为 ZIP 吗？\n\n将在同级文件夹生成「${zipNameFor(node)}」（${detail}）。压缩不会改动原文件，完成后可用 Ctrl+Z 撤销。`
  }
  const preview = nodes
    .slice(0, 5)
    .map((node) => `「${node.name}」`)
    .join('、')
  return `确定把选中的 ${nodes.length} 项分别压缩为 ZIP 吗？\n\n${preview}${nodes.length > 5 ? ' 等' : ''}\n\n每项会在各自所在文件夹生成一个「名称-压缩.zip」，不会改动原文件，完成后可用 Ctrl+Z 撤销。`
}

export function CompressConfirmDialog({
  nodes,
  onClose,
  onConfirm
}: {
  nodes: FileNode[] | null
  onClose: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const list = nodes ?? []
  return (
    <ConfirmDialog
      open={list.length > 0}
      title={list.length > 1 ? `压缩 ${list.length} 项为 ZIP` : '压缩为 ZIP'}
      message={buildMessage(list)}
      confirmText="开始压缩"
      onClose={onClose}
      onConfirm={onConfirm}
    />
  )
}
