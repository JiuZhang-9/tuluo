import { useEffect, useState } from 'react'
import { Copy, ExternalLink, FolderOpen, Loader2, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon, kindMeta } from '../lib/fileIcons'
import { errorText, formatBytes, formatDate, shortenPath } from '../lib/format'
import { useAppStore } from '../store'
import { PdfViewer } from './PdfViewer'

function TextPreview({ node }: { node: FileNode }): React.JSX.Element {
  const [content, setContent] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setContent(null)
    setError(null)
    setTruncated(false)

    window.tuluo
      .readText(node.path)
      .then((result) => {
        if (cancelled) return
        const max = 400_000
        setContent(result.content.slice(0, max))
        setTruncated(result.truncated || result.content.length > max)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(errorText(reason))
      })

    return () => {
      cancelled = true
    }
  }, [node.path])

  if (error) {
    return (
      <div className="w-full rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
        无法读取文本：{error}
      </div>
    )
  }

  if (content === null) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
        <Loader2 size={15} className="animate-spin" />
        正在读取…
      </div>
    )
  }

  return (
    <div className="w-full">
      <pre className="preview-code">{content || '（空文件）'}</pre>
      {truncated ? (
        <div className="mt-2 text-center text-[10.5px] text-dim">文件较大，仅显示前 400,000 个字符</div>
      ) : null}
    </div>
  )
}

function UnsupportedPreview({ node }: { node: FileNode }): React.JSX.Element {
  const meta = kindMeta(node.kind)
  const openFile = (): void => {
    void window.tuluo.openFile(node.path).catch(() => undefined)
  }

  return (
    <div className="flex w-full flex-col items-center gap-4 rounded-xl border border-white/7 bg-white/[0.02] px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/8 bg-white/[0.03]">
        <KindIcon kind={node.kind} size={26} />
      </div>
      <div>
        <div className="text-[13px] font-medium text-text">{meta.label}暂不支持内嵌预览</div>
        <div className="mt-1.5 max-w-[260px] text-[11.5px] leading-relaxed text-muted">
          当前版本支持图片、视频、音频、PDF、文本和代码。Office、CAD、压缩包预览将在后续版本加入。
        </div>
      </div>
      <button className="btn" onClick={openFile}>
        <ExternalLink size={13.5} />
        用系统应用打开
      </button>
    </div>
  )
}

export function PreviewPanel(): React.JSX.Element | null {
  const node = useAppStore((s) => s.previewNode)
  const closePreview = useAppStore((s) => s.closePreview)
  const notify = useAppStore((s) => s.notify)

  if (!node) return null

  const meta = kindMeta(node.kind)
  const url = window.tuluo.fileUrl(node.path)

  const openFile = (): void => {
    void window.tuluo.openFile(node.path).catch((error: unknown) => notify('error', errorText(error)))
  }

  const revealFile = (): void => {
    void window.tuluo
      .revealFile(node.path)
      .catch((error: unknown) => notify('error', errorText(error)))
  }

  const copyPath = (): void => {
    void navigator.clipboard
      .writeText(node.path)
      .then(() => notify('success', '路径已复制'))
      .catch(() => notify('error', '复制失败'))
  }

  return (
    <aside className="preview-panel slide-in-right" key={node.path}>
      <div className="flex items-start gap-3 border-b border-white/[0.06] px-4 py-3">
        <div className="mt-0.5 flex-none">
          <KindIcon kind={node.kind} size={19} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[12.5px] font-medium leading-snug text-text">
            {node.name}
          </div>
          <div className="mt-1 text-[10.5px] text-dim">
            {meta.label} · {formatBytes(node.size)} · {formatDate(node.mtimeMs)}
          </div>
        </div>
        <button className="icon-btn -mr-1 -mt-1 flex-none" title="关闭预览" onClick={closePreview}>
          <X size={15} />
        </button>
      </div>

      <div className="flex items-center gap-1.5 border-b border-white/[0.06] px-3 py-2">
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={openFile}>
          <ExternalLink size={12.5} />
          打开
        </button>
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={revealFile}>
          <FolderOpen size={12.5} />
          定位
        </button>
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={copyPath}>
          <Copy size={12.5} />
          复制路径
        </button>
      </div>

      <div className="preview-body">
        {node.kind === 'image' ? (
          <img className="preview-image" src={url} alt={node.name} draggable={false} />
        ) : null}
        {node.kind === 'video' ? (
          <video
            className="max-h-full w-full rounded-lg bg-black"
            src={url}
            controls
            preload="metadata"
          />
        ) : null}
        {node.kind === 'audio' ? (
          <div className="w-full rounded-xl border border-white/7 bg-white/[0.02] p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl border border-white/8 bg-white/[0.03]">
                <KindIcon kind="audio" size={22} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[12.5px] text-text">{node.name}</div>
                <div className="mt-0.5 text-[10.5px] text-dim">音频 · {formatBytes(node.size)}</div>
              </div>
            </div>
            <audio className="w-full" src={url} controls preload="metadata" />
          </div>
        ) : null}
        {node.kind === 'pdf' ? <PdfViewer filePath={node.path} /> : null}
        {node.kind === 'text' || node.kind === 'code' ? <TextPreview node={node} /> : null}
        {!['image', 'video', 'audio', 'pdf', 'text', 'code'].includes(node.kind) ? (
          <UnsupportedPreview node={node} />
        ) : null}
      </div>

      <div
        className="truncate border-t border-white/[0.06] px-4 py-2.5 text-[10.5px] text-dim"
        title={node.path}
      >
        {shortenPath(node.path, 74)}
      </div>
    </aside>
  )
}
