import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, canvasStates, closeBrowserApp, nodeCentre, openDocument, type BrowserApp } from '../test/browser';

// LNG-012: a change of the document keeps the nodes of the canvas drawn and focused, so a person who types fast loses no key. In the CI
// (journey 64e) the S that followed the Enter of the picker went to the page, and no step was added.
setDefaultTimeout(300_000);
afterAll(closeBrowserApp);

const file = (project: string, name: string) => readFileSync(join(import.meta.dir, '../../projects', project, 'src', name), 'utf8');
const OPEN = {
  FBD: { name: 'main.fbd.json', language: 'FBD', content: file('blinky_fbd', 'main.fbd.json') },
  SFC: { name: 'main.sfc.json', language: 'SFC', content: file('blinky_sfc', 'main.sfc.json') },
  LD: { name: 'main.ld.json', language: 'LD', content: file('blinky', 'main.ld.json') },
} as const;
const PICKER = `document.activeElement?.closest('[data-keyboard-picker]')`;
const focusOn = (app: BrowserApp, id: string) =>
  app.until(`${id} to hold the focus`, `document.activeElement?.getAttribute('data-id') === '${id}'`);
/**
 * The frames of a loaded CI runner come late: what waits for one (a frame callback, the measure of a size) runs this many milliseconds
 * after it, so that the gap between a change and the next frame, where a key can fall, is as long on every machine.
 */
const LATE_MS = 120;
const LATE_FRAMES =
  `const frame = window.requestAnimationFrame.bind(window); ` +
  `window.requestAnimationFrame = (run) => window.__late ? setTimeout(() => frame(run), window.__late) : frame(run); ` +
  `const Native = window.ResizeObserver; window.ResizeObserver = class extends Native { constructor(run) { ` +
  `super((entries, self) => window.__late ? setTimeout(() => run(entries, self), window.__late) : run(entries, self)); } };`;
let prepared = false;
const openLate = async (language: keyof typeof OPEN, table: boolean, element: string): Promise<BrowserApp> => {
  const app = await browserApp();
  if (!prepared) await app.cdp.command('Page.addScriptToEvaluateOnNewDocument', { source: LATE_FRAMES });
  prepared = true;
  await app.open(OPEN[language]);
  if (table) await app.click('[data-declare-view="variables"]');
  await app.click(element);
  return app;
};
const start = async (language: 'FBD' | 'SFC', id: string, table = false): Promise<BrowserApp> => {
  const app = await openLate(language, table, `.react-flow__node[data-id="${id}"]`);
  await focusOn(app, id);
  await app.eval(`window.__late = ${LATE_MS}`);
  return app;
};
const wiresOf = (app: BrowserApp) => app.eval<number>(`document.querySelectorAll('.react-flow__edge').length`);

for (const table of [false, true]) {
  test(`SFC, table ${table ? 'open' : 'closed'}: Enter in the picker and S at once, twenty times, adds each step`, async () => {
    const app = await start('SFC', 'step_led_off', table);
    const nodes = (count: number) =>
      app.until(`${count} elements`, `document.querySelectorAll('.react-flow__node').length === ${count}`, 10_000);
    for (let round = 0; round < 20; round++) {
      await app.until('a step to hold the focus', `document.activeElement?.matches('.react-flow__node-step.selected') === true`);
      await app.press('t');
      await nodes(5 + round * 2);
      await app.press('F2');
      await app.until('the picker', `${PICKER} != null`);
      await app.type(`Go${round}`);
      const wires = await wiresOf(app);
      const states = await canvasStates(app, async () => {
        await Promise.all([app.press('Enter'), Bun.sleep(round * 4).then(() => app.press('s'))]);
        await nodes(6 + round * 2);
      });
      // the page never holds the focus, and the wires that were there never go
      expect({ round, lost: states.filter((state) => state.page || state.wires < wires) }).toEqual({ round, lost: [] });
    }
  });

  test(`FBD, table ${table ? 'open' : 'closed'}: Enter in the picker and I at once, twenty times, opens the palette`, async () => {
    const app = await start('FBD', 'output_led', table);
    for (let round = 0; round < 20; round++) {
      await app.press('F2');
      await app.until('the picker', `${PICKER} != null`);
      await app.type(`Lamp${round}`);
      const states = await canvasStates(app, async () => {
        await Promise.all([app.press('Enter'), Bun.sleep(round * 4).then(() => app.press('i'))]);
        await app.until('the palette', `${PICKER}?.textContent.includes('NAND') === true`, 10_000);
      });
      expect({ round, lost: states.filter((state) => state.page || state.wires < 11) }).toEqual({ round, lost: [] });
      await app.press('Escape');
      await focusOn(app, 'output_led');
    }
    const { blocks } = await openDocument<{ blocks: Array<{ id: string; variableName?: string }> }>(app);
    expect(blocks.find(({ id }) => id === 'output_led')?.variableName).toBe('Lamp19');
  });
}

