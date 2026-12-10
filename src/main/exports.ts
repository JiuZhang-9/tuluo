import { app, BrowserWindow, dialog, shell } from 'electron'
import { createWriteStream, promises as fs, statSync } from 'node:fs'
import path from 'node:path'
import { randomUUID, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto'
import archiver from 'archiver'
import AdmZip from 'adm-zip'
import * as XLSX from 'xlsx'
import type { DeliveryRecord, ProjectData, VectorFile } from '@shared/types'
import { isPathInside, normalizePath } from './files'
import { collectFiles } from './file-ops'
import { getProjectData, saveProjectData } from './project-data'
import { createProject, requireProject, updateProject } from './storage'

function windowOf(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

function stamp(): string {
  const date = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
}

function formatDate(value: number | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function cleanDeliveryName(name: string): string {
  const cleaned = name
    .replace(/\s*[-_—]?\s*(副本|复制|copy)(\s*\d+)?/gi, '')
    .replace(/\s*\(\d+\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || name
}

export async function exportLedger(
  event: Electron.IpcMainInvokeEvent,
  projectId: string,
  outputPath?: string
): Promise<string | null> {
  const project = await requireProject(projectId)
  const data = await getProjectData(projectId)
  const win = windowOf(event)

  const workbook = XLSX.utils.book_new()

  const projectRows: Array<Array<string | number>> = [
    ['项目名称', project.name],
    ['项目根目录', project.rootPath],
    ['创建时间', formatDate(project.createdAt)],
    ['最近打开', formatDate(project.lastOpenedAt)],
    ['文件夹引用数', Object.keys(data.nodeMeta).length],
    ['任务数', data.tasks.length],
    ['审查记录数', data.reviews.length],
    ['交付次数', data.deliveries.length]
  ]
  for (const field of data.customFields) {
    if (field.name.trim()) projectRows.push([field.name, field.value])
  }
  const projectSheet = XLSX.utils.aoa_to_sheet([['字段', '内容'], ...projectRows])
  projectSheet['!cols'] = [{ wch: 20 }, { wch: 60 }]
  XLSX.utils.book_append_sheet(workbook, projectSheet, '项目')

  const taskSheet = XLSX.utils.aoa_to_sheet([
    ['任务', '状态', '优先级', '开始日期', '截止日期', '负责人', '说明'],
    ...data.tasks.map((task) => [
      task.title,
      task.status === 'done' ? '已完成' : task.status === 'doing' ? '进行中' : '待办',
      task.priority === 'high' ? '高' : task.priority === 'low' ? '低' : '中',
      task.startDate ?? '',
      task.dueDate ?? '',
      task.assignees.join('、'),
      task.description ?? ''
    ])
  ])
  taskSheet['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 50 }]
  XLSX.utils.book_append_sheet(workbook, taskSheet, '任务')

  const reviewSheet = XLSX.utils.aoa_to_sheet([
    ['审查事项', '状态', '审查人', '日期', '备注'],
    ...data.reviews.map((review) => [
      review.title,
      review.status === 'passed' ? '通过' : review.status === 'rejected' ? '退回' : '待审',
      review.reviewer ?? '',
      review.date ?? '',
      review.notes ?? ''
    ])
  ])
  reviewSheet['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 16 }, { wch: 12 }, { wch: 50 }]
  XLSX.utils.book_append_sheet(workbook, reviewSheet, '审查')

  const deliverySheet = XLSX.utils.aoa_to_sheet([
    ['交付包', '文件数', '时间', '位置'],
    ...data.deliveries.map((delivery) => [
      delivery.name,
      delivery.fileCount,
      formatDate(delivery.createdAt),
      delivery.outputPath
    ])
  ])
  deliverySheet['!cols'] = [{ wch: 30 }, { wch: 8 }, { wch: 12 }, { wch: 60 }]
  XLSX.utils.book_append_sheet(workbook, deliverySheet, '交付')

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer
  let target = outputPath?.trim()
  if (!target) {
    const defaultPath = path.join(app.getPath('documents'), `${project.name}-台账-${stamp()}.xlsx`)
    const result = win
      ? await dialog.showSaveDialog(win, {
          title: '导出项目台账',
          defaultPath,
          filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
        })
      : await dialog.showSaveDialog({
          title: '导出项目台账',
          defaultPath,
          filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
        })
    if (result.canceled || !result.filePath) return null
    target = result.filePath
  }
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, buffer)
  return target
}

export async function createDelivery(
  event: Electron.IpcMainInvokeEvent,
  projectId: string,
  paths: string[],
  options: { name?: string; cleanNames?: boolean; outputPath?: string }
): Promise<DeliveryRecord | null> {
  const project = await requireProject(projectId)
  const selected = paths.map((item) => normalizePath(item))
  if (selected.length === 0) throw new Error('请选择要交付的文件或文件夹')
  for (const item of selected) {
    if (!isPathInside(item, project.rootPath)) throw new Error('选择的文件不在项目内')
  }

  const files = await collectFiles(selected)
  if (files.length === 0) throw new Error('选择的文件夹是空的')

  const win = windowOf(event)
  const safeName = (options.name || `${project.name}-交付`).replace(/[<>:"/\\|?*]/g, '').trim()
  let targetPath = options.outputPath?.trim()
  if (!targetPath) {
    const defaultPath = path.join(app.getPath('documents'), `${safeName}-${stamp()}.zip`)
    const result = win
      ? await dialog.showSaveDialog(win, {
          title: '打包交付',
          defaultPath,
          filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }]
        })
      : await dialog.showSaveDialog({
          title: '打包交付',
          defaultPath,
          filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }]
        })
    if (result.canceled || !result.filePath) return null
    targetPath = result.filePath
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true })

  const clean = options.cleanNames !== false
  const relativeNames: string[] = []
  const usedNames = new Set<string>()
  const output = createWriteStream(targetPath)
  const archive = archiver('zip', { zlib: { level: 9 } })
  const finished = new Promise<void>((resolve, reject) => {
    output.on('close', () => resolve())
    archive.on('error', reject)
  })
  archive.pipe(output)

  for (const file of files) {
    const relative = path.relative(project.rootPath, file)
    const parts = relative.split(path.sep)
    const fileName = clean ? cleanDeliveryName(parts[parts.length - 1]) : parts[parts.length - 1]
    let archiveName = [...parts.slice(0, -1), fileName].join('/')
    if (usedNames.has(archiveName.toLowerCase())) {
      const ext = path.posix.extname(archiveName)
      const base = archiveName.slice(0, archiveName.length - ext.length)
      let suffix = 2
      while (usedNames.has(`${base}-${suffix}${ext}`.toLowerCase())) suffix += 1
      archiveName = `${base}-${suffix}${ext}`
    }
    usedNames.add(archiveName.toLowerCase())
    relativeNames.push(archiveName)
    archive.file(file, { name: archiveName })
  }

  const manifest = [
    `图络交付清单`,
    `项目：${project.name}`,
    `交付时间：${formatDate(Date.now())}`,
    `文件数量：${files.length}`,
    '',
    '文件列表：',
    ...relativeNames.map((name, index) => `${index + 1}. ${name}`)
  ].join('\r\n')
  archive.append(Buffer.from(manifest, 'utf-8'), { name: '交付清单.txt' })

  await archive.finalize()
  await finished

  const record: DeliveryRecord = {
    id: randomUUID(),
    name: path.basename(targetPath),
    outputPath: targetPath,
    fileCount: files.length,
    createdAt: Date.now(),
    files: files.map((file) => {
      const stat = statSync(file)
      return { path: file, mtimeMs: stat.mtimeMs }
    })
  }
  const data = await getProjectData(projectId)
  data.deliveries.unshift(record)
  await saveProjectData(projectId, data)
  return record
}

function encryptBuffer(buffer: Buffer, password: string): Buffer {
  const salt = Buffer.from(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)))
  const iv = Buffer.from(Array.from({ length: 12 }, () => Math.floor(Math.random() * 256)))
  const key = scryptSync(password, salt, 32)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([Buffer.from('TLPK1'), salt, iv, tag, ciphertext])
}

function decryptBuffer(buffer: Buffer, password: string): Buffer {
  if (buffer.subarray(0, 5).toString() !== 'TLPK1') throw new Error('数据包格式不正确')
  const salt = buffer.subarray(5, 21)
  const iv = buffer.subarray(21, 33)
  const tag = buffer.subarray(33, 49)
  const ciphertext = buffer.subarray(49)
  const key = scryptSync(password, salt, 32)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()])
  } catch {
    throw new Error('密码错误或数据包已损坏')
  }
}

