import { useEffect } from 'react'
import type { FileNode } from '@shared/types'
import { useAppStore, type ViewName } from '../store'
import { useAppearance, type DockPosition, type ThemeChoice } from '../stores/appearance'
import { hasOpenOverlay } from './overlay'

export type CommandScope = 'global' | 'project' | 'canvas' | 'knowledge' | 'tasks' | 'reviews' | 'timeline'

export interface CommandDef {
  id: string
  title: string
  group: string
  keys?: string[]
  aliases?: string[]
  scope: CommandScope
  allowInInput?: boolean
  allowInOverlay?: boolean
  allowOnInteractive?: boolean
  allowRepeat?: boolean
  when?: () => boolean
  enabled?: () => boolean
  disabledReason?: () => string
  run?: () => void | Promise<void>
}

const NAV_ITEMS: Array<{ view: ViewName; title: string; digit: string }> = [
  { view: 'home', title: '工作台', digit: 'Digit1' },
  { view: 'projects', title: '项目', digit: 'Digit2' },
  { view: 'search', title: '全局搜索', digit: 'Digit3' },
  { view: 'trash', title: '回收站', digit: 'Digit4' },
  { view: 'library', title: '资料库', digit: 'Digit5' },
  { view: 'knowledge', title: '知识库', digit: 'Digit6' },
  { view: 'map', title: '项目地图', digit: 'Digit7' },
  { view: 'contacts', title: '通讯录', digit: 'Digit8' },
  { view: 'agent', title: '智能体', digit: 'Digit9' }
]

const inProject = (): boolean => useAppStore.getState().view === 'project'
const inCanvas = (): boolean => {
  const state = useAppStore.getState()
  return state.view === 'project' && state.projectTab === 'canvas' && Boolean(state.currentProjectId)
}
const inProjectTab = (tab: 'tasks' | 'reviews' | 'timeline' | 'info' | 'canvas'): boolean => {
  const state = useAppStore.getState()
  return state.view === 'project' && state.projectTab === tab && Boolean(state.currentProjectId)
}

export const KEYMAP_OVERRIDES_KEY = 'tuluo.keymap.overrides'
type KeyOverrides = Record<string, string[]>

function loadStoredOverrides(): KeyOverrides {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(KEYMAP_OVERRIDES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const result: KeyOverrides = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue
      const keys = value.filter((item): item is string => typeof item === 'string' && item.length > 0)
      if (keys.length > 0) result[id] = keys
    }
    return result
  } catch {
    return {}
  }
}

let keyOverrides: KeyOverrides = loadStoredOverrides()

function persistOverrides(): void {
  if (typeof window === 'undefined') return
  try {
    if (Object.keys(keyOverrides).length === 0) {
      window.localStorage.removeItem(KEYMAP_OVERRIDES_KEY)
    } else {
      window.localStorage.setItem(KEYMAP_OVERRIDES_KEY, JSON.stringify(keyOverrides))
    }
  } catch {
    // ignore storage failures
  }
}

const findSelectedFolder = (): FileNode | null => {
  const state = useAppStore.getState()
  if (state.selectedPaths.length !== 1) return null
  const path = state.selectedPaths[0]
  if (state.rootNode?.isDirectory && state.rootNode.path === path) return state.rootNode
  for (const list of [...Object.values(state.childrenByDir), ...Object.values(state.pinnedByDir)]) {
    const found = list.find((node) => node.path === path && node.isDirectory)
    if (found) return found
  }
  return null
}

