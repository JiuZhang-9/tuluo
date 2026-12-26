import { useEffect, useState } from 'react'
import { FolderKanban, Trash2 } from 'lucide-react'
import type { Project } from '@shared/types'
import { formatRelative, shortenPath } from '../lib/format'

export function ProjectCard({
  project,
  onOpen,
  onRemove
}: {
  project: Project
  onOpen: () => void
  onRemove: () => void
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const color = project.color || '#2c55d9'

  useEffect(() => {
    if (!confirming) return
    const timer = setTimeout(() => setConfirming(false), 3200)
    return () => clearTimeout(timer)
  }, [confirming])

  return (
    <div
      className="project-card"
      style={{ '--project-color': color } as React.CSSProperties}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div
          className="grid h-10 w-10 place-items-center rounded-xl border"
          style={{
            color,
            borderColor: `${color}33`,
            background: `${color}14`
          }}
        >
          <FolderKanban size={19} strokeWidth={1.85} />
        </div>
        <button
          className={`icon-btn -mr-1 -mt-1 ${confirming ? 'bg-rose/15 text-rose' : ''}`}
          title={confirming ? '再点一次确认移除' : '从图络移除'}
          aria-label={confirming ? '再点一次确认移除' : '从图络移除'}
          onClick={(event) => {
            event.stopPropagation()
            if (confirming) onRemove()
            else setConfirming(true)
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="min-w-0">
        <div className="truncate text-[13.5px] font-semibold text-text">{project.name}</div>
        <div className="mt-1 truncate text-[10.5px] text-dim" title={project.rootPath}>
          {shortenPath(project.rootPath, 46)}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between text-[10.5px] text-dim">
        <span>{formatRelative(project.lastOpenedAt ?? project.updatedAt)}打开</span>
        <span className="text-[10px]">{confirming ? '再次点击移除' : '单击打开'}</span>
      </div>
    </div>
  )
}
