import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Plus, Trash2, UserRound } from 'lucide-react'
import type { Task, TaskPriority, TaskStatus } from '@shared/types'
import { ConfirmDialog, Modal } from '../../components/Dialog'
import { SkeletonRows } from '../../components/Skeleton'
import { errorText, todayISO } from '../../lib/format'
import { useCommandHandler } from '../../lib/keymap'
import { useAppStore } from '../../store'

const COLUMNS: Array<{ status: TaskStatus; title: string; tone: string }> = [
  { status: 'todo', title: '待办', tone: 'var(--text-muted)' },
  { status: 'doing', title: '进行中', tone: 'var(--accent-2)' },
  { status: 'done', title: '已完成', tone: 'var(--success)' }
]

const PRIORITY_LABEL: Record<TaskPriority, string> = { high: '高', medium: '中', low: '低' }
const PRIORITY_COLOR: Record<TaskPriority, string> = {
  high: 'var(--danger)',
  medium: 'var(--warning)',
  low: 'var(--text-muted)'
}

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: '待办',
  doing: '进行中',
  done: '已完成'
}

function TaskEditor({
  open,
  task,
  tasks,
  onClose,
  onSave
}: {
  open: boolean
  task: Task | null
  tasks: Task[]
  onClose: () => void
  onSave: (task: Task) => void
}): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState<TaskStatus>('todo')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [assignees, setAssignees] = useState('')
  const [description, setDescription] = useState('')
  const [dependencies, setDependencies] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    setTitle(task?.title ?? '')
    setStatus(task?.status ?? 'todo')
    setPriority(task?.priority ?? 'medium')
    setStartDate(task?.startDate ?? '')
    setDueDate(task?.dueDate ?? '')
    setAssignees(task?.assignees.join('、') ?? '')
    setDescription(task?.description ?? '')
    setDependencies(task?.dependencies ?? [])
  }, [open, task])

  const submit = (): void => {
    if (!title.trim()) return
    const now = Date.now()
    onSave({
      id: task?.id || crypto.randomUUID(),
      title: title.trim(),
      status,
      priority,
      startDate: startDate || undefined,
      dueDate: dueDate || undefined,
      assignees: assignees
        .split(/[,，、\s]+/)
        .map((item) => item.trim())
        .filter(Boolean),
      description: description.trim() || undefined,
      dependencies,
      createdAt: task?.createdAt || now,
      updatedAt: now
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      title={task ? '编辑任务' : '新建任务'}
      onClose={onClose}
      width={520}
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
          <div className="mb-1.5 text-[11px] text-muted">任务名称</div>
          <input
            className="input w-full"
            value={title}
            placeholder="例如：完成施工图审查"
            onChange={(event) => setTitle(event.target.value)}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">状态</div>
            <select
              className="input w-full"
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
            >
              <option value="todo">待办</option>
              <option value="doing">进行中</option>
              <option value="done">已完成</option>
            </select>
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">优先级</div>
            <select
              className="input w-full"
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
            >
              <option value="high">高</option>
              <option value="medium">中</option>
              <option value="low">低</option>
            </select>
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">开始日期</div>
            <input
              className="input w-full"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">截止日期</div>
            <input
              className="input w-full"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">负责人（逗号分隔）</div>
          <input
            className="input w-full"
            value={assignees}
            placeholder="张三、李四"
            onChange={(event) => setAssignees(event.target.value)}
          />
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">前置任务（可多选）</div>
          <select
            multiple
            className="input h-20 w-full"
            value={dependencies}
            onChange={(event) =>
              setDependencies(Array.from(event.target.selectedOptions, (option) => option.value))
            }
          >
            {tasks
              .filter((item) => item.id !== task?.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
          </select>
        </div>
        <div>
          <div className="mb-1.5 text-[11px] text-muted">说明</div>
          <textarea
            className="input h-24 w-full resize-none py-2"
            value={description}
            placeholder="补充要求、交付物、参考文件…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}

export function TasksPanel(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projectData = useAppStore((s) => s.projectData)
  const updateProjectData = useAppStore((s) => s.updateProjectData)
  const notify = useAppStore((s) => s.notify)
  const [editing, setEditing] = useState<Task | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [deleting, setDeleting] = useState<Task | null>(null)
  const [dropStatus, setDropStatus] = useState<TaskStatus | null>(null)

  useCommandHandler('tasks.new', () => {
    setEditing(null)
    setEditorOpen(true)
  })

  const tasks = projectData?.tasks ?? []

  const grouped = useMemo(() => {
    const result: Record<TaskStatus, Task[]> = { todo: [], doing: [], done: [] }
    for (const task of tasks) result[task.status].push(task)
    for (const key of Object.keys(result) as TaskStatus[]) {
      result[key].sort((a, b) => {
        const priority = { high: 0, medium: 1, low: 2 }
        return priority[a.priority] - priority[b.priority] || (a.dueDate ?? '').localeCompare(b.dueDate ?? '')
      })
    }
    return result
  }, [tasks])

  const saveTask = (task: Task): void => {
    updateProjectData((data) => {
      const exists = data.tasks.some((item) => item.id === task.id)
      return {
        ...data,
        tasks: exists
          ? data.tasks.map((item) => (item.id === task.id ? task : item))
          : [...data.tasks, task]
      }
    })
  }

  const deleteTask = (task: Task): void => {
    updateProjectData((data) => ({ ...data, tasks: data.tasks.filter((item) => item.id !== task.id) }))
    notify('success', `已删除任务「${task.title}」`)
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
            <div className="text-[13px] font-semibold text-text">任务</div>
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
          <div className="text-[13px] font-semibold text-text">任务</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            {tasks.length} 个任务 · 待办 {grouped.todo.length} · 进行中 {grouped.doing.length} · 已完成{' '}
            {grouped.done.length}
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
            新建任务
          </button>
        </div>
      </div>

      <div className="panel-scroll">
        <div className="flex gap-4">
          {COLUMNS.map((column) => (
            <div
              key={column.status}
              className={`task-column ${dropStatus === column.status ? 'task-column-drop' : ''}`}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('text/tuluo-task')) {
                  event.preventDefault()
                  if (dropStatus !== column.status) setDropStatus(column.status)
                }
              }}
              onDragLeave={(event) => {
                const related = event.relatedTarget as Node | null
                if (related && event.currentTarget.contains(related)) return
                if (dropStatus === column.status) setDropStatus(null)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setDropStatus(null)
                const taskId = event.dataTransfer.getData('text/tuluo-task')
                if (!taskId) return
                updateProjectData((data) => ({
                  ...data,
                  tasks: data.tasks.map((item) =>
                    item.id === taskId
                      ? { ...item, status: column.status, updatedAt: Date.now() }
                      : item
                  )
                }))
              }}
            >
              <div className="flex items-center gap-2 px-1">
                <span className="h-2 w-2 rounded-full" style={{ background: column.tone }} />
                <span className="text-[11.5px] font-medium text-muted">{column.title}</span>
                <span className="text-[10px] text-dim">{grouped[column.status].length}</span>
                <button
                  className="ml-auto icon-btn h-6 w-6"
                  title={`在${column.title}中新建`}
                  onClick={() => {
                    setEditing({
                      id: '',
                      title: '',
                      status: column.status,
                      priority: 'medium',
                      assignees: [],
                      createdAt: 0,
                      updatedAt: 0
                    })
                    setEditorOpen(true)
                  }}
                >
                  <Plus size={12.5} />
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {grouped[column.status].map((task) => (
                  <div
                    key={task.id}
                    className="task-card group"
                    role="button"
                    tabIndex={0}
                    draggable
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setEditing(task)
                        setEditorOpen(true)
                      }
                    }}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/tuluo-task', task.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={() => {
                      setEditing(task)
                      setEditorOpen(true)
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className="mt-1 h-1.5 w-1.5 flex-none rounded-full"
                        style={{ background: PRIORITY_COLOR[task.priority] }}
                        title={`优先级：${PRIORITY_LABEL[task.priority]}`}
                      />
                      <div className={`min-w-0 flex-1 text-[12px] ${task.status === 'done' ? 'text-dim line-through' : 'text-text'}`}>
                        {task.title}
                      </div>
                      <button
                        className="icon-btn h-5 w-5 flex-none opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                        aria-label={`删除任务 ${task.title}`}
                        title="删除任务"
                        onClick={(event) => {
                          event.stopPropagation()
                          setDeleting(task)
                        }}
                      >
                        <Trash2 size={11.5} />
                      </button>
                    </div>
                    {task.dueDate || task.startDate ? (
                      <div
                        className={`mt-1.5 flex items-center gap-1 text-[10px] ${
                          task.status !== 'done' && task.dueDate && task.dueDate < todayISO()
                            ? 'text-rose'
                            : 'text-dim'
                        }`}
                      >
                        <CalendarDays size={10.5} />
                        {task.startDate || '—'} → {task.dueDate || '—'}
                        {task.status !== 'done' && task.dueDate && task.dueDate < todayISO()
                          ? ' · 已逾期'
                          : ''}
                      </div>
                    ) : null}
                    {task.dependencies && task.dependencies.length > 0 ? (
                      <div className="mt-1 text-[9.5px] text-dim">
                        依赖 {task.dependencies.length} 个前置任务
                      </div>
                    ) : null}
                    {task.assignees.length > 0 ? (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-dim">
                        <UserRound size={10.5} />
                        {task.assignees.join('、')}
                      </div>
                    ) : null}
                    {task.description ? (
                      <div className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-muted">
                        {task.description}
                      </div>
                    ) : null}
                  </div>
                ))}
                {grouped[column.status].length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/8 px-3 py-6 text-center text-[10.5px] text-dim">
                    暂无{column.title}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      <TaskEditor
        open={editorOpen}
        task={editing}
        tasks={tasks}
        onClose={() => setEditorOpen(false)}
        onSave={saveTask}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除任务"
        message={`确定删除「${deleting?.title ?? ''}」吗？`}
        confirmText="删除"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteTask(deleting)
          setDeleting(null)
        }}
      />
    </div>
  )
}
