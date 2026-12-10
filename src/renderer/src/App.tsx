import { useEffect } from 'react'
import { Map, Sparkles } from 'lucide-react'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Toast } from './components/Toast'
import { HomePage } from './pages/HomePage'
import { KnowledgePage } from './pages/KnowledgePage'
import { LibraryPage } from './pages/LibraryPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SettingsPage } from './pages/SettingsPage'
import { useAppStore } from './store'

export default function App(): React.JSX.Element {
  const bootstrap = useAppStore((s) => s.bootstrap)
  const view = useAppStore((s) => s.view)
  const previewNode = useAppStore((s) => s.previewNode)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const closePreview = useAppStore((s) => s.closePreview)
  const clearSearch = useAppStore((s) => s.clearSearch)
  const undo = useAppStore((s) => s.undo)

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        if (!typing) {
          event.preventDefault()
          void undo()
        }
        return
      }

      if (event.key !== 'Escape') return
      if (previewNode) {
        closePreview()
        return
      }
      if (!typing && searchQuery) clearSearch()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewNode, searchQuery, closePreview, clearSearch, undo])

  const renderView = (): React.JSX.Element => {
    switch (view) {
      case 'home':
        return <HomePage />
      case 'projects':
        return <ProjectsPage />
      case 'project':
        return <ProjectPage />
      case 'settings':
        return <SettingsPage />
      case 'library':
        return <LibraryPage />
      case 'knowledge':
        return <KnowledgePage />
      case 'map':
        return (
          <PlaceholderPage
            title="项目地图"
            subtitle="把项目点位、线路、规划范围和资料覆盖范围放到地图上，空间关系一目了然。"
            Icon={Map}
            phase="v0.6"
            features={[
              '打开 KML / KMZ / GeoJSON / SHP 文件，自动识别坐标系',
              '项目点位、线路和规划范围叠加显示',
              '资料图层：按覆盖范围把资料关联到项目',
              '在地图上框选范围，批量导入影像和数据',
              '地图截图与项目卡片联动',
              '离线底图与内网部署支持'
            ]}
          />
        )
      case 'agent':
        return (
          <PlaceholderPage
            title="智能体"
            subtitle="用一句话整理资料、生成台账、归档文件。智能体通过 MCP 接入外部 AI，所有写操作都可撤销。"
            Icon={Sparkles}
            phase="v0.7"
            features={[
              '内置 MCP 服务，可连接 WorkBuddy、Codex、Claude、豆包、千问、Cursor 等助手',
              '自然语言查询项目文件、版本和审查记录',
              '自动按规则改名、归档、建版本组，操作可撤销',
              '生成项目台账、交付清单和资料摘要',
              '细粒度权限：只读、可写、可撤销',
              '本地模型与云端模型均可接入'
            ]}
          />
        )
      default:
        return <HomePage />
    }
  }

  return (
    <div className="app-shell">
      <TitleBar />
      <div className="workspace">
        <Sidebar />
        <main className="main-area">{renderView()}</main>
      </div>
      <Toast />
    </div>
  )
}
