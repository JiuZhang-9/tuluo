import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { Logo } from './Logo'
import { useAppStore } from '../store'
import type { UpdateState } from '@shared/types'

const DOT_COLOR: Record<UpdateState, string> = {
  idle: '#3a4355',
  checking: '#6ea8fe',
  available: '#3ddc97',
  downloading: '#3ddc97',
  downloaded: '#3ddc97',
  'not-available': '#3a4355',
  error: '#ff7b8a',
  disabled: '#3a4355'
}

export function TitleBar(): React.JSX.Element {
  const appInfo = useAppStore((s) => s.appInfo)
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const view = useAppStore((s) => s.view)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const [maximized, setMaximized] = useState(false)

  const project = projects.find((p) => p.id === currentProjectId)

  useEffect(() => window.tuluo.onWindowMaximized(setMaximized), [])

  const showProject = Boolean(project && view === 'project')

  return (
    <header
      className="titlebar drag-region"
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('.no-drag')) return
        window.tuluo.windowToggleMaximize()
      }}
    >
      <div className="flex items-center gap-2.5">
        <Logo size={21} />
        <span className="text-[13px] font-semibold tracking-wide text-text">图络</span>
        {appInfo ? <span className="text-[10px] text-dim">v{appInfo.version}</span> : null}
      </div>

      <div className="mx-2 h-4 w-px bg-white/10" />

      <div className="flex min-w-0 flex-1 items-center gap-2 text-[11.5px]">
        {showProject && project ? (
          <>
            <span className="truncate text-[#b7bfce]">{project.name}</span>
            <span className="truncate text-dim">{project.rootPath}</span>
          </>
        ) : (
          <span className="truncate text-dim">以思维导图管理项目与资料</span>
        )}
      </div>

      <div
        className="no-drag mr-1 flex items-center"
        title={updateStatus.message || `更新状态：${updateStatus.state}`}
      >
        <span
          className={`inline-block h-[7px] w-[7px] rounded-full ${
            updateStatus.state === 'downloading' || updateStatus.state === 'checking'
              ? 'animate-pulse'
              : ''
          }`}
          style={{ background: DOT_COLOR[updateStatus.state] }}
        />
      </div>

      <div className="no-drag flex items-center">
        <button
          className="window-btn"
          aria-label="最小化"
          onClick={() => window.tuluo.windowMinimize()}
        >
          <Minus size={14} strokeWidth={1.8} />
        </button>
        <button
          className="window-btn"
          aria-label={maximized ? '还原' : '最大化'}
          onClick={() => window.tuluo.windowToggleMaximize()}
        >
          {maximized ? <Copy size={12.5} strokeWidth={1.8} /> : <Square size={11.5} strokeWidth={1.8} />}
        </button>
        <button
          className="window-btn close"
          aria-label="关闭"
          onClick={() => window.tuluo.windowClose()}
        >
          <X size={15} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  )
}
