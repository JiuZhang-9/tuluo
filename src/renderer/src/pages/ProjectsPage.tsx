import { FolderPlus, Plus } from 'lucide-react'
import { ProjectCard } from '../components/ProjectCard'
import { useAppStore } from '../store'

export function ProjectsPage(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const createProject = useAppStore((s) => s.createProject)
  const openProject = useAppStore((s) => s.openProject)
  const removeProject = useAppStore((s) => s.removeProject)

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[1120px] px-8 py-9">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-text">项目</h1>
            <p className="mt-1.5 text-[12px] text-muted">
              共 {projects.length} 个项目。添加文件夹即可开始，原目录结构不会被修改。
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => void createProject()}>
            <Plus size={15} strokeWidth={2.2} />
            新建项目
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="empty-state mt-6 rounded-2xl border border-dashed border-white/10">
            <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-white/8 bg-white/[0.03]">
              <FolderPlus size={25} className="text-accent" />
            </div>
            <div className="text-[15px] font-medium text-text">还没有项目</div>
            <div className="mt-2 max-w-[360px] text-[12px] leading-relaxed text-muted">
              选择一个已经存在的项目文件夹，图络会读取里面的目录和文件，把结构画成思维导图。
            </div>
            <button className="btn btn-primary mt-6" onClick={() => void createProject()}>
              <FolderPlus size={15} />
              选择项目文件夹
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpen={() => void openProject(project.id)}
                onRemove={() => void removeProject(project.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
