import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2, RefreshCw, Search, X } from 'lucide-react'
import type { FileNode, ShellContextItem, ShellContextTarget, ShellVerb } from '@shared/types'
import { Modal } from '../components/Dialog'
import { errorText } from '../lib/format'
import { useAppStore } from '../store'

function stemOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

export function formatShellItemLabel(template: string, node: FileNode): string {
  const stem = node.isDirectory ? node.name : stemOf(node.name)
  return template.replace(/\{name\}/g, node.name).replace(/\{stem\}/g, stem)
}

function scopeOf(node: FileNode): { target: ShellContextTarget; ext: string } {
  return node.isDirectory
    ? { target: 'folder', ext: '' }
    : { target: 'file', ext: node.ext.toLowerCase() }
}

function matchesScope(item: ShellContextItem, scope: { target: ShellContextTarget; ext: string }): boolean {
  if (item.target !== scope.target) return false
  return scope.target === 'folder' ? true : item.ext === scope.ext
}

export function ShellContextManager({
  node,
  onClose
}: {
  node: FileNode | null
  onClose: () => void
}): React.JSX.Element {
  const notify = useAppStore((s) => s.notify)
  const [verbs, setVerbs] = useState<ShellVerb[] | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [items, setItems] = useState<ShellContextItem[]>([])
  const [query, setQuery] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [scanToken, setScanToken] = useState(0)

  const scope = node ? scopeOf(node) : null
  const open = Boolean(node)

  useEffect(() => {
    if (!node) return
    setQuery('')
    let active = true
    setVerbs(null)
    setScanError(null)
    void window.tuluo
      .shellVerbs(node.path)
      .then((list) => {
        if (active) setVerbs(list)
      })
      .catch((reason: unknown) => {
        if (active) setScanError(errorText(reason))
      })
    void window.tuluo
      .getAppSettings()
      .then((settings) => {
        if (active) setItems(settings.shellContextItems ?? [])
      })
      .catch((reason: unknown) => {
        if (active) notify('error', `读取设置失败：${errorText(reason)}`)
      })
    return () => {
      active = false
    }
  }, [node, scanToken, notify])

  const scopeItems = useMemo(
    () => (scope ? items.filter((item) => matchesScope(item, scope)) : []),
    [items, scope?.target, scope?.ext]
  )

  const filteredVerbs = useMemo(() => {
    if (!verbs) return []
    const keyword = query.trim().toLowerCase()
    if (!keyword) return verbs
    return verbs.filter((verb) =>
      (verb.labels?.join(' ') ?? verb.label).toLowerCase().includes(keyword)
    )
  }, [verbs, query])

  const persist = async (next: ShellContextItem[]): Promise<void> => {
    const previous = items
    setItems(next)
    try {
      const saved = await window.tuluo.updateAppSettings({ shellContextItems: next })
      setItems(saved.shellContextItems ?? next)
    } catch (reason) {
      setItems(previous)
      notify('error', `保存系统菜单设置失败：${errorText(reason)}`)
    }
  }

  const addVerb = async (verb: ShellVerb): Promise<void> => {
    if (!scope) return
    if (scopeItems.some((item) => item.verbId === verb.id)) return
    setBusyKey(verb.id)
    const next: ShellContextItem = {
      id: crypto.randomUUID(),
      verbId: verb.id,
      label: verb.label,
      target: scope.target,
      ext: scope.ext
    }
    try {
      await persist([...items, next])
      const display = verb.labels?.length ? verb.labels.join(' ▸ ') : verb.label
      notify('success', `已添加到${scope.target === 'folder' ? '文件夹' : '文件'}右键菜单：${display}`)
    } finally {
      setBusyKey(null)
    }
  }

  const removeItem = async (id: string): Promise<void> => {
    setBusyKey(id)
    try {
      await persist(items.filter((item) => item.id !== id))
      notify('success', '已取消该 Windows 系统菜单项')
    } finally {
      setBusyKey(null)
    }
  }

  const scopeLabel = !node || !scope
    ? ''
    : scope.target === 'folder'
      ? '文件夹'
      : scope.ext
        ? `.${scope.ext} 文件`
        : '无扩展名文件'

  return (
    <Modal
      open={open}
      title="添加 Windows 系统菜单"
      width={640}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-[10.5px] text-dim">
            已选择 {scopeItems.length} 项；添加后会出现在图络中对应类型的节点右键菜单里，可随时取消。
          </span>
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      {node ? (
        <div className="shell-menu-manager">
          <div className="shell-menu-manager-head">
            <div className="min-w-0">
              <div className="shell-menu-manager-title" title={node.path}>
                {node.name}
              </div>
              <div className="shell-menu-manager-sub">
                扫描 Windows 资源管理器为此{node.isDirectory ? '文件夹' : '文件'}注册的右键菜单（含 7-Zip 等二级菜单）。
                将添加到：<b>{scopeLabel}</b>节点的右键菜单。
              </div>
            </div>
            <button
              type="button"
              className="btn h-7 flex-none px-2 text-[10.5px]"
              title="重新扫描系统右键菜单"
              onClick={() => setScanToken((value) => value + 1)}
            >
              <RefreshCw size={12} />
              重新扫描
            </button>
          </div>

          {scopeItems.length > 0 ? (
            <div className="shell-menu-added">
              <div className="shell-menu-section-title">已添加（{scopeItems.length}）</div>
              <div className="shell-menu-added-list">
                {scopeItems.map((item) => (
                  <span key={item.id} className="shell-menu-chip" title={formatShellItemLabel(item.label, node)}>
                    <span className="shell-menu-chip-label">
                      {formatShellItemLabel(item.label, node)}
                    </span>
                    <button
                      type="button"
                      className="shell-menu-chip-remove"
                      title="取消添加到右键菜单"
                      aria-label={`取消 ${formatShellItemLabel(item.label, node)}`}
                      disabled={busyKey === item.id}
                      onClick={() => void removeItem(item.id)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="shell-menu-search">
            <Search size={13} className="flex-none text-dim" />
            <input
              className="shell-menu-search-input"
              value={query}
              placeholder="搜索系统菜单项，例如 7-Zip、提取、CRC…"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button
                type="button"
                className="icon-btn h-6 w-6"
                title="清除搜索"
                onClick={() => setQuery('')}
              >
                <X size={12} />
              </button>
            ) : null}
          </div>

          {scanError ? (
            <div className="shell-menu-hint error">读取 Windows 系统菜单失败：{scanError}</div>
          ) : verbs === null ? (
            <div className="shell-menu-hint">
              <Loader2 size={14} className="animate-spin" />
              正在扫描 Windows 系统菜单（含二级菜单，首次可能需要几秒）…
            </div>
          ) : filteredVerbs.length === 0 ? (
            <div className="shell-menu-hint">
              {verbs.length === 0 ? '没有发现可添加的 Windows 系统菜单项' : '没有匹配的菜单项'}
            </div>
          ) : (
            <div className="shell-menu-list">
              {filteredVerbs.map((verb) => {
                const added = scopeItems.some((item) => item.verbId === verb.id)
                const labels = verb.labels ?? [verb.label]
                const parents = labels.slice(0, -1)
                const last = labels[labels.length - 1]
                const busy = busyKey === verb.id
                return (
                  <div key={verb.id} className={`shell-menu-row ${added ? 'added' : ''}`}>
                    <div className="shell-menu-row-main">
                      {parents.length > 0 ? (
                        <div className="shell-menu-row-parent">{parents.join(' ▸ ')}</div>
                      ) : null}
                      <div className="shell-menu-row-label" title={verb.label}>
                        {last}
                      </div>
                    </div>
                    {added ? (
                      <button
                        type="button"
                        className="btn h-7 flex-none px-2.5 text-[10.5px]"
                        disabled={busy}
                        onClick={() => {
                          const item = scopeItems.find((entry) => entry.verbId === verb.id)
                          if (item) void removeItem(item.id)
                        }}
                      >
                        <Check size={12} />
                        取消
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary h-7 flex-none px-2.5 text-[10.5px]"
                        disabled={busy}
                        onClick={() => void addVerb(verb)}
                      >
                        添加
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
