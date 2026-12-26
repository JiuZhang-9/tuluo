import {
  Archive,
  ArrowUpRight,
  Copy,
  Eye,
  FileSearch,
  Focus,
  FolderOpen,
  FolderPlus,
  Images,
  Layers,
  Link2,
  MoveRight,
  Pencil,
  StickyNote,
  Trash2
} from 'lucide-react'
import type { FileNode } from '@shared/types'
import { errorText } from '../lib/format'
import type { VersionStackView } from '../lib/versionStacks'
import { versionGroupMembers } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { MenuSurface } from '../components/MenuSurface'
import { NODE_CONTEXT_ACTIONS } from './nodeContextActions'
import type { NodeDialogType } from './NodeDialogs'

const COLORS = ['#2c55d9', '#2379ae', '#157f70', '#9c6e0c', '#b94e30', '#7a5b82']

export function CanvasContextMenu({
  node,
  x,
  y,
  selectionCount = 0,
  onClose,
  onRequestDialog,
  onOpenInfo
}: {
  node: FileNode
  x: number
  y: number
  selectionCount?: number
  onClose: () => void
  onRequestDialog: (type: NodeDialogType) => void
  onOpenInfo?: (node: FileNode) => void
}): React.JSX.Element {
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const projectData = useAppStore((s) => s.projectData)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const previewFile = useAppStore((s) => s.previewFile)
  const setFocusDir = useAppStore((s) => s.setFocusDir)
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const notify = useAppStore((s) => s.notify)

  const meta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const siblings = childrenByDir[node.parentPath] ?? []
  const versions = versionGroupMembers(node, siblings)

  const openWithSystem = (): void => {
    void window.tuluo.openFile(node.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const reveal = (): void => {
    void window.tuluo.revealFile(node.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const copyPath = (): void => {
    void navigator.clipboard
      .writeText(node.path)
      .then(() => notify('success', '路径已复制'))
      .catch(() => notify('error', '复制失败'))
  }

  const copyName = (): void => {
    void navigator.clipboard
      .writeText(node.name)
      .then(() => notify('success', '文件名已复制'))
      .catch(() => notify('error', '复制失败'))
  }

  const requestDialog = (type: NodeDialogType): void => {
    onRequestDialog(type)
    onClose()
  }

  return (
    <MenuSurface x={x} y={y} onClose={onClose}>
      <div className="context-title" title={node.path}>
        {node.name}
      </div>
      {selectionCount > 1 ? (
        <div className="px-2.5 pb-1 text-[9.5px] leading-relaxed text-dim">
          当前多选了 {selectionCount} 项；这里只操作此节点，批量操作请用底部工具栏。
        </div>
      ) : null}

      {!node.isDirectory ? (
        <button
          className="context-item"
          onClick={() => {
            previewFile(node)
            onClose()
          }}
        >
          <FileSearch size={13.5} /> 预览
        </button>
      ) : null}
      <button
        className="context-item"
        onClick={() => {
          openWithSystem()
          onClose()
        }}
      >
        <ArrowUpRight size={13.5} /> {node.isDirectory ? '在资源管理器中打开' : '用系统应用打开'}
      </button>
      <button
        className="context-item"
        onClick={() => {
          reveal()
          onClose()
        }}
      >
        <FolderOpen size={13.5} /> 在文件夹中显示
      </button>
      <button
        className="context-item"
        onClick={() => {
          copyName()
          onClose()
        }}
      >
        <Copy size={13.5} /> 复制文件名
      </button>
      <button
        className="context-item"
        onClick={() => {
          copyPath()
          onClose()
        }}
      >
        <Copy size={13.5} /> 复制路径
      </button>

      <div className="context-sep" />

      {NODE_CONTEXT_ACTIONS.filter((action) => action.visible(node)).map((action) => {
        const Icon = action.Icon
        return (
          <button
            key={action.id}
            className="context-item"
            title={action.hint}
            onClick={() => {
              void action.run(node, { openInfo: (target) => onOpenInfo?.(target) })
              onClose()
            }}
          >
            <Icon size={13.5} /> {action.label}
          </button>
        )
      })}

      <div className="context-sep" />

      {node.isDirectory ? (
        <>
          <button
            className="context-item"
            onClick={() => {
              void (async () => {
                await expandDirectory(node.path)
                setFocusDir(node.path)
              })()
              onClose()
            }}
          >
            <Focus size={13.5} /> 进入文件夹子图
          </button>
          <button className="context-item" onClick={() => requestDialog('album')}>
            <Images size={13.5} /> 打开相册
          </button>
          <button className="context-item" onClick={() => requestDialog('new-folder')}>
            <FolderPlus size={13.5} /> 新建子文件夹
          </button>
        </>
      ) : (
        <button className="context-item" onClick={() => requestDialog('reference')}>
          <Link2 size={13.5} /> 引用到…
        </button>
      )}
      <button className="context-item" onClick={() => requestDialog('rename')}>
        <Pencil size={13.5} /> 重命名
      </button>
      <button className="context-item" onClick={() => requestDialog('move')}>
        <MoveRight size={13.5} /> 移动到…
      </button>
      <button className="context-item" onClick={() => requestDialog('deliver')}>
        <Archive size={13.5} /> 打包交付…
      </button>
      <button className="context-item" onClick={() => requestDialog('note')}>
        <StickyNote size={13.5} /> {meta?.note ? '编辑备注' : '添加备注'}
      </button>

      <div className="context-sep" />
      <div className="px-2.5 pb-1 pt-0.5 text-[9.5px] uppercase tracking-wider text-dim">
        节点颜色
      </div>
      <div className="flex items-center gap-1.5 px-2.5 pb-2">
        {COLORS.map((color) => (
          <button
            key={color}
            className="color-dot"
            style={{
              background: color,
              boxShadow: meta?.color === color ? `0 0 0 2px ${color}55` : undefined
            }}
            title={color}
            onClick={() => {
              setNodeMeta(node, { color: meta?.color === color ? undefined : color })
              onClose()
            }}
          />
        ))}
        <button
          className="ml-1 text-[9.5px] text-dim hover:text-text"
          onClick={() => {
            setNodeMeta(node, { color: undefined })
            onClose()
          }}
        >
          清除
        </button>
      </div>

      {versions.length >= 2 ? (
        <button
          className="context-item"
          onClick={() => {
            markFinalVersion(node, versions.map((item) => item.node))
            onClose()
          }}
        >
          <Archive size={13.5} /> 标记为定稿版本
        </button>
      ) : null}

      <div className="context-sep" />
      <button className="context-item danger" onClick={() => requestDialog('delete')}>
        <Trash2 size={13.5} /> 删除到图络回收站
      </button>
    </MenuSurface>
  )
}

export function VersionStackContextMenu({
  stack,
  x,
  y,
  onClose,
  onManage
}: {
  stack: VersionStackView
  x: number
  y: number
  onClose: () => void
  onManage: (stack: VersionStackView) => void
}): React.JSX.Element {
  const previewFile = useAppStore((s) => s.previewFile)
  const notify = useAppStore((s) => s.notify)
  const current = stack.representative

  const copyText = (value: string, success: string): void => {
    void navigator.clipboard
      .writeText(value)
      .then(() => notify('success', success))
      .catch(() => notify('error', '复制失败'))
  }

  return (
    <MenuSurface x={x} y={y} onClose={onClose}>
      <div className="context-title" title={stack.label}>
        {stack.label} · {stack.count} 个版本
      </div>
      <button
        className="context-item"
        onClick={() => {
          onManage(stack)
          onClose()
        }}
      >
        <Layers size={13.5} /> 版本管理…
      </button>
      <button
        className="context-item"
        onClick={() => {
          previewFile(current)
          onClose()
        }}
      >
        <Eye size={13.5} /> 预览当前版本
      </button>
      <button
        className="context-item"
        onClick={() => {
          void window.tuluo
            .openFile(current.path)
            .catch((error: unknown) => notify('error', errorText(error)))
          onClose()
        }}
      >
        <ArrowUpRight size={13.5} /> 用系统应用打开
      </button>
      <button
        className="context-item"
        onClick={() => {
          void window.tuluo
            .revealFile(current.path)
            .catch((error: unknown) => notify('error', errorText(error)))
          onClose()
        }}
      >
        <FolderOpen size={13.5} /> 在文件夹中显示
      </button>
      <div className="context-sep" />
      <button
        className="context-item"
        onClick={() => {
          copyText(current.name, '文件名已复制')
          onClose()
        }}
      >
        <Copy size={13.5} /> 复制当前版本文件名
      </button>
      <button
        className="context-item"
        onClick={() => {
          copyText(current.path, '路径已复制')
          onClose()
        }}
      >
        <Copy size={13.5} /> 复制当前版本路径
      </button>
    </MenuSurface>
  )
}
