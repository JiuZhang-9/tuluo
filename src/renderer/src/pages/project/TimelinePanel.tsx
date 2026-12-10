import { useMemo } from 'react'
import { CalendarRange } from 'lucide-react'
import type { Task } from '@shared/types'
import { useAppStore } from '../../store'

const DAY = 24 * 60 * 60 * 1000

function parseDay(value: string | undefined): number | null {
  if (!value) return null
  const time = new Date(`${value}T00:00:00`).getTime()
  return Number.isFinite(time) ? time : null
}

function monthLabel(date: Date): string {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}`
}

function barColor(task: Task): string {
  if (task.status === 'done') return '#3ddc97'
  if (task.status === 'doing') return '#6ea8fe'
  return task.priority === 'high' ? '#ff7b8a' : '#f0b86e'
}

export function TimelinePanel(): React.JSX.Element {
  const projectData = useAppStore((s) => s.projectData)
  const tasks = projectData?.tasks ?? []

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
      .sort((a, b) => a.left - b.left)

    return { months, rows }
  }, [tasks])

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
            {model.rows.length} 个有日期的任务 · 拖动日期请在任务面板修改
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
                    className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-full opacity-85 transition-opacity group-hover:opacity-100"
                    style={{
                      left: `${left}%`,
                      width: `${Math.min(width, 100 - left)}%`,
                      background: barColor(task),
                      minWidth: 4
                    }}
                    title={`${task.title}：${task.startDate ?? '—'} → ${task.dueDate ?? '—'}`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-[10px] text-dim">
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: '#8a91a3' }} /> 待办
            </span>
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: '#6ea8fe' }} /> 进行中
            </span>
            <span className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full" style={{ background: '#3ddc97' }} /> 已完成
            </span>
            <span className="ml-auto">超出 18 个月范围的任务会按边缘截断显示</span>
          </div>
        </div>
      </div>
    </div>
  )
}
