import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bold,
  BookOpen,
  Clock3,
  Code2,
  FilePlus2,
  Heading1,
  Heading2,
  History,
  Italic,
  Link2,
  List,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2
} from 'lucide-react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { ConfirmDialog, Modal } from '../components/Dialog'
import { formatRelative } from '../lib/format'
import { useCommandHandler } from '../lib/keymap'
import { useKnowledgeStore } from '../stores/knowledge'
import { useAppStore } from '../store'

export function KnowledgePage(): React.JSX.Element {
  const pages = useKnowledgeStore((s) => s.pages)
  const loaded = useKnowledgeStore((s) => s.loaded)
  const currentId = useKnowledgeStore((s) => s.currentId)
  const query = useKnowledgeStore((s) => s.query)
  const load = useKnowledgeStore((s) => s.load)
  const createPage = useKnowledgeStore((s) => s.createPage)
  const savePage = useKnowledgeStore((s) => s.savePage)
  const removePage = useKnowledgeStore((s) => s.removePage)
  const setCurrent = useKnowledgeStore((s) => s.setCurrent)
  const setQuery = useKnowledgeStore((s) => s.setQuery)
  const notify = useAppStore((s) => s.notify)

  const current = pages.find((page) => page.id === currentId) ?? null
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<'edit' | 'split' | 'preview'>('split')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const currentRef = useRef(current)
  currentRef.current = current
  const titleRef = useRef(title)
  titleRef.current = title
  const contentRef = useRef(content)
  contentRef.current = content
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  useEffect(() => {
    setTitle(current?.title ?? '')
    setContent(current?.content ?? '')
    setDirty(false)
  }, [current?.id])

  const saveNow = useCallback(async (): Promise<boolean> => {
    const page = currentRef.current
    if (!page) return false
    const snapshotTitle = titleRef.current
    const snapshotContent = contentRef.current
    setSaving(true)
    const saved = await savePage({
      id: page.id,
      title: snapshotTitle.trim() || '未命名页面',
      content: snapshotContent
    })
    setSaving(false)
    if (!saved) {
      notify('error', '保存知识库页面失败')
      return false
    }
    if (
      currentRef.current?.id === page.id &&
      titleRef.current === snapshotTitle &&
      contentRef.current === snapshotContent
    ) {
      setDirty(false)
      setTitle(saved.title)
    }
    return true
  }, [savePage, notify])

  useEffect(() => {
    if (!dirty || !current) return
    const timer = setTimeout(() => {
      void saveNow()
    }, 1500)
    return () => clearTimeout(timer)
  }, [dirty, title, content, current?.id, saveNow])

  useEffect(() => {
    return () => {
      if (dirtyRef.current) void saveNow()
    }
  }, [saveNow])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return pages
    return pages.filter(
      (page) =>
        page.title.toLowerCase().includes(q) || page.content.toLowerCase().includes(q)
    )
  }, [pages, query])

  const html = useMemo(() => {
    try {
      return DOMPurify.sanitize(marked.parse(content) as string)
    } catch {
      return '<p>内容解析失败</p>'
    }
  }, [content])

  const tree = useMemo(() => {
    const ids = new Set(pages.map((page) => page.id))
    const children = new Map<string | null, typeof pages>()
    for (const page of pages) {
      const parentId = page.parentId && ids.has(page.parentId) ? page.parentId : null
      const list = children.get(parentId) ?? []
      list.push(page)
      children.set(parentId, list)
    }
    for (const list of children.values()) {
      list.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }))
    }
    const result: Array<{ page: (typeof pages)[number]; depth: number }> = []
    const seen = new Set<string>()
    const walk = (parentId: string | null, depth: number): void => {
      for (const page of children.get(parentId) ?? []) {
        if (seen.has(page.id)) continue
        seen.add(page.id)
        result.push({ page, depth })
        walk(page.id, depth + 1)
      }
    }
    walk(null, 0)
    for (const page of pages) if (!seen.has(page.id)) result.push({ page, depth: 0 })
    return result
  }, [pages])

  const descendantIds = useMemo(() => {
    const result = new Set<string>()
    if (!current) return result
    let changed = true
    while (changed) {
      changed = false
      for (const page of pages) {
        if (
          page.parentId &&
          (page.parentId === current.id || result.has(page.parentId)) &&
          !result.has(page.id)
        ) {
          result.add(page.id)
          changed = true
        }
      }
    }
    return result
  }, [pages, current])

  const parentOptions = pages.filter(
    (page) => page.id !== current?.id && !descendantIds.has(page.id)
  )

  const insert = (before: string, after = before, placeholder = '文本'): void => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = content.slice(start, end) || placeholder
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`
    setContent(next)
    setDirty(true)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  const prefixLine = (prefix: string): void => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const lineStart = content.lastIndexOf('\n', start - 1) + 1
    const next = `${content.slice(0, lineStart)}${prefix}${content.slice(lineStart)}`
    setContent(next)
    setDirty(true)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + prefix.length, start + prefix.length)
    })
  }

  const selectPage = (id: string): void => {
    if (dirtyRef.current) void saveNow()
    setCurrent(id)
  }

  const create = (parentId: string | null = null): void => {
    void (async () => {
      if (dirtyRef.current) await saveNow()
      const page = await createPage(parentId)
      if (page) {
        setTitle(page.title)
        setContent(page.content)
        setDirty(false)
      }
    })()
  }

  useCommandHandler('knowledge.save', () => {
    if (currentRef.current) void saveNow()
  })

  useCommandHandler('knowledge.newPage', () => {
    create(null)
  })

  useCommandHandler('knowledge.find', () => {
    const input = document.getElementById('knowledge-search-input') as HTMLInputElement | null
    input?.focus()
    input?.select()
  })

  useCommandHandler('knowledge.mode.edit', () => setMode('edit'))
  useCommandHandler('knowledge.mode.split', () => setMode('split'))
  useCommandHandler('knowledge.mode.preview', () => setMode('preview'))
  useCommandHandler('knowledge.history', () => {
    if (currentRef.current) setHistoryOpen(true)
  })

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[264px] flex-none flex-col border-r border-white/[0.06]">
        <div className="flex items-center gap-2 px-3 py-3">
          <div className="relative flex-1">
            <Search size={13.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
            <input
              id="knowledge-search-input"
              className="input h-8 w-full pl-8 text-[11.5px]"
              value={query}
              placeholder="搜索页面…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button className="icon-btn h-8 w-8" title="新建页面" onClick={() => create()}>
            <Plus size={15} />
          </button>
        </div>
        <div className="flex items-center justify-between px-4 pb-1 text-[10px] text-dim">
          <span>页面 · {pages.length}</span>
          {dirty ? <span className="text-amber">未保存</span> : null}
        </div>
        <div className="scroll-area flex-1 px-2 pb-3">
          {filtered.length === 0 ? (
            <div className="px-3 py-10 text-center text-[11px] text-dim">
              {pages.length === 0 ? '还没有页面，点右上角 + 新建' : '没有匹配的页面'}
            </div>
          ) : (
            (query.trim()
              ? filtered.map((page) => ({ page, depth: 0 }))
              : tree
            ).map(({ page, depth }) => (
              <div
                key={page.id}
                style={{ paddingLeft: 10 + depth * 12 }}
                className={`group mb-1 flex cursor-pointer items-start gap-2 rounded-lg py-2 pr-2.5 ${
                  page.id === currentId ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/5'
                }`}
                onClick={() => selectPage(page.id)}
              >
                <FilePlus2 size={13} className="mt-0.5 flex-none opacity-70" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px]">{page.title}</div>
                  <div className="mt-0.5 text-[9.5px] text-dim">{formatRelative(page.updatedAt)}</div>
                </div>
                <button
                  className="icon-btn h-5 w-5 flex-none opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={(event) => {
                    event.stopPropagation()
                    setDeletingId(page.id)
                  }}
                >
                  <Trash2 size={10.5} />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!current ? (
          <div className="empty-state h-full">
            <BookOpen size={30} className="text-dim" />
            <div className="mt-3 text-[14px] text-text">知识库</div>
            <div className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-muted">
              把项目经验、技术笔记、会议纪要沉淀成页面。支持 Markdown、版本历史和全文搜索。
            </div>
            <button className="btn btn-primary mt-5" onClick={() => create()}>
              <Plus size={14} />
              新建第一页
            </button>
          </div>
        ) : (
          <>
            <div className="flex h-[54px] flex-none items-center gap-3 border-b border-white/[0.06] px-4">
              <input
                className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-text outline-none placeholder:text-dim"
                value={title}
                placeholder="页面标题"
                onChange={(event) => {
                  setTitle(event.target.value)
                  setDirty(true)
                }}
              />
              <div className="flex flex-none items-center gap-1">
                {(['edit', 'split', 'preview'] as const).map((key) => (
                  <button
                    key={key}
                    className={`badge ${mode === key ? 'border-accent/30 bg-accent/10 text-accent' : ''}`}
                    onClick={() => setMode(key)}
                  >
                    {key === 'edit' ? '编辑' : key === 'split' ? '分栏' : '预览'}
                  </button>
                ))}
                <button
                  className="btn h-7 gap-1.5 px-2.5 text-[11px]"
                  onClick={() => create(current.id)}
                  title="新建子页面"
                >
                  <FilePlus2 size={12.5} />
                  子页面
                </button>
                <button
                  className="btn h-7 gap-1.5 px-2.5 text-[11px]"
                  onClick={() => setHistoryOpen(true)}
                >
                  <History size={12.5} />
                  历史
                </button>
                <button
                  className="btn btn-primary h-7 gap-1.5 px-2.5 text-[11px]"
                  onClick={() => void saveNow()}
                  disabled={saving}
                >
                  {saving ? <Loader2 size={12.5} className="animate-spin" /> : <Save size={12.5} />}
                  保存
                </button>
              </div>
            </div>

            <div className="flex h-9 flex-none items-center gap-0.5 border-b border-white/[0.06] px-3">
              <button className="icon-btn h-7 w-7" title="标题 1" onClick={() => prefixLine('# ')}>
                <Heading1 size={13.5} />
              </button>
              <button className="icon-btn h-7 w-7" title="标题 2" onClick={() => prefixLine('## ')}>
                <Heading2 size={13.5} />
              </button>
              <button className="icon-btn h-7 w-7" title="加粗" onClick={() => insert('**')}>
                <Bold size={13.5} />
              </button>
              <button className="icon-btn h-7 w-7" title="斜体" onClick={() => insert('*')}>
                <Italic size={13.5} />
              </button>
              <button className="icon-btn h-7 w-7" title="列表" onClick={() => prefixLine('- ')}>
                <List size={13.5} />
              </button>
              <button className="icon-btn h-7 w-7" title="代码" onClick={() => insert('`')}>
                <Code2 size={13.5} />
              </button>
              <button
                className="icon-btn h-7 w-7"
                title="链接"
                onClick={() => insert('[', '](url)', '链接文字')}
              >
                <Link2 size={13.5} />
              </button>
              <select
                className="input ml-auto h-7 w-[190px] text-[10.5px]"
                value={current.parentId ?? ''}
                onChange={(event) => {
                  void (async () => {
                    if (dirty) await saveNow()
                    const saved = await savePage({
                      id: current.id,
                      parentId: event.target.value || null
                    })
                    if (saved) {
                      await load()
                      notify('success', '页面位置已更新')
                    }
                  })()
                }}
              >
                <option value="">顶层页面</option>
                {parentOptions.map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex min-h-0 flex-1">
              <textarea
                ref={textareaRef}
                className={`knowledge-editor h-full min-w-0 flex-1 resize-none border-0 bg-transparent p-5 font-mono text-[12px] leading-relaxed text-text outline-none ${
                  mode === 'preview' ? 'hidden' : ''
                }`}
                value={content}
                placeholder={'# 开始写\n\n支持 Markdown：标题、列表、表格、代码块、引用…'}
                onChange={(event) => {
                  setContent(event.target.value)
                  setDirty(true)
                }}
              />
              <div
                className={`knowledge-content scroll-area h-full min-w-0 flex-1 p-6 ${
                  mode === 'edit' ? 'hidden' : ''
                } ${mode === 'split' ? 'border-l border-white/[0.06]' : ''}`}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>

            <div className="flex h-8 flex-none items-center justify-between border-t border-white/[0.06] px-4 text-[10px] text-dim">
              <span className="flex items-center gap-1.5">
                <Clock3 size={10.5} />
                {saving ? '正在保存…' : dirty ? '修改后 1.5 秒自动保存' : `已保存 · ${formatRelative(current.updatedAt)}`}
              </span>
              <span>
                {content.length} 字符 · Ctrl+S 保存
              </span>
            </div>
          </>
        )}
      </div>

      <Modal
        open={historyOpen}
        title="版本历史"
        onClose={() => setHistoryOpen(false)}
        width={600}
      >
        {current && current.versions.length > 0 ? (
          <div className="flex max-h-[420px] flex-col gap-2 overflow-auto">
            {[...current.versions].reverse().map((version, index) => (
              <div
                key={`${version.at}-${index}`}
                className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted">{formatRelative(version.at)}</span>
                  <button
                    className="btn h-6 px-2 text-[10px]"
                    onClick={() => {
                      setTitle(version.title)
                      setContent(version.content)
                      setDirty(true)
                      setHistoryOpen(false)
                      notify('success', '已载入历史版本，保存后生效')
                    }}
                  >
                    恢复此版本
                  </button>
                </div>
                <div className="mt-1 text-[11.5px] text-text">{version.title}</div>
                <div className="mt-1 line-clamp-3 whitespace-pre-wrap text-[10.5px] leading-relaxed text-dim">
                  {version.content.slice(0, 300)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-10 text-center text-[11.5px] text-dim">还没有历史版本</div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingId)}
        title="删除页面"
        message="确定删除这个页面吗？有子页面的会一起删除，删除后不可恢复。"
        confirmText="删除"
        danger
        onClose={() => setDeletingId(null)}
        onConfirm={() => {
          if (deletingId) {
            void removePage(deletingId).then(() => notify('success', '页面已删除'))
          }
          setDeletingId(null)
        }}
      />
    </div>
  )
}
