import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { translatorFor } from '../../i18n';
import { browserApp, closeBrowserApp, type BrowserApp } from '../../test/browser';

// VF-007: the ladder editor in headless Chromium (src/test/browser.ts), with real key and pointer events.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);
const t = translatorFor('en').t;

const BLINKY = readFileSync(join(import.meta.dir, '..', '..', '..', 'projects', 'blinky', 'src', 'main.ld.json'), 'utf8');

async function openBlinky(app: BrowserApp): Promise<void> {
  await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
}

/** Clicks the empty cell (`row`, `col`) of a rung with a real pointer: the cell is 80 px wide and 60 px high. */
async function clickCell(app: BrowserApp, rung: string, row: number, col: number): Promise<void> {
  const box = await app.eval<{ x: number; y: number }>(
    `(() => { const e = document.querySelector('[data-ld-rung-id="${rung}"] [data-ld-cell="0,0"]'); const r = e.getBoundingClientRect(); ` +
      `return { x: r.x + ${col} * 80 + 40, y: r.y + ${row} * 60 + 30 }; })()`,
  );
  await app.clickAt(box.x, box.y);
}

const rungsOf = (app: BrowserApp): Promise<Array<{ id: string; comment: string; elements: string[] }>> =>
  app.eval(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
      `JSON.parse(s.loadedFiles.get(s.activeFileId).content).rungs.map((r) => ({ id: r.id, comment: r.comment ?? '', elements: ` +
      `r.grid.flat().filter((c) => c.element).map((c) => c.element.type + '/' + (c.element.variable ?? '')) })); })`,
  );
const waitCursor = (app: BrowserApp, at: string) =>
  app.until('the cursor on ' + at, `document.querySelector('[data-ld-cursor-at]')?.getAttribute('data-ld-cursor-at') === '${at}'`);
const SELECT = (kind: 'contact_nc' | 'contact_no' | 'coil_set', name: string) => `Select ${t(`ld.kind.${kind}` as const)} ${name}`;

