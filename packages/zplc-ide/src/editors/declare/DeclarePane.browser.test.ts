import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { createEmptyFileContent } from '../../types';
import { browserApp, closeBrowserApp, openDocument, type BrowserApp } from '../../test/browser';

// LNG-031: what a person types in the table of variables is in view, in windows of the size of a laptop with the lower panel open.
setDefaultTimeout(240_000);
let app: BrowserApp;
beforeAll(async () => {
  app = await browserApp();
});
afterAll(closeBrowserApp);

// the languages of the interface change the widths, not the heights: one for each size keeps the run short
const WINDOWS = [
  [1366, 768, 'es'],
  [1024, 768, 'en'],
] as const;
/** The least height of the diagram under the open pane. */
const DIAGRAM = 100;
type Program = { variables: { local: Array<{ name: string; address?: string }> } };

const withVariables = (language: 'LD' | 'FBD' | 'SFC', count: number): string => {
  const model = JSON.parse(createEmptyFileContent(language)) as Record<string, unknown>;
  const local = Array.from({ length: count }, (_, index) => ({ name: `Signal_${index + 1}`, type: 'BOOL' }));
  // the canvas is drawn when there is something on it: a rung with no elements, or one block
  const drawn = {
    LD: {
      rungs: [
        {
          id: 'rung_1',
          number: 1,
          branches: [],
          gridConfig: { cols: 8, rows: 1, cellWidth: 80, cellHeight: 60 },
          grid: [Array.from({ length: 8 }, () => ({ element: null, hasWire: true }))],
        },
      ],
    },
    FBD: { blocks: [{ id: 'on', type: 'TON', instanceName: 'Delay', position: { x: 40, y: 40 } }] },
    SFC: {},
  }[language];
  return JSON.stringify({ ...model, variables: { inputs: [], outputs: [], local }, ...drawn });
};

/**
 * Which control has the focus, and what of it a person cannot see: its top, its middle and its bottom are asked of the page, and
 * the place of its row is measured against the header over the rows and the bar under them.
 */
const focus = (): Promise<{ field: string; hidden: string[] }> =>
  app.eval(
    `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => { const el = document.activeElement; const r = ` +
      `el.getBoundingClientRect(); const at = { top: r.top + 3, middle: r.top + r.height / 2, bottom: r.bottom - 3 }; ` +
      `const hidden = Object.entries(at).filter(([, y]) => { const hit = document.elementFromPoint(r.left + r.width / 2, y); ` +
      `return !hit || !(el === hit || el.contains(hit)); }).map(([name]) => name); ` +
      `if (el.closest('td')) { const header = document.querySelector('[data-variable-table] th').getBoundingClientRect(); ` +
      `const bar = document.querySelector('[data-declare-add]').getBoundingClientRect(); ` +
      `if (r.top < header.bottom - 1) hidden.push('under the header by ' + (header.bottom - r.top)); ` +
      `if (r.bottom > bar.top + 1) hidden.push('under the bar by ' + (r.bottom - bar.top)); } ` +
      `done({ field: el.getAttribute('data-declare-field') ?? el.getAttribute('aria-label') ?? el.textContent.trim(), hidden }); })))`,
  );
const seen = async (): Promise<string> => {
  const { field, hidden } = await focus();
  expect({ field, hidden }).toEqual({ field, hidden: [] });
  return field;
};
/** Enter as the keyboard sends it, with its character: that is what presses a button that has the focus. */
const enter = async (): Promise<void> => {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...key });
  await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
};
const count = async () => (await openDocument<Program>(app)).variables.local.length;

