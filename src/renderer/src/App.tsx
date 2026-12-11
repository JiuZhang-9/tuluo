import { useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Toast } from './components/Toast'
import { AgentPage } from './pages/AgentPage'
import { HomePage } from './pages/HomePage'
import { KnowledgePage } from './pages/KnowledgePage'
import { LibraryPage } from './pages/LibraryPage'
import { MapPage } from './pages/MapPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SettingsPage } from './pages/SettingsPage'
import { useKnowledgeStore } from './stores/knowledge'
import { useLibraryStore } from './stores/library'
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
    return window.tuluo.onSyncApplied(() => {
      void useLibraryStore.getState().load()
      void useKnowledgeStore.getState().load()
    })
  }, [])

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
        return <MapPage />
      case 'agent':
        return <AgentPage />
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
