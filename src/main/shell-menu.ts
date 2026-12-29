import { execFile } from 'node:child_process'
import path from 'node:path'
import type { ShellVerb } from '@shared/types'

function runPowerShell(script: string, env: Record<string, string>, timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    const powershell =
      process.platform === 'win32'
        ? path.join(
            process.env.SystemRoot || 'C:\\Windows',
            'System32',
            'WindowsPowerShell',
            'v1.0',
            'powershell.exe'
          )
        : 'powershell.exe'
    execFile(
      powershell,
      ['-NoProfile', '-NonInteractive', '-Sta', '-Command', script],
      {
        env: { ...process.env, ...env },
        timeout,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 1024 * 1024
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

/**
 * 通过 IContextMenu::QueryContextMenu 构建真实的资源管理器右键菜单并遍历 HMENU，
 * 这样可以拿到 Shell.Application.Verbs() 缺少的级联二级菜单项（例如 7-Zip、CRC SHA）。
 * 调用时按同样的标签路径重新找到菜单项并用 InvokeCommand 执行。
 * 输出：条目之间用 char(30) 分隔，层级标签之间用 char(31) 分隔。
 */
const SHELL_MENU_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

public static class TuluoShellEnum {
  [ComImport, Guid("000214E6-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellFolder {
    void ParseDisplayName(IntPtr hwnd, IntPtr pbc, [MarshalAs(UnmanagedType.LPWStr)] string pszDisplayName, out uint pchEaten, out IntPtr ppidl, ref uint pdwAttributes);
    void EnumObjects(IntPtr hwnd, uint grfFlags, out IntPtr ppenumIDList);
    void BindToObject(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);
    void BindToStorage(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);
    [PreserveSig] int CompareIDs(IntPtr lParam, IntPtr pidl1, IntPtr pidl2);
    void CreateViewObject(IntPtr hwndOwner, ref Guid riid, out IntPtr ppv);
    void GetAttributesOf(uint cidl, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl, ref uint rgfInOut);
    void GetUIObjectOf(IntPtr hwndOwner, uint cidl, [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl, ref Guid riid, IntPtr rgfReserved, out IntPtr ppv);
    void GetDisplayNameOf(IntPtr pidl, uint uFlags, out IntPtr pName);
    void SetNameOf(IntPtr hwnd, IntPtr pidl, [MarshalAs(UnmanagedType.LPWStr)] string pszName, uint uFlags, out IntPtr ppidlOut);
  }
  [ComImport, Guid("000214e4-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IContextMenu {
    [PreserveSig] int QueryContextMenu(IntPtr hMenu, uint indexMenu, uint idCmdFirst, uint idCmdLast, uint uFlags);
    void InvokeCommand(IntPtr pici);
    void GetCommandString(UIntPtr idCmd, uint uType, IntPtr pReserved, StringBuilder pszName, uint cchMax);
  }
  [StructLayout(LayoutKind.Sequential)]
  struct CMINVOKECOMMANDINFO {
    public int cbSize;
    public uint fMask;
    public IntPtr hwnd;
    public IntPtr lpVerb;
    public IntPtr lpParameters;
    public IntPtr lpDirectory;
    public int nShow;
    public uint dwHotKey;
    public IntPtr hIcon;
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern int SHParseDisplayName(string pszName, IntPtr pbc, out IntPtr ppidl, uint sfgaoIn, out uint psfgaoOut);
  [DllImport("shell32.dll")]
  static extern int SHBindToParent(IntPtr pidl, ref Guid riid, out IntPtr ppv, out IntPtr ppidlLast);
  [DllImport("user32.dll")] static extern IntPtr CreatePopupMenu();
  [DllImport("user32.dll")] static extern bool DestroyMenu(IntPtr hMenu);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr hMenu, uint uIDItem, StringBuilder lpString, int cchMax, uint uFlag);
  [DllImport("user32.dll")] static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] static extern uint GetMenuItemID(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] static extern uint GetMenuState(IntPtr hMenu, uint uId, uint uFlags);

  const char Sep = (char)31;
  const char Row = (char)30;
  static string Clean(string s) {
    s = (s ?? "").Replace("&", "");
    s = Regex.Replace(s, @"\t.*$", "");
    s = Regex.Replace(s, @"\((?:&)?[A-Za-z0-9]\)\s*$", "");
    return s.Trim();
  }
  static void Walk(IntPtr menu, string prefix, List<string> labels, List<uint> ids, int depth) {
    if (depth > 5) return;
    int count = GetMenuItemCount(menu);
    for (int i = 0; i < count; i++) {
      var sb = new StringBuilder(512);
      GetMenuString(menu, (uint)i, sb, sb.Capacity, 0x400);
      string label = Clean(sb.ToString());
      IntPtr sub = GetSubMenu(menu, i);
      if (sub != IntPtr.Zero) {
        if (!string.IsNullOrEmpty(label)) Walk(sub, prefix.Length == 0 ? label : prefix + Sep + label, labels, ids, depth + 1);
        continue;
      }
      uint state = GetMenuState(menu, (uint)i, 0x400);
      if ((state & 0x0800) != 0) continue;
      uint id = GetMenuItemID(menu, i);
      if (id == 0 || id == 0xFFFFFFFF) continue;
      if (label.Length == 0) continue;
      labels.Add(prefix.Length == 0 ? label : prefix + Sep + label);
      ids.Add(id);
    }
  }
  static IntPtr GetMenu(string target, out IShellFolder folder, out IContextMenu cm) {
    folder = null; cm = null;
    IntPtr pidl; uint attr;
    if (SHParseDisplayName(target, IntPtr.Zero, out pidl, 0, out attr) != 0 || pidl == IntPtr.Zero) return IntPtr.Zero;
    Guid iidFolder = new Guid("000214E6-0000-0000-C000-000000000046");
    IntPtr folderPtr, childPidl;
    if (SHBindToParent(pidl, ref iidFolder, out folderPtr, out childPidl) != 0 || folderPtr == IntPtr.Zero) return IntPtr.Zero;
    folder = (IShellFolder)Marshal.GetObjectForIUnknown(folderPtr);
    Guid iidMenu = new Guid("000214e4-0000-0000-c000-000000000046");
    IntPtr menuPtr;
    folder.GetUIObjectOf(IntPtr.Zero, 1, new IntPtr[] { childPidl }, ref iidMenu, IntPtr.Zero, out menuPtr);
    if (menuPtr == IntPtr.Zero) return IntPtr.Zero;
    cm = (IContextMenu)Marshal.GetObjectForIUnknown(menuPtr);
    IntPtr hmenu = CreatePopupMenu();
    cm.QueryContextMenu(hmenu, 0, 1, 0x7FFF, 0x00000000);
    return hmenu;
  }
  public static string List(string target) {
    IShellFolder folder; IContextMenu cm;
    IntPtr hmenu = GetMenu(target, out folder, out cm);
    if (hmenu == IntPtr.Zero) return "";
    var labels = new List<string>(); var ids = new List<uint>();
    Walk(hmenu, "", labels, ids, 0);
    DestroyMenu(hmenu);
    if (cm != null) Marshal.ReleaseComObject(cm);
    if (folder != null) Marshal.ReleaseComObject(folder);
    return string.Join(Row.ToString(), labels);
  }
  public static string Invoke(string target, string labelPath) {
    IShellFolder folder; IContextMenu cm;
    IntPtr hmenu = GetMenu(target, out folder, out cm);
    if (hmenu == IntPtr.Zero) return "err:menu";
    var labels = new List<string>(); var ids = new List<uint>();
    Walk(hmenu, "", labels, ids, 0);
    string result = "err:notfound";
    for (int i = 0; i < labels.Count; i++) {
      if (labels[i] == labelPath) {
        uint id = ids[i];
        if (id < 1) { result = "err:invalid"; break; }
        var info = new CMINVOKECOMMANDINFO();
        info.cbSize = Marshal.SizeOf(typeof(CMINVOKECOMMANDINFO));
        info.lpVerb = new IntPtr((int)(id - 1));
        info.nShow = 1;
        IntPtr ptr = Marshal.AllocHGlobal(info.cbSize);
        try {
          Marshal.StructureToPtr(info, ptr, false);
          cm.InvokeCommand(ptr);
          result = "ok";
        } finally {
          Marshal.FreeHGlobal(ptr);
        }
        break;
      }
    }
    DestroyMenu(hmenu);
    if (cm != null) Marshal.ReleaseComObject(cm);
    if (folder != null) Marshal.ReleaseComObject(folder);
    return result;
  }
}
"@
if ($env:TULUO_MODE -eq 'list') {
  $raw = [TuluoShellEnum]::List($env:TULUO_TARGET)
  [Console]::Out.Write($raw)
} elseif ($env:TULUO_MODE -eq 'invoke') {
  $labels = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:TULUO_LABELS_B64))
  $res = [TuluoShellEnum]::Invoke($env:TULUO_TARGET, $labels)
  [Console]::Out.Write($res)
}
`

const IGNORED_LABELS = new Set([
  '打开',
  '打开方式',
  '剪切',
  '复制',
  '粘贴',
  '删除',
  '重命名',
  '属性',
  '创建快捷方式',
  'Open',
  'Open with',
  'Cut',
  'Copy',
  'Paste',
  'Delete',
  'Rename',
  'Properties',
  'Create shortcut'
])

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 把菜单标签中随文件名变化的片段替换为占位符（{name} / {stem}），
 * 这样「添加到 "sample_2.zip"」这类 7-Zip 动态标签在别的同类型文件上也能匹配。
 */
function normalizeLabels(labels: string[], targetPath: string): string[] {
  const name = path.basename(targetPath)
  const stem = path.basename(targetPath, path.extname(targetPath))
  const namePattern = name ? new RegExp(escapeRegExp(name), 'gi') : null
  const stemPattern =
    stem && stem.toLowerCase() !== name.toLowerCase()
      ? new RegExp(escapeRegExp(stem), 'gi')
      : null
  return labels.map((label) => {
    let next = label
    if (namePattern) next = next.replace(namePattern, '{name}')
    if (stemPattern) next = next.replace(stemPattern, '{stem}')
    return next
  })
}

function verbIdFor(labels: string[], targetPath: string): string {
  return normalizeLabels(labels, targetPath).join('\u001f')
}

function shouldInclude(labels: string[]): boolean {
  const top = labels[0]?.trim() ?? ''
  const last = labels[labels.length - 1]?.trim() ?? ''
  if (!top || !last) return false
  if (IGNORED_LABELS.has(top)) return false
  // 过滤 7-Zip 等扩展里的纯符号占位项（*、# 等）与快捷键后缀
  if (/^[^A-Za-z0-9\u4e00-\u9fff]+$/.test(last)) return false
  if (last.startsWith('#')) return false
  return true
}

interface CachedMenu {
  at: number
  rows: string[][]
}

const menuCache = new Map<string, CachedMenu>()

async function readRawMenu(targetPath: string): Promise<string[][]> {
  const cached = menuCache.get(targetPath)
  if (cached && Date.now() - cached.at < 60_000) return cached.rows
  const raw = await runPowerShell(SHELL_MENU_SCRIPT, {
    TULUO_MODE: 'list',
    TULUO_TARGET: targetPath
  })
  const rows = raw
    .split(String.fromCharCode(30))
    .filter(Boolean)
    .map((row) => row.split(String.fromCharCode(31)).map((part) => part.trim()).filter(Boolean))
    .filter((labels) => labels.length > 0)
  menuCache.set(targetPath, { at: Date.now(), rows })
  return rows
}

export async function listShellVerbs(targetPath: string): Promise<ShellVerb[]> {
  const rows = await readRawMenu(targetPath)
  const result: ShellVerb[] = []
  const seen = new Set<string>()
  for (const labels of rows) {
    if (!shouldInclude(labels)) continue
    const normalized = normalizeLabels(labels, targetPath)
    const id = normalized.join('\u001f')
    if (seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      label: normalized.join(' ▸ '),
      labels
    })
  }
  return result
}

export async function invokeShellVerb(targetPath: string, verb: string): Promise<void> {
  const rows = await readRawMenu(targetPath)
  const match = rows.find((labels) => verbIdFor(labels, targetPath) === verb)
  if (!match) throw new Error('当前文件没有这个系统菜单项（可能依赖的软件未安装或已变更）')
  const encoded = Buffer.from(match.join(String.fromCharCode(31)), 'utf8').toString('base64')
  const result = (
    await runPowerShell(SHELL_MENU_SCRIPT, {
      TULUO_MODE: 'invoke',
      TULUO_TARGET: targetPath,
      TULUO_LABELS_B64: encoded
    })
  ).trim()
  if (result === 'ok') return
  if (result === 'err:notfound') throw new Error('系统菜单项已不存在，请重新添加')
  if (result === 'err:menu') throw new Error('读取 Windows 系统菜单失败')
  throw new Error(result ? `系统菜单执行失败：${result}` : '系统菜单执行失败')
}
