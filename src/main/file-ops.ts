import { shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { constants as fsConstants, createWriteStream, promises as fs } from 'node:fs'
import path from 'node:path'
import archiver from 'archiver'
import AdmZip from 'adm-zip'
import * as XLSX from 'xlsx'
import type { CreateItemKind, FileNode, ImportPathsResult, TransferMode } from '@shared/types'
import { classify, extensionOf, isPathInside, normalizePath, stableIdFromStat } from './files'
import { requireProject } from './storage'

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

function isExistsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'EEXIST' || code === 'ERR_FS_CP_EEXIST'
}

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

async function createUniqueTarget(
  parent: string,
  base: string,
  ext: string,
  create: (target: string) => Promise<void>
): Promise<string> {
  for (let index = 1; index < 1000; index += 1) {
    const name = index === 1 ? `${base}${ext}` : `${base} ${index}${ext}`
    const target = path.join(parent, name)
    try {
      await create(target)
      return target
    } catch (error) {
      if (!isExistsError(error)) throw error
    }
  }
  throw new Error('无法生成不重复的文件名')
}

function docxTemplate(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    '[Content_Types].xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
      'utf8'
    )
  )
  zip.addFile(
    '_rels/.rels',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
      'utf8'
    )
  )
  zip.addFile(
    'word/_rels/document.xml.rels',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
      'utf8'
    )
  )
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:r><w:t xml:space="preserve">新建文档</w:t></w:r></w:p>
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr>
</w:body>
</w:document>`,
      'utf8'
    )
  )
  zip.addFile(
    'word/styles.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
</w:styles>`,
      'utf8'
    )
  )
  return zip.toBuffer()
}

function xlsxTemplate(): Buffer {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([['']])
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1')
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer
}

const CREATE_FILE_TEMPLATES: Record<
  Exclude<CreateItemKind, 'folder'>,
  { base: string; ext: string; make: () => Buffer | string }
> = {
  docx: { base: '新建 Word 文档', ext: '.docx', make: docxTemplate },
  xlsx: { base: '新建 Excel 表格', ext: '.xlsx', make: xlsxTemplate },
  txt: { base: '新建文本文档', ext: '.txt', make: () => '' },
  md: { base: '新建 Markdown 文档', ext: '.md', make: () => '# 新建文档\r\n\r\n' }
}

export async function createItem(parentPath: string, kind: CreateItemKind): Promise<FileNode> {
  const parent = normalizePath(parentPath)
  await projectRootFor(parent)
  const stat = await fs.stat(parent)
  if (!stat.isDirectory()) throw new Error('目标不是文件夹')

  if (kind === 'folder') {
    const target = await createUniqueTarget(parent, '新建文件夹', '', (pathToCreate) =>
      fs.mkdir(pathToCreate)
    )
    return toNode(target, parent)
  }

  const template = CREATE_FILE_TEMPLATES[kind]
  if (!template) throw new Error('不支持的新建类型')
  const target = await createUniqueTarget(parent, template.base, template.ext, async (pathToCreate) => {
    await fs.writeFile(pathToCreate, template.make(), { flag: 'wx' })
  })
  return toNode(target, parent)
}

