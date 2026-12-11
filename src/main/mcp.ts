import { app, BrowserWindow } from 'electron'
import http from 'node:http'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import type { AgentLogEntry, AgentStatus, ProjectData, Task, TaskPriority, TaskStatus } from '@shared/types'
import { isPathInside, normalizePath, stableIdFromStat } from './files'
import { isLibraryFilePath, listLibrary } from './library'
import { listKnowledge } from './knowledge'
import { getProjectData, saveProjectData } from './project-data'
import { scanDirectory, searchProject } from './scan'
import { getSettings, resetMcpToken, updateSettings } from './settings'
import { isAllowedPath, listProjects, requireProject } from './storage'

type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean }

const MAX_BODY = 2 * 1024 * 1024
const MAX_TEXT = 300_000

let httpServer: http.Server | null = null
let startedAt: number | null = null
let requestCount = 0
let lastError: string | undefined

function statusShell(): AgentStatus {
  return {
    running: Boolean(httpServer?.listening),
    enabled: false,
    allowWrite: false,
    port: 3921,
    endpoint: '',
    token: '',
    requestCount,
    lastError,
    startedAt: startedAt ?? undefined
  }
}

export async function getAgentStatus(): Promise<AgentStatus> {
  const settings = await getSettings()
  return {
    ...statusShell(),
    enabled: settings.mcpEnabled,
    allowWrite: settings.mcpAllowWrite,
    port: settings.mcpPort,
    endpoint: `http://127.0.0.1:${settings.mcpPort}/mcp`,
    token: settings.mcpToken
  }
}

function json(res: http.ServerResponse, code: number, body: unknown): void {
  if (res.headersSent) return
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function setCors(res: http.ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version'
  )
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, Mcp-Protocol-Version')
}

async function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function authorized(req: http.IncomingMessage, url: URL, token: string): boolean {
  const header = req.headers.authorization
  const provided = header?.startsWith('Bearer ')
    ? header.slice(7).trim()
    : (url.searchParams.get('token') ?? '')
  if (!provided) return false
  const left = Buffer.from(provided)
  const right = Buffer.from(token)
  return left.length === right.length && timingSafeEqual(left, right)
}

const AGENT_LOG_FILE = (): string => path.join(app.getPath('userData'), 'data', 'agent-log.json')
let logCache: AgentLogEntry[] | null = null
let logWrite: Promise<void> = Promise.resolve()

async function loadLogs(): Promise<AgentLogEntry[]> {
  if (logCache) return logCache
  try {
    const raw = await fs.readFile(AGENT_LOG_FILE(), 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    logCache = Array.isArray(parsed)
      ? (parsed as AgentLogEntry[]).filter((entry) => entry && typeof entry.tool === 'string').slice(0, 300)
      : []
  } catch {
    logCache = []
  }
  return logCache
}

export async function listAgentLogs(): Promise<AgentLogEntry[]> {
  const logs = await loadLogs()
  return [...logs].sort((a, b) => b.at - a.at)
}

function broadcastLog(entry: AgentLogEntry): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('agent:log', entry)
  }
}

async function appendLog(entry: AgentLogEntry): Promise<void> {
  const logs = await loadLogs()
  logs.unshift(entry)
  if (logs.length > 300) logs.length = 300
  broadcastLog(entry)
  const payload = JSON.stringify(logs)
  logWrite = logWrite.then(async () => {
    await fs.mkdir(path.dirname(AGENT_LOG_FILE()), { recursive: true })
    await fs.writeFile(AGENT_LOG_FILE(), payload, 'utf-8')
  })
  await logWrite
}

function text(data: unknown): ToolResult {
  const value = typeof data === 'string' ? data : JSON.stringify(data, null, 2)
  return { content: [{ type: 'text', text: value }] }
}

function failure(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : String(error)
  return { content: [{ type: 'text', text: message }], isError: true }
}

