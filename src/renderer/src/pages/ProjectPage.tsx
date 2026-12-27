import { useState } from 'react'
import {
  Bookmark,
  CalendarRange,
  ClipboardCheck,
  FolderOpen,
  Info,
  LayoutGrid,
  ListTodo,
  ListTree,
  Network,
  Plus,
  RefreshCw
} from 'lucide-react'
import { MindCanvas } from '../canvas/MindCanvas'
import { PreviewPanel } from '../components/PreviewPanel'
import { ProjectDock } from '../components/ProjectDock'
import { ProjectFileTree } from '../components/ProjectFileTree'
import { MaterialTray } from '../components/MaterialTray'
import { ProjectShortcuts } from '../components/ProjectShortcuts'
import { errorText, shortenPath } from '../lib/format'
import { runCommand } from '../lib/keymap'
import { useAppearance } from '../stores/appearance'
import { useAppStore, type ProjectTab } from '../store'
import { TasksPanel } from './project/TasksPanel'
import { ReviewsPanel } from './project/ReviewsPanel'
import { TimelinePanel } from './project/TimelinePanel'
import { ProjectInfoPanel } from './project/ProjectInfoPanel'
import { BookmarksPanel } from './project/BookmarksPanel'

const TABS: Array<{ id: ProjectTab; label: string; Icon: typeof LayoutGrid; key: string }> = [
  { id: 'canvas', label: '画布', Icon: LayoutGrid, key: 'Ctrl+1' },
  { id: 'tasks', label: '任务', Icon: ListTodo, key: 'Ctrl+2' },
  { id: 'reviews', label: '审查', Icon: ClipboardCheck, key: 'Ctrl+3' },
  { id: 'timeline', label: '时间轴', Icon: CalendarRange, key: 'Ctrl+4' },
  { id: 'info', label: '信息', Icon: Info, key: 'Ctrl+5' },
  { id: 'bookmarks', label: '书签', Icon: Bookmark, key: 'Ctrl+6' }
]

