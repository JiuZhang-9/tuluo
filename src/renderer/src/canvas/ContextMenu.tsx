import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArrowUpRight,
  Copy,
  FileSearch,
  Focus,
  FolderOpen,
  FolderPlus,
  Link2,
  Images,
  Loader2,
  MoveRight,
  Pencil,
  StickyNote,
  Trash2
} from 'lucide-react'
import type { FileNode } from '@shared/types'
import { errorText, shortenPath } from '../lib/format'
import { versionGroupMembers } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { ConfirmDialog, Modal, MoveDialog, PromptDialog } from '../components/Dialog'

const COLORS = ['#3ddc97', '#6ea8fe', '#f0b86e', '#c792ea', '#ff7b8a', '#5ee0d8']

export function CanvasContextMenu({
  node,
  x,
  y,
  selectionCount = 0,
  onClose
}: {
  node: FileNode
  x: number
  y: number
  selectionCount?: number
  onClose: () => void
}): React.JSX.Element {
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const projectData = useAppStore((s) => s.projectData)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const previewFile = useAppStore((s) => s.previewFile)
  const renameNodeTo = useAppStore((s) => s.renameNodeTo)
  const createFolderAt = useAppStore((s) => s.createFolderAt)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const addReference = useAppStore((s) => s.addReference)
  const setFocusDir = useAppStore((s) => s.setFocusDir)
  const expandDirectory = useAppStore((s) => s.expandDirectory)
  const trashNode = useAppStore((s) => s.trashNode)
  const notify = useAppStore((s) => s.notify)

  const meta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const siblings = childrenByDir[node.parentPath] ?? []
  const versions = versionGroupMembers(node, siblings)

  const [prompt, setPrompt] = useState<'rename' | 'folder' | 'note' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [moving, setMoving] = useState(false)
  const [referencing, setReferencing] = useState(false)
  const [delivering, setDelivering] = useState(false)
  const [deliveryName, setDeliveryName] = useState('')
  const [albumOpen, setAlbumOpen] = useState(false)
  const [albumLoading, setAlbumLoading] = useState(false)
  const [albumImages, setAlbumImages] = useState<FileNode[]>([])
  const [cleanNames, setCleanNames] = useState(true)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (event: MouseEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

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

  const openAlbum = (): void => {
    setAlbumOpen(true)
    setAlbumLoading(true)
    setAlbumImages([])
    void (async () => {
      try {
        if (!currentProjectId) return
        let list = childrenByDir[node.path]
        if (!list) {
          const result = await window.tuluo.scan(currentProjectId, node.path)
          list = result.children
        }
        setAlbumImages(list.filter((item) => item.kind === 'image'))
      } catch (error) {
        notify('error', `读取相册失败：${errorText(error)}`)
      } finally {
        setAlbumLoading(false)
      }
    })()
  }

  const startDelivery = (): void => {
    setDeliveryName(`${node.name}-交付`)
    setDelivering(true)
  }

  const runDelivery = (): void => {
    if (!currentProjectId) return
    void (async () => {
      try {
        const record = await window.tuluo.createDelivery(currentProjectId, [node.path], {
          name: deliveryName.trim() || undefined,
          cleanNames
        })
        if (record) {
          notify('success', `交付包已生成：${shortenPath(record.outputPath, 48)}`)
        }
      } catch (error) {
        notify('error', `打包失败：${errorText(error)}`)
      }
    })()
  }

  const left = Math.min(x, window.innerWidth - 232)
  const top = Math.min(y, window.innerHeight - 420)

  return (
    <>
      <div
        ref={menuRef}
        className="context-menu"
        style={{ left, top }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="context-title" title={node.path}>
          {node.name}
        </div>
        {selectionCount > 1 ? (
          <div className="px-2.5 pb-1 text-[9.5px] leading-relaxed text-dim">
            当前多选了 {selectionCount} 项；这里只操作此节点，批量操作请用底部工具栏。
          </div>
        ) : null}

        {!node.isDirectory ? (
          <button className="context-item" onClick={() => { previewFile(node); onClose() }}>
            <FileSearch size={13.5} /> 预览
          </button>
        ) : null}
        <button className="context-item" onClick={() => { openWithSystem(); onClose() }}>
          <ArrowUpRight size={13.5} /> {node.isDirectory ? '在资源管理器中打开' : '用系统应用打开'}
        </button>
        <button className="context-item" onClick={() => { reveal(); onClose() }}>
          <FolderOpen size={13.5} /> 在文件夹中显示
        </button>
        <button className="context-item" onClick={() => { copyName(); onClose() }}>
          <Copy size={13.5} /> 复制文件名
        </button>
        <button className="context-item" onClick={() => { copyPath(); onClose() }}>
          <Copy size={13.5} /> 复制路径
        </button>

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
              <Focus size={13.5} /> 聚焦此文件夹
            </button>
            <button className="context-item" onClick={openAlbum}>
              <Images size={13.5} /> 打开相册
            </button>
            <button className="context-item" onClick={() => setPrompt('folder')}>
              <FolderPlus size={13.5} /> 新建子文件夹
            </button>
          </>
        ) : (
          <button className="context-item" onClick={() => setReferencing(true)}>
            <Link2 size={13.5} /> 引用到…
          </button>
        )}
        <button className="context-item" onClick={() => setPrompt('rename')}>
          <Pencil size={13.5} /> 重命名
        </button>
        <button className="context-item" onClick={() => setMoving(true)}>
          <MoveRight size={13.5} /> 移动到…
        </button>
        <button className="context-item" onClick={startDelivery}>
          <Archive size={13.5} /> 打包交付…
        </button>
        <button className="context-item" onClick={() => setPrompt('note')}>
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
              style={{ background: color, boxShadow: meta?.color === color ? `0 0 0 2px ${color}55` : undefined }}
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
        <button
          className="context-item danger"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 size={13.5} /> 删除到图络回收站
        </button>
      </div>

      <PromptDialog
        open={prompt === 'rename'}
        title="重命名"
        label="新的名称"
        defaultValue={node.name}
        confirmText="重命名"
        onClose={() => setPrompt(null)}
        onConfirm={(value) => {
          void renameNodeTo(node, value)
        }}
      />

      <PromptDialog
        open={prompt === 'folder'}
        title="新建文件夹"
        label={`在「${node.name}」里创建`}
        defaultValue="新建文件夹"
        confirmText="创建"
        onClose={() => setPrompt(null)}
        onConfirm={(value) => {
          void createFolderAt(node.path, value)
        }}
      />

      <PromptDialog
        open={prompt === 'note'}
        title={meta?.note ? '编辑备注' : '添加备注'}
        label="只保存在图络里，不会改动文件名"
        defaultValue={meta?.note ?? ''}
        placeholder="写点关于这个文件/文件夹的说明…"
        confirmText="保存"
        multiline
        onClose={() => setPrompt(null)}
        onConfirm={(value) => {
          setNodeMeta(node, { note: value })
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="删除到图络回收站"
        message={`确定把「${node.name}」移到图络回收站吗？${
          node.isDirectory ? '文件夹里的内容也会一起进回收站。' : ''
        }`}
        confirmText="删除"
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          void trashNode(node)
          onClose()
        }}
      />

      <Modal
        open={albumOpen}
        title={`相册 · ${node.name}`}
        width={780}
        onClose={() => setAlbumOpen(false)}
      >
        {albumLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
            <Loader2 size={15} className="animate-spin" />
            正在读取照片…
          </div>
        ) : albumImages.length === 0 ? (
          <div className="py-12 text-center text-[11.5px] text-dim">这个文件夹里没有图片</div>
        ) : (
          <div className="grid max-h-[62vh] grid-cols-3 gap-2 overflow-auto md:grid-cols-4">
            {albumImages.slice(0, 300).map((image) => (
              <button
                key={image.path}
                className="group relative aspect-square overflow-hidden rounded-lg border border-white/8 bg-black/20"
                title={image.name}
                onClick={() => {
                  previewFile(image)
                  setAlbumOpen(false)
                  onClose()
                }}
              >
                <img
                  src={window.tuluo.fileUrl(image.path)}
                  alt={image.name}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  loading="lazy"
                  draggable={false}
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-1 text-left text-[9px] text-white/80 backdrop-blur">
                  {image.name}
                </span>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <MoveDialog
        open={moving}
        nodes={[node]}
        onClose={() => setMoving(false)}
        onMove={(dest) => {
          void moveNodeTo(node, dest)
        }}
      />

      <MoveDialog
        open={referencing}
        nodes={[node]}
        title={`引用「${node.name}」到文件夹`}
        confirmText="引用到此处"
        onClose={() => setReferencing(false)}
        onMove={(dest) => {
          addReference(node, dest)
        }}
      />

      <Modal
        open={delivering}
        title="打包交付"
        onClose={() => setDelivering(false)}
        footer={
          <>
            <button className="btn" onClick={() => setDelivering(false)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                runDelivery()
                setDelivering(false)
                onClose()
              }}
            >
              选择位置并打包
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">交付包名称</div>
            <input
              className="input w-full"
              value={deliveryName}
              onChange={(event) => setDeliveryName(event.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-[11.5px] text-muted">
            <input
              type="checkbox"
              checked={cleanNames}
              onChange={(event) => setCleanNames(event.target.checked)}
            />
            自动去掉文件名里的「副本 / 复制 / final」等修改痕迹
          </label>
          <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-dim">
            会打包「{node.name}」下的全部文件，自动附带「交付清单.txt」，并在项目里留下交付记录。
          </div>
        </div>
      </Modal>
    </>
  )
}
