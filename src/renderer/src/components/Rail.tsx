import {
  BookOpen,
  FolderKanban,
  LayoutDashboard,
  Library,
  Map,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Users
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAppStore, type ViewName } from '../store'
import { useAppearance } from '../stores/appearance'

interface NavItem {
  view: ViewName
  label: string
  Icon: LucideIcon
  key: string
}

const NAV_PRIMARY: NavItem[] = [
  { view: 'home', label: '工作台', Icon: LayoutDashboard, key: 'Alt+1' },
  { view: 'projects', label: '项目', Icon: FolderKanban, key: 'Alt+2' },
  { view: 'search', label: '全局搜索', Icon: Search, key: 'Alt+3' }
]

const NAV_RESOURCES: NavItem[] = [
  { view: 'trash', label: '回收站', Icon: Trash2, key: 'Alt+4' },
  { view: 'library', label: '资料库', Icon: Library, key: 'Alt+5' },
  { view: 'knowledge', label: '知识库', Icon: BookOpen, key: 'Alt+6' },
  { view: 'map', label: '项目地图', Icon: Map, key: 'Alt+7' },
  { view: 'contacts', label: '通讯录', Icon: Users, key: 'Alt+8' },
  { view: 'agent', label: '智能体', Icon: Sparkles, key: 'Alt+9' }
]

export function Rail(): React.JSX.Element {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const openSettings = useAppStore((s) => s.openSettings)
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const showProjectOrList = useAppStore((s) => s.showProjectOrList)
  const railExpanded = useAppearance((s) => s.railExpanded)

  const isActive = (item: NavItem): boolean =>
    view === item.view || (item.view === 'projects' && view === 'project')

  const renderItem = (item: NavItem): React.JSX.Element => {
    const Icon = item.Icon
    const active = isActive(item)
    return (
      <button
        key={item.view}
        type="button"
        className={`rail-btn ${active ? 'active' : ''}`}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        title={`${item.label} (${item.key})`}
        onClick={() => {
          if (item.view === 'projects') showProjectOrList()
          else setView(item.view)
        }}
      >
        <Icon size={18} strokeWidth={1.7} className="flex-none" />
        <span className="rail-label">{item.label}</span>
      </button>
    )
  }

  return (
    <aside className={`app-rail ${railExpanded ? 'expanded' : ''}`} aria-label="主导航">
      {NAV_PRIMARY.map(renderItem)}
      <span className="rail-sep" aria-hidden="true" />
      {NAV_RESOURCES.map(renderItem)}
      <span className="rail-spacer" />
      <button
        type="button"
        className={`rail-btn ${settingsOpen ? 'active' : ''}`}
        aria-label="设置"
        aria-current={settingsOpen ? 'page' : undefined}
        title="设置 (Ctrl+,)"
        onClick={() => openSettings()}
      >
        <Settings size={18} strokeWidth={1.7} className="flex-none" />
        <span className="rail-label">设置</span>
      </button>
    </aside>
  )
}
