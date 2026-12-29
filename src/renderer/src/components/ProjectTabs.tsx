import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderKanban, FolderOpen, Loader2, Plus, X } from 'lucide-react'
import { shortenPath } from '../lib/format'
import { useAppStore } from '../store'
import { MenuSurface } from './MenuSurface'

export function ProjectTabs(): React.JSX.Element | null {
  const tabs = useAppStore((s) => s.tabs)
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const view = useAppStore((s) => s.view)
  const projectLoading = useAppStore((s) => s.projectLoading)
  const switchTab = useAppStore((s) => s.switchTab)
  const closeTab = useAppStore((s) => s.closeTab)
  const openProject = useAppStore((s) => s.openProject)
  const setView = useAppStore((s) => s.setView)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)

  const projectById = useMemo(() => {
    const map = new Map(projects.map((project) => [project.id, project]))
    return map
  }, [projects])

  const activeId = view === 'project' ? currentProjectId : null

  useEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    const active = scroll.querySelector<HTMLElement>('.project-tab.active')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeId, tabs.length])

  if (tabs.length === 0) return null

  const unopened = projects.filter(
    (project) => !tabs.some((tab) => tab.projectId === project.id)
  )

  const openPlusMenu = (): void => {
    if (menu) {
      setMenu(null)
      return
    }
    const rect = addButtonRef.current?.getBoundingClientRect()
    setMenu({ x: rect?.left ?? 16, y: (rect?.bottom ?? 80) + 4 })
  }

  return (
    <>
      <div className="project-tabs-bar" role="tablist" aria-label="已打开的项目标签页">
        <div ref={scrollRef} className="project-tabs-scroll">
          {tabs.map((tab) => {
            const project = projectById.get(tab.projectId)
            if (!project) return null
            const active = activeId === tab.projectId
            return (
              <div
                key={tab.projectId}
                className={`project-tab ${active ? 'active' : ''}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className="project-tab-main"
                  title={`${project.name}\n${project.rootPath}`}
                  onClick={() => {
                    if (!active || view !== 'project') void switchTab(tab.projectId)
                  }}
                  onAuxClick={(event) => {
                    if (event.button === 1) {
                      event.preventDefault()
                      void closeTab(tab.projectId)
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      if (!active || view !== 'project') void switchTab(tab.projectId)
                    }
                  }}
                >
                  <FolderKanban size={13} className="project-tab-icon" />
                  <span className="project-tab-name">{project.name}</span>
                  {active && projectLoading ? (
                    <Loader2 size={12} className="project-tab-spinner animate-spin" />
                  ) : null}
                </button>
                <button
                  type="button"
                  className="project-tab-close"
                  title="关闭标签页"
                  aria-label={`关闭 ${project.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    void closeTab(tab.projectId)
                  }}
                >
                  <X size={11} strokeWidth={2.1} />
                </button>
              </div>
            )
          })}
        </div>
        <button
          ref={addButtonRef}
          type="button"
          className={`project-tabs-add ${menu ? 'active' : ''}`}
          title="打开另一个项目（新标签页）"
          aria-label="打开另一个项目"
          aria-haspopup="menu"
          aria-expanded={Boolean(menu)}
          onClick={openPlusMenu}
        >
          <Plus size={14} strokeWidth={2} />
        </button>
      </div>
      {menu ? (
        <MenuSurface
          x={menu.x}
          y={menu.y}
          className="project-tabs-menu"
          onClose={() => setMenu(null)}
        >
          <div className="context-title">在新标签页打开项目</div>
          {unopened.length === 0 ? (
            <div className="context-hint">所有项目都已打开为标签页。</div>
          ) : (
            unopened.map((project) => (
              <button
                key={project.id}
                type="button"
                className="context-item"
                title={project.rootPath}
                onClick={() => {
                  setMenu(null)
                  void openProject(project.id)
                }}
              >
                <FolderKanban size={13.5} />
                <span className="context-item-label">{project.name}</span>
                <span className="context-tool-path">{shortenPath(project.rootPath, 34)}</span>
              </button>
            ))
          )}
          <div className="context-sep" />
          <button
            type="button"
            className="context-item"
            onClick={() => {
              setMenu(null)
              setView('projects')
            }}
          >
            <FolderOpen size={13.5} /> 管理全部项目
          </button>
        </MenuSurface>
      ) : null}
    </>
  )
}
