import { useState } from 'react'
import { FolderPlus, Plus, Upload } from 'lucide-react'
import { ProjectCard } from '../components/ProjectCard'
import { Modal } from '../components/Dialog'
import { errorText } from '../lib/format'
import { useAppStore } from '../store'

export function ProjectsPage(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const createProject = useAppStore((s) => s.createProject)
  const openProject = useAppStore((s) => s.openProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const refreshProjects = useAppStore((s) => s.refreshProjects)
  const notify = useAppStore((s) => s.notify)
  const [importOpen, setImportOpen] = useState(false)
  const [password, setPassword] = useState('')

  const importPackage = (): void => {
    void (async () => {
      try {
        const project = await window.tuluo.importProjectPackage(password.trim() || undefined)
        if (!project) {
          setImportOpen(false)
          return
        }
        await refreshProjects()
        await openProject(project.id)
        setImportOpen(false)
        setPassword('')
        notify('success', `已导入项目「${project.name}」`)
      } catch (error) {
        notify('error', `导入失败：${errorText(error)}`)
      }
    })()
  }

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[1120px] px-8 py-8">
        <div className="page-head-modern">
          <div>
            <h1>项目</h1>
            <p>共 {projects.length} 个项目。添加文件夹即可开始，原目录结构不会被修改。</p>
          </div>
          <div className="page-head-actions">
            <button className="btn" onClick={() => setImportOpen(true)}>
              <Upload size={14} />
              导入数据包
            </button>
            <button className="btn btn-primary" onClick={() => void createProject()}>
              <Plus size={15} strokeWidth={2.2} />
              新建项目
            </button>
          </div>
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

      <Modal
        open={importOpen}
        title="导入项目数据包"
        onClose={() => {
          setImportOpen(false)
          setPassword('')
        }}
        footer={
          <>
            <button className="btn" onClick={() => setImportOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={importPackage}>
              选择数据包并导入
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="text-[11.5px] leading-relaxed text-muted">
            选择之前导出的 <span className="font-mono text-[10.5px]">.tuluo</span> 数据包，恢复任务、审查、备注和自定义字段。
            原文件不包含在数据包里，需要保留在原项目文件夹中。
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">密码（数据包未加密可留空）</div>
            <input
              className="input w-full"
              type="password"
              value={password}
              placeholder="可选"
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
