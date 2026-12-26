import { useEffect, useMemo, useState } from 'react'
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents
} from 'react-leaflet'
import L from 'leaflet'
import shpjs from 'shpjs'
import { kml as kmlToGeoJson } from '@tmcw/togeojson'
import type { Feature, FeatureCollection, GeoJsonObject, Geometry } from 'geojson'
import { Eye, EyeOff, Layers, MapPinned, Plus, Trash2, Upload } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import type { VectorFile } from '@shared/types'
import { errorText, formatDate } from '../lib/format'
import { useAppStore } from '../store'

const LAYER_COLORS = ['#2c55d9', '#2379ae', '#157f70', '#9c6e0c', '#b94e30', '#7a5b82']

interface MapLayer {
  id: string
  name: string
  color: string
  data: FeatureCollection
  visible: boolean
  loadedAt: number
}

function arrayBufferOf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}

export async function parseVector(file: VectorFile): Promise<FeatureCollection> {
  const decoder = new TextDecoder('utf-8')
  if (file.kind === 'geojson') {
    const parsed = JSON.parse(decoder.decode(file.data)) as GeoJsonObject
    if (parsed.type === 'FeatureCollection') return parsed as FeatureCollection
    if (parsed.type === 'Feature') {
      return { type: 'FeatureCollection', features: [parsed as Feature] }
    }
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: parsed as Geometry, properties: {} }]
    }
  }

  if (file.kind === 'kml') {
    const document = new DOMParser().parseFromString(decoder.decode(file.data), 'text/xml')
    return kmlToGeoJson(document) as FeatureCollection
  }

  if (file.kind === 'shp') {
    const geometries = shpjs.parseShp(arrayBufferOf(file.data), file.prj)
    const properties = file.dbf
      ? shpjs.parseDbf(
          arrayBufferOf(file.dbf),
          new TextEncoder().encode('UTF-8') as unknown as Buffer
        )
      : []
    return {
      type: 'FeatureCollection',
      features: geometries.map((geometry, index) => ({
        type: 'Feature',
        geometry,
        properties: (properties[index] as Record<string, unknown>) ?? {}
      }))
    }
  }

  if (file.kind === 'zip') {
    const result = await shpjs(arrayBufferOf(file.data))
    const collection = Array.isArray(result) ? result[0] : result
    if (!collection) throw new Error('压缩包里没有可识别的 shapefile')
    return collection as FeatureCollection
  }

  throw new Error('不支持的地图文件类型')
}

function FitBounds({
  request
}: {
  request: { data: FeatureCollection; token: number } | null
}): null {
  const map = useMap()
  useEffect(() => {
    if (!request) return
    try {
      const layer = L.geoJSON(request.data as unknown as GeoJsonObject)
      const bounds = layer.getBounds()
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 })
    } catch {
      // ignore invalid geometries
    }
  }, [request, map])
  return null
}

function CenterTracker({ onChange }: { onChange: (center: [number, number]) => void }): null {
  useMapEvents({
    moveend: (event) => {
      const center = event.target.getCenter()
      onChange([center.lat, center.lng])
    }
  })
  return null
}

