import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import {
  COMMANDS,
  bindingLabel,
  commandKeysLabel,
  commandSearchText,
  getCommandKeys,
  useCommandHandler
} from '../lib/keymap'
import { hasOpenOverlay } from '../lib/overlay'
import { Modal } from './Dialog'

const GROUP_ORDER = ['全局', '导航', '外观', '项目', '画布', '任务', '审查', '知识库']

const GESTURES: Array<[string, string]> = [
  ['单击节点', '选中文件预览 / 查看文件夹详情'],
  ['双击文件', '用系统默认应用打开'],
  ['双击文件夹', '展开或收起'],
  ['Enter（选中文件夹）', '进入文件夹子图'],
  ['Backspace（未选中时）', '返回上一级'],
  ['Ctrl+B', '展开 / 收起侧边栏'],
  ['Ctrl+E', '展开 / 收起选中的文件夹'],
  ['左键拖空白', '框选（拖动时实时高亮）'],
  ['Ctrl / Shift + 单击', '增减选择 / 从锚点连选'],
  ['左键拖动节点到文件夹', '移动（松手后确认；Alt 拖动为引用）'],
  ['中键 / 空格 + 左键拖动', '平移画布'],
  ['滚轮', '缩放画布'],
  ['右键节点 / 空白', '节点菜单 / 画布菜单'],
  ['节点悬浮按钮', '新建子项 / 文件操作 / 预览 / 更多操作']
]

export function ShortcutHelp(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  useCommandHandler('global.help', () => {
    if (open) {
      setOpen(false)
      return
    }
    if (hasOpenOverlay()) return
    setOpen(true)
  })

  const groups = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const filtered = COMMANDS.filter(
      (command) =>
        getCommandKeys(command).length > 0 &&
        command.id !== 'context.escape' &&
        (keyword ? commandSearchText(command).includes(keyword) : true)
    )
    const map = new Map<string, typeof COMMANDS>()
    for (const command of filtered) {
      const list = map.get(command.group) ?? []
      list.push(command)
      map.set(command.group, list)
    }
    return [...map.entries()].sort(
      (a, b) => GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0])
    )
  }, [query])

  return (
    <Modal open={open} title="快捷键与操作帮助" onClose={() => setOpen(false)} width={760}>
      <div className="shortcut-help">
        <div className="shortcut-search">
          <Search size={14} />
          <input
            className="input"
            value={query}
            placeholder="搜索快捷键或动作，例如：返回、主题、文件夹…"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="shortcut-scroll">
          {groups.map(([group, items]) => (
            <section key={group} className="shortcut-group">
              <h4>{group}</h4>
              <div className="shortcut-grid">
                {items.map((command) => (
                  <div key={command.id} className="shortcut-item">
                    <span className="shortcut-title">{command.title}</span>
                    <span className="shortcut-keys">
                      {getCommandKeys(command).map((key) => (
                        <kbd key={key}>{bindingLabel(key)}</kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {groups.length === 0 ? (
            <div className="command-empty">没有匹配的快捷键。</div>
          ) : null}

          <section className="shortcut-group">
            <h4>画布鼠标手势</h4>
            <div className="shortcut-grid">
              {GESTURES.map(([gesture, action]) => (
                <div key={gesture} className="shortcut-item">
                  <span className="shortcut-title">{action}</span>
                  <span className="shortcut-keys">
                    <kbd>{gesture}</kbd>
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="command-footer">
          <span>
            <kbd>F1</kbd> 打开 / 关闭 · <kbd>Esc</kbd> 关闭 · <kbd>Ctrl+,</kbd> 设置
          </span>
          <span>快捷键可在设置中查看</span>
        </div>
      </div>
    </Modal>
  )
}
