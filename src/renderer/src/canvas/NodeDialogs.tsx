import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { useAppStore } from '../store'
import { errorText, shortenPath } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { ConfirmDialog, Modal, MoveDialog, PromptDialog } from '../components/Dialog'

export type NodeDialogType =
  | 'rename'
  | 'new-folder'
  | 'note'
  | 'delete'
  | 'move'
  | 'reference'
  | 'deliver'
  | 'album'

export interface NodeDialogState {
  type: NodeDialogType
  node: FileNode
}

export function NodeDialogs({
  dialog,
  onClose
}: {
  dialog: NodeDialogState | null
  onClose: () => void
}): React.JSX.Element {
  const projectData = useAppStore((s) => s.projectData)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const renameNodeTo = useAppStore((s) => s.renameNodeTo)
  const createFolderAt = useAppStore((s) => s.createFolderAt)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const trashNode = useAppStore((s) => s.trashNode)
  const moveNodeTo = useAppStore((s) => s.moveNodeTo)
  const addReference = useAppStore((s) => s.addReference)
  const previewFile = useAppStore((s) => s.previewFile)
  const notify = useAppStore((s) => s.notify)

  const [deliveryName, setDeliveryName] = useState('')
  const [cleanNames, setCleanNames] = useState(true)
  const [albumLoading, setAlbumLoading] = useState(false)
  const [albumImages, setAlbumImages] = useState<FileNode[]>([])

  const node = dialog?.node ?? null
  const meta = node && projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const albumKey = dialog?.type === 'album' ? dialog.node.path : null

  useEffect(() => {
    if (!dialog) return
    if (dialog.type === 'deliver') {
      setDeliveryName(`${dialog.node.name}-交付`)
      setCleanNames(true)
    }
  }, [dialog])

  useEffect(() => {
    if (albumKey === null || !node) return
    let cancelled = false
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
        if (!cancelled) setAlbumImages(list.filter((item) => item.kind === 'image'))
      } catch (error) {
        if (!cancelled) notify('error', `读取相册失败：${errorText(error)}`)
      } finally {
        if (!cancelled) setAlbumLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [albumKey, node, currentProjectId, childrenByDir, notify])

  const runDelivery = (): void => {
    if (!currentProjectId || !node) return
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

  return (
    <>
      <PromptDialog
        open={dialog?.type === 'rename'}
        title="重命名"
        label="新的名称"
        defaultValue={node?.name ?? ''}
        confirmText="重命名"
        onClose={onClose}
        onConfirm={(value) => {
          if (node) void renameNodeTo(node, value)
        }}
      />

      <PromptDialog
        open={dialog?.type === 'new-folder'}
        title="新建文件夹"
        label={`在「${node?.name ?? '文件夹'}」里创建`}
        defaultValue="新建文件夹"
        confirmText="创建"
        onClose={onClose}
        onConfirm={(value) => {
          if (node) void createFolderAt(node.path, value)
        }}
      />

      <PromptDialog
        open={dialog?.type === 'note'}
        title={meta?.note ? '编辑备注' : '添加备注'}
        label="只保存在图络里，不会改动文件名"
        defaultValue={meta?.note ?? ''}
        placeholder="写点关于这个文件/文件夹的说明…"
        confirmText="保存"
        multiline
        onClose={onClose}
        onConfirm={(value) => {
          if (node) setNodeMeta(node, { note: value })
        }}
      />

      <ConfirmDialog
        open={dialog?.type === 'delete'}
        title="删除到图络回收站"
        message={`确定把「${node?.name ?? ''}」移到图络回收站吗？${
          node?.isDirectory ? '文件夹里的内容也会一起进回收站。' : ''
        }`}
        confirmText="删除"
        danger
        onClose={onClose}
        onConfirm={() => {
          if (node) void trashNode(node)
        }}
      />

      <MoveDialog
        open={dialog?.type === 'move'}
        nodes={node ? [node] : []}
        onClose={onClose}
        onMove={(dest) => {
          if (node) void moveNodeTo(node, dest)
        }}
      />

      <MoveDialog
        open={dialog?.type === 'reference'}
        nodes={node ? [node] : []}
        title={node ? `引用「${node.name}」到文件夹` : undefined}
        confirmText="引用到此处"
        onClose={onClose}
        onMove={(dest) => {
          if (node) addReference(node, dest)
        }}
      />

      <Modal
        open={dialog?.type === 'album'}
        title={`相册 · ${node?.name ?? ''}`}
        width={780}
        onClose={onClose}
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

      <Modal
        open={dialog?.type === 'deliver'}
        title="打包交付"
        onClose={onClose}
        footer={
          <>
            <button className="btn" onClick={onClose}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                runDelivery()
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
            会打包「{node?.name ?? ''}」下的全部文件，自动附带「交付清单.txt」，并在项目里留下交付记录。
          </div>
        </div>
      </Modal>
    </>
  )
}