export async function duplicateNode(targetPath: string): Promise<FileNode> {
  const target = normalizePath(targetPath)
  const root = await projectRootFor(target)
  if (target.toLowerCase() === root.toLowerCase()) throw new Error('不能创建项目根目录的副本')
  const parent = path.dirname(target)
  const stat = await fs.stat(target)
  if (stat.isDirectory()) {
    const dest = await createUniqueTarget(
      parent,
      `${path.basename(target)} - 副本`,
      '',
      (pathToCreate) => fs.cp(target, pathToCreate, { recursive: true, force: false, errorOnExist: true })
    )
    return toNode(dest, parent)
  }
  const ext = path.extname(target)
  const base = path.basename(target, ext)
  const dest = await createUniqueTarget(parent, `${base} - 副本`, ext, async (pathToCreate) => {
    await fs.copyFile(target, pathToCreate, fsConstants.COPYFILE_EXCL)
  })
  return toNode(dest, parent)
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

function splitBaseExt(name: string, isDirectory: boolean): { stem: string; ext: string } {
  if (isDirectory) return { stem: name, ext: '' }
  const ext = path.extname(name)
  return { stem: path.basename(name, ext), ext }
}

async function uniquePathInDir(
  destDir: string,
  name: string,
  isDirectory: boolean
): Promise<string> {
  let candidate = path.join(destDir, name)
  if (!(await pathExists(candidate))) return candidate
  const { stem, ext } = splitBaseExt(name, isDirectory)
  for (let index = 1; index < 1000; index += 1) {
    const nextName = index === 1 ? `${stem} - 副本${ext}` : `${stem} - 副本 ${index}${ext}`
    candidate = path.join(destDir, nextName)
    if (!(await pathExists(candidate))) return candidate
  }
  throw new Error('无法生成不重复的文件名')
}

async function copyEntryRaw(source: string, target: string, isDirectory: boolean): Promise<void> {
  if (isDirectory) {
    await fs.cp(source, target, { recursive: true, force: false, errorOnExist: true })
  } else {
    await fs.copyFile(source, target, fsConstants.COPYFILE_EXCL)
  }
}

async function copyEntryToDir(
  source: string,
  destDir: string,
  forceCopySuffix: boolean
): Promise<FileNode> {
  const stat = await fs.stat(source)
  const isDirectory = stat.isDirectory()
  const name = path.basename(source)
  if (
    isDirectory &&
    (destDir.toLowerCase() === source.toLowerCase() || isPathInside(destDir, source))
  ) {
    throw new Error(`不能把文件夹「${name}」复制到它自己里面`)
  }
  const direct = path.join(destDir, name)
  if (!forceCopySuffix && !(await pathExists(direct))) {
    try {
      await copyEntryRaw(source, direct, isDirectory)
      return toNode(direct, destDir)
    } catch (error) {
      if (!isExistsError(error)) throw error
    }
  }
  const { stem, ext } = splitBaseExt(name, isDirectory)
  const target = await createUniqueTarget(destDir, `${stem} - 副本`, ext, (pathToCreate) =>
    copyEntryRaw(source, pathToCreate, isDirectory)
  )
  return toNode(target, destDir)
}

export async function copyPaths(paths: string[], destDir: string): Promise<FileNode[]> {
  const dest = normalizePath(destDir)
  await projectRootFor(dest)
  const destStat = await fs.stat(dest)
  if (!destStat.isDirectory()) throw new Error('目标不是文件夹')
  const unique = Array.from(
    new Set(
      paths
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => normalizePath(item))
    )
  )
  if (unique.length === 0) throw new Error('没有可粘贴的文件')
  const created: FileNode[] = []
  try {
    for (const source of unique) {
      const sameParent = path.dirname(source).toLowerCase() === dest.toLowerCase()
      created.push(await copyEntryToDir(source, dest, sameParent))
    }
    return created
  } catch (error) {
    for (const node of created.reverse()) {
      await fs.rm(node.path, { recursive: true, force: true }).catch(() => undefined)
    }
    throw error
  }
}

