import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ContextMenuPreset } from '@shared/types'

function envPath(key: string, fallback: string): string {
  return process.env[key] && process.env[key]!.trim() ? process.env[key]!.trim() : fallback
}

function firstExisting(candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }
  return null
}

/**
 * Detect common applications already installed on this Windows machine so the
 * right-click menu can be configured with one toggle (no file picker needed).
 */
export function detectContextPresets(): ContextMenuPreset[] {
  const presets: ContextMenuPreset[] = []
  const windir = envPath('WINDIR', 'C:\\Windows')
  const localAppData = envPath('LOCALAPPDATA', path.join(os.homedir(), 'AppData', 'Local'))
  const programFiles = envPath('ProgramFiles', 'C:\\Program Files')
  const programFilesX86 = envPath('ProgramFiles(x86)', 'C:\\Program Files (x86)')

  const notepad = firstExisting([
    path.join(windir, 'System32', 'notepad.exe'),
    path.join(windir, 'notepad.exe')
  ])
  if (notepad) {
    presets.push({
      id: 'preset-notepad',
      label: '用记事本打开',
      description: '查看文本、配置、日志等文件',
      program: notepad,
      target: 'file'
    })
  }

  const vscode = firstExisting([
    path.join(localAppData, 'Programs', 'Microsoft VS Code', 'Code.exe'),
    path.join(programFiles, 'Microsoft VS Code', 'Code.exe'),
    path.join(programFilesX86, 'Microsoft VS Code', 'Code.exe')
  ])
  if (vscode) {
    presets.push({
      id: 'preset-vscode',
      label: '用 VS Code 打开',
      description: '打开文件，或把整个文件夹作为工作区',
      program: vscode,
      target: 'both'
    })
  }

  const browser = firstExisting([
    path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe')
  ])
  if (browser) {
    presets.push({
      id: 'preset-browser',
      label: '用浏览器打开',
      description: '用 Edge / Chrome 查看网页、PDF、图片等',
      program: browser,
      target: 'file'
    })
  }

  const notepadpp = firstExisting([
    path.join(programFiles, 'Notepad++', 'notepad++.exe'),
    path.join(programFilesX86, 'Notepad++', 'notepad++.exe')
  ])
  if (notepadpp) {
    presets.push({
      id: 'preset-notepadpp',
      label: '用 Notepad++ 打开',
      description: '查看和编辑文本、代码文件',
      program: notepadpp,
      target: 'file'
    })
  }

  return presets
}