export async function exportProjectPackage(
  event: Electron.IpcMainInvokeEvent,
  projectId: string,
  password?: string,
  outputPath?: string
): Promise<string | null> {
  const project = await requireProject(projectId)
  const data = await getProjectData(projectId)
  const manifest = {
    format: 'tuluo-project',
    version: 1,
    exportedAt: Date.now(),
    project: {
      name: project.name,
      rootPath: project.rootPath,
      color: project.color,
      expandedPaths: project.expandedPaths
    },
    data
  }

  const zip = new AdmZip()
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'))
  zip.addFile(
    'README.txt',
    Buffer.from('图络项目数据包。只包含项目元数据、任务、审查与备注，不包含原文件。', 'utf-8')
  )
  const zipBuffer = zip.toBuffer()
  const payload = password
    ? encryptBuffer(zipBuffer, password)
    : Buffer.concat([Buffer.from('TLPZ1'), zipBuffer])

  const win = windowOf(event)
  let targetPath = outputPath?.trim()
  if (!targetPath) {
    const defaultPath = path.join(app.getPath('documents'), `${project.name}-${stamp()}.tuluo`)
    const result = win
      ? await dialog.showSaveDialog(win, {
          title: '导出项目数据包',
          defaultPath,
          filters: [{ name: '图络数据包', extensions: ['tuluo'] }]
        })
      : await dialog.showSaveDialog({
          title: '导出项目数据包',
          defaultPath,
          filters: [{ name: '图络数据包', extensions: ['tuluo'] }]
        })
    if (result.canceled || !result.filePath) return null
    targetPath = result.filePath
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true })
  await fs.writeFile(targetPath, payload)
  return targetPath
}

