export const SMOOTH_FIT_DURATION = 340
export const SMOOTH_FOCUS_DURATION = 380
export const SMOOTH_ZOOM_DURATION = 170

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Zero out animation durations when the user prefers reduced motion. */
export function motionMs(duration: number): number {
  return prefersReducedMotion() ? 0 : duration
}

export function smoothViewportOptions(duration: number): {
  duration: number
  ease: (t: number) => number
  interpolate: 'smooth'
} {
  return {
    duration: motionMs(duration),
    ease: easeInOutCubic,
    interpolate: 'smooth'
  }
}
