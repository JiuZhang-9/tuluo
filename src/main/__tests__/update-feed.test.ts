import { describe, expect, it } from 'vitest'
import { parseLatestYml } from '../update-feed'

describe('parseLatestYml', () => {
  it('parses electron-builder latest.yml output', () => {
    const feed = parseLatestYml(`version: 1.8.1
files:
  - url: TuLuo-Setup-1.8.1.exe
    sha512: abc123==
    size: 223051312
path: TuLuo-Setup-1.8.1.exe
sha512: abc123==
releaseDate: '2026-12-15T01:00:00.000Z'
`)
    expect(feed.version).toBe('1.8.1')
    expect(feed.files).toEqual([
      { url: 'TuLuo-Setup-1.8.1.exe', sha512: 'abc123==', size: 223051312 }
    ])
    expect(feed.path).toBe('TuLuo-Setup-1.8.1.exe')
    expect(feed.sha512).toBe('abc123==')
    expect(feed.releaseDate).toBe('2026-12-15T01:00:00.000Z')
  })

  it('handles missing file list fallback fields and quoted values', () => {
    const feed = parseLatestYml(`version: "1.9.0"\npath: "app.exe"\nsha512: 'xyz'\n`)
    expect(feed.version).toBe('1.9.0')
    expect(feed.files).toEqual([])
    expect(feed.path).toBe('app.exe')
    expect(feed.sha512).toBe('xyz')
  })
})
