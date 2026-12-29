import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import * as XLSX from 'xlsx'
import DOMPurify from 'dompurify'

export function XlsxViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null)
  const [active, setActive] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setWorkbook(null)
    setError(null)
    window.tuluo
      .readBinary(filePath)
      .then((data) => {
        if (cancelled) return
        const book = XLSX.read(data, { type: 'array' })
        setWorkbook(book)
        setActive(book.SheetNames[0] ?? '')
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : '表格加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [filePath])

  const html = useMemo(() => {
    if (!workbook || !active) return ''
    const sheet = workbook.Sheets[active]
    if (!sheet) return ''
    return DOMPurify.sanitize(
      XLSX.utils.sheet_to_html(sheet, { id: 'tuluo-sheet', editable: false })
    )
  }, [workbook, active])

  if (error) {
    return (
      <div className="w-full rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
        表格预览失败：{error}
      </div>
    )
  }

  if (!workbook) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
        <Loader2 size={15} className="animate-spin" />
        正在解析表格…
      </div>
    )
  }

  return (
    <div className="w-full">
      {workbook.SheetNames.length > 1 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {workbook.SheetNames.map((name) => (
            <button
              key={name}
              className={`badge ${name === active ? 'border-accent/30 bg-accent/10 text-accent' : ''}`}
              onClick={() => setActive(name)}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}
      <div
        className="xlsx-body max-h-full w-full overflow-auto rounded-lg bg-[#ffffff] p-1 text-[#1c212b]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}
