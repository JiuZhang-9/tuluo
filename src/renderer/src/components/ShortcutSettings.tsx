import { useEffect, useMemo, useState } from 'react'
import { Keyboard, RotateCcw, Search } from 'lucide-react'
import {
  COMMANDS,
  bindingLabel,
  findBindingConflict,
  formatEventBinding,
  getCommandKeys,
  getKeymapOverrides,
  resetAllKeymapOverrides,
  resetCommandBinding,
  setCommandBinding,
  type CommandDef
} from '../lib/keymap'

const GROUP_ORDER = ['全局', '导航', '外观', '项目', '画布', '任务', '审查', '知识库']

function commandSearchText(command: CommandDef): string {
  return [
    command.title,
    command.group,
    ...(command.aliases ?? []),
    ...getCommandKeys(command).map((key) => bindingLabel(key))
  ]
    .join(' ')
    .toLowerCase()
}

export function ShortcutSettings(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [capturing, setCapturing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, setRevision] = useState(0)
  const refresh = (): void => setRevision((value) => value + 1)

  useEffect(() => {
    if (!capturing) return
    const onKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (
        event.key === 'Escape' &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        setCapturing(null)
        setError(null)
        return
      }
      const binding = formatEventBinding(event)
      if (!binding) return
      const conflict = findBindingConflict(binding, capturing)
      if (conflict) {
        setError(
          `与「${conflict.title}」的快捷键 ${bindingLabel(binding)} 冲突，请换一个组合`
        )
        return
      }
      setCommandBinding(capturing, [binding])
      setCapturing(null)
      setError(null)
      refresh()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [capturing])

  const overrides = getKeymapOverrides()
  const groups = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const filtered = COMMANDS.filter(
      (command) =>
        getCommandKeys(command).length > 0 &&
        (keyword ? commandSearchText(command).includes(keyword) : true)
    )
    const map = new Map<string, CommandDef[]>()
    for (const command of filtered) {
      const list = map.get(command.group) ?? []
      list.push(command)
      map.set(command.group, list)
    }
    return [...map.entries()].sort((a, b) => {
      const ai = GROUP_ORDER.indexOf(a[0])
      const bi = GROUP_ORDER.indexOf(b[0])
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
    })
  }, [query, capturing, overrides])

  const overrideCount = Object.keys(overrides).length

  return (
    <div className="shortcut-settings">
      <div className="shortcut-toolbar">
        <div className="shortcut-search-inline">
          <Search size={13.5} />
          <input
            className="input"
            value={query}
            placeholder="搜索命令或快捷键，例如：返回、Ctrl+E…"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn h-8 px-2.5 text-[11px]"
          disabled={overrideCount === 0}
          onClick={() => {
            resetAllKeymapOverrides()
            setCapturing(null)
            setError(null)
            refresh()
          }}
        >
          <RotateCcw size={12.5} />
          全部恢复默认
        </button>
      </div>

      <div className="shortcut-setting-hint">
        <Keyboard size={12.5} />
        <span>
          点击「修改」后直接按下新快捷键（需包含一个非修饰键）；Esc 取消。已自定义 {overrideCount} 项。
        </span>
      </div>
      {error ? <div className="shortcut-setting-error">{error}</div> : null}

      <div className="shortcut-setting-scroll">
        {groups.length === 0 ? (
          <div className="shortcut-setting-empty">没有匹配的快捷键。</div>
        ) : (
          groups.map(([group, commands]) => (
            <section key={group} className="shortcut-setting-group">
              <h4>{group}</h4>
              <div className="shortcut-setting-list">
                {commands.map((command) => {
                  const keys = getCommandKeys(command)
                  const customized = Boolean(overrides[command.id])
                  const capturingThis = capturing === command.id
                  return (
                    <div
                      key={command.id}
                      className={`shortcut-setting-row ${capturingThis ? 'capturing' : ''}`}
                    >
                      <div className="shortcut-setting-name">
                        <span>{command.title}</span>
                        {customized ? <em>已自定义</em> : null}
                      </div>
                      <div className="shortcut-setting-keys">
                        {capturingThis ? (
                          <span className="shortcut-capture-text">请按下新快捷键…（Esc 取消）</span>
                        ) : (
                          keys.map((key) => <kbd key={key}>{bindingLabel(key)}</kbd>)
                        )}
                      </div>
                      <div className="shortcut-setting-actions">
                        <button
                          type="button"
                          className="btn h-7 px-2 text-[10.5px]"
                          onClick={() => {
                            setError(null)
                            setCapturing(capturingThis ? null : command.id)
                          }}
                        >
                          {capturingThis ? '取消' : '修改'}
                        </button>
                        <button
                          type="button"
                          className="btn h-7 px-2 text-[10.5px]"
                          disabled={!customized}
                          onClick={() => {
                            resetCommandBinding(command.id)
                            setError(null)
                            refresh()
                          }}
                        >
                          恢复默认
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
