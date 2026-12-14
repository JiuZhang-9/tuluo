import { useEffect, useLayoutEffect, useRef } from 'react'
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
import { hasOpenOverlay } from './lib/overlay'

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

  const mainRef = useRef<HTMLElement>(null)
  const scrollMemory = useRef<Record<string, number>>({})
  const viewRef = useRef(view)
  viewRef.current = view

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  useLayoutEffect(() => {
    const container = mainRef.current?.querySelector<HTMLElement>('.scroll-area')
    if (container) container.scrollTop = scrollMemory.current[view] ?? 0
  }, [view])

  useEffect(() => {
    return window.tuluo.onSyncApplied(() => {
      void useLibraryStore.getState().load()
      void useKnowledgeStore.getState().load()
    })
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable)

      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase()
        if ((event.code === 'Space' || key === ' ') && !typing && !hasOpenOverlay()) {
          event.preventDefault()
          setView('search')
          return
        }
        if (key === 'z') {
          if (!typing && !hasOpenOverlay()) {
            event.preventDefault()
            if (event.shiftKey) void redo()
            else void undo()
          }
          return
        }
        if (key === 'y') {
          if (!typing && !hasOpenOverlay()) {
            event.preventDefault()
            void redo()
          }
          return
        }
      }

      if (hasOpenOverlay()) return
      if (event.key !== 'Escape') return
      if (view === 'project' && previewNode) {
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
  }, [view, previewNode, searchQuery, selectedPaths, closePreview, clearSearch, clearSelection, setView, focusDir, focusUp, undo, redo])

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
        <main
          ref={mainRef}
          className="main-area"
          onScrollCapture={(event) => {
            const target = event.target as HTMLElement
            if (target.classList?.contains('scroll-area')) {
              scrollMemory.current[viewRef.current] = target.scrollTop
            }
          }}
        >
          <div key={view} className="page-enter flex min-h-0 flex-1 flex-col">
            {renderView()}
          </div>
        </main>
      </div>
      <Toast />
    </div>
  )
}