// A node that the canvas draws again is hidden until it is measured, and cannot take the focus: the request for it waits. The bad order,
// which a loaded machine makes now and then, is made here every time: the transition cannot take the focus until the step has it.
test('SFC: a request for the focus that still waits does not take it from the element that came after', async () => {
  const app = await start('SFC', 'step_led_off');
  await app.press('t');
  await app.until('the transition', `document.querySelector('[data-id="transition_1"]') !== null`);
  await focusOn(app, 'transition_1');
  await app.eval(
    `(() => { const focus = HTMLElement.prototype.focus; window.__refused = window.__taken = 0; ` +
      `HTMLElement.prototype.focus = function (options) { const late = this.dataset.id === 'transition_1'; ` +
      `if (late && !window.__held) return void window.__refused++; if (late) window.__taken++; focus.call(this, options); ` +
      `if (this.dataset.id === 'step_1' && document.activeElement === this) window.__held = true; }; return true; })()`,
  );
  await app.press('F2');
  await app.until('the picker', `${PICKER} != null`);
  await app.type('Go');
  await Promise.all([app.press('Enter'), app.press('s')]);
  await app.until('the step to have held the focus', 'window.__held === true');
  await Bun.sleep(1_000);
  // it often comes back to the step, when the document that the S made is drawn, and it is lost when that was drawn before
  expect(await app.eval<number>('window.__taken')).toBe(0);
  expect(await app.eval(`document.activeElement.getAttribute('data-id')`)).toBe('step_1');
});

// The key asks for the focus, and before the late frame the person goes to a cell of the table, or a question opens: what they type
// next is for the cell or the question, and a Backspace that the diagram heard would delete an element.
const CELL = `document.querySelector('[data-declare-field$=":name"]')`;
const QUESTION = `[role="alertdialog"]`;
const ASK = `question.confirmAction({ title: 'A question', description: 'It has the focus.', actionLabel: 'Go on', cancelLabel: 'Cancel' })`;
for (const [language, element, change] of [
  ['FBD', '.react-flow__node[data-id="not_led"]', 'Ctrl+v'],
  ['SFC', '.react-flow__node[data-id="step_led_off"]', 's'],
  ['LD', '[data-ld-element-id]', 'Alt+ArrowDown'],
] as const)
  for (const place of ['a cell of the table', 'a dialog'])
    test(`${language}: a request for the focus that still waits does not take it from ${place}`, async () => {
      const app = await openLate(language, true, element);
      await app.eval(`window.__late = ${LATE_MS}`);
      for (const key of [change, 'Ctrl+z']) {
        await app.click(element);
        await Bun.sleep(LATE_MS * 3);
        await app.press('Ctrl+c');
        const before = await app.fileContent();
        await app.eval(
          `import('/src/store/actionConfirm.ts').then((question) => { window.__moved = null; window.__taken = []; ` +
            `window.addEventListener('keydown', () => setTimeout(() => { ` +
            `${place === 'a dialog' ? ASK : `${CELL}.focus()`}; ` +
            `const went = () => { const to = document.activeElement; ` +
            `if (${place === 'a dialog' ? `!to.closest('${QUESTION}')` : `to !== ${CELL}`}) return void setTimeout(went); window.__moved = to; ` +
            `document.addEventListener('focusin', (event) => window.__taken.push(event.target.outerHTML.slice(0, 80))); }; went(); }), ` +
            `{ once: true }); return true; })`,
        );
        await app.press(key);
        await app.until(`the focus on ${place}`, 'window.__moved !== null');
        await Bun.sleep(LATE_MS * 8);
        const after = await app.fileContent();
        expect(after).not.toBe(before);
        expect({ key, taken: await app.eval<string[]>('window.__taken') }).toEqual({ key, taken: [] });
        expect(await app.eval<boolean>('document.activeElement === window.__moved')).toBe(true);
        if (place !== 'a dialog') continue;
        await app.press('Backspace');
        expect(await app.fileContent()).toBe(after);
        await app.press('Escape');
        await app.until('the question closed', `document.querySelector('${QUESTION}') === null`);
      }
    });

