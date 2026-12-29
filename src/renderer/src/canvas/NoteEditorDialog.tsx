import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import type { CanvasNote } from '@shared/types'
import { Modal } from '../components/Dialog'

const MIN_HEIGHT = 150
const DEFAULT_HEIGHT = 220

export function NoteEditorDialog({
  open,
  note,
  onClose,
  onSave
}: {
  open: boolean
  note: CanvasNote | null
  onClose: () => void
  onSave: (text: string) => void
}): React.JSX.Element | null {
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setText(note?.text ?? '')
    setExpanded(false)
    setHeight(DEFAULT_HEIGHT)
  }, [open, note?.id])

  const save = (): void => {
    onSave(text)
    onClose()
  }

  const startResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    const startY = event.clientY
    const startHeight = height
    const previousCursor = document.body.style.cursor
    const previousSelect = document.body.style.userSelect
    document.body.style.cursor = 'ns-resize'
    document.body.style.userSelect = 'none'
    const maxHeight = Math.max(MIN_HEIGHT + 100, Math.round(window.innerHeight * 0.62))
    const onMove = (moveEvent: PointerEvent): void => {
      const next = Math.min(maxHeight, Math.max(MIN_HEIGHT, startHeight + (moveEvent.clientY - startY)))
      setHeight(Math.round(next))
    }
    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousSelect
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
  }

  return (
    <Modal
      open={open}
      title={expanded ? '编辑便签 · 展开模式' : '编辑便签'}
      width={expanded ? 860 : 580}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn note-expand-btn mr-auto"
            title={expanded ? '恢复默认宽度' : '展开编辑窗口'}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <Minimize2 size={13.5} /> : <Maximize2 size={13.5} />}
            {expanded ? '恢复默认' : '展开编辑'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            保存
          </button>
        </>
      }
    >
      <div className="note-editor">
        <div className="note-editor-head">
          <label htmlFor="note-editor-text">便签内容</label>
          <span>仅显示在当前文件夹层级 · Ctrl+Enter 保存 · Esc 取消</span>
        </div>
        <div ref={boxRef} className="note-editor-box" style={{ height }}>
          <textarea
            id="note-editor-text"
            data-autofocus
            className="note-editor-textarea"
            value={text}
            placeholder="写点项目说明、现场提醒、待确认事项…"
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                save()
              }
            }}
          />
          <div
            className="note-resize-grip"
            title="上下拖动调整编辑框高度"
            aria-label="拖动调整编辑框高度"
            role="separator"
            onPointerDown={startResize}
          />
        </div>
      </div>
    </Modal>
  )
}
