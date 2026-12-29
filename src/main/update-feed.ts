export interface UpdateFeedFile {
  url: string
  sha512?: string
  sha2?: string
  size?: number
  blockMapSize?: number
}

export interface UpdateFeed {
  version?: string
  files: UpdateFeedFile[]
  path?: string
  sha512?: string
  releaseDate?: string
}

function clean(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  return trimmed
}

function assignFileField(target: UpdateFeedFile, key: string, raw: string): void {
  const value = clean(raw)
  if (key === 'url') target.url = value
  else if (key === 'sha512') target.sha512 = value
  else if (key === 'sha2') target.sha2 = value
  else if (key === 'size') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) target.size = parsed
  } else if (key === 'blockMapSize') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) target.blockMapSize = parsed
  }
}

/** Minimal parser for electron-builder's latest.yml feed format. */
export function parseLatestYml(text: string): UpdateFeed {
  const feed: UpdateFeed = { files: [] }
  let inFiles = false
  let current: UpdateFeedFile | null = null

  const pushCurrent = (): void => {
    if (current?.url) feed.files.push(current)
    current = null
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '')
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    if (/^files:\s*$/.test(line)) {
      inFiles = true
      continue
    }

    if (inFiles) {
      const dash = line.match(/^\s*-\s+([A-Za-z0-9_]+):\s*(.*)$/)
      if (dash) {
        pushCurrent()
        current = { url: '' }
        assignFileField(current, dash[1], dash[2])
        continue
      }
      const prop = line.match(/^\s+([A-Za-z0-9_]+):\s*(.*)$/)
      if (prop && current) {
        assignFileField(current, prop[1], prop[2])
        continue
      }
      if (/^\S/.test(line)) {
        pushCurrent()
        inFiles = false
      }
    }

    if (!inFiles) {
      const top = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/)
      if (!top) continue
      const value = clean(top[2])
      if (top[1] === 'version') feed.version = value
      else if (top[1] === 'path') feed.path = value
      else if (top[1] === 'sha512') feed.sha512 = value
      else if (top[1] === 'releaseDate') feed.releaseDate = value
    }
  }

  pushCurrent()
  return feed
}
