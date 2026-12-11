import { useEffect, useMemo, useState } from 'react'
import {
  Archive,
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  Info,
  LayoutGrid,
  ListTodo,
  Pencil,
  RefreshCw,
  StickyNote,
  Trash2,
  XSquare
} from 'lucide-react'
import type { FileNode } from '@shared/types'
import { errorText } from '../lib/format'
import { useAppStore } from '../store'
import { ConfirmDialog, Modal, PromptDialog } from './Dialog'

function flatten(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>
): FileNode[] {
  const result: FileNode[] = []
  const walk = (node: FileNode): void => {
    result.push(node)
    if (!node.isDirectory) return
    if (node.path !== root.path && !expandedDirs[node.path]) return
    for (const child of childrenByDir[node.path] ?? []) walk(child)
  }
  walk(root)
  return result
}

export function CommandPalette(): React.JSX.Element {
  const rootNode = useAppStore((s) => s.rootNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const expandedDirs = useAppStore((s) => s.expandedDirs)
  const selectedPaths = useAppStore((s) => s.selectedPaths)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const setView = useAppStore((s) => s.setView)
  const selectAllVisible = useAppStore((s) => s.selectAllVisible)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const openProject = useAppStore((s) => s.openProject)
  const createFolderAt = useAppStore((s) => s.createFolderAt)
  const renameNodeTo = useAppStore((s) => s.renameNodeTo)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const trashNodes = useAppStore((s) => s.trashNodes)
  const notify = useAppStore((s) => s.notify)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null)
  const [noteTarget, setNoteTarget] = useState<FileNode | null>(null)
  const [folderOpen, setFolderOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const selectedNodes = useMemo(() => {
    if (!rootNode) return []
    const selected = new Set(selectedPaths)
    return flatten(rootNode, childrenByDir, expandedDirs).filter(
      (node) => selected.has(node.path) && node.path !== rootNode.path
    )
  }, [rootNode, childrenByDir, expandedDirs, selectedPaths])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
        setQuery('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const deliver = (): void => {
    if (!currentProjectId || selectedNodes.length === 0) return
    void (async () => {
      try {
        const record = await window.tuluo.createDelivery(
          currentProjectId,
          selectedNodes.map((node) => node.path),
          {}
        )
        if (record) notify('success', '交付包已生成')
      } catch (error) {
        notify('error', `打包失败：${errorText(error)}`)
      }
    })()
  }

  const actions = useMemo(
    () => [
      {
        label: '新建文件夹',
        Icon: Archive,
        enabled: Boolean(rootNode),
        run: () => setFolderOpen(true)
      },
      {
        label: '重命名选中项',
        Icon: Pencil,
        enabled: selectedNodes.length === 1,
        run: () => setRenameTarget(selectedNodes[0])
      },
      {
        label: '给选中项写备注',
        Icon: StickyNote,
        enabled: selectedNodes.length === 1,
        run: () => setNoteTarget(selectedNodes[0])
      },
      {
        label: '打包交付所选',
        Icon: Archive,
        enabled: selectedNodes.length > 0,
        run: deliver
      },
      {
        label: '删除所选到回收站',
        Icon: Trash2,
        enabled: selectedNodes.length > 0,
        run: () => setDeleteOpen(true)
      },
      { label: '全选可见节点', Icon: CheckSquare, enabled: true, run: selectAllVisible },
      { label: '取消选择', Icon: XSquare, enabled: true, run: clearSelection },
      { label: '刷新项目', Icon: RefreshCw, enabled: Boolean(currentProjectId), run: () => {
        if (currentProjectId) void openProject(currentProjectId)
      } },
      { label: '打开回收站', Icon: Trash2, enabled: true, run: () => setView('trash') },
      { label: '切换到画布', Icon: LayoutGrid, enabled: true, run: () => setProjectTab('canvas') },
      { label: '切换到任务', Icon: ListTodo, enabled: true, run: () => setProjectTab('tasks') },
      { label: '切换到审查', Icon: ClipboardCheck, enabled: true, run: () => setProjectTab('reviews') },
      { label: '切换到时间轴', Icon: CalendarRange, enabled: true, run: () => setProjectTab('timeline') },
      { label: '切换到项目信息', Icon: Info, enabled: true, run: () => setProjectTab('info') }
    ],
    [rootNode, selectedNodes, currentProjectId, selectAllVisible, clearSelection, openProject, setView, setProjectTab]
  )

  const filtered = actions.filter(
    (action) => action.enabled && action.label.toLowerCase().includes(query.trim().toLowerCase())
  )

  const run = (action: (typeof actions)[number]): void => {
    if (!action.enabled) return
    setOpen(false)
    action.run()
  }

  return (
    <>
      <Modal open={open} title="命令" onClose={() => setOpen(false)} width={560}>
        <input
          className="input w-full"
          value={query}
          autoFocus
          placeholder="输入命令，例如：删除、画布、交付…"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && filtered[0]) run(filtered[0])
          }}
        />
        <div className="mt-2 flex max-h-[320px] flex-col overflow-auto">
          {filtered.map((action) => {
            const Icon = action.Icon
            return (
              <button
                key={action.label}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[11.5px] text-muted hover:bg-white/6 hover:text-text"
                onClick={() => run(action)}
              >
                <Icon size={13.5} />
                {action.label}
                <span className="ml-auto text-[9.5px] text-dim">
                  {selectedNodes.length > 0 ? `${selectedNodes.length} 项已选` : ''}
                </span>
              </button>
            )
          })}
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[11px] text-dim">没有匹配的命令</div>
          ) : null}
        </div>
        <div className="mt-2 text-[9.5px] text-dim">Ctrl+K 打开 / 关闭 · Enter 执行第一项</div>
      </Modal>

      <PromptDialog
        open={folderOpen}
        title="新建文件夹"
        label={selectedNodes.length === 1 && selectedNodes[0].isDirectory ? `在「${selectedNodes[0].name}」里创建` : '在项目根目录创建'}
        defaultValue="新建文件夹"
        confirmText="创建"
        onClose={() => setFolderOpen(false)}
        onConfirm={(value) => {
          const parent =
            selectedNodes.length === 1 && selectedNodes[0].isDirectory
              ? selectedNodes[0].path
              : rootNode?.path
          if (parent) void createFolderAt(parent, value)
        }}
      />

      <PromptDialog
        open={Boolean(renameTarget)}
        title="重命名"
        label="新的名称"
        defaultValue={renameTarget?.name ?? ''}
        confirmText="重命名"
        onClose={() => setRenameTarget(null)}
        onConfirm={(value) => {
          if (renameTarget) void renameNodeTo(renameTarget, value)
        }}
      />

      <PromptDialog
        open={Boolean(noteTarget)}
        title="添加备注"
        label="只保存在图络里，不会改动文件名"
        defaultValue=""
        confirmText="保存"
        multiline
        onClose={() => setNoteTarget(null)}
        onConfirm={(value) => {
          if (noteTarget) setNodeMeta(noteTarget, { note: value })
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="删除所选项目"
        message={`确定把选中的 ${selectedNodes.length} 项移到图络回收站吗？`}
        confirmText="删除"
        danger
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          void trashNodes(selectedNodes)
          setDeleteOpen(false)
        }}
      />
    </>
  )
}
