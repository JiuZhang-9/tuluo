import { useMemo } from 'react'
import type { FileNode } from '@shared/types'
import { formatDate } from '../lib/format'
import { runCommand } from '../lib/keymap'
import { useAppStore } from '../store'

function fileLetter(node: FileNode): string {
  if (node.kind === 'word') return 'W'
  if (node.kind === 'excel') return 'X'
  if (node.kind === 'ppt' || node.kind === 'pdf') return 'P'
  if (node.kind === 'cad') return 'D'
  if (node.kind === 'image') return '图'
  if (node.kind === 'archive') return 'Z'
  if (node.kind === 'text' || node.kind === 'code') return 'T'
  return '·'
}

export function MaterialTray({ variant = 'inline' }: { variant?: 'inline' | 'wide' }): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const previewNode = useAppStore((s) => s.previewNode)
  const selectedPath = useAppStore((s) => s.selectedPath)
  const previewFile = useAppStore((s) => s.previewFile)

  const files = useMemo(() => {
    if (!rootNode) return []
    const result: FileNode[] = []
    const seen = new Set<string>()
    const add = (node: FileNode | null | undefined): void => {
      if (!node || node.isDirectory || seen.has(node.path)) return
      seen.add(node.path)
      result.push(node)
    }
    add(previewNode)
    for (const child of childrenByDir[rootNode.path] ?? []) add(child)
    for (const dir of Object.keys(expandedDirs)) {
      for (const child of childrenByDir[dir] ?? []) add(child)
    }
    return result.slice(0, variant === 'wide' ? 5 : 4)
  }, [rootNode, childrenByDir, expandedDirs, previewNode, variant])

  const activePath = previewNode?.path ?? selectedPath

  return (
    <>
      {variant === 'wide' ? (
        <div className="tray-right">
          <div className="tray-head">
            <b>材料托盘</b>
            <span className="hint">点击文件立即预览</span>
            <button className="t-more" type="button" onClick={() => runCommand('global.palette')}>
              搜索全部文件 <kbd>Ctrl K</kbd>
            </button>
          </div>
          <div className="chips">
            {files.length === 0 ? (
              <span className="tray-empty">展开文件夹后，文件会出现在这里。</span>
            ) : (
              files.map((node) => (
                <button
                  key={node.path}
                  type="button"
                  className={`chip ${node.path === activePath ? 'selected' : ''}`}
                  title={node.path}
                  onClick={() => previewFile(node)}
                >
                  <span className="ftile">{fileLetter(node)}</span>
                  <span className="cname">{node.name}</span>
                  <span className="cmeta">{formatDate(node.mtimeMs)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="tray-inline">
          <span className="t-label">材料托盘</span>
          <span className="t-hint">点击文件立即预览</span>
          <span className="chips">
            {files.length === 0 ? (
              <span className="tray-empty">展开文件夹后，文件会出现在这里。</span>
            ) : (
              files.map((node) => (
                <button
                  key={node.path}
                  type="button"
                  className={`chip ${node.path === activePath ? 'selected' : ''}`}
                  title={node.path}
                  onClick={() => previewFile(node)}
                >
                  <span className="ftile">{fileLetter(node)}</span>
                  <span className="cname">{node.name}</span>
                </button>
              ))
            )}
          </span>
          <button className="t-more" type="button" onClick={() => runCommand('global.palette')}>
            搜索文件 <kbd>Ctrl K</kbd>
          </button>
        </div>
      )}
    </>
  )
}
