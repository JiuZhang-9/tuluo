import { useEffect, useState } from 'react'

/**
 * Keeps a component mounted briefly after `open` flips to false so an exit
 * animation can play before unmounting.
 */
export function usePresence(
  open: boolean,
  duration = 140
): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open)

  useEffect(() => {
    if (open) {
      setMounted(true)
      return
    }
    if (!mounted) return
    const timer = setTimeout(() => setMounted(false), duration)
    return () => clearTimeout(timer)
  }, [open, mounted, duration])

  return { mounted: mounted || open, closing: mounted && !open }
}
