import { shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { FileNode } from '@shared/types'
import { classify, extensionOf, isPathInside, normalizePath, stableIdFromStat } from './files'
import { requireProject } from './storage'

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function sanitizeName(input: string): string {
  const name = input.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '')
  if (!name || name === '.' || name === '..') throw new Error('名称无效')
  if (RESERVED.test(name)) throw new Error('这是 Windows 保留名称，请换一个')
  if (name.length > 200) throw new Error('名称太长')
  return name
}

async function toNode(target: string, parentPath: string): Promise<FileNode> {
  const stat = await fs.stat(target)
  const name = path.basename(target)
  return {
    id: stableIdFromStat(stat, normalizePath(target)),
    path: normalizePath(target),
    name,
    parentPath: normalizePath(parentPath),
    isDirectory: stat.isDirectory(),
    kind: classify(name, stat.isDirectory()),
    ext: extensionOf(name),
    size: stat.isDirectory() ? 0 : stat.size,
    mtimeMs: stat.mtimeMs
  }
}

async function projectRootFor(target: string): Promise<string> {
  const projects = await import('./storage')
  const list = await projects.listProjects()
  const normalized = normalizePath(target)
  const project = list.find((item) => isPathInside(normalized, item.rootPath))
  if (!project) throw new Error('路径不在任何项目中')
  return project.rootPath
}

export async function createFolder(parentPath: string, name: string): Promise<FileNode> {
  const parent = normalizePath(parentPath)
  await projectRootFor(parent)
  const stat = await fs.stat(parent)
  if (!stat.isDirectory()) throw new Error('目标不是文件夹')
  const clean = sanitizeName(name)
  const target = path.join(parent, clean)
  try {
    await fs.mkdir(target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名文件夹已存在')
    throw error
  }
  return toNode(target, parent)
}

export async function renameNode(targetPath: string, newName: string): Promise<FileNode> {
  const target = normalizePath(targetPath)
  const root = await projectRootFor(target)
  if (target.toLowerCase() === root.toLowerCase()) throw new Error('不能重命名项目根目录')
  const clean = sanitizeName(newName)
  const parent = path.dirname(target)
  const next = path.join(parent, clean)
  if (next.toLowerCase() !== target.toLowerCase()) {
    try {
      await fs.access(next)
      throw new Error('同名文件或文件夹已存在')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  await fs.rename(target, next)
  return toNode(next, parent)
}

export async function moveNode(targetPath: string, destDir: string): Promise<FileNode> {
  const target = normalizePath(targetPath)
  const root = await projectRootFor(target)
  const dest = normalizePath(destDir)
  if (!isPathInside(dest, root)) throw new Error('目标文件夹不在同一项目中')
  if (target.toLowerCase() === root.toLowerCase()) throw new Error('不能移动项目根目录')

  const destStat = await fs.stat(dest)
  if (!destStat.isDirectory()) throw new Error('目标不是文件夹')
  if (dest.toLowerCase() === path.dirname(target).toLowerCase()) {
    return toNode(target, path.dirname(target))
  }
  if (isPathInside(dest, target)) throw new Error('不能把文件夹移动到它自己里面')

  const next = path.join(dest, path.basename(target))
  try {
    await fs.access(next)
    throw new Error('目标位置已有同名文件')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  try {
    await fs.rename(target, next)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await fs.cp(target, next, { recursive: true, errorOnExist: true })
    await shell.trashItem(target)
  }
  return toNode(next, dest)
}

export async function trashNodes(paths: string[]): Promise<void> {
  const unique = Array.from(new Set(paths.map((item) => normalizePath(item))))
  for (const target of unique) {
    const root = await projectRootFor(target)
    if (target.toLowerCase() === root.toLowerCase()) throw new Error('不能删除项目根目录')
    try {
      await shell.trashItem(target)
    } catch {
      // Item may already be gone; continue.
    }
  }
}

export async function collectFiles(paths: string[]): Promise<string[]> {
  const result: string[] = []
  const walk = async (target: string): Promise<void> => {
    const stat = await fs.stat(target)
    if (stat.isFile()) {
      result.push(target)
      return
    }
    const entries = await fs.readdir(target, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      await walk(path.join(target, entry.name))
    }
  }
  for (const target of paths) await walk(target)
  return result
}

export async function requireProjectForPath(target: string): Promise<string> {
  return projectRootFor(target)
}
