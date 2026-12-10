import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw } from 'lucide-react'
import { useAppStore } from '../store'

export function UpdatePill(): React.JSX.Element {
  const status = useAppStore((s) => s.updateStatus)
  const appInfo = useAppStore((s) => s.appInfo)
  const checkUpdates = useAppStore((s) => s.checkUpdates)
  const installUpdate = useAppStore((s) => s.installUpdate)

  const version = appInfo ? `v${appInfo.version}` : ''

  let label = '检查更新'
  let Icon = RefreshCw
  let accent = false
  let spinning = false

  switch (status.state) {
    case 'checking':
      label = '正在检查更新'
      Icon = Loader2
      spinning = true
      break
    case 'available':
      label = `发现新版本 ${status.version ?? ''}`
      Icon = Download
      accent = true
      break
    case 'downloading':
      label = `下载更新 ${status.percent ?? 0}%`
      Icon = Loader2
      spinning = true
      accent = true
      break
    case 'downloaded':
      label = `重启更新 ${status.version ?? ''}`
      Icon = Download
      accent = true
      break
    case 'not-available':
      label = '已是最新版本'
      Icon = CheckCircle2
      break
    case 'error':
      label = '更新检查失败'
      Icon = AlertCircle
      break
    case 'disabled':
      label = '开发模式'
      Icon = RefreshCw
      break
    default:
      label = version ? `检查更新 · ${version}` : '检查更新'
  }

  const onClick = (): void => {
    if (status.state === 'downloaded') {
      void installUpdate()
      return
    }
    if (status.state === 'checking' || status.state === 'downloading') return
    void checkUpdates()
  }

  return (
    <button
      className={`update-pill ${accent ? 'accent' : ''}`}
      title={status.message || label}
      onClick={onClick}
    >
      <Icon size={13.5} strokeWidth={1.9} className={spinning ? 'animate-spin' : ''} />
      <span className="truncate">{label}</span>
    </button>
  )
}
