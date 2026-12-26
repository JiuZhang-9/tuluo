import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Trash2, UserRound, Users } from 'lucide-react'
import type { Contact } from '@shared/types'
import { ConfirmDialog, Modal } from '../components/Dialog'
import { SkeletonRows } from '../components/Skeleton'
import { useContactsStore } from '../stores/contacts'
import { useAppStore } from '../store'
import { errorText } from '../lib/format'

const COLORS = ['var(--accent)', 'var(--success)', 'var(--warning)', 'var(--accent-2)', 'var(--danger)', 'var(--branch-4)', 'var(--branch-5)']

function initials(name: string): string {
  return name.trim().slice(0, 2) || '人'
}

function colorFor(contact: Contact): string {
  if (contact.color) return contact.color
  let hash = 0
  for (const char of contact.name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return COLORS[hash % COLORS.length]
}

function ContactEditor({
  open,
  contact,
  onClose,
  onSaved
}: {
  open: boolean
  contact: Contact | null
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const save = useContactsStore((s) => s.save)
  const notify = useAppStore((s) => s.notify)
  const [form, setForm] = useState({
    name: '',
    title: '',
    unit: '',
    phone: '',
    email: '',
    tags: ''
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      name: contact?.name ?? '',
      title: contact?.title ?? '',
      unit: contact?.unit ?? '',
      phone: contact?.phone ?? '',
      email: contact?.email ?? '',
      tags: contact?.tags.join('、') ?? ''
    })
  }, [open, contact])

  const submit = (): void => {
    if (!form.name.trim() || saving) return
    setSaving(true)
    void (async () => {
      const saved = await save({
        id: contact?.id,
        name: form.name,
        title: form.title,
        unit: form.unit,
        phone: form.phone,
        email: form.email,
        tags: form.tags
          .split(/[、,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
      })
      setSaving(false)
      if (saved) {
        notify('success', contact ? '联系人已更新' : '联系人已添加')
        onSaved()
        onClose()
      } else {
        notify('error', '保存联系人失败')
      }
    })()
  }

  return (
    <Modal
      open={open}
      title={contact ? '编辑联系人' : '新建联系人'}
      width={520}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!form.name.trim() || saving} onClick={submit}>
            保存
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">姓名 *</div>
            <input
              className="input w-full"
              value={form.name}
              autoFocus
              placeholder="例如：顾青格"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">职务 / 角色</div>
            <input
              className="input w-full"
              value={form.title}
              placeholder="例如：项目负责人"
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">单位</div>
          <input
            className="input w-full"
            value={form.unit}
            placeholder="公司 / 部门"
            onChange={(event) => setForm({ ...form, unit: event.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">手机</div>
            <input
              className="input w-full"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">微信 / 邮箱</div>
            <input
              className="input w-full"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">标签（用顿号分隔）</div>
          <input
            className="input w-full"
            value={form.tags}
            placeholder="例如：专家、规划、宁波"
            onChange={(event) => setForm({ ...form, tags: event.target.value })}
          />
        </div>
      </div>
    </Modal>
  )
}

export function ContactsPage(): React.JSX.Element {
  const items = useContactsStore((s) => s.items)
  const loaded = useContactsStore((s) => s.loaded)
  const loading = useContactsStore((s) => s.loading)
  const load = useContactsStore((s) => s.load)
  const remove = useContactsStore((s) => s.remove)
  const notify = useAppStore((s) => s.notify)
  const [query, setQuery] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Contact | null>(null)
  const [deleting, setDeleting] = useState<Contact | null>(null)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.unit ?? '').toLowerCase().includes(q) ||
        (item.title ?? '').toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
    )
  }, [items, query])

  const units = new Set(items.map((item) => item.unit).filter(Boolean)).size

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <div>
          <div className="text-[13px] font-semibold text-text">通讯录</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            共 {loaded ? items.length : '…'} 人 · {loaded ? units : '…'} 个单位 · 可在项目里设置角色
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
            <input
              className="input h-8 w-[240px] pl-8 text-[11.5px]"
              value={query}
              placeholder="姓名、单位、职务、标签"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null)
              setEditorOpen(true)
            }}
          >
            <Plus size={14} />
            新建联系人
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {!loaded || (loading && items.length === 0) ? (
          <SkeletonRows count={5} />
        ) : filtered.length === 0 ? (
          <div className="empty-state h-full">
            <Users size={28} className="text-dim" />
            <div className="mt-3 text-[13px] text-text">
              {query ? '没有匹配的联系人' : '还没有联系人'}
            </div>
            <div className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-muted">
              把业主、专家、设计人和合作单位记在这里，项目里可以直接引用并标注角色。
            </div>
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-panel/95">
              <tr className="text-[10px] text-dim">
                {['姓名', '单位', '手机', '微信 / 邮箱', '标签', ''].map((label) => (
                  <th key={label} className="border-b border-white/[0.06] px-4 py-2.5 font-normal">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((contact) => (
                <tr
                  key={contact.id}
                  tabIndex={0}
                  className="group cursor-pointer border-b border-white/[0.045] outline-none transition-colors hover:bg-white/[0.025] focus-visible:bg-white/[0.04]"
                  onClick={() => {
                    setEditing(contact)
                    setEditorOpen(true)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setEditing(contact)
                      setEditorOpen(true)
                    }
                  }}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="grid h-8 w-8 flex-none place-items-center rounded-full text-[10.5px] font-semibold text-[#10141b]"
                        style={{ background: colorFor(contact) }}
                      >
                        {initials(contact.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] text-text">{contact.name}</div>
                        <div className="truncate text-[9.5px] text-dim">
                          {contact.title || '—'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="max-w-[240px] truncate px-4 py-2.5 text-[10.5px] text-muted">
                    {contact.unit || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-[10.5px] text-muted">{contact.phone || '—'}</td>
                  <td className="max-w-[220px] truncate px-4 py-2.5 text-[10.5px] text-muted">
                    {contact.email || '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {contact.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="badge text-[9px]">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="w-10 px-2 py-2.5">
                    <button
                      className="icon-btn h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                      title="删除"
                      onClick={(event) => {
                        event.stopPropagation()
                        setDeleting(contact)
                      }}
                    >
                      <Trash2 size={12.5} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ContactEditor
        open={editorOpen}
        contact={editing}
        onClose={() => setEditorOpen(false)}
        onSaved={() => undefined}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除联系人"
        message={`确定删除「${deleting?.name ?? ''}」吗？项目里的关联也会失效。`}
        confirmText="删除"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return
          void remove(deleting.id)
            .then(() => notify('success', '联系人已删除'))
            .catch((error: unknown) => notify('error', errorText(error)))
          setDeleting(null)
        }}
      />
    </div>
  )
}
