import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('图络界面异常', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <div className="grid h-full place-items-center p-8">
        <div className="card max-w-[460px] p-6 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-rose/20 bg-rose/10">
            <AlertTriangle size={22} className="text-rose" />
          </div>
          <div className="mt-4 text-[15px] font-medium text-text">界面遇到了一个问题</div>
          <div className="mt-2 text-[11.5px] leading-relaxed text-muted">
            数据不会丢失。可以重新载入界面继续；如果反复出现，把下面的错误信息发给 AI。
          </div>
          <pre className="mt-4 max-h-28 overflow-auto rounded-lg border border-white/8 bg-black/20 p-3 text-left font-mono text-[10.5px] leading-relaxed text-rose/90">
            {this.state.error.message}
          </pre>
          <button className="btn btn-primary mt-5" onClick={() => window.location.reload()}>
            <RotateCcw size={14} />
            重新载入
          </button>
        </div>
      </div>
    )
  }
}