describe('Ladder editor in a browser (VF-007, LNG-012)', () => {
  test('clicking an empty cell puts the cursor there and keeps the focus on the editor, not on the rung comment', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_2', 0, 3);
    await app.until(
      'the cursor on the clicked cell',
      `document.querySelector('[data-ld-cursor-at]')?.getAttribute('data-ld-cursor-at') === 'rung_2:0,3'`,
    );
    expect(await app.axAbsent('textbox', t('a11y.ld.comment'))).toBe(true);
    const focused = await app.focused();
    expect(focused?.role).toBe('region');
    expect(focused?.name).toBe(t('ld.ladderDiagramEditor'));
  });

  test('Shift+F2 opens the comment of the rung of the cursor with the focus in it, and Enter saves it into the file', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_2', 0, 3);
    await app.until(
      'the cursor on the clicked cell',
      `document.querySelector('[data-ld-cursor-at]')?.getAttribute('data-ld-cursor-at') === 'rung_2:0,3'`,
    );
    await app.press('Shift+F2');
    const box = await app.axNode('textbox', t('a11y.ld.comment'));
    expect(box.value).toContain('ON phase');
    await app.until(
      'the focus in the comment',
      `document.activeElement?.getAttribute('aria-label') === ${JSON.stringify(t('a11y.ld.comment'))}`,
    );
    await app.type(' (checked)');
    await app.press('Enter');
    await app.until(
      'the comment in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).rungs[1].comment.endsWith('(checked)'); })`,
    );
    expect(await app.axAbsent('textbox', t('a11y.ld.comment'))).toBe(true);
  });

  test(
    'is a named region with the toolbox, one rung per rung of the file and a named button for each element and rung ' + 'command',
    async () => {
      const app = await browserApp();
      await openBlinky(app);
      await app.axNode('region', t('ld.ladderDiagramEditor'));
      await app.axNode('button', t('editors.insert', { name: 'NO contact' }));
      await app.axNode('button', t('editors.insert', { name: 'TON' }));
      await app.axNode('button', t('ld.addRung'));
      for (const number of [1, 2, 3, 4]) await app.axNode('button', t('ld.breakpointOnRung', { number }));
      await app.axNode('button', SELECT('contact_nc', 'LED_Output'));
      await app.axNode('button', SELECT('coil_set', 'LED_Output'));
      expect(await rungsOf(app)).toHaveLength(4);
    },
  );

  test('the c key inserts a contact at the cursor, asks for its variable in a named list, and Enter binds the chosen one', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_1', 0, 3);
    await waitCursor(app, 'rung_1:0,3');
    await app.press('c');
    const box = await app.axNode('combobox', t('ld.contactReads'));
    expect(box.focused).toBe(true);
    await app.axNode('listbox', new RegExp(`^${t('ld.contactReads')}`));
    await app.type('OnTimer');
    await app.axNode('option', /^OnTimer\.Q/);
    await app.press('Enter');
    await app.axNode('button', SELECT('contact_no', 'OnTimer.Q'));
    expect((await rungsOf(app))[0]!.elements).toContain('contact_no/OnTimer.Q');
    expect(await app.liveText()).toContain(t('ld.bound', { name: `${t('ld.kind.contact_no')} OnTimer.Q` }));
  });

  test('Escape leaves the question without inserting a binding and keeps the cursor', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_1', 0, 3);
    await waitCursor(app, 'rung_1:0,3');
    await app.press('c');
    await app.axNode('combobox', t('ld.contactReads'));
    await app.press('Escape');
    await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
    expect(await app.axAbsent('combobox', t('ld.contactReads'))).toBe(true);
    await waitCursor(app, 'rung_1:0,3');
  });

  test('Ctrl+Enter adds a rung after the one of the cursor, announces it, and the file holds it', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_2', 0, 3);
    await waitCursor(app, 'rung_2:0,3');
    await app.press('Ctrl+Enter');
    await app.until('five rungs', `document.querySelectorAll('[data-ld-rung-id]').length === 5`);
    expect(await app.liveText()).toContain(t('ld.rungAdded', { rung: 3 }));
    const rungs = await rungsOf(app);
    expect(rungs).toHaveLength(5);
    expect(rungs[2]!.elements).toEqual([]);
    await app.axNode('button', t('ld.breakpointOnRung', { number: 5 }));
  });

  test('Delete removes the element under the cursor and says so', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.click(`[data-ld-element-id="nc_led_off"]`);
    await waitCursor(app, 'rung_1:0,0');
    await app.press('Delete');
    await app.until('the element gone', `!document.querySelector('[data-ld-element-id="nc_led_off"]')`);
    expect((await rungsOf(app))[0]!.elements).toEqual(['function_block/']);
    expect(await app.liveText()).toContain(t('ld.elementDeleted', { name: `${t('ld.kind.contact_nc')} LED_Output` }));
  });

  test('a toolbox button inserts its element at the cursor', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_1', 0, 3);
    await waitCursor(app, 'rung_1:0,3');
    await app.click(`button[aria-label="${t('editors.insert', { name: 'Set coil' })}"]`);
    await app.until('the coil in the file', `document.querySelectorAll('[data-ld-rung-id="rung_1"] [data-ld-element-id]').length === 3`);
    expect((await rungsOf(app))[0]!.elements).toContain('coil_set/');
  });

  test(
    'LNG-028 LNG-012 the Functions group is inserted from the palette by keyboard: GT and ADD are bound from the declared ' +
      'symbols and a typed literal, and the saved file holds both boxes',
    async () => {
      const app = await browserApp();
      const file = JSON.parse(BLINKY);
      file.variables.local.push({ name: 'Level', type: 'INT' }, { name: 'Sum', type: 'INT' });
      await app.open({ name: 'main.ld.json', language: 'LD', content: JSON.stringify(file) });
      const functions = (): Promise<unknown[]> =>
        app.eval(
          `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
            `JSON.parse(s.loadedFiles.get(s.activeFileId).content).rungs[0].grid.flat().filter((c) => c.element?.type === 'function')` +
            `.map((c) => { const { id, ...rest } = c.element; return rest; }); })`,
        );
      // the group is in the toolbox, with a button for the function
      await app.axNode('button', t('editors.insert', { name: 'GT' }));
      await clickCell(app, 'rung_1', 0, 3);
      await waitCursor(app, 'rung_1:0,3');
      await app.press('i');
      await app.axNode('combobox', t('editors.ld.insertElement'));
      await app.type('GT');
      await app.axNode('option', /^GT/);
      await app.press('Enter');
      await app.axNode('combobox', t('ld.bindOperand', { pin: 'IN1', name: 'GT' }));
      await app.type('Level');
      await app.axNode('option', /^Level/);
      await app.press('Enter');
      await app.axNode('combobox', t('ld.bindOperand', { pin: 'IN2', name: 'GT' }));
      await app.type('100');
      await app.press('Enter');
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      await clickCell(app, 'rung_1', 0, 4);
      await waitCursor(app, 'rung_1:0,4');
      await app.press('i');
      await app.axNode('combobox', t('editors.ld.insertElement'));
      await app.type('ADD');
      await app.axNode('option', /^ADD/);
      await app.press('Enter');
      for (const [pin, value] of [
        ['IN1', 'Level'],
        ['IN2', '3'],
      ]) {
        await app.axNode('combobox', t('ld.bindOperand', { pin, name: 'ADD' }));
        await app.type(value);
        await app.press('Enter');
      }
      await app.axNode('combobox', t('ld.bindResult', { name: 'ADD' }));
      await app.type('Sum');
      await app.axNode('option', /^Sum/);
      await app.press('Enter');
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      expect(await functions()).toEqual([
        { type: 'function', functionName: 'GT', operands: ['Level', '100'], row: 0, col: 3 },
        { type: 'function', functionName: 'ADD', operands: ['Level', '3'], output: 'Sum', row: 0, col: 4 },
      ]);
      // selecting a box opens its operands and its output, each in a named field
      await app.click(`[data-ld-function="ADD"] [data-ld-element-id]`);
      expect((await app.axNode('combobox', t('ld.functionOperand', { pin: 'IN2' }))).value).toBe('3');
      expect((await app.axNode('combobox', t('ld.functionOutput'))).value).toBe('Sum');
      // the boxes are selectable and deletable like any other element
      await app.axNode('button', 'ADD(Level, 3) -> Sum');
      await app.press('Delete');
      await app.until('the ADD box gone', `document.querySelectorAll('[data-ld-function]').length === 1`);
      expect(await functions()).toHaveLength(1);
    },
  );

  test('F1 lists the commands in a named, searchable list and Enter runs the chosen one', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_2', 0, 3);
    await waitCursor(app, 'rung_2:0,3');
    await app.press('F1');
    const box = await app.axNode('combobox', t('editors.ld.commands'));
    expect(box.focused).toBe(true);
    await app.type('add a rung');
    await app.axNode('option', /^Add a rung after the rung of the cursor/);
    await app.press('Enter');
    await app.until('five rungs', `document.querySelectorAll('[data-ld-rung-id]').length === 5`);
    expect(await app.axAbsent('combobox', t('editors.ld.commands'))).toBe(true);
  });

  test('a breakpoint button of a rung is a toggle button that reports its state', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const name = t('ld.breakpointOnRung', { number: 1 });
    expect((await app.axNode('button', name)).properties.pressed).toBe('false');
    await app.click(`button[aria-label="${name}"]`);
    await app.until(
      'the button pressed',
      `document.querySelector('button[aria-label="${name}"]')?.getAttribute('aria-pressed') === 'true'`,
    );
    expect((await app.axNode('button', name)).properties.pressed).toBe('true');
  });

  test('in Spanish the region, the toolbox and the commands carry Spanish names', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY }, 'es');
    const es = translatorFor('es').t;
    await app.axNode('region', es('ld.ladderDiagramEditor'));
    await app.axNode('button', es('ld.addRung'));
    await app.axNode('button', es('ld.breakpointOnRung', { number: 1 }));
    expect(es('ld.ladderDiagramEditor')).not.toBe(t('ld.ladderDiagramEditor'));
  });
});

const published = (app: BrowserApp) =>
  app.eval<{ file: string; element: string; names: string[] } | null>(
    `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element)`,
  );
const closeDocument = (app: BrowserApp) =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ activeFileId: null, openTabs: [] }))`);

