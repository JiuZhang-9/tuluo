import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { useAppStore } from '../store'

export function Toast(): React.JSX.Element | null {
  const toast = useAppStore((s) => s.toast)
  if (!toast) return null

  const Icon = toast.kind === 'error' ? AlertCircle : toast.kind === 'success' ? CheckCircle2 : Info
  const color =
    toast.kind === 'error' ? '#ff7b8a' : toast.kind === 'success' ? '#3ddc97' : '#6ea8fe'

  return (
    <div className={`toast ${toast.kind}`}>
      <Icon size={15} style={{ color }} />
      <span className="text-[#d5d9e3]">{toast.text}</span>
    </div>
  )
}
