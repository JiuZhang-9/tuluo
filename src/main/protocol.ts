import { protocol } from 'electron'
import { createReadStream, promises as fs } from 'node:fs'
import { Readable } from 'node:stream'
import { mimeFor } from './files'
import { isAllowedPath } from './storage'

export const FILE_SCHEME = 'tuluo'

export function registerFileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: FILE_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: false
      }
    }
  ])
}

function parseRange(
  header: string | null,
  size: number
): { start: number; end: number } | null | 'invalid' {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return 'invalid'
  const [, startText, endText] = match
  if (!startText && !endText) return 'invalid'

  let start: number
  let end: number
  if (!startText) {
    const suffix = Number(endText)
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(startText)
    end = endText ? Number(endText) : size - 1
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= size) {
    return 'invalid'
  }
  return { start, end: Math.min(end, size - 1) }
}

export function registerFileProtocol(): void {
  protocol.handle(FILE_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      if (url.hostname !== 'file') {
        return new Response('Not found', { status: 404 })
      }
      const target = url.searchParams.get('path')
      if (!target) return new Response('Missing path', { status: 400 })
      if (!(await isAllowedPath(target))) {
        return new Response('Forbidden', { status: 403 })
      }

      const stat = await fs.stat(target)
      if (!stat.isFile()) return new Response('Not a file', { status: 400 })

      const headers = new Headers({
        'Content-Type': mimeFor(target),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=60'
      })

      if (request.method === 'HEAD') {
        headers.set('Content-Length', String(stat.size))
        return new Response(null, { status: 200, headers })
      }

      const range = parseRange(request.headers.get('range'), stat.size)
      if (range === 'invalid') {
        headers.set('Content-Range', `bytes */${stat.size}`)
        return new Response('Range not satisfiable', { status: 416, headers })
      }

      if (range) {
        const { start, end } = range
        headers.set('Content-Length', String(end - start + 1))
        headers.set('Content-Range', `bytes ${start}-${end}/${stat.size}`)
        const stream = createReadStream(target, { start, end })
        return new Response(Readable.toWeb(stream) as ReadableStream, { status: 206, headers })
      }

      headers.set('Content-Length', String(stat.size))
      const stream = createReadStream(target)
      return new Response(Readable.toWeb(stream) as ReadableStream, { status: 200, headers })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      return new Response(message, { status: 500 })
    }
  })
}
