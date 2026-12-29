import { useMemo, useState } from 'react'
import { Bookmark, Crosshair, ExternalLink, Trash2 } from 'lucide-react'
import type { Bookmark as BookmarkRecord, FileNode } from '@shared/types'
import { KindIcon, kindMeta } from '../../lib/fileIcons'
import { errorText, formatDate, shortenPath } from '../../lib/format'
import { useAppearance } from '../../stores/appearance'
import { useAppStore } from '../../store'

function nodeFromBookmark(bookmark: BookmarkRecord): FileNode {
  return {
    id: bookmark.path,
    path: bookmark.path,
    name: bookmark.name,
    parentPath: bookmark.parentPath,
    isDirectory: bookmark.isDirectory,
    kind: bookmark.kind,
    ext: bookmark.ext,
    size: bookmark.size,
    mtimeMs: bookmark.mtimeMs
  }
}

export function BookmarksPanel(): React.JSX.Element {
  const projectData = useAppStore((s) => s.projectData)
  const removeBookmark = useAppStore((s) => s.removeBookmark)
  const jumpToNode = useAppStore((s) => s.jumpToNode)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const notify = useAppStore((s) => s.notify)
  const setCanvasView = useAppearance((s) => s.setCanvasView)
  const [activeId, setActiveId] = useState<string | null>(null)

  const bookmarks = projectData?.bookmarks ?? []
  const ordered = useMemo(
    () => [...bookmarks].sort((a, b) => b.createdAt - a.createdAt),
    [bookmarks]
  )

  const jump = (bookmark: BookmarkRecord): void => {
    setCanvasView('map')
    setProjectTab('canvas')
    void jumpToNode(nodeFromBookmark(bookmark))
  }

  const open = (bookmark: BookmarkRecord): void => {
    void window.tuluo.openFile(bookmark.path).catch((error: unknown) => {
      notify('error', `打开失败：${errorText(error)}`)
    })
  }

  return (
    <div className="bookmarks-panel">
      <div className="bookmarks-head">
        <div>
          <h2>
            <Bookmark size={16} strokeWidth={1.9} /> 书签
            <span className="bookmarks-count">{bookmarks.length}</span>
          </h2>
          <p>收藏项目里的重要文件和文件夹。单击选中，双击直接用系统应用打开；「定位」会回到画布并选中对应节点。</p>
        </div>
        <button type="button" className="btn h-8 px-3 text-[11px]" onClick={() => setProjectTab('canvas')}>
          去画布添加书签
        </button>
      </div>

      {ordered.length === 0 ? (
        <div className="bookmarks-empty">
          <div className="bookmarks-empty-icon">
            <Bookmark size={26} strokeWidth={1.6} />
          </div>
          <b>还没有书签</b>
          <span>
            在画布中选中文件或文件夹后，点底部「+ 书签」，或右键选择「添加书签」。底部快捷书签栏也会同步显示。
          </span>
          <button
            type="button"
            className="btn btn-primary mt-2 h-8 px-4 text-[11.5px]"
            onClick={() => setProjectTab('canvas')}
          >
            去画布看看
          </button>
        </div>
      ) : (
        <div className="bookmarks-table-wrap">
          <table className="bookmarks-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>位置</th>
                <th>添加时间</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {ordered.map((bookmark) => {
                const active = activeId === bookmark.id
                return (
                  <tr
                    key={bookmark.id}
                    tabIndex={0}
                    className={active ? 'active' : ''}
                    onFocus={() => setActiveId(bookmark.id)}
                    onClick={() => setActiveId(bookmark.id)}
                    onDoubleClick={() => open(bookmark)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        open(bookmark)
                      } else if (event.key === ' ') {
                        event.preventDefault()
                        setActiveId(bookmark.id)
                      }
                    }}
                  >
                    <td className="bookmarks-name-cell">
                      <div className="bookmarks-name-inner">
                        <span className="bookmarks-kind-icon">
                          <KindIcon kind={bookmark.kind} size={15} />
                        </span>
                        <span className="bookmarks-name-text">
                          <span className="bookmarks-name" title={bookmark.path}>
                            {bookmark.name}
                          </span>
                          <span className="bookmarks-kind">
                            {bookmark.isDirectory ? '文件夹' : kindMeta(bookmark.kind).label}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="bookmarks-path" title={bookmark.parentPath}>
                      {shortenPath(bookmark.parentPath || '—', 56)}
                    </td>
                    <td className="bookmarks-date">{formatDate(bookmark.createdAt)}</td>
                    <td className="bookmarks-actions-cell">
                      <div className="bookmarks-actions">
                        <button
                          type="button"
                          className="bookmarks-action-btn"
                          title="回到画布并定位到这个书签"
                          onClick={(event) => {
                            event.stopPropagation()
                            jump(bookmark)
                          }}
                        >
                          <Crosshair size={12.5} />
                          定位
                        </button>
                        <button
                          type="button"
                          className="bookmarks-action-btn"
                          title={bookmark.isDirectory ? '打开文件夹' : '用系统应用打开文件'}
                          onClick={(event) => {
                            event.stopPropagation()
                            open(bookmark)
                          }}
                        >
                          <ExternalLink size={12.5} />
                          打开
                        </button>
                        <button
                          type="button"
                          className="bookmarks-action-btn danger"
                          title="移除书签"
                          aria-label={`移除书签 ${bookmark.name}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            removeBookmark(bookmark.path)
                            if (activeId === bookmark.id) setActiveId(null)
                          }}
                        >
                          <Trash2 size={12.5} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
