import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Eye, FolderOpen, Loader2, StickyNote, X } from 'lucide-react'
import type { AgentStatus, FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { errorText, formatBytes, formatDate } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { versionGroupMembers } from '../lib/versions'
import { useAppStore } from '../store'
import { FilePreviewBody } from './FilePreviewBody'
import { FolderTypeTable, useFolderInfo } from './FolderDetails'
import { PromptDialog } from './Dialog'

function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

function meterTicks(total: number, blue: number, orange = 0): Array<'' | 'blue' | 'orange'> {
  const count = 10
  if (total <= 0) return Array.from({ length: count }, () => '')
  const slots = Math.min(count, Math.max(1, total))
  let blueCount = Math.round((blue / total) * slots)
  let orangeCount = Math.round((orange / total) * slots)
  if (blueCount + orangeCount > slots) orangeCount = Math.max(0, slots - blueCount)
  if (blueCount + orangeCount === 0 && blue + orange > 0) orangeCount = 1
  return Array.from({ length: count }, (_, index) => {
    if (index < blueCount) return 'blue'
    if (index < blueCount + orangeCount) return 'orange'
    return ''
  })
}

export function ProjectDock(): React.JSX.Element {
  const previewNode = useAppStore((s) => s.previewNode)
  const folderDetail = useAppStore((s) => s.folderDetail)
  const clearSelection = useAppStore((s) => s.clearSelection)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const projectData = useAppStore((s) => s.projectData)
  const rootNode = useAppStore((s) => s.rootNode)
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const closePreview = useAppStore((s) => s.closePreview)
  const previewFile = useAppStore((s) => s.previewFile)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const notify = useAppStore((s) => s.notify)
  const [noteOpen, setNoteOpen] = useState(false)
  const [agent, setAgent] = useState<AgentStatus | null>(null)

  useEffect(() => {
    let active = true
    void window.tuluo
      .agentStatus()
      .then((status) => {
        if (active) setAgent(status)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const project = projects.find((item) => item.id === currentProjectId)
  const node = previewNode
  const folder = node ? null : folderDetail
  const folderInfoState = useFolderInfo(folder?.path)
  const folderInfo = folderInfoState.info
  const nodeMeta = node && projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const parentName = node?.parentPath.split(/[\\/]/).filter(Boolean).pop() ?? '项目根目录'
  const versions = useMemo(() => {
    if (!node) return []
    return versionGroupMembers(node, childrenByDir[node.parentPath] ?? [])
  }, [node, childrenByDir])
  const versionIndex = node ? versions.findIndex((member) => member.node.path === node.path) : -1

  const tasks = projectData?.tasks ?? []
  const reviews = projectData?.reviews ?? []
  const doneTasks = tasks.filter((task) => task.status === 'done').length
  const openTasks = tasks.length - doneTasks
  const today = new Date().toISOString().slice(0, 10)
  const overdue = tasks.filter(
    (task) => task.status !== 'done' && task.dueDate && task.dueDate < today
  ).length
  const passedReviews = reviews.filter((review) => review.status === 'passed').length
  const pendingReviews = reviews.filter((review) => review.status === 'pending').length
  const taskTicks = meterTicks(tasks.length, doneTasks, overdue)
  const reviewTicks = meterTicks(reviews.length, passedReviews, pendingReviews)

  const activity = useMemo(() => {
    const items = [
      ...tasks.map((task) => ({
        at: task.updatedAt,
        text: `任务「${task.title}」${
          task.status === 'done' ? '已完成' : task.status === 'doing' ? '进行中' : '待办'
        }`,
        kind: 'task'
      })),
      ...reviews.map((review) => ({
        at: review.updatedAt,
        text: `审查「${review.title}」${
          review.status === 'passed' ? '通过' : review.status === 'pending' ? '待核' : '退回'
        }`,
        kind: 'review'
      }))
    ]
    return items.sort((a, b) => b.at - a.at).slice(0, 3)
  }, [tasks, reviews])

  const openFile = (target: FileNode): void => {
    void window.tuluo.openFile(target.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const revealFile = (target: FileNode): void => {
    void window.tuluo
      .revealFile(target.path)
      .catch((error: unknown) => notify('error', errorText(error)))
  }

  const copyPath = (target: FileNode): void => {
    void navigator.clipboard
      .writeText(target.path)
      .then(() => notify('success', '路径已复制'))
      .catch(() => notify('error', '复制失败'))
  }

  return (
    <>
      <div className="proj-dock-grid">
        <div className="proj-dock-col info">
          <div className="proj-dock-kicker">
            <span>{node ? '选中文件' : folder ? '选中文件夹' : '项目详情'}</span>
            <span className="proj-dock-kicker-right">
              {node ? <kbd>P</kbd> : null}
              {node ? (
                <button className="proj-mini-icon" title="关闭预览 (Esc)" onClick={closePreview}>
                  <X size={12} />
                </button>
              ) : folder ? (
                <button className="proj-mini-icon" title="取消选中 (Esc)" onClick={clearSelection}>
                  <X size={12} />
                </button>
              ) : null}
            </span>
          </div>

          {node ? (
            <>
              <div className="proj-dock-file">
                <span className="proj-dock-file-tile" aria-hidden="true">
                  <KindIcon kind={node.kind} size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="proj-dock-title" title={node.name}>
                    {node.name}
                  </div>
                  <div className="proj-dock-path" title={node.path}>
                    {node.path}
                  </div>
                </div>
              </div>

              <div className="proj-dock-tags">
                {nodeMeta?.finalVersion ? <span className="proj-tag ok">定稿</span> : null}
                {versions.length >= 2 ? (
                  <span className="proj-tag mono">
                    版本 {versionIndex >= 0 ? versionIndex + 1 : 1} / {versions.length}
                  </span>
                ) : null}
                {nodeMeta?.note ? (
                  <span className="proj-tag" title={nodeMeta.note}>
                    <StickyNote size={10.5} /> 备注
                  </span>
                ) : null}
              </div>

              <div className="proj-dock-facts">
                <div>
                  <div className="k">类型</div>
                  <div className="v">{node.ext ? node.ext.toUpperCase() : '文件'}</div>
                </div>
                <div>
                  <div className="k">大小</div>
                  <div className="v mono">{formatBytes(node.size)}</div>
                </div>
                <div>
                  <div className="k">修改</div>
                  <div className="v mono">{formatDate(node.mtimeMs)}</div>
                </div>
              </div>

              {versions.length >= 2 ? (
                <div className="proj-dock-versions">
                  {versions.slice(0, 4).map((member) => (
                    <button
                      key={member.node.path}
                      className={`proj-version-chip ${member.node.path === node.path ? 'active' : ''}`}
                      title={member.node.name}
                      onClick={() => previewFile(member.node)}
                    >
                      {member.label}
                      {member.isFinal ? ' · 定稿' : ''}
                    </button>
                  ))}
                  <button
                    className="proj-mini-link"
                    disabled={Boolean(nodeMeta?.finalVersion)}
                    onClick={() => markFinalVersion(node, versions.map((member) => member.node))}
                  >
                    <CheckCircle2 size={11.5} />
                    {nodeMeta?.finalVersion ? '已是定稿' : '标记定稿'}
                  </button>
                </div>
              ) : null}

              <div className="proj-dock-actions">
                <button className="proj-primary-btn" onClick={() => openFile(node)}>
                  打开文件 <kbd>Enter</kbd>
                </button>
                <button className="proj-icon-btn" title="在文件夹中显示" onClick={() => revealFile(node)}>
                  <FolderOpen size={15} />
                </button>
                <button className="proj-icon-btn" title="复制路径" onClick={() => copyPath(node)}>
                  <Copy size={14.5} />
                </button>
                <button className="proj-icon-btn" title="编辑备注 (N)" onClick={() => setNoteOpen(true)}>
                  <StickyNote size={14.5} />
                </button>
              </div>
            </>
          ) : folder ? (
            <>
              <div className="proj-dock-file">
                <span className="proj-dock-file-tile" aria-hidden="true">
                  <KindIcon kind="folder" size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="proj-dock-title" title={folder.name}>
                    {folder.name}
                  </div>
                  <div className="proj-dock-path" title={folder.path}>
                    {folder.path}
                  </div>
                </div>
              </div>

              <div className="proj-dock-tags">
                <span className="proj-tag">文件夹</span>
                {folderInfo ? (
                  <>
                    <span className="proj-tag mono">{folderInfo.total} 项</span>
                    {folderInfo.folders > 0 ? (
                      <span className="proj-tag">子文件夹 {folderInfo.folders}</span>
                    ) : null}
                    {folderInfo.files > 0 ? (
                      <span className="proj-tag">文件 {folderInfo.files}</span>
                    ) : null}
                  </>
                ) : null}
              </div>

              <div className="proj-dock-facts">
                <div>
                  <div className="k">类型</div>
                  <div className="v">文件夹</div>
                </div>
                <div>
                  <div className="k">创建</div>
                  <div className="v mono">
                    {folderInfo ? formatDate(folderInfo.birthtimeMs) : '读取中…'}
                  </div>
                </div>
                <div>
                  <div className="k">修改</div>
                  <div className="v mono">{formatDate(folder.mtimeMs)}</div>
                </div>
              </div>

              <div className="proj-dock-actions">
                <button className="proj-primary-btn" onClick={() => openFile(folder)}>
                  <FolderOpen size={14} /> 打开文件夹
                </button>
                <button
                  className="proj-icon-btn"
                  title="复制文件夹路径"
                  onClick={() => copyPath(folder)}
                >
                  <Copy size={14.5} />
                </button>
              </div>
            </>
          ) : (
            <div className="proj-dock-idle">
              <div className="proj-dock-idle-title">{rootNode?.name ?? project?.name ?? '项目'}</div>
              <div className="proj-dock-idle-path" title={rootNode?.path ?? project?.rootPath}>
                {rootNode?.path ?? project?.rootPath ?? ''}
              </div>
              <p>单击文件即可预览，单击文件夹查看详情；按 P 打开或关闭预览，Esc 逐层退出。</p>
              <div className="proj-dock-actions">
                {project ? (
                  <button
                    className="proj-secondary-btn"
                    onClick={() => {
                      void window.tuluo.openFile(project.rootPath).catch(() => undefined)
                    }}
                  >
                    <FolderOpen size={14} /> 打开项目文件夹
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <div className="proj-dock-col preview">
          <div className="proj-preview-frame">
            {node ? (
              <FilePreviewBody node={node} />
            ) : folder ? (
              <div className="folder-detail-panel">
                <FolderTypeTable folderPath={folder.path} infoState={folderInfoState} />
              </div>
            ) : (
              <div className="proj-preview-empty">
                <div className="proj-empty-icon">
                  <Eye size={23} strokeWidth={1.6} />
                </div>
                <b>选择一个文件查看预览</b>
                <span>画布和文件树共享选区。预览打开后，这里会显示文档、图纸或图片。</span>
              </div>
            )}
          </div>
        </div>

        <div className="proj-dock-col readout">
          <div className="proj-deck-head">
            <b>读数与状态</b>
            <span>
              {projectData?.updatedAt ? `更新于 ${clockTime(projectData.updatedAt)}` : '实时同步'}
            </span>
          </div>
          <div className="proj-read-grid">
            <div className="proj-reading">
              <span className="r-label">任务</span>
              <span className="r-value">
                {tasks.length === 0 ? '暂无任务' : `${openTasks} 开放 · ${overdue} 逾期 / ${tasks.length}`}
              </span>
              <div className="ticks">
                {taskTicks.map((kind, index) => (
                  <i key={index} className={kind} />
                ))}
              </div>
            </div>
            <div className="proj-reading">
              <span className="r-label">审查</span>
              <span className="r-value">
                {reviews.length === 0
                  ? '暂无审查'
                  : `${passedReviews} 通过 · ${pendingReviews} 待核 / ${reviews.length}`}
              </span>
              <div className="ticks">
                {reviewTicks.map((kind, index) => (
                  <i key={index} className={kind} />
                ))}
              </div>
            </div>
          </div>

          <div className="proj-deck-mcp">
            <span>MCP 127.0.0.1:{agent?.port ?? 3921}</span>
            <span className={agent?.running ? 'online' : 'offline'}>
              <i />
              {agent?.running ? '在线' : '未启动'}
            </span>
            <span>{agent?.allowWrite ? '可读写' : '默认只读'}</span>
          </div>

          <div className="proj-deck-activity">
            <div className="da-head">最近活动</div>
            {activity.length === 0 ? (
              <div className="proj-activity-empty">新建任务或审查记录后，最近的改动会显示在这里。</div>
            ) : (
              <div className="proj-signal-list">
                {activity.map((item, index) => (
                  <div key={`${item.at}-${index}`} className={`proj-signal s${index + 1}`}>
                    <div className="time">
                      <i />
                      {clockTime(item.at)}
                    </div>
                    <div className="what" title={item.text}>
                      {item.text}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {node ? (
        <PromptDialog
          open={noteOpen}
          title={nodeMeta?.note ? '编辑备注' : '添加备注'}
          label="只保存在图络里，不会改动文件名"
          defaultValue={nodeMeta?.note ?? ''}
          placeholder="写点关于这个文件的说明…"
          confirmText="保存"
          multiline
          onClose={() => setNoteOpen(false)}
          onConfirm={(value) => setNodeMeta(node, { note: value })}
        />
      ) : null}
    </>
  )
}
