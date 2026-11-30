import { describe, expect, it } from 'bun:test';
import type { MenuItemConstructorOptions } from 'electron';
import { buildMenuTemplate } from '../../electron/appMenu';
import { menuCategories, menuCommands, menuTranslator } from './menuEntry';
import { commandById } from './registry';
import { chordMatches, formatShortcut, parseChord, shortcutFor, toAccelerator } from './shortcuts';

const key = (name: string, modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

const back = commandById('edit.goBack');
const forward = commandById('edit.goForward');

const acceleratorsOn = (platform: NodeJS.Platform): Record<string, unknown> => {
  const template = buildMenuTemplate(platform, menuCommands, menuTranslator('en'), {
    isPackaged: true,
    appName: 'ZPLC',
    categories: menuCategories,
    run: () => undefined,
    requestReload: () => undefined,
  });
  const items = template.flatMap((menu) => (menu.submenu ?? []) as MenuItemConstructorOptions[]);
  const of = (id: string) => items.find((item) => item.label === menuTranslator('en')(commandById(id as never).titleKey))?.accelerator;
  return { back: of('edit.goBack'), forward: of('edit.goForward') };
};

describe('Back and Forward keys by platform (FND-006)', () => {
  it('FND-006 macOS leaves Option+Arrow to the text (word movement) and uses Control+Minus and Control+Shift+Minus', () => {
    expect(shortcutFor(back, 'darwin')).toBe('Ctrl+Minus');
    expect(shortcutFor(forward, 'darwin')).toBe('Ctrl+Shift+Minus');
    expect(formatShortcut('Ctrl+Minus', 'darwin')).toBe('⌃-');
    expect(formatShortcut('Ctrl+Shift+Minus', 'darwin')).toBe('⌃⇧-');
    expect(toAccelerator('Ctrl+Shift+Minus')).toBe('Ctrl+Shift+-');
  });

  it('FND-006 the Control chord matches Control only, not Command, and the shifted minus the keyboard reports', () => {
    const chord = parseChord('Ctrl+Minus');
    expect(chordMatches(chord, key('-', { ctrlKey: true }))).toBe(true);
    expect(chordMatches(chord, key('-', { metaKey: true }))).toBe(false);
    expect(chordMatches(chord, key('-'))).toBe(false);
    expect(chordMatches(parseChord('Ctrl+Shift+Minus'), key('_', { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(chordMatches(parseChord('Ctrl+Shift+Minus'), key('-', { ctrlKey: true, shiftKey: true }))).toBe(true);
  });

  it('FND-006 Windows and Linux keep Alt+Left and Alt+Right', () => {
    for (const platform of ['linux', 'win32'] as const) {
      expect(shortcutFor(back, platform)).toBe('Alt+Left');
      expect(shortcutFor(forward, platform)).toBe('Alt+Right');
      expect(acceleratorsOn(platform)).toEqual({ back: 'Alt+ArrowLeft', forward: 'Alt+ArrowRight' });
    }
  });

  it('FND-006 the macOS menu carries the Control accelerators', () => {
    expect(acceleratorsOn('darwin')).toEqual({ back: 'Ctrl+-', forward: 'Ctrl+Shift+-' });
  });
});