async function runTool(
  tool: string,
  args: Record<string, unknown>,
  fn: () => Promise<unknown>
): Promise<ToolResult> {
  const started = Date.now()
  try {
    const value = await fn()
    await appendLog({
      id: randomUUID(),
      at: Date.now(),
      tool,
      args: JSON.stringify(args).slice(0, 600),
      ok: true,
      durationMs: Date.now() - started
    })
    return text(value)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await appendLog({
      id: randomUUID(),
      at: Date.now(),
      tool,
      args: JSON.stringify(args).slice(0, 600),
      ok: false,
      error: message.slice(0, 300),
      durationMs: Date.now() - started
    })
    return failure(error)
  }
}

function asTaskStatus(value: string | undefined): TaskStatus {
  return value === 'doing' || value === 'done' ? value : 'todo'
}

function asPriority(value: string | undefined): TaskPriority {
  return value === 'high' || value === 'low' ? value : 'medium'
}

async function readAllowedText(target: string): Promise<string> {
  const normalized = normalizePath(target)
  if (!(await isAllowedPath(normalized)) && !(await isLibraryFilePath(normalized))) {
    throw new Error('没有权限读取该路径')
  }
  const stat = await fs.stat(normalized)
  if (!stat.isFile()) throw new Error('不是文件')
  if (stat.size > MAX_TEXT) throw new Error(`文件超过 ${Math.round(MAX_TEXT / 1024)} KB 限制`)
  const buffer = await fs.readFile(normalized)
  if (buffer.subarray(0, 8192).includes(0)) throw new Error('不是文本文件')
  let content = buffer.toString('utf-8')
  if (content.charCodeAt(0) === 0xfeff) content = content.slice(1)
  return content
}

const projectId = z.string().describe('项目 ID，可从 list_projects 获取')

async function saveMcpData(projectId: string, data: ProjectData): Promise<void> {
  await saveProjectData(projectId, data)
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('project:data-changed', { projectId })
  }
}

async function nodeIdentity(target: string): Promise<string> {
  const normalized = normalizePath(target)
  const stat = await fs.stat(normalized)
  return stableIdFromStat(stat, normalized)
}

function migrateNodeMetaKey(
  meta: Record<string, import('@shared/types').NodeMeta>,
  pathKey: string,
  id: string
): void {
  if (pathKey !== id && meta[pathKey]) {
    meta[id] = { ...meta[pathKey], ...(meta[id] ?? {}) }
    delete meta[pathKey]
  }
}

