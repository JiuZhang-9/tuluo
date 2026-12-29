import { useEffect, useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon, kindMeta } from '../lib/fileIcons'
import { errorText, formatBytes } from '../lib/format'
import { PdfViewer } from './PdfViewer'
import { DocxViewer } from './preview/DocxViewer'
import { XlsxViewer } from './preview/XlsxViewer'
import { PptxViewer } from './preview/PptxViewer'
import { DxfViewer } from './preview/DxfViewer'
import { ArchiveViewer } from './preview/ArchiveViewer'

function ImagePreview({ node }: { node: FileNode }): React.JSX.Element {
  const [error, setError] = useState(false)
  const url = window.tuluo.fileUrl(node.path)

  if (error) {
    return (
      <div className="proj-preview-message">
        <KindIcon kind="image" size={28} />
        <div className="text-[13px] font-medium text-text">这张图片无法直接解码</div>
        <div className="max-w-[320px] text-[12px] leading-relaxed text-muted">
          {node.ext === 'heic' || node.ext === 'heif'
            ? 'HEIC/HEIF 需要 Windows 的「HEIF 图像扩展」和「HEVC 视频扩展」。安装后重新打开预览，或直接用系统应用打开。'
            : node.ext === 'psd' || node.ext === 'psb'
              ? 'PSD/PSB 是 Photoshop 工程文件，无法直接在这里解码预览，可以用系统应用或 Photoshop 打开。'
              : '可以尝试用系统应用打开这张图片。'}
        </div>
        <button className="btn" onClick={() => void window.tuluo.openFile(node.path).catch(() => undefined)}>
          用系统应用打开
        </button>
      </div>
    )
  }

  return (
    <img
      className="preview-image"
      src={url}
      alt={node.name}
      draggable={false}
      onError={() => setError(true)}
    />
  )
}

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
    return <div className="proj-preview-message text-rose">无法读取文本：{error}</div>
  }

  if (content === null) {
    return (
      <div className="proj-preview-message">
        <Loader2 size={16} className="animate-spin" />
        正在读取…
      </div>
    )
  }

  return (
    <div className="w-full">
      <pre className="preview-code">{content || '（空文件）'}</pre>
      {truncated ? (
        <div className="mt-2 text-center text-[11px] text-dim">文件较大，仅显示前 400,000 个字符</div>
      ) : null}
    </div>
  )
}

function UnsupportedPreview({
  node,
  title,
  description
}: {
  node: FileNode
  title?: string
  description?: string
}): React.JSX.Element {
  const meta = kindMeta(node.kind)
  const openFile = (): void => {
    void window.tuluo.openFile(node.path).catch(() => undefined)
  }

  return (
    <div className="proj-preview-message">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-raised">
        <KindIcon kind={node.kind} size={26} />
      </div>
      <div>
        <div className="text-[13px] font-medium text-text">
          {title ?? `${meta.label}暂不支持内嵌预览`}
        </div>
        <div className="mt-1.5 max-w-[320px] text-[12px] leading-relaxed text-muted">
          {description ??
            '当前版本支持图片、视频、音频、PDF、Word、Excel、PPT、DXF 和文本。压缩包等类型可以直接用系统应用打开。'}
        </div>
      </div>
      <button className="btn" onClick={openFile}>
        <ExternalLink size={13.5} />
        用系统应用打开
      </button>
    </div>
  )
}

/** Renders the actual preview for any supported FileNode. Shared by dock and right inspector. */
export function FilePreviewBody({ node }: { node: FileNode }): React.JSX.Element {
  const url = window.tuluo.fileUrl(node.path)
  return (
    <div className="preview-body">
      {node.kind === 'image' ? <ImagePreview node={node} /> : null}
      {node.kind === 'video' ? (
        <video className="max-h-full w-full rounded-lg bg-black" src={url} controls preload="metadata" />
      ) : null}
      {node.kind === 'audio' ? (
        <div className="w-full max-w-[460px] rounded-xl border border-line bg-raised p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-panel">
              <KindIcon kind="audio" size={22} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium text-text">{node.name}</div>
              <div className="mt-0.5 text-[11px] text-dim">音频 · {formatBytes(node.size)}</div>
            </div>
          </div>
          <audio className="w-full" src={url} controls preload="metadata" />
        </div>
      ) : null}
      {node.kind === 'pdf' ? <PdfViewer filePath={node.path} /> : null}
      {node.kind === 'text' || node.kind === 'code' ? <TextPreview node={node} /> : null}
      {node.kind === 'word' && node.ext === 'docx' ? <DocxViewer filePath={node.path} /> : null}
      {node.kind === 'word' && node.ext !== 'docx' ? (
        <UnsupportedPreview
          node={node}
          title="旧版 Word 文档暂不支持内嵌预览"
          description="请用系统 Word 打开，或另存为 .docx 后再预览。"
        />
      ) : null}
      {node.kind === 'excel' ? <XlsxViewer filePath={node.path} /> : null}
      {node.kind === 'ppt' && node.ext === 'pptx' ? <PptxViewer filePath={node.path} /> : null}
      {node.kind === 'ppt' && node.ext !== 'pptx' ? (
        <UnsupportedPreview
          node={node}
          title="旧版 PPT 暂不支持内嵌预览"
          description="请用系统 PowerPoint / WPS 打开，或另存为 .pptx 后再预览。"
        />
      ) : null}
      {node.kind === 'cad' && node.ext === 'dxf' ? <DxfViewer filePath={node.path} /> : null}
      {node.kind === 'archive' && node.ext === 'zip' ? <ArchiveViewer filePath={node.path} /> : null}
      {node.kind === 'cad' && node.ext !== 'dxf' ? (
        <UnsupportedPreview
          node={node}
          title="DWG 图纸暂不支持内嵌预览"
          description="可以先用 CAD 软件另存为 DXF，图络支持 DXF 预览；或者直接用系统 CAD 打开这个 DWG。"
        />
      ) : null}
      {!['image', 'video', 'audio', 'pdf', 'text', 'code', 'word', 'excel', 'ppt', 'cad'].includes(
        node.kind
      ) && !(node.kind === 'archive' && node.ext === 'zip') ? (
        <UnsupportedPreview node={node} />
      ) : null}
    </div>
  )
}