export const COMMANDS: CommandDef[] = [
  // ---------- 全局 ----------
  {
    id: 'global.palette',
    title: '打开命令面板',
    group: '全局',
    keys: ['Mod+KeyK'],
    aliases: ['命令', 'command', 'palette', '搜索', 'cmd'],
    scope: 'global',
    allowInInput: true,
    allowInOverlay: true,
    allowOnInteractive: true,
    run: () => undefined
  },
  {
    id: 'global.search',
    title: '全局搜索',
    group: '全局',
    keys: ['Mod+Shift+KeyF'],
    aliases: ['搜索', 'search'],
    scope: 'global',
    allowInInput: true,
    run: () => useAppStore.getState().setView('search')
  },
  {
    id: 'global.help',
    title: '快捷键与操作帮助',
    group: '全局',
    keys: ['F1', 'Shift+Slash'],
    aliases: ['帮助', '快捷键', 'help', 'shortcut'],
    scope: 'global',
    allowInInput: true,
    allowInOverlay: true,
    allowOnInteractive: true,
    run: () => undefined
  },
  {
    id: 'global.settings',
    title: '打开设置',
    group: '全局',
    keys: ['Mod+Comma'],
    aliases: ['设置', 'settings', 'preferences', '主题'],
    scope: 'global',
    allowInInput: true,
    run: () => useAppStore.getState().openSettings()
  },
  {
    id: 'global.toggleRail',
    title: '展开 / 收起侧边栏',
    group: '全局',
    keys: ['Mod+KeyB'],
    aliases: ['侧边栏', '导航栏', 'sidebar', 'rail', 'Ctrl+B'],
    scope: 'global',
    allowInInput: true,
    run: () => useAppearance.getState().toggleRail()
  },
  {
    id: 'global.back',
    title: '返回上一级 / 返回',
    group: '全局',
    keys: ['Alt+ArrowLeft'],
    aliases: ['返回', '上一级', 'back'],
    scope: 'global',
    run: () => {
      const state = useAppStore.getState()
      if (state.view === 'project' && state.projectTab === 'canvas' && state.focusDir) {
        state.focusUp()
        return
      }
      if (state.view === 'project') {
        state.setView('projects')
        return
      }
      if (state.view !== 'home') state.setView('home')
    }
  },
  {
    id: 'global.undo',
    title: '撤销',
    group: '全局',
    keys: ['Mod+KeyZ'],
    aliases: ['撤销', 'undo'],
    scope: 'global',
    when: () => useAppStore.getState().view === 'project',
    enabled: () => useAppStore.getState().undoStack.length > 0,
    disabledReason: () => '没有可撤销的操作',
    run: () => useAppStore.getState().undo()
  },
  {
    id: 'global.redo',
    title: '重做',
    group: '全局',
    keys: ['Mod+KeyY', 'Mod+Shift+KeyZ'],
    aliases: ['重做', 'redo'],
    scope: 'global',
    when: () => useAppStore.getState().view === 'project',
    enabled: () => useAppStore.getState().redoStack.length > 0,
    disabledReason: () => '没有可重做的操作',
    run: () => useAppStore.getState().redo()
  },

  // ---------- 导航 ----------
  ...NAV_ITEMS.map((item): CommandDef => ({
    id: `nav.${item.view}`,
    title: `前往${item.title}`,
    group: '导航',
    keys: [`Alt+${item.digit}`],
    aliases: [item.title, item.view],
    scope: 'global',
    run: () =>
      item.view === 'projects'
        ? useAppStore.getState().showProjectOrList()
        : useAppStore.getState().setView(item.view)
  })),

  // ---------- 外观与布局 ----------
  ...[
    ['system', '跟随系统'],
    ['maquette', '白模 Maquette'],
    ['sonar', '声呐 Sonar'],
    ['folio', '案卷 Folio']
  ].map(([value, title]): CommandDef => ({
    id: `theme.${value}`,
    title: `外观主题：${title}`,
    group: '外观',
    aliases: ['主题', 'theme', '外观', title],
    scope: 'global',
    enabled: () => useAppearance.getState().theme !== value,
    disabledReason: () => '当前已是这个主题',
    run: () => useAppearance.getState().setTheme(value as ThemeChoice)
  })),
  {
    id: 'layout.dock.bottom',
    title: '详情栏位置：底部',
    group: '外观',
    aliases: ['详情栏', '底栏', 'dock', '底部'],
    scope: 'global',
    enabled: () => useAppearance.getState().dock !== 'bottom',
    disabledReason: () => '详情栏已在底部',
    run: () => useAppearance.getState().setDock('bottom' as DockPosition)
  },
  {
    id: 'layout.dock.right',
    title: '详情栏位置：右侧',
    group: '外观',
    aliases: ['详情栏', '右侧栏', 'dock', '右侧'],
    scope: 'global',
    enabled: () => useAppearance.getState().dock !== 'right',
    disabledReason: () => '详情栏已在右侧',
    run: () => useAppearance.getState().setDock('right' as DockPosition)
  },
  {
    id: 'canvas.view.map',
    title: '画布视图：导图',
    group: '画布',
    aliases: ['导图', '思维导图', 'map'],
    scope: 'canvas',
    enabled: () => useAppearance.getState().canvasView !== 'map',
    disabledReason: () => '当前已是导图视图',
    run: () => useAppearance.getState().setCanvasView('map')
  },
  {
    id: 'canvas.view.tree',
    title: '画布视图：文件树',
    group: '画布',
    aliases: ['文件树', 'tree', '列表'],
    scope: 'canvas',
    enabled: () => useAppearance.getState().canvasView !== 'tree',
    disabledReason: () => '当前已是文件树视图',
    run: () => useAppearance.getState().setCanvasView('tree')
  },

  // ---------- 项目标签 ----------
  ...[
    ['canvas', '画布', 'Digit1'],
    ['tasks', '任务', 'Digit2'],
    ['reviews', '审查', 'Digit3'],
    ['timeline', '时间线', 'Digit4'],
    ['info', '信息', 'Digit5'],
    ['bookmarks', '书签', 'Digit6']
  ].map(([tab, title, digit]): CommandDef => ({
    id: `project.tab.${tab}`,
    title: `切换到${title}`,
    group: '项目',
    keys: [`Mod+${digit}`],
    aliases: [title, '标签', 'tab'],
    scope: 'project',
    when: inProject,
    enabled: () => useAppStore.getState().projectTab !== tab,
    disabledReason: () => `当前已在${title}`,
    run: () =>
      useAppStore
        .getState()
        .setProjectTab(tab as 'canvas' | 'tasks' | 'reviews' | 'timeline' | 'info' | 'bookmarks')
  })),
  {
    id: 'tab.next',
    title: '切换到下一个项目标签页',
    group: '项目',
    keys: ['Mod+Tab'],
    aliases: ['下一个标签', 'next tab', '切换项目'],
    scope: 'global',
    allowInInput: true,
    when: () => useAppStore.getState().tabs.length > 1,
    run: () => useAppStore.getState().cycleTab(1)
  },
  {
    id: 'tab.prev',
    title: '切换到上一个项目标签页',
    group: '项目',
    keys: ['Mod+Shift+Tab'],
    aliases: ['上一个标签', 'previous tab', '切换项目'],
    scope: 'global',
    allowInInput: true,
    when: () => useAppStore.getState().tabs.length > 1,
    run: () => useAppStore.getState().cycleTab(-1)
  },
  {
    id: 'tab.close',
    title: '关闭当前项目标签页',
    group: '项目',
    keys: ['Mod+KeyW'],
    aliases: ['关闭标签', 'close tab'],
    scope: 'global',
    allowInInput: true,
    when: () => {
      const state = useAppStore.getState()
      return Boolean(
        state.currentProjectId &&
          state.tabs.some((tab) => tab.projectId === state.currentProjectId)
      )
    },
    run: () => {
      const state = useAppStore.getState()
      if (state.currentProjectId) void state.closeTab(state.currentProjectId)
    }
  },
  {
    id: 'project.search.focus',
    title: '搜索项目文件',
    group: '项目',
    keys: ['Mod+KeyF'],
    aliases: ['搜索', '查找', 'find'],
    scope: 'project',
    when: inProject,
    allowInInput: true,
    run: () => {
      const input = document.getElementById('project-search-input') as HTMLInputElement | null
      input?.focus()
      input?.select()
    }
  },
  {
    id: 'project.newFolder',
    title: '新建文件夹',
    group: '项目',
    keys: ['Mod+KeyN', 'Mod+Shift+KeyN'],
    aliases: ['新建', '文件夹', 'folder'],
    scope: 'project',
    when: inCanvas
  },
  {
    id: 'project.rename',
    title: '重命名选中项',
    group: '项目',
    keys: ['F2'],
    aliases: ['重命名', 'rename', '改名'],
    scope: 'project',
    when: inCanvas,
    enabled: () => useAppStore.getState().selectedPaths.length === 1,
    disabledReason: () => '请先在画布中选中 1 个项目'
  },
  {
    id: 'project.delete',
    title: '删除选中项到回收站',
    group: '项目',
    keys: ['Delete'],
    aliases: ['删除', 'delete', 'trash'],
    scope: 'project',
    when: inCanvas,
    enabled: () => useAppStore.getState().selectedPaths.length > 0,
    disabledReason: () => '请先在画布中选中项目'
  },
  {
    id: 'project.note',
    title: '给选中项写备注',
    group: '项目',
    keys: ['KeyN'],
    aliases: ['备注', 'note', '说明'],
    scope: 'project',
    when: inCanvas,
    enabled: () => useAppStore.getState().selectedPaths.length === 1,
    disabledReason: () => '请先在画布中选中 1 个项目'
  },
  {
    id: 'project.preview',
    title: '打开 / 关闭预览',
    group: '项目',
    keys: ['KeyP'],
    aliases: ['预览', 'preview', '查看'],
    scope: 'project',
    when: inCanvas,
    enabled: () => {
      const state = useAppStore.getState()
      if (state.previewNode) return true
      return state.selectedPaths.length > 0
    },
    disabledReason: () => '请先在画布中选中文件'
  },
  {
    id: 'project.toggleExpand',
    title: '展开 / 收起选中的文件夹',
    group: '项目',
    keys: ['Mod+KeyE'],
    aliases: ['展开', '收起', '折叠', 'expand', 'collapse', 'Ctrl+E'],
    scope: 'project',
    when: inCanvas,
    enabled: () => Boolean(findSelectedFolder()),
    disabledReason: () => '请先在画布中选中 1 个文件夹'
  },
  {
    id: 'project.open',
    title: '打开选中项 / 进入文件夹子图',
    group: '项目',
    keys: ['Enter'],
    aliases: ['打开', 'open', '进入', '子图', '聚焦'],
    scope: 'project',
    when: inCanvas,
    enabled: () => useAppStore.getState().selectedPaths.length > 0,
    disabledReason: () => '请先在画布中选中项目'
  },
  {
    id: 'project.backspaceUp',
    title: '返回上一级（未选中时）',
    group: '项目',
    keys: ['Backspace'],
    aliases: ['返回', '上一级', '退格', 'back', 'Backspace'],
    scope: 'project',
    when: inCanvas,
    enabled: () => {
      const state = useAppStore.getState()
      return (
        state.selectedPaths.length === 0 &&
        !state.selectedPath &&
        !state.previewNode &&
        !state.folderDetail
      )
    },
    disabledReason: () => '已选中内容时 Backspace 不返回上一级',
    run: () => {
      const state = useAppStore.getState()
      if (state.focusDir) state.focusUp()
      else state.setView('projects')
    }
  },
  {
    id: 'project.focus',
    title: '聚焦选中 / 全部节点',
    group: '画布',
    keys: ['KeyF'],
    aliases: ['聚焦', 'focus', '适应选区'],
    scope: 'canvas',
    when: inCanvas
  },
  {
    id: 'canvas.fit',
    title: '适应画布',
    group: '画布',
    keys: ['Shift+Digit1'],
    aliases: ['适应', 'fit', '全览'],
    scope: 'canvas',
    when: inCanvas
  },
  {
    id: 'canvas.zoomIn',
    title: '放大画布',
    group: '画布',
    keys: ['Mod+Equal', 'Mod+Shift+Equal', 'Mod+NumpadAdd'],
    aliases: ['放大', 'zoom in'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.zoomOut',
    title: '缩小画布',
    group: '画布',
    keys: ['Mod+Minus', 'Mod+NumpadSubtract'],
    aliases: ['缩小', 'zoom out'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.panLeft',
    title: '平移画布 · 左',
    group: '画布',
    keys: ['ArrowLeft'],
    aliases: ['平移', 'pan', '方向键'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.panRight',
    title: '平移画布 · 右',
    group: '画布',
    keys: ['ArrowRight'],
    aliases: ['平移', 'pan', '方向键'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.panUp',
    title: '平移画布 · 上',
    group: '画布',
    keys: ['ArrowUp'],
    aliases: ['平移', 'pan', '方向键'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.panDown',
    title: '平移画布 · 下',
    group: '画布',
    keys: ['ArrowDown'],
    aliases: ['平移', 'pan', '方向键'],
    scope: 'canvas',
    when: inCanvas,
    allowRepeat: true
  },
  {
    id: 'canvas.zoomReset',
    title: '缩放重置为 100%',
    group: '画布',
    keys: ['Mod+Digit0'],
    aliases: ['100%', '重置缩放', 'zoom reset'],
    scope: 'canvas',
    when: inCanvas
  },
  {
    id: 'project.refresh',
    title: '刷新项目目录',
    group: '项目',
    keys: ['F5'],
    aliases: ['刷新', 'refresh', '重新扫描'],
    scope: 'project',
    when: inProject,
    run: async () => {
      const state = useAppStore.getState()
      if (!state.currentProjectId) return
      try {
        await window.tuluo.updateProject(state.currentProjectId, {
          expandedPaths: Object.keys(state.expandedDirs)
        })
        const ok = await state.refreshProject()
        if (ok) state.notify('success', '项目已刷新')
      } catch (error) {
        state.notify('error', `刷新失败：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  },
  {
    id: 'project.copy',
    title: '复制选中项',
    group: '项目',
    keys: ['Mod+KeyC'],
    aliases: ['复制', 'copy', '剪贴板'],
    scope: 'project',
    when: inCanvas
  },
  {
    id: 'project.paste',
    title: '粘贴',
    group: '项目',
    keys: ['Mod+KeyV'],
    aliases: ['粘贴', 'paste', '剪贴板'],
    scope: 'project',
    when: inCanvas
  },
  {
    id: 'project.copyPaths',
    title: '复制选中项路径',
    group: '项目',
    keys: ['Shift+KeyC'],
    aliases: ['复制路径', '路径', 'copy path', 'path'],
    scope: 'project',
    allowOnInteractive: true,
    when: inCanvas
  },
  {
    id: 'project.selectAll',
    title: '全选当前层级',
    group: '项目',
    keys: ['Mod+KeyA'],
    aliases: ['全选', 'select all', '全选当前层级'],
    scope: 'project',
    when: inCanvas
  },
  {
    id: 'project.duplicate',
    title: '原地创建副本',
    group: '项目',
    keys: ['Mod+KeyD'],
    aliases: ['副本', '复制', 'duplicate', 'copy'],
    scope: 'project',
    when: inCanvas,
    enabled: () => useAppStore.getState().selectedPaths.length > 0,
    disabledReason: () => '请先在画布中选中文件或文件夹'
  },

  // ---------- 任务 / 审查 / 时间线（上下文新建） ----------
  {
    id: 'tasks.new',
    title: '新建任务',
    group: '任务',
    keys: ['Mod+KeyN'],
    aliases: ['新建任务', 'task'],
    scope: 'tasks',
    when: () => inProjectTab('tasks')
  },
  {
    id: 'reviews.new',
    title: '新建审查记录',
    group: '审查',
    keys: ['Mod+KeyN'],
    aliases: ['新建审查', 'review'],
    scope: 'reviews',
    when: () => inProjectTab('reviews')
  },

  // ---------- 知识库 ----------
  {
    id: 'knowledge.save',
    title: '保存当前页面',
    group: '知识库',
    keys: ['Mod+KeyS'],
    aliases: ['保存', 'save'],
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge',
    allowInInput: true
  },
  {
    id: 'knowledge.newPage',
    title: '新建知识库页面',
    group: '知识库',
    keys: ['Mod+KeyN'],
    aliases: ['新建页面', 'new page'],
    allowInInput: true,
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge'
  },
  {
    id: 'knowledge.find',
    title: '搜索知识库页面',
    group: '知识库',
    keys: ['Mod+KeyF'],
    aliases: ['搜索页面', 'find'],
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge',
    allowInInput: true
  },
  {
    id: 'knowledge.mode.edit',
    title: '编辑模式',
    group: '知识库',
    keys: ['Mod+Digit1'],
    aliases: ['编辑', 'edit'],
    allowInInput: true,
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge'
  },
  {
    id: 'knowledge.mode.split',
    title: '分栏模式',
    group: '知识库',
    keys: ['Mod+Digit2'],
    aliases: ['分栏', 'split'],
    allowInInput: true,
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge'
  },
  {
    id: 'knowledge.mode.preview',
    title: '预览模式',
    group: '知识库',
    keys: ['Mod+Digit3'],
    aliases: ['预览', 'preview'],
    allowInInput: true,
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge'
  },
  {
    id: 'knowledge.history',
    title: '版本历史',
    group: '知识库',
    keys: ['Mod+Shift+KeyH'],
    aliases: ['历史', 'history'],
    allowInInput: true,
    scope: 'knowledge',
    when: () => useAppStore.getState().view === 'knowledge'
  },

  // ---------- 帮助 / 上下文 ----------
  {
    id: 'context.escape',
    title: '关闭 / 返回 / 清除',
    group: '全局',
    keys: ['Escape'],
    scope: 'global',
    allowOnInteractive: true,
    run: () => {
      const state = useAppStore.getState()
      if (state.view === 'project' && state.projectTab === 'canvas' && state.previewNode) {
        state.closePreview()
        return
      }
      if (state.view === 'project' && state.projectTab === 'canvas' && state.searchQuery) {
        state.clearSearch()
        return
      }
      if (state.view === 'project' && state.projectTab === 'canvas' && state.focusDir) {
        state.focusUp()
        return
      }
      if (state.view === 'project' && state.focusDir) {
        state.focusUp()
        return
      }
      if (state.selectedPaths.length > 0) state.clearSelection()
    }
  }
]

const byId = new Map(COMMANDS.map((command) => [command.id, command]))

export function getCommandKeys(idOrCommand: string | CommandDef): string[] {
  const command = typeof idOrCommand === 'string' ? byId.get(idOrCommand) : idOrCommand
  const id = typeof idOrCommand === 'string' ? idOrCommand : idOrCommand.id
  const override = keyOverrides[id]
  if (override && override.length > 0) return override
  return command?.keys ?? []
}

export function getKeymapOverrides(): KeyOverrides {
  return { ...keyOverrides }
}

export function setCommandBinding(id: string, keys: string[]): void {
  if (!byId.has(id) || keys.length === 0) return
  keyOverrides = { ...keyOverrides, [id]: [...keys] }
  persistOverrides()
}

export function resetCommandBinding(id: string): void {
  if (!keyOverrides[id]) return
  const next = { ...keyOverrides }
  delete next[id]
  keyOverrides = next
  persistOverrides()
}

export function resetAllKeymapOverrides(): void {
  keyOverrides = {}
  persistOverrides()
}

function bindingSignature(binding: string): string {
  const parsed = parseBinding(binding)
  return `${parsed.mod ? 1 : 0}${parsed.shift ? 1 : 0}${parsed.alt ? 1 : 0}:${parsed.code}`
}

export function findBindingConflict(
  binding: string,
  excludeId?: string
): CommandDef | undefined {
  const signature = bindingSignature(binding)
  for (const command of COMMANDS) {
    if (command.id === excludeId) continue
    const keys = getCommandKeys(command)
    if (keys.some((key) => bindingSignature(key) === signature)) return command
  }
  return undefined
}

export function formatEventBinding(event: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null
  const code = event.code || event.key
  if (!code) return null
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('Mod')
  if (event.shiftKey) parts.push('Shift')
  if (event.altKey) parts.push('Alt')
  parts.push(code)
  return parts.join('+')
}

/* ---------- handlers ---------- */
export type CommandHandler = (event?: KeyboardEvent) => void | Promise<void>
const handlers = new Map<string, CommandHandler>()

export function registerCommandHandler(id: string, handler: CommandHandler): () => void {
  handlers.set(id, handler)
  return () => {
    if (handlers.get(id) === handler) handlers.delete(id)
  }
}

export function useCommandHandler(
  id: string,
  handler: CommandHandler,
  active = true
): void {
  useEffect(() => {
    if (!active) return
    return registerCommandHandler(id, handler)
  }, [id, handler, active])
}

export function commandEnabled(command: CommandDef): boolean {
  if (command.when && !command.when()) return false
  if (command.enabled && !command.enabled()) return false
  return Boolean(handlers.has(command.id) || command.run)
}

export function commandDisabledReason(command: CommandDef): string {
  if (command.when && !command.when()) return '当前页面不可用'
  if (command.enabled && !command.enabled()) return command.disabledReason?.() ?? '当前不可用'
  if (!handlers.has(command.id) && !command.run) return '当前页面未接入'
  return ''
}

export function commandById(id: string): CommandDef | undefined {
  return byId.get(id)
}

export function runCommand(id: string, event?: KeyboardEvent): void {
  const command = byId.get(id)
  if (!command) return
  if (command.when && !command.when()) return
  if (command.enabled && !command.enabled()) return
  const handler = handlers.get(command.id)
  if (handler) {
    void handler(event)
    return
  }
  if (command.run) void command.run()
}

export function commandKeysLabel(id: string): string {
  const keys = getCommandKeys(id)
  if (keys.length === 0) return ''
  return bindingLabel(keys[0])
}

export function bindingLabel(binding: string): string {
  return binding
    .split('+')
    .map((token) => {
      if (token === 'Mod') return 'Ctrl'
      if (token === 'Shift') return 'Shift'
      if (token === 'Alt') return 'Alt'
      if (token === 'Comma') return ','
      if (token === 'Slash') return '/'
      if (token === 'Equal') return '='
      if (token === 'Minus') return '-'
      if (token.startsWith('Key')) return token.slice(3)
      if (token.startsWith('Digit')) return token.slice(5)
      if (token === 'ArrowLeft') return '←'
      if (token === 'ArrowRight') return '→'
      if (token === 'ArrowUp') return '↑'
      if (token === 'ArrowDown') return '↓'
      return token
    })
    .join('+')
}

export function commandSearchText(command: CommandDef): string {
  return [command.title, command.group, ...(command.aliases ?? []), commandKeysLabel(command.id)]
    .join(' ')
    .toLowerCase()
}

/* ---------- dispatcher ---------- */
interface ParsedBinding {
  mod: boolean
  shift: boolean
  alt: boolean
  code: string
}

const parsedCache = new Map<string, ParsedBinding>()

function parseBinding(binding: string): ParsedBinding {
  const cached = parsedCache.get(binding)
  if (cached) return cached
  const tokens = binding.split('+')
  const code = tokens.pop() ?? ''
  const parsed: ParsedBinding = {
    mod: tokens.includes('Mod'),
    shift: tokens.includes('Shift'),
    alt: tokens.includes('Alt'),
    code
  }
  parsedCache.set(binding, parsed)
  return parsed
}

function tokenMatches(code: string, event: KeyboardEvent): boolean {
  if (event.code === code) return true
  if (code === 'Comma') return event.key === ','
  if (code === 'Equal') return event.key === '=' || event.key === '+'
  if (code === 'Minus') return event.key === '-'
  if (code === 'Slash') return event.key === '/'
  if (code === 'NumpadAdd') return event.key === '+'
  if (code === 'NumpadSubtract') return event.key === '-'
  return false
}

export function matchBinding(binding: string, event: KeyboardEvent): boolean {
  const parsed = parseBinding(binding)
  const mod = event.ctrlKey || event.metaKey
  if (parsed.mod !== mod) return false
  if (parsed.shift !== event.shiftKey) return false
  if (parsed.alt !== event.altKey) return false
  return tokenMatches(parsed.code, event)
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(element.isContentEditable)
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element || typeof element.closest !== 'function') return false
  return Boolean(
    element.closest(
      'button, a, input, textarea, select, [role="button"], [role="tab"], [role="switch"], [role="option"], [contenteditable="true"], [tabindex]'
    )
  )
}

export function initKeymapDispatcher(): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return

    const overlayOpen = hasOpenOverlay()
    const typing = isTypingTarget(event.target)
    const interactive = isInteractiveTarget(event.target)

    for (const command of COMMANDS) {
      const bindings = getCommandKeys(command)
      if (!bindings.length) continue
      const matched = bindings.find((binding) => matchBinding(binding, event))
      if (!matched) continue

      const isSingleKey = !parseBinding(matched).mod && !parseBinding(matched).alt
      if (overlayOpen && !command.allowInOverlay) continue
      if (command.when && !command.when()) continue
      if (typing && !command.allowInInput) continue
      if (isSingleKey && interactive && !command.allowOnInteractive) continue
      if (event.repeat && !command.allowRepeat) {
        event.preventDefault()
        return
      }
      if (command.enabled && !command.enabled()) {
        event.preventDefault()
        return
      }
      if (!handlers.has(command.id) && !command.run) {
        // binding exists but not wired on this page; let the key behave natively
        continue
      }

      event.preventDefault()
      event.stopPropagation()
      runCommand(command.id, event)
      return
    }
  }
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}

/** Hook mounted once at App root to register the global dispatcher. */
export function useKeymap(): void {
  useEffect(() => initKeymapDispatcher(), [])
}
