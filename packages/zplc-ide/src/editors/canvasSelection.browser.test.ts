import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../test/browser';

// LNG-010, LNG-012: after a paste, an insertion, an undo and a redo, a key acts on what is shown as selected. The focus stayed on the block
// of before, and Delete took that one, with its wires.
setDefaultTimeout(240_000);
afterAll(closeBrowserApp);

const file = (project: string, name: string) => readFileSync(join(import.meta.dir, '../../projects', project, 'src', name), 'utf8');
type Item = { id: string; instanceName?: string; name?: string };
const CANVASES = [
  {
    language: 'FBD',
    name: 'main.fbd.json',
    content: file('blinky_fbd', 'main.fbd.json'),
    // the element that is copied, one with a name, and another one
    copied: 'ton_on',
    other: 'not_led',
    left: 'ton_on',
  },
  {
    language: 'SFC',
    name: 'main.sfc.json',
    content: file('blinky_sfc', 'main.sfc.json'),
    copied: 'step_led_off',
    other: 'step_led_on',
    left: 'step_led_off',
  },
] as const;

const itemsOf = async (app: BrowserApp): Promise<Item[]> => {
  const model = JSON.parse(await app.fileContent()) as { blocks?: Item[]; steps?: Item[] };
  return (model.blocks ?? model.steps)!;
};
const idsOf = async (app: BrowserApp) => (await itemsOf(app)).map(({ id }) => id).sort();
const selected = (app: BrowserApp) =>
  app.eval<string[]>(`[...document.querySelectorAll('.react-flow__node.selected')].map((node) => node.getAttribute('data-id'))`);
const PICKER = `document.activeElement?.closest('[data-keyboard-picker]')`;

for (const { language, name, content, copied, other, left } of CANVASES)
  describe(`${language}: a key acts on what is selected`, () => {
    const start = async (): Promise<{ app: BrowserApp; before: string[] }> => {
      const app = await browserApp();
      await app.open({ name, language, content });
      await choose(app, copied);
      return { app, before: await idsOf(app) };
    };
    const choose = async (app: BrowserApp, id: string) => {
      await app.click(`.react-flow__node[data-id="${id}"]`);
      await app.until(`${id} to hold the focus`, `document.activeElement?.getAttribute('data-id') === '${id}'`);
    };
    const count = (app: BrowserApp, total: number) =>
      app.until(`${total} elements`, `document.querySelectorAll('.react-flow__node').length === ${total}`, 10_000);
    const drawn = (app: BrowserApp) => app.eval<number>(`document.querySelectorAll('.react-flow__node').length`);
    const wires = (app: BrowserApp) => app.eval<number>(`document.querySelectorAll('.react-flow__edge').length`);
    /** The ids after it hold one more: a paste that did nothing would let every key below pass. */
    const paste = async (app: BrowserApp) => {
      const before = await idsOf(app);
      await app.press('Ctrl+c');
      await app.press('Ctrl+v');
      expect(await idsOf(app)).toHaveLength(before.length + 1);
    };

    // at once, as a person who types fast, and when the focus has settled
    for (const wait of [0, 600])
      test(`Delete ${wait} ms after a paste takes the copy, and the original keeps its wires`, async () => {
        const { app, before } = await start();
        const wired = await wires(app);
        await paste(app);
        await Bun.sleep(wait);
        await app.press('Delete');
        await Bun.sleep(300);
        expect(await idsOf(app)).toEqual(before);
        expect(await wires(app)).toBe(wired);
      });

    test('F2 after a paste asks for the name of the copy', async () => {
      const { app, before } = await start();
      await paste(app);
      await app.press('F2');
      await app.until('the picker', `${PICKER} != null`);
      const copy = (await itemsOf(app)).find(({ id }) => !before.includes(id))!;
      expect((await app.axNode('combobox', /./)).value).toBe((copy.instanceName ?? copy.name)!);
      await app.press('Escape');
    });

    test('an arrow after a paste moves from the copy', async () => {
      const { app } = await start();
      await paste(app);
      await app.press('Alt+ArrowLeft');
      await Bun.sleep(300);
      // the original is up and to the left of its copy
      expect(await selected(app)).toEqual([left]);
    });

    test('Delete after a paste of the context menu takes the copy', async () => {
      const { app, before } = await start();
      const total = await drawn(app);
      await app.press('Ctrl+c');
      await app.press('Shift+F10');
      await app.until('the menu', `document.querySelector('[role="menu"] [data-command="editor.paste"], [role="menuitem"]') !== null`);
      await app.eval(
        `[...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.startsWith('Paste'))?.focus(); true`,
      );
      await app.eval(
        `[...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.startsWith('Paste')).click(); true`,
      );
      await count(app, total + 1);
      await app.press('Delete');
      await count(app, total);
      expect(await idsOf(app)).toEqual(before);
    });

    test('Delete after an undo takes what the undo selects, and after a redo what the redo selects', async () => {
      const { app, before } = await start();
      const total = await drawn(app);
      // a change of the first one, then the focus on another one: the undo selects the first one again
      await app.press('F2');
      await app.until('the picker', `${PICKER} != null`);
      await app.type('Later');
      await app.press('Enter');
      await app.until('the picker closed', `document.querySelector('[data-keyboard-picker]') === null`);
      await choose(app, other);
      await app.press('Ctrl+z');
      await app.until(
        `${copied} selected`,
        `document.querySelector('.react-flow__node.selected')?.getAttribute('data-id') === '${copied}'`,
      );
      await app.press('Delete');
      await app.until('one less', `document.querySelectorAll('.react-flow__node').length < ${total}`, 10_000);
      expect(await idsOf(app)).toEqual(before.filter((id) => id !== copied));

      await app.press('Ctrl+z');
      await count(app, total);
      await paste(app);
      await count(app, total + 1);
      await app.press('Ctrl+z');
      await count(app, total);
      await choose(app, other);
      await app.press('Ctrl+Shift+z');
      await count(app, total + 1);
      await app.press('Delete');
      await count(app, total);
      expect(await idsOf(app)).toEqual(before);
    });

    test('Delete after an insertion whose question is left takes the new one', async () => {
      const { app, before } = await start();
      const total = await drawn(app);
      await app.press(language === 'FBD' ? 'v' : 't');
      await count(app, total + 1);
      if (language === 'FBD') {
        await app.until('the picker', `${PICKER} != null`);
        await app.press('Escape');
      }
      await app.press('Delete');
      await count(app, total);
      expect(await idsOf(app)).toEqual(before);
    });

    test('Tab still gives a key to the element that has the focus', async () => {
      const { app, before } = await start();
      const total = await drawn(app);
      // a block may hold controls of its own: Tab goes through them to the next block
      let reached: string = copied;
      for (let press = 0; reached === copied && press < 10; press++) {
        await app.press('Tab');
        reached = await app.eval<string>(`document.activeElement.closest('.react-flow__node')?.getAttribute('data-id') ?? ''`);
      }
      expect(['', copied]).not.toContain(reached);
      await app.press('Delete');
      await app.until('one less', `document.querySelectorAll('.react-flow__node').length < ${total}`, 10_000);
      expect(await idsOf(app)).toEqual(before.filter((id) => id !== reached));
    });
  });
