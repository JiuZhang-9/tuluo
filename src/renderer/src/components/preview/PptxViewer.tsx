import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { init } from 'pptx-preview'

export function PptxViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const container = containerRef.current
    if (!container) return
    container.innerHTML = ''

    const width = Math.max(320, Math.min(520, container.clientWidth || 400))
    let previewer: ReturnType<typeof init> | null = null
    try {
      previewer = init(container, {
        width,
        height: Math.round((width * 9) / 16),
        mode: 'list'
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'PPT 预览器初始化失败')
      setLoading(false)
      return
    }

    window.tuluo
      .readBinary(filePath)
      .then((data) => {
        if (cancelled || !previewer) return
        const buffer = data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength
        ) as ArrayBuffer
        return previewer.preview(buffer)
      })
      .then(() => {
        if (!cancelled) setLoading(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : 'PPT 加载失败')
        setLoading(false)
      })

    return () => {
      cancelled = true
      try {
        previewer?.destroy()
      } catch {
        // ignore
      }
      container.innerHTML = ''
    }
  }, [filePath])

  return (
    <div className="w-full">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
          <Loader2 size={15} className="animate-spin" />
          正在解析 PPT…
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
          PPT 预览失败：{error}
        </div>
      ) : null}
      <div
        ref={containerRef}
        className="pptx-body w-full overflow-auto rounded-lg"
        style={{ display: loading || error ? 'none' : 'block' }}
      />
    </div>
  )
}
