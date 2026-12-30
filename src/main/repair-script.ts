export interface RepairScriptOptions {
  exePath: string
  backupPath: string
  installDir: string
  logPath: string
}

/** VBScript 字符串字面量里双引号用两个双引号转义。 */
export function vbsQuote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

/**
 * 生成登录时运行的开机自愈脚本：
 * 如果安装目录里的主程序被系统或安全软件删除，就从备份恢复并重新启动图络；
 * 主程序存在时直接退出，不做任何事。
 */
export function buildRepairLauncherScript(options: RepairScriptOptions): string {
  return [
    'On Error Resume Next',
    'Dim fso, sh, exePath, backupPath, installDir, logPath',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set sh = CreateObject("WScript.Shell")',
    `exePath = ${vbsQuote(options.exePath)}`,
    `backupPath = ${vbsQuote(options.backupPath)}`,
    `installDir = ${vbsQuote(options.installDir)}`,
    `logPath = ${vbsQuote(options.logPath)}`,
    'If Not fso.FileExists(exePath) Then',
    '  If fso.FileExists(backupPath) Then',
    '    Dim f',
    '    If Not fso.FolderExists(installDir) Then fso.CreateFolder installDir',
    '    fso.CopyFile backupPath, exePath, True',
    '    If Err.Number = 0 Then',
    '      Set f = fso.OpenTextFile(logPath, 8, True)',
    '      f.WriteLine Now & " restored " & exePath',
    '      f.Close',
    '      sh.Run """" & exePath & """", 1, False',
    '    Else',
    '      Dim e',
    '      Set e = fso.OpenTextFile(logPath, 8, True)',
    '      e.WriteLine Now & " restore failed: " & Err.Description',
    '      e.Close',
    '    End If',
    '  Else',
    '    Dim m',
    '    Set m = fso.OpenTextFile(logPath, 8, True)',
    '    m.WriteLine Now & " backup missing"',
    '    m.Close',
    '  End If',
    'End If'
  ].join('\r\n')
}
