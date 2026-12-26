import { useEffect, useState } from 'react'
import { FileCog, FolderOpen, Power, Radio, Send, X } from 'lucide-react'
import type { AppClientSettings } from '@shared/types'
import { errorText } from '../lib/format'
import { useAppStore } from '../store'

const QUICK_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'png', 'jpg', 'mp4', 'dwg']

function SettingsBlock({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="card settings-card overflow-hidden">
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
  const [lanTitle, setLanTitle] = useState('')
  const [lanBody, setLanBody] = useState('')

  useEffect(() => {
    let active = true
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
