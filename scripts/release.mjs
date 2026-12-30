#!/usr/bin/env node
/**
 * 图络一键发版：版本号 + 构建安装包 + GitHub API 推送源码 + 打 tag + 发布 Release。
 *
 * 用法：
 *   npm run release:gh            # 补丁版本 +1
 *   npm run release:gh 0.3.0      # 指定版本
 *
 * 说明：
 * - 当前网络环境下 git push 到 github.com 不稳定，因此源码通过 GitHub Git Data API 推送。
 * - 安装包通过 gh release upload 上传（走 GitHub API，已验证可用）。
 * - 每个版本都会创建 vX.Y.Z tag 和 Release，安装版据此自动更新。
 */

import { execFileSync, execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const OWNER = 'JiuZhang-9'
const REPO = 'tuluo'
const ROOT = process.cwd()
const IGNORE_DIRS = new Set(['node_modules', 'out', 'release', 'dist', '.git', '.devdata', '.zcode'])
const IGNORE_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

function run(command, options = {}) {
  console.log(`\n$ ${command}`)
  execSync(command, { stdio: 'inherit', shell: true, ...options })
}

function capture(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim()
}

function walkFiles(dir, base = '') {
  const result = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue
      result.push(...walkFiles(path.join(dir, entry.name), path.join(base, entry.name)))
      continue
    }
    if (!entry.isFile()) continue
    if (IGNORE_FILES.has(entry.name)) continue
    if (entry.name.endsWith('.log') || entry.name.endsWith('.tsbuildinfo')) continue
    if (entry.name === '.env' || entry.name.startsWith('.env.')) continue
    result.push({ absolute: path.join(dir, entry.name), relative: base ? path.join(base, entry.name) : entry.name })
  }
  return result
}

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || capture('gh', ['auth', 'token'])

async function api(method, endpoint, payload) {
  return request(`https://api.github.com/repos/${OWNER}/${REPO}${endpoint}`, method, payload)
}

async function request(url, method, payload) {
  const attempts = url.endsWith('/git/blobs') ? 3 : 1
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'tuluo-release-agent',
          ...(payload ? { 'Content-Type': 'application/json' } : {})
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(120000)
      })
      const text = await response.text()
      if (!response.ok) throw new Error(`${method} ${url} -> ${response.status}: ${text.slice(0, 500)}`)
      return text ? JSON.parse(text) : {}
    } catch (error) {
      lastError = error
      if (attempt < attempts) {
        console.log(
          `  请求失败，重试 ${attempt}/${attempts - 1}：${error instanceof Error ? error.message : String(error)}`
        )
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt))
      }
    }
  }
  throw lastError
}

function formatPath(relative) {
  return relative.split(path.sep).join('/')
}

function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  }
  return 0
}

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const explicit = process.argv[2]
const next = explicit
  ? explicit.replace(/^v/, '')
  : pkg.version.replace(/^(\d+)\.(\d+)\.(\d+)$/, (_m, a, b, c) => `${a}.${b}.${Number(c) + 1}`)

if (!/^\d+\.\d+\.\d+$/.test(next)) {
  console.error(`版本号无效：${next}`)
  process.exit(1)
}

const notesFile = path.join(ROOT, 'docs', 'releases', `v${next}.md`)
const notes = fs.existsSync(notesFile)
  ? fs.readFileSync(notesFile, 'utf8')
  : `图络 v${next}\n\n自动构建发布。`

console.log(`\n=== 图络 v${next} 发版 ===`)

run(`npm version ${next} --no-git-tag-version --allow-same-version`)
run('npm run typecheck')
run('npm test')
// 注意：Windows 中文路径下 sync fs.rmSync({recursive:true}) 会静默不删文件，必须用异步 rm
await fs.promises.rm(path.join(ROOT, 'out'), { recursive: true, force: true })
run('npm run build')

