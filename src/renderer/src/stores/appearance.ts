import { create } from 'zustand'

export type ThemeChoice = 'system' | 'maquette' | 'sonar' | 'folio'
export type ResolvedTheme = Exclude<ThemeChoice, 'system'>
export type DockPosition = 'bottom' | 'right'
export type CanvasView = 'map' | 'tree'
export type CanvasBackground = 'dots' | 'blank' | 'grid'
export type CanvasDensity = 1 | 2 | 3

const KEY_THEME = 'tuluo.ui.theme'
const KEY_DOCK = 'tuluo.ui.dock'
const KEY_VIEW = 'tuluo.ui.canvasView'
const KEY_BG = 'tuluo.ui.canvasBg'
const KEY_DENSITY = 'tuluo.ui.canvasDensity'
const KEY_RAIL = 'tuluo.ui.rail'
const KEY_SCALE = 'tuluo.ui.scale'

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

function readCanvasBackground(): CanvasBackground {
  const value = readStorage(KEY_BG)
  return value === 'blank' || value === 'grid' || value === 'dots' ? value : 'dots'
}

function readCanvasDensity(): CanvasDensity {
  const value = readStorage(KEY_DENSITY)
  return value === '2' ? 2 : value === '3' ? 3 : 1
}

function readRailExpanded(): boolean {
  return readStorage(KEY_RAIL) === 'expanded'
}

function readUiScale(): number {
  const raw = readStorage(KEY_SCALE)
  if (!raw) return 1
  const value = Number(raw)
  if (!Number.isFinite(value)) return 1
  return Math.min(1.1, Math.max(0.9, Math.round(value * 20) / 20))
}

function applyUiScale(scale: number): void {
  try {
    window.tuluo?.setUiScale?.(scale)
  } catch {
    // ignore window API failures in tests or early startup
  }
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

function applyDOM(
  theme: ThemeChoice,
  dock: DockPosition,
  canvasView: CanvasView,
  canvasBg: CanvasBackground,
  canvasDensity: CanvasDensity,
  railExpanded: boolean
): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = resolveTheme(theme)
  root.dataset.themeChoice = theme
  root.dataset.dock = dock
  root.dataset.canvasView = canvasView
  root.dataset.canvasBg = canvasBg
  root.dataset.canvasDensity = String(canvasDensity)
  root.dataset.rail = railExpanded ? 'expanded' : 'collapsed'
}

interface AppearanceState {
  theme: ThemeChoice
  dock: DockPosition
  canvasView: CanvasView
  canvasBg: CanvasBackground
  canvasDensity: CanvasDensity
  railExpanded: boolean
  uiScale: number
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemeChoice) => void
  setDock: (dock: DockPosition) => void
  setCanvasView: (view: CanvasView) => void
  setCanvasBg: (background: CanvasBackground) => void
  setCanvasDensity: (density: CanvasDensity) => void
  setRailExpanded: (expanded: boolean) => void
  toggleRail: () => void
  setUiScale: (scale: number) => void
  resetLayout: () => void
}

const initialTheme = readTheme()
const initialDock = readDock()
const initialView = readCanvasView()
const initialBg = readCanvasBackground()
const initialDensity = readCanvasDensity()
const initialRail = readRailExpanded()
const initialScale = readUiScale()

export const useAppearance = create<AppearanceState>()((set, get) => {
  const applyCurrent = (): void => {
    const state = get()
    applyDOM(
      state.theme,
      state.dock,
      state.canvasView,
      state.canvasBg,
      state.canvasDensity,
      state.railExpanded
    )
  }

  return {
    theme: initialTheme,
    dock: initialDock,
    canvasView: initialView,
    canvasBg: initialBg,
    canvasDensity: initialDensity,
    railExpanded: initialRail,
    uiScale: initialScale,
    resolvedTheme: resolveTheme(initialTheme),

    setTheme: (theme) => {
      writeStorage(KEY_THEME, theme)
      set({ theme, resolvedTheme: resolveTheme(theme) })
      applyCurrent()
    },

    setDock: (dock) => {
      writeStorage(KEY_DOCK, dock)
      set({ dock })
      applyCurrent()
    },

    setCanvasView: (canvasView) => {
      writeStorage(KEY_VIEW, canvasView)
      set({ canvasView })
      applyCurrent()
    },

    setCanvasBg: (canvasBg) => {
      writeStorage(KEY_BG, canvasBg)
      set({ canvasBg })
      applyCurrent()
    },

    setCanvasDensity: (canvasDensity) => {
      writeStorage(KEY_DENSITY, String(canvasDensity))
      set({ canvasDensity })
      applyCurrent()
    },

    setRailExpanded: (railExpanded) => {
      writeStorage(KEY_RAIL, railExpanded ? 'expanded' : 'collapsed')
      set({ railExpanded })
      applyCurrent()
    },

    toggleRail: () => {
      const railExpanded = !get().railExpanded
      writeStorage(KEY_RAIL, railExpanded ? 'expanded' : 'collapsed')
      set({ railExpanded })
      applyCurrent()
    },

    setUiScale: (scale) => {
      const uiScale = Math.min(1.1, Math.max(0.9, Math.round(scale * 20) / 20))
      writeStorage(KEY_SCALE, String(uiScale))
      set({ uiScale })
      applyUiScale(uiScale)
    },

    resetLayout: () => {
      writeStorage(KEY_DOCK, 'bottom')
      writeStorage(KEY_VIEW, 'map')
      set({ dock: 'bottom', canvasView: 'map' })
      applyCurrent()
    }
  }
})

/** Call once before React renders so the first paint uses the saved theme. */
export function initAppearance(): void {
  const { theme, dock, canvasView, canvasBg, canvasDensity, railExpanded, uiScale } =
    useAppearance.getState()
  applyDOM(theme, dock, canvasView, canvasBg, canvasDensity, railExpanded)
  applyUiScale(uiScale)
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => {
      const state = useAppearance.getState()
      if (state.theme !== 'system') return
      applyDOM(
        state.theme,
        state.dock,
        state.canvasView,
        state.canvasBg,
        state.canvasDensity,
        state.railExpanded
      )
      useAppearance.setState({ resolvedTheme: resolveTheme(state.theme) })
    }
    media.addEventListener?.('change', onChange)
  }
}
