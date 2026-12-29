import { Archive, Copy, ExternalLink, Info, Terminal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FileNode } from '@shared/types'
import { useAppStore } from '../store'

export interface NodeContextActionHelpers {
  openInfo: (node: FileNode) => void
}

export interface NodeContextAction {
  id: string
  label: string
  hint?: string
  Icon: LucideIcon
  visible: (node: FileNode) => boolean
  run: (node: FileNode, helpers: NodeContextActionHelpers) => void | Promise<void>
}

function reportError(error: unknown, fallback: string): void {
  useAppStore
    .getState()
    .notify('error', error instanceof Error && error.message ? error.message : fallback)
}

/**
 * 手动补齐的常用右键项（不调用 Windows 原生菜单）。
 * 加/删一个常用功能只需要在下面数组里增删一个对象。
 */
export const NODE_CONTEXT_ACTIONS: NodeContextAction[] = [
  {
    id: 'open-with',
    label: '打开方式…',
    hint: '选择其他应用打开此文件',
    Icon: ExternalLink,
    visible: (node) => !node.isDirectory,
    run: (node) => {
      void window.tuluo
        .openWith(node.path)
        .catch((error: unknown) => reportError(error, '打开方式失败'))
    }
  },
  {
    id: 'duplicate',
    label: '创建副本',
    hint: '在当前文件夹复制一份「名称 - 副本」，不修改原文件',
    Icon: Copy,
    visible: (node) => Boolean(node.parentPath),
    run: async (node) => {
      await useAppStore.getState().duplicateNode(node)
    }
  },
  {
    id: 'compress',
    label: '压缩为 ZIP',
    hint: '使用图络内置 ZIP 压缩（archiver，最高压缩级别 level 9），不调用 Windows 系统压缩对话框',
    Icon: Archive,
    visible: (node) => Boolean(node.parentPath),
    run: async (node) => {
      await useAppStore.getState().compressNode(node)
    }
  },
  {
    id: 'terminal',
    label: '在终端中打开',
    Icon: Terminal,
    visible: (node) => node.isDirectory,
    run: (node) => {
      void window.tuluo
        .openTerminal(node.path)
        .catch((error: unknown) => reportError(error, '打开终端失败'))
    }
  },
  {
    id: 'info',
    label: '属性…',
    Icon: Info,
    visible: () => true,
    run: (node, helpers) => {
      helpers.openInfo(node)
    }
  }
]
