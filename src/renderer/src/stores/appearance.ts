import { create } from 'zustand'

export type ThemeChoice = 'system' | 'maquette' | 'sonar' | 'folio'
export type ResolvedTheme = Exclude<ThemeChoice, 'system'>
export type DockPosition = 'bottom' | 'right'
export type CanvasView = 'map' | 'tree'

const KEY_THEME = 'tuluo.ui.theme'
const KEY_DOCK = 'tuluo.ui.dock'
const KEY_VIEW = 'tuluo.ui.canvasView'

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // ignore storage failures
  }
}

function readTheme(): ThemeChoice {
  const value = readStorage(KEY_THEME)
  return value === 'maquette' || value === 'sonar' || value === 'folio' || value === 'system'
    ? value
    : 'system'
}

function readDock(): DockPosition {
  return readStorage(KEY_DOCK) === 'right' ? 'right' : 'bottom'
}

function readCanvasView(): CanvasView {
  return readStorage(KEY_VIEW) === 'tree' ? 'tree' : 'map'
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false
}

export function resolveTheme(choice: ThemeChoice, systemDark = systemPrefersDark()): ResolvedTheme {
  if (choice === 'system') return systemDark ? 'sonar' : 'maquette'
  return choice
}

function applyDOM(theme: ThemeChoice, dock: DockPosition, canvasView: CanvasView): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = resolveTheme(theme)
  root.dataset.themeChoice = theme
  root.dataset.dock = dock
  root.dataset.canvasView = canvasView
}

interface AppearanceState {
  theme: ThemeChoice
  dock: DockPosition
  canvasView: CanvasView
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemeChoice) => void
  setDock: (dock: DockPosition) => void
  setCanvasView: (view: CanvasView) => void
  resetLayout: () => void
}

const initialTheme = readTheme()
const initialDock = readDock()
const initialView = readCanvasView()

export const useAppearance = create<AppearanceState>()((set) => ({
  theme: initialTheme,
  dock: initialDock,
  canvasView: initialView,
  resolvedTheme: resolveTheme(initialTheme),

  setTheme: (theme) => {
    writeStorage(KEY_THEME, theme)
    applyDOM(theme, useAppearance.getState().dock, useAppearance.getState().canvasView)
    set({ theme, resolvedTheme: resolveTheme(theme) })
  },

  setDock: (dock) => {
    writeStorage(KEY_DOCK, dock)
    applyDOM(useAppearance.getState().theme, dock, useAppearance.getState().canvasView)
    set({ dock })
  },

  setCanvasView: (canvasView) => {
    writeStorage(KEY_VIEW, canvasView)
    applyDOM(useAppearance.getState().theme, useAppearance.getState().dock, canvasView)
    set({ canvasView })
  },

  resetLayout: () => {
    writeStorage(KEY_DOCK, 'bottom')
    writeStorage(KEY_VIEW, 'map')
    applyDOM(useAppearance.getState().theme, 'bottom', 'map')
    set({ dock: 'bottom', canvasView: 'map' })
  }
}))

/** Call once before React renders so the first paint uses the saved theme. */
export function initAppearance(): void {
  const { theme, dock, canvasView } = useAppearance.getState()
  applyDOM(theme, dock, canvasView)
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => {
      const state = useAppearance.getState()
      if (state.theme !== 'system') return
      applyDOM(state.theme, state.dock, state.canvasView)
      useAppearance.setState({ resolvedTheme: resolveTheme(state.theme) })
    }
    media.addEventListener?.('change', onChange)
  }
}
