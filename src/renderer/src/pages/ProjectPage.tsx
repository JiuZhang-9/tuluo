import { ArrowLeft, FolderKanban, FolderOpen, RefreshCw } from 'lucide-react'
import { MindCanvas } from '../canvas/MindCanvas'
import { PreviewPanel } from '../components/PreviewPanel'
import { SearchBox } from '../components/SearchBox'
import { errorText, shortenPath } from '../lib/format'
import { useAppStore } from '../store'

export function ProjectPage(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const setView = useAppStore((s) => s.setView)
  const openProject = useAppStore((s) => s.openProject)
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
    void (async () => {
      try {
        await window.tuluo.updateProject(project.id, {
          expandedPaths: Object.keys(expandedDirs)
        })
        await openProject(project.id)
        notify('success', '项目已刷新')
      } catch (error) {
        notify('error', `刷新失败：${errorText(error)}`)
      }
    })()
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
          <button className="icon-btn" title="刷新项目" onClick={refresh}>
            <RefreshCw size={14.5} />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="canvas-wrap">
          <MindCanvas key={project.id} />
        </div>
        <PreviewPanel />
      </div>
    </div>
  )
}
