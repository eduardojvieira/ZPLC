import { describe, expect, it } from 'bun:test';
import { bareCtrlPresses, offenders } from './browser-modifier-guard';

describe('browser-modifier guard: Ctrl chords in browser tests use pressMod', () => {
  it('finds a bare press of an editing chord, with or without Shift, and ignores pressMod and the product Control keys', () => {
    const text = [
      "await app.press('Ctrl+z');",
      "await app.pressMod('Ctrl+z');",
      "await app.press('Ctrl+Shift+Z');",
      'await app.press("Ctrl+a");',
      "await app.press('Ctrl+Alt+a');",
      "await app.press('Ctrl+Enter');",
      "await app.press('Ctrl+ ');",
      '// await app.press(\'Ctrl+v\');',
    ].join('\n');
    expect(bareCtrlPresses(text).map(({ line }) => line)).toEqual([1, 3, 4]);
  });

  it('has no bare press of an editing chord in the browser tests', () => {
    expect(offenders().map(({ file, line, text }) => `${file}:${line}: ${text}`)).toEqual([]);
  });
});