// the name that is held is kept: nothing changes, and the next key is one of the editor all the same
test('FBD, SFC: F2, Enter and a key at once, ten times, with the name that is held', async () => {
  for (const [language, id] of [
    ['FBD', 'output_led'],
    ['SFC', 'step_led_off'],
  ] as const) {
    const app = await start(language, id, true);
    const before = await app.fileContent();
    const wires = await wiresOf(app);
    for (let round = 0; round < 10; round++) {
      await app.press('F2');
      await app.until('the picker', `${PICKER} != null`);
      const states = await canvasStates(app, async () => {
        await Promise.all([app.press('Enter'), Bun.sleep(round * 8).then(() => app.press('i'))]);
        await app.until('the palette', `document.querySelectorAll('[data-picker-item]').length > 2`, 10_000);
      });
      expect({ round, lost: states.filter((state) => state.page || state.wires < wires) }).toEqual({ round, lost: [] });
      await app.press('Escape');
      await focusOn(app, id);
    }
    expect(await app.fileContent()).toBe(before);
  }
});

for (const [language, id] of [
  ['FBD', 'not_led'],
  ['SFC', 'step_led_off'],
] as const)
  test(`${language}: an element that is put down, and Undo, keep every element and wire drawn`, async () => {
    const app = await start(language, id);
    type Placed = Array<{ id: string; position: object }>;
    const placeOf = async () => {
      const model = await openDocument<{ blocks?: Placed; steps?: Placed }>(app);
      return (model.blocks ?? model.steps)!.find((each) => each.id === id)!.position;
    };
    const [before, wires] = [await placeOf(), await wiresOf(app)];
    expect(wires).toBeGreaterThan(0);
    const states = await canvasStates(app, async () => {
      const from = await nodeCentre(app, id);
      await app.drag(from, { x: from.x + 40, y: from.y + 30 });
      expect(await placeOf()).not.toEqual(before);
      await app.press('Ctrl+z');
      await Bun.sleep(1_500);
      expect(await placeOf()).toEqual(before);
    });
    expect(states.filter((state) => state.page || state.hidden.length > 0 || state.wires !== wires)).toEqual([]);
  });

test('FBD: a timer that gets a pin from outside keeps the focus, and its new pin takes a wire', async () => {
  const app = await start('FBD', 'ton_on');
  const model = JSON.parse(OPEN.FBD.content) as { blocks: Array<{ id: string; inputs?: object[] }>; connections: object[] };
  model.blocks.find(({ id }) => id === 'ton_on')!.inputs!.push({ name: 'X1', type: 'BOOL' });
  model.connections.push({ id: 'to_x1', from: { block: 'not_led', port: 'OUT' }, to: { block: 'ton_on', port: 'X1' } });
  const states = await canvasStates(app, async () => {
    await app.eval(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); ` +
        `s.updateFileContent(s.activeFileId, ${JSON.stringify(JSON.stringify(model))}); return true; })`,
    );
    await app.until('the new wire', `document.querySelectorAll('.react-flow__edge').length === 12`, 10_000).catch(async (error: Error) => {
      const now = await app.eval(
        `JSON.stringify({ wires: [...document.querySelectorAll('.react-flow__edge')].map((n) => n.getAttribute('data-id')), pins: ` +
          `[...document.querySelectorAll('[data-id="ton_on"] .react-flow__handle')].map((n) => n.getAttribute('data-handleid')) })`,
      );
      throw new Error(`${error.message}: ${now}`);
    });
  });
  expect(states.filter((state) => state.page || state.hidden.length > 0 || state.wires < 11)).toEqual([]);
  await focusOn(app, 'ton_on');
});
