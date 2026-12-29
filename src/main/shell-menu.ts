import { execFile } from 'node:child_process'

export interface ShellVerb {
  id: string
  label: string
}

function runPowerShell(script: string, env: Record<string, string>, timeout = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Sta', '-Command', script],
      {
        env: { ...process.env, ...env },
        timeout,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 512 * 1024
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error((stderr || error.message || 'PowerShell 执行失败').trim().slice(0, 300)))
          return
        }
        resolve(String(stdout ?? '').replace(/^\uFEFF/, ''))
      }
    )
  })
}

const LIST_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$target = $env:TULUO_TARGET
if (-not $target) { Write-Output '[]'; exit }
$parent = Split-Path -Parent $target
$leaf = Split-Path -Leaf $target
try {
  $shell = New-Object -ComObject Shell.Application
  $folder = $shell.Namespace($parent)
  if ($null -eq $folder) { Write-Output '[]'; exit }
  $item = $folder.ParseName($leaf)
  if ($null -eq $item) { Write-Output '[]'; exit }
  $verbs = @()
  foreach ($v in $item.Verbs()) {
    $name = $v.Name
    if ($null -ne $name -and $name.Trim().Length -gt 0) { $verbs += $name.Trim() }
  }
  ConvertTo-Json -InputObject @($verbs) -Compress
} catch {
  Write-Output '[]'
}
`

const INVOKE_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$target = $env:TULUO_TARGET
$want = $env:TULUO_VERB
if (-not $target -or -not $want) { throw '参数无效' }
$parent = Split-Path -Parent $target
$leaf = Split-Path -Leaf $target
$shell = New-Object -ComObject Shell.Application
$folder = $shell.Namespace($parent)
if ($null -eq $folder) { throw '无法读取所在文件夹' }
$item = $folder.ParseName($leaf)
if ($null -eq $item) { throw '找不到目标项目' }
foreach ($v in $item.Verbs()) {
  if ($null -ne $v.Name -and $v.Name.Trim() -eq $want) {
    $v.DoIt()
    Write-Output 'ok'
    exit
  }
}
throw '未找到该右键菜单项'
`

function cleanLabel(raw: string): string {
  return raw
    .replace(/&/g, '')
    .replace(/\(&[A-Za-z0-9]\)/g, '')
    .replace(/(?:\([A-Za-z0-9]\)|（[A-Za-z0-9]）)\s*$/g, '')
    .trim()
}

const IGNORED_LABELS = new Set([
  '打开',
  '属性',
  '删除',
  '重命名',
  'Open',
  'Properties',
  'Delete',
  'Rename'
])

const verbCache = new Map<string, { at: number; verbs: ShellVerb[] }>()

export async function listShellVerbs(targetPath: string): Promise<ShellVerb[]> {
  const cached = verbCache.get(targetPath)
  if (cached && Date.now() - cached.at < 60_000) return cached.verbs
  const stdout = (await runPowerShell(LIST_SCRIPT, { TULUO_TARGET: targetPath })).trim()
  if (!stdout) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return []
  }
  const rawList = Array.isArray(parsed) ? parsed : typeof parsed === 'string' ? [parsed] : []
  const result: ShellVerb[] = []
  const seen = new Set<string>()
  for (const value of rawList) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id) continue
    const label = cleanLabel(id)
    if (!label || IGNORED_LABELS.has(label) || seen.has(id)) continue
    seen.add(id)
    result.push({ id, label })
  }
  verbCache.set(targetPath, { at: Date.now(), verbs: result })
  return result
}

export async function invokeShellVerb(targetPath: string, verb: string): Promise<void> {
  const stdout = await runPowerShell(
    INVOKE_SCRIPT,
    { TULUO_TARGET: targetPath, TULUO_VERB: verb },
    15000
  )
  if (!stdout.includes('ok')) throw new Error('系统右键操作未完成')
}
