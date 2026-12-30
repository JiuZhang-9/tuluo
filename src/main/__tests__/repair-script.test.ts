import { describe, expect, it } from 'vitest'
import {
  buildRepairLauncherScript,
  buildShortcutCreatorScript,
  vbsQuote
} from '../repair-script'

describe('vbsQuote', () => {
  it('escapes double quotes by doubling them', () => {
    expect(vbsQuote('C:\\Users\\A"B\\TuLuo.exe')).toBe('"C:\\Users\\A""B\\TuLuo.exe"')
  })
})

describe('buildRepairLauncherScript', () => {
  it('restores the missing executable from backup and relaunches it', () => {
    const script = buildRepairLauncherScript({
      exePath: 'C:\\Users\\NoneNine\\AppData\\Local\\Programs\\TuLuo\\TuLuo.exe',
      backupPath: 'C:\\Users\\NoneNine\\AppData\\Roaming\\tuluo\\repair\\TuLuo.bak',
      installDir: 'C:\\Users\\NoneNine\\AppData\\Local\\Programs\\TuLuo',
      logPath: 'C:\\Users\\NoneNine\\AppData\\Roaming\\tuluo\\repair\\repair.log'
    })
    expect(script).toContain('If Not fso.FileExists(exePath) Then')
    expect(script).toContain('If fso.FileExists(backupPath) Then')
    expect(script).toContain('fso.CopyFile backupPath, exePath, True')
    expect(script).toContain('sh.Run """" & exePath & """", 1, False')
    expect(script).toContain('" restored " & exePath')
    expect(script).toContain('" backup missing"')
    expect(script).toContain(
      'exePath = "C:\\Users\\NoneNine\\AppData\\Local\\Programs\\TuLuo\\TuLuo.exe"'
    )
    expect(script).toContain(
      'backupPath = "C:\\Users\\NoneNine\\AppData\\Roaming\\tuluo\\repair\\TuLuo.bak"'
    )
  })

  it('does nothing when the executable is present (guard wraps the restore block)', () => {
    const script = buildRepairLauncherScript({
      exePath: 'C:\\App\\TuLuo.exe',
      backupPath: 'C:\\App\\repair\\TuLuo.bak',
      installDir: 'C:\\App',
      logPath: 'C:\\App\\repair\\repair.log'
    })
    const guardIndex = script.indexOf('If Not fso.FileExists(exePath) Then')
    const restoreIndex = script.indexOf('fso.CopyFile backupPath, exePath, True')
    expect(guardIndex).toBeGreaterThanOrEqual(0)
    expect(restoreIndex).toBeGreaterThan(guardIndex)
  })
})

describe('buildShortcutCreatorScript', () => {
  it('creates a shortcut with target, quoted arguments, working dir and icon', () => {
    const script = buildShortcutCreatorScript({
      linkPath: 'C:\\Users\\A\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\图络启动修复.lnk',
      targetPath: 'C:\\Windows\\System32\\wscript.exe',
      args: '"C:\\Users\\A\\AppData\\Roaming\\tuluo\\repair\\repair-startup.vbs"',
      workingDirectory: 'C:\\Users\\A\\AppData\\Roaming\\tuluo\\repair',
      description: '图络启动自愈（主程序被删除时自动恢复）',
      iconPath: 'C:\\Users\\A\\AppData\\Local\\Programs\\TuLuo\\TuLuo.exe,0'
    })
    expect(script).toContain('Set sh = CreateObject("WScript.Shell")')
    expect(script).toContain('s.TargetPath = "C:\\Windows\\System32\\wscript.exe"')
    expect(script).toContain(
      's.Arguments = """C:\\Users\\A\\AppData\\Roaming\\tuluo\\repair\\repair-startup.vbs"""'
    )
    expect(script).toContain('s.IconLocation = "C:\\Users\\A\\AppData\\Local\\Programs\\TuLuo\\TuLuo.exe,0"')
    expect(script).toContain('s.Save')
  })
})
