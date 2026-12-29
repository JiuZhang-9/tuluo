import { describe, expect, it } from 'vitest'
import { buildUpdateHelperScript, buildUpdateHelperVbs, psQuote } from '../update-helper'

describe('buildUpdateHelperScript', () => {
  it('quotes installer and log paths for PowerShell single-quoted strings', () => {
    const script = buildUpdateHelperScript({
      installerPath: "C:\\Users\\O'Brien\\tuluo-updater\\pending\\TuLuo-Setup-1.19.3.exe",
      logPath: "C:\\Users\\O'Brien\\AppData\\Roaming\\tuluo\\install-update.log"
    })
    expect(psQuote("a'b")).toBe("a''b")
    expect(script).toContain("$installer = 'C:\\Users\\O''Brien\\tuluo-updater\\pending\\TuLuo-Setup-1.19.3.exe'")
    expect(script).toContain("$logFile = 'C:\\Users\\O''Brien\\AppData\\Roaming\\tuluo\\install-update.log'")
  })

  it('waits for TuLuo to exit, force-stops leftovers, installs silently and logs the exit code', () => {
    const script = buildUpdateHelperScript({
      installerPath: 'C:\\Temp\\TuLuo-Setup-1.19.3.exe',
      logPath: 'C:\\Temp\\install-update.log'
    })
    expect(script).toContain("Get-Process -Name 'TuLuo'")
    expect(script).toContain('Stop-Process -Force')
    expect(script).toContain("Test-Path -LiteralPath $installer")
    expect(script).toContain("Start-Process -FilePath $installer -ArgumentList '/S','--updated','--force-run' -PassThru")
    expect(script).toContain('WaitForExit(120000)')
    expect(script).toContain('installer finished exitCode=')
  })
})

describe('buildUpdateHelperVbs', () => {
  it('starts PowerShell hidden with properly escaped paths', () => {
    const vbs = buildUpdateHelperVbs({
      powershellPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      scriptPath: 'C:\\Users\\A B\\AppData\\Roaming\\tuluo\\install-update.ps1'
    })
    const lines = vbs.split('\r\n')
    expect(lines[0]).toBe('Set sh = CreateObject("WScript.Shell")')
    expect(lines[1]).toMatch(/^sh\.Run ".+", 0, False$/)
    const inner = lines[1].slice('sh.Run "'.length, -'", 0, False'.length).replace(/""/g, '"')
    expect(inner).toBe(
      '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\\Users\\A B\\AppData\\Roaming\\tuluo\\install-update.ps1"'
    )
  })
})
