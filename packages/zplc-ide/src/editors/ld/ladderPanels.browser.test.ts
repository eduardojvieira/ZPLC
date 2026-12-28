import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { translatorFor } from '../../i18n';
import { browserApp, closeBrowserApp, openDocument, type BrowserApp } from '../../test/browser';

// The ladder with the variables above it and the properties of an element beside it (R4-01, R4-04, R4-05): what neither shows alone.
setDefaultTimeout(180_000);
let app: BrowserApp;
beforeAll(async () => {
  app = await browserApp();
});
afterAll(closeBrowserApp);
const t = translatorFor('en').t;

const project = (path: string) => readFileSync(join(import.meta.dir, '..', '..', '..', 'projects', path), 'utf8');
const STOP = project('ld_nc_stop/src/NcStop.ld.json');
const BLINKY = project('blinky/src/main.ld.json');
const CROSSED = readFileSync(
  join(import.meta.dir, '..', '..', '..', '..', '..', 'conformance', 'lng', 'lng-021-ld-nested-parallel-branches.ld.json'),
  'utf8',
);
const FIRST = (JSON.parse(CROSSED) as Ladder).rungs[0]!.grid.flat().find((cell) => cell.element !== null)!.element!.id;

interface Ladder {
  variables: { local: Array<{ name: string; type: string }>; outputs: Array<{ name: string; address?: string }> };
  rungs: Array<{ grid: Array<Array<{ element: { id: string; type: string; variable?: string } | null }>> }>;
}
const ladder = () => openDocument<Ladder>(app);
const elements = async () => (await ladder()).rungs.flatMap((rung) => rung.grid.flat().flatMap((cell) => cell.element ?? []));
const variableOf = async (id: string) => (await elements()).find((element) => element.id === id)?.variable;

