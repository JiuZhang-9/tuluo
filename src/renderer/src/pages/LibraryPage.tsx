import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, FolderPlus, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { LibraryItem, LibraryType, NodeKind } from '@shared/types'
import { ConfirmDialog, Modal } from '../components/Dialog'
import { SkeletonRows } from '../components/Skeleton'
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
  standard: 'var(--accent)',
  template: 'var(--warning)',
  data: 'var(--success)',
  image: 'var(--danger)',
  case: 'var(--accent-2)',
  other: 'var(--text-muted)'
}

function kindForPath(filePath: string | undefined): NodeKind {
  if (!filePath) return 'text'
  const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
  if (/^(png|jpe?g|gif|webp|bmp|svg|heic|tiff?|psd|psb)$/.test(ext)) return 'image'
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
  onSave: (patch: Partial<LibraryItem>) => Promise<boolean>
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [type, setType] = useState<LibraryType>('other')
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<NonNullable<LibraryItem['status']>>('active')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(item?.name ?? '')
    setType(item?.type ?? 'other')
    setCategory(item?.category ?? '')
    setTags(item?.tags.join('、') ?? '')
    setDescription(item?.description ?? '')
    setStatus(item?.status ?? 'active')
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
            disabled={!name.trim() || saving}
            onClick={() => {
              if (saving) return
              setSaving(true)
              void onSave({
                id: item?.id,
                name: name.trim(),
                type,
                category: category.trim() || undefined,
                tags: tags
                  .split(/[,，、\s]+/)
                  .map((tag) => tag.trim())
                  .filter(Boolean),
                description: description.trim() || undefined,
                status
              }).then((ok) => {
                setSaving(false)
                if (ok) onClose()
              })
            }}
          >
            {saving ? '保存中…' : '保存'}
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
          <div className="mb-1.5 text-[11px] text-muted">资料状态</div>
          <div className="flex gap-1.5">
            {(
              [
                ['active', '在用'],
                ['replaced', '被替代'],
                ['stopped', '已停止']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`badge ${status === key ? 'border-white/20 bg-white/8 text-text' : ''}`}
                onClick={() => setStatus(key)}
              >
                {label}
              </button>
            ))}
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
  const [adding, setAdding] = useState(false)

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
    if (adding) return
    setAdding(true)
    void (async () => {
      try {
        const count = await addFiles(copy)
        if (count > 0) notify('success', `已添加 ${count} 份资料`)
      } catch (error) {
        notify('error', `添加资料失败：${errorText(error)}`)
      } finally {
        setAdding(false)
      }
    })()
  }

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: items.length }
    for (const item of items) result[item.type] = (result[item.type] ?? 0) + 1
    return result
  }, [items])

  const STATUS_LABEL: Record<NonNullable<LibraryItem['status']>, { label: string; color: string }> = {
    active: { label: '在用', color: 'var(--success)' },
    replaced: { label: '被替代', color: 'var(--warning)' },
    stopped: { label: '已停止', color: 'var(--danger)' }
  }

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[206px] flex-none flex-col border-r border-white/[0.06] bg-white/[0.012]">
        <div className="px-3 py-4">
          <div className="text-[12px] font-semibold text-text">资料库</div>
          <div className="mt-1 text-[10px] text-dim">共 {loaded ? items.length : '…'} 份资料</div>
        </div>
        <div className="flex flex-col gap-0.5 px-2">
          <button
            className={`flex h-8 items-center justify-between rounded-lg px-2.5 text-[11px] ${
              type === 'all' ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/5'
            }`}
            onClick={() => setType('all')}
          >
            <span>全部资料</span>
            <span className="text-[9.5px] text-dim">{counts.all ?? 0}</span>
          </button>
          <div className="mt-3 px-2 text-[9px] uppercase tracking-wider text-dim">类型</div>
          {(Object.keys(TYPE_LABEL) as LibraryType[]).map((key) => (
            <button
              key={key}
              className={`flex h-8 items-center gap-2 rounded-lg px-2.5 text-[11px] ${
                type === key ? 'bg-white/[0.06] text-text' : 'text-muted hover:bg-white/5'
              }`}
              onClick={() => setType(key)}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLOR[key] }} />
              <span className="flex-1 text-left">{TYPE_LABEL[key]}</span>
              <span className="text-[9.5px] text-dim">{counts[key] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="mt-auto p-3">
          <button className="btn w-full" disabled={adding} onClick={() => setAddOpen(true)}>
            {adding ? <Loader2 size={13.5} className="animate-spin" /> : <Plus size={13.5} />}
            {adding ? '导入中…' : '导入资料'}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="panel-header">
          <div>
            <div className="text-[13px] font-semibold text-text">
              {type === 'all' ? '全部资料' : TYPE_LABEL[type]}
            </div>
            <div className="mt-0.5 text-[10.5px] text-dim">
              {loaded ? filtered.length : '…'} 份 · 文件仍保留在原位置或图络资料目录
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
              <input
                className="input w-[260px] pl-8"
                value={query}
                placeholder="搜索名称、编号、标签、字段…"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <button className="btn btn-primary" disabled={adding} onClick={() => setAddOpen(true)}>
              {adding ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              导入资料
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {!loaded || (loading && items.length === 0) ? (
            <SkeletonRows count={5} />
          ) : filtered.length === 0 ? (
            <div className="empty-state h-full">
              <FolderPlus size={28} className="text-dim" />
              <div className="mt-3 text-[13px] text-text">
                {items.length === 0 ? '资料库还是空的' : '没有匹配的资料'}
              </div>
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
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-panel/95">
                <tr className="text-[10px] text-dim">
                  {['资料', '类型 / 分类', '状态', '更新时间', ''].map((label) => (
                    <th key={label} className="border-b border-white/[0.06] px-4 py-2.5 font-normal">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const kind = kindForPath(item.filePath)
                  const status = STATUS_LABEL[item.status ?? 'active']
                  return (
                    <tr
                      key={item.id}
                      tabIndex={0}
                      className="group cursor-pointer border-b border-white/[0.045] outline-none transition-colors hover:bg-white/[0.025] focus-visible:bg-white/[0.04]"
                      onClick={() => {
                        setEditing(item)
                        setEditorOpen(true)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setEditing(item)
                          setEditorOpen(true)
                        }
                      }}
                    >
                      <td className="max-w-[440px] px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="grid h-8 w-8 flex-none place-items-center rounded-lg border border-white/[0.06] bg-white/[0.025]"
                            style={{ color: TYPE_COLOR[item.type] }}
                          >
                            <KindIcon kind={kind} size={15} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[11.5px] text-text">{item.name}</span>
                              {item.missing ? (
                                <span className="badge border-rose/25 text-[9px] text-rose">丢失</span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9.5px] text-dim">
                              {item.tags.slice(0, 4).map((tag) => (
                                <span key={tag} className="badge h-[16px] px-1.5 text-[8.5px]">
                                  {tag}
                                </span>
                              ))}
                              {item.description ? (
                                <span className="truncate">{item.description.slice(0, 40)}</span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[10.5px] text-muted">
                        <div>{TYPE_LABEL[item.type]}</div>
                        <div className="mt-0.5 text-[9.5px] text-dim">{item.category || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className="badge text-[9.5px]"
                          style={{ color: status.color, borderColor: `${status.color}44` }}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[10px] text-dim">{formatDate(item.updatedAt)}</td>
                      <td className="w-[100px] px-2 py-2.5">
                        <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          <button
                            className="icon-btn h-7 w-7"
                            title="编辑"
                            onClick={(event) => {
                              event.stopPropagation()
                              setEditing(item)
                              setEditorOpen(true)
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          {item.filePath && !item.missing ? (
                            <button
                              className="icon-btn h-7 w-7"
                              title="打开文件"
                              onClick={(event) => {
                                event.stopPropagation()
                                void window.tuluo.openFile(item.filePath!).catch((error: unknown) => {
                                  notify('error', errorText(error))
                                })
                              }}
                            >
                              <ExternalLink size={12} />
                            </button>
                          ) : null}
                          <button
                            className="icon-btn h-7 w-7 text-rose/80"
                            title="移除资料"
                            onClick={(event) => {
                              event.stopPropagation()
                              setDeleting(item)
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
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
        onSave={async (patch) => {
          const saved = await saveItem(patch)
          if (saved) {
            notify('success', '资料已保存')
            return true
          }
          notify('error', '保存失败')
          return false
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
