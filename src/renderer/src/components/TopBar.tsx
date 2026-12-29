import { useEffect, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Copy,
  FolderKanban,
  LayoutDashboard,
  Library,
  Map,
  Minus,
  Search,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Users,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Logo } from './Logo'
import { MenuSurface } from './MenuSurface'
import { SearchBox } from './SearchBox'
import { UpdatePill } from './UpdatePill'
import { useAppStore, type ViewName } from '../store'
import { useAppearance } from '../stores/appearance'
import { runCommand } from '../lib/keymap'
import { shortenPath } from '../lib/format'

const VIEW_META: Record<ViewName, { label: string; Icon: LucideIcon; sub: string }> = {
  home: { label: '工作台', Icon: LayoutDashboard, sub: '图络 TuLuo' },
  projects: { label: '项目', Icon: FolderKanban, sub: '所有项目' },
  project: { label: '项目', Icon: FolderKanban, sub: '图络 TuLuo' },
  trash: { label: '回收站', Icon: Trash2, sub: '已删除项目条目' },
  search: { label: '全局搜索', Icon: Search, sub: '跨项目与资料库' },
  library: { label: '资料库', Icon: Library, sub: '规范、模板与案例' },
  knowledge: { label: '知识库', Icon: BookOpen, sub: '页面与版本历史' },
  map: { label: '项目地图', Icon: Map, sub: '图层与项目点位' },
  contacts: { label: '通讯录', Icon: Users, sub: '联系人与角色' },
  agent: { label: '智能体', Icon: Sparkles, sub: 'MCP 本机服务' },
  settings: { label: '设置', Icon: Settings, sub: '外观、画布与同步' }
}

export function TopBar(): React.JSX.Element {
  const view = useAppStore((s) => s.view)
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const setView = useAppStore((s) => s.setView)
  const openProject = useAppStore((s) => s.openProject)
  const railExpanded = useAppearance((s) => s.railExpanded)
  const toggleRail = useAppearance((s) => s.toggleRail)
  const [maximized, setMaximized] = useState(false)
  const [projectMenu, setProjectMenu] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => window.tuluo.onWindowMaximized(setMaximized), [])

  const project = projects.find((item) => item.id === currentProjectId)
  const isProject = view === 'project' && Boolean(project)
  const meta = VIEW_META[view] ?? VIEW_META.home
  const PageIcon = meta.Icon

  const toggleProjectMenu = (element: HTMLElement): void => {
    if (projectMenu) {
      setProjectMenu(null)
      return
    }
    const rect = element.getBoundingClientRect()
    setProjectMenu({ x: rect.left, y: rect.bottom + 6 })
  }

  return (
    <>
    <header
      className="app-topbar drag-region"
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('.no-drag')) return
        window.tuluo.windowToggleMaximize()
      }}
    >
      <div className="topbar-brand">
        <button
          type="button"
          className="brand-mark no-drag"
          title={railExpanded ? '收起侧边栏 (Ctrl+B)' : '展开侧边栏 (Ctrl+B)'}
          aria-label="展开 / 收起侧边栏"
          aria-pressed={railExpanded}
          onClick={toggleRail}
        >
          <Logo size={18} />
        </button>
      </div>

      {isProject && project ? (
        <button
          type="button"
          className="topbar-context no-drag"
          title={`${project.name}\n${project.rootPath}\n点击切换项目`}
          aria-haspopup="menu"
          aria-expanded={Boolean(projectMenu)}
          onClick={(event) => toggleProjectMenu(event.currentTarget)}
        >
          <span className="context-icon" aria-hidden="true">
            <FolderKanban size={15} strokeWidth={1.85} />
          </span>
          <span className="context-text">
            <span className="context-name">{project.name}</span>
            <span className="context-sub">{shortenPath(project.rootPath, 46)}</span>
          </span>
          <ChevronDown
            className={`context-chev ${projectMenu ? 'open' : ''}`}
            size={13}
          />
        </button>
      ) : (
        <div className="topbar-context static no-drag" title={meta.label}>
          <span className="context-icon" aria-hidden="true">
            <PageIcon size={15} strokeWidth={1.85} />
          </span>
          <span className="context-text">
            <span className="context-name">{meta.label}</span>
            <span className="context-sub">{meta.sub}</span>
          </span>
        </div>
      )}

      <div className="topbar-search-slot">
        {isProject ? (
          <SearchBox />
        ) : (
          <button
            type="button"
            className="topbar-search-trigger no-drag"
            title="搜索项目、页面或输入命令 (Ctrl+K)"
            onClick={() => runCommand('global.palette')}
          >
            <Search size={15} />
            <span className="cmd-text">搜索项目、页面或输入命令</span>
            <kbd>Ctrl K</kbd>
          </button>
        )}
      </div>

      <div className="topbar-right no-drag">
        <UpdatePill />
        <button
          type="button"
          className="topbar-icon-btn"
          title="快捷键与操作帮助 (F1)"
          aria-label="快捷键与操作帮助"
          onClick={() => runCommand('global.help')}
        >
          <CircleHelp size={16} />
        </button>
        <div className="window-controls">
          <button
            type="button"
            className="window-btn"
            aria-label="最小化"
            onClick={() => window.tuluo.windowMinimize()}
          >
            <Minus size={14} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="window-btn"
            aria-label={maximized ? '还原' : '最大化'}
            onClick={() => window.tuluo.windowToggleMaximize()}
          >
            {maximized ? (
              <Copy size={12.5} strokeWidth={1.8} />
            ) : (
              <Square size={11.5} strokeWidth={1.8} />
            )}
          </button>
          <button
            type="button"
            className="window-btn close"
            aria-label="关闭"
            onClick={() => window.tuluo.windowClose()}
          >
            <X size={15} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </header>
    {projectMenu ? (
      <MenuSurface
        className="project-switcher-menu"
        x={projectMenu.x}
        y={projectMenu.y}
        onClose={() => setProjectMenu(null)}
      >
        <div className="context-title">切换项目</div>
        {projects.length === 0 ? (
          <div className="px-2.5 pb-1 text-[10px] text-dim">还没有添加项目</div>
        ) : (
          projects.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`context-item project-switch-item ${item.id === currentProjectId ? 'active' : ''}`}
              title={item.rootPath}
              onClick={() => {
                setProjectMenu(null)
                if (item.id !== currentProjectId) void openProject(item.id)
              }}
            >
              <FolderKanban size={13.5} className="flex-none" />
              <span className="ps-text">
                <span className="ps-name">{item.name}</span>
                <span className="ps-path">{shortenPath(item.rootPath, 44)}</span>
              </span>
              {item.id === currentProjectId ? <Check size={13} className="flex-none" /> : null}
            </button>
          ))
        )}
        <div className="context-sep" />
        <button
          type="button"
          className="context-item"
          onClick={() => {
            setProjectMenu(null)
            setView('projects')
          }}
        >
          <FolderKanban size={13.5} /> 管理全部项目
        </button>
      </MenuSurface>
    ) : null}
    </>
  )
}