/** Opens the program with the lower panel and the table of variables open, as they are for a person who is declaring. */
async function open(content: string, width = 1366): Promise<void> {
  await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
  await app.open({ name: 'main.ld.json', language: 'LD', content });
  await app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false }))`);
  await app.click('[data-declare-view="variables"]');
}
const pick = async (id: string) => {
  await app.click(`[data-ld-element-id="${id}"]`);
  await app.until('the properties', `document.querySelector('[data-ld-properties]') !== null`);
};
const PROPERTY = `[data-ld-properties] input[aria-label="${t('a11y.ld.variable')}"]`;
/** Clicks a field and puts the text over what it holds, in one go: keys more than a second apart would be more than one undo step. */
const writeOver = async (selector: string, text: string) => {
  await app.click(selector);
  await app.pressMod('Ctrl+a');
  await app.cdp.command('Input.insertText', { text });
};

describe('the ladder with its panels open together', () => {
  for (const width of [1366, 1024])
    for (const [name, content, element] of [
      ['a contact', STOP, 'e0_1_1'],
      ['a timer', BLINKY, 'ton_off'],
      // a notice and its button are over this rung
      ['a rung with crossed paths', CROSSED, FIRST],
    ] as const)
      test(`${width}x768, ${name}: the rung, a row of the table and a field of the properties are in view`, async () => {
        await open(content, width);
        await pick(element);
        await Bun.sleep(400);
        const seen = await app.eval<Record<string, boolean>>(
          `(() => { const whole = (el) => { const r = el.getBoundingClientRect(); return [r.top + 2, r.bottom - 2].every((y) => { ` +
            `const hit = document.elementFromPoint(r.left + r.width / 2, y); ` +
            `return hit !== null && (el === hit || el.contains(hit)); }); }; ` +
            `return { element: whole(document.querySelector('[data-ld-element-id="${element}"]')), ` +
            `row: whole(document.querySelector('[data-variable-table] td input')), ` +
            `add: whole(document.querySelector('[data-declare-add]')), ` +
            `property: whole(document.querySelector('[data-ld-properties] input')) }; })()`,
        );
        expect(seen).toEqual({ element: true, row: true, add: true, property: true });
      });

  test('the button of the notice over a rung is reached with the panels open, and one press puts the paths in order', async () => {
    await open(CROSSED, 1024);
    await pick(FIRST);
    expect(await app.eval<string>(`document.querySelector('[data-ld-rung-faults]').getAttribute('data-ld-rung-faults')`)).toBe('crossed');
    await app.click('[data-ld-rung-faults] button');
    await app.until('the notice gone', `document.querySelector('[data-ld-rung-faults]') === null`);
    await app.pressMod('Ctrl+z');
    await app.until('the notice back', `document.querySelector('[data-ld-rung-faults]') !== null`);
    expect(await ladder()).toEqual(JSON.parse(CROSSED));
  });

  test('F2 on an element whose properties are open declares a new name: the table, the properties and the diagram show it', async () => {
    await open(STOP);
    await pick('e0_1_1');
    await app.eval(`document.querySelector('.zplc-visual-editor[role="region"]').focus()`);
    await app.press('F2');
    await app.until('the list', `document.activeElement?.getAttribute('role') === 'combobox'`);
    await app.type('Guard');
    await app.axNode('option', 'Declare Guard as BOOL');
    await app.press('Enter');
    await app.until('the new row', `document.querySelector('[data-variable-table] [aria-label="Name of Guard"]') !== null`);
    expect(await variableOf('e0_1_1')).toBe('Guard');
    expect((await ladder()).variables.local).toEqual([{ name: 'Guard', type: 'BOOL' }]);
    expect(await app.eval<string>(`document.querySelector('${PROPERTY}')?.value ?? 'closed'`)).toBe('Guard');
    // one step: the name and its declaration go together
    await app.pressMod('Ctrl+z');
    expect(await variableOf('e0_1_1')).toBe('StopButton');
    expect((await ladder()).variables.local).toEqual([]);
  });

  // the list opened empty, and Enter bound the contact to the first name declared
  test('F2 and Enter leave a contact as it was, and so does Enter in the box that was emptied', async () => {
    const model = JSON.parse(STOP) as Ladder;
    model.variables.local = [{ name: 'Alpha', type: 'BOOL' }];
    await open(JSON.stringify(model));
    await pick('e0_1_1');
    const before = await app.fileContent();
    for (const keys of [['Enter'], ['Backspace', 'Enter', 'Escape']]) {
      await app.eval(`document.querySelector('.zplc-visual-editor[role="region"]').focus()`);
      await app.press('F2');
      await app.until('the list', `document.activeElement?.getAttribute('role') === 'combobox'`);
      expect((await app.axNode('combobox', t('ld.contactReads'))).value).toBe('StopButton');
      for (const key of keys) await app.press(key);
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      expect(await app.fileContent()).toBe(before);
    }
  });

  test('a contact inserted with C and an undeclared name is declared and bound', async () => {
    await open(STOP);
    await pick('e0_1_1');
    await app.eval(`document.querySelector('.zplc-visual-editor[role="region"]').focus()`);
    await app.press('ArrowRight');
    await app.press('c');
    await app.axNode('combobox', t('ld.contactReads'));
    await app.type('Ready');
    await app.axNode('option', 'Declare Ready as BOOL');
    await app.press('Enter');
    await app.until('the new row', `document.querySelector('[data-variable-table] [aria-label="Name of Ready"]') !== null`);
    expect((await elements()).filter((element) => element.variable === 'Ready').map(({ type }) => type)).toEqual(['contact_no']);
  });

  test('Ctrl+Z takes back the last change wherever it was made and wherever the focus is: the table, then the properties', async () => {
    await open(STOP);
    await pick('e0_1_1');
    await writeOver(PROPERTY, 'Guard');
    await writeOver('[data-declare-field="outputs:0:address"]', '%QX1.0');
    await app.press('Tab');
    const address = async () => (await ladder()).variables.outputs[0]!.address;
    const original = (JSON.parse(STOP) as Ladder).variables.outputs[0]!.address;
    expect([await variableOf('e0_1_1'), await address()]).toEqual(['Guard', '%QX1.0']);
    // from the field of the properties, whose own typing is older than the change of the table
    await app.click(PROPERTY);
    await app.pressMod('Ctrl+z');
    expect([await variableOf('e0_1_1'), await address()]).toEqual(['Guard', original]);
    await app.pressMod('Ctrl+z');
    expect([await variableOf('e0_1_1'), await address()]).toEqual(['StopButton', original]);
    expect(await app.eval<string>(`document.querySelector('${PROPERTY}').value`)).toBe('StopButton');
    await app.pressMod('Ctrl+Shift+z');
    await app.pressMod('Ctrl+Shift+z');
    expect([await variableOf('e0_1_1'), await address()]).toEqual(['Guard', '%QX1.0']);
  });

  test('an undo that takes the element away closes its properties, and the diagram has the focus', async () => {
    await open(STOP);
    await pick('e0_1_1');
    await app.eval(`document.querySelector('.zplc-visual-editor[role="region"]').focus()`);
    await app.press('ArrowRight');
    await app.press('c');
    await app.axNode('combobox', t('ld.contactReads'));
    await app.press('Escape');
    const before = new Set(
      (JSON.parse(STOP) as Ladder).rungs.flatMap((rung) => rung.grid.flat().flatMap((cell) => cell.element?.id ?? [])),
    );
    const added = (await elements()).find(({ id }) => !before.has(id))!.id;
    await pick(added);
    await app.click(PROPERTY);
    await app.pressMod('Ctrl+z');
    await app.until('the properties closed', `document.querySelector('[data-ld-properties]') === null`);
    expect((await elements()).some(({ id }) => id === added)).toBe(false);
    await app.until('the focus on the diagram', `document.activeElement?.matches('.zplc-visual-editor[role="region"]')`);
  });

  test('the properties suggest the globals of the project after the names of the program', async () => {
    await open(STOP);
    await app.eval(
      `import('/src/store/projectSources.ts').then(({ useProjectSources }) => useProjectSources.setState({ sources: [{ name: ` +
        `'plant.st', path: 'src/plant.st', language: 'ST', content: 'VAR_GLOBAL\\n  Plant_On : BOOL;\\nEND_VAR' }] }))`,
    );
    await pick('e0_1_1');
    const names = await app.eval<string[]>(`[...document.querySelectorAll('#ld-declared-symbols option')].map(({ value }) => value)`);
    expect(names).toContain('StopButton');
    expect(names.at(-1)).toBe('Plant_On');
  });

  test('the typing of one element is not undone into another one', async () => {
    await open(STOP);
    await pick('e0_1_1');
    await writeOver(PROPERTY, 'Guard');
    await pick('e0_0_1');
    await app.click(PROPERTY);
    for (let step = 0; step < 12; step++) await app.eval(`document.execCommand('undo')`);
    expect([await variableOf('e0_0_1'), await variableOf('e0_1_1')]).toEqual(['StartButton', 'Guard']);
    expect(await app.eval<string>(`document.querySelector('${PROPERTY}').value`)).toBe('StartButton');
  });
});
