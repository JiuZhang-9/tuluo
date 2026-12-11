import {
  BookOpen,
  FolderKanban,
  LayoutDashboard,
  Library,
  Map,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAppStore, type ViewName } from '../store'
import { UpdatePill } from './UpdatePill'

interface NavItem {
  view: ViewName
  label: string
  Icon: LucideIcon
  planned?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { view: 'home', label: '工作台', Icon: LayoutDashboard },
  { view: 'projects', label: '项目', Icon: FolderKanban },
  { view: 'search', label: '全局搜索', Icon: Search },
  { view: 'trash', label: '回收站', Icon: Trash2 },
  { view: 'library', label: '资料库', Icon: Library, planned: true },
  { view: 'knowledge', label: '知识库', Icon: BookOpen, planned: true },
  { view: 'map', label: '项目地图', Icon: Map, planned: true },
  { view: 'contacts', label: '通讯录', Icon: Users },
  { view: 'agent', label: '智能体', Icon: Sparkles, planned: true }
]

export function Sidebar(): React.JSX.Element {
  const view = useAppStore((s) => s.view)
  const appInfo = useAppStore((s) => s.appInfo)
  const setView = useAppStore((s) => s.setView)
  const createProject = useAppStore((s) => s.createProject)

  const isActive = (item: NavItem): boolean =>
    view === item.view || (item.view === 'projects' && view === 'project')

  return (
    <aside className={`sidebar ${view === 'project' ? 'sidebar-rail' : ''}`}>
      <button className="btn btn-primary w-full" onClick={() => void createProject()} title="新建项目">
        <Plus size={15} strokeWidth={2.2} />
        <span className="sidebar-label">新建项目</span>
      </button>

      <div className="section-title mt-6 mb-2 px-2.5">工作区</div>
      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.Icon
          return (
            <button
              key={item.view}
              className={`nav-item ${isActive(item) ? 'active' : ''}`}
              onClick={() => setView(item.view)}
              title={item.planned ? `${item.label} · 规划中` : item.label}
            >
              <Icon size={15.5} strokeWidth={1.85} />
              <span className="sidebar-label">{item.label}</span>
              {item.planned ? <span className="nav-dot" /> : null}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <UpdatePill />
        <button
          className={`nav-item ${view === 'settings' ? 'active' : ''}`}
          onClick={() => setView('settings')}
          title="设置"
        >
          <Settings size={15.5} strokeWidth={1.85} />
          <span className="sidebar-label">设置</span>
        </button>
        <div className="sidebar-version px-1 text-[10px] leading-relaxed text-dim">
          {appInfo ? `图络 v${appInfo.version}` : '图络'} · 本地优先
        </div>
      </div>
    </aside>
  )
}
