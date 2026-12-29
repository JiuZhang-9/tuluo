import type { FileNode } from '@shared/types'
import { Modal } from '../components/Dialog'
import { formatBytes, formatDate } from '../lib/format'
import { useAppStore } from '../store'

const KIND_LABELS: Record<string, string> = {
  folder: '文件夹',
  image: '图片',
  video: '视频',
  audio: '音频',
  pdf: 'PDF',
  word: 'Word 文档',
  excel: 'Excel 表格',
  ppt: 'PPT 演示',
  text: '文本文档',
  code: '代码/配置',
  archive: '压缩包',
  cad: 'CAD 图纸',
  other: '其他文件'
}

export function NodeInfoModal({
  node,
  onClose
}: {
  node: FileNode | null
  onClose: () => void
}): React.JSX.Element {
  const childCount = useAppStore((state) =>
    node && node.isDirectory ? state.childrenByDir[node.path]?.length : undefined
  )
  const rows: Array<[string, string]> = node
    ? [
        ['名称', node.name],
        ['类型', KIND_LABELS[node.kind] ?? node.kind],
        ['位置', node.path],
        ['所在文件夹', node.parentPath || '—'],
        [
          '大小',
          node.isDirectory
            ? childCount === undefined
              ? '文件夹（未展开统计）'
              : `文件夹 · 已加载 ${childCount} 项`
            : formatBytes(node.size)
        ],
        ['修改时间', formatDate(node.mtimeMs)]
      ]
    : []

  return (
    <Modal open={Boolean(node)} title="属性" width={580} onClose={onClose}>
      <div className="flex flex-col gap-2">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[84px_minmax(0,1fr)] items-start gap-3 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2"
          >
            <span className="text-[11px] text-dim">{label}</span>
            <span className="break-all text-[11.5px] leading-relaxed text-text">{value}</span>
          </div>
        ))}
      </div>
    </Modal>
  )
}
