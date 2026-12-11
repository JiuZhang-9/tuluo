import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { LibraryItem, LibraryType, NodeKind } from '@shared/types'
import { ConfirmDialog, Modal } from '../components/Dialog'
import { KindIcon } from '../lib/fileIcons'
import { errorText, formatDate, shortenPath } from '../lib/format'
import { useLibraryStore } from '../stores/library'
import { useAppStore } from '../store'

const TYPE_LABEL: Record<LibraryType, string> = {
  standard: '规范标准',
  template: '报告模板',
  data: '收集数据',
  image: '影像资料',
  case: '地点与案例',
  other: '其他'
}

const TYPE_COLOR: Record<LibraryType, string> = {
  standard: '#6ea8fe',
  template: '#f0b86e',
  data: '#3ddc97',
  image: '#ff7b8a',
  case: '#c792ea',
  other: '#8a91a3'
}

function kindForPath(filePath: string | undefined): NodeKind {
  if (!filePath) return 'text'
  const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
  if (/^(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/.test(ext)) return 'image'
  if (/^(mp4|mov|mkv|avi|webm|m4v|wmv)$/.test(ext)) return 'video'
  if (/^(mp3|wav|flac|aac|m4a|ogg)$/.test(ext)) return 'audio'
  if (ext === 'pdf') return 'pdf'
  if (/^(docx?|rtf|odt)$/.test(ext)) return 'word'
  if (/^(xlsx?|csv|ods)$/.test(ext)) return 'excel'
  if (/^(pptx?|odp)$/.test(ext)) return 'ppt'
  if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return 'archive'
  if (/^(dwg|dxf|dwf)$/.test(ext)) return 'cad'
  if (/^(txt|md|markdown|log)$/.test(ext)) return 'text'
  return 'other'
}

function ItemEditor({
  open,
  item,
  onClose,
  onSave
}: {
  open: boolean
  item: LibraryItem | null
  onClose: () => void
  onSave: (patch: Partial<LibraryItem>) => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [type, setType] = useState<LibraryType>('other')
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState('')
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (!open) return
    setName(item?.name ?? '')
    setType(item?.type ?? 'other')
    setCategory(item?.category ?? '')
    setTags(item?.tags.join('、') ?? '')
    setDescription(item?.description ?? '')
  }, [open, item])

  return (
    <Modal
      open={open}
      title={item ? '编辑资料' : '添加资料'}
      onClose={onClose}
      width={520}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            disabled={!name.trim()}
            onClick={() => {
              onSave({
                id: item?.id,
                name: name.trim(),
                type,
                category: category.trim() || undefined,
                tags: tags
                  .split(/[,，、\s]+/)
                  .map((tag) => tag.trim())
                  .filter(Boolean),
                description: description.trim() || undefined
              })
              onClose()
            }}
          >
            保存
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <div className="mb-1.5 text-[11px] text-muted">资料名称</div>
          <input
            className="input w-full"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">类型</div>
            <select
              className="input w-full"
              value={type}
              onChange={(event) => setType(event.target.value as LibraryType)}
            >
              {(Object.keys(TYPE_LABEL) as LibraryType[]).map((key) => (
                <option key={key} value={key}>
                  {TYPE_LABEL[key]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">分类</div>
            <input
              className="input w-full"
              value={category}
              placeholder="例如：市政 / 规划"
              onChange={(event) => setCategory(event.target.value)}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">标签（逗号分隔）</div>
          <input
            className="input w-full"
            value={tags}
            placeholder="滨水、公园、2026"
            onChange={(event) => setTags(event.target.value)}
          />
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">说明</div>
          <textarea
            className="input h-24 w-full resize-none py-2"
            value={description}
            placeholder="这份资料能用在哪些项目、注意事项…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        {item?.filePath ? (
          <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-[10.5px] text-dim">
            文件：{shortenPath(item.filePath, 70)}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

export function LibraryPage(): React.JSX.Element {
  const items = useLibraryStore((s) => s.items)
  const loaded = useLibraryStore((s) => s.loaded)
  const loading = useLibraryStore((s) => s.loading)
  const query = useLibraryStore((s) => s.query)
  const type = useLibraryStore((s) => s.type)
  const load = useLibraryStore((s) => s.load)
  const addFiles = useLibraryStore((s) => s.addFiles)
  const saveItem = useLibraryStore((s) => s.saveItem)
  const removeItem = useLibraryStore((s) => s.removeItem)
  const setQuery = useLibraryStore((s) => s.setQuery)
  const setType = useLibraryStore((s) => s.setType)
  const notify = useAppStore((s) => s.notify)

  const [editing, setEditing] = useState<LibraryItem | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [deleting, setDeleting] = useState<LibraryItem | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((item) => {
      if (type !== 'all' && item.type !== type) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description ?? '').toLowerCase().includes(q) ||
        (item.category ?? '').toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      )
    })
  }, [items, query, type])

  const add = (copy = false): void => {
    void (async () => {
      try {
        const count = await addFiles(copy)
        if (count > 0) notify('success', `已添加 ${count} 份资料`)
      } catch (error) {
        notify('error', `添加资料失败：${errorText(error)}`)
      }
    })()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <div>
          <div className="text-[13px] font-semibold text-text">资料库</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            共 {items.length} 份资料 · 文件仍保留在原位置
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
            <input
              className="input w-[240px] pl-8"
              value={query}
              placeholder="搜索资料名称、标签、说明…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={14} />
            添加资料
          </button>
        </div>
      </div>

      <div className="flex flex-none items-center gap-1.5 border-b border-white/[0.06] px-4 py-2">
        <button
          className={`badge ${type === 'all' ? 'border-accent/30 bg-accent/10 text-accent' : ''}`}
          onClick={() => setType('all')}
        >
          全部
        </button>
        {(Object.keys(TYPE_LABEL) as LibraryType[]).map((key) => (
          <button
            key={key}
            className={`badge ${type === key ? 'border-white/20 bg-white/8 text-text' : ''}`}
            onClick={() => setType(key)}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLOR[key] }} />
            {TYPE_LABEL[key]}
          </button>
        ))}
        <span className="ml-auto text-[10px] text-dim">{loading ? '读取中…' : `显示 ${filtered.length} 份`}</span>
      </div>

      <div className="panel-scroll">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <FolderPlus size={28} className="text-dim" />
            <div className="mt-3 text-[13px] text-text">{items.length === 0 ? '资料库还是空的' : '没有匹配的资料'}</div>
            <div className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-muted">
              把规范、模板、影像和案例添加进来，图络只记录文件和元数据，不会复制或移动原文件。
            </div>
            {items.length === 0 ? (
              <button className="btn btn-primary mt-5" onClick={() => setAddOpen(true)}>
                <Plus size={14} />
                选择资料文件
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => {
              const kind = kindForPath(item.filePath)
              const color = TYPE_COLOR[item.type]
              return (
                <div
                  key={item.id}
                  className="group cursor-pointer overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025] transition-colors hover:border-white/15 hover:bg-white/[0.04]"
                  onClick={() => {
                    setEditing(item)
                    setEditorOpen(true)
                  }}
                >
                  <div className="relative h-[104px] overflow-hidden bg-black/20">
                    {kind === 'image' && item.filePath ? (
                      <img
                        src={window.tuluo.fileUrl(item.filePath)}
                        alt={item.name}
                        className="h-full w-full object-cover opacity-90"
                        loading="lazy"
                        draggable={false}
                      />
                    ) : (
                      <div className="grid h-full place-items-center">
                        <KindIcon kind={kind} size={30} />
                      </div>
                    )}
                    <span
                      className="badge absolute left-2 top-2 border-black/20 bg-black/55 backdrop-blur"
                      style={{ color }}
                    >
                      {TYPE_LABEL[item.type]}
                    </span>
                    {item.missing ? (
                      <span className="badge absolute right-2 top-2 border-rose/30 bg-black/60 text-rose backdrop-blur">
                        文件丢失
                      </span>
                    ) : null}
                  </div>
                  <div className="p-3">
                    <div className="truncate text-[12px] font-medium text-text">{item.name}</div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-dim">
                      {item.category ? <span className="truncate">{item.category}</span> : null}
                      <span className="ml-auto flex-none">{formatDate(item.updatedAt)}</span>
                    </div>
                    {item.tags.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {item.tags.slice(0, 4).map((tag) => (
                          <span key={tag} className="badge h-[18px] px-1.5 text-[9px]">
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        className="icon-btn h-6 w-6"
                        title="编辑"
                        onClick={(event) => {
                          event.stopPropagation()
                          setEditing(item)
                          setEditorOpen(true)
                        }}
                      >
                        <Pencil size={11.5} />
                      </button>
                      {item.filePath && !item.missing ? (
                        <button
                          className="icon-btn h-6 w-6"
                          title="打开文件"
                          onClick={(event) => {
                            event.stopPropagation()
                            void window.tuluo.openFile(item.filePath!).catch((error: unknown) => {
                              notify('error', errorText(error))
                            })
                          }}
                        >
                          <ExternalLink size={11.5} />
                        </button>
                      ) : null}
                      <button
                        className="icon-btn ml-auto h-6 w-6 text-rose/80"
                        title="移除资料"
                        onClick={(event) => {
                          event.stopPropagation()
                          setDeleting(item)
                        }}
                      >
                        <Trash2 size={11.5} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        title="添加资料"
        onClose={() => setAddOpen(false)}
        footer={
          <button className="btn" onClick={() => setAddOpen(false)}>
            取消
          </button>
        }
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <button
            className="rounded-xl border border-white/8 bg-white/[0.02] p-4 text-left hover:border-white/16"
            onClick={() => {
              setAddOpen(false)
              add(false)
            }}
          >
            <div className="text-[12px] font-medium text-text">引用原文件</div>
            <div className="mt-1 text-[10.5px] leading-relaxed text-dim">
              不复制文件，资料库只记录路径；原文件移动/删除后需要重新关联。
            </div>
          </button>
          <button
            className="rounded-xl border border-accent/20 bg-accent/[0.05] p-4 text-left hover:border-accent/40"
            onClick={() => {
              setAddOpen(false)
              add(true)
            }}
          >
            <div className="text-[12px] font-medium text-accent">复制进资料库</div>
            <div className="mt-1 text-[10.5px] leading-relaxed text-muted">
              复制一份到图络数据目录，原文件变动不影响资料库；适合规范、模板长期保存。
            </div>
          </button>
        </div>
      </Modal>

      <ItemEditor
        open={editorOpen}
        item={editing}
        onClose={() => setEditorOpen(false)}
        onSave={(patch) => {
          void (async () => {
            const saved = await saveItem(patch)
            if (saved) notify('success', '资料已保存')
            else notify('error', '保存失败')
          })()
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="移除资料"
        message={`确定从资料库移除「${deleting?.name ?? ''}」吗？原文件不会被删除。`}
        confirmText="移除"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            void removeItem(deleting.id).then(() => notify('success', '已从资料库移除，原文件未删除'))
          }
          setDeleting(null)
        }}
      />
    </div>
  )
}
