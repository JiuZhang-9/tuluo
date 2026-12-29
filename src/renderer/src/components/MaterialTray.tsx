import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, BookmarkPlus, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { topLevelNodes } from '../lib/selection'
import { useAppStore } from '../store'

function fileLetter(node: FileNode): string {
  if (node.isDirectory) return '夹'
  if (node.kind === 'word') return 'W'
  if (node.kind === 'excel') return 'X'
  if (node.kind === 'ppt' || node.kind === 'pdf') return 'P'
  if (node.kind === 'cad') return 'D'
  if (node.kind === 'image') return '图'
  if (node.kind === 'archive') return 'Z'
  if (node.kind === 'text' || node.kind === 'code') return 'T'
  if (node.kind === 'app') return '应'
  if (node.kind === 'audio') return '音'
  if (node.kind === 'video') return '视'
  return '·'
}

export function MaterialTray({ variant = 'inline' }: { variant?: 'inline' | 'wide' }): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const pinnedByDir = useAppStore((s) => s.pinnedByDir)
  const dirPageCache = useAppStore((s) => s.dirPageCache)
  const selectionExtraNodes = useAppStore((s) => s.selectionExtraNodes)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const previewNode = useAppStore((s) => s.previewNode)
  const folderDetail = useAppStore((s) => s.folderDetail)
  const projectData = useAppStore((s) => s.projectData)
  const jumpToNode = useAppStore((s) => s.jumpToNode)
  const addBookmarks = useAppStore((s) => s.addBookmarks)
  const removeBookmark = useAppStore((s) => s.removeBookmark)
  const notify = useAppStore((s) => s.notify)
  const clickTimerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    },
    []
  )

  const nodeIndex = useMemo(() => {
    const byPath = new Map<string, FileNode>()
    const add = (node: FileNode | null | undefined): void => {
      if (!node) return
      byPath.set(node.path, node)
    }
    add(rootNode)
    for (const list of Object.values(childrenByDir)) for (const node of list) add(node)
    for (const list of Object.values(pinnedByDir)) for (const node of list) add(node)
    for (const cache of Object.values(dirPageCache)) for (const node of cache.items) add(node)
    for (const node of Object.values(selectionExtraNodes)) add(node)
    add(previewNode)
    add(folderDetail)
    return byPath
  }, [
    rootNode,
    childrenByDir,
    pinnedByDir,
    dirPageCache,
    selectionExtraNodes,
    previewNode,
    folderDetail
  ])

  const bookmarks = useMemo(() => {
    return (projectData?.bookmarks ?? []).map((bookmark) => {
      const fresh = nodeIndex.get(bookmark.path)
      const node: FileNode = fresh ?? {
        id: bookmark.id,
        path: bookmark.path,
        name: bookmark.name,
        parentPath: bookmark.parentPath,
        isDirectory: bookmark.isDirectory,
        kind: bookmark.kind,
        ext: bookmark.ext,
        size: bookmark.size,
        mtimeMs: bookmark.mtimeMs
      }
      return { bookmark, node }
    })
  }, [projectData?.bookmarks, nodeIndex])

  const resolveNodes = useCallback(
    (paths: string[]): FileNode[] => {
      const result: FileNode[] = []
      const seen = new Set<string>()
      for (const path of paths) {
        const node = nodeIndex.get(path) ?? selectionExtraNodes[path]
        if (!node || seen.has(node.path)) continue
        seen.add(node.path)
        result.push(node)
      }
      return topLevelNodes(result)
    },
    [nodeIndex, selectionExtraNodes]
  )

  const selectedNodes = useMemo(() => {
    const result: FileNode[] = []
    const seen = new Set<string>()
    for (const path of selectedPaths) {
      const node = nodeIndex.get(path) ?? selectionExtraNodes[path]
      if (!node || seen.has(node.path)) continue
      seen.add(node.path)
      result.push(node)
    }
    return topLevelNodes(result)
  }, [selectedPaths, nodeIndex, selectionExtraNodes])

  useEffect(() => {
    const handler = (event: Event): void => {
      const detail = (
        event as CustomEvent<{ nodes?: FileNode[]; paths?: string[] }>
      ).detail
      let targets: FileNode[] = []
      if (detail?.nodes?.length) targets = topLevelNodes(detail.nodes)
      else if (detail?.paths?.length) targets = resolveNodes(detail.paths)
      if (targets.length > 0) addBookmarks(targets)
    }
    window.addEventListener('tuluo:bookmark-action', handler)
    return () => window.removeEventListener('tuluo:bookmark-action', handler)
  }, [resolveNodes, addBookmarks])

  const addSelectedBookmarks = (): void => {
    if (selectedNodes.length === 0) {
      notify('info', '请先选中要加入书签的文件或文件夹')
      return
    }
    addBookmarks(selectedNodes)
  }

  const openBookmark = (node: FileNode): void => {
    void window.tuluo
      .openFile(node.path)
      .catch((error: unknown) =>
        notify('error', `打开失败：${error instanceof Error ? error.message : String(error)}`)
      )
  }

  const handleBookmarkClick = (node: FileNode): void => {
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      void jumpToNode(node)
    }, 220)
  }

  const handleBookmarkDoubleClick = (node: FileNode): void => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
    openBookmark(node)
  }

  const bookmarkList =
    bookmarks.length === 0 ? (
      <span className="tray-empty">选中文件或文件夹后点「+ 书签」；单击跳转定位，双击直接打开</span>
    ) : (
      bookmarks.map(({ bookmark, node }) => (
        <span key={bookmark.id} className="bookmark-item-wrap">
          <button
            type="button"
            className="bookmark-item"
            title={`${bookmark.name}\n单击：跳转定位\n双击：直接打开`}
            onClick={() => handleBookmarkClick(node)}
            onDoubleClick={() => handleBookmarkDoubleClick(node)}
          >
            <span className="bookmark-kind">{fileLetter(node)}</span>
            <span className="bookmark-name">{bookmark.name}</span>
          </button>
          <button
            type="button"
            className="bookmark-remove"
            title="移除书签"
            aria-label={`移除书签 ${bookmark.name}`}
            onClick={(event) => {
              event.stopPropagation()
              removeBookmark(bookmark.path)
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <X size={10} />
          </button>
        </span>
      ))
    )

  return (
    <>
      {variant === 'wide' ? (
        <div className="tray-right bookmark-tray-wide">
          <div className="tray-head">
            <b>
              <Bookmark size={12.5} /> 书签
            </b>
            <span className="hint">单击跳转到文件夹或文件，双击直接打开</span>
            <button
              type="button"
              className="t-more"
              title="把当前选中的文件或文件夹加入书签"
              onClick={addSelectedBookmarks}
            >
              <BookmarkPlus size={12} /> 书签
            </button>
          </div>
          <div className="chips bookmark-list">{bookmarkList}</div>
        </div>
      ) : (
        <div className="tray-inline bookmark-tray">
          <span className="t-label">
            <Bookmark size={12} /> 书签
          </span>
          <button
            type="button"
            className="tag-add-btn"
            title="把当前选中的文件或文件夹加入书签"
            onClick={addSelectedBookmarks}
          >
            <BookmarkPlus size={11.5} /> 书签
          </button>
          <div className="bookmark-list">{bookmarkList}</div>
        </div>
      )}
    </>
  )
}
