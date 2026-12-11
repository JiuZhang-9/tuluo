import { useEffect, useMemo, useState } from 'react'
import { File, Folder, Loader2, Search } from 'lucide-react'
import type { ArchiveEntry } from '@shared/types'
import { formatBytes, errorText } from '../../lib/format'

export function ArchiveViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    setEntries(null)
    setError(null)
    window.tuluo
      .listArchive(filePath)
      .then((result) => {
        if (cancelled) return
        setEntries(result.entries)
        setTruncated(result.truncated)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(errorText(reason))
      })
    return () => {
      cancelled = true
    }
  }, [filePath])

  const filtered = useMemo(() => {
    if (!entries) return []
    const q = query.trim().toLowerCase()
    return q ? entries.filter((entry) => entry.name.toLowerCase().includes(q)) : entries
  }, [entries, query])

  if (error) {
    return (
      <div className="w-full rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
        压缩包读取失败：{error}
      </div>
    )
  }

  if (!entries) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
        <Loader2 size={15} className="animate-spin" />
        正在读取压缩包…
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col">
      <div className="relative mb-2">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
        <input
          className="input h-8 w-full pl-8 text-[11px]"
          value={query}
          placeholder="搜索压缩包内文件…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="max-h-[58vh] overflow-auto rounded-lg border border-white/[0.06]">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center text-[11px] text-dim">没有匹配的文件</div>
        ) : (
          filtered.slice(0, 1500).map((entry) => (
            <div
              key={entry.name}
              className="flex items-center gap-2 border-b border-white/[0.04] px-3 py-1.5 last:border-b-0"
              title={entry.name}
            >
              {entry.isDirectory ? (
                <Folder size={13} className="flex-none text-amber" />
              ) : (
                <File size={13} className="flex-none text-muted" />
              )}
              <span className="min-w-0 flex-1 truncate text-[11px] text-muted">{entry.name}</span>
              {!entry.isDirectory ? (
                <span className="flex-none text-[9.5px] text-dim">{formatBytes(entry.size)}</span>
              ) : null}
            </div>
          ))
        )}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-dim">
        <span>共 {entries.length} 项</span>
        <span>{truncated ? '压缩包条目过多，仅显示前 5000 项' : '双击文件仍可用系统压缩软件解压'}</span>
      </div>
    </div>
  )
}