const builderEnv = {
  ...process.env,
  CSC_IDENTITY_AUTO_DISCOVERY: 'false',
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
    'https://npmmirror.com/mirrors/electron-builder-binaries/'
}
run('npx electron-builder --win --x64 --publish never', { env: builderEnv })

const installer = path.join('release', `TuLuo-Setup-${next}.exe`)
const blockmap = `${installer}.blockmap`
const latest = path.join('release', 'latest.yml')
for (const file of [installer, blockmap, latest]) {
  if (!fs.existsSync(file)) throw new Error(`构建产物缺失：${file}`)
}

console.log('\n推送源码到 GitHub…')
const ref = await api('GET', '/git/ref/heads/main')
const parent = ref.object.sha

const files = walkFiles(ROOT)
const treeEntries = []
let uploadedCount = 0
for (const file of files) {
  const relative = formatPath(file.relative)
  if (relative === 'release' || relative.startsWith('release/')) continue
  const content = fs.readFileSync(file.absolute)
  const blob = await api('POST', '/git/blobs', {
    content: content.toString('base64'),
    encoding: 'base64'
  })
  treeEntries.push({ path: relative, mode: '100644', type: 'blob', sha: blob.sha })
  uploadedCount += 1
  if (uploadedCount % 20 === 0) {
    console.log(`  已上传 ${uploadedCount}/${files.length}`)
  }
}
console.log(`已上传 ${treeEntries.length} 个文件对象`)

const tree = await api('POST', '/git/trees', { tree: treeEntries })
const user = await request('https://api.github.com/user', 'GET')
const author = {
  name: 'JiuZhang-9',
  email: `${user.id}+${user.login}@users.noreply.github.com`,
  date: new Date().toISOString()
}
const commit = await api('POST', '/git/commits', {
  message: `release: v${next}`,
  tree: tree.sha,
  parents: [parent],
  author,
  committer: author
})
await api('PATCH', '/git/refs/heads/main', { sha: commit.sha, force: false })
console.log(`源码提交：${commit.sha.slice(0, 12)}`)

try {
  await api('GET', `/git/ref/tags/v${next}`)
  console.log(`tag v${next} 已存在，跳过创建`)
} catch {
  await api('POST', '/git/refs', { ref: `refs/tags/v${next}`, sha: commit.sha })
  console.log(`tag 已创建：v${next}`)
}

console.log('\n创建 GitHub Release…')
const tmpNotes = path.join(ROOT, 'release', 'RELEASE_NOTES.md')
fs.writeFileSync(tmpNotes, notes, 'utf8')

let releaseExists = true
try {
  await api('GET', `/releases/tags/v${next}`)
} catch {
  releaseExists = false
}

let latestVersion = ''
try {
  const latestRelease = await api('GET', '/releases/latest')
  latestVersion = String(latestRelease.tag_name ?? '').replace(/^v/, '')
} catch {
  latestVersion = ''
}
const isOlder = latestVersion ? compareVersions(next, latestVersion) < 0 : false
if (isOlder) {
  console.log(`当前最新版本是 v${latestVersion}，v${next} 将发布为预发布，不会覆盖 latest。`)
}
const releaseFlag = isOlder ? '--prerelease' : '--latest'

const assets = [installer, blockmap, latest]
if (!releaseExists) {
  run(
    `gh release create v${next} --title "图络 v${next}" --notes-file "${tmpNotes}" ${releaseFlag}`,
    { env: { ...process.env, GH_TOKEN: token } }
  )
} else {
  run(`gh release edit v${next} --notes-file "${tmpNotes}" ${releaseFlag}`, {
    env: { ...process.env, GH_TOKEN: token }
  })
}

run(
  `gh release upload v${next} ${assets.map((asset) => `"${asset}"`).join(' ')} --clobber`,
  { env: { ...process.env, GH_TOKEN: token } }
)

console.log(`\n完成：https://github.com/${OWNER}/${REPO}/releases/tag/v${next}`)
console.log('安装过旧版本的用户会在启动后自动收到更新。')
