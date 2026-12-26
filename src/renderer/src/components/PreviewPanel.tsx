import { useRef, useState } from 'react'
import { CheckCircle2, Copy, ExternalLink, FolderOpen, StickyNote, X } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { KindIcon } from '../lib/fileIcons'
import { usePresence } from '../lib/presence'
import { errorText, formatBytes, formatDate } from '../lib/format'
import { versionGroupMembers } from '../lib/versions'
import { metaForNode } from '../lib/nodeMeta'
import { useAppStore } from '../store'
import { FilePreviewBody } from './FilePreviewBody'
import { PromptDialog } from './Dialog'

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

  const nodeMeta = projectData ? metaForNode(projectData.nodeMeta, node) : undefined
  const siblings = childrenByDir[node.parentPath] ?? []
  const versions = versionGroupMembers(node, siblings)
  const versionIndex = versions.findIndex((member) => member.node.path === node.path)
  const parentName = node.parentPath.split(/[\\/]/).filter(Boolean).pop() ?? '项目根目录'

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
      className={`proj-inspector ${closing ? 'is-closing' : ''}`}
      style={{ width }}
      aria-label="选中文件预览与属性"
    >
      <div className="proj-insp-top">
        <span>已选文件 · 预览</span>
        <span className="proj-insp-top-right">
          <kbd>P</kbd>
          <button className="icon-btn" title="关闭预览 (Esc)" onClick={closePreview}>
            <X size={15} />
          </button>
        </span>
      </div>

      <div className="proj-insp-file">
        <span className="proj-insp-tile" aria-hidden="true">
          <KindIcon kind={node.kind} size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="proj-insp-title" title={node.name}>
            {node.name}
          </div>
          <div className="proj-insp-path" title={node.path}>
            {node.path}
          </div>
        </div>
      </div>

      <div className="proj-insp-badges">
        {nodeMeta?.finalVersion ? <span className="proj-tag ok">定稿</span> : null}
        {versions.length >= 2 ? (
          <span className="proj-tag mono">
            版本 {versionIndex >= 0 ? versionIndex + 1 : 1} / {versions.length}
          </span>
        ) : (
          <span className="proj-tag">{formatDate(node.mtimeMs)}</span>
        )}
      </div>

      <div className="proj-insp-meta">
        <div>
          <div className="k">类型</div>
          <div className="v">{node.isDirectory ? '文件夹' : node.ext ? node.ext.toUpperCase() : '文件'}</div>
        </div>
        <div>
          <div className="k">大小</div>
          <div className="v mono">{formatBytes(node.size)}</div>
        </div>
        <div>
          <div className="k">修改时间</div>
          <div className="v mono">{formatDate(node.mtimeMs)}</div>
        </div>
        <div>
          <div className="k">所在文件夹</div>
          <div className="v" title={node.parentPath}>
            {parentName}
          </div>
        </div>
      </div>

      {versions.length >= 2 ? (
        <div className="proj-insp-versions">
          <div className="proj-insp-section-head">
            <span>同组版本 · {versions.length}</span>
            <button
              className="proj-mini-link"
              disabled={Boolean(nodeMeta?.finalVersion)}
              onClick={() => markFinalVersion(node, versions.map((item) => item.node))}
            >
              <CheckCircle2 size={12} />
              {nodeMeta?.finalVersion ? '已是定稿' : '标记定稿'}
            </button>
          </div>
          <div className="proj-version-chips">
            {versions.map((member) => (
              <button
                key={member.node.path}
                className={`proj-version-chip ${member.node.path === node.path ? 'active' : ''}`}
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
        <div className="proj-insp-note">
          <StickyNote size={12.5} />
          <span>{nodeMeta.note}</span>
        </div>
      ) : null}

      <div className="proj-preview-frame proj-insp-preview">
        <FilePreviewBody node={node} />
      </div>

      <div className="proj-insp-actions">
        <button className="proj-primary-btn" onClick={openFile}>
          打开文件 <kbd>Enter</kbd>
        </button>
        <button className="proj-icon-btn" title="在文件夹中显示" onClick={revealFile}>
          <FolderOpen size={15} />
        </button>
        <button className="proj-icon-btn" title="复制路径" onClick={copyPath}>
          <Copy size={14.5} />
        </button>
        <button className="proj-icon-btn" title="编辑备注 (N)" onClick={() => setNoteOpen(true)}>
          <StickyNote size={14.5} />
        </button>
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
