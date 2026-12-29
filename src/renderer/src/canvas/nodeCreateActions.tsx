import { FileSpreadsheet, FileText, FileType, FolderPlus, Hash, StickyNote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CreateItemKind } from '@shared/types'

export interface NodeCreateAction {
  id: string
  label: string
  hint: string
  Icon: LucideIcon
  kind: CreateItemKind | 'note'
  /** 只在文件夹/项目根节点上显示（例如“新建文件夹”）。 */
  folderOnly?: boolean
}

/**
 * 节点右侧「+」菜单的数据源。
 * 新增/去掉一种新建项只需要改这里（文件类型模板在 main/file-ops.ts 的 CREATE_FILE_TEMPLATES）。
 */
export const NODE_CREATE_ACTIONS: NodeCreateAction[] = [
  {
    id: 'folder',
    label: '新建文件夹',
    hint: '在磁盘中创建子文件夹',
    Icon: FolderPlus,
    kind: 'folder',
    folderOnly: true
  },
  { id: 'docx', label: 'Word 文档', hint: '新建 .docx 文档', Icon: FileText, kind: 'docx' },
  { id: 'xlsx', label: 'Excel 表格', hint: '新建 .xlsx 表格', Icon: FileSpreadsheet, kind: 'xlsx' },
  { id: 'txt', label: '文本文档', hint: '新建 .txt 文件', Icon: FileType, kind: 'txt' },
  { id: 'md', label: 'Markdown', hint: '新建 .md 文件', Icon: Hash, kind: 'md' },
  { id: 'note', label: '便签', hint: '在节点旁添加画布便签', Icon: StickyNote, kind: 'note' }
]
