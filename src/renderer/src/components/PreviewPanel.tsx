import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, FolderOpen, Loader2, StickyNote, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon, kindMeta } from '../lib/fileIcons'
import { usePresence } from '../lib/presence'
import { errorText, formatBytes, formatDate, shortenPath } from '../lib/format'
import { versionGroupMembers } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { PdfViewer } from './PdfViewer'
import { PromptDialog } from './Dialog'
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
      <div className="flex w-full flex-col items-center gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-6 py-10 text-center">
        <KindIcon kind="image" size={28} />
        <div className="text-[12.5px] text-text">这张图片无法直接解码</div>
        <div className="max-w-[300px] text-[11px] leading-relaxed text-muted">
          {node.ext === 'heic' || node.ext === 'heif'
            ? 'HEIC/HEIF 需要 Windows 的「HEIF 图像扩展」和「HEVC 视频扩展」。安装后重新打开预览，或直接用系统应用打开。'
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
    <div className="flex w-full flex-col items-center gap-4 rounded-xl border border-white/7 bg-white/[0.02] px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/8 bg-white/[0.03]">
        <KindIcon kind={node.kind} size={26} />
      </div>
      <div>
        <div className="text-[13px] font-medium text-text">
          {title ?? `${meta.label}暂不支持内嵌预览`}
        </div>
        <div className="mt-1.5 max-w-[280px] text-[11.5px] leading-relaxed text-muted">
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

export function PreviewPanel({ width = 440 }: { width?: number }): React.JSX.Element | null {
  const previewNode = useAppStore((s) => s.previewNode)
  const childrenByDir = useAppStore((s) => s.childrenByDir)
  const projectData = useAppStore((s) => s.projectData)
  const closePreview = useAppStore((s) => s.closePreview)
  const previewFile = useAppStore((s) => s.previewFile)
  const setNodeMeta = useAppStore((s) => s.setNodeMeta)
  const markFinalVersion = useAppStore((s) => s.markFinalVersion)
  const notify = useAppStore((s) => s.notify)
  const [noteOpen, setNoteOpen] = useState(false)
  const lastNodeRef = useRef<FileNode | null>(null)
  if (previewNode) lastNodeRef.current = previewNode
  const node = previewNode ?? lastNodeRef.current
  const { mounted, closing } = usePresence(Boolean(previewNode), 180)

  if (!mounted || !node) return null

  const meta = kindMeta(node.kind)
  const url = window.tuluo.fileUrl(node.path)
  const nodeMeta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const siblings = childrenByDir[node.parentPath] ?? []
  const versions = versionGroupMembers(node, siblings)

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
    <aside
      className={`preview-panel ${closing ? 'is-closing' : ''}`}
      style={{ width, flexBasis: width }}
    >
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
        <button className="btn h-7 gap-1.5 px-2.5 text-[11px]" onClick={() => setNoteOpen(true)}>
          <StickyNote size={12.5} />
          备注
        </button>
        {versions.length >= 2 ? (
          <button
            className={`btn h-7 gap-1.5 px-2.5 text-[11px] ${
              nodeMeta?.finalVersion ? 'border-accent/25 bg-accent/10 text-accent' : ''
            }`}
            disabled={Boolean(nodeMeta?.finalVersion)}
            onClick={() => markFinalVersion(node, versions.map((item) => item.node))}
          >
            <CheckCircle2 size={12.5} />
            {nodeMeta?.finalVersion ? '已是定稿' : '标记定稿'}
          </button>
        ) : null}
      </div>

      {versions.length >= 2 ? (
        <div className="border-b border-white/[0.06] px-4 py-2.5">
          <div className="section-title mb-2">同组版本 · {versions.length}</div>
          <div className="flex flex-wrap gap-1.5">
            {versions.map((member) => (
              <button
                key={member.node.path}
                className={`badge ${
                  member.node.path === node.path
                    ? 'border-accent/30 bg-accent/10 text-accent'
                    : 'hover:border-white/20 hover:text-text'
                } ${member.isFinal ? 'border-accent/25 text-accent' : ''}`}
                title={member.node.name}
                onClick={() => previewFile(member.node)}
              >
                {member.label}
                {member.isFinal ? ' · 定稿' : ''}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {nodeMeta?.note ? (
        <div className="border-b border-white/[0.06] px-4 py-2.5">
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <StickyNote size={12} className="mt-0.5 flex-none text-amber/80" />
            <span className="line-clamp-3 whitespace-pre-wrap">{nodeMeta.note}</span>
          </div>
        </div>
      ) : null}

      <div className="preview-body">
        {node.kind === 'image' ? <ImagePreview node={node} /> : null}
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

      <div
        className="truncate border-t border-white/[0.06] px-4 py-2.5 text-[10.5px] text-dim"
        title={node.path}
      >
        {shortenPath(node.path, 74)}
      </div>

      <PromptDialog
        open={noteOpen}
        title={nodeMeta?.note ? '编辑备注' : '添加备注'}
        label="只保存在图络里，不会改动文件名"
        defaultValue={nodeMeta?.note ?? ''}
        placeholder="写点关于这个文件的说明…"
        confirmText="保存"
        multiline
        onClose={() => setNoteOpen(false)}
        onConfirm={(value) => setNodeMeta(node, { note: value })}
      />
    </aside>
  )
}
