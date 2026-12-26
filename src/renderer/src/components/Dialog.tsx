import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react'
import { ChevronRight, Folder, Search, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { useAppStore } from '../store'
import { shortenPath } from '../lib/format'
import { useOverlayEscape } from '../lib/overlay'
import { usePresence } from '../lib/presence'

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => element.offsetParent !== null || element === document.activeElement)
}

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
  const { mounted, closing } = usePresence(open, 150)
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  useOverlayEscape(open, onClose, 'modal')

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const timer = setTimeout(() => {
      const root = dialogRef.current
      if (!root || root.contains(document.activeElement)) return
      const target =
        root.querySelector<HTMLElement>('[data-autofocus]') ??
        root.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select') ??
        root.querySelector<HTMLElement>('button:not(:disabled)')
      ;(target ?? root).focus()
    }, 0)
    return () => {
      clearTimeout(timer)
      const previous = previousFocusRef.current
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [open])

  if (!mounted) return null

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Tab') return
    const root = dialogRef.current
    if (!root) return
    const items = focusableIn(root)
    if (items.length === 0) {
      event.preventDefault()
      root.focus()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className={`modal-backdrop ${closing ? 'is-closing' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !closing) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={`card modal-card ${closing ? 'is-closing' : ''}`}
        style={{ width, maxWidth: '92vw' }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
          <div className="text-[13px] font-medium text-text">{title}</div>
          <button className="icon-btn -mr-1" title="关闭" aria-label="关闭" onClick={onClose}>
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

  useLayoutEffect(() => {
    if (!open) return
    setValue(defaultValue)
    const element = inputRef.current
    if (!element) return
    element.focus()
    element.select()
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
          data-autofocus
          className="input mt-2 h-28 w-full resize-none py-2"
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              submit()
            }
          }}
        />
      ) : (
        <input
          ref={(element) => {
            inputRef.current = element
          }}
          data-autofocus
          className="input mt-2 w-full"
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              submit()
            }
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
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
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
      <div className="whitespace-pre-line text-[12px] leading-relaxed text-muted">{message}</div>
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

  const confirm = (): void => {
    if (!selected) return
    onMove(selected)
    onClose()
  }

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
          <button className="btn btn-primary" disabled={!selected} onClick={confirm}>
            {confirmText}
          </button>
        </>
      }
    >
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
        <input
          data-autofocus
          className="input w-full pl-8"
          value={query}
          placeholder="搜索文件夹…"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && selected) {
              event.preventDefault()
              confirm()
            }
          }}
        />
      </div>
      <div className="mt-3 max-h-[300px] overflow-auto rounded-lg border border-white/[0.06]">
        {folders.map((folder) => {
          const relative =
            folder.path === rootNode?.path
              ? ''
              : folder.path.slice(rootNode?.path.length ?? 0)
          const depth = relative
            .split(/[\\/]/)
            .filter(Boolean).length
          return (
            <button
              key={folder.path}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[11.5px] transition-colors ${
                selected === folder.path ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/5'
              }`}
              onClick={() => setSelected(folder.path)}
              onDoubleClick={() => {
                setSelected(folder.path)
                onMove(folder.path)
                onClose()
              }}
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
