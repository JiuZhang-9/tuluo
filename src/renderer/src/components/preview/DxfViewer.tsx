import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import DxfParser from 'dxf-parser'

interface Point {
  x: number
  y: number
}

interface PolylineShape {
  kind: 'polyline'
  points: Point[]
  closed: boolean
}

interface CircleShape {
  kind: 'circle'
  cx: number
  cy: number
  r: number
}

interface ArcShape {
  kind: 'arc'
  cx: number
  cy: number
  r: number
  start: number
  end: number
}

interface TextShape {
  kind: 'text'
  x: number
  y: number
  text: string
  height: number
  rotation: number
}

type Shape = PolylineShape | CircleShape | ArcShape | TextShape

function parseDxf(text: string): Shape[] {
  const parser = new DxfParser()
  const dxf = parser.parseSync(text)
  if (!dxf) return []
  const shapes: Shape[] = []
  const entities = (dxf.entities ?? []) as unknown as Array<Record<string, unknown>>

  for (const entity of entities) {
    const type = String(entity.type ?? '')
    if (type === 'LINE') {
      const vertices = (entity.vertices ?? []) as Point[]
      if (vertices.length >= 2) shapes.push({ kind: 'polyline', points: vertices, closed: false })
    } else if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
      const vertices = (entity.vertices ?? []) as Point[]
      if (vertices.length >= 2) {
        shapes.push({
          kind: 'polyline',
          points: vertices,
          closed: Boolean(entity.shape ?? entity.closed)
        })
      }
    } else if (type === 'CIRCLE') {
      const center = entity.center as Point | undefined
      if (center && typeof entity.radius === 'number') {
        shapes.push({ kind: 'circle', cx: center.x, cy: center.y, r: entity.radius })
      }
    } else if (type === 'ARC') {
      const center = entity.center as Point | undefined
      if (center && typeof entity.radius === 'number') {
        shapes.push({
          kind: 'arc',
          cx: center.x,
          cy: center.y,
          r: entity.radius,
          start: Number(entity.startAngle ?? 0),
          end: Number(entity.endAngle ?? 360)
        })
      }
    } else if (type === 'TEXT' || type === 'MTEXT') {
      const position =
        (entity.startPoint as Point | undefined) ??
        (entity.position as Point | undefined) ??
        (entity.insertionPoint as Point | undefined)
      const value = String(entity.text ?? entity.value ?? '').replace(/\\P/g, '\n')
      if (position && value) {
        shapes.push({
          kind: 'text',
          x: position.x,
          y: position.y,
          text: value.slice(0, 200),
          height: Number(entity.height ?? entity.characterHeight ?? 8),
          rotation: Number(entity.rotation ?? 0)
        })
      }
    } else if (type === 'SOLID' || type === '3DFACE') {
      const points = (entity.points ?? []) as Point[]
      if (points.length >= 3) shapes.push({ kind: 'polyline', points, closed: true })
    }
  }

  return shapes
}

export function DxfViewer({ filePath }: { filePath: string }): React.JSX.Element {
  const [shapes, setShapes] = useState<Shape[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setShapes(null)
    setError(null)
    window.tuluo
      .readText(filePath)
      .then((result) => {
        if (cancelled) return
        setShapes(parseDxf(result.content))
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : 'DXF 加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [filePath])

  const geometry = useMemo(() => {
    if (!shapes || shapes.length === 0) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    const include = (x: number, y: number): void => {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    for (const shape of shapes) {
      if (shape.kind === 'polyline') {
        for (const point of shape.points) include(point.x, point.y)
      } else if (shape.kind === 'circle' || shape.kind === 'arc') {
        include(shape.cx - shape.r, shape.cy - shape.r)
        include(shape.cx + shape.r, shape.cy + shape.r)
      } else {
        include(shape.x, shape.y)
      }
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
    const padding = Math.max((maxX - minX) * 0.04, (maxY - minY) * 0.04, 2)
    minX -= padding
    minY -= padding
    maxX += padding
    maxY += padding
    const width = Math.max(maxX - minX, 1)
    const height = Math.max(maxY - minY, 1)
    const flipY = (y: number): number => maxY - y

    const elements: React.ReactNode[] = []
    for (let index = 0; index < shapes.length; index += 1) {
      const shape = shapes[index]
      if (shape.kind === 'polyline') {
        const points = shape.points
          .map((point) => `${point.x},${flipY(point.y)}`)
          .join(' ')
        elements.push(
          shape.closed ? (
            <polygon
              key={index}
              points={points}
              fill="none"
              stroke="#c6d0e2"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ) : (
            <polyline
              key={index}
              points={points}
              fill="none"
              stroke="#c6d0e2"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )
        )
      } else if (shape.kind === 'circle') {
        elements.push(
          <circle
            key={index}
            cx={shape.cx}
            cy={flipY(shape.cy)}
            r={shape.r}
            fill="none"
            stroke="#c6d0e2"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )
      } else if (shape.kind === 'arc') {
        const start = (shape.start * Math.PI) / 180
        const end = (shape.end * Math.PI) / 180
        const x1 = shape.cx + shape.r * Math.cos(start)
        const y1 = flipY(shape.cy + shape.r * Math.sin(start))
        const x2 = shape.cx + shape.r * Math.cos(end)
        const y2 = flipY(shape.cy + shape.r * Math.sin(end))
        let sweep = ((shape.end - shape.start) % 360 + 360) % 360
        if (sweep === 0) sweep = 360
        const largeArc = sweep > 180 ? 1 : 0
        elements.push(
          <path
            key={index}
            d={`M ${x1} ${y1} A ${shape.r} ${shape.r} 0 ${largeArc} 0 ${x2} ${y2}`}
            fill="none"
            stroke="#c6d0e2"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )
      } else {
        elements.push(
          <text
            key={index}
            x={shape.x}
            y={flipY(shape.y)}
            fill="#dbe2ef"
            fontSize={Math.max(shape.height, 2)}
            transform={shape.rotation ? `rotate(${-shape.rotation} ${shape.x} ${flipY(shape.y)})` : undefined}
          >
            {shape.text}
          </text>
        )
      }
    }
    return { elements, viewBox: `${minX} ${minY} ${width} ${height}` }
  }, [shapes])

  if (error) {
    return (
      <div className="w-full rounded-lg border border-rose/20 bg-rose/5 p-4 text-[12px] text-rose">
        DXF 预览失败：{error}
      </div>
    )
  }

  if (!shapes) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
        <Loader2 size={15} className="animate-spin" />
        正在解析 DXF…
      </div>
    )
  }

  if (!geometry) {
    return (
      <div className="w-full rounded-lg border border-white/8 bg-white/[0.02] p-6 text-center text-[11.5px] text-muted">
        这个 DXF 里没有可显示的二维图元（LINE / POLYLINE / CIRCLE / ARC / TEXT）。
      </div>
    )
  }

  return (
    <div className="w-full overflow-auto rounded-lg border border-white/8 bg-[#10151d] p-2">
      <svg
        viewBox={geometry.viewBox}
        className="h-auto w-full"
        style={{ maxHeight: '66vh' }}
        preserveAspectRatio="xMidYMid meet"
      >
        {geometry.elements}
      </svg>
    </div>
  )
}
