import { useEffect, useMemo, useState } from 'react'
import type { FileNode } from '@shared/types'
import { useAppStore } from '../store'
import { Modal } from './Dialog'

const INVALID_NAME = /[<>:"/\\|?*\u0000-\u001f]/
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const PLACEHOLDERS = ['{name}', '{n}', '{ext}']

interface PreviewRow {
  node: FileNode
  newName: string
  error: string
  changed: boolean
}

function splitFileName(name: string, isDirectory: boolean): { base: string; ext: string } {
  if (isDirectory) return { base: name, ext: '' }
  const index = name.lastIndexOf('.')
  if (index <= 0) return { base: name, ext: '' }
  return { base: name.slice(0, index), ext: name.slice(index) }
}

function buildPreview(
  nodes: FileNode[],
  template: string,
  findText: string,
  replaceText: string,
  startValue: string,
  stepValue: string,
  digitsValue: string
): PreviewRow[] {
  const effectiveTemplate = template.trim() ? template : '{name}'
  const start = Math.max(0, Number.parseInt(startValue, 10) || 0)
  const step = Math.max(1, Number.parseInt(stepValue, 10) || 1)
  const digits = Math.min(8, Math.max(1, Number.parseInt(digitsValue, 10) || 1))
  const rows: PreviewRow[] = nodes.map((node, index) => {
    const { base: originalBase, ext } = splitFileName(node.name, node.isDirectory)
    let base = originalBase
    if (findText) base = base.split(findText).join(replaceText)
    const number = String(start + index * step).padStart(digits, '0')
    const hasExtToken = effectiveTemplate.includes('{ext}')
    const draft = effectiveTemplate
      .replaceAll('{name}', base)
      .replaceAll('{n}', number)
      .replaceAll('{ext}', ext ? ext.slice(1) : '')
    let newName = (hasExtToken ? draft : `${draft}${ext}`).trim()

    let error = ''
    if (!newName) error = '新名称为空'
    else if (INVALID_NAME.test(newName)) error = '包含非法字符 < > : " / \\ | ? *'
    else if (/[. ]$/.test(newName)) error = '不能以点或空格结尾'
    else if (newName === '.' || newName === '..' || RESERVED_NAME.test(newName)) {
      error = 'Windows 保留名称'
    } else if (newName.length > 200) error = '名称太长'
    return { node, newName, error, changed: newName !== node.name }
  })

  const groups = new Map<string, PreviewRow[]>()
  for (const row of rows) {
    if (row.error) continue
    const key = `${row.node.parentPath.toLowerCase()}|${row.newName.toLowerCase()}`
    const list = groups.get(key) ?? []
    list.push(row)
    groups.set(key, list)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    for (const row of group) row.error = '与同批次项目重名'
  }
  return rows
}

export function BatchRenameDialog({
  open,
  nodes,
  onClose
}: {
  open: boolean
  nodes: FileNode[]
  onClose: () => void
}): React.JSX.Element | null {
  const renameNodesBatch = useAppStore((s) => s.renameNodesBatch)
  const [template, setTemplate] = useState('{name}')
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [startValue, setStartValue] = useState('1')
  const [stepValue, setStepValue] = useState('1')
  const [digitsValue, setDigitsValue] = useState('2')
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    if (!open) return
    setTemplate('{name}')
    setFindText('')
    setReplaceText('')
    setStartValue('1')
    setStepValue('1')
    setDigitsValue('2')
    setError(null)
    setApplying(false)
  }, [open])

  const rows = useMemo(
    () =>
      open
        ? buildPreview(nodes, template, findText, replaceText, startValue, stepValue, digitsValue)
        : [],
    [open, nodes, template, findText, replaceText, startValue, stepValue, digitsValue]
  )
  const changedRows = rows.filter((row) => row.changed)
  const errorCount = rows.filter((row) => row.error).length
  const usesNumber = template.includes('{n}')
  const canApply = !applying && rows.length > 0 && changedRows.length > 0 && errorCount === 0

  const submit = (): void => {
    if (!canApply) return
    setApplying(true)
    setError(null)
    void (async () => {
      const result = await renameNodesBatch(
        changedRows.map((row) => ({ node: row.node, newName: row.newName }))
      )
      setApplying(false)
      if (result.ok) {
        onClose()
      } else {
        setError(result.error ?? '批量重命名失败')
      }
    })()
  }

  return (
    <Modal
      open={open}
      title={`批量重命名 · ${nodes.length} 项`}
      width={720}
      onClose={() => {
        if (!applying) onClose()
      }}
      footer={
        <>
          {error ? <span className="batch-rename-error mr-auto">{error}</span> : null}
          <button className="btn" disabled={applying} onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!canApply} onClick={submit}>
            {applying ? '正在重命名…' : `应用重命名 (${changedRows.length})`}
          </button>
        </>
      }
    >
      <div className="batch-rename-form">
        <div className="batch-rename-field">
          <label htmlFor="batch-rename-template">命名模板</label>
          <input
            id="batch-rename-template"
            data-autofocus
            className="input w-full"
            value={template}
            placeholder="{name}_{n}"
            spellCheck={false}
            onChange={(event) => setTemplate(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submit()
              }
            }}
          />
          <div className="batch-rename-help">
            占位符：{PLACEHOLDERS.join('、')}（`{'{name}'}` 原名称不含扩展名，`{'{n}'}` 自动序号，`{'{ext}'}` 扩展名）。文件默认自动保留原扩展名。
            <span className="batch-rename-chips">
              {PLACEHOLDERS.map((token) => (
                <button
                  key={token}
                  type="button"
                  className="batch-rename-chip"
                  onClick={() => setTemplate((value) => `${value}${token}`)}
                >
                  {token}
                </button>
              ))}
            </span>
          </div>
        </div>

        <div className="batch-rename-row">
          <div className="batch-rename-field">
            <label htmlFor="batch-rename-find">查找（可选）</label>
            <input
              id="batch-rename-find"
              className="input w-full"
              value={findText}
              placeholder="原名称中要替换的文字"
              spellCheck={false}
              onChange={(event) => setFindText(event.target.value)}
            />
          </div>
          <div className="batch-rename-field">
            <label htmlFor="batch-rename-replace">替换为</label>
            <input
              id="batch-rename-replace"
              className="input w-full"
              value={replaceText}
              placeholder="留空表示删除"
              spellCheck={false}
              onChange={(event) => setReplaceText(event.target.value)}
            />
          </div>
        </div>

        <div className="batch-rename-row numbering">
          <div className="batch-rename-field">
            <label htmlFor="batch-rename-start">起始序号</label>
            <input
              id="batch-rename-start"
              className="input w-full"
              type="number"
              min={0}
              value={startValue}
              disabled={!usesNumber}
              onChange={(event) => setStartValue(event.target.value)}
            />
          </div>
          <div className="batch-rename-field">
            <label htmlFor="batch-rename-step">步长</label>
            <input
              id="batch-rename-step"
              className="input w-full"
              type="number"
              min={1}
              value={stepValue}
              disabled={!usesNumber}
              onChange={(event) => setStepValue(event.target.value)}
            />
          </div>
          <div className="batch-rename-field">
            <label htmlFor="batch-rename-digits">位数</label>
            <input
              id="batch-rename-digits"
              className="input w-full"
              type="number"
              min={1}
              max={8}
              value={digitsValue}
              disabled={!usesNumber}
              onChange={(event) => setDigitsValue(event.target.value)}
            />
          </div>
        </div>
        <div className="batch-rename-note">
          {usesNumber
            ? '模板包含 {n}，序号按列表顺序递增，不足位数前面补 0。'
            : '在命名模板中加入 {n} 可启用自动序号设置。'}
        </div>

        <div className="batch-rename-preview-head">
          <span>预览 · {changedRows.length} 项将改名</span>
          {errorCount > 0 ? (
            <span className="batch-rename-error">{errorCount} 项需要修正</span>
          ) : (
            <span className="text-dim">{rows.length} 项</span>
          )}
        </div>
        <div className="batch-rename-preview">
          {rows.length === 0 ? (
            <div className="batch-rename-empty">没有选中项目。</div>
          ) : (
            <table className="batch-rename-table">
              <thead>
                <tr>
                  <th>原名称</th>
                  <th>新名称</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.node.path} className={row.error ? 'has-error' : ''}>
                    <td title={row.node.path}>{row.node.name}</td>
                    <td title={row.newName}>{row.newName || '（空）'}</td>
                    <td className={row.error ? 'state error' : row.changed ? 'state changed' : 'state'}>
                      {row.error || (row.changed ? '将改名' : '不变')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Modal>
  )
}
