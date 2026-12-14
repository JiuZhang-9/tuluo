import { useEffect, useState } from 'react'
import { Folder, FileText, Loader2, RotateCcw, Trash2 } from 'lucide-react'
import type { TrashEntry } from '@shared/types'
import { ConfirmDialog } from '../components/Dialog'
import { SkeletonRows } from '../components/Skeleton'
import { errorText, formatDate, shortenPath } from '../lib/format'
import { useAppStore } from '../store'

export function TrashPage(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const notify = useAppStore((s) => s.notify)
  const [entries, setEntries] = useState<TrashEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [emptying, setEmptying] = useState(false)
  const [emptyConfirm, setEmptyConfirm] = useState(false)

  const load = async (): Promise<void> => {
    setLoading(true)
    try {
      setEntries(await window.tuluo.listTrash())
    } catch (error) {
      notify('error', `读取回收站失败：${errorText(error)}`)
    } finally {
      setLoading(false)
      setLoaded(true)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const restore = (entry: TrashEntry): void => {
    if (busyId) return
    setBusyId(entry.id)
    void (async () => {
      try {
        const result = await window.tuluo.restoreTrash(entry.id)
        await load()
        notify('success', `已恢复「${entry.name}」到 ${shortenPath(result.restoredPath, 48)}`)
        if (currentProjectId === entry.projectId) {
          const index = Math.max(
            entry.originalPath.lastIndexOf('\\'),
            entry.originalPath.lastIndexOf('/')
          )
          const parent = index > 0 ? entry.originalPath.slice(0, index) : entry.originalPath
          await useAppStore.getState().reloadDir(parent)
          await useAppStore.getState().loadProjectData(currentProjectId)
        }
      } catch (error) {
        notify('error', `恢复失败：${errorText(error)}`)
      } finally {
        setBusyId(null)
      }
    })()
  }

  const empty = (): void => {
    if (emptying) return
    setEmptying(true)
    void (async () => {
      try {
        const count = await window.tuluo.emptyTrash()
        await load()
        notify('success', `已永久删除 ${count} 项`)
      } catch (error) {
        notify('error', `清空失败：${errorText(error)}`)
      } finally {
        setEmptying(false)
      }
    })()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="panel-header">
        <div>
          <div className="text-[13px] font-semibold text-text">回收站</div>
          <div className="mt-0.5 text-[10.5px] text-dim">
            共 {loaded ? entries.length : '…'} 项 · 删除的文件会先放到这里，恢复后回到原位置
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn" onClick={() => void load()} disabled={loading || !loaded}>
            <RotateCcw size={13.5} className={loading ? 'animate-spin' : undefined} />
            刷新
          </button>
          <button
            className="btn btn-danger"
            disabled={entries.length === 0 || emptying}
            onClick={() => setEmptyConfirm(true)}
          >
            {emptying ? <Loader2 size={13.5} className="animate-spin" /> : <Trash2 size={13.5} />}
            清空回收站
          </button>
        </div>
      </div>

      <div className="panel-scroll">
        {!loaded ? (
          <SkeletonRows count={4} />
        ) : entries.length === 0 ? (
          <div className="empty-state">
            <Trash2 size={30} className="text-dim" />
            <div className="mt-3 text-[13px] text-text">回收站是空的</div>
            <div className="mt-1.5 max-w-[360px] text-[11.5px] leading-relaxed text-muted">
              在画布上删除的文件或文件夹会先到这里；可以随时恢复到原位置，确认不需要后再清空。
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="group flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3"
              >
                <div className="mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-lg border border-white/8 bg-white/[0.03]">
                  {entry.isDirectory ? (
                    <Folder size={15} className="text-amber" />
                  ) : (
                    <FileText size={15} className="text-muted" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[12px] font-medium text-text">{entry.name}</span>
                    <span className="badge h-[18px] px-1.5 text-[9px]">
                      {entry.projectName || '项目'}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] text-dim" title={entry.originalPath}>
                    原位置：{shortenPath(entry.originalPath, 72)}
                  </div>
                  <div className="mt-1 text-[10px] text-dim">
                    删除于 {formatDate(entry.deletedAt)}
                  </div>
                </div>
                <button
                  className="btn h-7 flex-none gap-1.5 px-2.5 text-[11px]"
                  disabled={busyId !== null}
                  onClick={() => restore(entry)}
                >
                  {busyId === entry.id ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <RotateCcw size={12} />
                  )}
                  恢复
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={emptyConfirm}
        title="清空回收站"
        message={`确定永久删除回收站里的 ${entries.length} 项吗？此操作不可恢复。`}
        confirmText="永久删除"
        danger
        onClose={() => setEmptyConfirm(false)}
        onConfirm={() => {
          setEmptyConfirm(false)
          empty()
        }}
      />
    </div>
  )
}
