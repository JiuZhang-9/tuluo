import { useEffect, useState } from 'react'
import {
  AppWindow,
  Archive,
  ArrowUpRight,
  Bookmark,
  Copy,
  Eye,
  ExternalLink,
  FileSearch,
  Focus,
  FolderOpen,
  FolderPlus,
  Images,
  Info,
  Layers,
  Link2,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Settings,
  StickyNote,
  Terminal,
  Trash2
} from 'lucide-react'
import type { ContextMenuItem, FileNode, ShellVerb } from '@shared/types'
import { errorText } from '../lib/format'
import type { VersionStackView } from '../lib/versionStacks'
import { versionGroupMembers } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { ContextSubmenu, MenuSurface } from '../components/MenuSurface'
import type { NodeDialogType } from './NodeDialogs'

const COLORS = ['#2c55d9', '#2379ae', '#157f70', '#9c6e0c', '#b94e30', '#7a5b82']

/**
 * 读取并展示 Windows 资源管理器为该文件/文件夹注册的右键菜单项。
 * 仅在子菜单展开时挂载，避免每次打开右键都等待 PowerShell。
 */
function ShellVerbsMenu({
  node,
  onClose,
  notify
}: {
  node: FileNode
  onClose: () => void
  notify: (kind: 'success' | 'error' | 'info', text: string) => void
}): React.JSX.Element {
  const [verbs, setVerbs] = useState<ShellVerb[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setVerbs(null)
    setError(null)
    void window.tuluo
      .shellVerbs(node.path)
      .then((list) => {
        if (active) setVerbs(list)
      })
      .catch((reason: unknown) => {
        if (active) setError(errorText(reason))
      })
    return () => {
      active = false
    }
  }, [node.path])

  if (error) return <div className="context-hint">读取系统菜单失败：{error}</div>
  if (verbs === null) return <div className="context-hint">正在读取 Windows 系统菜单…</div>
  if (verbs.length === 0) {
    return (
      <div className="context-hint">
        没有发现额外的系统右键菜单项（打开 / 删除 / 重命名 / 属性已在上方菜单提供）
      </div>
    )
  }
  return (
    <>
      {verbs.map((verb) => (
        <button
          key={verb.id}
          type="button"
          className="context-item"
          title={verb.label}
          onClick={() => {
            onClose()
            void window.tuluo.shellInvokeVerb(node.path, verb.id).catch((reason: unknown) => {
              notify('error', `系统菜单执行失败：${errorText(reason)}`)
            })
          }}
        >
          {verb.label}
        </button>
      ))}
    </>
  )
}

