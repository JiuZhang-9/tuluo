import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { shortenPath } from '../lib/format'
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

  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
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

  return (
    <div className="search-wrap no-drag" ref={wrapRef}>
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"
        />
        <input
          ref={inputRef}
          className="input w-full pl-8.5 pr-8"
          value={text}
          placeholder="搜索项目里的文件…"
          spellCheck={false}
          onChange={(event) => schedule(event.target.value)}
          onFocus={() => {
            if (text.trim()) setOpen(true)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
              inputRef.current?.blur()
            }
            if (event.key === 'Enter' && searchResults.length > 0) {
              pick(searchResults[0])
            }
          }}
        />
        {searching ? (
          <Loader2
            size={13.5}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-dim"
          />
        ) : text ? (
          <button
            className="absolute right-2 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-dim hover:bg-white/8 hover:text-text"
            onClick={() => {
              setText('')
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
              {searching ? '正在搜索…' : `找到 ${searchResults.length} 项${searchTruncated ? '（已截断）' : ''}`}
            </span>
            <span>Enter 打开第一项</span>
          </div>
          <div className="max-h-[320px] overflow-auto">
            {searchResults.slice(0, 30).map((item) => (
              <div
                key={item.path}
                className="search-result"
                onMouseDown={(event) => event.preventDefault()}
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
            {!searching && searchResults.length === 0 ? (
              <div className="px-3 py-8 text-center text-[11.5px] text-dim">没有找到匹配的文件</div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
