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
      await app.pressMod('Ctrl+c');
      await app.pressMod('Ctrl+v');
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
      await app.pressMod('Ctrl+c');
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
      await app.pressMod('Ctrl+z');
      await app.until(
        `${copied} selected`,
        `document.querySelector('.react-flow__node.selected')?.getAttribute('data-id') === '${copied}'`,
      );
      await app.press('Delete');
      await app.until('one less', `document.querySelectorAll('.react-flow__node').length < ${total}`, 10_000);
      expect(await idsOf(app)).toEqual(before.filter((id) => id !== copied));

      await app.pressMod('Ctrl+z');
      await count(app, total);
      await paste(app);
      await count(app, total + 1);
      await app.pressMod('Ctrl+z');
      await count(app, total);
      await choose(app, other);
      await app.pressMod('Ctrl+Shift+z');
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

    test('Tab moves only the focus: a key acts on what is selected, and on what it reached after Enter or Space', async () => {
      for (const choice of ['Enter', ' ']) {
        const { app } = await start();
        const shown = () => app.eval<string[]>(`[...document.querySelectorAll('.react-flow__node')].map((node) => node.dataset.id).sort()`);
        const before = await shown();
        // a block may hold controls of its own: Tab goes through them to the next block
        const tabOn = async (from: string): Promise<string> => {
          let reached = from;
          for (let press = 0; reached === from && press < 10; press++) {
            await app.press('Tab');
            reached = await app.eval<string>(`document.activeElement.closest('.react-flow__node')?.getAttribute('data-id') ?? ''`);
          }
          expect(['', from]).not.toContain(reached);
          return reached;
        };
        const reached = await tabOn(copied);
        expect(await selected(app)).toEqual([copied]);
        await app.press(choice);
        await app.until('it selected', `document.querySelector('.react-flow__node.selected')?.getAttribute('data-id') === '${reached}'`);
        expect(await app.eval<boolean>(`document.querySelector('[data-keyboard-picker]') !== null`)).toBe(false);
        const next = await tabOn(reached);
        await app.press('Delete');
        await count(app, before.length - 1);
        expect(await shown()).toEqual(before.filter((id) => id !== reached));
        expect(await shown()).toContain(next);
      }
    });

    test('Delete does nothing when an undo leaves nothing selected', async () => {
      const { app, before } = await start();
      const total = await drawn(app);
      // the corner of the canvas, where no element is
      const pane = await app.eval<{ right: number; top: number }>(
        `(({ right, top }) => ({ right, top }))(document.querySelector('.react-flow__pane').getBoundingClientRect())`,
      );
      await app.clickAt(pane.right - 15, pane.top + 15);
      await app.until('nothing selected', `document.querySelector('.react-flow__node.selected') === null`);
      await app.eval(`document.querySelector('[aria-label$="canvas"]').focus(); true`);
      await app.press(language === 'FBD' ? 'k' : 's');
      await count(app, total + 1);
      if (language === 'FBD') {
        await app.until('the picker', `${PICKER} != null`);
        await app.press('Escape');
      }
      await choose(app, copied);
      await app.pressMod('Ctrl+z');
      await count(app, total);
      expect(await selected(app)).toEqual([]);
      await app.press('Delete');
      await Bun.sleep(300);
      expect(await idsOf(app)).toEqual(before);
    });

    if (language === 'SFC')
      test('a chart whose initial step is deleted stays open, for the person to add another', async () => {
        const { app } = await start();
        const total = await drawn(app);
        await choose(app, other);
        await app.press('Delete');
        await count(app, total - 1);
        await app.pressMod('Ctrl+z');
        await count(app, total);
        await app.press('Delete');
        await count(app, total - 1);
        await app.press('Shift+s');
        await count(app, total);
      });

    if (language === 'SFC')
      test('a change made in the panel moves neither the focus that Tab gives next nor the chart', async () => {
        const { app } = await start();
        await app.click('[data-declare-view="element"]');
        await app.click('[data-declare-field="action:body"]');
        await app.pressMod('Ctrl+a');
        await app.type('LED_Output := TRUE;');
        const place = () =>
          app.eval<string>(
            `document.activeElement.getAttribute('data-id') + ' ' + document.querySelector('.react-flow__viewport').style.transform`,
          );
        const seen = new Set<string>();
        // leaving the field makes the change
        await app.eval(`document.querySelector('.react-flow__node[data-id="${other}"]').focus({ preventScroll: true }); true`);
        for (let look = 0; look < 15; look++) {
          seen.add(await place());
          await Bun.sleep(60);
        }
        expect([...seen]).toHaveLength(1);
        expect([...seen][0]).toContain(other);
      });
  });