describe('the Ladder editor publishes its selection (SHL-009)', () => {
  test('SHL-009 the Ladder editor publishes its selected element and clears it on unmount', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.click(`[aria-label="${SELECT('contact_nc', 'LED_Output')}"]`);
    await app.until(
      'the element in the selection store',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element !== null)`,
    );
    const element = await published(app);
    expect(element?.file).toBe('src/main.ld.json');
    expect(element?.element).toMatch(/^rung:rung_\d+\/element:/);
    expect(element?.names).toContain('LED_Output');
    await closeDocument(app);
    await app.until(
      'the selection cleared',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element === null)`,
    );
  });
});

/** Gives the editor the width it has in a layout: 1024 alone at 1366, 684 alone at 1024, 509 beside the plant at 1366. */
async function editorWidth(app: BrowserApp, width: number, height = 400): Promise<void> {
  await app.eval(
    `(async () => { const region = document.querySelector('.zplc-visual-editor'); region.style.flex = 'none'; ` +
      `region.style.width = '${width}px'; region.style.height = '${height}px'; ` +
      `await new Promise((r) => setTimeout(r, 300)); return true; })()`,
  );
}

describe('the Ladder editor in the room it has (R4-03 to R4-06)', () => {
  test('one click on an element shows its properties, and the element stays on the screen beside them', async () => {
    const app = await browserApp();
    for (const width of [1024, 684, 509]) {
      await openBlinky(app);
      await editorWidth(app, width);
      await app.click('[data-ld-element-id="off_done"]');
      await app.axNode('combobox', t('a11y.ld.variable'));
      await Bun.sleep(300);
      const seen = await app.eval<{ element: boolean; diagram: number }>(
        `(() => { const el = document.querySelector('[data-ld-element-id="off_done"]'); const r = el.getBoundingClientRect(); ` +
          `const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); let box = el.parentElement; ` +
          `while (!/auto|scroll/.test(getComputedStyle(box).overflowY) || !box.querySelector('[data-ld-rung-id="rung_1"]')) ` +
          `box = box.parentElement; ` +
          `return { element: el.contains(hit), diagram: Math.round(box.getBoundingClientRect().height) }; })()`,
      );
      expect({ width, element: seen.element, roomForARung: seen.diagram >= 120 }).toEqual({ width, element: true, roomForARung: true });
    }
  });

  test('a preset typed in the properties is in the file at once, and the undo of the editor takes it back', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const before = await app.fileContent();
    await app.click('[data-ld-element-id="ton_off"]');
    const label = t('ld.fbInputPin', { pin: 'PT', type: 'TIME' });
    await app.axNode('combobox', label);
    await app.eval(
      `(() => { const el = document.querySelector('input[aria-label=${JSON.stringify(label)}]'); el.focus(); ` +
        `el.select(); return true; })()`,
    );
    await app.type('T#700ms');
    expect(await app.fileContent()).toContain('"T#700ms"');
    await app.press('Enter');
    await app.until('the properties to close', `!document.querySelector('[data-ld-properties]')`);
    await app.pressMod('Ctrl+z');
    await app.until('the preset of before', `!document.querySelector('.zplc-visual-editor').textContent.includes('700')`);
    expect(JSON.parse(await app.fileContent())).toEqual(JSON.parse(before));
  });

  test('beside the plant the coil of every rung is in view, and Fit to view draws a rung whole at any width', async () => {
    const app = await browserApp();
    const outside = () =>
      app.eval<string[]>(
        `[...document.querySelectorAll('[data-ld-rung-id]')].filter((rung) => { const view = ` +
          `rung.querySelector('.overflow-x-auto').getBoundingClientRect(); return [...rung.querySelectorAll('[data-ld-element-id]')]` +
          `.some((el) => el.getBoundingClientRect().right > view.right + 0.5); }).map((rung) => rung.getAttribute('data-ld-rung-id'))`,
      );
    for (const lesson of ['plant_change_scene_ladder/src/MergeLines', 'plant_manual_auto_ladder/src/ManualAuto']) {
      const content = readFileSync(join(import.meta.dir, '..', '..', '..', 'projects', `${lesson}.ld.json`), 'utf8');
      await app.open({ name: 'main.ld.json', language: 'LD', content });
      await editorWidth(app, 496); // 509, less the scroll bar and a margin
      expect({ lesson, outside: await outside() }).toEqual({ lesson, outside: [] });
      // the toolbox that is asked for takes room, and the coils stay in view
      const toggleToolbox = () =>
        app.eval(
          `[...document.querySelectorAll('.zplc-visual-editor button[aria-expanded]')].find((b) => b.textContent === ` +
            `${JSON.stringify(t('editors.ld.toolbox'))}).click()`,
        );
      await toggleToolbox();
      await app.until('the toolbox', `document.querySelector('[data-ld-group]')?.getBoundingClientRect().width > 0`);
      await Bun.sleep(300);
      expect({ lesson, toolbox: await outside() }).toEqual({ lesson, toolbox: [] });
      await toggleToolbox();
    }
    await editorWidth(app, 380);
    expect(await outside()).not.toEqual([]);
    await app.eval(
      `[...document.querySelectorAll('.zplc-visual-editor button')].find((b) => b.textContent === ` +
        `${JSON.stringify(t('editor.fit.button'))}).click()`,
    );
    await Bun.sleep(300);
    expect(await outside()).toEqual([]);
  });

  test('Add parallel branch goes around the selected contact, and with nothing selected it says on the screen what to do', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const add = async (rung: string) =>
      app.eval(
        `document.querySelector('[data-ld-rung-id="${rung}"] button[aria-label=${JSON.stringify(t('ld.addParallelBranch'))}]').click()`,
      );
    await add('rung_3');
    expect(await app.eval<string>(`document.querySelector('[data-editor-refused]')?.textContent ?? ''`)).toContain(
      t('ld.refuse.branchWhere'),
    );
    await app.click('[data-ld-element-id="off_done"]');
    await add('rung_3');
    await app.until('the branch', `document.querySelector('[data-ld-rung-id="rung_3"] .branch-connector') !== null`);
    const rung = (JSON.parse(await app.fileContent()) as { rungs: Array<{ branches: unknown[] }> }).rungs[2]!;
    expect(rung.branches).toMatchObject([{ startCol: 0, endCol: 0, rows: [0, 1] }]);
    await waitCursor(app, 'rung_3:1,0');
    expect(await app.eval(`document.querySelector('[data-editor-refused]')`)).toBeNull();
  });
});

