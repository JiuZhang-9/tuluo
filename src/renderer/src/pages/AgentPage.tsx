import { useEffect, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Terminal,
  XCircle
} from 'lucide-react'
import type { AgentLogEntry, AgentStatus } from '@shared/types'
import { ConfirmDialog } from '../components/Dialog'
import { errorText, formatRelative } from '../lib/format'
import { useAppStore } from '../store'

const TOOLS = [
  ['list_projects', '列出项目', '读'],
  ['get_project_summary', '项目概览', '读'],
  ['get_project_data', '读取项目数据', '读'],
  ['list_directory', '列出文件夹', '读'],
  ['search_files', '搜索文件', '读'],
  ['read_text_file', '读取文本文件', '读'],
  ['create_task', '新建任务', '写'],
  ['update_task', '更新任务', '写'],
  ['delete_task', '删除任务', '写'],
  ['add_review', '新增审查记录', '写'],
  ['set_node_note', '设置节点备注', '写'],
  ['set_node_color', '设置节点颜色', '写'],
  ['mark_final_version', '标记定稿版本', '写'],
  ['list_library', '列出资料库', '读'],
  ['search_knowledge', '搜索知识库', '读'],
  ['get_knowledge_page', '读取知识库页面', '读']
]

export function AgentPage(): React.JSX.Element {
  const notify = useAppStore((s) => s.notify)
  const [status, setStatus] = useState<AgentStatus | null>(null)
  const [logs, setLogs] = useState<AgentLogEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [port, setPort] = useState('3921')
  const [resetConfirm, setResetConfirm] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const [nextStatus, nextLogs] = await Promise.all([
          window.tuluo.agentStatus(),
          window.tuluo.agentLogs()
        ])
        setStatus(nextStatus)
        setLogs(nextLogs)
        setPort(String(nextStatus.port))
      } catch (error) {
        notify('error', errorText(error))
      }
    })()
    const off = window.tuluo.onAgentLog((entry) => {
      setLogs((current) => [entry, ...current].slice(0, 100))
    })
    return off
  }, [notify])

  const refresh = async (): Promise<void> => {
    try {
      const next = await window.tuluo.agentStatus()
      setStatus(next)
      setPort(String(next.port))
    } catch (error) {
      notify('error', errorText(error))
    }
  }

  const toggle = async (): Promise<void> => {
    if (!status) return
    setBusy(true)
    try {
      const next = status.running
        ? await window.tuluo.agentStop()
        : await window.tuluo.agentStart()
      setStatus(next)
      if (next.running) notify('success', `MCP 服务已启动：${next.endpoint}`)
      else notify('info', 'MCP 服务已停止')
    } catch (error) {
      notify('error', errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const applyPort = async (): Promise<void> => {
    const value = Number(port)
    if (!Number.isInteger(value) || value < 1024 || value > 65535) {
      notify('error', '端口必须在 1024–65535 之间')
      return
    }
    setBusy(true)
    try {
      const next = await window.tuluo.agentSetConfig({ port: value })
      setStatus(next)
      notify('success', `端口已改为 ${value}`)
    } catch (error) {
      notify('error', errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const resetToken = async (): Promise<void> => {
    try {
      const token = await window.tuluo.agentResetToken()
      setStatus((current) => (current ? { ...current, token } : current))
      notify('success', '连接 token 已重置，旧客户端需要重新配置')
    } catch (error) {
      notify('error', errorText(error))
    }
  }

  const copy = (value: string, label: string): void => {
    void navigator.clipboard
      .writeText(value)
      .then(() => notify('success', `${label}已复制`))
      .catch(() => notify('error', '复制失败'))
  }

  const endpoint = status?.endpoint ?? ''
  const token = status?.token ?? ''
  const maskedToken = token ? `${token.slice(0, 8)}${'•'.repeat(16)}${token.slice(-8)}` : '—'

  return (
    <div className="scroll-area h-full">
      <div className="mx-auto w-full max-w-[980px] px-8 py-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-text">智能体</h1>
            <p className="mt-1.5 max-w-[620px] text-[12px] leading-relaxed text-muted">
              图络在本机运行一个 MCP 服务，把项目、文件、任务和知识库暴露成工具。外部 AI
              助手通过 HTTP + Bearer token 连接后，就能读取资料、创建任务、写备注和标记定稿。
            </p>
          </div>
          <button className="btn" onClick={() => void refresh()}>
            <RefreshCw size={14} />
            刷新状态
          </button>
        </div>

        <div className="card mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  status?.running ? 'bg-accent shadow-[0_0_12px_rgba(61,220,151,.6)]' : 'bg-dim'
                }`}
              />
              <div>
                <div className="text-[12.5px] font-medium text-text">
                  {status?.running ? 'MCP 服务运行中' : 'MCP 服务未启动'}
                </div>
                <div className="mt-0.5 text-[10.5px] text-dim">
                  {status?.running
                    ? `已处理 ${status.requestCount} 次请求 · 端口 ${status.port} · ${
                        status.allowWrite ? '可写模式' : '只读模式'
                      }`
                    : '本地 127.0.0.1，仅监听本机'}
                </div>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button className="btn" disabled={busy} onClick={() => void toggle()}>
                {status?.running ? <Square size={13} /> : <Play size={13} />}
                {status?.running ? '停止服务' : '启动服务'}
              </button>
            </div>
          </div>
          <div className="px-5 pt-3 text-[9.5px] uppercase tracking-wider text-dim">访问权限</div>
          <div className="grid grid-cols-3 gap-2 border-b border-white/[0.06] px-5 py-2.5">
            {(
              [
                {
                  key: 'off',
                  label: '关闭',
                  desc: '不对外开放',
                  active: !status?.running,
                  config: { enabled: false }
                },
                {
                  key: 'read',
                  label: '只读',
                  desc: '查看项目、文件、任务和知识库',
                  active: Boolean(status?.running) && !status?.allowWrite,
                  config: { enabled: true, allowWrite: false }
                },
                {
                  key: 'write',
                  label: '可读写',
                  desc: '可整理文件、写备注、建任务和知识库',
                  active: Boolean(status?.running) && Boolean(status?.allowWrite),
                  config: { enabled: true, allowWrite: true }
                }
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                disabled={busy}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  item.active
                    ? 'border-accent/35 bg-accent/[0.06]'
                    : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                }`}
                onClick={() => {
                  void (async () => {
                    try {
                      const next = await window.tuluo.agentSetConfig(item.config)
                      setStatus(next)
                      notify('success', `访问权限：${item.label}`)
                    } catch (error) {
                      notify('error', errorText(error))
                    }
                  })()
                }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${item.active ? 'bg-accent' : 'bg-dim'}`}
                  />
                  <span className="text-[11px] font-medium text-text">{item.label}</span>
                </div>
                <div className="mt-1 text-[9.5px] leading-relaxed text-dim">{item.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px] text-dim">
                <Terminal size={11} />
                MCP 地址
              </div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-white/8 bg-black/20 px-3 py-2 font-mono text-[10.5px] text-muted">
                  {endpoint}
                </code>
                <button className="icon-btn h-8 w-8 flex-none" onClick={() => copy(endpoint, '地址')}>
                  <Copy size={13} />
                </button>
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px] text-dim">
                <KeyRound size={11} />
                Bearer token
              </div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-white/8 bg-black/20 px-3 py-2 font-mono text-[10.5px] text-muted">
                  {showToken ? token : maskedToken}
                </code>
                <button
                  className="icon-btn h-8 w-8 flex-none"
                  title={showToken ? '隐藏' : '显示'}
                  onClick={() => setShowToken((value) => !value)}
                >
                  <ShieldCheck size={13} />
                </button>
                <button className="icon-btn h-8 w-8 flex-none" onClick={() => copy(token, 'token')}>
                  <Copy size={13} />
                </button>
                <button
                  className="icon-btn h-8 w-8 flex-none"
                  title="重置 token"
                  onClick={() => setResetConfirm(true)}
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-5 py-3">
            <span className="text-[10.5px] text-dim">端口</span>
            <input
              className="input h-8 w-[92px]"
              value={port}
              onChange={(event) => setPort(event.target.value.replace(/[^\d]/g, ''))}
            />
            <button className="btn h-8 px-2.5 text-[11px]" disabled={busy} onClick={() => void applyPort()}>
              保存并重启
            </button>
            {status?.lastError ? (
              <span className="ml-auto text-[10.5px] text-rose">{status.lastError}</span>
            ) : (
              <span className="ml-auto text-[10.5px] text-dim">服务只在 127.0.0.1 上监听</span>
            )}
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="border-b border-white/[0.06] px-5 py-3.5">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-text">
              <Cpu size={14} className="text-accent" />
              接入外部 AI
            </div>
            <div className="mt-1 text-[10.5px] leading-relaxed text-dim">
              在支持 MCP 的客户端里添加一个 HTTP MCP Server，填入上面的地址，并添加请求头
              <span className="mx-1 rounded bg-white/6 px-1.5 py-0.5 font-mono text-[10px]">
                Authorization: Bearer &lt;token&gt;
              </span>
              。
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 px-5 pb-1 pt-3">
            {[
              'Claude Desktop',
              'Codex / ChatGPT',
              'Cursor',
              'VS Code',
              'WorkBuddy',
              '千问办公',
              '豆包工作',
              'Cherry Studio',
              '其他（Trae 等）'
            ].map((client) => (
              <span key={client} className="badge text-[9.5px]">
                {client}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 px-5 py-4 md:grid-cols-3">
            {[
              ['Claude / Codex / Cursor', '在 MCP Server 设置里选择 HTTP / Streamable HTTP，粘贴地址和 token。'],
              ['WorkBuddy / 豆包 / 千问', '添加自定义 MCP 服务，类型选 HTTP，地址同上。'],
              ['本机脚本', '用任意 HTTP 客户端 POST JSON-RPC 到 /mcp，带上 Bearer token。']
            ].map(([title, text]) => (
              <div key={title} className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2.5">
                <div className="text-[11px] font-medium text-text">{title}</div>
                <div className="mt-1 text-[10.5px] leading-relaxed text-dim">{text}</div>
              </div>
            ))}
          </div>
          <div className="px-5 pb-4">
            <pre className="overflow-auto rounded-lg border border-white/8 bg-black/25 p-3 font-mono text-[10px] leading-relaxed text-muted">{`{
  "mcpServers": {
    "tuluo": {
      "type": "http",
      "url": "${endpoint || 'http://127.0.0.1:3921/mcp'}",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}`}</pre>
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-white/[0.06] px-5 py-3.5">
            <Activity size={14} className="text-blue" />
            <div className="text-[12.5px] font-medium text-text">可调用工具</div>
            <span className="badge ml-1">{TOOLS.length} 个</span>
          </div>
          <div className="grid grid-cols-1 gap-x-6 px-5 py-2 md:grid-cols-2">
            {TOOLS.map(([name, label, mode]) => (
              <div
                key={name}
                className="flex items-center gap-2 border-b border-white/[0.045] py-2 text-[11px] last:border-b-0 md:[&:nth-last-child(2)]:border-b-0"
              >
                <code className="w-[150px] flex-none truncate font-mono text-[10px] text-muted">{name}</code>
                <span className="flex-1 truncate text-dim">{label}</span>
                <span
                  className={`badge h-[18px] px-1.5 text-[9px] ${
                    mode === '写'
                      ? status?.allowWrite
                        ? 'border-amber/25 text-amber'
                        : 'border-white/10 text-dim'
                      : 'border-blue/20 text-blue'
                  }`}
                  title={mode === '写' && !status?.allowWrite ? '只读模式下不可用' : undefined}
                >
                  {mode}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card mt-4 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-white/[0.06] px-5 py-3.5">
            <Activity size={14} className="text-accent" />
            <div className="text-[12.5px] font-medium text-text">调用记录</div>
            <span className="ml-auto text-[10px] text-dim">最近 100 条 · 保存在本机</span>
          </div>
          <div className="max-h-[300px] overflow-auto">
            {logs.length === 0 ? (
              <div className="px-5 py-10 text-center text-[11px] text-dim">
                还没有调用记录。启动服务并用外部 AI 连接后，这里会显示每次工具调用。
              </div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-3 border-b border-white/[0.045] px-5 py-2.5 last:border-b-0"
                >
                  {entry.ok ? (
                    <CheckCircle2 size={13} className="mt-0.5 flex-none text-accent" />
                  ) : (
                    <XCircle size={13} className="mt-0.5 flex-none text-rose" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-[10.5px] text-text">{entry.tool}</code>
                      <span className="text-[9.5px] text-dim">{formatRelative(entry.at)}</span>
                      <span className="ml-auto text-[9.5px] text-dim">{entry.durationMs} ms</span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-dim" title={entry.args}>
                      {entry.error ? `错误：${entry.error}` : entry.args}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-accent/15 bg-accent/[0.045] px-3 py-2.5 text-[10.5px] leading-relaxed text-muted">
          <ShieldCheck size={14} className="mt-0.5 flex-none text-accent" />
          服务只监听本机回环地址，所有请求都需要 Bearer token；写工具只修改图络元数据，不会删除、移动或覆盖项目原文件。
        </div>
      </div>

      <ConfirmDialog
        open={resetConfirm}
        title="重置连接 token"
        message="重置后，所有已连接的 AI 客户端都需要重新填写新的 token。确定继续吗？"
        confirmText="重置"
        danger
        onClose={() => setResetConfirm(false)}
        onConfirm={() => void resetToken()}
      />
    </div>
  )
}