export function CanvasContextMenu({
  node,
  x,
  y,
  selectionCount = 0,
  onClose,
  onRequestDialog,
  onOpenInfo,
  onRequestCompress
}: {
  node: FileNode
  x: number
  y: number
  selectionCount?: number
  onClose: () => void
  onRequestDialog: (type: NodeDialogType) => void
  onOpenInfo?: (node: FileNode) => void
  onRequestCompress: (nodes: FileNode[]) => void
}): React.JSX.Element {
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const projectData = useAppStore((s) => s.projectData)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const previewFile = useAppStore((s) => s.previewFile)
  const addBookmarks = useAppStore((s) => s.addBookmarks)
  const removeBookmark = useAppStore((s) => s.removeBookmark)
  const setFocusDir = useAppStore((s) => s.setFocusDir)
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const duplicateNode = useAppStore((s) => s.duplicateNode)
  const notify = useAppStore((s) => s.notify)

  const meta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const siblings = childrenByDir[node.parentPath] ?? []
  const versions = versionGroupMembers(node, siblings)
  const bookmarked = Boolean(
    projectData?.bookmarks?.some((bookmark) => bookmark.path === node.path)
  )
  const [customTools, setCustomTools] = useState<ContextMenuItem[]>([])

  useEffect(() => {
    let active = true
    void window.tuluo
      .getAppSettings()
      .then((settings) => {
        if (active) setCustomTools(settings.contextMenuItems ?? [])
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const availableTools = customTools.filter(
    (tool) => tool.target === 'both' || tool.target === (node.isDirectory ? 'folder' : 'file')
  )

  const openWithSystem = (): void => {
    void window.tuluo.openFile(node.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const chooseOtherApp = (): void => {
    void window.tuluo.openWith(node.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const openWithTool = (tool: ContextMenuItem): void => {
    void window.tuluo
      .openWithMenuItem(node.path, tool.id)
      .catch((error: unknown) => notify('error', `启动「${tool.label}」失败：${errorText(error)}`))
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

  const enterFolder = (): void => {
    void (async () => {
      await expandDirectory(node.path)
      setFocusDir(node.path)
    })()
    onClose()
  }

  const openTerminal = (): void => {
    void window.tuluo
      .openTerminal(node.path)
      .catch((error: unknown) => notify('error', errorText(error)))
  }

  const toggleBookmark = (): void => {
    if (bookmarked) removeBookmark(node.path)
    else addBookmarks([node])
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
          type="button"
          className="context-item"
          onClick={() => {
            previewFile(node)
            onClose()
          }}
        >
          <FileSearch size={13.5} /> 预览
        </button>
      ) : null}

      <ContextSubmenu
        label="打开方式"
        Icon={node.isDirectory ? FolderOpen : ArrowUpRight}
        hint={
          node.isDirectory
            ? '用资源管理器或手动添加的程序打开此文件夹'
            : '用系统默认应用、其他应用或手动添加的程序打开'
        }
      >
        {node.isDirectory ? (
          <button
            type="button"
            className="context-item"
            onClick={() => {
              openWithSystem()
              onClose()
            }}
          >
            <FolderOpen size={13.5} /> 用资源管理器打开
          </button>
        ) : (
          <>
            <button
              type="button"
              className="context-item"
              onClick={() => {
                openWithSystem()
                onClose()
              }}
            >
              <ArrowUpRight size={13.5} /> 用系统默认应用打开
            </button>
            <button
              type="button"
              className="context-item"
              title="打开 Windows 的「打开方式」选择其他应用"
              onClick={() => {
                chooseOtherApp()
                onClose()
              }}
            >
              <ExternalLink size={13.5} /> 选择其他应用…
            </button>
          </>
        )}
        {availableTools.length > 0 ? <div className="context-sep" /> : null}
        {availableTools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className="context-item"
            title={`${tool.program}${tool.args ? ` ${tool.args}` : ''}\n路径会作为最后一个参数传入`}
            onClick={() => {
              openWithTool(tool)
              onClose()
            }}
          >
            <AppWindow size={13.5} />
            <span className="context-item-label">{tool.label}</span>
            <span className="context-tool-path">
              {tool.program.split(/[\\/]/).pop()}
            </span>
          </button>
        ))}
        {availableTools.length === 0 ? (
          <div className="context-hint">
            还没有启用的程序。可在「设置 → 右键菜单」一键启用记事本 / VS Code / 浏览器，或手动添加其他程序。
          </div>
        ) : null}
        <div className="context-sep" />
        <button
          type="button"
          className="context-item"
          onClick={() => {
            onClose()
            useAppStore.getState().openSettings('settings-context-menu')
          }}
        >
          <Settings size={13.5} /> 管理自定义程序…
        </button>
      </ContextSubmenu>

      <ContextSubmenu
        label="Windows 系统菜单"
        Icon={AppWindow}
        hint={
          node.isDirectory
            ? 'Windows 资源管理器为此文件夹注册的右键功能（系统与该文件类型关联的软件）'
            : 'Windows 资源管理器为此文件注册的右键功能（系统与该文件类型关联的软件）'
        }
      >
        <ShellVerbsMenu node={node} onClose={onClose} notify={notify} />
      </ContextSubmenu>

      <button
        type="button"
        className="context-item"
        onClick={() => {
          reveal()
          onClose()
        }}
      >
        <FolderOpen size={13.5} /> 在文件夹中显示
      </button>

      <ContextSubmenu label="复制" Icon={Copy} hint="复制文件名或完整路径">
        <button
          type="button"
          className="context-item"
          onClick={() => {
            copyName()
            onClose()
          }}
        >
          <Copy size={13.5} /> 复制文件名
        </button>
        <button
          type="button"
          className="context-item"
          onClick={() => {
            copyPath()
            onClose()
          }}
        >
          <Copy size={13.5} /> 复制路径
        </button>
      </ContextSubmenu>

      <div className="context-sep" />

      <button
        type="button"
        className="context-item"
        title="书签显示在底部栏和「书签」页签：单击跳转定位，双击直接打开"
        onClick={toggleBookmark}
      >
        <Bookmark size={13.5} /> {bookmarked ? '移除书签' : '添加书签'}
      </button>
      <button type="button" className="context-item" onClick={() => requestDialog('rename')}>
        <Pencil size={13.5} /> 重命名
      </button>

      <ContextSubmenu
        label="更多操作"
        Icon={MoreHorizontal}
        hint="创建副本、压缩、引用、打包交付与移动"
      >
        <button
          type="button"
          className="context-item"
          title="在当前文件夹创建副本 (Ctrl+D)"
          onClick={() => {
            onClose()
            void duplicateNode(node)
          }}
        >
          <Copy size={13.5} /> 创建副本
        </button>
        <button
          type="button"
          className="context-item"
          title="使用图络内置 ZIP 压缩（archiver，最高压缩级别 level 9），不调用 Windows 系统压缩对话框"
          onClick={() => {
            onClose()
            onRequestCompress([node])
          }}
        >
          <Archive size={13.5} /> 压缩为 ZIP
        </button>
        {!node.isDirectory ? (
          <button type="button" className="context-item" onClick={() => requestDialog('reference')}>
            <Link2 size={13.5} /> 引用到…
          </button>
        ) : null}
        <button type="button" className="context-item" onClick={() => requestDialog('deliver')}>
          <Archive size={13.5} /> 打包交付…
        </button>
        <button type="button" className="context-item" onClick={() => requestDialog('move')}>
          <MoveRight size={13.5} /> 移动到…
        </button>
      </ContextSubmenu>

      {node.isDirectory ? (
        <ContextSubmenu label="文件夹" Icon={FolderOpen} hint="子图、相册、子文件夹与终端">
          <button type="button" className="context-item" onClick={enterFolder}>
            <Focus size={13.5} /> 进入文件夹子图
          </button>
          <button type="button" className="context-item" onClick={() => requestDialog('album')}>
            <Images size={13.5} /> 打开相册
          </button>
          <button type="button" className="context-item" onClick={() => requestDialog('new-folder')}>
            <FolderPlus size={13.5} /> 新建子文件夹
          </button>
          <button
            type="button"
            className="context-item"
            onClick={() => {
              openTerminal()
              onClose()
            }}
          >
            <Terminal size={13.5} /> 在终端中打开
          </button>
        </ContextSubmenu>
      ) : null}

      <ContextSubmenu label="标记与颜色" Icon={StickyNote} hint="备注、定稿版本与节点颜色">
        <button type="button" className="context-item" onClick={() => requestDialog('note')}>
          <StickyNote size={13.5} /> {meta?.note ? '编辑备注' : '添加备注'}
        </button>
        {versions.length >= 2 ? (
          <button
            type="button"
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
        <div className="context-hint">节点颜色</div>
        <div className="submenu-color-row">
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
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
            type="button"
            className="context-item ml-1"
            style={{ width: 'auto', padding: '4px 6px' }}
            onClick={() => {
              setNodeMeta(node, { color: undefined })
              onClose()
            }}
          >
            清除
          </button>
        </div>
      </ContextSubmenu>

      <div className="context-sep" />
      <button
        type="button"
        className="context-item"
        onClick={() => {
          onOpenInfo?.(node)
          onClose()
        }}
      >
        <Info size={13.5} /> 属性…
      </button>
      <button type="button" className="context-item danger" onClick={() => requestDialog('delete')}>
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
      <ContextSubmenu
        label="Windows 系统菜单"
        Icon={AppWindow}
        hint="Windows 资源管理器为此文件注册的右键功能"
      >
        <ShellVerbsMenu node={current} onClose={onClose} notify={notify} />
      </ContextSubmenu>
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
