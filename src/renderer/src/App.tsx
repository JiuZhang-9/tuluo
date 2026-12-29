import { useEffect, useLayoutEffect, useRef } from 'react'
import { Rail } from './components/Rail'
import { TopBar } from './components/TopBar'
import { ProjectTabs } from './components/ProjectTabs'
import { Toast } from './components/Toast'
import { CommandPalette } from './components/CommandPalette'
import { ShortcutHelp } from './components/ShortcutHelp'
import { AgentPage } from './pages/AgentPage'
import { ContactsPage } from './pages/ContactsPage'
import { HomePage } from './pages/HomePage'
import { KnowledgePage } from './pages/KnowledgePage'
import { LibraryPage } from './pages/LibraryPage'
import { MapPage } from './pages/MapPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SearchPage } from './pages/SearchPage'
import { SettingsWindow } from './pages/SettingsPage'
import { TrashPage } from './pages/TrashPage'
import { useKnowledgeStore } from './stores/knowledge'
import { useLibraryStore } from './stores/library'
import { useAppStore } from './store'
import { useKeymap } from './lib/keymap'

export default function App(): React.JSX.Element {
  const bootstrap = useAppStore((s) => s.bootstrap)
  const view = useAppStore((s) => s.view)

  const mainRef = useRef<HTMLElement>(null)
  const scrollMemory = useRef<Record<string, number>>({})
  const viewRef = useRef(view)
  viewRef.current = view

  useKeymap()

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
    const preventFileDrop = (event: DragEvent): void => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault()
    }
    window.addEventListener('dragover', preventFileDrop)
    window.addEventListener('drop', preventFileDrop)
    return () => {
      window.removeEventListener('dragover', preventFileDrop)
      window.removeEventListener('drop', preventFileDrop)
    }
  }, [])

  useEffect(() => {
    return window.tuluo.onLanAnnouncement((announcement) => {
      const from = announcement.fromName ? `${announcement.fromName}：` : ''
      const title = announcement.title
        ? `${announcement.title}${announcement.body ? ' — ' : ''}`
        : ''
      useAppStore
        .getState()
        .notify('info', `局域网公告 · ${from}${title}${announcement.body}`.slice(0, 400))
    })
  }, [])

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
        return <HomePage />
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
      <TopBar />
      <ProjectTabs />
      <div className="workspace">
        <Rail />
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
      <CommandPalette />
      <ShortcutHelp />
      <SettingsWindow />
      <Toast />
    </div>
  )
}
