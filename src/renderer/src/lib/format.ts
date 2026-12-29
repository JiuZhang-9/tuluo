export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, index)
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`
}

export function formatDate(timestamp: number): string {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return sameYear
    ? `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
    : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayISO(): string {
  const date = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatRelative(timestamp: number): string {  if (!timestamp) return '—'
  const diff = Date.now() - timestamp
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`
  return formatDate(timestamp)
}

export function shortenPath(value: string, max = 52): string {
  if (value.length <= max) return value
  const head = value.slice(0, Math.max(12, Math.floor(max * 0.36)))
  const tail = value.slice(value.length - Math.floor(max * 0.5))
  return `${head}…${tail}`
}

export function parentDirectories(filePath: string, rootPath: string): string[] {
  const separator = filePath.includes('\\') ? '\\' : '/'
  const normalizedRoot = rootPath.replace(/[\\/]+$/, '')
  const result: string[] = [normalizedRoot]
  if (!filePath.startsWith(normalizedRoot)) return result
  const relative = filePath
    .slice(normalizedRoot.length)
    .replace(/^[\\/]+/, '')
    .split(/[\\/]/)
    .filter(Boolean)
  let current = normalizedRoot
  for (const part of relative.slice(0, -1)) {
    current = `${current}${separator}${part}`
    result.push(current)
  }
  return result
}

export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  return error.message
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error:\s*/, '')
    .slice(0, 400)
}