export function MapPage(): React.JSX.Element {
  const currentProjectId = useAppStore((s) => s.currentProjectId)
  const projects = useAppStore((s) => s.projects)
  const projectData = useAppStore((s) => s.projectData)
  const updateProjectData = useAppStore((s) => s.updateProjectData)
  const openProject = useAppStore((s) => s.openProject)
  const notify = useAppStore((s) => s.notify)
  const [baseLayer, setBaseLayer] = useState<'vector' | 'satellite'>('vector')
  const [layers, setLayers] = useState<MapLayer[]>([])
  const [fitRequest, setFitRequest] = useState<{ data: FeatureCollection; token: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [center, setCenter] = useState<[number, number]>([34.5, 108.9])

  const project = projects.find((item) => item.id === currentProjectId)
  const points = useMemo(
    () => (currentProjectId && projectData ? projectData.mapPoints : []),
    [currentProjectId, projectData]
  )
  const visibleLayers = layers.filter((layer) => layer.visible)

  const openFile = (): void => {
    void (async () => {
      setLoading(true)
      try {
        const file = await window.tuluo.openVectorFile()
        if (!file) return
        const data = await parseVector(file)
        if (!data.features || data.features.length === 0) {
          notify('error', '这个文件里没有可显示的要素')
          return
        }
        setLayers((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            name: file.name,
            color: LAYER_COLORS[current.length % LAYER_COLORS.length],
            data,
            visible: true,
            loadedAt: Date.now()
          }
        ])
        setFitRequest({ data, token: Date.now() })
        notify('success', `已加载 ${file.name}（${data.features.length} 个要素）`)
      } catch (error) {
        notify('error', `地图文件解析失败：${errorText(error)}`)
      } finally {
        setLoading(false)
      }
    })()
  }

  const addProjectPoint = (): void => {
    if (!currentProjectId || !project) {
      notify('error', '请先打开一个项目，再在地图上标注')
      return
    }
    const name = project.name
    updateProjectData((data) => ({
      ...data,
      mapPoints: [
        ...data.mapPoints,
        {
          id: crypto.randomUUID(),
          name,
          lat: center[0],
          lng: center[1]
        }
      ]
    }))
    notify('success', `已在 ${center[0].toFixed(4)}, ${center[1].toFixed(4)} 标注「${name}」`)
  }

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[264px] flex-none flex-col border-r border-white/[0.06]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <div>
            <div className="text-[13px] font-semibold text-text">项目地图</div>
            <div className="mt-0.5 text-[10.5px] text-dim">KML / KMZ / GeoJSON / SHP</div>
          </div>
          <div className="flex gap-1">
            {(
              [
                ['vector', '矢量'],
                ['satellite', '影像']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`badge cursor-pointer text-[9.5px] transition-colors ${
                  baseLayer === key ? 'border-white/20 bg-white/8 text-text' : 'hover:text-text'
                }`}
                onClick={() => setBaseLayer(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 px-3 py-3">
          <button className="btn btn-primary" disabled={loading} onClick={openFile}>
            <Upload size={14} />
            {loading ? '解析中…' : '打开地图文件'}
          </button>
          <button className="btn" onClick={addProjectPoint}>
            <MapPinned size={14} />
            标注地图中心
          </button>
          {project ? (
            <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-dim">
              当前项目：{project.name}
              <br />
              已标注 {points.length} 个点位
            </div>
          ) : (
            <div className="rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-[10.5px] leading-relaxed text-dim">
              打开项目后，可以把地图中心标注为项目点位，随项目数据一起保存。
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-4 pb-1 pt-2 text-[10px] text-dim">
          <MapPinned size={11} />
          项目 · {projects.length}
        </div>
        <div className="max-h-[190px] overflow-auto px-2">
          {projects.map((item) => (
            <button
              key={item.id}
              className={`mb-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[10.5px] ${
                item.id === currentProjectId
                  ? 'bg-accent/10 text-accent'
                  : 'text-muted hover:bg-white/5'
              }`}
              onClick={() => void openProject(item.id)}
            >
              <span className="h-1.5 w-1.5 flex-none rounded-full bg-current" />
              <span className="truncate">{item.name}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 px-4 pb-1 pt-2 text-[10px] text-dim">
          <Layers size={11} />
          图层 · {layers.length}
        </div>
        <div className="scroll-area flex-1 px-2">
          {layers.length === 0 ? (
            <div className="px-3 py-8 text-center text-[10.5px] leading-relaxed text-dim">
              还没有地图图层
              <br />
              支持 .kml / .kmz / .geojson / .shp / shapefile 压缩包
            </div>
          ) : (
            layers.map((layer) => (
              <div
                key={layer.id}
                className="group mb-1 flex items-start gap-2 rounded-lg px-2.5 py-2 hover:bg-white/5"
              >
                <span
                  className="mt-1 h-2 w-2 flex-none rounded-full"
                  style={{ background: layer.color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] text-muted" title={layer.name}>
                    {layer.name}
                  </div>
                  <div className="mt-0.5 text-[9.5px] text-dim">
                    {layer.data.features.length} 个要素
                  </div>
                </div>
                <button
                  className="icon-btn h-5 w-5 flex-none"
                  title={layer.visible ? '隐藏图层' : '显示图层'}
                  onClick={() =>
                    setLayers((current) =>
                      current.map((item) =>
                        item.id === layer.id ? { ...item, visible: !item.visible } : item
                      )
                    )
                  }
                >
                  {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                </button>
                <button
                  className="icon-btn h-5 w-5 flex-none opacity-0 group-hover:opacity-100"
                  title="移除图层"
                  onClick={() =>
                    setLayers((current) => current.filter((item) => item.id !== layer.id))
                  }
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))
          )}
        </div>

        {points.length > 0 ? (
          <div className="border-t border-white/[0.06] px-3 py-2.5">
            <div className="mb-1 text-[10px] text-dim">项目点位</div>
            {points.map((point) => (
              <div key={point.id} className="flex items-center gap-2 py-0.5 text-[10.5px] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                <span className="truncate">{point.name}</span>
                <button
                  className="ml-auto text-[9.5px] text-dim hover:text-rose"
                  onClick={() =>
                    updateProjectData((data) => ({
                      ...data,
                      mapPoints: data.mapPoints.filter((item) => item.id !== point.id)
                    }))
                  }
                >
                  移除
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="border-t border-white/[0.06] px-4 py-2 text-[9.5px] leading-relaxed text-dim">
          底图 © OpenStreetMap 贡献者
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col p-3">
        <div className="map-container">
          <MapContainer
            center={[34.5, 108.9]}
            zoom={4}
            style={{ height: '100%', width: '100%' }}
            preferCanvas
          >
            <TileLayer
              key={baseLayer}
              className={baseLayer === 'satellite' ? 'map-tile-satellite' : 'map-tile-vector'}
              url={
                baseLayer === 'satellite'
                  ? 'https://webst01.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}'
                  : 'https://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}'
              }
              attribution={
                baseLayer === 'satellite' ? '高德影像' : '高德地图'
              }
            />
            <CenterTracker onChange={setCenter} />
            <FitBounds request={fitRequest} />
            {visibleLayers.map((layer) => (
              <GeoJSON
                key={layer.id}
                data={layer.data as unknown as GeoJsonObject}
                style={() => ({
                  color: layer.color,
                  weight: 2,
                  opacity: 0.9,
                  fillOpacity: 0.12
                })}
              />
            ))}
            {points.map((point) => (
              <CircleMarker
                key={point.id}
                center={[point.lat, point.lng]}
                radius={7}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#2c55d9',
                  fillOpacity: 1
                }}
              >
                <Tooltip>{point.name}</Tooltip>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
        <div className="mt-2 flex items-center gap-3 text-[10px] text-dim">
          <span>滚轮缩放 · 拖动平移</span>
          <span className="ml-auto">
            中心 {center[0].toFixed(4)}, {center[1].toFixed(4)}
          </span>
          {layers.length > 0 ? (
            <span>
              图层加载于 {formatDate(Math.max(...layers.map((layer) => layer.loadedAt)))}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}
