import { useEffect, useState } from 'react'
import { AppWindow, FileCog, FolderOpen, RefreshCw, Send, X } from 'lucide-react'
import type {
  AppClientSettings,
  ContextMenuItem,
  ContextMenuItemTarget,
  ContextMenuPreset
} from '@shared/types'
import { errorText } from '../lib/format'
import { useAppStore } from '../store'

const QUICK_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'png', 'jpg', 'mp4', 'dwg']

function SettingsBlock({
  id,
  title,
  description,
  children
}: {
  id?: string
  title: string
  description?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section id={id} className="card settings-card overflow-hidden">
      <div className="border-b border-line px-5 py-4">
        <div className="text-[13px] font-semibold text-text">{title}</div>
        {description ? (
          <div className="mt-1 text-[11.5px] leading-relaxed text-dim">{description}</div>
        ) : null}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

function Switch({
  checked,
  label,
  onChange
}: {
  checked: boolean
  label: string
  onChange: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="app-switch"
      onClick={onChange}
    >
      <span />
    </button>
  )
}

export function AppBehaviorSettings(): React.JSX.Element {
  const notify = useAppStore((s) => s.notify)
  const [client, setClient] = useState<AppClientSettings | null>(null)
  const [startup, setStartup] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [newExt, setNewExt] = useState('')
  const [newProgram, setNewProgram] = useState('')
  const [newToolLabel, setNewToolLabel] = useState('')
  const [newToolProgram, setNewToolProgram] = useState('')
  const [newToolArgs, setNewToolArgs] = useState('')
  const [newToolTarget, setNewToolTarget] = useState<ContextMenuItemTarget>('file')
  const [presets, setPresets] = useState<ContextMenuPreset[]>([])
  const [detecting, setDetecting] = useState(false)
  const [lanTitle, setLanTitle] = useState('')
  const [lanBody, setLanBody] = useState('')

  useEffect(() => {
    let active = true
    void window.tuluo
      .detectContextPresets()
      .then((list) => {
        if (active) setPresets(list)
      })
      .catch(() => undefined)
    void Promise.all([window.tuluo.getAppSettings(), window.tuluo.getStartupEnabled()])
      .then(([settings, startupEnabled]) => {
        if (!active) return
        setClient(settings)
        setStartup(startupEnabled)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const redetectPresets = async (): Promise<void> => {
    if (detecting) return
    setDetecting(true)
    try {
      setPresets(await window.tuluo.detectContextPresets())
    } catch {
      notify('error', '重新检测常用程序失败')
    } finally {
      setDetecting(false)
    }
  }

  const patchSettings = async (
    key: string,
    patch: Partial<AppClientSettings>,
    successMessage?: string
  ): Promise<boolean> => {
    if (!client || busy) return false
    setBusy(key)
    try {
      const next = await window.tuluo.updateAppSettings(patch)
      setClient(next)
      if (successMessage) notify('success', successMessage)
      return true
    } catch (error) {
      notify('error', `保存设置失败：${errorText(error)}`)
      return false
    } finally {
      setBusy(null)
    }
  }

  const toggleStartup = async (): Promise<void> => {
    if (busy) return
    setBusy('startup')
    try {
      const next = await window.tuluo.setStartupEnabled(!startup)
      setStartup(next)
      notify('success', next ? '已开启开机自动启动' : '已关闭开机自动启动')
    } catch (error) {
      notify('error', `设置开机启动失败：${errorText(error)}`)
    } finally {
      setBusy(null)
    }
  }

  const chooseProgram = async (onPicked: (program: string) => void): Promise<void> => {
    try {
      const program = await window.tuluo.selectExecutable()
      if (program) onPicked(program)
    } catch (error) {
      notify('error', `选择程序失败：${errorText(error)}`)
    }
  }

  const normalizeExt = (value: string): string => value.trim().toLowerCase().replace(/^\./, '')
  const openers = client?.fileOpeners ?? {}
  const openerEntries = Object.entries(openers).sort(([a], [b]) => a.localeCompare(b))
  const tools = client?.contextMenuItems ?? []
  const targetLabel: Record<ContextMenuItemTarget, string> = {
    file: '文件',
    folder: '文件夹',
    both: '两者'
  }

  const addTool = async (): Promise<void> => {
    const label = newToolLabel.trim()
    if (!label) {
      notify('error', '请输入右键菜单里显示的名称，例如 VS Code')
      return
    }
    if (!newToolProgram) {
      notify('error', '请先选择要启动的程序（.exe）')
      return
    }
    if (tools.length >= 20) {
      notify('info', '最多添加 20 个自定义右键程序')
      return
    }
    const item: ContextMenuItem = {
      id: crypto.randomUUID(),
      label: label.slice(0, 40),
      program: newToolProgram,
      ...(newToolArgs.trim() ? { args: newToolArgs.trim().slice(0, 500) } : {}),
      target: newToolTarget
    }
    const ok = await patchSettings(
      'context-tools',
      { contextMenuItems: [...tools, item] },
      `已添加右键工具「${item.label}」`
    )
    if (ok) {
      setNewToolLabel('')
      setNewToolProgram('')
      setNewToolArgs('')
      setNewToolTarget('file')
    }
  }

  const removeTool = (item: ContextMenuItem): void => {
    void patchSettings(
      `context-tool-${item.id}`,
      { contextMenuItems: tools.filter((tool) => tool.id !== item.id) },
      `已移除右键工具「${item.label}」`
    )
  }

  const togglePreset = (preset: ContextMenuPreset): void => {
    if (busy) return
    const active = tools.some((tool) => tool.id === preset.id)
    const next = active
      ? tools.filter((tool) => tool.id !== preset.id)
      : [
          ...tools,
          {
            id: preset.id,
            label: preset.label,
            program: preset.program,
            target: preset.target
          }
        ]
    if (next.length > 20) {
      notify('info', '最多启用/添加 20 个右键工具')
      return
    }
    void patchSettings(
      `preset-${preset.id}`,
      { contextMenuItems: next },
      active ? `已关闭「${preset.label}」` : `已启用「${preset.label}」`
    )
  }

  const addOpener = async (): Promise<void> => {
    const ext = normalizeExt(newExt)
    if (!/^[a-z0-9]{1,16}$/.test(ext)) {
      notify('error', '请输入有效的扩展名，例如 pdf 或 .docx')
      return
    }
    if (!newProgram) {
      notify('error', '请先选择用于打开该类型文件的程序')
      return
    }
    const ok = await patchSettings(
      'openers',
      { fileOpeners: { ...openers, [ext]: newProgram } },
      `.${ext} 已设置为使用所选程序打开`
    )
    if (ok) {
      setNewExt('')
      setNewProgram('')
    }
  }

  const changeOpener = (ext: string): void => {
    void chooseProgram((program) => {
      void patchSettings(
        `opener-${ext}`,
        { fileOpeners: { ...openers, [ext]: program } },
        `.${ext} 的默认打开程序已更新`
      )
    })
  }

  const removeOpener = (ext: string): void => {
    const next = { ...openers }
    delete next[ext]
    void patchSettings(
      `opener-${ext}`,
      { fileOpeners: next },
      `.${ext} 已恢复为系统默认打开方式`
    )
  }

  const sendAnnouncement = async (): Promise<void> => {
    if (!lanTitle.trim() && !lanBody.trim()) {
      notify('error', '请输入公告标题或内容')
      return
    }
    if (busy) return
    setBusy('lan-send')
    try {
      await window.tuluo.sendLanAnnouncement({ title: lanTitle, body: lanBody })
      notify('success', '公告已广播到局域网')
      setLanTitle('')
      setLanBody('')
    } catch (error) {
      notify('error', `发送公告失败：${errorText(error)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <SettingsBlock
        id="settings-behavior"
        title="启动与系统行为"
        description="开机启动、关闭窗口行为与局域网公告提醒保存在本机。"
      >
        <div className="setting-list">
          <div className="setting-row">
            <div className="setting-copy">
              <div className="setting-title">开机自动启动</div>
              <div className="setting-desc">
                登录 Windows 后自动启动图络；可在任务管理器启动项中查看。
              </div>
            </div>
            <Switch checked={startup} label="开机自动启动" onChange={() => void toggleStartup()} />
          </div>

          <div className="setting-row">
            <div className="setting-copy">
              <div className="setting-title">关闭主窗口时最小化到托盘</div>
              <div className="setting-desc">
                点击窗口关闭按钮时不退出程序，而是隐藏到系统托盘；右键托盘图标可退出图络。
              </div>
            </div>
            <Switch
              checked={Boolean(client?.minimizeToTray)}
              label="关闭主窗口时最小化到托盘"
              onChange={() => {
                const next = !client?.minimizeToTray
                void patchSettings(
                  'tray',
                  { minimizeToTray: next },
                  next ? '关闭窗口后将最小化到托盘' : '关闭窗口时将直接退出'
                )
              }}
            />
          </div>

          <div className="setting-row">
            <div className="setting-copy">
              <div className="setting-title">局域网公告提醒</div>
              <div className="setting-desc">
                监听本机局域网 UDP 39888 端口，接收同一局域网内其他图络用户发出的公告并以提示条提醒；只使用局域网广播，不经过互联网。
              </div>
            </div>
            <Switch
              checked={Boolean(client?.lanAnnounce)}
              label="局域网公告提醒"
              onChange={() => {
                const next = !client?.lanAnnounce
                void patchSettings(
                  'lan',
                  { lanAnnounce: next },
                  next ? '已开启局域网公告提醒' : '已关闭局域网公告提醒'
                )
              }}
            />
          </div>
        </div>

        {client?.lanAnnounce ? (
          <div className="lan-send-row">
            <input
              className="input w-[170px]"
              value={lanTitle}
              placeholder="公告标题（可选）"
              onChange={(event) => setLanTitle(event.target.value)}
            />
            <input
              className="input flex-1 min-w-[200px]"
              value={lanBody}
              placeholder="公告内容，例如：10 分钟后开会"
              onChange={(event) => setLanBody(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  void sendAnnouncement()
                }
              }}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy === 'lan-send'}
              onClick={() => void sendAnnouncement()}
            >
              <Send size={13} />
              发送公告
            </button>
          </div>
        ) : null}
      </SettingsBlock>

      <SettingsBlock
        id="settings-context-menu"
        title="右键菜单 · 快捷命令"
        description="不需要手动找程序：图络会自动检测电脑里已有的常用软件，打开右侧开关即可在右键「打开方式」二级菜单中出现。识别不到的软件再展开下方高级选项手动添加。"
      >
        <div className="context-preset-toolbar">
          <span>
            {presets.length > 0
              ? `已检测到 ${presets.length} 个常用程序，点击开关启用`
              : '没有检测到常用程序'}
          </span>
          <button
            type="button"
            className="context-preset-refresh"
            disabled={detecting}
            onClick={() => void redetectPresets()}
          >
            <RefreshCw size={12} className={detecting ? 'animate-spin' : undefined} />
            重新检测
          </button>
        </div>
        {presets.length > 0 ? (
          <div className="context-preset-list">
            {presets.map((preset) => {
              const enabled = tools.some((tool) => tool.id === preset.id)
              const pending = busy === `preset-${preset.id}`
              return (
                <div
                  key={preset.id}
                  className={`context-preset-row ${enabled ? 'enabled' : ''}`}
                >
                  <span className="context-tool-icon">
                    <AppWindow size={14} />
                  </span>
                  <div className="context-preset-copy">
                    <div className="context-preset-title">
                      {preset.label}
                      <span className="context-tool-target">{targetLabel[preset.target]}</span>
                      {enabled ? <span className="context-preset-on">已启用</span> : null}
                    </div>
                    <div className="context-preset-desc">{preset.description}</div>
                    <div className="context-preset-path" title={preset.program}>
                      {preset.program}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={preset.label}
                    className="app-switch"
                    disabled={pending}
                    onClick={() => togglePreset(preset)}
                  >
                    <span />
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}

        <details className="context-tool-advanced">
          <summary>
            高级：手动添加其他程序
            {tools.filter((tool) => !tool.id.startsWith('preset-')).length > 0
              ? `（${tools.filter((tool) => !tool.id.startsWith('preset-')).length}）`
              : ''}
          </summary>
          <div className="context-tool-advanced-body">
            {tools.filter((tool) => !tool.id.startsWith('preset-')).length === 0 ? (
              <div className="rounded-lg border border-dashed border-line-2 px-3 py-3 text-[11px] leading-relaxed text-dim">
                还没有手动添加的程序。日常使用上面的快捷命令即可；只有需要特定软件（如某款 CAD、
                Photoshop）时才在这里选择 .exe 添加。
              </div>
            ) : (
              <div className="opener-list !mt-0">
                {tools
                  .filter((tool) => !tool.id.startsWith('preset-'))
                  .map((item) => (
                    <div key={item.id} className="opener-row context-tool-row">
                      <span className="context-tool-icon">
                        <AppWindow size={13.5} />
                      </span>
                      <span className="context-tool-name" title={item.label}>
                        {item.label}
                      </span>
                      <span className="context-tool-target">{targetLabel[item.target]}</span>
                      <span
                        className="opener-path"
                        title={item.args ? `${item.program} ${item.args}` : item.program}
                      >
                        {item.program}
                        {item.args ? ` ${item.args}` : ''}
                      </span>
                      <button
                        type="button"
                        className="icon-btn h-7 w-7"
                        title={`移除「${item.label}」`}
                        aria-label={`移除 ${item.label}`}
                        disabled={busy === `context-tool-${item.id}`}
                        onClick={() => removeTool(item)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <div className="opener-add context-tool-add">
              <input
                className="input w-[150px]"
                value={newToolLabel}
                placeholder="显示名称，如 Photoshop"
                maxLength={40}
                onChange={(event) => setNewToolLabel(event.target.value)}
              />
              <select
                className="input w-[92px]"
                value={newToolTarget}
                aria-label="适用对象"
                onChange={(event) => setNewToolTarget(event.target.value as ContextMenuItemTarget)}
              >
                <option value="file">文件</option>
                <option value="folder">文件夹</option>
                <option value="both">文件和文件夹</option>
              </select>
              <button
                type="button"
                className="btn"
                onClick={() => void chooseProgram(setNewToolProgram)}
              >
                <FolderOpen size={13} />
                {newToolProgram ? '更换程序…' : '选择程序…'}
              </button>
              <input
                className="input min-w-[160px] flex-1"
                value={newToolArgs}
                placeholder="附加参数（可选，路径自动追加到末尾）"
                maxLength={500}
                onChange={(event) => setNewToolArgs(event.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy === 'context-tools'}
                onClick={() => void addTool()}
              >
                添加
              </button>
            </div>
            {newToolProgram ? (
              <div className="opener-path mt-1.5 text-[10px]">{newToolProgram}</div>
            ) : null}
            <div className="mt-2 text-[10px] leading-relaxed text-dim">
              最多 20 个；程序路径和参数只保存在本机设置，不会上传。点击后图络会把选中的文件或文件夹路径作为最后一个参数启动该程序。
            </div>
          </div>
        </details>
      </SettingsBlock>

      <SettingsBlock
        id="settings-openers"
        title="文件类型默认打开方式"
        description="为特定扩展名指定打开程序；未设置的类型继续使用 Windows 默认程序。双击、Enter 和「用系统应用打开」都会遵循这里的设置。"
      >
        {openerEntries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line-2 px-3 py-3 text-[11px] text-dim">
            当前所有文件类型都使用系统默认打开方式。
          </div>
        ) : (
          <div className="opener-list !mt-0">
            {openerEntries.map(([ext, program]) => (
              <div key={ext} className="opener-row">
                <span className="opener-ext">.{ext}</span>
                <span className="opener-path" title={program}>
                  {program}
                </span>
                <button
                  type="button"
                  className="btn h-7 px-2 text-[10.5px]"
                  disabled={busy === `opener-${ext}`}
                  onClick={() => changeOpener(ext)}
                >
                  更换
                </button>
                <button
                  type="button"
                  className="icon-btn h-7 w-7"
                  title={`清除 .${ext} 的默认程序`}
                  aria-label={`清除 .${ext} 的默认程序`}
                  disabled={busy === `opener-${ext}`}
                  onClick={() => removeOpener(ext)}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="opener-add">
          <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
            <FileCog size={12.5} />
            扩展名
          </div>
          <input
            className="input w-[88px]"
            value={newExt}
            placeholder=".pdf"
            spellCheck={false}
            onChange={(event) => setNewExt(event.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void chooseProgram(setNewProgram)}
          >
            <FolderOpen size={13} />
            {newProgram ? '更换程序…' : '选择程序…'}
          </button>
          <span className="opener-path min-w-[120px] flex-1">
            {newProgram || '尚未选择程序（.exe）'}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy === 'openers'}
            onClick={() => void addOpener()}
          >
            添加映射
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-dim">常用：</span>
          {QUICK_EXTENSIONS.map((ext) => (
            <button
              key={ext}
              type="button"
              className="batch-rename-chip"
              onClick={() => setNewExt(`.${ext}`)}
            >
              .{ext}
            </button>
          ))}
        </div>
      </SettingsBlock>
    </>
  )
}