describe('the keyboard keeps working and sees what it reaches (SU-19, SU-20)', () => {
  test('undo that removes the focused element leaves the keyboard with the editor', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await clickCell(app, 'rung_1', 0, 3);
    await waitCursor(app, 'rung_1:0,3');
    await app.press('c');
    await app.axNode('combobox', t('ld.contactReads'));
    await app.type('OnTimer');
    await app.press('Enter');
    await app.until('the contact to hold the focus', `document.activeElement?.closest('[data-ld-element-id]') !== null`);
    await app.pressMod('Ctrl+z');
    await app.pressMod('Ctrl+z');
    await app.until('the contact gone', `document.querySelectorAll('[data-ld-rung-id="rung_1"] [data-ld-element-id]').length === 2`);
    await app.until('the focus in the editor', `document.querySelector('.zplc-visual-editor').contains(document.activeElement)`);
    const cursor = `document.querySelector('.zplc-visual-editor').getAttribute('data-ld-cursor-at')`;
    const at = await app.eval<string | null>(cursor);
    await app.press('ArrowLeft');
    await app.until('the key to move the cursor', `${cursor} !== ${JSON.stringify(at)}`);
  });

  test('a button of a rung that holds the focus is seen', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.eval(`document.querySelector('[data-ld-rung-id] button[aria-label="${t('ld.deleteRung')}"]').focus()`);
    await app.until(
      'the button to be opaque',
      `document.activeElement.getAttribute('aria-label') === '${t('ld.deleteRung')}' && ` +
        `getComputedStyle(document.activeElement.parentElement).opacity === '1'`,
    );
  });
});