export async function revealDelivery(projectId: string, deliveryId: string): Promise<void> {
  const data = await getProjectData(projectId)
  const delivery = data.deliveries.find((item) => item.id === deliveryId)
  if (!delivery) throw new Error('交付记录不存在')
  shell.showItemInFolder(delivery.outputPath)
}

export async function importProjectPackage(
  event: Electron.IpcMainInvokeEvent,
  password?: string,
  filePath?: string
): Promise<import('@shared/types').Project | null> {
  const win = windowOf(event)
  let sourcePath = filePath?.trim()
  if (!sourcePath) {
    const picked = win
      ? await dialog.showOpenDialog(win, {
          title: '导入项目数据包',
          properties: ['openFile'],
          filters: [{ name: '图络数据包', extensions: ['tuluo'] }]
        })
      : await dialog.showOpenDialog({
          title: '导入项目数据包',
          properties: ['openFile'],
          filters: [{ name: '图络数据包', extensions: ['tuluo'] }]
        })
    if (picked.canceled || picked.filePaths.length === 0) return null
    sourcePath = picked.filePaths[0]
  }

  const raw = await fs.readFile(sourcePath)
  let zipBuffer: Buffer
  if (raw.subarray(0, 5).toString() === 'TLPK1') {
    if (!password) throw new Error('这个数据包已加密，请提供密码')
    zipBuffer = decryptBuffer(raw, password)
  } else if (raw.subarray(0, 5).toString() === 'TLPZ1') {
    zipBuffer = raw.subarray(5)
  } else {
    throw new Error('不是有效的图络数据包')
  }

  const zip = new AdmZip(zipBuffer)
  const entry = zip.getEntry('manifest.json')
  if (!entry) throw new Error('数据包里缺少 manifest.json')
  const manifest = JSON.parse(zip.readAsText(entry)) as {
    format?: string
    version?: number
    project?: { name?: string; rootPath?: string; color?: string; expandedPaths?: string[] }
    data?: ProjectData
  }
  if (manifest.format !== 'tuluo-project' || !manifest.project || !manifest.data) {
    throw new Error('数据包格式不兼容')
  }

  let rootPath = manifest.project.rootPath?.trim() ?? ''
  let validRoot = false
  if (rootPath) {
    try {
      const stat = await fs.stat(rootPath)
      validRoot = stat.isDirectory()
    } catch {
      validRoot = false
    }
  }

  if (!validRoot) {
    const folder = win
      ? await dialog.showOpenDialog(win, {
          title: '选择项目文件夹位置',
          buttonLabel: '使用这个文件夹',
          properties: ['openDirectory', 'createDirectory']
        })
      : await dialog.showOpenDialog({
          title: '选择项目文件夹位置',
          buttonLabel: '使用这个文件夹',
          properties: ['openDirectory', 'createDirectory']
        })
    if (folder.canceled || folder.filePaths.length === 0) return null
    rootPath = normalizePath(folder.filePaths[0])
  }

  const project = await createProject(rootPath)
  await updateProject(project.id, {
    name: manifest.project.name || project.name,
    color: manifest.project.color,
    expandedPaths: manifest.project.expandedPaths ?? []
  })
  await saveProjectData(project.id, manifest.data)
  return project
}

