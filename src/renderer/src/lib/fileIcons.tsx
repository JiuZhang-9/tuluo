import type { JSX } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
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
  folder: { label: '文件夹', color: '#f0b86e', Icon: Folder },
  image: { label: '图片', color: '#ff7b8a', Icon: FileImage },
  video: { label: '视频', color: '#c792ea', Icon: FileVideo },
  audio: { label: '音频', color: '#5ee0d8', Icon: FileAudio },
  pdf: { label: 'PDF', color: '#ff6b6b', Icon: FileText },
  word: { label: '文档', color: '#6ea8fe', Icon: FileText },
  excel: { label: '表格', color: '#3ddc97', Icon: FileSpreadsheet },
  ppt: { label: '演示', color: '#f0b86e', Icon: Presentation },
  text: { label: '文本', color: '#9aa2b3', Icon: FileText },
  code: { label: '代码', color: '#5ee0d8', Icon: FileCode2 },
  archive: { label: '压缩包', color: '#e0b15e', Icon: FileArchive },
  cad: { label: 'CAD 图纸', color: '#c792ea', Icon: PenTool },
  other: { label: '文件', color: '#8a91a3', Icon: File }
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