describe('two rungs that use the same element ids (R4-03)', () => {
  const STARTER = readFileSync(join(import.meta.dir, '../../../projects/ld_edges_starter/src/BoxEdges.ld.json'), 'utf8');
  const open = (app: BrowserApp) => app.open({ name: 'main.ld.json', language: 'LD', content: STARTER });
  const cell = (rung: string, at: string) =>
    `document.querySelector('[data-ld-rung-id="${rung}"] [data-ld-cell="${at}"] [data-ld-element-id]')`;

  test('a drag moves the element that was taken, and the first rung keeps its own', async () => {
    const app = await browserApp();
    await open(app);
    await app.until('the ladder', `${cell('rung_2', '0,0')} !== null`);
    await app.eval(
      `(async () => { const data = new DataTransfer(); const send = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, ` +
        `cancelable: true, dataTransfer: data })); const wait = () => new Promise((r) => setTimeout(r, 50)); ` +
        `send(${cell('rung_2', '0,0')}, 'dragstart'); await wait(); ` +
        `const zone = () => document.querySelector('[data-ld-rung-id="rung_2"] [data-ld-drop-zone="0,3"]'); ` +
        `send(zone(), 'dragover'); await wait(); send(zone(), 'drop'); await wait(); return true; })()`,
    );
    await app.until('the contact in its new cell', `${cell('rung_2', '0,3')} !== null`);
    expect((await rungsOf(app)).map((rung) => rung.elements)).toEqual([
      ['contact_no/BoxSensor', 'coil/BoxArrived'],
      ['contact_no/BoxSensor', 'coil/BoxLeft'],
    ]);
  });

  test('the properties and F2 are of the element of the second rung, and undo takes back one field at a time', async () => {
    const app = await browserApp();
    await open(app);
    await app.until('the ladder', `${cell('rung_2', '0,0')} !== null`);
    await app.click('[data-ld-rung-id="rung_2"] [data-ld-cell="0,0"] [data-ld-element-id]');
    await app.axNode('combobox', t('a11y.ld.variable'));
    const typeIn = (tag: string, name: string, text: string) =>
      app
        .eval(
          `(() => { const el = document.querySelector('${tag}[aria-label=${JSON.stringify(name)}]'); ` +
            `el.focus(); el.select(); return true; })()`,
        )
        .then(() => app.type(text));
    await typeIn('input', t('a11y.ld.variable'), 'Other');
    await typeIn('textarea', t('ld.comment'), 'seen');
    const first = async () =>
      JSON.parse(await app.fileContent()).rungs.map((r: { grid: unknown[][] }) => (r.grid[0]![0] as never)['element']);
    expect(await first()).toMatchObject([{ variable: 'BoxSensor' }, { variable: 'Other', comment: 'seen' }]);
    await app.eval(`document.querySelector('.zplc-visual-editor').focus()`);
    await app.pressMod('Ctrl+z');
    await app.until('the comment gone', `document.querySelector('textarea[aria-label=${JSON.stringify(t('ld.comment'))}]')?.value === ''`);
    expect(await first()).toMatchObject([{ variable: 'BoxSensor' }, { variable: 'Other' }]);
    expect((await first())[1].comment).toBeUndefined();
  });

  test('the panel is of the rung it was opened for: the same id in the next rung does not take it', async () => {
    const app = await browserApp();
    await open(app);
    await app.until('the ladder', `${cell('rung_1', '0,0')} !== null`);
    await app.click('[data-ld-rung-id="rung_1"] [data-ld-cell="0,0"] [data-ld-element-id]');
    const panel = `document.querySelector('input[aria-label=${JSON.stringify(t('a11y.ld.variable'))}]')`;
    await app.until('the panel', `${panel} !== null`);
    await app.eval(`document.querySelector('.zplc-visual-editor').focus()`);
    await app.press('ArrowDown');
    await waitCursor(app, 'rung_2:0,0');
    // a command on the element of the cursor selects it, and a selection made with a key does not open the panel
    await app.press('Ctrl+ArrowRight');
    await app.until('the element moved', `${cell('rung_2', '0,1')} !== null`);
    await app.until('the panel closed', `${panel} === null`);
  });

  test('F2 asks for the element of the cursor: a coil of the second rung, not the contact of the first one with its id', async () => {
    const app = await browserApp();
    const model = JSON.parse(STARTER) as { rungs: Array<{ grid: Array<Array<{ element: { id: string } | null }>> }> };
    const [contact, coil] = model.rungs[1]!.grid[0]!.flatMap(({ element }) => (element ? [element] : []));
    [contact!.id, coil!.id] = ['another', contact!.id];
    await app.open({ name: 'main.ld.json', language: 'LD', content: JSON.stringify(model) });
    await app.until('the ladder', `${cell('rung_2', '0,7')} !== null`);
    await app.eval(`document.querySelector('.zplc-visual-editor').focus()`);
    await app.press('ArrowDown');
    await app.press('End');
    await waitCursor(app, 'rung_2:0,7');
    await app.press('F2');
    await app.axNode('combobox', t('ld.coilWrites'));
  });
});

describe('the Ladder editor header in a narrow editor (UXV-004)', () => {
  test('Fit to view and Add rung stay whole inside the editor when the editor is narrower than its header', async () => {
    const app = await browserApp();
    for (const locale of ['en', 'es'] as const) {
      await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY }, locale);
      const fit = translatorFor(locale).t('editor.fit.button');
      const out = await app.eval<string[]>(
        `(async () => { const region = document.querySelector('[data-ld-cursor-at], [aria-keyshortcuts="F1"][role="region"]'); ` +
          `region.style.flex = 'none'; region.style.width = '400px'; await new Promise((r) => requestAnimationFrame(() => ` +
          `requestAnimationFrame(r))); const fit = [...region.querySelectorAll('button')].find((b) => b.textContent.trim() === ` +
          `${JSON.stringify(fit)}); const area = fit.parentElement.closest('.overflow-hidden'); ` +
          `const edge = area.getBoundingClientRect(); ` +
          `return [...fit.parentElement.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return ` +
          `r.right > edge.right + 0.5 || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.textContent.trim()); })()`,
      );
      expect({ locale, out }).toEqual({ locale, out: [] });
    }
  });
});
