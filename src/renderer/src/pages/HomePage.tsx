import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  FolderOpen,
  ListTodo,
  Map,
  Plus,
  Sparkles
} from 'lucide-react'
import type { Project, ProjectData } from '@shared/types'
import { ProjectCard } from '../components/ProjectCard'
import { Skeleton } from '../components/Skeleton'
import { useAppStore } from '../store'
import { formatDate } from '../lib/format'

interface Snapshot {
  project: Project
  data: ProjectData
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function HomePage(): React.JSX.Element {
  const booted = useAppStore((s) => s.booted)
  const projects = useAppStore((s) => s.projects)
  const createProject = useAppStore((s) => s.createProject)
  const openProject = useAppStore((s) => s.openProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const setView = useAppStore((s) => s.setView)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [snapshotsLoading, setSnapshotsLoading] = useState(false)

  useEffect(() => {
    if (!booted || projects.length === 0) {
      setSnapshots([])
      setSnapshotsLoading(false)
      return
    }
    let cancelled = false
    setSnapshotsLoading(true)
    void Promise.all(
      projects.slice(0, 40).map(async (project) => {
        try {
          const data = await window.tuluo.getProjectData(project.id)
          return { project, data }
        } catch {
          return null
        }
      })
    ).then((list) => {
      if (!cancelled) {
        setSnapshots(list.filter((item): item is Snapshot => Boolean(item)))
        setSnapshotsLoading(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [booted, projects])

  const today = todayISO()
  const recent = projects.slice(0, 4)

  const summary = useMemo(() => {
    const tasks = snapshots.flatMap((snapshot) =>
      snapshot.data.tasks.map((task) => ({
        task,
        project: snapshot.project
      }))
    )
    const todo = tasks.filter((item) => item.task.status !== 'done')
    const overdue = todo.filter((item) => item.task.dueDate && item.task.dueDate < today)
    const reviews = snapshots.flatMap((snapshot) => snapshot.data.reviews)
    const pendingReviews = reviews.filter((review) => review.status === 'pending')
    const deliveries = snapshots.reduce(
      (sum, snapshot) => sum + snapshot.data.deliveries.length,
      0
    )
    const upcoming = tasks
      .filter((item) => item.task.status !== 'done' && item.task.dueDate)
      .sort((a, b) => (a.task.dueDate ?? '').localeCompare(b.task.dueDate ?? ''))
      .slice(0, 6)
    return { tasks, todo, overdue, reviews, pendingReviews, deliveries, upcoming }
  }, [snapshots, today])

  const openTaskProject = (projectId: string): void => {
    void openProject(projectId, { tab: 'tasks' })
  }

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[1180px] px-8 py-7">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-[21px] font-semibold tracking-tight text-text">
              {greeting()}
            </h1>
            <p className="mt-1.5 text-[11.5px] text-muted">
              {new Date().toLocaleDateString('zh-CN', {
                month: 'long',
                day: 'numeric',
                weekday: 'long'
              })}
              {projects.length > 0
                ? snapshotsLoading
                  ? ' · 正在统计项目概况…'
                  : ` · 逾期 ${summary.overdue.length} 项待办 · 待审 ${summary.pendingReviews.length} 条`
                : ' · 从一个项目文件夹开始'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn" onClick={() => setView('projects')}>
              <FolderKanban size={14} />
              全部项目
            </button>
            <button className="btn btn-primary" onClick={() => void createProject()}>
              <Plus size={15} strokeWidth={2.2} />
              新建项目
            </button>
          </div>
        </div>

        {!booted ? (
          <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="card h-[92px] animate-pulse opacity-40" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-7">
            <div className="card relative overflow-hidden px-8 py-12">
              <div className="absolute -right-24 -top-32 h-[320px] w-[320px] rounded-full bg-accent/[0.07] blur-2xl" />
              <div className="relative">
                <span className="badge mb-4">本地优先 · 文件不动</span>
                <h2 className="max-w-[560px] text-[26px] font-semibold leading-snug tracking-tight text-text">
                  选一个项目文件夹，
                  <br />
                  图络把它变成可展开的思维导图。
                </h2>
                <p className="mt-3 max-w-[560px] text-[12.5px] leading-relaxed text-muted">
                  不搬文件、不改目录结构。图络只读取文件夹，把每一层资料画成节点：单击文件预览、单击文件夹看详情，
                  双击文件打开、双击文件夹展开收起，回车进入文件夹子图。
                </p>
                <button className="btn btn-primary mt-7 h-9 px-5" onClick={() => void createProject()}>
                  <FolderOpen size={15} />
                  选择项目文件夹
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  Icon: Map,
                  title: '结构一眼看清',
                  text: '文件夹、文件、版本关系都用节点和连线表达，缩放、折叠、搜索都不在话下。'
                },
                {
                  Icon: FolderOpen,
                  title: '原文件留在原处',
                  text: '图络只记录引用和画布状态，不复制、不搬运，换电脑也能重新指回文件夹。'
                },
                {
                  Icon: Sparkles,
                  title: '为工程资料而生',
                  text: '版本栈、审查记录、项目地图和 AI 智能体，都围绕项目资料展开。'
                }
              ].map(({ Icon, title, text }) => (
                <div key={title} className="card p-5">
                  <div className="mb-3 grid h-8 w-8 place-items-center rounded-lg border border-white/8 bg-white/[0.03]">
                    <Icon size={15.5} className="text-accent" />
                  </div>
                  <div className="text-[12.5px] font-medium text-text">{title}</div>
                  <div className="mt-1.5 text-[11px] leading-relaxed text-muted">{text}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="mt-7 grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                {
                  label: '进行中项目',
                  value: projects.length,
                  hint: `最近打开 ${recent[0]?.name ?? '—'}`,
                  Icon: FolderKanban,
                  color: 'var(--accent)'
                },
                {
                  label: '待办',
                  value: summary.todo.length,
                  hint: `逾期 ${summary.overdue.length} 项`,
                  Icon: ListTodo,
                  color: 'var(--warning)'
                },
                {
                  label: '待审',
                  value: summary.pendingReviews.length,
                  hint: `累计审查 ${summary.reviews.length} 条`,
                  Icon: ClipboardCheck,
                  color: 'var(--accent-2)'
                },
                {
                  label: '交付记录',
                  value: summary.deliveries,
                  hint: '打包交付自动留痕',
                  Icon: CheckCircle2,
                  color: 'var(--success)'
                }
              ].map(({ label, value, hint, Icon, color }) => (
                <div key={label} className="card relative p-4">
                  <div className="flex items-center gap-2 text-[10.5px] text-dim">
                    <Icon size={13} style={{ color }} />
                    {label}
                  </div>
                  {snapshotsLoading && label !== '进行中项目' ? (
                    <Skeleton className="mt-2 h-[26px] w-12" />
                  ) : (
                    <div className="mt-2 text-[26px] font-semibold leading-none text-text">
                      {value}
                    </div>
                  )}
                  <div className="mt-2 truncate text-[10px] text-muted">
                    {snapshotsLoading && label !== '进行中项目' ? '正在加载…' : hint}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                  <div className="text-[12px] font-medium text-text">待办</div>
                  <span className="text-[10px] text-dim">
                    今天 {summary.todo.filter((item) => item.task.dueDate === today).length} · 逾期{' '}
                    {summary.overdue.length}
                  </span>
                </div>
                <div className="flex flex-col">
                  {snapshotsLoading ? (
                    <div className="flex flex-col gap-2 p-4">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  ) : summary.todo.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[11px] text-dim">
                      还没有未完成的待办。进入项目「任务」页可以新建。
                    </div>
                  ) : (
                    summary.todo.slice(0, 7).map(({ task, project }) => (
                      <button
                        key={task.id}
                        className="flex items-center gap-2.5 border-b border-white/[0.045] px-4 py-2.5 text-left last:border-b-0 hover:bg-white/[0.025]"
                        onClick={() => openTaskProject(project.id)}
                      >
                        <span
                          className={`h-1.5 w-1.5 flex-none rounded-full ${
                            task.priority === 'high'
                              ? 'bg-rose'
                              : task.priority === 'medium'
                                ? 'bg-amber'
                                : 'bg-dim'
                          }`}
                        />
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-text">
                          {task.title}
                        </span>
                        <span className="max-w-[140px] truncate text-[9.5px] text-dim">
                          {project.name}
                        </span>
                        <span
                          className={`flex-none text-[9.5px] ${
                            task.dueDate && task.dueDate < today ? 'text-rose' : 'text-dim'
                          }`}
                        >
                          {task.dueDate || '—'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-text">
                    <CalendarClock size={13} className="text-amber" />
                    近期日程
                  </div>
                  <span className="text-[9.5px] text-dim">按截止日期</span>
                </div>
                <div className="flex flex-col">
                  {snapshotsLoading ? (
                    <div className="flex flex-col gap-2 p-4">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  ) : summary.upcoming.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[11px] text-dim">暂无排期</div>
                  ) : (
                    summary.upcoming.map(({ task, project }) => (
                      <button
                        key={task.id}
                        className="flex items-center gap-2.5 border-b border-white/[0.045] px-4 py-2.5 text-left last:border-b-0 hover:bg-white/[0.025]"
                        onClick={() => openTaskProject(project.id)}
                      >
                        <span className="w-[52px] flex-none text-[9.5px] tabular-nums text-amber">
                          {task.dueDate?.slice(5)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[10.5px] text-text">
                            {task.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[9px] text-dim">
                            {project.name}
                          </span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between">
              <div className="section-title">最近打开</div>
              <button
                className="btn btn-ghost h-7 px-2 text-[11px]"
                onClick={() => setView('projects')}
              >
                全部项目
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {recent.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onOpen={() => void openProject(project.id)}
                  onRemove={() => void removeProject(project.id)}
                />
              ))}
            </div>

            <div className="card mt-5 overflow-hidden">
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3 text-[12px] font-medium text-text">
                <AlertTriangle size={13} className="text-amber" />
                项目总览
              </div>
              <div className="flex flex-col">
                {snapshots.map(({ project, data }) => {
                  const total = data.tasks.length
                  const done = data.tasks.filter((task) => task.status === 'done').length
                  const percent = total === 0 ? 0 : Math.round((done / total) * 100)
                  return (
                    <button
                      key={project.id}
                      className="flex items-center gap-3 border-b border-white/[0.045] px-4 py-2.5 text-left last:border-b-0 hover:bg-white/[0.025]"
                      onClick={() => void openProject(project.id)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11.5px] text-text">
                          {project.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[9px] text-dim">
                          {project.rootPath}
                        </span>
                      </span>
                      <span className="w-[110px] flex-none text-right text-[9.5px] text-dim">
                        {data.tasks.length} 待办 · {data.reviews.length} 审查
                      </span>
                      <span className="flex w-[110px] flex-none items-center gap-2">
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                          <span
                            className="block h-full rounded-full bg-accent/70"
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                        <span className="w-7 text-right text-[9px] text-dim">{percent}%</span>
                      </span>
                      <span className="w-[72px] flex-none text-right text-[9px] text-dim">
                        {formatDate(project.lastOpenedAt ?? project.updatedAt)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