export async function openVectorFile(
  event: Electron.IpcMainInvokeEvent,
  filePath?: string
): Promise<VectorFile | null> {
  const win = windowOf(event)
  let sourcePath = filePath?.trim()
  if (!sourcePath) {
    const picked = win
      ? await dialog.showOpenDialog(win, {
          title: '打开地图文件',
          properties: ['openFile'],
          filters: [
            { name: '地图文件', extensions: ['kml', 'kmz', 'geojson', 'json', 'shp', 'zip'] },
            { name: '所有文件', extensions: ['*'] }
          ]
        })
      : await dialog.showOpenDialog({
          title: '打开地图文件',
          properties: ['openFile'],
          filters: [{ name: '地图文件', extensions: ['kml', 'kmz', 'geojson', 'json', 'shp', 'zip'] }]
        })
    if (picked.canceled || picked.filePaths.length === 0) return null
    sourcePath = picked.filePaths[0]
  }

  const ext = path.extname(sourcePath).slice(1).toLowerCase()
  const data = await fs.readFile(sourcePath)

  if (ext === 'kmz') {
    const zip = new AdmZip(data)
    const kmlEntry = zip
      .getEntries()
      .find((entry) => entry.entryName.toLowerCase().endsWith('.kml'))
    if (!kmlEntry) throw new Error('KMZ 里没有找到 KML 文件')
    const kmlData = zip.readFile(kmlEntry)
    if (!kmlData) throw new Error('KMZ 里的 KML 文件无法读取')
    return { kind: 'kml', name: path.basename(sourcePath), data: new Uint8Array(kmlData) }
  }

  if (ext === 'shp') {
    const base = sourcePath.slice(0, -4)
    let dbf: Uint8Array | undefined
    let prj: string | undefined
    try {
      dbf = new Uint8Array(await fs.readFile(`${base}.dbf`))
    } catch {
      dbf = undefined
    }
    try {
      prj = await fs.readFile(`${base}.prj`, 'utf-8')
    } catch {
      prj = undefined
    }
    return { kind: 'shp', name: path.basename(sourcePath), data: new Uint8Array(data), dbf, prj }
  }

  if (ext === 'zip') {
    return { kind: 'zip', name: path.basename(sourcePath), data: new Uint8Array(data) }
  }

  return {
    kind: ext === 'kml' ? 'kml' : 'geojson',
    name: path.basename(sourcePath),
    data: new Uint8Array(data)
  }
}
