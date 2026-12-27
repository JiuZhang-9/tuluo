import { useEffect, useState } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import {
  ArrowUpRight,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FolderOpen,
  GitBranch,
  History,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unplug
} from 'lucide-react'
import type { SyncStatus } from '@shared/types'
import { AppBehaviorSettings } from '../components/AppBehaviorSettings'
import { ConfirmDialog } from '../components/Dialog'
import { Logo } from '../components/Logo'
import { ShortcutSettings } from '../components/ShortcutSettings'
import { CHANGELOG } from '../lib/changelog'
import { formatDate } from '../lib/format'
import {
  useAppearance,
  type CanvasBackground,
  type CanvasDensity,
  type ThemeChoice
} from '../stores/appearance'
import { useAppStore } from '../store'

const REPO_URL = 'https://github.com/JiuZhang-9/tuluo'

const THEME_OPTIONS: Array<{
  id: ThemeChoice
  name: string
  desc: string
  colors: string[]
}> = [
  {
    id: 'system',
    name: '跟随系统',
    desc: '浅色用白模，深色用声呐',
    colors: ['#e9eef2', '#2c55d9', '#0e1114', '#f26b3a']
  },
  {
    id: 'maquette',
    name: '白模 Maquette',
    desc: '冷白、群青主操作、荧光笔黄',
    colors: ['#e9eef2', '#ffffff', '#2c55d9', '#f2d64b']
  },
  {
    id: 'sonar',
    name: '声呐 Sonar',
    desc: '石墨黑、信号橙、冷钢蓝',
    colors: ['#0e1114', '#161b20', '#f26b3a', '#5e97c7']
  },
  {
    id: 'folio',
    name: '案卷 Folio',
    desc: '暖纸、墨蓝、朱砂、宋体标题',
    colors: ['#efebe2', '#fffdf7', '#214b63', '#b9462c']
  }
]

