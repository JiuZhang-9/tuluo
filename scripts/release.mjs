#!/usr/bin/env node
/**
 * Build a Windows installer and publish it to GitHub Releases.
 *
 * Usage:
 *   npm run release:gh            # bump patch, commit, build, publish
 *   npm run release:gh 0.2.0      # explicit version
 *
 * Requires: git, gh (logged in), npm.
 */

import { execFileSync, execSync } from 'node:child_process'
import fs from 'node:fs'

function run(command, options = {}) {
  console.log(`\n$ ${command}`)
  execSync(command, { stdio: 'inherit', shell: true, ...options })
}

function capture(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim()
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

const dirty = capture('git', ['status', '--porcelain'])
if (dirty) {
  console.error('工作区有未提交的改动，请先提交或 stash 后再发版：\n' + dirty)
  process.exit(1)
}

const branch = capture('git', ['branch', '--show-current'])
if (branch !== 'main') {
  console.error(`当前分支是 ${branch}，请在 main 上发版。`)
  process.exit(1)
}

let token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || ''
if (!token) {
  try {
    token = capture('gh', ['auth', 'token'])
  } catch {
    console.error('未找到 GitHub token：请先运行 gh auth login，或设置 GH_TOKEN。')
    process.exit(1)
  }
}

console.log(`\n准备发布 v${next}（当前 v${pkg.version}）`)

run(`npm version ${next} --no-git-tag-version --allow-same-version`)
run('npm run typecheck')
run('git add package.json package-lock.json')
run(`git commit -m "chore(release): v${next}"`)
run('git push origin main')

run('npm run build')

const env = {
  ...process.env,
  GH_TOKEN: token,
  CSC_IDENTITY_AUTO_DISCOVERY: 'false',
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
    'https://npmmirror.com/mirrors/electron-builder-binaries/'
}

run('npx electron-builder --win --x64 --publish always', { env })

console.log(`\n完成：https://github.com/JiuZhang-9/tuluo/releases/tag/v${next}`)
console.log('安装过旧版本的用户会在下次启动后自动收到更新。')
