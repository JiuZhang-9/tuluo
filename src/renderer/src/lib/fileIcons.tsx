import type { JSX } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AppWindow,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  PenTool,
  Presentation
} from 'lucide-react'
import type { NodeKind } from '@shared/types'

interface KindMeta {
  label: string
  color: string
  Icon: LucideIcon
}

const META: Record<NodeKind, KindMeta> = {
  folder: { label: '文件夹', color: 'var(--warning)', Icon: Folder },
  image: { label: '图片', color: 'var(--danger)', Icon: FileImage },
  video: { label: '视频', color: 'var(--accent-2)', Icon: FileVideo },
  audio: { label: '音频', color: 'var(--branch-4)', Icon: FileAudio },
  pdf: { label: 'PDF', color: '#ff6b6b', Icon: FileText },
  word: { label: '文档', color: 'var(--accent)', Icon: FileText },
  excel: { label: '表格', color: 'var(--success)', Icon: FileSpreadsheet },
  ppt: { label: '演示', color: 'var(--warning)', Icon: Presentation },
  text: { label: '文本', color: '#9aa2b3', Icon: FileText },
  code: { label: '代码', color: 'var(--branch-4)', Icon: FileCode2 },
  archive: { label: '压缩包', color: '#e0b15e', Icon: FileArchive },
  cad: { label: 'CAD 图纸', color: 'var(--accent-2)', Icon: PenTool },
  app: { label: '应用程序', color: 'var(--accent)', Icon: AppWindow },
  other: { label: '文件', color: 'var(--text-muted)', Icon: File }
}

export function kindMeta(kind: NodeKind): KindMeta {
  return META[kind] ?? META.other
}

export function KindIcon({
  kind,
  size = 15,
  className,
  color
}: {
  kind: NodeKind
  size?: number
  className?: string
  color?: string
}): JSX.Element {
  const meta = kindMeta(kind)
  const Icon = meta.Icon
  return <Icon size={size} strokeWidth={1.8} className={className} style={{ color: color ?? meta.color }} />
}
