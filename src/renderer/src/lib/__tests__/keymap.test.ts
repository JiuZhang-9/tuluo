import { beforeAll, describe, expect, it, vi } from 'vitest'

type KeymapModule = typeof import('../keymap')
let keymap: KeymapModule
let COMMANDS: KeymapModule['COMMANDS']

function keyEvent(
  key: string,
  code: string,
  options: Partial<KeyboardEvent> = {}
): KeyboardEvent {
  return {
    key,
    code,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...options
  } as KeyboardEvent
}

beforeAll(async () => {
  vi.stubGlobal('window', {
    tuluo: {},
    localStorage: {
      getItem: () => null,
      setItem: () => undefined
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    })
  })
  keymap = await import('../keymap')
  COMMANDS = keymap.COMMANDS
})

describe('keymap registry', () => {
  it('has unique command ids and unique bindings inside each scope', () => {
    const ids = COMMANDS.map((command) => command.id)
    expect(new Set(ids).size).toBe(ids.length)

    for (const scope of ['global', 'project', 'canvas', 'knowledge', 'tasks', 'reviews']) {
      const seen = new Set<string>()
      for (const command of COMMANDS.filter((item) => item.scope === scope)) {
        for (const key of command.keys ?? []) {
          const normalized = key.toLowerCase()
          expect(
            seen.has(normalized),
            `duplicate binding ${key} in scope ${scope}: ${command.id}`
          ).toBe(false)
          seen.add(normalized)
        }
      }
    }
  })

  it('does not bind reserved Windows / IME keys', () => {
    const all = COMMANDS.flatMap((command) => command.keys ?? []).map((key) => key.toLowerCase())
    for (const reserved of [
      'mod+space',
      'meta+space',
      'alt+tab',
      'alt+f4',
      'ctrl+shift+escape',
      'win+space',
      'f12'
    ]) {
      expect(all).not.toContain(reserved)
    }
    expect(all.some((key) => key.endsWith('+space'))).toBe(false)
  })

  it('covers navigation, settings, help, project tabs and canvas controls', () => {
    for (const id of [
      'global.palette',
      'global.search',
      'global.help',
      'global.settings',
      'global.back',
      'nav.home',
      'nav.agent',
      'project.tab.canvas',
      'project.tab.tasks',
      'project.tab.info',
      'project.tab.bookmarks',
      'project.rename',
      'project.delete',
      'project.note',
      'project.preview',
      'project.newFolder',
      'project.duplicate',
      'project.copy',
      'project.paste',
      'project.copyPaths',
      'project.selectAll',
      'tab.next',
      'tab.prev',
      'tab.close',
      'canvas.fit',
      'canvas.zoomReset',
      'canvas.panLeft',
      'theme.maquette',
      'theme.sonar',
      'theme.folio',
      'layout.dock.right',
      'knowledge.save',
      'knowledge.newPage',
      'tasks.new',
      'reviews.new'
    ]) {
      expect(keymap.commandById(id), `missing command ${id}`).toBeTruthy()
    }
    expect(COMMANDS.filter((command) => !command.keys?.length).length).toBeGreaterThan(0)
  })

  it('matches modifiers exactly and accepts Cmd as Mod', () => {
    expect(keymap.matchBinding('Mod+KeyK', keyEvent('k', 'KeyK', { ctrlKey: true }))).toBe(true)
    expect(keymap.matchBinding('Mod+KeyK', keyEvent('k', 'KeyK', { metaKey: true }))).toBe(true)
    expect(keymap.matchBinding('Mod+KeyK', keyEvent('k', 'KeyK', { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(keymap.matchBinding('Mod+Shift+KeyF', keyEvent('F', 'KeyF', { ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(keymap.matchBinding('Mod+Shift+KeyF', keyEvent('f', 'KeyF', { ctrlKey: true }))).toBe(false)
    expect(keymap.matchBinding('Mod+Comma', keyEvent(',', 'Comma', { ctrlKey: true }))).toBe(true)
    expect(keymap.matchBinding('Shift+Digit1', keyEvent('!', 'Digit1', { shiftKey: true }))).toBe(true)
    expect(keymap.matchBinding('Shift+KeyC', keyEvent('C', 'KeyC', { shiftKey: true }))).toBe(true)
    expect(keymap.matchBinding('Mod+KeyC', keyEvent('C', 'KeyC', { ctrlKey: true }))).toBe(true)
    expect(keymap.matchBinding('Mod+KeyV', keyEvent('v', 'KeyV', { ctrlKey: true }))).toBe(true)
    expect(keymap.matchBinding('Alt+ArrowLeft', keyEvent('ArrowLeft', 'ArrowLeft', { altKey: true }))).toBe(true)
    expect(keymap.matchBinding('Alt+ArrowLeft', keyEvent('ArrowLeft', 'ArrowLeft', { ctrlKey: true, altKey: true }))).toBe(false)
  })

  it('formats friendly key labels', () => {
    expect(keymap.bindingLabel('Mod+KeyK')).toBe('Ctrl+K')
    expect(keymap.bindingLabel('Mod+Shift+KeyF')).toBe('Ctrl+Shift+F')
    expect(keymap.bindingLabel('Alt+ArrowLeft')).toBe('Alt+←')
    expect(keymap.bindingLabel('Shift+Digit1')).toBe('Shift+1')
    expect(keymap.bindingLabel('Mod+Comma')).toBe('Ctrl+,')
    expect(keymap.commandKeysLabel('global.palette')).toBe('Ctrl+K')
    expect(keymap.commandKeysLabel('project.tab.tasks')).toBe('Ctrl+2')
  })

  it('keeps project commands unavailable outside project canvas', () => {
    const rename = keymap.commandById('project.rename')!
    const palette = keymap.commandById('global.palette')!
    expect(keymap.commandEnabled(rename)).toBe(false)
    expect(keymap.commandEnabled(palette)).toBe(true)
  })

  it('supports customizing bindings with conflict detection and reset', () => {
    expect(keymap.formatEventBinding(keyEvent('v', 'KeyV', { ctrlKey: true, shiftKey: true }))).toBe(
      'Mod+Shift+KeyV'
    )
    expect(keymap.formatEventBinding(keyEvent('Shift', 'ShiftLeft', { shiftKey: true }))).toBeNull()
    expect(keymap.findBindingConflict('Mod+KeyK', 'global.palette')?.id).not.toBe('global.palette')

    keymap.setCommandBinding('project.preview', ['Mod+Shift+KeyV'])
    expect(keymap.getCommandKeys('project.preview')).toEqual(['Mod+Shift+KeyV'])
    expect(keymap.commandKeysLabel('project.preview')).toBe('Ctrl+Shift+V')
    expect(keymap.findBindingConflict('Mod+Shift+KeyV', 'project.toggleExpand')?.id).toBe(
      'project.preview'
    )

    keymap.resetCommandBinding('project.preview')
    expect(keymap.getCommandKeys('project.preview')).toEqual(['KeyP'])
  })
})
