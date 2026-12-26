import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useAppStore, type ToastMessage } from '../store'

interface DisplayToast extends ToastMessage {
  closing?: boolean
}

export function Toast(): React.JSX.Element | null {
  const toasts = useAppStore((s) => s.toasts)
  const dismissToast = useAppStore((s) => s.dismissToast)
  const [display, setDisplay] = useState<DisplayToast[]>([])

  useEffect(() => {
    setDisplay((previous) => {
      const currentIds = new Set(toasts.map((toast) => toast.id))
      const next: DisplayToast[] = previous.map((toast) =>
        currentIds.has(toast.id)
          ? { ...toast, closing: false }
          : toast.closing
            ? toast
            : { ...toast, closing: true }
      )
      for (const toast of toasts) {
        if (!next.some((item) => item.id === toast.id)) next.push({ ...toast, closing: false })
      }
      return next
    })
  }, [toasts])

  useEffect(() => {
    const closing = display.some((toast) => toast.closing)
    if (!closing) return
    const timer = setTimeout(() => {
      setDisplay((previous) => previous.filter((toast) => !toast.closing))
    }, 180)
    return () => clearTimeout(timer)
  }, [display])

  if (display.length === 0) return null

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {display.map((toast) => {
        const Icon =
          toast.kind === 'error' ? AlertCircle : toast.kind === 'success' ? CheckCircle2 : Info
        const color =
          toast.kind === 'error' ? 'var(--danger)' : toast.kind === 'success' ? 'var(--success)' : 'var(--accent)'
        return (
          <div
            key={toast.id}
            className={`toast ${toast.kind} ${toast.closing ? 'is-closing' : ''}`}
          >
            <Icon size={15} style={{ color }} />
            <span className="text-text">{toast.text}</span>
            <button
              className="ml-1 grid h-5 w-5 place-items-center rounded text-dim transition-colors hover:bg-white/8 hover:text-text"
              title="关闭提示"
              aria-label="关闭提示"
              onClick={() => dismissToast(toast.id)}
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