function createMcpServer(allowWrite: boolean): McpServer {
  const requireWrite = (): void => {
    if (!allowWrite) {
      throw new Error('图络智能体当前为只读模式，请在「智能体」页面开启写操作后再试')
    }
  }

  const server = new McpServer(
    { name: 'tuluo', version: app.getVersion() },
    {
      instructions:
        '图络 TuLuo 是本地项目与资料管理软件。先用 list_projects 找到项目 ID，再用 list_directory / search_files / read_text_file 查看资料。写操作只修改图络里的任务、备注、颜色等元数据，不会删除或移动原文件。'
    }
  )

  server.registerTool(
    'list_projects',
    {
      title: '列出项目',
      description: '列出图络里已添加的项目，返回项目 ID、名称、根目录和最近打开时间。',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    async () =>
      runTool('list_projects', {}, async () => {
        const projects = await listProjects()
        return projects.map((project) => ({
          id: project.id,
          name: project.name,
          rootPath: project.rootPath,
          lastOpenedAt: project.lastOpenedAt ?? null
        }))
      })
  )

  server.registerTool(
    'get_project_summary',
    {
      title: '项目概览',
      description: '返回项目信息、任务/审查/交付数量，以及前 50 条任务和审查记录。',
      inputSchema: { projectId },
      annotations: { readOnlyHint: true }
    },
    async ({ projectId: id }) =>
      runTool('get_project_summary', { projectId: id }, async () => {
        const project = await requireProject(id)
        const data = await getProjectData(id)
        return {
          project: {
            id: project.id,
            name: project.name,
            rootPath: project.rootPath,
            createdAt: project.createdAt
          },
          counts: {
            tasks: data.tasks.length,
            reviews: data.reviews.length,
            deliveries: data.deliveries.length,
            notes: Object.keys(data.nodeMeta).length
          },
          tasks: data.tasks.slice(0, 50),
          reviews: data.reviews.slice(0, 50),
          customFields: data.customFields
        }
      })
  )

  server.registerTool(
    'get_project_data',
    {
      title: '读取项目数据',
      description: '读取项目任务、审查、备注、颜色、自定义字段和地图点位的完整 JSON。',
      inputSchema: { projectId },
      annotations: { readOnlyHint: true }
    },
    async ({ projectId: id }) =>
      runTool('get_project_data', { projectId: id }, async () => getProjectData(id))
  )

  server.registerTool(
    'list_directory',
    {
      title: '列出文件夹',
      description: '列出项目根目录或指定文件夹下的文件和子文件夹。dirPath 省略时列项目根目录。',
      inputSchema: {
        projectId,
        dirPath: z.string().optional().describe('项目内的绝对路径，省略则用项目根目录')
      },
      annotations: { readOnlyHint: true }
    },
    async ({ projectId: id, dirPath }) =>
      runTool('list_directory', { projectId: id, dirPath }, async () => {
        const project = await requireProject(id)
        const target = normalizePath(dirPath ?? project.rootPath)
        if (!isPathInside(target, project.rootPath)) throw new Error('路径不在项目内')
        const result = await scanDirectory(target)
        return {
          dirPath: result.dirPath,
          truncated: result.truncated,
          children: result.children.map((node) => ({
            name: node.name,
            path: node.path,
            isDirectory: node.isDirectory,
            kind: node.kind,
            size: node.size,
            mtimeMs: node.mtimeMs
          }))
        }
      })
  )

  server.registerTool(
    'search_files',
    {
      title: '搜索文件',
      description: '在项目里按文件名搜索，返回最多 100 条结果。',
      inputSchema: { projectId, query: z.string().describe('关键词') },
      annotations: { readOnlyHint: true }
    },
    async ({ projectId: id, query }) =>
      runTool('search_files', { projectId: id, query }, async () => {
        const project = await requireProject(id)
        const result = await searchProject(project.rootPath, query)
        return {
          truncated: result.truncated,
          nodes: result.nodes.slice(0, 100).map((node) => ({
            name: node.name,
            path: node.path,
            parentPath: node.parentPath,
            isDirectory: node.isDirectory,
            kind: node.kind,
            size: node.size
          }))
        }
      })
  )

  server.registerTool(
    'read_text_file',
    {
      title: '读取文本文件',
      description: '读取项目或资料库里的文本/代码文件，最多返回 300000 个字符。',
      inputSchema: { path: z.string().describe('文件绝对路径') },
      annotations: { readOnlyHint: true }
    },
    async ({ path: target }) =>
      runTool('read_text_file', { path: target }, async () => {
        const content = await readAllowedText(target)
        return { path: target, content: content.slice(0, MAX_TEXT) }
      })
  )

  server.registerTool(
    'create_task',
    {
      title: '新建任务',
      description: '在项目里新建任务。只修改图络元数据，不改动文件。',
      inputSchema: {
        projectId,
        title: z.string().describe('任务名称'),
        status: z.enum(['todo', 'doing', 'done']).optional(),
        priority: z.enum(['low', 'medium', 'high']).optional(),
        startDate: z.string().optional().describe('开始日期 YYYY-MM-DD'),
        dueDate: z.string().optional().describe('截止日期 YYYY-MM-DD'),
        assignees: z.array(z.string()).optional(),
        description: z.string().optional()
      }
    },
    async (args) =>
      runTool('create_task', args as Record<string, unknown>, async () => {
        requireWrite()
        const data = await getProjectData(args.projectId)
        const now = Date.now()
        const task: Task = {
          id: randomUUID(),
          title: args.title,
          status: asTaskStatus(args.status),
          priority: asPriority(args.priority),
          startDate: args.startDate,
          dueDate: args.dueDate,
          assignees: args.assignees ?? [],
          description: args.description,
          createdAt: now,
          updatedAt: now
        }
        data.tasks.push(task)
        await saveMcpData(args.projectId, data)
        return task
      })
  )

  server.registerTool(
    'update_task',
    {
      title: '更新任务',
      description: '按任务 ID 更新任务字段，只更新传入的字段。',
      inputSchema: {
        projectId,
        taskId: z.string(),
        title: z.string().optional(),
        status: z.enum(['todo', 'doing', 'done']).optional(),
        priority: z.enum(['low', 'medium', 'high']).optional(),
        startDate: z.string().optional(),
        dueDate: z.string().optional(),
        assignees: z.array(z.string()).optional(),
        description: z.string().optional()
      }
    },
    async (args) =>
      runTool('update_task', args as Record<string, unknown>, async () => {
        requireWrite()
        const data = await getProjectData(args.projectId)
        const task = data.tasks.find((item) => item.id === args.taskId)
        if (!task) throw new Error('任务不存在')
        if (args.title !== undefined) task.title = args.title
        if (args.status !== undefined) task.status = args.status
        if (args.priority !== undefined) task.priority = args.priority
        if (args.startDate !== undefined) task.startDate = args.startDate
        if (args.dueDate !== undefined) task.dueDate = args.dueDate
        if (args.assignees !== undefined) task.assignees = args.assignees
        if (args.description !== undefined) task.description = args.description
        task.updatedAt = Date.now()
        await saveMcpData(args.projectId, data)
        return task
      })
  )

  server.registerTool(
    'delete_task',
    {
      title: '删除任务',
      description: '删除项目里的一个任务（只删除图络元数据）。',
      inputSchema: { projectId, taskId: z.string() },
      annotations: { destructiveHint: true }
    },
    async ({ projectId: id, taskId }) =>
      runTool('delete_task', { projectId: id, taskId }, async () => {
        requireWrite()
        const data = await getProjectData(id)
        const before = data.tasks.length
        data.tasks = data.tasks.filter((item) => item.id !== taskId)
        if (data.tasks.length === before) throw new Error('任务不存在')
        await saveMcpData(id, data)
        return { deleted: taskId }
      })
  )

  server.registerTool(
    'add_review',
    {
      title: '新增审查记录',
      description: '在项目里新增一条审查记录。',
      inputSchema: {
        projectId,
        title: z.string(),
        reviewer: z.string().optional(),
        date: z.string().optional(),
        status: z.enum(['pending', 'passed', 'rejected']).optional(),
        notes: z.string().optional()
      }
    },
    async (args) =>
      runTool('add_review', args as Record<string, unknown>, async () => {
        requireWrite()
        const data = await getProjectData(args.projectId)
        const now = Date.now()
        const review = {
          id: randomUUID(),
          title: args.title,
          reviewer: args.reviewer,
          date: args.date,
          status: args.status ?? 'pending',
          notes: args.notes,
          createdAt: now,
          updatedAt: now
        }
        data.reviews.push(review)
        await saveMcpData(args.projectId, data)
        return review
      })
  )

  server.registerTool(
    'set_node_note',
    {
      title: '设置节点备注',
      description: '给项目里的文件或文件夹写一条备注，只保存在图络中。',
      inputSchema: { projectId, path: z.string(), note: z.string() },
      annotations: { readOnlyHint: false }
    },
    async ({ projectId: id, path: target, note }) =>
      runTool('set_node_note', { projectId: id, path: target, note }, async () => {
        requireWrite()
        const project = await requireProject(id)
        if (!isPathInside(target, project.rootPath)) throw new Error('路径不在项目内')
        const data = await getProjectData(id)
        const identity = await nodeIdentity(target)
        migrateNodeMetaKey(data.nodeMeta, target, identity)
        data.nodeMeta[identity] = {
          ...(data.nodeMeta[identity] ?? {}),
          note: note.slice(0, 8000),
          updatedAt: Date.now()
        }
        await saveMcpData(id, data)
        return data.nodeMeta[identity]
      })
  )

  server.registerTool(
    'set_node_color',
    {
      title: '设置节点颜色',
      description: '给项目里的文件或文件夹设置颜色标记，只保存在图络中。',
      inputSchema: { projectId, path: z.string(), color: z.string().describe('十六进制颜色，例如 #3ddc97') },
      annotations: { readOnlyHint: false }
    },
    async ({ projectId: id, path: target, color }) =>
      runTool('set_node_color', { projectId: id, path: target, color }, async () => {
        requireWrite()
        const project = await requireProject(id)
        if (!isPathInside(target, project.rootPath)) throw new Error('路径不在项目内')
        const data = await getProjectData(id)
        const identity = await nodeIdentity(target)
        migrateNodeMetaKey(data.nodeMeta, target, identity)
        data.nodeMeta[identity] = {
          ...(data.nodeMeta[identity] ?? {}),
          color,
          updatedAt: Date.now()
        }
        await saveMcpData(id, data)
        return data.nodeMeta[identity]
      })
  )

  server.registerTool(
    'mark_final_version',
    {
      title: '标记定稿版本',
      description: '把一个文件标记为定稿；如果传入 siblings，会清除这些同组文件的定稿标记。',
      inputSchema: {
        projectId,
        path: z.string(),
        siblings: z.array(z.string()).optional()
      }
    },
    async ({ projectId: id, path: target, siblings }) =>
      runTool('mark_final_version', { projectId: id, path: target, siblings }, async () => {
        requireWrite()
        const project = await requireProject(id)
        if (!isPathInside(target, project.rootPath)) throw new Error('路径不在项目内')
        const data = await getProjectData(id)
        const meta = data.nodeMeta
        const identity = await nodeIdentity(target)
        migrateNodeMetaKey(meta, target, identity)
        if (siblings) {
          for (const sibling of siblings) {
            if (sibling === target) continue
            const siblingId = await nodeIdentity(sibling).catch(() => null)
            if (!siblingId) continue
            migrateNodeMetaKey(meta, sibling, siblingId)
            if (meta[siblingId]) {
              delete meta[siblingId].finalVersion
              if (Object.keys(meta[siblingId]).length === 0) delete meta[siblingId]
            }
          }
        }
        meta[identity] = { ...(meta[identity] ?? {}), finalVersion: true, updatedAt: Date.now() }
        await saveMcpData(id, data)
        return { path: target, finalVersion: true }
      })
  )

  server.registerTool(
    'list_library',
    {
      title: '列出资料库',
      description: '列出资料库条目，可按类型和关键词过滤。',
      inputSchema: {
        type: z
          .enum(['standard', 'template', 'data', 'image', 'case', 'other'])
          .optional(),
        query: z.string().optional()
      },
      annotations: { readOnlyHint: true }
    },
    async ({ type, query }) =>
      runTool('list_library', { type, query }, async () => {
        const items = await listLibrary()
        const q = query?.trim().toLowerCase()
        return items.filter((item) => {
          if (type && item.type !== type) return false
          if (!q) return true
          return (
            item.name.toLowerCase().includes(q) ||
            (item.description ?? '').toLowerCase().includes(q) ||
            (item.category ?? '').toLowerCase().includes(q) ||
            item.tags.some((tag) => tag.toLowerCase().includes(q))
          )
        })
      })
  )

  server.registerTool(
    'search_knowledge',
    {
      title: '搜索知识库',
      description: '在知识库页面标题和正文中搜索，返回页面 ID、标题和摘要。',
      inputSchema: { query: z.string() },
      annotations: { readOnlyHint: true }
    },
    async ({ query }) =>
      runTool('search_knowledge', { query }, async () => {
        const pages = await listKnowledge()
        const q = query.trim().toLowerCase()
        return pages
          .filter(
            (page) =>
              page.title.toLowerCase().includes(q) || page.content.toLowerCase().includes(q)
          )
          .slice(0, 50)
          .map((page) => ({
            id: page.id,
            title: page.title,
            updatedAt: page.updatedAt,
            snippet: page.content.slice(0, 300)
          }))
      })
  )

  server.registerTool(
    'get_knowledge_page',
    {
      title: '读取知识库页面',
      description: '按页面 ID 读取知识库页面的完整 Markdown 内容。',
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true }
    },
    async ({ id }) =>
      runTool('get_knowledge_page', { id }, async () => {
        const pages = await listKnowledge()
        const page = pages.find((item) => item.id === id)
        if (!page) throw new Error('页面不存在')
        return page
      })
  )

  return server
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  setCors(res)
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end()
    return
  }

  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (url.pathname === '/health') {
    json(res, 200, { ok: true, name: 'tuluo', version: app.getVersion() })
    return
  }

  if (url.pathname !== '/mcp') {
    json(res, 404, { error: 'Not found' })
    return
  }

  const settings = await getSettings()
  if (!authorized(req, url, settings.mcpToken)) {
    json(res, 401, { error: 'Unauthorized: 需要 Bearer token' })
    return
  }

  if (req.method !== 'POST') {
    json(res, 405, {
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed. Use POST for stateless MCP.' },
      id: null
    })
    return
  }

  try {
    const raw = await readBody(req)
    let parsed: unknown
    try {
      parsed = JSON.parse(raw.toString('utf-8'))
    } catch {
      json(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: 'Invalid JSON' }, id: null })
      return
    }

    requestCount += 1
    const server = createMcpServer(settings.mcpAllowWrite)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    await server.connect(transport)
    await transport.handleRequest(req, res, parsed)
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error)
    json(res, 500, {
      jsonrpc: '2.0',
      error: { code: -32603, message: 'Internal server error' },
      id: null
    })
  }
}

