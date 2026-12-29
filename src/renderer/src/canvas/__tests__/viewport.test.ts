import { describe, expect, it } from 'vitest'
import { easeInOutCubic, motionMs, smoothViewportOptions } from '../viewport'

describe('viewport motion helpers', () => {
  it('eases with clamped endpoints and symmetry', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBe(0.5)
    expect(easeInOutCubic(1)).toBe(1)
    for (const t of [0.1, 0.25, 0.37, 0.62, 0.9]) {
      expect(easeInOutCubic(t) + easeInOutCubic(1 - t)).toBeCloseTo(1, 6)
    }
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25)
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75)
  })

  it('builds smooth viewport options and honors reduced motion defaults', () => {
    expect(motionMs(340)).toBe(340)
    const options = smoothViewportOptions(340)
    expect(options.duration).toBe(340)
    expect(options.interpolate).toBe('smooth')
    expect(options.ease(0.5)).toBe(0.5)
  })
})
