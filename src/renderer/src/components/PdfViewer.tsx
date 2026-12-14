import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Loader2 } from 'lucide-react'

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

export function PdfViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [rendered, setRendered] = useState(0)
  const [pageLimit, setPageLimit] = useState(20)
  const [renderWidth, setRenderWidth] = useState(0)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let lastWidth = container.clientWidth
    let timer: ReturnType<typeof setTimeout> | null = null
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0)
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        if (Math.abs(width - lastWidth) < 6) return
        lastWidth = width
        setRenderWidth(width)
      }, 180)
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setDoc(null)
    setError(null)
    setLoading(true)
    setRendered(0)
    setPageLimit(20)

    let task: ReturnType<typeof pdfjs.getDocument> | null = null

    try {
      window.tuluo
        .readBinary(filePath)
        .then((data) => {
          if (cancelled) return
          task = pdfjs.getDocument({ data })
          return task.promise
        })
        .then((document) => {
          if (!document || cancelled) return
          setDoc(document)
          setLoading(false)
        })
        .catch((reason: unknown) => {
          if (cancelled) return
          setError(reason instanceof Error ? reason.message : 'PDF 加载失败')
          setLoading(false)
        })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'PDF 加载失败')
      setLoading(false)
    }

    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [filePath])

  useEffect(() => {
    const container = containerRef.current
    if (!doc || !container) return

    container.innerHTML = ''
    let cancelled = false
    setRendered(0)

    const render = async (): Promise<void> => {
      const available = Math.max(300, container.clientWidth - 2)
      const limit = Math.min(doc.numPages, pageLimit)
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)

      for (let pageNumber = 1; pageNumber <= limit; pageNumber += 1) {
        if (cancelled) return
        try {
          const page = await doc.getPage(pageNumber)
          const baseViewport = page.getViewport({ scale: 1 })
          const scale = available / baseViewport.width
          const viewport = page.getViewport({ scale: scale * pixelRatio })

          const canvas = document.createElement('canvas')
          canvas.className = 'pdf-page'
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = '100%'
          canvas.style.height = 'auto'

          const context = canvas.getContext('2d')
          if (!context) continue

          await page.render({ canvas, canvasContext: context, viewport }).promise
          if (cancelled) return
          container.appendChild(canvas)
          setRendered(pageNumber)
        } catch {
          if (cancelled) return
        }
      }
    }

    void render()
    return () => {
      cancelled = true
    }
  }, [doc, pageLimit, renderWidth])

  if (error) {
    return (
      <div className="w-full rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
        PDF 预览失败：{error}
      </div>
    )
  }

  return (
    <div className="w-full">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
          <Loader2 size={15} className="animate-spin" />
          正在加载 PDF…
        </div>
      ) : null}
      <div ref={containerRef} className="w-full" />
      {doc && doc.numPages > pageLimit ? (
        <div className="flex flex-col items-center gap-2 py-3">
          <div className="text-[10.5px] text-dim">
            已显示 {pageLimit} / {doc.numPages} 页
          </div>
          <button
            className="btn h-7 px-2.5 text-[10.5px]"
            onClick={() => setPageLimit((value) => value + 20)}
          >
            加载更多 20 页
          </button>
        </div>
      ) : null}
      {rendered > 0 ? <div className="h-1" /> : null}
    </div>
  )
}
