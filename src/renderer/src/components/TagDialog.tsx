import { useEffect, useMemo, useState } from 'react'
import { Plus, Tag, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { Modal } from './Dialog'

function normalizeTags(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .flatMap((value) => value.split(/[,，、\n]/))
        .map((value) => value.trim().slice(0, 30))
        .filter(Boolean)
    )
  ).slice(0, 20)
}

export function TagDialog({
  open,
  nodes,
  onClose
}: {
  open: boolean
  nodes: FileNode[]
  onClose: () => void
}): React.JSX.Element | null {
  const projectData = useAppStore((s) => s.projectData)
  const setNodesTags = useAppStore((s) => s.setNodesTags)
  const [tags, setTags] = useState<string[]>([])
  const [input, setInput] = useState('')
  const single = nodes.length === 1
  const node = single ? nodes[0] : null

  const allExistingTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const meta of Object.values(projectData?.nodeMeta ?? {})) {
      for (const tag of meta.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag)
  }, [projectData?.nodeMeta])

  useEffect(() => {
    if (!open) return
    setInput('')
    if (node) {
      const meta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
      setTags(meta?.tags ?? [])
    } else {
      setTags([])
    }
  }, [open, node, projectData])

  const addTags = (values: string[]): void => {
    setTags((current) => normalizeTags([...current, ...values]))
    setInput('')
  }

  const save = (): void => {
    const finalTags = single ? normalizeTags([...tags, input]) : normalizeTags([...tags, input])
    if (single && node) {
      setNodesTags([node], finalTags)
    } else if (nodes.length > 0) {
      const additions = finalTags
      const updates: Array<{ node: FileNode; merged: string[] }> = []
      for (const target of nodes) {
        const meta = projectData ? metaForNode(projectData.nodeMeta, target) : undefined
        updates.push({ node: target, merged: normalizeTags([...(meta?.tags ?? []), ...additions]) })
      }
      const grouped = new Map<string, FileNode[]>()
      for (const update of updates) {
        const key = update.merged.join('\u0001')
        const list = grouped.get(key) ?? []
        list.push(update.node)
        grouped.set(key, list)
      }
      for (const [key, list] of grouped) {
        setNodesTags(list, key ? key.split('\u0001') : [])
      }
    }
    onClose()
  }

  const suggestions = allExistingTags.filter((tag) => !tags.includes(tag))

  return (
    <Modal
      open={open}
      title={single ? `编辑标签 · ${node?.name ?? ''}` : `添加标签 · ${nodes.length} 项`}
      width={500}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" onClick={save}>
            {single ? '保存标签' : '添加标签'}
          </button>
        </>
      }
    >
      <div className="tag-dialog">
        <div className="tag-dialog-hint">
          <Tag size={12.5} />
          <span>
            {single
              ? '标签只保存在图络本机项目数据中，不会写入文件名。'
              : '多选时只会把新标签追加到每个选中项，不会移除它们各自已有的标签。'}
          </span>
        </div>

        <div className="tag-dialog-values">
          {tags.length === 0 ? (
            <span className="tag-dialog-empty">还没有标签</span>
          ) : (
            tags.map((tag) => (
              <span key={tag} className="tag-dialog-chip">
                <Tag size={10.5} />
                {tag}
                <button
                  type="button"
                  title="移除标签"
                  aria-label={`移除标签 ${tag}`}
                  onClick={() => setTags((current) => current.filter((item) => item !== tag))}
                >
                  <X size={10.5} />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="tag-dialog-input-row">
          <input
            data-autofocus
            className="input w-full"
            value={input}
            placeholder="输入标签，多个标签用逗号或顿号分隔"
            spellCheck={false}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                if (input.trim()) addTags([input])
              }
            }}
          />
          <button
            type="button"
            className="btn flex-none"
            disabled={!input.trim()}
            onClick={() => addTags([input])}
          >
            <Plus size={13} />
            添加
          </button>
        </div>

        {suggestions.length > 0 ? (
          <div className="tag-dialog-suggestions">
            <div className="tag-dialog-subtitle">已有标签</div>
            <div className="tag-dialog-suggest-list">
              {suggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="tag-suggestion"
                  onClick={() => addTags([tag])}
                >
                  <Plus size={10} />
                  {tag}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
