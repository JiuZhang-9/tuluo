import { useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  Download,
  FolderOpen,
  GitBranch,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck
} from 'lucide-react'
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
  ['0.2', '文件操作、版本组、备注与颜色、撤销栈', '下一步'],
  ['0.3', 'Office / CAD 预览、缩略图、相册视图', '计划中'],
  ['0.4', '任务、时间轴、审查记录、台账导出', '计划中'],
  ['0.5', '资料库、知识库、全文搜索', '计划中'],
  ['0.6', '项目地图、打包交付、数据包导入导出', '计划中'],
  ['0.7', 'AI 智能体（MCP）、云同步、macOS 构建', '计划中']
]

export function SettingsPage(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const checkUpdates = useAppStore((s) => s.checkUpdates)
  const installUpdate = useAppStore((s) => s.installUpdate)
  const notify = useAppStore((s) => s.notify)
  const [opening, setOpening] = useState(false)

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
    </div>
  )
}
