import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { bindCommands, resetCommandsForTest } = await import('./bus');
const { useCommandShortcuts } = await import('./useCommandHost');
const { shortcutText } = await import('./shortcutLabels');

function Harness({ ran }: { ran: string[] }) {
  useCommandShortcuts();
  useEffect(() => bindCommands({ 'edit.goBack': () => void ran.push('back'), 'edit.goForward': () => void ran.push('forward') }), [ran]);
  return <button type="button">Tab</button>;
}

/** Mounts the key host as `platform` and returns what each key press ran. */
function pressesOn(platform: 'darwin' | 'linux', keys: KeyboardEventInit[]): string[][] {
  (window as unknown as { electronAPI: unknown }).electronAPI = { platform };
  const ran: string[] = [];
  dom.render(<Harness ran={ran} />);
  const editor = dom.screen.getByRole('button', { name: 'Tab' });
  return keys.map((init) => {
    ran.length = 0;
    dom.act(() => {
      editor.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    });
    return [...ran];
  });
}

afterEach(() => {
  resetCommandsForTest();
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
});

describe('Back and Forward through the key host (FND-006)', () => {
  it('FND-006 on macOS Control+Minus runs Back and Control+Shift+_ runs Forward; Option+Arrow and Control+Command do not', () => {
    expect(
      pressesOn('darwin', [
        { key: '-', ctrlKey: true },
        { key: '_', ctrlKey: true, shiftKey: true },
        { key: 'ArrowLeft', altKey: true },
        { key: '-', ctrlKey: true, metaKey: true },
      ]),
    ).toEqual([['back'], ['forward'], [], []]);
  });

  it('FND-006 on Linux Alt+Left runs Back and Control+Minus runs nothing', () => {
    expect(
      pressesOn('linux', [
        { key: 'ArrowLeft', altKey: true },
        { key: 'ArrowRight', altKey: true },
        { key: '-', ctrlKey: true },
      ]),
    ).toEqual([['back'], ['forward'], []]);
  });

  it('FND-006 the labels name the platform shortcut', () => {
    expect(shortcutText('edit.goBack', 'darwin')).toBe('⌃-');
    expect(shortcutText('edit.goForward', 'darwin')).toBe('⌃⇧-');
    expect(shortcutText('edit.goBack', 'linux')).toBe('Alt+ArrowLeft');
  });
});