function Section({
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
        {description ? <div className="mt-1 text-[11.5px] leading-relaxed text-dim">{description}</div> : null}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

const BG_MODES: Array<{ id: CanvasBackground; label: string }> = [
  { id: 'dots', label: '点点' },
  { id: 'blank', label: '纯空白' },
  { id: 'grid', label: '格格纸' }
]

function renderMarkdown(content: string): string {
  return DOMPurify.sanitize(marked.parse(content) as string)
}

export function SettingsPage(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const checkUpdates = useAppStore((s) => s.checkUpdates)
  const installUpdate = useAppStore((s) => s.installUpdate)
  const canvasAutoFocus = useAppStore((s) => s.canvasAutoFocus)
  const setCanvasAutoFocus = useAppStore((s) => s.setCanvasAutoFocus)
  const canvasRestoreViewport = useAppStore((s) => s.canvasRestoreViewport)
  const setCanvasRestoreViewport = useAppStore((s) => s.setCanvasRestoreViewport)
  const notify = useAppStore((s) => s.notify)
  const theme = useAppearance((s) => s.theme)
  const dock = useAppearance((s) => s.dock)
  const canvasView = useAppearance((s) => s.canvasView)
  const canvasBg = useAppearance((s) => s.canvasBg)
  const canvasDensity = useAppearance((s) => s.canvasDensity)
  const uiScale = useAppearance((s) => s.uiScale)
  const setTheme = useAppearance((s) => s.setTheme)
  const setDock = useAppearance((s) => s.setDock)
  const setCanvasView = useAppearance((s) => s.setCanvasView)
  const setCanvasBg = useAppearance((s) => s.setCanvasBg)
  const setCanvasDensity = useAppearance((s) => s.setCanvasDensity)
  const setUiScale = useAppearance((s) => s.setUiScale)
  const [opening, setOpening] = useState(false)
  const [sync, setSync] = useState<SyncStatus | null>(null)
  const [syncPassword, setSyncPassword] = useState('')
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncConfirm, setSyncConfirm] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        setSync(await window.tuluo.syncStatus())
      } catch {
        // ignore
      }
    })()
    return window.tuluo.onSyncStatus((status) => setSync(status))
  }, [])

  const refreshSync = async (): Promise<void> => {
    try {
      setSync(await window.tuluo.syncStatus())
    } catch (error) {
      notify('error', `读取同步状态失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const chooseSyncFolder = async (): Promise<void> => {
    try {
      const folder = await window.tuluo.selectFolder()
      if (!folder) return
      setSyncBusy(true)
      const next = await window.tuluo.syncConfigure({ folder })
      setSync(next)
      notify('success', '同步文件夹已设置，请继续设置同步密码')
    } catch (error) {
      notify('error', `设置同步文件夹失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const saveSyncPassword = async (): Promise<void> => {
    if (!syncPassword.trim()) {
      notify('error', '请输入同步密码')
      return
    }
    setSyncBusy(true)
    try {
      const next = await window.tuluo.syncConfigure({ password: syncPassword.trim() })
      setSync(next)
      setSyncPassword('')
      notify('success', '同步密码已保存（本机加密存储）')
    } catch (error) {
      notify('error', `保存同步密码失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const setSyncEnabled = async (enabled: boolean): Promise<void> => {
    if (enabled && (!sync?.configured || !sync.passwordSet)) {
      notify('error', '请先设置同步文件夹和同步密码')
      return
    }
    setSyncBusy(true)
    try {
      const next = await window.tuluo.syncConfigure({ enabled })
      setSync(next)
      if (enabled) notify('success', '自动同步已开启，每 60 秒同步一次')
    } catch (error) {
      notify('error', `切换同步失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const runSync = async (): Promise<void> => {
    setSyncBusy(true)
    try {
      const result = await window.tuluo.syncRun()
      await refreshSync()
      const summary = `同步完成：上传 ${result.uploaded} · 下载 ${result.downloaded} · 跳过 ${result.skipped}${
        result.conflicts ? ` · 冲突/错误 ${result.conflicts}` : ''
      }`
      notify(
        result.conflicts ? 'info' : 'success',
        result.message ? `${summary} · ${result.message}` : summary
      )
    } catch (error) {
      notify('error', `同步失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const disconnect = async (): Promise<void> => {
    setSyncBusy(true)
    try {
      const next = await window.tuluo.syncDisconnect()
      setSync(next)
      notify('success', '已断开加密同步')
    } catch (error) {
      notify('error', `断开同步失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncBusy(false)
    }
  }

  const statusText = (() => {
    switch (updateStatus.state) {
      case 'checking':
        return '正在检查更新…'
      case 'available':
        return `发现新版本 ${updateStatus.version ?? ''}，正在下载`
      case 'downloading':
        return `正在下载新版本 ${updateStatus.percent ?? 0}%`
      case 'downloaded':
        return `新版本 ${updateStatus.version ?? ''} 已下载，重启后安装`
      case 'not-available':
        return '已是最新版本'
      case 'error':
        return updateStatus.message || '检查更新失败'
      case 'disabled':
        return '开发模式不检查更新'
      default:
        return '尚未检查更新'
    }
  })()

  const openDataDir = async (): Promise<void> => {
    setOpening(true)
    try {
      await window.tuluo.openDataDir()
    } catch (error) {
      notify('error', error instanceof Error ? error.message : '打开数据目录失败')
    } finally {
      setOpening(false)
    }
  }

  const openRepo = (): void => {
    void window.tuluo.openExternal(REPO_URL).catch(() => notify('error', '无法打开 GitHub'))
  }

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[920px] px-8 py-8">
        <div className="page-head-modern">
          <div>
            <h1>设置</h1>
            <p>外观主题、画布背景、界面缩放、快捷键、系统行为与数据位置。</p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Section title="外观主题" description="三套配色共用同一套布局与组件；跟随系统在浅色时用白模、深色时用声呐，案卷为独立主题。">
            <div className="theme-grid">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="theme-option"
                  aria-pressed={theme === option.id}
                  onClick={() => setTheme(option.id)}
                >
                  <span className="opt-colors" aria-hidden="true">
                    {option.colors.map((color) => (
                      <span key={color} style={{ background: color }} />
                    ))}
                  </span>
                  <span className="opt-name-row">
                    <span className="opt-name">{option.name}</span>
                    <span className="opt-check" aria-hidden="true" />
                  </span>
                  <span className="opt-desc">{option.desc}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section title="布局与画布" description="详情栏位置与画布视图独立于主题，任意主题都可以自由搭配。">
            <div className="setting-list">
              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">详情栏位置</div>
                  <div className="setting-desc">
                    底部详情栏列出文件信息、预览和读数状态；右侧检查卡让画布纵向更完整。
                  </div>
                </div>
                <div className="seg" role="group" aria-label="详情栏位置">
                  <button type="button" aria-pressed={dock === 'bottom'} onClick={() => setDock('bottom')}>
                    底部
                  </button>
                  <button type="button" aria-pressed={dock === 'right'} onClick={() => setDock('right')}>
                    右侧
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">画布视图</div>
                  <div className="setting-desc">
                    导图是默认视图；文件树是画布的另一种视图，两者共享项目目录、选区与预览。也可以在画布上方切换。
                  </div>
                </div>
                <div className="seg" role="group" aria-label="画布视图">
                  <button type="button" aria-pressed={canvasView === 'map'} onClick={() => setCanvasView('map')}>
                    导图
                  </button>
                  <button type="button" aria-pressed={canvasView === 'tree'} onClick={() => setCanvasView('tree')}>
                    文件树
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">展开 / 收起文件夹时自动聚焦画布</div>
                  <div className="setting-desc">
                    打开或收起节点后，画布会平滑缩放到合适视野；关闭后保持当前视野不动，需要时可按 F 聚焦选中节点或整体画布。
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={canvasAutoFocus}
                  aria-label="展开/收起文件夹时自动聚焦画布"
                  className="app-switch"
                  onClick={() => setCanvasAutoFocus(!canvasAutoFocus)}
                >
                  <span />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">打开项目时恢复上次画布位置</div>
                  <div className="setting-desc">
                    每个项目单独记住上次浏览的文件夹子图层级、缩放和平移位置，重新打开时直接回到原处，不再自动适应画布；关闭后每次打开都会适应当前画布。
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={canvasRestoreViewport}
                  aria-label="打开项目时恢复上次画布位置"
                  className="app-switch"
                  onClick={() => setCanvasRestoreViewport(!canvasRestoreViewport)}
                >
                  <span />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">画布背景模式</div>
                  <div className="setting-desc">
                    点点、纯空白或格格纸；画布左下角的小按钮也可以快速切换。
                  </div>
                </div>
                <div className="seg" role="group" aria-label="画布背景模式">
                  {BG_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={canvasBg === mode.id}
                      onClick={() => setCanvasBg(mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">背景疏密</div>
                  <div className="setting-desc">
                    1 级为默认间距，2 级 ×1.5，3 级 ×2；纯空白背景不显示疏密。
                  </div>
                </div>
                <div className="seg" role="group" aria-label="画布背景疏密">
                  {([1, 2, 3] as CanvasDensity[]).map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={canvasDensity === level}
                      disabled={canvasBg === 'blank'}
                      onClick={() => setCanvasDensity(level)}
                    >
                      {level} 级
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-copy">
                  <div className="setting-title">界面缩放</div>
                  <div className="setting-desc">
                    90% 到 110%，步长 5%。调整整个界面的显示比例，不影响项目文件和画布数据。
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={90}
                    max={110}
                    step={5}
                    value={Math.round(uiScale * 100)}
                    aria-label="界面缩放比例"
                    onChange={(event) => setUiScale(Number(event.target.value) / 100)}
                    style={{ width: 132 }}
                  />
                  <span className="w-10 text-right font-mono text-[11.5px] text-text">
                    {Math.round(uiScale * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </Section>

          <Section title="快捷键" description="所有快捷键集中在同一套注册表里，可以在下面逐项修改；修改后命令面板、帮助面板和全局按键立即生效。">
            <ShortcutSettings />
          </Section>

          <AppBehaviorSettings />

          <Section title="关于图络" description="让项目文件夹自己组成一张可展开、可检索的思维导图。">
            <div className="about-hero">
              <div className="about-mark" aria-hidden="true">
                <Logo size={24} />
              </div>
              <div>
                <div className="about-name">图络 TuLuo</div>
                <div className="about-slogan">以思维导图管理项目与资料 · 本地优先，文件留在原处</div>
              </div>
            </div>

            <div className="about-grid">
              <div className="about-cell">
                <div className="k">应用版本</div>
                <div className="v font-mono">v{appInfo?.version ?? '—'}</div>
              </div>
              <div className="about-cell">
                <div className="k">运行环境</div>
                <div className="v">
                  Electron {appInfo?.electron ?? '—'} · {appInfo?.platform ?? '—'} {appInfo?.arch ?? ''}
                </div>
              </div>
              <div className="about-cell">
                <div className="k">自动检查更新</div>
                <div className="v">启动后 8 秒首次检查，之后每 15 分钟检查一次</div>
              </div>
              <div className="about-cell" style={{ gridColumn: 'span 2' }}>
                <div className="k">技术栈</div>
                <div className="v">
                  Electron 45 · React 19 · TypeScript · Vite · React Flow · pdf.js · electron-builder / electron-updater · MCP SDK · Leaflet / shpjs
                </div>
              </div>
              <div className="about-cell">
                <div className="k">仓库地址</div>
                <div className="v font-mono">github.com/JiuZhang-9/tuluo</div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-1 px-3 py-2.5">
              <div className="flex items-center gap-2.5 text-[12px]">
                {updateStatus.state === 'checking' || updateStatus.state === 'downloading' ? (
                  <Loader2 size={15} className="animate-spin text-blue" />
                ) : updateStatus.state === 'downloaded' ? (
                  <Download size={15} className="text-accent" />
                ) : updateStatus.state === 'error' ? (
                  <RefreshCw size={15} className="text-rose" />
                ) : (
                  <CheckCircle2 size={15} className="text-muted" />
                )}
                <span className="text-muted">{statusText}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="btn"
                  disabled={updateStatus.state === 'checking' || updateStatus.state === 'downloading'}
                  onClick={() => void checkUpdates()}
                >
                  <RefreshCw size={13.5} />
                  检查更新
                </button>
                {updateStatus.state === 'downloaded' ? (
                  <button className="btn btn-primary" onClick={() => void installUpdate()}>
                    <Download size={13.5} />
                    重启并安装
                  </button>
                ) : null}
              </div>
            </div>

            <div className="about-actions">
              <button className="btn" onClick={openRepo}>
                <GitBranch size={14} />
                GitHub 仓库
                <ArrowUpRight size={12} />
              </button>
              <button
                className="btn"
                onClick={() => {
                  const element = document.getElementById('settings-changelog')
                  if (element instanceof HTMLDetailsElement) element.open = true
                  element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                <History size={14} />
                查看更新日志
              </button>
            </div>

            <div className="about-disclaimer">
              <b>免责声明：</b>图络是原创桌面软件，与「案序」等同类产品没有隶属关系，不包含或复制其代码、图标、文案或品牌资源。软件按现状提供，项目文件由用户自行保管与备份；使用本软件产生的任何直接或间接损失由用户自行承担。第三方开源依赖遵循各自许可证。
            </div>
          </Section>

          <Section title="数据与存储" description="项目文件不会被复制或移动，图络只保存项目引用和画布状态。">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-lg border border-white/8 bg-white/[0.03]">
                <Database size={15} className="text-blue" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-dim">数据目录</div>
                <div className="mt-1 break-all font-mono text-[11px] text-muted">
                  {appInfo?.userData ?? '—'}
                </div>
              </div>
              <button className="btn flex-none" disabled={opening} onClick={() => void openDataDir()}>
                <FolderOpen size={13.5} />
                打开
              </button>
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-accent/15 bg-accent/[0.045] px-3 py-2.5 text-[11px] leading-relaxed text-muted">
              <ShieldCheck size={14} className="mt-0.5 flex-none text-accent" />
              数据默认只保存在本机。后续云同步会采用端到端加密，项目原文件始终由你自己掌控。
            </div>
          </Section>

          <Section
            title="加密同步"
            description="把项目元数据、任务、审查、备注和知识库加密后放进 OneDrive / Nutstore / WPS 等同步文件夹，实现多台电脑之间的端到端加密同步。"
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-lg border border-white/8 bg-white/[0.03]">
                  <Cloud size={16} className={sync?.enabled ? 'text-accent' : 'text-muted'} />
                </div>
                <div>
                  <div className="text-[11.5px] text-text">
                    {!sync?.configured
                      ? '未配置'
                      : sync.enabled
                        ? '自动同步已开启'
                        : '已配置，自动同步关闭'}
                  </div>
                  <div className="mt-0.5 max-w-[440px] truncate text-[10px] text-dim" title={sync?.folder}>
                    {sync?.folder || '选择一个云盘里的同步文件夹'}
                  </div>
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button className="btn" disabled={syncBusy} onClick={() => void chooseSyncFolder()}>
                  <FolderOpen size={13.5} />
                  选择文件夹
                </button>
                <button
                  className="btn"
                  disabled={syncBusy || !sync?.configured || !sync.passwordSet}
                  onClick={() => void runSync()}
                >
                  {syncBusy ? <Loader2 size={13.5} className="animate-spin" /> : <RefreshCw size={13.5} />}
                  立即同步
                </button>
                {sync?.configured ? (
                  <button
                    className="icon-btn"
                    title="断开同步"
                    onClick={() => setSyncConfirm(true)}
                  >
                    <Unplug size={14} />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-[10.5px] text-dim">
                <KeyRound size={11} />
                同步密码
              </div>
              <input
                className="input h-8 w-[220px]"
                type="password"
                value={syncPassword}
                placeholder={sync?.passwordSet ? '已设置，输入新密码可更换' : '至少 6 位'}
                onChange={(event) => setSyncPassword(event.target.value)}
              />
              <button
                className="btn h-8 px-2.5 text-[11px]"
                disabled={syncBusy || !syncPassword.trim()}
                onClick={() => void saveSyncPassword()}
              >
                保存密码
              </button>
              <label className="ml-2 flex items-center gap-1.5 text-[10.5px] text-muted">
                <input
                  type="checkbox"
                  checked={Boolean(sync?.enabled)}
                  disabled={syncBusy || !sync?.configured || !sync.passwordSet}
                  onChange={(event) => void setSyncEnabled(event.target.checked)}
                />
                开启自动同步（每 60 秒）
              </label>
              {sync?.passwordSet ? (
                <span className="badge border-accent/20 text-accent">
                  <Lock size={9} /> 密码已加密保存
                </span>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[10px] text-dim">
              <span>设备 ID：{sync?.deviceId?.slice(0, 8) ?? '—'}</span>
              <span>上次同步：{sync?.lastSyncAt ? formatDate(sync.lastSyncAt) : '还没有'}</span>
              {sync?.lastError ? <span className="text-rose">最近错误：{sync.lastError}</span> : null}
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue/15 bg-blue/[0.045] px-3 py-2.5 text-[10.5px] leading-relaxed text-muted">
              <ShieldCheck size={14} className="mt-0.5 flex-none text-blue" />
              同步文件使用 AES-256-GCM 加密，密码只在本机通过系统安全存储保存；原项目文件不会上传，只同步图络的元数据、任务、审查、备注和知识库。
            </div>
          </Section>

          <Section title="更新日志" description="每个版本的主要变更；默认折叠，点击展开查看详细说明。">
            <details id="settings-changelog" className="settings-changelog">
              <summary>更新日志 · 共 {CHANGELOG.length} 个版本</summary>
              <div className="changelog-list">
                {CHANGELOG.map((entry) => (
                  <details key={entry.version} className="changelog-entry">
                    <summary>
                      {entry.version}
                      <em>{entry.body.split(/\r?\n/).find((line) => line.trim())?.slice(0, 80) ?? ''}</em>
                    </summary>
                    <div
                      className="changelog-body"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(entry.body) }}
                    />
                  </details>
                ))}
              </div>
            </details>
          </Section>
        </div>
      </div>

      <ConfirmDialog
        open={syncConfirm}
        title="断开加密同步"
        message="断开后本机不再自动同步，同步文件夹里的加密文件不会被删除。重新配置文件夹和密码即可恢复。"
        confirmText="断开"
        danger
        onClose={() => setSyncConfirm(false)}
        onConfirm={() => void disconnect()}
      />
    </div>
  )
}
