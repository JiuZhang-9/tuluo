import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  ClipboardCheck,
  Compass,
  FolderKanban,
  ListTodo,
  Navigation,
  Network,
  Palette
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  COMMANDS,
  commandDisabledReason,
  commandEnabled,
  commandKeysLabel,
  commandSearchText,
  runCommand,
  useCommandHandler
} from '../lib/keymap'
import { hasOpenOverlay } from '../lib/overlay'
import { Modal } from './Dialog'

const GROUP_ICONS: Record<string, LucideIcon> = {
  全局: Compass,
  导航: Navigation,
  外观: Palette,
  项目: FolderKanban,
  画布: Network,
  任务: ListTodo,
  审查: ClipboardCheck,
  知识库: BookOpen
}

export function CommandPalette(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useCommandHandler('global.palette', () => {
    if (open) {
      setOpen(false)
      return
    }
    if (hasOpenOverlay()) return
    setQuery('')
    setActiveIndex(0)
    setOpen(true)
  })

  const grouped = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const filtered = COMMANDS.filter((command) =>
      keyword ? commandSearchText(command).includes(keyword) : true
    )
    const map = new Map<string, typeof COMMANDS>()
    for (const command of filtered) {
      const list = map.get(command.group) ?? []
      list.push(command)
      map.set(command.group, list)
    }
    return [...map.entries()]
  }, [query])

  const flat = useMemo(() => grouped.flatMap(([, list]) => list), [grouped])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, open])

  useEffect(() => {
    setActiveIndex((index) => (flat.length === 0 ? 0 : Math.min(index, flat.length - 1)))
  }, [flat.length])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-command-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const execute = (id: string): void => {
    const before = open
    if (!before) return
    const command = COMMANDS.find((item) => item.id === id)
    if (!command || !commandEnabled(command)) return
    setOpen(false)
    setQuery('')
    window.setTimeout(() => runCommand(id), 0)
  }

  const renderRow = (command: (typeof COMMANDS)[number], flatIndex: number): React.JSX.Element => {
    const Icon = GROUP_ICONS[command.group] ?? Compass
    const enabled = commandEnabled(command)
    const active = flatIndex === activeIndex
    const keyLabel = commandKeysLabel(command.id)
    return (
      <button
        key={command.id}
        type="button"
        data-command-index={flatIndex}
        className={`command-row ${active ? 'active' : ''} ${enabled ? '' : 'is-disabled'}`}
        disabled={!enabled}
        title={enabled ? command.title : commandDisabledReason(command)}
        onMouseEnter={() => setActiveIndex(flatIndex)}
        onClick={() => execute(command.id)}
      >
        <span className="command-row-icon" aria-hidden="true">
          <Icon size={14} strokeWidth={1.8} />
        </span>
        <span className="command-row-title">{command.title}</span>
        {!enabled ? (
          <span className="command-row-reason">{commandDisabledReason(command)}</span>
        ) : null}
        {keyLabel ? <kbd>{keyLabel}</kbd> : null}
      </button>
    )
  }

  let runningIndex = -1

  return (
    <Modal open={open} title="命令面板" onClose={() => setOpen(false)} width={620}>
      <div className="command-palette">
        <input
          ref={inputRef}
          className="input command-input"
          value={query}
          placeholder="输入命令、页面、主题或动作…"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              if (flat.length > 0) setActiveIndex((index) => (index + 1) % flat.length)
              return
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              if (flat.length > 0) setActiveIndex((index) => (index - 1 + flat.length) % flat.length)
              return
            }
            if (event.key === 'Enter' && flat[activeIndex]) {
              event.preventDefault()
              execute(flat[activeIndex].id)
            }
          }}
        />

        <div ref={listRef} className="command-list" role="listbox" aria-label="命令列表">
          {grouped.map(([group, items]) => (
            <div key={group} className="command-group">
              <div className="command-group-title">{group}</div>
              {items.map((command) => {
                runningIndex += 1
                return renderRow(command, runningIndex)
              })}
            </div>
          ))}
          {flat.length === 0 ? (
            <div className="command-empty">没有匹配的命令。试试「主题」「任务」「返回」或「文件夹」。</div>
          ) : null}
        </div>

        <div className="command-footer">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 执行 · <kbd>Esc</kbd> 关闭
          </span>
          <span>共 {COMMANDS.length} 条命令</span>
        </div>
      </div>
    </Modal>
  )
}
