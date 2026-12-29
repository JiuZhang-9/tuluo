import path from 'node:path'
import type { NodeKind } from '@shared/types'

const KIND_BY_EXT: Record<string, NodeKind> = {
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  avif: 'image',
  heic: 'image',
  heif: 'image',
  tif: 'image',
  tiff: 'image',
  ico: 'image',
  psd: 'image',
  psb: 'image',
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  avi: 'video',
  webm: 'video',
  m4v: 'video',
  wmv: 'video',
  flv: 'video',
  mpg: 'video',
  mpeg: 'video',
  mp3: 'audio',
  wav: 'audio',
  flac: 'audio',
  aac: 'audio',
  m4a: 'audio',
  ogg: 'audio',
  wma: 'audio',
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  rtf: 'word',
  odt: 'word',
  xls: 'excel',
  xlsx: 'excel',
  csv: 'excel',
  ods: 'excel',
  ppt: 'ppt',
  pptx: 'ppt',
  odp: 'ppt',
  txt: 'text',
  md: 'text',
  markdown: 'text',
  log: 'text',
  ini: 'text',
  json: 'code',
  jsonc: 'code',
  xml: 'code',
  yaml: 'code',
  yml: 'code',
  toml: 'code',
  js: 'code',
  jsx: 'code',
  ts: 'code',
  tsx: 'code',
  css: 'code',
  scss: 'code',
  less: 'code',
  html: 'code',
  htm: 'code',
  py: 'code',
  java: 'code',
  c: 'code',
  h: 'code',
  cpp: 'code',
  hpp: 'code',
  cs: 'code',
  go: 'code',
  rs: 'code',
  sh: 'code',
  bat: 'code',
  ps1: 'code',
  sql: 'code',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  bz2: 'archive',
  xz: 'archive',
  dwg: 'cad',
  dxf: 'cad',
  dwf: 'cad',
  exe: 'app',
  msi: 'app',
  lnk: 'app',
  appx: 'app',
  msix: 'app'
}

export const JUNK_NAMES = new Set([
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  'ehthumbs.db',
  '$RECYCLE.BIN',
  'System Volume Information'
])

export function classify(name: string, isDirectory: boolean): NodeKind {
  if (isDirectory) return 'folder'
  const ext = path.extname(name).slice(1).toLowerCase()
  return KIND_BY_EXT[ext] ?? 'other'
}

export function extensionOf(name: string): string {
  return path.extname(name).slice(1).toLowerCase()
}

export function normalizePath(p: string): string {
  return path.normalize(path.resolve(p))
}

export function stableIdFromStat(
  stat: { dev?: number | bigint; ino?: number | bigint },
  normalizedPath: string
): string {
  const dev = Number(stat.dev ?? 0)
  const ino = Number(stat.ino ?? 0)
  if (Number.isFinite(dev) && Number.isFinite(ino) && ino > 0) {
    return `${dev}:${ino}`
  }
  return `path:${normalizedPath}`
}

export function isPathInside(child: string, parent: string): boolean {
  const rel = path.relative(normalizePath(parent), normalizePath(child))
  if (!rel) return true
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false
  return true
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  ico: 'image/x-icon',
  psd: 'image/vnd.adobe.photoshop',
  psb: 'image/vnd.adobe.photoshop',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  webm: 'video/webm',
  m4v: 'video/x-m4v',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  markdown: 'text/plain; charset=utf-8',
  log: 'text/plain; charset=utf-8',
  ini: 'text/plain; charset=utf-8',
  json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  ts: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf'
}

export function mimeFor(filePath: string): string {
  const ext = extensionOf(filePath)
  return MIME_BY_EXT[ext] ?? 'application/octet-stream'
}