export async function startMcpServer(): Promise<AgentStatus> {
  await stopMcpServer()
  const settings = await getSettings()
  lastError = undefined
  if (!settings.mcpEnabled) {
    return getAgentStatus()
  }

  try {
    const server = http.createServer((req, res) => {
      void handleRequest(req, res)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(settings.mcpPort, '127.0.0.1', () => resolve())
    })
    httpServer = server
    startedAt = Date.now()
    requestCount = 0
    return getAgentStatus()
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error)
    httpServer = null
    return getAgentStatus()
  }
}

export async function stopMcpServer(): Promise<AgentStatus> {
  if (httpServer) {
    await new Promise<void>((resolve) => {
      httpServer?.close(() => resolve())
    })
    httpServer = null
  }
  startedAt = null
  return getAgentStatus()
}

export async function setMcpConfig(config: {
  enabled?: boolean
  port?: number
  allowWrite?: boolean
}): Promise<AgentStatus> {
  const settings = await getSettings()
  const port =
    typeof config.port === 'number' && config.port >= 1024 && config.port <= 65535
      ? config.port
      : settings.mcpPort
  await updateSettings({
    mcpEnabled: config.enabled ?? settings.mcpEnabled,
    mcpPort: port,
    mcpAllowWrite: config.allowWrite ?? settings.mcpAllowWrite
  })
  return startMcpServer()
}

export async function resetAgentToken(): Promise<string> {
  const token = await resetMcpToken()
  return token
}

export async function getMcpToken(): Promise<string> {
  const settings = await getSettings()
  return settings.mcpToken
}
