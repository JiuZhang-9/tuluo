const modules = import.meta.glob('../../../../docs/releases/v*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

export interface ChangelogEntry {
  version: string
  versionParts: [number, number, number]
  body: string
}

function parseVersion(path: string): [number, number, number] | null {
  const match = path.match(/v(\d+)\.(\d+)\.(\d+)\.md$/)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export const CHANGELOG: ChangelogEntry[] = Object.entries(modules)
  .map(([path, raw]) => {
    const parts = parseVersion(path)
    if (!parts) return null
    const body = raw.replace(/^#\s+.*\r?\n+/, '').trim()
    return { version: `v${parts.join('.')}`, versionParts: parts, body }
  })
  .filter((entry): entry is ChangelogEntry => Boolean(entry))
  .sort((a, b) => {
    for (let index = 0; index < 3; index += 1) {
      if (a.versionParts[index] !== b.versionParts[index]) {
        return b.versionParts[index] - a.versionParts[index]
      }
    }
    return 0
  })
