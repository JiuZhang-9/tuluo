import { useState } from 'react'
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw } from 'lucide-react'
import { useAppStore } from '../store'
import { ConfirmDialog } from './Dialog'

export function UpdatePill(): React.JSX.Element {
  const status = useAppStore((s) => s.updateStatus)
  const appInfo = useAppStore((s) => s.appInfo)
  const checkUpdates = useAppStore((s) => s.checkUpdates)
  const installUpdate = useAppStore((s) => s.installUpdate)
  const [confirmInstall, setConfirmInstall] = useState(false)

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

  const disabled =
    status.state === 'checking' || status.state === 'downloading' || status.state === 'disabled'

  const onClick = (): void => {
    if (disabled) return
    if (status.state === 'downloaded') {
      setConfirmInstall(true)
      return
    }
    void checkUpdates()
  }

  return (
    <>
      <button
        className={`update-pill ${accent ? 'accent' : ''}`}
        title={status.message || label}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon size={13.5} strokeWidth={1.9} className={spinning ? 'animate-spin' : ''} />
        <span className="truncate">{label}</span>
      </button>
      <ConfirmDialog
        open={confirmInstall}
        title="安装更新"
        message={`确定现在重启图络并安装 ${status.version ?? '新版本'} 吗？未保存的界面状态会重新载入，项目里的文件不会受影响。`}
        confirmText="重启更新"
        onClose={() => setConfirmInstall(false)}
        onConfirm={() => {
          setConfirmInstall(false)
          void installUpdate()
        }}
      />
    </>
  )
}
