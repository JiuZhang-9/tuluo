import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Archive, BookmarkPlus, Copy, ListChecks, Loader2, MoveRight, Palette, Pencil, Trash2, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { BatchRenameDialog } from '../components/BatchRenameDialog'
import { ConfirmDialog, MoveDialog } from '../components/Dialog'
import { errorText, shortenPath } from '../lib/format'
import { useOverlayEscape } from '../lib/overlay'
import { topLevelNodes } from '../lib/selection'
import { useAppStore } from '../store'

const COLORS = ['#2c55d9', '#2379ae', '#157f70', '#9c6e0c', '#b94e30', '#7a5b82']

function flattenSelected(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>,
  selectedPaths: string[]
): FileNode[] {
  const selected = new Set(selectedPaths)
  const result: FileNode[] = []
  const walk = (node: FileNode): void => {
    if (selected.has(node.path)) result.push(node)
    if (!node.isDirectory) return
    if (node.path !== root.path && !expandedDirs[node.path]) return
    for (const child of childrenByDir[node.path] ?? []) walk(child)
  }
  walk(root)
  return result
}

export function BatchBar({
  onRequestCompress
}: {
  onRequestCompress: (nodes: FileNode[]) => void
}): React.JSX.Element | null {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const selectionExtraNodes = useAppStore((s) => s.selectionExtraNodes)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const setNodesColor = useAppStore((s) => s.setNodesColor)
  const moveNodesTo = useAppStore((s) => s.moveNodesTo)
  const trashNodes = useAppStore((s) => s.trashNodes)
  const duplicateNodes = useAppStore((s) => s.duplicateNodes)
  const selectCurrentLevel = useAppStore((s) => s.selectCurrentLevel)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const notify = useAppStore((s) => s.notify)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showColors, setShowColors] = useState(false)
  const [colorAnchor, setColorAnchor] = useState<{ left: number; bottom: number } | null>(null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [selectingAll, setSelectingAll] = useState(false)
  const colorPopoverRef = useRef<HTMLDivElement>(null)
  const colorButtonRef = useRef<HTMLButtonElement>(null)
  useOverlayEscape(showColors, () => setShowColors(false), 'popup')

  useEffect(() => {
    if (!showColors) return
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node
      if (colorPopoverRef.current?.contains(target)) return
      if (colorButtonRef.current?.contains(target)) return
      setShowColors(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [showColors])

  const toggleColors = (): void => {
    if (showColors) {
      setShowColors(false)
      return
    }
    const rect = colorButtonRef.current?.getBoundingClientRect()
    if (rect) {
      setColorAnchor({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 264)),
        bottom: window.innerHeight - rect.top + 8
      })
    }
    setShowColors(true)
  }

  const nodes = useMemo(() => {
    if (!rootNode || !currentProjectId) return []
    const merged = new Map<string, FileNode>()
    for (const node of flattenSelected(rootNode, childrenByDir, expandedDirs, selectedPaths)) {
      if (node.path !== rootNode.path) merged.set(node.path, node)
    }
    for (const path of selectedPaths) {
      if (path === rootNode.path) continue
      const extra = selectionExtraNodes[path]
      if (extra && !merged.has(path)) merged.set(path, extra)
    }
    return topLevelNodes([...merged.values()])
  }, [
    rootNode,
    childrenByDir,
    expandedDirs,
    selectedPaths,
    selectionExtraNodes,
    currentProjectId
  ])

  const selectAllCurrentLevel = useCallback((): void => {
    if (selectingAll) return
    setSelectingAll(true)
    void selectCurrentLevel().finally(() => setSelectingAll(false))
  }, [selectingAll, selectCurrentLevel])

  const deliver = useCallback((): void => {
    if (!currentProjectId) return
    void (async () => {
      try {
        const record = await window.tuluo.createDelivery(
          currentProjectId,
          nodes.map((node) => node.path),
          {}
        )
        if (record) notify('success', `交付包已生成：${shortenPath(record.outputPath, 48)}`)
      } catch (error) {
        notify('error', `打包失败：${errorText(error)}`)
      }
    })()
  }, [currentProjectId, nodes, notify])

  useEffect(() => {
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<string>).detail
      if (detail === 'move') setMoveOpen(true)
      else if (detail === 'delete') setConfirmDelete(true)
      else if (detail === 'deliver') deliver()
      else if (detail === 'color') setShowColors(true)
      else if (detail === 'rename') setRenameOpen(true)
      else if (detail === 'duplicate') void duplicateNodes(nodes)
      else if (detail === 'compress') onRequestCompress(nodes)
    }
    window.addEventListener('tuluo:batch-action', handler)
    return () => window.removeEventListener('tuluo:batch-action', handler)
  }, [deliver, duplicateNodes, onRequestCompress, nodes])

  return (
    <>
      {selectedPaths.length > 0 ? (
      <div className="batch-bar">
        <span className="flex items-center gap-1.5 pr-1 text-[11px] text-text">
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent/15 px-1 text-[10px] font-semibold text-accent">
            {selectedPaths.length}
          </span>
          项已选择
          {nodes.length > 0 && nodes.length !== selectedPaths.length ? (
            <span className="text-[9.5px] text-dim">· 批量作用于 {nodes.length} 个顶层项</span>
          ) : null}
        </span>
        <div className="h-4 w-px bg-white/10" />
        <button
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          title="全选当前层级（Ctrl+A）：第一次只选文件，再点一次把文件夹也选上"
          disabled={selectingAll}
          onClick={selectAllCurrentLevel}
        >
          {selectingAll ? <Loader2 size={12.5} className="animate-spin" /> : <ListChecks size={12.5} />}
          全选当前层级
        </button>
        <button
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          title="把选中的文件或文件夹加入底部书签栏；单击跳转，双击直接打开"
          disabled={nodes.length === 0}
          onClick={() => {
            window.dispatchEvent(
              new CustomEvent('tuluo:bookmark-action', { detail: { nodes } })
            )
          }}
        >
          <BookmarkPlus size={12.5} />
          书签
        </button>
        <button
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          title="按模板、查找替换或序号批量修改名称，可预览"
          disabled={nodes.length === 0}
          onClick={() => setRenameOpen(true)}
        >
          <Pencil size={12.5} />
          批量改名
        </button>
        <button
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          title="在当前文件夹创建选中项的副本"
          disabled={nodes.length === 0}
          onClick={() => void duplicateNodes(nodes)}
        >
          <Copy size={12.5} />
          创建副本
        </button>
        <button
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          title="使用图络内置 ZIP 压缩（archiver，最高压缩级别 level 9），不调用 Windows 系统压缩对话框"
          disabled={nodes.length === 0}
          onClick={() => onRequestCompress(nodes)}
        >
          <Archive size={12.5} />
          压缩为 ZIP
        </button>
        <button
          ref={colorButtonRef}
          className="btn h-7 gap-1.5 px-2.5 text-[11px]"
          onClick={toggleColors}
        >
          <Palette size={12.5} />
          颜色
        </button>
        {showColors && colorAnchor
          ? createPortal(
              <div
                ref={colorPopoverRef}
                className="color-popover"
                style={{
                  position: 'fixed',
                  left: colorAnchor.left,
                  bottom: colorAnchor.bottom
                }}
              >
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className="color-dot"
                    style={{ background: color }}
                    title={color}
                    onClick={() => {
                      setNodesColor(nodes, color)
                      setShowColors(false)
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="color-popover-clear"
                  onClick={() => {
                    setNodesColor(nodes, undefined)
                    setShowColors(false)
                  }}
                >
                  清除
                </button>
              </div>,
              document.body
            )
          : null}
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={() => setMoveOpen(true)}>
          <MoveRight size={12.5} />
          移动到…
        </button>
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={deliver}>
          <Archive size={12.5} />
          打包交付
        </button>
        <button
          className="btn btn-danger h-7 gap-1.5 px-2.5 text-[11px]"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 size={12.5} />
          删除
        </button>
        <button
          className="icon-btn h-7 w-7"
          title="取消选择"
          aria-label="取消选择"
          onClick={clearSelection}
        >
          <X size={13} />
        </button>
      </div>
      ) : null}

      <MoveDialog
        open={moveOpen}
        nodes={nodes}
        onClose={() => setMoveOpen(false)}
        onMove={(dest) => {
          void moveNodesTo(nodes, dest)
        }}
      />

      <BatchRenameDialog
        open={renameOpen}
        nodes={nodes}
        onClose={() => setRenameOpen(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="删除所选项目"
        message={`确定把选中的 ${nodes.length} 项移到图络回收站吗？文件夹里的内容也会一起移入，之后可以从回收站恢复。`}
        confirmText="删除"
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          void trashNodes(nodes)
          setConfirmDelete(false)
        }}
      />
    </>
  )
}
