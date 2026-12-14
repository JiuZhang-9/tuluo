import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FolderOpen,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Unplug
} from 'lucide-react'
import type { SyncStatus } from '@shared/types'
import { ConfirmDialog } from '../components/Dialog'
import { formatDate } from '../lib/format'
import { useAppStore } from '../store'

const REPO_URL = 'https://github.com/JiuZhang-9/tuluo'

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
    <section className="card overflow-hidden">
      <div className="border-b border-white/[0.06] px-5 py-4">
        <div className="text-[12.5px] font-medium text-text">{title}</div>
        {description ? <div className="mt-1 text-[11px] text-dim">{description}</div> : null}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

const ROADMAP = [
  ['0.1', '核心画布、项目文件夹、文件预览、自动更新', '已完成'],
  ['0.2', '文件操作、版本组、备注与颜色、撤销栈', '已完成'],
  ['0.3', 'Office / CAD 预览、缩略图', '已完成'],
  ['0.4', '任务、时间轴、审查记录、台账导出', '已完成'],
  ['0.5', '资料库、知识库、全文搜索', '已完成'],
  ['0.6', '项目地图、打包交付、数据包导入导出', '已完成'],
  ['0.7', 'MCP 智能体、加密同步', '已完成'],
  ['0.8', '多选、拖拽、回收站、撤销/重做、文件身份、版本组框、相册、命令面板', '已完成'],
  ['0.9', 'Office/CAD 边界、资料库导入、知识库页面树、全局搜索', '已完成'],
  ['0.10', '任务依赖/拖拽、时间轴拖拽、交付改动标记、MCP 写权限', '已完成'],
  ['1.0', '单元测试、每日备份、sandbox、安全与发布基线', '已完成']
]

export function SettingsPage(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const checkUpdates = useAppStore((s) => s.checkUpdates)
  const installUpdate = useAppStore((s) => s.installUpdate)
  const canvasAutoFocus = useAppStore((s) => s.canvasAutoFocus)
  const setCanvasAutoFocus = useAppStore((s) => s.setCanvasAutoFocus)
  const notify = useAppStore((s) => s.notify)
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
      <div className="mx-auto w-full max-w-[860px] px-8 py-9">
        <h1 className="text-[22px] font-semibold tracking-tight text-text">设置</h1>
        <p className="mt-1.5 text-[12px] text-muted">版本、更新、数据位置和后续路线。</p>

        <div className="mt-7 flex flex-col gap-4">
          <Section title="关于图络" description="以思维导图管理项目与资料，本地优先，文件留在原处。">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-[11.5px]">
              <div>
                <div className="text-dim">当前版本</div>
                <div className="mt-1 font-mono text-[13px] text-text">v{appInfo?.version ?? '0.1.0'}</div>
              </div>
              <div>
                <div className="text-dim">运行环境</div>
                <div className="mt-1 text-text">
                  Electron {appInfo?.electron ?? '—'} · {appInfo?.platform ?? '—'} {appInfo?.arch ?? ''}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button className="btn" onClick={openRepo}>
                  <GitBranch size={14} />
                  GitHub 仓库
                  <ArrowUpRight size={12} />
                </button>
              </div>
            </div>
          </Section>

          <Section title="软件更新" description="通过 GitHub Releases 自动更新，安装包只从你的仓库发布。">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
          </Section>

          <Section title="画布与交互" description="控制画布视野和节点交互行为。">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[12px] text-text">展开/收起文件夹时自动聚焦画布</div>
                <div className="mt-1 text-[10.5px] leading-relaxed text-dim">
                  打开或收起节点后，画布会平滑缩放到合适视野；关闭后保持当前视野不动，需要时可按 F 聚焦选中节点或整体画布。
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={canvasAutoFocus}
                aria-label="展开/收起文件夹时自动聚焦画布"
                className={`relative h-[18px] w-[34px] flex-none rounded-full border transition-colors ${
                  canvasAutoFocus ? 'border-accent/50 bg-accent/35' : 'border-white/10 bg-white/[0.06]'
                }`}
                onClick={() => setCanvasAutoFocus(!canvasAutoFocus)}
              >
                <span
                  className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all ${
                    canvasAutoFocus ? 'left-[17px] bg-accent' : 'left-[3px] bg-muted'
                  }`}
                />
              </button>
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

          <Section title="路线图" description="按 GitHub 提交和 Release 推进，所有版本都可自动更新。">
            <div className="flex flex-col">
              {ROADMAP.map(([version, title, state], index) => (
                <div
                  key={version}
                  className={`flex items-center gap-3 py-2.5 ${
                    index === ROADMAP.length - 1 ? '' : 'border-b border-white/[0.045]'
                  }`}
                >
                  <span
                    className={`w-9 flex-none font-mono text-[10.5px] ${
                      state === '已完成' ? 'text-accent' : 'text-dim'
                    }`}
                  >
                    v{version}
                  </span>
                  <span className="flex-1 text-[11.5px] text-muted">{title}</span>
                  <span
                    className={`badge flex-none ${
                      state === '已完成'
                        ? 'border-accent/25 bg-accent/10 text-accent'
                        : state === '下一步'
                          ? 'border-blue/25 bg-blue/10 text-blue'
                          : ''
                    }`}
                  >
                    {state === '已完成' ? <Rocket size={10} /> : null}
                    {state}
                  </span>
                </div>
              ))}
            </div>
          </Section>

          <div className="pb-4 text-[10.5px] leading-relaxed text-dim">
            图络是原创实现，与「案序」等同类产品没有隶属关系；仅参考行业通用的功能形态，
            不复制其代码、图标、文案或品牌资源。项目代码与发布包见 GitHub 仓库。
          </div>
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