export function ProjectPage(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projectData = useAppStore((s) => s.projectData)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const projectTab = useAppStore((s) => s.projectTab)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const setView = useAppStore((s) => s.setView)
  const previewNode = useAppStore((s) => s.previewNode)
  const folderDetail = useAppStore((s) => s.folderDetail)
  const refreshProject = useAppStore((s) => s.refreshProject)
  const notify = useAppStore((s) => s.notify)
  const dock = useAppearance((s) => s.dock)
  const canvasView = useAppearance((s) => s.canvasView)
  const setCanvasView = useAppearance((s) => s.setCanvasView)

  const [previewWidth, setPreviewWidth] = useState(() => {
    const saved = Number(window.localStorage.getItem('tuluo.previewWidth'))
    return Number.isFinite(saved) && saved >= 320 && saved <= 620 ? saved : 440
  })
  const [refreshing, setRefreshing] = useState(false)
  const [resizing, setResizing] = useState(false)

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
      latest = Math.min(620, Math.max(320, startWidth + (startX - moveEvent.clientX)))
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

  const isCanvasTab = projectTab === 'canvas'
  const isMapView = isCanvasTab && canvasView === 'map'
  const isTreeView = isCanvasTab && canvasView === 'tree'
  const showFilters = isMapView
  const showBottomDock = isCanvasTab && dock === 'bottom'
  const showRightDock = isCanvasTab && dock === 'right'
  const hasInspector = Boolean(previewNode || folderDetail)
  const taskCount = projectData?.tasks.length ?? 0
  const reviewCount = projectData?.reviews.length ?? 0
  const bookmarkCount = projectData?.bookmarks?.length ?? 0

  return (
    <div className="project-page">
      <div className={`project-canvas-card ${isCanvasTab ? '' : 'panel-only'}`}>
        <div className={`project-bar ${showFilters ? 'show-filters' : ''}`}>
          <div className="project-tabs" role="tablist" aria-label="项目视图">
            {TABS.map((tab) => {
              const Icon = tab.Icon
              const active = projectTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`proj-tab ${active ? 'active' : ''}`}
                  title={`${tab.label} (${tab.key})`}
                  onClick={() => setProjectTab(tab.id)}
                >
                  <Icon size={13.5} strokeWidth={1.8} />
                  <span className="tab-label">{tab.label}</span>
                  {tab.id === 'tasks' && taskCount > 0 ? <em>{taskCount}</em> : null}
                  {tab.id === 'reviews' && reviewCount > 0 ? <em>{reviewCount}</em> : null}
                  {tab.id === 'bookmarks' && bookmarkCount > 0 ? <em>{bookmarkCount}</em> : null}
                </button>
              )
            })}
          </div>

          {isCanvasTab ? (
            <div className="proj-view-switch" role="group" aria-label="画布视图">
              <button
                type="button"
                aria-pressed={canvasView === 'map'}
                onClick={() => setCanvasView('map')}
              >
                <Network size={12.5} strokeWidth={1.8} />
                导图
              </button>
              <button
                type="button"
                aria-pressed={canvasView === 'tree'}
                onClick={() => setCanvasView('tree')}
              >
                <ListTree size={12.5} strokeWidth={1.8} />
                文件树
              </button>
            </div>
          ) : null}

          <div className="proj-bar-right">
            <div id="canvas-filter-slot" className="proj-filter-slot" />
            {isMapView ? (
              <button
                type="button"
                className="proj-new-btn"
                title="新建文件夹 (Ctrl+N)"
                onClick={() => runCommand('project.newFolder')}
              >
                <Plus size={13} strokeWidth={2} />
                新建 <kbd>Ctrl N</kbd>
              </button>
            ) : null}
            <button
              type="button"
              className="proj-bar-icon"
              title="打开项目文件夹"
              aria-label="打开项目文件夹"
              onClick={openFolder}
            >
              <FolderOpen size={15} />
            </button>
            <button
              type="button"
              className="proj-bar-icon"
              title="刷新项目目录 (F5)"
              aria-label="刷新项目目录"
              disabled={refreshing}
              onClick={refresh}
            >
              <RefreshCw size={14.5} className={refreshing ? 'animate-spin' : undefined} />
            </button>
          </div>
        </div>

        <div
          className={`project-canvas-area ${showRightDock && hasInspector ? 'has-preview' : ''} ${resizing ? 'resizing' : ''}`}
          style={{ '--preview-width': `${previewWidth}px` } as React.CSSProperties}
        >
          <div
            className={`proj-map-layer ${isMapView ? '' : 'is-hidden'}`}
            inert={!isMapView}
            aria-hidden={!isMapView}
          >
            <div className="proj-caption">
              <b>项目画布</b>
              <span title={project.rootPath}>{shortenPath(project.rootPath, 64)}</span>
            </div>
            <div className="canvas-wrap">
              <MindCanvas key={project.id} />
            </div>
          </div>

          {isTreeView ? (
            <div className="proj-tree-layer">
              <ProjectFileTree />
            </div>
          ) : null}

          {showRightDock && hasInspector ? (
            <div
              className={`proj-resize-handle ${resizing ? 'active' : ''}`}
              style={{ right: previewWidth + 8 }}
              onMouseDown={startResize}
            />
          ) : null}
          {showRightDock ? <PreviewPanel width={previewWidth} /> : null}

          <div
            className={`proj-tab-layer ${projectTab === 'tasks' ? 'active' : ''}`}
            inert={projectTab !== 'tasks'}
            aria-hidden={projectTab !== 'tasks'}
          >
            <TasksPanel />
          </div>
          <div
            className={`proj-tab-layer ${projectTab === 'reviews' ? 'active' : ''}`}
            inert={projectTab !== 'reviews'}
            aria-hidden={projectTab !== 'reviews'}
          >
            <ReviewsPanel />
          </div>
          <div
            className={`proj-tab-layer ${projectTab === 'timeline' ? 'active' : ''}`}
            inert={projectTab !== 'timeline'}
            aria-hidden={projectTab !== 'timeline'}
          >
            <TimelinePanel />
          </div>
          <div
            className={`proj-tab-layer ${projectTab === 'info' ? 'active' : ''}`}
            inert={projectTab !== 'info'}
            aria-hidden={projectTab !== 'info'}
          >
            <ProjectInfoPanel />
          </div>
          <div
            className={`proj-tab-layer ${projectTab === 'bookmarks' ? 'active' : ''}`}
            inert={projectTab !== 'bookmarks'}
            aria-hidden={projectTab !== 'bookmarks'}
          >
            <BookmarksPanel />
          </div>
        </div>
      </div>

      {showBottomDock ? (
        <div className="proj-bottom-panel">
          <MaterialTray variant="inline" />
          <ProjectDock />
        </div>
      ) : null}

      {showRightDock ? <MaterialTray variant="wide" /> : null}

      <ProjectShortcuts />
    </div>
  )
}