describe('LD: a key acts on what is selected', () => {
  const content = file('blinky', 'main.ld.json');
  type Rung = { id: string; grid: Array<Array<{ element: { id: string } | null }>> };
  const rungsOf = async (app: BrowserApp) =>
    (JSON.parse(await app.fileContent()) as { rungs: Rung[] }).rungs.map(({ id, grid }) => ({
      id,
      held: grid.flat().flatMap(({ element }) => (element ? [element.id] : [])),
    }));
  const cursor = (app: BrowserApp) => app.eval<string>(`document.querySelector('[data-ld-cursor-at]')?.dataset.ldCursorAt ?? ''`);
  const chosen = (app: BrowserApp) =>
    app.eval<string>(`document.querySelector('[data-ld-element-id][aria-pressed="true"]')?.dataset.ldElementId ?? ''`);
  const start = async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content });
    const [first] = await rungsOf(app);
    const element = first!.held[0]!;
    await app.click(`[data-ld-rung-id="${first!.id}"] [data-ld-element-id="${element}"]`);
    await app.until('the element selected', `document.querySelector('[data-ld-element-id][aria-pressed="true"]') !== null`);
    return { app, rung: first!.id, element, before: await rungsOf(app) };
  };
  const rungs = (app: BrowserApp, total: number) =>
    app.until(`${total} rungs`, `document.querySelectorAll('[data-ld-rung-id]').length === ${total}`, 10_000);

  test('after a paste, an undo and a redo of it, Delete leaves the original as it was', async () => {
    const { app, before, element, rung } = await start();
    await app.pressMod('Ctrl+c');
    await app.pressMod('Ctrl+v');
    await rungs(app, before.length + 1);
    const pasted = await rungsOf(app);
    // the copy is selected as a rung, and none of its elements is
    await app.press('Delete');
    await Bun.sleep(300);
    expect(await rungsOf(app)).toEqual(pasted);
    expect(await cursor(app)).toStartWith(`${pasted[1]!.id}:`);
    // Enter selects the element at the cursor, and then it is the one of the copy that goes
    await app.press('Enter');
    await app.press('Delete');
    await Bun.sleep(300);
    expect(await rungsOf(app)).toEqual(pasted.map((each, index) => (index === 1 ? { ...each, held: each.held.slice(1) } : each)));
    await app.pressMod('Ctrl+z');
    await app.pressMod('Ctrl+z');
    await rungs(app, before.length);
    expect([await cursor(app), await chosen(app)]).toEqual([`${rung}:0,0`, element]);
    await app.pressMod('Ctrl+Shift+z');
    await rungs(app, before.length + 1);
    await app.press('Delete');
    await Bun.sleep(300);
    expect(await rungsOf(app)).toEqual(pasted);
  });

  test('Delete after an undo takes what the undo selects', async () => {
    const { app, before, element, rung } = await start();
    await app.press('Delete');
    await app.until('the element gone', `document.querySelector('[data-ld-element-id="${element}"]') === null`);
    const other = before[1]!;
    await app.click(`[data-ld-rung-id="${other.id}"] [data-ld-element-id="${other.held[0]}"]`);
    // the cursor is on the element from the moment it is drawn: a key typed right then would act on the one of before
    await app.eval(
      `(() => { window.__back = null; new MutationObserver((_, self) => { ` +
        `if (!document.querySelector('[data-ld-element-id="${element}"]')) return; self.disconnect(); ` +
        `window.__back = document.querySelector('[data-ld-cursor-at]').dataset.ldCursorAt; ` +
        `}).observe(document.body, { childList: true, subtree: true }); return true; })()`,
    );
    await app.pressMod('Ctrl+z');
    await app.until('the element back', 'window.__back !== null');
    expect(await app.eval<string>('window.__back')).toBe(`${rung}:0,0`);
    expect([await cursor(app), await chosen(app)]).toEqual([`${rung}:0,0`, element]);
    await app.press('Delete');
    await app.until('the element gone', `document.querySelector('[data-ld-element-id="${element}"]') === null`);
    expect((await rungsOf(app))[1]).toEqual(other);
  });

  test('Delete does nothing when nothing is selected, and an arrow or Enter selects', async () => {
    const { app, before, element } = await start();
    await app.press('Escape');
    await app.until('nothing selected', `document.querySelector('[data-ld-element-id][aria-pressed="true"]') === null`);
    await app.press('Delete');
    await app.press('F2');
    await Bun.sleep(300);
    expect(await rungsOf(app)).toEqual(before);
    expect(await app.eval<boolean>(`document.querySelector('[data-keyboard-picker]') !== null`)).toBe(false);
    await app.press('End');
    await app.press('Home');
    expect(await chosen(app)).toBe(element);
    await app.press('Delete');
    await app.until('the element gone', `document.querySelector('[data-ld-element-id="${element}"]') === null`);
  });
});
