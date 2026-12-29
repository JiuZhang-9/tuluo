import {
  AppWindow,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType,
  FileVideo
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { DirFilterKey } from '../store'

export interface DirFilterOption {
  id: DirFilterKey
  label: string
  Icon: LucideIcon
}

export const DIR_FILTER_OPTIONS: DirFilterOption[] = [
  { id: 'doc', label: '筛选文档', Icon: FileText },
  { id: 'sheet', label: '筛选表格', Icon: FileSpreadsheet },
  { id: 'pdf', label: '筛选PDF', Icon: FileType },
  { id: 'image', label: '筛选图片', Icon: FileImage },
  { id: 'video', label: '筛选视频', Icon: FileVideo },
  { id: 'audio', label: '筛选音乐', Icon: FileAudio },
  { id: 'app', label: '筛选应用程序', Icon: AppWindow }
]
