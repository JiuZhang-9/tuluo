import { ArrowRight, FolderOpen, Map, Plus, Sparkles } from 'lucide-react'
import { ProjectCard } from '../components/ProjectCard'
import { useAppStore } from '../store'

export function HomePage(): React.JSX.Element {
  const booted = useAppStore((s) => s.booted)
  const projects = useAppStore((s) => s.projects)
  const createProject = useAppStore((s) => s.createProject)
  const openProject = useAppStore((s) => s.openProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const setView = useAppStore((s) => s.setView)

  const recent = projects.slice(0, 4)

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[1120px] px-8 py-9">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-text">工作台</h1>
            <p className="mt-1.5 text-[12px] text-muted">
              把项目文件夹摊成一张图，资料留在原处，逻辑一眼看清。
            </p>
          </div>
          {projects.length > 0 ? (
            <button className="btn btn-primary" onClick={() => void createProject()}>
              <Plus size={15} strokeWidth={2.2} />
              新建项目
            </button>
          ) : null}
        </div>

        {!booted ? (
          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[0, 1].map((item) => (
              <div key={item} className="card h-[148px] animate-pulse opacity-40" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-8">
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
                  不搬文件、不改目录结构。图络只读取文件夹，把每一层资料画成节点，单击预览、双击打开，
                  后续还能加版本组、待办、审查和地图。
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
                  text: '规划中的版本组、审查记录、项目地图和 AI 智能体，都围绕项目资料展开。'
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
            <div className="mt-9 flex items-center justify-between">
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

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="card p-5">
                <div className="section-title">项目总数</div>
                <div className="mt-3 text-[30px] font-semibold leading-none text-text">
                  {projects.length}
                </div>
                <div className="mt-2 text-[11px] text-muted">所有项目都指向本机原文件夹</div>
              </div>
              <div className="card p-5">
                <div className="section-title">最近打开</div>
                <div className="mt-3 truncate text-[14px] font-medium text-text">
                  {recent[0]?.name ?? '—'}
                </div>
                <div className="mt-2 truncate text-[11px] text-muted" title={recent[0]?.rootPath}>
                  {recent[0]?.rootPath ?? '还没有项目'}
                </div>
              </div>
              <div className="card p-5">
                <div className="section-title">下一站</div>
                <div className="mt-3 text-[13px] font-medium text-text">版本组 · 审查 · 地图</div>
                <div className="mt-2 text-[11px] leading-relaxed text-muted">
                  核心画布已经可用，后续模块按 GitHub 路线图逐步补齐。
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
