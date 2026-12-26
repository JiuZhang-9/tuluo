import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react'
import { useOverlayEscape } from '../lib/overlay'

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
      if (!ref.current?.contains(event.target as Node)) onClose()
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
