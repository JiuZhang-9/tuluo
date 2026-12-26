import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { shortenPath } from '../lib/format'
import { metaForNode } from '../lib/nodeMeta'
import { useOverlayEscape } from '../lib/overlay'
import { useAppStore } from '../store'

export function SearchBox(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const searchResults = useAppStore((s) => s.searchResults)
  const searchTruncated = useAppStore((s) => s.searchTruncated)
  const searching = useAppStore((s) => s.searching)
  const runSearch = useAppStore((s) => s.runSearch)
  const clearSearch = useAppStore((s) => s.clearSearch)
  const jumpToNode = useAppStore((s) => s.jumpToNode)
  const projectData = useAppStore((s) => s.projectData)

  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [filter, setFilter] = useState<'all' | 'folder' | 'image' | 'doc' | 'cad' | 'note' | 'final'>('all')
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setText(searchQuery)
  }, [searchQuery])

  useEffect(() => {
    const handleClick = (event: MouseEvent): void => {
      if (!wrapRef.current?.contains(event.target as globalThis.Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    []
  )

  const schedule = (value: string): void => {
    setText(value)
    if (timerRef.current) clearTimeout(timerRef.current)
    if (!value.trim()) {
      clearSearch()
      setOpen(false)
      return
    }
    setOpen(true)
    timerRef.current = setTimeout(() => {
      if (currentProjectId) void runSearch(value)
    }, 220)
  }

  const pick = (node: FileNode): void => {
    setOpen(false)
    inputRef.current?.blur()
    void jumpToNode(node)
  }

  const showResults = open && text.trim().length > 0
  useOverlayEscape(showResults, () => setOpen(false), 'popup')

  const filteredResults = useMemo(() => {
    const metaMap = projectData?.nodeMeta ?? {}
    return searchResults.filter((item) => {
      const meta = metaForNode(metaMap, item)
      if (filter === 'folder') return item.isDirectory
      if (filter === 'image') return item.kind === 'image'
      if (filter === 'doc') return ['word', 'excel', 'ppt', 'pdf', 'text', 'code'].includes(item.kind)
      if (filter === 'cad') return item.kind === 'cad'
      if (filter === 'note') return Boolean(meta?.note)
      if (filter === 'final') return Boolean(meta?.finalVersion)
      return true
    })
  }, [searchResults, projectData, filter])
  const visibleResults = filteredResults.slice(0, 30)

  useEffect(() => {
    setActiveIndex(0)
  }, [text, filter, showResults])

  useEffect(() => {
    setActiveIndex((index) =>
      visibleResults.length === 0 ? 0 : Math.min(index, visibleResults.length - 1)
    )
  }, [visibleResults.length])

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-result-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const FILTERS = [
    ['all', '全部'],
    ['folder', '文件夹'],
    ['image', '图片'],
    ['doc', '文档'],
    ['cad', 'CAD'],
    ['note', '有备注'],
    ['final', '定稿']
  ] as const


  return (
    <div className="search-wrap no-drag" ref={wrapRef}>
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"
        />
        <input
          ref={inputRef}
          id="project-search-input"
          className="input w-full pl-8.5 pr-8"
          value={text}
          placeholder="搜索项目文件… (Ctrl+F)"
          title="搜索项目里的文件 · Ctrl+K 打开命令面板"
          aria-label="搜索项目文件"
          spellCheck={false}
          onChange={(event) => schedule(event.target.value)}
          onFocus={() => {
            if (text.trim()) setOpen(true)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              if (visibleResults.length > 0) {
                setActiveIndex((index) => (index + 1) % visibleResults.length)
              }
              return
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              if (visibleResults.length > 0) {
                setActiveIndex((index) => (index <= 0 ? visibleResults.length - 1 : index - 1))
              }
              return
            }
            if (event.key === 'Enter' && visibleResults.length > 0) {
              event.preventDefault()
              pick(visibleResults[activeIndex] ?? visibleResults[0])
            }
          }}
        />
        {searching ? (
          <Loader2
            size={13.5}
            className={`absolute ${text ? 'right-8' : 'right-3'} top-1/2 -translate-y-1/2 animate-spin text-dim`}
          />
        ) : null}
        {text ? (
          <button
            className="absolute right-2 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-dim hover:bg-white/8 hover:text-text"
            title="清除搜索"
            aria-label="清除搜索"
            onClick={() => {
              setText('')
              setActiveIndex(0)
              clearSearch()
              setOpen(false)
              inputRef.current?.focus()
            }}
          >
            <X size={12.5} />
          </button>
        ) : null}
      </div>

      {showResults ? (
        <div className="search-results">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2 text-[10.5px] text-dim">
            <span>
              {searching
                ? '正在搜索…'
                : `找到 ${filteredResults.length} 项${filteredResults.length > 30 ? '（显示前 30 项）' : ''}${searchTruncated ? '（已截断）' : ''}`}
            </span>
            <span>↑↓ 选择 · Enter 打开</span>
          </div>
          <div className="flex gap-1 overflow-x-auto border-b border-white/[0.05] px-2.5 py-1.5">
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                className={`badge h-[18px] flex-none cursor-pointer px-1.5 text-[9px] transition-colors ${
                  filter === value ? 'border-accent/30 bg-accent/10 text-accent' : 'hover:text-text'
                }`}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div ref={listRef} className="max-h-[320px] overflow-auto" role="listbox">
            {visibleResults.map((item, index) => (
              <div
                key={item.path}
                data-result-index={index}
                role="option"
                aria-selected={index === activeIndex}
                className={`search-result ${index === activeIndex ? 'active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => pick(item)}
                title={item.path}
              >
                <KindIcon kind={item.kind} size={14} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-text">{item.name}</div>
                  <div className="mt-0.5 truncate text-[10px] text-dim">
                    {shortenPath(item.parentPath, 52)}
                  </div>
                </div>
                {item.isDirectory ? <span className="badge flex-none">文件夹</span> : null}
              </div>
            ))}
            {!searching && filteredResults.length === 0 ? (
              <div className="px-3 py-8 text-center text-[11.5px] text-dim">没有找到匹配的文件</div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
