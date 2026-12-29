import { promises as fs } from 'node:fs'
import AdmZip from 'adm-zip'
import type { ArchiveListing } from '@shared/types'
import { normalizePath } from './files'
import { isLibraryFilePath } from './library'
import { isAllowedPath } from './storage'

const LIMIT = 5000

export async function listArchive(filePath: string): Promise<ArchiveListing> {
  const target = normalizePath(filePath)
  if (!(await isAllowedPath(target)) && !(await isLibraryFilePath(target))) {
    throw new Error('没有权限读取该文件')
  }
  const data = await fs.readFile(target)
  const zip = new AdmZip(data)
  const all = zip.getEntries()
  const entries = all.slice(0, LIMIT).map((entry) => ({
    name: entry.entryName,
    size: entry.header.size,
    isDirectory: entry.isDirectory
  }))
  entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true })
  })
  return { entries, truncated: all.length > LIMIT }
}
