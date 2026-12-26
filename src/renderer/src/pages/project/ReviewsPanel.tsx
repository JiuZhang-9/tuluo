import { useEffect, useState } from 'react'
import { ClipboardCheck, Plus, Trash2 } from 'lucide-react'
import type { Review, ReviewStatus } from '@shared/types'
import { ConfirmDialog, Modal } from '../../components/Dialog'
import { SkeletonRows } from '../../components/Skeleton'
import { errorText, todayISO } from '../../lib/format'
import { useCommandHandler } from '../../lib/keymap'
import { useAppStore } from '../../store'
import { useContactsStore } from '../../stores/contacts'

const STATUS: Record<ReviewStatus, { label: string; color: string }> = {
  pending: { label: '待审', color: 'var(--warning)' },
  passed: { label: '通过', color: 'var(--success)' },
  rejected: { label: '退回', color: 'var(--danger)' }
}

const RESULTS: Record<NonNullable<Review['result']>, { label: string; color: string }> = {
  pending: { label: '待审', color: 'var(--warning)' },
  passed: { label: '通过', color: 'var(--success)' },
  'passed-with-changes': { label: '修改后通过', color: 'var(--accent)' },
  rejected: { label: '退回', color: 'var(--danger)' }
}

function ReviewEditor({
  open,
  review,
  onClose,
  onSave
}: {
  open: boolean
  review: Review | null
  onClose: () => void
  onSave: (review: Review) => void
}): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [date, setDate] = useState('')
  const [status, setStatus] = useState<ReviewStatus>('pending')
  const [stage, setStage] = useState('')
  const [location, setLocation] = useState('')
  const [result, setResult] = useState<NonNullable<Review['result']>>('pending')
  const [participants, setParticipants] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const contacts = useContactsStore((s) => s.items)
  const contactsLoaded = useContactsStore((s) => s.loaded)
  const loadContacts = useContactsStore((s) => s.load)

  useEffect(() => {
    if (!open) return
    setTitle(review?.title ?? '')
    setReviewer(review?.reviewer ?? '')
    setDate(review?.date ?? todayISO())
    setStatus(review?.status ?? 'pending')
    setStage(review?.stage ?? '')
    setLocation(review?.location ?? '')
    setResult(review?.result ?? (review?.status === 'passed' ? 'passed' : review?.status === 'rejected' ? 'rejected' : 'pending'))
    setParticipants(review?.participants ?? [])
    setNotes(review?.notes ?? '')
    if (!contactsLoaded) void loadContacts()
  }, [open, review, contactsLoaded, loadContacts])

  const submit = (): void => {
    if (!title.trim()) return
    const now = Date.now()
    onSave({
      id: review?.id || crypto.randomUUID(),
      title: title.trim(),
      reviewer: reviewer.trim() || undefined,
      date: date || undefined,
      status,
      stage: stage.trim() || undefined,
      location: location.trim() || undefined,
      result,
      participants,
      notes: notes.trim() || undefined,
      createdAt: review?.createdAt || now,
      updatedAt: now
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      title={review ? '编辑审查记录' : '新建审查记录'}
      onClose={onClose}
      width={500}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!title.trim()} onClick={submit}>
            保存
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <div className="mb-1.5 text-[11px] text-muted">审查事项</div>
          <input
            className="input w-full"
            value={title}
            placeholder="例如：总平面图内部审查"
            onChange={(event) => setTitle(event.target.value)}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">审查人</div>
            <input
              className="input w-full"
              value={reviewer}
              placeholder="姓名"
              onChange={(event) => setReviewer(event.target.value)}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">日期</div>
            <input
              className="input w-full"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">审查阶段</div>
            <input
              className="input w-full"
              value={stage}
              placeholder="例如：方案设计 · 专业内审"
              onChange={(event) => setStage(event.target.value)}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">地点</div>
            <input
              className="input w-full"
              value={location}
              placeholder="例如：宁波 · 项目会议室"
              onChange={(event) => setLocation(event.target.value)}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">审查结论</div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['pending', '待审', 'var(--warning)'],
                ['passed', '通过', 'var(--success)'],
                ['passed-with-changes', '修改后通过', 'var(--accent)'],
                ['rejected', '退回', 'var(--danger)']
              ] as const
            ).map(([key, label, color]) => (
              <button
                key={key}
                className={`badge ${result === key ? 'border-white/20 bg-white/8 text-text' : ''}`}
                onClick={() => {
                  setResult(key)
                  setStatus(key === 'rejected' ? 'rejected' : key === 'pending' ? 'pending' : 'passed')
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">参与人</div>
          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-auto">
            {contacts.length === 0 ? (
              <span className="text-[10.5px] text-dim">通讯录为空，可先在左侧通讯录添加。</span>
            ) : (
              contacts.slice(0, 40).map((contact) => {
                const active = participants.includes(contact.id)
                return (
                  <button
                    key={contact.id}
                    className={`badge ${active ? 'border-blue/30 bg-blue/10 text-blue' : ''}`}
                    onClick={() =>
                      setParticipants((current) =>
                        active
                          ? current.filter((id) => id !== contact.id)
                          : [...current, contact.id]
                      )
                    }
                  >
                    {contact.name}
                  </button>
                )
              })
            )}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">审查意见</div>
          <textarea
            className="input h-24 w-full resize-none py-2"
            value={notes}
            placeholder="修改意见、结论、待补充资料…"
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}

export function ReviewsPanel(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projectData = useAppStore((s) => s.projectData)
  const updateProjectData = useAppStore((s) => s.updateProjectData)
  const notify = useAppStore((s) => s.notify)
  const contacts = useContactsStore((s) => s.items)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Review | null>(null)
  const [deleting, setDeleting] = useState<Review | null>(null)

  useCommandHandler('reviews.new', () => {
    setEditing(null)
    setEditorOpen(true)
  })

  const reviews = projectData?.reviews ?? []
  const counts = {
    pending: reviews.filter((item) => item.status === 'pending').length,
    passed: reviews.filter((item) => item.status === 'passed').length,
    rejected: reviews.filter((item) => item.status === 'rejected').length
  }

  const save = (review: Review): void => {
    updateProjectData((data) => {
      const exists = data.reviews.some((item) => item.id === review.id)
      return {
        ...data,
        reviews: exists
          ? data.reviews.map((item) => (item.id === review.id ? review : item))
          : [...data.reviews, review]
      }
    })
  }

  const exportLedger = (): void => {
    if (!currentProjectId) return
    void (async () => {
      try {
        const filePath = await window.tuluo.exportLedger(currentProjectId)
        if (filePath) notify('success', `台账已导出：${filePath}`)
      } catch (error) {
        notify('error', `导出失败：${errorText(error)}`)
      }
    })()
  }

  if (!projectData) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="panel-header">
          <div>
            <div className="text-[13px] font-semibold text-text">审查</div>
            <div className="mt-0.5 text-[10.5px] text-dim">正在读取项目…</div>
          </div>
        </div>
        <div className="panel-scroll">
          <SkeletonRows count={4} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <div>
          <div className="text-[13px] font-semibold text-text">审查</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            共 {reviews.length} 条 · 待审 {counts.pending} · 通过 {counts.passed} · 退回 {counts.rejected}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn" onClick={exportLedger}>
            导出台账
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null)
              setEditorOpen(true)
            }}
          >
            <Plus size={14} />
            新建审查
          </button>
        </div>
      </div>

      <div className="panel-scroll">
        {reviews.length === 0 ? (
          <div className="empty-state">
            <ClipboardCheck size={28} className="text-dim" />
            <div className="mt-3 text-[13px] text-text">还没有审查记录</div>
            <div className="mt-1.5 max-w-[360px] text-[11.5px] leading-relaxed text-muted">
              把内部审查、甲方意见和修改结论记在这里，导出台账时会自动生成审查表。
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {reviews
              .slice()
              .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
              .map((review) => (
                <div
                  key={review.id}
                  className="group flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 transition-colors hover:border-white/15 hover:bg-white/[0.04]"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setEditing(review)
                      setEditorOpen(true)
                    }
                  }}
                  onClick={() => {
                    setEditing(review)
                    setEditorOpen(true)
                  }}
                >
                  <span
                    className="mt-1.5 h-2 w-2 flex-none rounded-full"
                    style={{
                      background:
                        RESULTS[review.result ?? (review.status === 'passed' ? 'passed' : review.status)]
                          .color
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12.5px] font-medium text-text">{review.title}</span>
                      <span
                        className="badge"
                        style={{
                          color:
                            RESULTS[
                              review.result ?? (review.status === 'passed' ? 'passed' : review.status)
                            ].color
                        }}
                      >
                        {
                          RESULTS[
                            review.result ?? (review.status === 'passed' ? 'passed' : review.status)
                          ].label
                        }
                      </span>
                      {review.stage ? <span className="badge text-[9px]">{review.stage}</span> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-dim">
                      {review.reviewer ? <span>审查人：{review.reviewer}</span> : null}
                      {review.date ? <span>{review.date}</span> : null}
                      {review.location ? <span>{review.location}</span> : null}
                    </div>
                    {review.participants && review.participants.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {review.participants.slice(0, 6).map((id) => {
                          const person = contacts.find((item) => item.id === id)
                          return (
                            <span key={id} className="badge text-[9px]">
                              {person?.name ?? '已删除'}
                            </span>
                          )
                        })}
                      </div>
                    ) : null}
                    {review.notes ? (
                      <div className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                        {review.notes}
                      </div>
                    ) : null}
                  </div>
                  <button
                    className="icon-btn h-6 w-6 flex-none opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                    aria-label={`删除审查记录 ${review.title}`}
                    title="删除审查记录"
                    onClick={(event) => {
                      event.stopPropagation()
                      setDeleting(review)
                    }}
                  >
                    <Trash2 size={12.5} />
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>

      <ReviewEditor
        open={editorOpen}
        review={editing}
        onClose={() => setEditorOpen(false)}
        onSave={save}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除审查记录"
        message={`确定删除「${deleting?.title ?? ''}」吗？`}
        confirmText="删除"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            updateProjectData((data) => ({
              ...data,
              reviews: data.reviews.filter((item) => item.id !== deleting.id)
            }))
            notify('success', '审查记录已删除')
          }
          setDeleting(null)
        }}
      />
    </div>
  )
}
