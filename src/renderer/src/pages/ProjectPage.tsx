import { useState } from 'react'
import {
  ArrowLeft,
  CalendarRange,
  ClipboardCheck,
  FolderKanban,
  FolderOpen,
  Info,
  LayoutGrid,
  ListTodo,
  RefreshCw
} from 'lucide-react'
import { MindCanvas } from '../canvas/MindCanvas'
import { PreviewPanel } from '../components/PreviewPanel'
import { SearchBox } from '../components/SearchBox'
import { errorText, shortenPath } from '../lib/format'
import { CommandPalette } from '../components/CommandPalette'
import { ProjectShortcuts } from '../components/ProjectShortcuts'
import { useAppStore, type ProjectTab } from '../store'
import { TasksPanel } from './project/TasksPanel'
import { ReviewsPanel } from './project/ReviewsPanel'
import { TimelinePanel } from './project/TimelinePanel'
import { ProjectInfoPanel } from './project/ProjectInfoPanel'

const TABS: Array<{ id: ProjectTab; label: string; Icon: typeof LayoutGrid }> = [
  { id: 'canvas', label: '画布', Icon: LayoutGrid },
  { id: 'tasks', label: '任务', Icon: ListTodo },
  { id: 'reviews', label: '审查', Icon: ClipboardCheck },
  { id: 'timeline', label: '时间轴', Icon: CalendarRange },
  { id: 'info', label: '信息', Icon: Info }
]

export function ProjectPage(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const projectTab = useAppStore((s) => s.projectTab)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const setView = useAppStore((s) => s.setView)
  const previewNode = useAppStore((s) => s.previewNode)
  const refreshProject = useAppStore((s) => s.refreshProject)
  const [previewWidth, setPreviewWidth] = useState(() => {
    const saved = Number(window.localStorage.getItem('tuluo.previewWidth'))
    return Number.isFinite(saved) && saved >= 320 && saved <= 760 ? saved : 440
  })
  const [refreshing, setRefreshing] = useState(false)
  const [resizing, setResizing] = useState(false)
  const notify = useAppStore((s) => s.notify)

  const project = projects.find((item) => item.id === currentProjectId)

  if (!project) {
    return (
      <div className="grid h-full place-items-center">
        <div className="text-center">
          <div className="text-[14px] text-text">项目未打开</div>
          <button className="btn mt-4" onClick={() => setView('projects')}>
            返回项目列表
          </button>
        </div>
      </div>
    )
  }

  const color = project.color || '#3ddc97'

  const openFolder = (): void => {
    void window.tuluo
      .openFile(project.rootPath)
      .catch((error: unknown) => notify('error', errorText(error)))
  }

  const refresh = (): void => {
    if (refreshing) return
    setRefreshing(true)
    void (async () => {
      try {
        await window.tuluo.updateProject(project.id, {
          expandedPaths: Object.keys(expandedDirs)
        })
        const ok = await refreshProject()
        if (ok) notify('success', '项目已刷新')
      } catch (error) {
        notify('error', `刷新失败：${errorText(error)}`)
      } finally {
        setRefreshing(false)
      }
    })()
  }

  const startResize = (event: React.MouseEvent): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = previewWidth
    const previousUserSelect = document.body.style.userSelect
    const previousCursor = document.body.style.cursor
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    setResizing(true)
    let latest = startWidth
    const onMove = (moveEvent: MouseEvent): void => {
      latest = Math.min(760, Math.max(320, startWidth + (startX - moveEvent.clientX)))
      setPreviewWidth(latest)
    }
    const cleanup = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      document.body.style.userSelect = previousUserSelect
      document.body.style.cursor = previousCursor
      setResizing(false)
      window.localStorage.setItem('tuluo.previewWidth', String(latest))
    }
    const onUp = (): void => cleanup()
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-[58px] flex-none items-center gap-3 border-b border-white/[0.06] px-4">
        <button className="icon-btn" title="返回项目列表" onClick={() => setView('projects')}>
          <ArrowLeft size={16} />
        </button>

        <div
          className="grid h-8 w-8 flex-none place-items-center rounded-lg border"
          style={{ color, borderColor: `${color}33`, background: `${color}12` }}
        >
          <FolderKanban size={16} strokeWidth={1.9} />
        </div>

        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-text">{project.name}</div>
          <div className="mt-0.5 truncate text-[10px] text-dim" title={project.rootPath}>
            {shortenPath(project.rootPath, 66)}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <SearchBox />
          <button className="btn" onClick={openFolder}>
            <FolderOpen size={14} />
            打开文件夹
          </button>
          <button
            className="icon-btn"
            title="刷新项目"
            aria-label="刷新项目"
            disabled={refreshing}
            onClick={refresh}
          >
            <RefreshCw size={14.5} className={refreshing ? 'animate-spin' : undefined} />
          </button>
        </div>
      </header>

      <div className="flex h-10 flex-none items-center gap-1 border-b border-white/[0.06] px-3">
        {TABS.map((tab) => {
          const Icon = tab.Icon
          return (
            <button
              key={tab.id}
              className={`tab-btn ${projectTab === tab.id ? 'active' : ''}`}
              onClick={() => setProjectTab(tab.id)}
            >
              <Icon size={13.5} />
              {tab.label}
            </button>
          )
        })}
        <span className="ml-auto flex items-center gap-3">
          <div id="canvas-filter-slot" className="flex items-center" />
        </span>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className={`absolute inset-0 flex ${projectTab === 'canvas' ? '' : 'pointer-events-none invisible'}`}
          inert={projectTab !== 'canvas'}
        >
          <div className="canvas-wrap">
            <MindCanvas key={project.id} />
          </div>
          {previewNode ? (
            <div
              className={`preview-resize-handle ${resizing ? 'active' : ''}`}
              onMouseDown={startResize}
            />
          ) : null}
          <PreviewPanel width={previewWidth} />
        </div>
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden ${projectTab === 'tasks' ? '' : 'pointer-events-none invisible'}`}
          inert={projectTab !== 'tasks'}
        >
          <TasksPanel />
        </div>
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden ${projectTab === 'reviews' ? '' : 'pointer-events-none invisible'}`}
          inert={projectTab !== 'reviews'}
        >
          <ReviewsPanel />
        </div>
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden ${projectTab === 'timeline' ? '' : 'pointer-events-none invisible'}`}
          inert={projectTab !== 'timeline'}
        >
          <TimelinePanel />
        </div>
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden ${projectTab === 'info' ? '' : 'pointer-events-none invisible'}`}
          inert={projectTab !== 'info'}
        >
          <ProjectInfoPanel />
        </div>
        <ProjectShortcuts />
        <CommandPalette />
      </div>
    </div>
  )
}
