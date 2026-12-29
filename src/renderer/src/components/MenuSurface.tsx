import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { useOverlayEscape } from '../lib/overlay'

const SUBMENU_EVENT = 'tuluo:context-submenu'

export function MenuSurface({
  x,
  y,
  onClose,
  children,
  className = ''
}: {
  x: number
  y: number
  onClose: () => void
  children: ReactNode
  className?: string
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })
  useOverlayEscape(true, onClose, 'menu')

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const margin = 8
    const rect = element.getBoundingClientRect()
    const width = rect.width || 224
    const height = rect.height || 0
    const left = Math.max(margin, Math.min(x, window.innerWidth - width - margin))
    const top = Math.max(margin, Math.min(y, window.innerHeight - height - margin))
    setPosition((previous) =>
      previous.left === left && previous.top === top ? previous : { left, top }
    )
  })

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const first =
      ref.current?.querySelector<HTMLElement>('.context-item:not(:disabled), .color-dot:not(:disabled)') ??
      ref.current
    first?.focus({ preventScroll: true })
    return () => {
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Element | null
      if (ref.current?.contains(target)) return
      if (target?.closest?.('.context-submenu')) return
      onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(
      ref.current?.querySelectorAll<HTMLButtonElement>(
        '.context-item:not(:disabled), .color-dot:not(:disabled)'
      ) ?? []
    )
    if (items.length === 0) return
    event.preventDefault()
    const current = document.activeElement
    let index = items.indexOf(current as HTMLButtonElement)
    if (event.key === 'Home') index = 0
    else if (event.key === 'End') index = items.length - 1
    else if (event.key === 'ArrowDown') index = (index + 1) % items.length
    else index = index <= 0 ? items.length - 1 : index - 1
    items[index]?.focus()
  }

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      className={`context-menu ${className}`}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  )
}

export function ContextSubmenu({
  label,
  Icon,
  hint,
  disabled = false,
  children
}: {
  label: string
  Icon?: LucideIcon
  hint?: string
  disabled?: boolean
  children: ReactNode
}): React.JSX.Element {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState({ left: -9999, top: -9999 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<number | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const focusOnOpenRef = useRef(false)

  const clearHoverTimer = useCallback((): void => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  const clearCloseTimer = useCallback((): void => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const closeNow = useCallback((): void => {
    clearHoverTimer()
    clearCloseTimer()
    setOpen(false)
  }, [clearCloseTimer, clearHoverTimer])

  const openNow = useCallback((): void => {
    if (disabled) return
    clearHoverTimer()
    clearCloseTimer()
    window.dispatchEvent(new CustomEvent(SUBMENU_EVENT, { detail: id }))
    setOpen(true)
  }, [disabled, clearCloseTimer, clearHoverTimer, id])

  const scheduleClose = useCallback((): void => {
    clearCloseTimer()
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setOpen(false)
    }, 170)
  }, [clearCloseTimer])

  const scheduleOpen = useCallback((): void => {
    if (disabled || open) return
    clearCloseTimer()
    clearHoverTimer()
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null
      openNow()
    }, 90)
  }, [disabled, open, clearCloseTimer, clearHoverTimer, openNow])

  useEffect(() => {
    const onOtherOpen = (event: Event): void => {
      if ((event as CustomEvent<string>).detail !== id) closeNow()
    }
    window.addEventListener(SUBMENU_EVENT, onOtherOpen)
    return () => window.removeEventListener(SUBMENU_EVENT, onOtherOpen)
  }, [id, closeNow])

  useOverlayEscape(
    open,
    () => {
      closeNow()
      triggerRef.current?.focus({ preventScroll: true })
    },
    'popup'
  )

  useEffect(
    () => () => {
      clearHoverTimer()
      clearCloseTimer()
    },
    [clearCloseTimer, clearHoverTimer]
  )

  useEffect(() => {
    if (!open) return
    const onResize = (): void => closeNow()
    window.addEventListener('resize', onResize)
    window.addEventListener('blur', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('blur', onResize)
    }
  }, [open, closeNow])

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const panel = panelRef.current
    if (!trigger || !panel) return
    const triggerRect = trigger.getBoundingClientRect()
    const panelRect = panel.getBoundingClientRect()
    const margin = 8
    let left = triggerRect.right + 4
    if (left + panelRect.width > window.innerWidth - margin) {
      left = triggerRect.left - panelRect.width - 4
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - panelRect.width - margin))
    let top = triggerRect.top - 6
    if (top + panelRect.height > window.innerHeight - margin) {
      top = window.innerHeight - panelRect.height - margin
    }
    top = Math.max(margin, top)
    setCoords((previous) =>
      previous.left === left && previous.top === top ? previous : { left, top }
    )
  }, [open])

  useEffect(() => {
    if (!open || !focusOnOpenRef.current) return
    focusOnOpenRef.current = false
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({
        preventScroll: true
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (open) {
        panelRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
      } else {
        focusOnOpenRef.current = true
        openNow()
      }
    } else if (event.key === 'ArrowLeft' && open) {
      event.preventDefault()
      closeNow()
    }
  }

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      closeNow()
      triggerRef.current?.focus({ preventScroll: true })
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    )
    if (buttons.length === 0) return
    event.preventDefault()
    const current = document.activeElement
    let index = buttons.indexOf(current as HTMLButtonElement)
    if (event.key === 'Home') index = 0
    else if (event.key === 'End') index = buttons.length - 1
    else if (event.key === 'ArrowDown') index = (index + 1) % buttons.length
    else index = index <= 0 ? buttons.length - 1 : index - 1
    buttons[index]?.focus()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`context-item context-submenu-trigger ${open ? 'open' : ''}`}
        title={hint}
        disabled={disabled}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onClick={(event) => {
          event.stopPropagation()
          if (open) closeNow()
          else openNow()
        }}
        onKeyDown={onTriggerKeyDown}
      >
        {Icon ? <Icon size={13.5} /> : null}
        <span className="context-item-label">{label}</span>
        <ChevronRight size={13.5} className="context-submenu-chevron" />
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              role="menu"
              aria-label={label}
              className="context-menu context-submenu"
              style={{ left: coords.left, top: coords.top }}
              onMouseEnter={clearCloseTimer}
              onMouseLeave={scheduleClose}
              onMouseDown={(event) => event.stopPropagation()}
              onClickCapture={(event) => {
                const target = event.target as Element | null
                if (target?.closest('button:not(:disabled)')) {
                  window.setTimeout(() => setOpen(false), 0)
                }
              }}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={onPanelKeyDown}
            >
              {children}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
