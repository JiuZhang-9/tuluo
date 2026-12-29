export interface UpdateHelperScriptOptions {
  installerPath: string
  logPath: string
}

export interface UpdateHelperVbsOptions {
  powershellPath: string
  scriptPath: string
}

/** PowerShell 单引号字符串里，单引号用两个单引号转义。 */
export function psQuote(value: string): string {
  return value.replace(/'/g, "''")
}

/**
 * 生成在应用退出后运行的 PowerShell 更新助手脚本：
 * 等待图络全部进程退出（超时则强制结束，确保 TuLuo.exe 不再被占用），
 * 再用 /S --updated --force-run 静默安装并自动启动新版本。
 */
export function buildUpdateHelperScript(options: UpdateHelperScriptOptions): string {
  const installer = psQuote(options.installerPath)
  const logFile = psQuote(options.logPath)
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$installer = '${installer}'`,
    `$logFile = '${logFile}'`,
    "function Log([string]$message) { Add-Content -Path $logFile -Value ((Get-Date).ToString('o') + ' ' + $message) -Encoding UTF8 }",
    "Log ('helper started; installer exists: ' + (Test-Path -LiteralPath $installer))",
    'try {',
    "  Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue | ForEach-Object { try { $_.WaitForExit(20000) | Out-Null } catch {} }",
    '  $deadline = (Get-Date).AddSeconds(15)',
    "  while ((Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 300 }",
    "  if (Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue) {",
    "    Log 'TuLuo still running after wait; stopping remaining processes'",
    "    Get-Process -Name 'TuLuo' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
    '    Start-Sleep -Milliseconds 800',
    '  }',
    "  if (-not (Test-Path -LiteralPath $installer)) { Log 'installer missing; abort'; exit 1 }",
    "  Log 'TuLuo exited; starting installer'",
    "  $proc = Start-Process -FilePath $installer -ArgumentList '/S','--updated','--force-run' -PassThru",
    "  Log ('installer started pid=' + $proc.Id)",
    '  $exited = $proc.WaitForExit(120000)',
    "  if ($exited) { Log ('installer finished exitCode=' + $proc.ExitCode) } else { Log 'installer still running after wait' }",
    '} catch {',
    "  Log ('error: ' + $_.Exception.Message)",
    '}'
  ].join('\r\n')
}

/**
 * 生成由 wscript.exe 运行的 VBS 包装脚本，隐藏启动 PowerShell 更新助手。
 * VBScript 字符串字面量里双引号用两个双引号转义。
 */
export function buildUpdateHelperVbs(options: UpdateHelperVbsOptions): string {
  const command = `"${options.powershellPath}" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${options.scriptPath}"`
  return [
    'Set sh = CreateObject("WScript.Shell")',
    `sh.Run "${command.replace(/"/g, '""')}", 0, False`
  ].join('\r\n')
}
