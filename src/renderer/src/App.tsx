import { useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Toast } from './components/Toast'
import { AgentPage } from './pages/AgentPage'
import { ContactsPage } from './pages/ContactsPage'
import { HomePage } from './pages/HomePage'
import { KnowledgePage } from './pages/KnowledgePage'
import { LibraryPage } from './pages/LibraryPage'
import { MapPage } from './pages/MapPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SearchPage } from './pages/SearchPage'
import { SettingsPage } from './pages/SettingsPage'
import { TrashPage } from './pages/TrashPage'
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
  const redo = useAppStore((s) => s.redo)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const setView = useAppStore((s) => s.setView)
  const focusDir = useAppStore((s) => s.focusDir)
  const focusUp = useAppStore((s) => s.focusUp)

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

      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase()
        if (event.code === 'Space' || key === ' ') {
          event.preventDefault()
          setView('search')
          return
        }
        if (key === 'z') {
          if (!typing) {
            event.preventDefault()
            if (event.shiftKey) void redo()
            else void undo()
          }
          return
        }
        if (key === 'y') {
          if (!typing) {
            event.preventDefault()
            void redo()
          }
          return
        }
      }

      if (event.key !== 'Escape') return
      if (previewNode) {
        closePreview()
        return
      }
      if (!typing && searchQuery) {
        clearSearch()
        return
      }
      if (focusDir) {
        focusUp()
        return
      }
      if (selectedPaths.length > 0) clearSelection()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewNode, searchQuery, selectedPaths, closePreview, clearSearch, clearSelection, setView, focusDir, focusUp, undo, redo])

  const renderView = (): React.JSX.Element => {
    switch (view) {
      case 'home':
        return <HomePage />
      case 'projects':
        return <ProjectsPage />
      case 'project':
        return <ProjectPage />
      case 'trash':
        return <TrashPage />
      case 'search':
        return <SearchPage />
      case 'settings':
        return <SettingsPage />
      case 'library':
        return <LibraryPage />
      case 'knowledge':
        return <KnowledgePage />
      case 'map':
        return <MapPage />
      case 'contacts':
        return <ContactsPage />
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