export async function importPaths(
  paths: string[],
  destDir: string,
  mode: TransferMode = 'auto'
): Promise<ImportPathsResult> {
  const dest = normalizePath(destDir)
  await projectRootFor(dest)
  const destStat = await fs.stat(dest)
  if (!destStat.isDirectory()) throw new Error('目标不是文件夹')
  const unique = Array.from(
    new Set(
      paths
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => normalizePath(item))
    )
  )
  const result: ImportPathsResult = { nodes: [], copied: 0, moved: 0, skipped: 0, errors: [] }
  const seen = new Set<string>()
  for (const source of unique) {
    if (seen.has(source.toLowerCase())) continue
    seen.add(source.toLowerCase())
    try {
      const stat = await fs.stat(source)
      const isDirectory = stat.isDirectory()
      if (isDirectory && isPathInside(dest, source)) {
        throw new Error(`不能把文件夹「${path.basename(source)}」放到它自己里面`)
      }
      const resolvedMode: 'copy' | 'move' =
        mode === 'copy' || mode === 'move'
          ? mode
          : path.parse(source).root.toLowerCase() === path.parse(dest).root.toLowerCase()
            ? 'move'
            : 'copy'
      if (resolvedMode === 'move') {
        if (path.dirname(source).toLowerCase() === dest.toLowerCase()) {
          result.skipped += 1
          continue
        }
        const target = await uniquePathInDir(dest, path.basename(source), isDirectory)
        try {
          await fs.rename(source, target)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
          await copyEntryRaw(source, target, isDirectory)
          await fs.rm(source, { recursive: true, force: true })
        }
        result.nodes.push(await toNode(target, dest))
        result.moved += 1
      } else {
        const sameParent = path.dirname(source).toLowerCase() === dest.toLowerCase()
        result.nodes.push(await copyEntryToDir(source, dest, sameParent))
        result.copied += 1
      }
    } catch (error) {
      result.skipped += 1
      result.errors?.push(
        `${path.basename(source)}：${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  result.skipped += unique.length - seen.size
  if (result.nodes.length === 0 && result.errors && result.errors.length > 0) {
    throw new Error(result.errors[0])
  }
  return result
}

export async function compressNode(targetPath: string): Promise<FileNode> {
  const target = normalizePath(targetPath)
  const root = await projectRootFor(target)
  if (target.toLowerCase() === root.toLowerCase()) throw new Error('不能压缩项目根目录')
  const parent = path.dirname(target)
  const stat = await fs.stat(target)
  const name = path.basename(target)
  const base = stat.isDirectory() ? name : path.basename(target, path.extname(target))
  const zipBase = `${base}-压缩`
  const zipPath = await createUniqueTarget(parent, zipBase, '.zip', async (pathToWrite) => {
    await new Promise<void>((resolve, reject) => {
      const output = createWriteStream(pathToWrite, { flags: 'wx' })
      const archive = archiver('zip', { zlib: { level: 9 } })
      const fail = (error: unknown): void => {
        reject(error)
      }
      output.on('close', () => resolve())
      output.on('error', fail)
      archive.on('error', fail)
      archive.pipe(output)
      if (stat.isDirectory()) archive.directory(target, name)
      else archive.file(target, { name })
      void archive.finalize().catch(fail)
    })
  })
  return toNode(zipPath, parent)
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

export async function batchRenameNodes(
  entries: Array<{ path: string; newName: string }>
): Promise<FileNode[]> {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('没有需要重命名的项目')
  if (entries.length > 5000) throw new Error('一次最多重命名 5000 项')
  const prepared: Array<{
    source: string
    parent: string
    target: string
    name: string
    temp?: string
    renamed?: boolean
  }> = []

  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.newName !== 'string') {
      throw new Error('参数无效')
    }
    const source = normalizePath(entry.path)
    const clean = entry.newName.trim()
    if (!clean) throw new Error('新名称不能为空')
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(clean)) throw new Error(`名称包含非法字符：${clean}`)
    if (/[. ]$/.test(clean)) throw new Error(`名称不能以空格或点结尾：${clean}`)
    if (clean === '.' || clean === '..' || RESERVED.test(clean)) {
      throw new Error(`名称不可用：${clean}`)
    }
    if (clean.length > 200) throw new Error(`名称太长：${clean}`)
    const root = await projectRootFor(source)
    if (source.toLowerCase() === root.toLowerCase()) throw new Error('不能重命名项目根目录')
    const parent = path.dirname(source)
    const target = normalizePath(path.join(parent, clean))
    prepared.push({ source, parent, target, name: clean })
  }

  const sourceKeys = new Set(prepared.map((item) => item.source.toLowerCase()))
  if (sourceKeys.size !== prepared.length) throw new Error('批量重命名中存在重复的来源项目')
  const targetKeys = new Set<string>()
  for (const item of prepared) {
    const key = item.target.toLowerCase()
    if (targetKeys.has(key)) throw new Error(`新名称重复：${item.name}`)
    targetKeys.add(key)
  }
  for (const item of prepared) {
    try {
      await fs.access(item.target)
      if (!sourceKeys.has(item.target.toLowerCase())) {
        throw new Error(`同名文件已存在：${item.name}`)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  // Two-phase rename: move every source to a temporary name first so swaps
  // and cyclic renames (A→B, B→A) work without clobbering each other.
  const staged: typeof prepared = []
  const completed: typeof prepared = []
  try {
    for (const item of prepared) {
      item.temp = path.join(item.parent, `.tuluo-rename-${randomUUID()}.tmp`)
      await fs.rename(item.source, item.temp)
      staged.push(item)
    }
    for (const item of prepared) {
      await fs.rename(item.temp!, item.target)
      item.renamed = true
      completed.push(item)
    }
  } catch (error) {
    for (const item of [...completed].reverse()) {
      if (item.temp && item.renamed) {
        try {
          await fs.rename(item.target, item.temp)
          item.renamed = false
        } catch {
          // best effort rollback
        }
      }
    }
    for (const item of [...staged].reverse()) {
      if (item.temp && !item.renamed) {
        try {
          await fs.rename(item.temp, item.source)
        } catch {
          // best effort rollback
        }
      }
    }
    throw error
  }

  return Promise.all(prepared.map((item) => toNode(item.target, item.parent)))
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
    await fs.cp(target, next, { recursive: true, force: false, errorOnExist: true })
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
