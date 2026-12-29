import { useEffect, useRef, useState } from 'react'
import { renderAsync } from 'docx-preview'
import { Loader2 } from 'lucide-react'

export function DocxViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const bodyRef = useRef<HTMLDivElement>(null)
  const styleRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setError(null)
    setLoading(true)
    const body = bodyRef.current
    if (!body) return

    body.innerHTML = ''
    window.tuluo
      .readBinary(filePath)
      .then(async (data) => {
        if (cancelled || !bodyRef.current) return
        const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
        await renderAsync(new Blob([buffer]), bodyRef.current, styleRef.current ?? undefined, {
          breakPages: true,
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          useBase64URL: true,
          experimental: true
        })
        if (!cancelled) setLoading(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : 'Word 文档加载失败')
        setLoading(false)
      })

    return () => {
      cancelled = true
      if (body) body.innerHTML = ''
    }
  }, [filePath])

  return (
    <div className="w-full">
      <div ref={styleRef} />
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
          <Loader2 size={15} className="animate-spin" />
          正在解析 Word 文档…
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
          Word 预览失败：{error}
        </div>
      ) : null}
      <div
        ref={bodyRef}
        className="docx-body w-full overflow-x-auto rounded-lg bg-[#ffffff] text-[#1c212b]"
        style={{ display: loading || error ? 'none' : 'block' }}
      />
    </div>
  )
}
