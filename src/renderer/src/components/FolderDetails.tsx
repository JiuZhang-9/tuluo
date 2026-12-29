import { useEffect, useState } from 'react'
import type { FolderInfo, NodeKind } from '@shared/types'
import { KindIcon, kindMeta } from '../lib/fileIcons'
import { errorText } from '../lib/format'

export interface FolderInfoState {
  loading: boolean
  info: FolderInfo | null
  error: string | null
}

export function useFolderInfo(folderPath: string | null | undefined): FolderInfoState {
  const [state, setState] = useState<FolderInfoState>({
    loading: Boolean(folderPath),
    info: null,
    error: null
  })

  useEffect(() => {
    if (!folderPath) {
      setState({ loading: false, info: null, error: null })
      return
    }
    let cancelled = false
    setState({ loading: true, info: null, error: null })
    void window.tuluo
      .folderInfo(folderPath)
      .then((info) => {
        if (!cancelled) setState({ loading: false, info, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ loading: false, info: null, error: errorText(error) })
      })
    return () => {
      cancelled = true
    }
  }, [folderPath])

  return state
}

function TypeRow({
  kind,
  label,
  count,
  total
}: {
  kind: NodeKind
  label?: string
  count: number
  total: number
}): React.JSX.Element {
  const percent = total > 0 ? Math.round((count / total) * 100) : 0
  return (
    <tr>
      <td>
        <span className="folder-type-name">
          <KindIcon kind={kind} size={13.5} />
          <span>{label ?? kindMeta(kind).label}</span>
        </span>
      </td>
      <td className="num">{count}</td>
      <td className="num pct">{percent}%</td>
    </tr>
  )
}

export function FolderTypeTable({
  folderPath,
  infoState
}: {
  folderPath: string
  infoState?: FolderInfoState
}): React.JSX.Element {
  const localState = useFolderInfo(infoState ? null : folderPath)
  const { loading, info, error } = infoState ?? localState

  return (
    <div className="folder-detail-body">
      <div className="folder-types-head">
        <span>文件类型分布</span>
        {info ? <span className="mono">{info.total} 项</span> : null}
      </div>
      {info ? (
        info.total === 0 ? (
          <div className="folder-types-empty">这个文件夹是空的。</div>
        ) : (
          <table className="folder-type-table">
            <thead>
              <tr>
                <th>类型</th>
                <th className="num">数量</th>
                <th className="num">占比</th>
              </tr>
            </thead>
            <tbody>
              {info.folders > 0 ? (
                <TypeRow kind="folder" label="文件夹" count={info.folders} total={info.total} />
              ) : null}
              {info.types.map((item) => (
                <TypeRow
                  key={item.kind}
                  kind={item.kind}
                  count={item.count}
                  total={info.total}
                />
              ))}
            </tbody>
          </table>
        )
      ) : loading ? (
        <div className="folder-types-empty">正在统计文件类型…</div>
      ) : (
        <div className="folder-types-empty">读取文件夹信息失败：{error ?? '未知错误'}</div>
      )}
    </div>
  )
}
