import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { setupDom } from '../../src/test/dom';
import * as routes from './routes';
import { EDITOR_ROUTES } from './statesEditor';
import { ROUTES } from './statesLearnPlant';

await setupDom();

/**
 * scrollIntoView scrolls every box above the element, the window and the shell's overflow-hidden boxes included: the command bar
 * then slides out of the window and the picture shows it off-screen. A route scrolls the element's own scrolling box only.
 */
describe('a state route scrolls only the element’s own scrolling box, never the window (UXV route fix S1)', () => {
  it('no route script, after-script or capture step calls scrollIntoView', () => {
    for (const route of [...ROUTES, ...EDITOR_ROUTES]) {
      const name = `${route.surface} ${route.state}`;
      expect([name, `${route.script ?? ''} ${route.after ?? ''}`.includes('scrollIntoView')]).toEqual([name, false]);
    }
    expect(readFileSync(join(import.meta.dir, 'capture.ts'), 'utf8')).not.toContain('scrollIntoView');
  });

  it('reveal moves the nearest scrolling box and leaves the window and an overflow-hidden shell where they are', async () => {
    document.body.innerHTML =
      '<div id="shell" style="overflow: hidden"><div id="list" style="overflow-y: auto"><p id="far">far</p></div></div>';
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    const shell = document.getElementById('shell')!;
    const list = document.getElementById('list')!;
    const far = document.getElementById('far')!;
    shell.getBoundingClientRect = () => rect(0, 900);
    list.getBoundingClientRect = () => rect(100, 200);
    far.getBoundingClientRect = () => rect(700 - list.scrollTop, 20);
    for (const [element, scroll, client] of [
      [shell, 2000, 900],
      [list, 1000, 200],
    ] as const) {
      Object.defineProperty(element, 'scrollHeight', { value: scroll });
      Object.defineProperty(element, 'clientHeight', { value: client });
    }
    let windowScrolled = false;
    window.scrollTo = window.scrollBy = () => {
      windowScrolled = true;
    };
    Element.prototype.scrollIntoView = () => {
      windowScrolled = true;
    };
    const run = new Function(`return (async () => { ${routes.reveal(`document.getElementById('far')`)} })();`) as () => Promise<void>;
    await run();
    // the middle of the element (710) on the middle of the list (200): the list scrolls by 510, nothing else moves
    expect(list.scrollTop).toBe(510);
    expect(shell.scrollTop).toBe(0);
    expect(windowScrolled).toBe(false);
  });
});
