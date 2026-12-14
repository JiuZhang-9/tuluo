import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  FileSearch,
  FolderOpen,
  Library,
  ListTodo,
  Loader2,
  Search,
  UserRound,
  X
} from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { errorText, formatRelative, shortenPath } from '../lib/format'
import { useKnowledgeStore } from '../stores/knowledge'
import { useLibraryStore } from '../stores/library'
import { useContactsStore } from '../stores/contacts'
import { useAppStore } from '../store'

type Scope = 'all' | 'files' | 'library' | 'knowledge' | 'tasks' | 'contacts'

export function SearchPage(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projects = useAppStore((s) => s.projects)
  const jumpToNode = useAppStore((s) => s.jumpToNode)
  const setView = useAppStore((s) => s.setView)
  const notify = useAppStore((s) => s.notify)
  const projectData = useAppStore((s) => s.projectData)
  const setProjectTab = useAppStore((s) => s.setProjectTab)
  const contactItems = useContactsStore((s) => s.items)
  const contactsLoaded = useContactsStore((s) => s.loaded)
  const loadContacts = useContactsStore((s) => s.load)
  const libraryItems = useLibraryStore((s) => s.items)
  const libraryLoaded = useLibraryStore((s) => s.loaded)
  const loadLibrary = useLibraryStore((s) => s.load)
  const pages = useKnowledgeStore((s) => s.pages)
  const knowledgeLoaded = useKnowledgeStore((s) => s.loaded)
  const loadKnowledge = useKnowledgeStore((s) => s.load)
  const setCurrentPage = useKnowledgeStore((s) => s.setCurrent)

  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [fileResults, setFileResults] = useState<FileNode[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (!libraryLoaded) void loadLibrary()
    if (!knowledgeLoaded) void loadKnowledge()
    if (!contactsLoaded) void loadContacts()
  }, [libraryLoaded, knowledgeLoaded, contactsLoaded, loadLibrary, loadKnowledge, loadContacts])

  useEffect(() => {
    if (!currentProjectId || !query.trim()) {
      setFileResults([])
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    setFileResults([])
    const timer = setTimeout(() => {
      void window.tuluo
        .search(currentProjectId, query.trim())
        .then((result) => {
          if (!cancelled) setFileResults(result.nodes)
        })
        .catch((error: unknown) => {
          if (!cancelled) notify('error', `项目搜索失败：${errorText(error)}`)
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, currentProjectId, notify])

  const q = query.trim().toLowerCase()
  const project = projects.find((item) => item.id === currentProjectId)

  const libraryResults = useMemo(() => {
    if (!q) return []
    return libraryItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.description ?? '').toLowerCase().includes(q) ||
        (item.category ?? '').toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
    )
  }, [libraryItems, q])

  const knowledgeResults = useMemo(() => {
    if (!q) return []
    return pages.filter(
      (page) =>
        page.title.toLowerCase().includes(q) || page.content.toLowerCase().includes(q)
    )
  }, [pages, q])

  const taskResults = useMemo(() => {
    if (!q) return []
    return (projectData?.tasks ?? []).filter(
      (task) =>
        task.title.toLowerCase().includes(q) ||
        (task.description ?? '').toLowerCase().includes(q)
    )
  }, [projectData, q])

  const contactResults = useMemo(() => {
    if (!q) return []
    return contactItems.filter(
      (contact) =>
        contact.name.toLowerCase().includes(q) ||
        (contact.unit ?? '').toLowerCase().includes(q) ||
        (contact.title ?? '').toLowerCase().includes(q) ||
        contact.tags.some((tag) => tag.toLowerCase().includes(q))
    )
  }, [contactItems, q])

  const total =
    fileResults.length +
    libraryResults.length +
    knowledgeResults.length +
    taskResults.length +
    contactResults.length
  const scopedTotal =
    scope === 'files'
      ? fileResults.length
      : scope === 'library'
        ? libraryResults.length
        : scope === 'knowledge'
          ? knowledgeResults.length
          : scope === 'tasks'
            ? taskResults.length
            : scope === 'contacts'
              ? contactResults.length
              : total

  const openFileResult = (node: FileNode): void => {
    setView('project')
    void jumpToNode(node)
  }

  const openLibraryItem = (id: string): void => {
    const item = libraryItems.find((entry) => entry.id === id)
    if (item?.filePath && !item.missing) {
      void window.tuluo.openFile(item.filePath).catch((error: unknown) => {
        notify('error', errorText(error))
      })
    } else {
      setView('library')
    }
  }

  const scopes: Array<[Scope, string]> = [
    ['all', '全部'],
    ['files', '项目文件'],
    ['library', '资料库'],
    ['knowledge', '知识库'],
    ['tasks', '待办'],
    ['contacts', '通讯录']
  ]

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[1000px] px-8 py-8">
        <h1 className="text-[22px] font-semibold tracking-tight text-text">全局搜索</h1>
        <p className="mt-1.5 text-[12px] text-muted">
          同时搜索当前项目文件、资料库和知识库。项目文件按文件名匹配，资料和页面按内容匹配。
        </p>

        <div className="relative mt-6">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-dim" />
          <input
            className="input h-11 w-full pl-11 text-[13px]"
            value={query}
            autoFocus
            placeholder="搜索文件名、资料名称、知识库内容…"
            onChange={(event) => setQuery(event.target.value)}
          />
          {searching ? (
            <Loader2
              size={15}
              className={`absolute ${query ? 'right-10' : 'right-4'} top-1/2 -translate-y-1/2 animate-spin text-dim`}
            />
          ) : null}
          {query ? (
            <button
              className="absolute right-3 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-dim transition-colors hover:bg-white/8 hover:text-text"
              title="清除搜索"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="mt-3 flex items-center gap-1.5">
          {scopes.map(([value, label]) => (
            <button
              key={value}
              className={`badge cursor-pointer transition-colors ${
                scope === value
                  ? 'border-accent/30 bg-accent/10 text-accent'
                  : 'hover:text-text'
              }`}
              onClick={() => setScope(value)}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-[10px] text-dim">
            {q ? `共 ${scopedTotal} 条结果${scope !== 'all' ? '（当前范围）' : ''}` : '输入关键词开始搜索'}
          </span>
        </div>

        {!currentProjectId ? (
          <div className="mt-4 rounded-lg border border-amber/20 bg-amber/[0.05] px-3 py-2.5 text-[10.5px] text-muted">
            当前没有打开项目；资料库和知识库仍可搜索，项目文件需要先打开一个项目。
          </div>
        ) : null}

        {q ? (
          <div className="mt-5 flex flex-col gap-5">
            {scope === 'all' || scope === 'files' ? (
              <section>
                <div className="mb-2 flex items-center gap-2 text-[11px] text-dim">
                  <FileSearch size={12} />
                  项目文件 · {fileResults.length}
                  {project ? <span className="text-[10px]">（{project.name}）</span> : null}
                </div>
                {searching ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    正在搜索项目文件…
                  </div>
                ) : fileResults.length === 0 ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    没有匹配的项目文件
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {fileResults.slice(0, 50).map((node) => (
                      <button
                        key={node.path}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left hover:border-white/12 hover:bg-white/[0.04]"
                        onClick={() => openFileResult(node)}
                      >
                        <KindIcon kind={node.kind} size={14} />
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-text">
                          {node.name}
                        </span>
                        <span className="max-w-[45%] truncate text-[10px] text-dim">
                          {shortenPath(node.parentPath, 48)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {scope === 'all' || scope === 'library' ? (
              <section>
                <div className="mb-2 flex items-center gap-2 text-[11px] text-dim">
                  <Library size={12} />
                  资料库 · {libraryResults.length}
                </div>
                {libraryResults.length === 0 ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    没有匹配的资料
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {libraryResults.slice(0, 50).map((item) => (
                      <button
                        key={item.id}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left hover:border-white/12 hover:bg-white/[0.04]"
                        onClick={() => openLibraryItem(item.id)}
                      >
                        <FolderOpen size={14} className="text-amber" />
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-text">
                          {item.name}
                        </span>
                        <span className="truncate text-[10px] text-dim">
                          {item.category || item.tags.join('、') || '资料'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {scope === 'all' || scope === 'knowledge' ? (
              <section>
                <div className="mb-2 flex items-center gap-2 text-[11px] text-dim">
                  <BookOpen size={12} />
                  知识库 · {knowledgeResults.length}
                </div>
                {knowledgeResults.length === 0 ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    没有匹配的页面
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {knowledgeResults.slice(0, 50).map((page) => (
                      <button
                        key={page.id}
                        className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left hover:border-white/12 hover:bg-white/[0.04]"
                        onClick={() => {
                          setCurrentPage(page.id)
                          setView('knowledge')
                        }}
                      >
                        <div className="text-[11.5px] text-text">{page.title}</div>
                        <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-dim">
                          {page.content.slice(0, 180)}
                        </div>
                        <div className="mt-1 text-[9px] text-dim">
                          更新于 {formatRelative(page.updatedAt)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {scope === 'all' || scope === 'tasks' ? (
              <section>
                <div className="mb-2 flex items-center gap-2 text-[11px] text-dim">
                  <ListTodo size={12} />
                  当前项目待办 · {taskResults.length}
                </div>
                {taskResults.length === 0 ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    没有匹配的待办
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {taskResults.slice(0, 50).map((task) => (
                      <button
                        key={task.id}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left hover:border-white/12 hover:bg-white/[0.04]"
                        onClick={() => {
                          setProjectTab('tasks')
                          setView('project')
                        }}
                      >
                        <ListTodo size={13} className="text-amber" />
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-text">
                          {task.title}
                        </span>
                        <span className="text-[9.5px] text-dim">
                          {task.status === 'done' ? '已完成' : task.dueDate || '未排期'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {scope === 'all' || scope === 'contacts' ? (
              <section>
                <div className="mb-2 flex items-center gap-2 text-[11px] text-dim">
                  <UserRound size={12} />
                  通讯录 · {contactResults.length}
                </div>
                {contactResults.length === 0 ? (
                  <div className="rounded-lg border border-white/6 px-3 py-3 text-[11px] text-dim">
                    没有匹配的联系人
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {contactResults.slice(0, 50).map((contact) => (
                      <button
                        key={contact.id}
                        className="flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-left hover:border-white/12 hover:bg-white/[0.04]"
                        onClick={() => setView('contacts')}
                      >
                        <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-blue/15 text-[9px] font-semibold text-blue">
                          {contact.name.slice(0, 2)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[11.5px] text-text">
                          {contact.name}
                        </span>
                        <span className="truncate text-[9.5px] text-dim">
                          {contact.unit || contact.title || '联系人'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : null}
          </div>
        ) : (
          <div className="empty-state mt-6">
            <Search size={28} className="text-dim" />
            <div className="mt-3 text-[13px] text-text">输入关键词开始搜索</div>
            <div className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-muted">
              可以搜项目里的文件名，也可以搜资料库的名称/标签/说明，以及知识库页面的正文。
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
