import { useEffect, useRef } from 'react'

export type OverlayKind = 'modal' | 'menu' | 'popup'

interface OverlayEntry {
  id: symbol
  kind: OverlayKind
}

const stack: OverlayEntry[] = []

function pushOverlay(kind: OverlayKind): symbol {
  const id = Symbol(kind)
  stack.push({ id, kind })
  return id
}

function removeOverlay(id: symbol): void {
  const index = stack.findIndex((entry) => entry.id === id)
  if (index >= 0) stack.splice(index, 1)
}

function topOverlayId(): symbol | null {
  return stack.length > 0 ? stack[stack.length - 1].id : null
}

export function hasOpenOverlay(kind?: OverlayKind): boolean {
  return kind ? stack.some((entry) => entry.kind === kind) : stack.length > 0
}

/**
 * Register an overlay in the global overlay stack. The stack is used to scope
 * keyboard shortcuts and to make sure only the topmost overlay handles Escape.
 */
export function useOverlayEscape(
  active: boolean,
  onEscape: () => void,
  kind: OverlayKind = 'modal'
): void {
  const handlerRef = useRef(onEscape)
  handlerRef.current = onEscape
  useEffect(() => {
    if (!active) return
    const id = pushOverlay(kind)
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.isComposing) return
      if (topOverlayId() !== id) return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      handlerRef.current()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      removeOverlay(id)
    }
  }, [active, kind])
}
