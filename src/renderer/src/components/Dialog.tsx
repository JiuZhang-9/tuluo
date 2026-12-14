import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Folder, Search, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { useAppStore } from '../store'
import { shortenPath } from '../lib/format'

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  width = 440
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
}): React.JSX.Element | null {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-black/55 p-6 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="card max-h-[86vh] overflow-hidden shadow-2xl"
        style={{ width, maxWidth: '92vw' }}
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <div className="text-[13px] font-medium text-text">{title}</div>
          <button className="icon-btn -mr-1" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="max-h-[62vh] overflow-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-white/[0.07] px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function PromptDialog({
  open,
  title,
  label,
  defaultValue = '',
  placeholder,
  confirmText = '确定',
  multiline = false,
  onClose,
  onConfirm
}: {
  open: boolean
  title: string
  label: string
  defaultValue?: string
  placeholder?: string
  confirmText?: string
  multiline?: boolean
  onClose: () => void
  onConfirm: (value: string) => void
}): React.JSX.Element | null {
  const [value, setValue] = useState(defaultValue)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!open) return
    setValue(defaultValue)
    const timer = setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 40)
    return () => clearTimeout(timer)
  }, [open, defaultValue])

  const submit = (): void => {
    const trimmed = value.trim()
    if (!trimmed) return
    onConfirm(trimmed)
    onClose()
  }

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!value.trim()} onClick={submit}>
            {confirmText}
          </button>
        </>
      }
    >
      <label className="text-[11.5px] text-muted">{label}</label>
      {multiline ? (
        <textarea
          ref={(element) => {
            inputRef.current = element
          }}
          className="input mt-2 h-28 w-full resize-none py-2"
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
        />
      ) : (
        <input
          ref={(element) => {
            inputRef.current = element
          }}
          className="input mt-2 w-full"
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit()
          }}
        />
      )}
    </Modal>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = '确定',
  danger = false,
  onClose,
  onConfirm
}: {
  open: boolean
  title: string
  message: string
  confirmText?: string
  danger?: boolean
  onClose: () => void
  onConfirm: () => void
}): React.JSX.Element | null {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className={`btn ${danger ? 'border-rose/30 bg-rose/10 text-rose' : 'btn-primary'}`}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <div className="text-[12px] leading-relaxed text-muted">{message}</div>
    </Modal>
  )
}

function isPathUnder(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes(String.fromCharCode(92)) ? String.fromCharCode(92) : '/'
  return child.startsWith(`${parent}${separator}`)
}

export function MoveDialog({
  open,
  nodes,
  onClose,
  onMove,
  title,
  confirmText = '移动到此处'
}: {
  open: boolean
  nodes: FileNode[]
  onClose: () => void
  onMove: (destDir: string) => void
  title?: string
  confirmText?: string
}): React.JSX.Element | null {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelected(null)
    }
  }, [open])

  const folders = useMemo(() => {
    if (!rootNode || nodes.length === 0) return []
    const result: FileNode[] = [rootNode]
    for (const list of Object.values(childrenByDir)) {
      for (const item of list) {
        if (item.isDirectory) result.push(item)
      }
    }
    const queryText = query.trim().toLowerCase()
    const parents = new Set(nodes.map((node) => node.parentPath))
    return result
      .filter((folder) => {
        for (const node of nodes) {
          if (folder.path === node.path) return false
          if (node.isDirectory && isPathUnder(folder.path, node.path)) return false
        }
        if (parents.size === 1 && folder.path === nodes[0].parentPath) return false
        return !queryText || folder.name.toLowerCase().includes(queryText)
      })
      .sort((a, b) => a.path.localeCompare(b.path, 'zh-CN', { numeric: true }))
  }, [rootNode, childrenByDir, nodes, query])

  if (nodes.length === 0) return null
  const label = nodes.length === 1 ? nodes[0].name : `${nodes.length} 项`

  return (
    <Modal
      open={open}
      title={title ?? `移动「${label}」`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            disabled={!selected}
            onClick={() => {
              if (selected) onMove(selected)
              onClose()
            }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
        <input
          className="input w-full pl-8"
          value={query}
          placeholder="搜索文件夹…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="mt-3 max-h-[300px] overflow-auto rounded-lg border border-white/[0.06]">
        {folders.map((folder) => {
          const depth =
            folder.path === rootNode?.path
              ? 0
              : folder.path
                  .slice(rootNode?.path.length ?? 0)
                  .split(/[\/]/)
                  .filter(Boolean).length
          return (
            <button
              key={folder.path}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[11.5px] ${
                selected === folder.path ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/5'
              }`}
              onClick={() => setSelected(folder.path)}
              title={folder.path}
            >
              <span style={{ width: depth * 12 }} />
              {selected === folder.path ? (
                <ChevronRight size={12.5} className="text-accent" />
              ) : (
                <Folder size={13} className="text-amber" />
              )}
              <span className="truncate">{folder.name}</span>
              <span className="ml-auto truncate text-[9.5px] text-dim">
                {shortenPath(folder.path, 32)}
              </span>
            </button>
          )
        })}
        {folders.length === 0 ? (
          <div className="px-3 py-8 text-center text-[11px] text-dim">没有可用的目标文件夹</div>
        ) : null}
      </div>
    </Modal>
  )
}