for (const language of ['LD', 'FBD', 'SFC'] as const)
  describe(`the table of variables in a real window, ${language} (LNG-031)`, () => {
    for (const [width, height, locale] of WINDOWS)
      test(`${width}x${height}, ${locale}: the field in use is in view with 5 and 12 variables, by mouse and by keyboard`, async () => {
        await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await app.open({ name: 'main', language, content: withVariables(language, 4) }, locale);
        await app.eval(
          `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false }))`,
        );
        await app.click('[data-declare-view="variables"]');
        await app.click('[data-declare-add]');
        await app.until('the new row', `document.activeElement?.getAttribute('data-declare-field') === 'local:4:name'`);
        await seen();

        // by keyboard: along the fifth row to the button, and a new row at each press of it, to 12
        for (let presses = 0; !(await app.eval(`document.activeElement.matches('[data-declare-add]')`)); presses++) {
          expect(presses).toBeLessThan(12);
          await app.press('Tab');
          await seen();
        }
        for (let rows = 5; rows < 12; rows++) {
          await app.eval(`document.querySelector('[data-declare-add]').focus()`);
          await enter();
          await app.until('the new row', `document.activeElement?.getAttribute('data-declare-field') === 'local:${rows}:name'`);
          await seen();
        }
        expect(await count()).toBe(12);

        // what is refused is said, and the field stays in view beside it; a local variable of FBD takes no address
        const refused = language === 'FBD' ? 'local:11:initialValue' : 'local:11:address';
        for (let presses = 0; (await seen()) !== refused; presses++) {
          expect(presses).toBeLessThan(12);
          await app.press('Tab');
        }
        await app.type('nowhere');
        await seen();
        await enter();
        await app.until('the refusal', `document.querySelector('[data-variable-table] [role="alert"]') !== null`);
        expect(await seen()).toBe(refused);
        const below =
          `document.querySelector('[data-variable-table] [role="alert"]').getBoundingClientRect().bottom - ` +
          `document.querySelector('[data-declare-pane]').getBoundingClientRect().bottom`;
        expect(await app.eval<number>(below)).toBeLessThanOrEqual(0);
        await app.press('Escape');

        // and upwards, to the first name, never under the header
        for (let presses = 0; (await seen()) !== 'local:0:name'; presses++) {
          expect(presses).toBeLessThan(100);
          await app.press('Shift+Tab');
        }
        // and down again, along the twelve rows, never under the bar
        for (let presses = 0; (await seen()) !== 'add'; presses++) {
          expect(presses).toBeLessThan(100);
          await app.press('Tab');
        }
        expect(
          await app.eval<number>(`document.querySelector('[data-declare-pane]').nextElementSibling.getBoundingClientRect().height`),
        ).toBeGreaterThanOrEqual(DIAGRAM);
      });
  });

for (const [width, qualifier] of [
  [1366, 'N'],
  [1366, 'L'],
  [1024, 'N'],
  [1024, 'L'],
] as const)
  test(`${width}x768, ${qualifier}: the name of an action is whole, and its buttons are in its line (LNG-033)`, async () => {
    await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
    const model = JSON.parse(withVariables('SFC', 0)) as { steps: object[] };
    const actions = ['A_RUN', 'A_COUNT', 'Close_the_gate'].map((name) => ({ id: name, name, type: 'ST', body: ';' }));
    const refs = actions.map(({ name }) => ({ qualifier, actionName: name, ...(qualifier === 'L' ? { time: 'T#500ms' } : {}) }));
    await app.open(
      { name: 'main', language: 'SFC', content: JSON.stringify({ ...model, steps: [{ ...model.steps[0], actions: refs }], actions }) },
      'es',
    );
    await app.click('.react-flow__node-step');
    await app.click('[data-declare-view="element"]');
    const wrong = await app.eval<string[]>(
      `[...document.querySelectorAll('[data-step-actions] li')].flatMap((row) => { ` +
        `const name = [...row.querySelectorAll('select')].at(-1); const whole = name.cloneNode(false); ` +
        `whole.append(new Option(name.value)); ` +
        `whole.style.cssText = 'position:fixed;flex:none;width:max-content;max-width:none'; row.append(whole); ` +
        `const cut = whole.offsetWidth - name.offsetWidth; whole.remove(); ` +
        `const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; }; ` +
        `const apart = [...row.querySelectorAll('button')].filter((button) => Math.abs(middle(button) - middle(name)) > 4); ` +
        `return [...(cut > 0 ? [name.value + ' is cut by ' + cut] : []), ` +
        `...apart.map((button) => button.getAttribute('aria-label') + ' is in another line')]; })`,
    );
    expect(wrong).toEqual([]);
  });

