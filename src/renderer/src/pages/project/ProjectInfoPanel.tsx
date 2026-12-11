import { useEffect, useState } from 'react'
import {
  Archive,
  Copy,
  Database,
  FileDown,
  FolderOpen,
  Plus,
  Trash2
} from 'lucide-react'
import { Modal } from '../../components/Dialog'
import { errorText, formatDate, shortenPath } from '../../lib/format'
import { useAppStore } from '../../store'
import { useContactsStore } from '../../stores/contacts'

export function ProjectInfoPanel(): React.JSX.Element {
  const projects = useAppStore((s) => s.projects)
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projectData = useAppStore((s) => s.projectData)
  const updateProjectData = useAppStore((s) => s.updateProjectData)
  const notify = useAppStore((s) => s.notify)
  const contacts = useContactsStore((s) => s.items)
  const contactsLoaded = useContactsStore((s) => s.loaded)
  const loadContacts = useContactsStore((s) => s.load)
  const [exportOpen, setExportOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [contactOpen, setContactOpen] = useState(false)
  const [contactId, setContactId] = useState('')
  const [contactRole, setContactRole] = useState('')

  useEffect(() => {
    if (!contactsLoaded) void loadContacts()
  }, [contactsLoaded, loadContacts])

  const project = projects.find((item) => item.id === currentProjectId)
  if (!project || !projectData) return <div className="p-6 text-[12px] text-dim">正在读取项目…</div>

  const addField = (): void => {
    updateProjectData((data) => ({
      ...data,
      customFields: [
        ...data.customFields,
        { id: crypto.randomUUID(), name: '', value: '' }
      ]
    }))
  }

  const updateField = (id: string, patch: { name?: string; value?: string }): void => {
    updateProjectData((data) => ({
      ...data,
      customFields: data.customFields.map((field) =>
        field.id === id ? { ...field, ...patch } : field
      )
    }))
  }

  const removeField = (id: string): void => {
    updateProjectData((data) => ({
      ...data,
      customFields: data.customFields.filter((field) => field.id !== id)
    }))
  }

  const copyPath = (value: string): void => {
    void navigator.clipboard
      .writeText(value)
      .then(() => notify('success', '路径已复制'))
      .catch(() => notify('error', '复制失败'))
  }

  const exportPackage = (): void => {
    if (!currentProjectId) return
    void (async () => {
      try {
        const filePath = await window.tuluo.exportProjectPackage(
          currentProjectId,
          password.trim() || undefined
        )
        if (filePath) notify('success', `数据包已导出：${shortenPath(filePath, 60)}`)
        setExportOpen(false)
        setPassword('')
      } catch (error) {
        notify('error', `导出失败：${errorText(error)}`)
      }
    })()
  }

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[900px] px-6 py-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            ['任务', projectData.tasks.length],
            ['审查记录', projectData.reviews.length],
            ['交付次数', projectData.deliveries.length]
          ].map(([label, value]) => (
            <div key={String(label)} className="card p-4">
              <div className="section-title">{label}</div>
              <div className="mt-2 text-[24px] font-semibold text-text">{value}</div>
            </div>
          ))}
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="border-b border-white/[0.06] px-5 py-3.5 text-[12.5px] font-medium text-text">
            项目信息
          </div>
          <div className="px-5 py-3">
            <div className="meta-row">
              <span className="meta-label">项目名称</span>
              <span className="meta-value">{project.name}</span>
            </div>
            <div className="meta-row">
              <span className="meta-label">根目录</span>
              <span className="meta-value" title={project.rootPath}>
                {project.rootPath}
              </span>
            </div>
            <div className="meta-row">
              <span className="meta-label">创建时间</span>
              <span className="meta-value">{formatDate(project.createdAt)}</span>
            </div>
            <div className="meta-row">
              <span className="meta-label">最近打开</span>
              <span className="meta-value">{formatDate(project.lastOpenedAt ?? project.updatedAt)}</span>
            </div>
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
            <div>
              <div className="text-[12.5px] font-medium text-text">
                项目联系人 · {projectData.contacts.length}
              </div>
              <div className="mt-0.5 text-[10.5px] text-dim">
                从通讯录选择人员，标注业主代表、专家组长、汇报人等角色
              </div>
            </div>
            <button
              className="btn h-7 px-2.5 text-[11px]"
              onClick={() => {
                setContactId('')
                setContactRole('')
                setContactOpen(true)
              }}
            >
              <Plus size={12.5} />
              添加联系人
            </button>
          </div>
          <div className="flex flex-col">
            {projectData.contacts.length === 0 ? (
              <div className="px-5 py-6 text-center text-[11px] text-dim">
                还没有项目联系人，先在通讯录建人，再回来添加。
              </div>
            ) : (
              projectData.contacts.map((entry) => {
                const person = contacts.find((item) => item.id === entry.contactId)
                return (
                  <div
                    key={entry.contactId}
                    className="flex items-center gap-2.5 border-b border-white/[0.045] px-5 py-2.5 last:border-b-0"
                  >
                    <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-blue/15 text-[9.5px] font-semibold text-blue">
                      {(person?.name ?? '?').slice(0, 2)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11.5px] text-text">
                        {person?.name ?? '联系人已删除'}
                      </div>
                      <div className="truncate text-[9.5px] text-dim">
                        {person?.unit || '—'}
                      </div>
                    </div>
                    <span className="badge flex-none text-[9px]">{entry.role || '项目成员'}</span>
                    <button
                      className="icon-btn h-7 w-7 flex-none"
                      title="移除"
                      onClick={() =>
                        updateProjectData((data) => ({
                          ...data,
                          contacts: data.contacts.filter(
                            (item) => item.contactId !== entry.contactId
                          )
                        }))
                      }
                    >
                      <Trash2 size={12.5} />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
            <div>
              <div className="text-[12.5px] font-medium text-text">自定义字段</div>
              <div className="mt-0.5 text-[10.5px] text-dim">监理单位、合同金额等，导出台账时会单独成列</div>
            </div>
            <button className="btn h-7 px-2.5 text-[11px]" onClick={addField}>
              <Plus size={12.5} />
              添加字段
            </button>
          </div>
          <div className="flex flex-col gap-2 px-5 py-4">
            {projectData.customFields.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-dim">还没有自定义字段</div>
            ) : (
              projectData.customFields.map((field) => (
                <div key={field.id} className="flex items-center gap-2">
                  <input
                    className="input h-8 w-[180px] flex-none"
                    value={field.name}
                    placeholder="字段名"
                    onChange={(event) => updateField(field.id, { name: event.target.value })}
                  />
                  <input
                    className="input h-8 flex-1"
                    value={field.value}
                    placeholder="值"
                    onChange={(event) => updateField(field.id, { value: event.target.value })}
                  />
                  <button className="icon-btn h-8 w-8 flex-none" onClick={() => removeField(field.id)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
            <div>
              <div className="text-[12.5px] font-medium text-text">数据包</div>
              <div className="mt-0.5 text-[10.5px] text-dim">
                导出项目元数据、任务、审查和备注，可选密码加密
              </div>
            </div>
            <button className="btn" onClick={() => setExportOpen(true)}>
              <FileDown size={13.5} />
              导出数据包
            </button>
          </div>
          <div className="px-5 py-4 text-[11px] leading-relaxed text-muted">
            数据包不包含原文件，换电脑时把项目文件夹一起带过去，再在项目页导入即可恢复任务、备注和审查记录。
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
            <div>
              <div className="text-[12.5px] font-medium text-text">交付记录</div>
              <div className="mt-0.5 text-[10.5px] text-dim">每次打包交付都会留一条记录</div>
            </div>
            <Archive size={15} className="text-dim" />
          </div>
          <div className="flex flex-col">
            {projectData.deliveries.length === 0 ? (
              <div className="px-5 py-6 text-center text-[11px] text-dim">
                还没有交付记录。在画布上右键文件或文件夹，选择「打包交付」。
              </div>
            ) : (
              projectData.deliveries.map((delivery) => (
                <div
                  key={delivery.id}
                  className="flex items-start gap-3 border-b border-white/[0.045] px-5 py-3 last:border-b-0"
                >
                  <Database size={14} className="mt-0.5 flex-none text-blue" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] text-text">{delivery.name}</div>
                    <div className="mt-0.5 truncate text-[10px] text-dim" title={delivery.outputPath}>
                      {delivery.fileCount} 个文件 · {formatDate(delivery.createdAt)} ·{' '}
                      {shortenPath(delivery.outputPath, 52)}
                    </div>
                  </div>
                  <button
                    className="icon-btn h-7 w-7 flex-none"
                    title="复制路径"
                    onClick={() => copyPath(delivery.outputPath)}
                  >
                    <Copy size={12.5} />
                  </button>
                  <button
                    className="icon-btn h-7 w-7 flex-none"
                    title="打开所在文件夹"
                    onClick={() => {
                      void window.tuluo
                        .revealDelivery(project.id, delivery.id)
                        .catch(() => notify('error', '无法打开交付包位置'))
                    }}
                  >
                    <FolderOpen size={12.5} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <Modal
        open={exportOpen}
        title="导出项目数据包"
        onClose={() => {
          setExportOpen(false)
          setPassword('')
        }}
        footer={
          <>
            <button className="btn" onClick={() => setExportOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={exportPackage}>
              选择位置并导出
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="text-[11.5px] leading-relaxed text-muted">
            导出项目元数据、任务、审查、备注和自定义字段。可以选择设置密码，导入时需要同一个密码。
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">密码（留空则不加密）</div>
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

      <Modal
        open={contactOpen}
        title="添加项目联系人"
        onClose={() => setContactOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setContactOpen(false)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              disabled={!contactId}
              onClick={() => {
                if (!contactId) return
                updateProjectData((data) => ({
                  ...data,
                  contacts: [
                    ...data.contacts.filter((item) => item.contactId !== contactId),
                    { contactId, role: contactRole.trim() || undefined }
                  ]
                }))
                setContactOpen(false)
              }}
            >
              添加
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <div className="mb-1.5 text-[11px] text-muted">选择联系人</div>
            <select
              className="input h-9 w-full"
              value={contactId}
              onChange={(event) => setContactId(event.target.value)}
            >
              <option value="">请选择</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                  {contact.unit ? ` · ${contact.unit}` : ''}
                </option>
              ))}
            </select>
            {contacts.length === 0 ? (
              <div className="mt-2 text-[10.5px] text-dim">
                通讯录还是空的，先到左侧「通讯录」新建人员。
              </div>
            ) : null}
          </div>
          <div>
            <div className="mb-1.5 text-[11px] text-muted">在本项目中的角色</div>
            <input
              className="input w-full"
              value={contactRole}
              placeholder="例如：业主代表 / 专家组长 / 汇报人"
              onChange={(event) => setContactRole(event.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
