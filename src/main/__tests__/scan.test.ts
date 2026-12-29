import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanDirectory, scanFolderInfo } from '../scan'

let root = ''

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'tuluo-scan-'))
  await fs.mkdir(path.join(root, '09 文件夹'))
  await fs.mkdir(path.join(root, '01 文件夹'))
  for (let i = 1; i <= 25; i += 1) {
    await fs.writeFile(path.join(root, `文件-${String(i).padStart(2, '0')}.txt`), 'x')
  }
})

afterAll(async () => {
  if (root) await fs.rm(root, { recursive: true, force: true })
})

describe('scanDirectory paging', () => {
  it('returns folders first, then numeric-aware name order', async () => {
    const result = await scanDirectory(root, { offset: 0, limit: 3 })
    expect(result.total).toBe(27)
    expect(result.children).toHaveLength(3)
    expect(result.children.map((node) => node.name)).toEqual(['01 文件夹', '09 文件夹', '文件-01.txt'])
    expect(result.hasMore).toBe(true)
    expect(result.offset).toBe(0)
    expect(result.limit).toBe(3)
    expect(result.truncated).toBe(false)
  })

  it('pages through the same sorted list without gaps or duplicates', async () => {
    const names: string[] = []
    let offset = 0
    let guard = 0
    while (guard < 10) {
      guard += 1
      const page = await scanDirectory(root, { offset, limit: 10 })
      names.push(...page.children.map((node) => node.name))
      offset = page.offset + page.limit
      if (!page.hasMore) break
    }
    expect(names).toHaveLength(27)
    expect(new Set(names).size).toBe(27)
    expect(names[0]).toBe('01 文件夹')
    expect(names[26]).toBe('文件-25.txt')
  })

  it('returns an empty final page and no more when offset is past the end', async () => {
    const page = await scanDirectory(root, { offset: 100, limit: 10 })
    expect(page.children).toEqual([])
    expect(page.hasMore).toBe(false)
    expect(page.total).toBe(27)
  })

  it('keeps the old default behaviour for callers such as MCP', async () => {
    const all = await scanDirectory(root)
    expect(all.children).toHaveLength(27)
    expect(all.total).toBe(27)
    expect(all.hasMore).toBe(false)
  })
})

describe('scanDirectory type filters', () => {
  it('filters files by kinds, excludes folders, and paginates filtered results', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tuluo-filter-'))
    try {
      for (let i = 1; i <= 12; i += 1) {
        const ext = i % 3 === 0 ? 'docx' : i % 3 === 1 ? 'txt' : 'pptx'
        await fs.writeFile(path.join(dir, `doc-${String(i).padStart(2, '0')}.${ext}`), 'x')
      }
      for (let i = 1; i <= 3; i += 1) {
        await fs.writeFile(path.join(dir, `sheet-${i}.xlsx`), 'x')
      }
      await fs.writeFile(path.join(dir, 'manual.pdf'), 'x')
      await fs.writeFile(path.join(dir, 'photo.png'), 'x')
      await fs.writeFile(path.join(dir, 'tool.exe'), 'x')
      await fs.mkdir(path.join(dir, 'subfolder'))

      const first = await scanDirectory(dir, {
        offset: 0,
        limit: 10,
        kinds: ['word', 'text', 'code', 'ppt']
      })
      expect(first.total).toBe(12)
      expect(first.children).toHaveLength(10)
      expect(first.hasMore).toBe(true)
      expect(first.children.every((node) => !node.isDirectory)).toBe(true)
      expect(first.children.every((node) => ['word', 'text', 'ppt'].includes(node.kind))).toBe(true)

      const second = await scanDirectory(dir, {
        offset: 10,
        limit: 10,
        kinds: ['word', 'text', 'code', 'ppt']
      })
      expect(second.total).toBe(12)
      expect(second.children).toHaveLength(2)
      expect(second.hasMore).toBe(false)

      const apps = await scanDirectory(dir, { offset: 0, limit: 10, kinds: ['app'] })
      expect(apps.total).toBe(1)
      expect(apps.children[0].name).toBe('tool.exe')
      expect(apps.children[0].kind).toBe('app')

      const sheets = await scanDirectory(dir, { offset: 0, limit: 10, kinds: ['excel'] })
      expect(sheets.total).toBe(3)
      expect(sheets.children.map((node) => node.name)).toEqual([
        'sheet-1.xlsx',
        'sheet-2.xlsx',
        'sheet-3.xlsx'
      ])

      const emptyFilter = await scanDirectory(dir, { offset: 0, limit: 10, kinds: ['audio'] })
      expect(emptyFilter.total).toBe(0)
      expect(emptyFilter.children).toEqual([])
      expect(emptyFilter.hasMore).toBe(false)

      const unfiltered = await scanDirectory(dir, { offset: 0, limit: 50 })
      expect(unfiltered.total).toBe(19)
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})

describe('scanFolderInfo', () => {
  it('counts folders and files by kind for the folder detail panel', async () => {
    const target = path.join(root, '09 文件夹')
    await fs.writeFile(path.join(target, 'image.png'), 'x')
    await fs.writeFile(path.join(target, 'image.jpg'), 'x')
    const info = await scanFolderInfo(target)
    expect(info.total).toBe(2)
    expect(info.folders).toBe(0)
    expect(info.files).toBe(2)
    expect(info.types).toEqual([{ kind: 'image', count: 2 }])
    expect(info.birthtimeMs).toBeGreaterThan(0)
    expect(info.mtimeMs).toBeGreaterThan(0)
    await expect(scanFolderInfo(path.join(root, '文件-01.txt'))).rejects.toThrow('目标不是文件夹')
  })
})
