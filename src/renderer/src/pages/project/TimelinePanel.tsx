import { useMemo, useState } from 'react'
import { CalendarRange } from 'lucide-react'
import type { Task } from '@shared/types'
import { SkeletonRows } from '../../components/Skeleton'
import { useAppStore } from '../../store'

const DAY = 24 * 60 * 60 * 1000

function parseDay(value: string | undefined): number | null {
  if (!value) return null
  const time = new Date(`${value}T00:00:00`).getTime()
  return Number.isFinite(time) ? time : null
}

function shiftDay(value: string | undefined, days: number): string | undefined {
  if (!value) return undefined
  const time = parseDay(value)
  if (time === null) return value
  const date = new Date(time + days * DAY)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function monthLabel(date: Date): string {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}`
}

function barColor(task: Task): string {
  if (task.status === 'done') return 'var(--success)'
  if (task.status === 'doing') return 'var(--accent)'
  return 'var(--warning)'
}

export function TimelinePanel(): React.JSX.Element {
  const projectData = useAppStore((s) => s.projectData)
  const tasks = projectData?.tasks ?? []
  const updateProjectData = useAppStore((s) => s.updateProjectData)
  const notify = useAppStore((s) => s.notify)
  const [dragging, setDragging] = useState<{ taskId: string; deltaDays: number; pxPerDay: number } | null>(null)

  const model = useMemo(() => {
    const dated = tasks.filter((task) => task.startDate || task.dueDate)
    if (dated.length === 0) return null

    const times = dated.flatMap((task) => [parseDay(task.startDate), parseDay(task.dueDate)])
    const valid = times.filter((time): time is number => time !== null)
    if (valid.length === 0) return null

    const minDate = new Date(Math.min(...valid))
    const maxDate = new Date(Math.max(...valid))
    const start = new Date(minDate.getFullYear(), minDate.getMonth(), 1).getTime()
    let end = new Date(maxDate.getFullYear(), maxDate.getMonth() + 1, 1).getTime()
    if (end <= start) end = start + 31 * DAY

    const months: Date[] = []
    const cursor = new Date(start)
    while (cursor.getTime() < end && months.length < 18) {
      months.push(new Date(cursor))
      cursor.setMonth(cursor.getMonth() + 1)
    }
    if (months.length === 0) return null

    const rangeStart = months[0].getTime()
    const rangeEnd = new Date(
      months[months.length - 1].getFullYear(),
      months[months.length - 1].getMonth() + 1,
      1
    ).getTime()
    const total = Math.max(rangeEnd - rangeStart, DAY)

    const rows = dated
      .map((task) => {
        const startTime = parseDay(task.startDate) ?? parseDay(task.dueDate)
        const endTime = parseDay(task.dueDate) ?? parseDay(task.startDate)
        if (startTime === null || endTime === null) return null
        const from = Math.max(rangeStart, Math.min(startTime, endTime))
        const to = Math.min(rangeEnd, Math.max(startTime, endTime) + DAY)
        if (to <= rangeStart || from >= rangeEnd) return null
        return {
          task,
          left: ((from - rangeStart) / total) * 100,
          width: Math.max(((to - from) / total) * 100, 0.6)
        }
      })
      .filter((row): row is { task: Task; left: number; width: number } => row !== null)

    return { months, rows, days: Math.max(Math.round(total / DAY), 1) }
  }, [tasks])

  if (!projectData) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="panel-header">
          <div>
            <div className="text-[13px] font-semibold text-text">项目时间轴</div>
            <div className="mt-0.5 text-[10.5px] text-dim">正在读取项目…</div>
          </div>
        </div>
        <div className="panel-scroll">
          <SkeletonRows count={4} />
        </div>
      </div>
    )
  }

  if (!model) {
    return (
      <div className="panel-scroll">
        <div className="empty-state">
          <CalendarRange size={28} className="text-dim" />
          <div className="mt-3 text-[13px] text-text">时间轴还没有内容</div>
          <div className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-muted">
            给任务填上开始日期和截止日期，这里会按月份把它们排成横向时间轴。
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <div>
          <div className="text-[13px] font-semibold text-text">项目时间轴</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            {model.rows.length} 个有日期的任务 · 拖动色条改日期
          </div>
        </div>
      </div>

      <div className="panel-scroll">
        <div className="min-w-[760px]">
          <div className="flex items-stretch">
            <div className="w-[200px] flex-none pr-3 text-[10px] text-dim">任务</div>
            <div className="grid flex-1 grid-flow-col auto-cols-fr border-b border-white/[0.07]">
              {model.months.map((month) => (
                <div
                  key={month.getTime()}
                  className="border-l border-white/[0.05] px-1 pb-2 text-[9.5px] text-dim first:border-l-0"
                >
                  {monthLabel(month)}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-1 flex flex-col">
            {model.rows.map(({ task, left, width }) => (
              <div key={task.id} className="group flex items-center border-b border-white/[0.04] py-1.5">
                <div className="w-[200px] flex-none truncate pr-3 text-[11px] text-muted" title={task.title}>
                  {task.title}
                </div>
                <div className="relative h-7 flex-1 rounded bg-white/[0.02]">
                  {model.months.map((month, index) => (
                    <div
                      key={month.getTime()}
                      className="absolute inset-y-0 border-l border-white/[0.045]"
                      style={{ left: `${(index / model.months.length) * 100}%` }}
                    />
                  ))}
                  <div
                    className="absolute top-1/2 h-3.5 -translate-y-1/2 cursor-grab rounded-full opacity-85 transition-opacity active:cursor-grabbing group-hover:opacity-100"
                    style={{
                      left: `${left + (dragging?.taskId === task.id ? (dragging.deltaDays / model.days) * 100 : 0)}%`,
                      width: `${Math.min(width, 100 - left)}%`,
                      background: barColor(task),
                      minWidth: 4
                    }}
                    title={`${task.title}：${task.startDate ?? '—'} → ${task.dueDate ?? '—'}（拖动改日期）`}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      const track = event.currentTarget.parentElement
                      if (!track) return
                      const startX = event.clientX
                      const trackWidth = track.clientWidth
                      const pxPerDay = trackWidth / model.days
                      let deltaDays = 0
                      const previousCursor = document.body.style.cursor
                      const previousUserSelect = document.body.style.userSelect
                      document.body.style.cursor = 'grabbing'
                      document.body.style.userSelect = 'none'
                      const cleanup = (): void => {
                        window.removeEventListener('mousemove', onMove)
                        window.removeEventListener('mouseup', onUp)
                        document.body.style.cursor = previousCursor
                        document.body.style.userSelect = previousUserSelect
                        setDragging(null)
                      }
                      const onMove = (moveEvent: MouseEvent): void => {
                        deltaDays = Math.round((moveEvent.clientX - startX) / pxPerDay)
                        setDragging({ taskId: task.id, deltaDays, pxPerDay })
                      }
                      const onUp = (): void => {
                        cleanup()
                        if (deltaDays === 0) return
                        updateProjectData((data) => ({
                          ...data,
                          tasks: data.tasks.map((item) =>
                            item.id === task.id
                              ? {
                                  ...item,
                                  startDate: shiftDay(item.startDate, deltaDays),
                                  dueDate: shiftDay(item.dueDate, deltaDays),
                                  updatedAt: Date.now()
                                }
                              : item
                          )
                        }))
                        notify('success', `任务日期已移动 ${deltaDays} 天`)
                      }
                      window.addEventListener('mousemove', onMove)
                      window.addEventListener('mouseup', onUp)
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[10px] text-dim">
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: 'var(--warning)' }} /> 待办
            </span>
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: 'var(--accent-2)' }} /> 进行中
            </span>
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: 'var(--success)' }} /> 已完成
            </span>
            <span className="ml-auto">超出 18 个月范围的任务会按边缘截断显示</span>
          </div>
        </div>
      </div>
    </div>
  )
}