describe('what is undone and what is deleted in the table of variables (LNG-010, LNG-031)', () => {
  const variable = (name: string, address?: string) => ({ name, type: 'BOOL', ...(address ? { address } : {}) });
  const outputs = async () =>
    (await openDocument<{ variables: { outputs: Array<{ name: string; address?: string }> } }>(app)).variables.outputs.map(
      ({ name, address }) => `${name} ${address}`,
    );
  const cell = (field: string) => app.eval<string>(`document.querySelector('[data-declare-field="${field}"]').value`);
  const show = async (language: 'LD' | 'FBD' | 'SFC', change: object) => {
    const model = { ...(JSON.parse(withVariables(language, 0)) as object), ...change };
    await app.open({ name: 'main', language, content: JSON.stringify(model) });
    await app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false }))`);
    await app.click('[data-declare-view="variables"]');
  };
  for (const language of ['LD', 'FBD', 'SFC'] as const)
    test(`${language}: an input at %I loses its address in its cell, and then moves to the outputs`, async () => {
      await show(language, { variables: { inputs: [variable('Lamp', '%IX0.0')], outputs: [], local: [] } });
      const tables = async () => (await openDocument<{ variables: object }>(app)).variables;
      const move = async () => {
        await app.eval(`document.querySelector('[data-declare-field="inputs:0:section"]').focus()`);
        await app.press('O');
      };
      await move();
      await app.until(
        'what to do first',
        `/address first/.test(document.querySelector('[data-variable-table] [role="alert"]')?.textContent)`,
      );
      expect(await tables()).toMatchObject({ inputs: [{ name: 'Lamp', address: '%IX0.0' }], outputs: [] });

      await app.click('[data-declare-field="inputs:0:address"]', { count: 3 });
      await app.press('Delete');
      await enter();
      await app.until('the refusal to go', `document.querySelector('[data-variable-table] [role="alert"]') === null`);
      expect(await tables()).toMatchObject({ inputs: [{ name: 'Lamp', type: 'BOOL' }], outputs: [] });
      expect(await cell('inputs:0:address')).toBe('');

      await move();
      await app.until('the output', `document.querySelector('[data-declare-field="outputs:0:name"]') !== null`);
      expect(await tables()).toEqual({ inputs: [], outputs: [{ name: 'Lamp', type: 'BOOL' }], local: [] });
    });

  const three = [variable('Out_1', '%QX0.1'), variable('Out_2', '%QX0.2'), variable('Out_3', '%QX0.3')];

  for (const language of ['LD', 'FBD', 'SFC'] as const)
    test(`${language}: Ctrl+Z in another part undoes the last change of the diagram, and never the typing of a cell`, async () => {
      await show(language, { variables: { inputs: [], outputs: three, local: [] } });
      await app.click('[data-declare-field="outputs:0:address"]');
      await app.pressMod('Ctrl+a');
      await app.type('%QX1.0');
      await enter();
      const edited = ['Out_1 %QX1.0', 'Out_2 %QX0.2', 'Out_3 %QX0.3'];
      expect(await outputs()).toEqual(edited);
      await app.click('button[aria-label="Delete Out_3"]');
      expect(await outputs()).toEqual(edited.slice(0, 2));

      await app.click('#console-tab-problems');
      await app.pressMod('Ctrl+z');
      expect(await outputs()).toEqual(edited);
      expect(await cell('outputs:0:address')).toBe('%QX1.0');
      await app.pressMod('Ctrl+z');
      expect(await outputs()).toEqual(['Out_1 %QX0.1', ...edited.slice(1)]);
      // there is nothing more to undo: nothing happens
      await app.pressMod('Ctrl+z');
      expect(await outputs()).toEqual(['Out_1 %QX0.1', ...edited.slice(1)]);
      await app.pressMod('Ctrl+Shift+z');
      expect(await outputs()).toEqual(edited);

      // the undo of the browser itself, as a text field elsewhere can ask for it when its own typing is all undone
      for (let step = 0; step < 12; step++) await app.eval(`document.execCommand('undo')`);
      expect(await cell('outputs:0:address')).toBe('%QX1.0');
      await app.click('#console-tab-problems');
      expect(await outputs()).toEqual(edited);
    });

  test('the focus is on Add variable after a delete is confirmed with the keyboard, so a second Enter deletes nothing', async () => {
    await show('SFC', {
      variables: { inputs: [], outputs: [], local: [variable('Used'), variable('Spare')] },
      transitions: [{ id: 't', fromStep: 'step_init', toStep: 'step_init', condition: 'Used' }],
    });
    await app.eval(`document.querySelector('button[aria-label="Delete Used"]').focus()`);
    await enter();
    await app.until('the question', `document.activeElement.closest('[role="alertdialog"]') !== null`);
    await app.press('Tab');
    await enter();
    await app.until('the question closed', `!document.querySelector('[role="alertdialog"]')`);
    await Bun.sleep(300);
    expect(await app.eval<boolean>(`document.activeElement.matches('[data-declare-add]')`)).toBe(true);
    await enter();
    expect((await openDocument<Program>(app)).variables.local.map(({ name }) => name)).toContain('Spare');
  });
});
