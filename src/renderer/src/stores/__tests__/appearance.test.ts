import { beforeEach, describe, expect, it } from 'vitest'
import { resolveTheme, useAppearance } from '../appearance'

describe('appearance store', () => {
  beforeEach(() => {
    useAppearance.setState({
      theme: 'system',
      dock: 'bottom',
      canvasView: 'map',
      resolvedTheme: 'maquette'
    })
  })

  it('resolves system theme to Maquette in light and Sonar in dark', () => {
    expect(resolveTheme('system', false)).toBe('maquette')
    expect(resolveTheme('system', true)).toBe('sonar')
    expect(resolveTheme('folio', true)).toBe('folio')
    expect(resolveTheme('folio', false)).toBe('folio')
    expect(resolveTheme('sonar', false)).toBe('sonar')
    expect(resolveTheme('maquette', true)).toBe('maquette')
  })

  it('switches theme, dock and canvas view independently', () => {
    const store = useAppearance.getState()
    store.setTheme('sonar')
    expect(useAppearance.getState().theme).toBe('sonar')
    expect(useAppearance.getState().resolvedTheme).toBe('sonar')

    useAppearance.getState().setDock('right')
    expect(useAppearance.getState().dock).toBe('right')
    expect(useAppearance.getState().theme).toBe('sonar')

    useAppearance.getState().setCanvasView('tree')
    expect(useAppearance.getState().canvasView).toBe('tree')

    useAppearance.getState().setTheme('maquette')
    expect(useAppearance.getState().theme).toBe('maquette')
    expect(useAppearance.getState().resolvedTheme).toBe('maquette')
    expect(useAppearance.getState().dock).toBe('right')
    expect(useAppearance.getState().canvasView).toBe('tree')
  })

  it('resets layout without changing the chosen theme', () => {
    const store = useAppearance.getState()
    store.setTheme('folio')
    store.setDock('right')
    store.setCanvasView('tree')
    useAppearance.getState().resetLayout()
    const next = useAppearance.getState()
    expect(next.theme).toBe('folio')
    expect(next.dock).toBe('bottom')
    expect(next.canvasView).toBe('map')
  })

  it('switches canvas background, density and sidebar expansion independently', () => {
    const store = useAppearance.getState()
    store.setCanvasBg('grid')
    store.setCanvasDensity(3)
    store.setRailExpanded(true)
    expect(useAppearance.getState().canvasBg).toBe('grid')
    expect(useAppearance.getState().canvasDensity).toBe(3)
    expect(useAppearance.getState().railExpanded).toBe(true)

    useAppearance.getState().toggleRail()
    expect(useAppearance.getState().railExpanded).toBe(false)
    useAppearance.getState().setCanvasBg('blank')
    expect(useAppearance.getState().canvasBg).toBe('blank')
    expect(useAppearance.getState().canvasDensity).toBe(3)
  })
})
