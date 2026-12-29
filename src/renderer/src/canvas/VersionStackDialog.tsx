import { Check, FolderOpen, Layers, Star } from 'lucide-react'
import type { VersionStackView } from '../lib/versionStacks'
import { formatBytes, formatDate } from '../lib/format'
import { useAppStore } from '../store'
import { Modal } from '../components/Dialog'

export function VersionStackDialog({
  stack,
  onClose
}: {
  stack: VersionStackView | null
  onClose: () => void
}): React.JSX.Element {
  const previewFile = useAppStore((s) => s.previewFile)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const notify = useAppStore((s) => s.notify)

  const members = stack
    ? [...stack.members].sort((a, b) => a.node.mtimeMs - b.node.mtimeMs)
    : []

  return (
    <Modal
      open={Boolean(stack)}
      title={stack ? `版本管理 · ${stack.label}` : '版本管理'}
      width={580}
      onClose={onClose}
    >
      {stack ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-blue/15 bg-blue/[0.04] px-3 py-2 text-[10.5px] leading-relaxed text-muted">
            <Layers size={13} className="flex-none text-blue" />
            {stack.count} 个版本按修改时间排列；文件没有移动或改名，图络只记录版本关系。
          </div>

          <div className="flex max-h-[52vh] flex-col gap-1.5 overflow-auto">
            {members.map((member, index) => {
              const isRepresentative = member.node.path === stack.representative.path
              return (
                <div
                  key={member.node.path}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${
                    isRepresentative
                      ? 'border-accent/25 bg-accent/[0.05]'
                      : 'border-white/[0.06] bg-white/[0.02]'
                  }`}
                >
                  <span className="w-5 flex-none text-center text-[9.5px] tabular-nums text-dim">
                    {index + 1}
                  </span>
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      previewFile(member.node)
                      onClose()
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[11.5px] text-text">{member.node.name}</span>
                      {stack.isFinal && member.isFinal ? (
                        <span className="version-badge final">定稿</span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-[9.5px] text-dim">
                      {member.label || `版本${index + 1}`} · {formatDate(member.node.mtimeMs)} ·{' '}
                      {formatBytes(member.node.size)}
                    </div>
                  </button>
                  <button
                    className="icon-btn h-7 w-7 flex-none"
                    title="预览"
                    onClick={() => {
                      previewFile(member.node)
                      onClose()
                    }}
                  >
                    <FolderOpen size={13} />
                  </button>
                  <button
                    className={`icon-btn h-7 w-7 flex-none ${isRepresentative ? 'text-accent' : ''}`}
                    title={isRepresentative ? '当前定稿' : '设为定稿'}
                    onClick={() => {
                      if (isRepresentative) return
                      markFinalVersion(
                        member.node,
                        stack.members.map((entry) => entry.node)
                      )
                      notify('success', `已把「${member.node.name}」设为定稿`)
                      onClose()
                    }}
                  >
                    {isRepresentative ? <Check size={13} /> : <Star size={13} />}
                  </button>
                </div>
              )
            })}
          </div>

          <div className="text-[10px] leading-relaxed text-dim">
            点击节点上的堆叠图标或右键「版本管理」可再次打开；在列表里选择任意版本预览，或把某一版设为定稿。
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
