import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { translatorFor } from '../../i18n';
import { browserApp, closeBrowserApp, handleCentre, openDocument, type BrowserApp } from '../../test/browser';

// VF-007: the function block diagram editor (React Flow) in headless Chromium, with real key and pointer events.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);
const t = translatorFor('en').t;

const BLINKY = readFileSync(join(import.meta.dir, '..', '..', '..', 'projects', 'blinky_fbd', 'src', 'main.fbd.json'), 'utf8');
interface Diagram {
  blocks: Array<{ id: string; type: string; variableName?: string; position: { x: number; y: number } }>;
  connections: Array<{ from: { block: string; port: string }; to: { block: string; port: string } }>;
}

const openBlinky = (app: BrowserApp, locale: 'en' | 'es' = 'en') =>
  app.open({ name: 'main.fbd.json', language: 'FBD', content: BLINKY }, locale);
const select = async (app: BrowserApp, id: string) => {
  // `click` waits until the block has stopped moving: measured the moment the node exists, its centre is where the workbench
  // layout and React Flow's first measurement have not yet put it, and on a slow runner (macOS) the click landed beside it.
  await app.click(`.react-flow__node[data-id="${id}"]`);
  await app.until(`${id} selected`, `document.querySelector('.react-flow__node[data-id="${id}"]')?.classList.contains('selected')`);
};
const selected = (app: BrowserApp): Promise<string[]> =>
  app.eval(`[...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.getAttribute('data-id'))`);
const label = (kind: string, name: string) => t('a11y.fbd.node', { kind, name });

describe('Function block diagram editor in a browser (VF-007, LNG-012)', () => {
  test('is a named region and every block of the file is a named group that a pointer click selects', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.axNode('region', t('editors.fbd.canvas'));
    await app.axNode('toolbar', t('workbench.editor.history'));
    for (const [kind, name] of [
      ['variable', 'LED_Output'],
      ['NOT', 'not_led'],
      ['TON', 'OffTimer'],
      ['TON', 'OnTimer'],
      ['OR', 'or_set_or_hold'],
      ['output', 'LED_Output'],
    ] as const)
      await app.axNode('group', label(kind, name));
    expect(await app.eval<number>('document.querySelectorAll(".react-flow__node").length')).toBe(9);
    await select(app, 'ton_off');
    expect(await selected(app)).toEqual(['ton_off']);
    const focusedBlock = await app.untilFocused('the TON block to hold the focus', (node) => node.name === label('TON', 'OffTimer'));
    expect(focusedBlock.name).toBe(label('TON', 'OffTimer'));
  });

  test('Alt+ArrowRight selects the nearest block to the right, says which, and moves nothing', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const before = (await openDocument<Diagram>(app)).blocks.map((block) => block.position);
    await select(app, 'var_led_read');
    await app.press('Alt+ArrowRight');
    await app.until(
      'the next block selected',
      `document.querySelector('.react-flow__node[data-id="not_led"]')?.classList.contains('selected')`,
    );
    expect(await selected(app)).toEqual(['not_led']);
    expect(await app.liveText()).toContain(t('keyboard.selected', { name: 'NOT' }));
    // the arrow keys of the table are the editor's: React Flow must not also nudge the selected block
    expect((await openDocument<Diagram>(app)).blocks.map((block) => block.position)).toEqual(before);
  });

  // The canvas takes the focus in the handler of a key that moves the cursor (nightly-quality 47592425973): a second key sent the
  // moment the focus leaves a block still reaches the editor, and the focus still ends on the block of the cursor.
  test('two Alt+ArrowRight sent at once move the cursor two blocks and the focus follows it', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'var_led_read');
    await app.eval(
      `(() => { const key = () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ` +
        `code: 'ArrowRight', altKey: true, bubbles: true, cancelable: true })); let sent = false; const next = () => { if (sent) ` +
        `return; sent = true; key(); }; const gap = () => queueMicrotask(next); ` +
        `document.addEventListener('focusout', gap, { capture: true, once: true }); key(); ` +
        `setTimeout(() => { document.removeEventListener('focusout', gap, { capture: true }); next(); }, 50); return true; })()`,
    );
    await app.until(
      'the cursor two blocks on, with the focus',
      `(() => { const on = [...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.getAttribute('data-id')); ` +
        `return on.length === 1 && !['var_led_read', 'not_led'].includes(on[0]) && ` +
        `document.activeElement?.getAttribute('data-id') === on[0]; })()`,
    );
  });

  test('v inserts a variable block next to the selection, asks which variable, and Enter binds the chosen one', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'not_led');
    await app.press('v');
    const box = await app.axNode('combobox', t('fbd.bind.title'));
    expect(box.focused).toBe(true);
    await app.axNode('option', /^LED_Output/);
    await app.type('LED');
    await app.press('Enter');
    await app.until(
      'the block in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).blocks.length === 10; })`,
    );
    const diagram = await openDocument<Diagram>(app);
    expect(diagram.blocks.filter((block) => block.type === 'variable' && block.variableName === 'LED_Output')).toHaveLength(2);
    expect(await app.eval<number>('document.querySelectorAll(".react-flow__node").length')).toBe(10);
  });

  // the list opened empty, and Enter bound the block to the first name declared
  test('F2 and Enter leave a block as it was, and so does Enter in the box that was emptied', async () => {
    const app = await browserApp();
    const model = JSON.parse(BLINKY) as { variables: { local: unknown[] } };
    model.variables.local.unshift({ name: 'Alpha', type: 'BOOL' });
    await app.open({ name: 'main.fbd.json', language: 'FBD', content: JSON.stringify(model) });
    const before = await app.fileContent();
    for (const [id, held] of [
      ['var_led_read', 'LED_Output'],
      ['ton_off', 'OffTimer'],
      ['const_500ms', 'T#500ms'],
    ] as const) {
      await select(app, id);
      await app.press('F2');
      expect((await app.axNode('combobox', /./)).value).toBe(held);
      await app.press('Enter');
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      await app.press('F2');
      await app.axNode('combobox', /./);
      await app.press('Backspace');
      await app.press('Enter');
      expect((await app.axNode('combobox', /./)).value ?? '').toBe('');
      await app.press('Escape');
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      expect(await app.fileContent()).toBe(before);
    }
  });

  test('i opens the block palette, typing filters it, and Enter inserts the chosen block next to the selection', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'and_run');
    await app.press('i');
    expect((await app.axNode('combobox', t('fbd.paletteTitle'))).focused).toBe(true);
    await app.type('NAND');
    await app.axNode('option', /^NAND\b/);
    await app.press('Enter');
    await app.until(
      'the block in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).blocks.some((b) => b.type === 'NAND'); })`,
    );
    expect(await app.liveText()).toContain(t('fbd.inserted', { type: 'NAND', instance: '' }));
  });

  test('c lists the wires the selected block can have and Enter draws the chosen one; Shift+C removes one', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'ton_off');
    await app.press('c');
    await app.axNode('combobox', /^Draw a wire of OffTimer/);
    await app.axNode('option', /^OffTimer\.Q → LED_Output\.IN/);
    await app.press('ArrowDown');
    await app.press('Enter');
    await app.until(
      'the wire in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).connections.length === 12; })`,
    );
    expect(
      (await openDocument<Diagram>(app)).connections.some(
        (wire) => wire.from.block === 'ton_off' && wire.from.port === 'Q' && wire.to.block === 'var_led_read',
      ),
    ).toBe(true);
    await select(app, 'ton_off');
    await app.press('Shift+C');
    await app.axNode('combobox', /^Remove a wire of OffTimer/);
    await app.axNode('option', /^constant\.OUT → OffTimer\.PT/);
    await app.type('constant');
    await app.press('Enter');
    await app.until(
      'the wire gone',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).connections.length === 11; })`,
    );
  });

  test('dragging from an output handle to an input handle with the pointer draws a wire', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'and_run');
    await app.press('i');
    await app.type('NAND');
    await app.press('Enter');
    await app.until('the new block', `document.querySelectorAll('.react-flow__node').length === 10`);
    // a key sent before the palette gives the focus back is lost, and it is sent once
    await app.until('the focus back in the diagram', `Boolean(document.activeElement?.closest('.react-flow'))`);
    await app.press('Ctrl+Alt+0');
    await app.until('the diagram fitted', `document.body.textContent.includes(${JSON.stringify(t('editor.fit.diagram'))})`);
    await Bun.sleep(1_200); // the fit-view animation
    const blocks = await app.eval<string[]>(`[...document.querySelectorAll('.react-flow__node')].map((n) => n.getAttribute('data-id'))`);
    const added = blocks.find(
      (id) =>
        !['var_led_read', 'not_led', 'const_500ms', 'ton_off', 'ton_on', 'not_on_done', 'or_set_or_hold', 'and_run', 'output_led'].includes(
          id,
        ),
    )!;
    await app.drag(await handleCentre(app, 'ton_on', 'Q'), await handleCentre(app, added, 'IN1'));
    await app.until(
      'the wire in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).connections.some((w) => w.from.block === 'ton_on' && w.from.port === 'Q' ` +
        `&& w.to.port === 'IN1' && w.to.block !== 'not_on_done'); })`,
    );
    // the canvas draws the new wire after the file has it
    await app.until('the twelve wires on the canvas', `document.querySelectorAll('.react-flow__edge').length === 12`);
  });

  test('Delete removes the selected block with its wires and the Undo button of the toolbar gives them back', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'not_led');
    await app.press('Delete');
    await app.until('the block gone', `!document.querySelector('.react-flow__node[data-id="not_led"]')`);
    const after = await openDocument<Diagram>(app);
    expect(after.blocks.some((block) => block.id === 'not_led')).toBe(false);
    expect(after.connections.some((wire) => wire.from.block === 'not_led' || wire.to.block === 'not_led')).toBe(false);
    await app.click(`button[aria-label="${t('workbench.editor.undoLabel')}"]`);
    await app.until('the block back', `!!document.querySelector('.react-flow__node[data-id="not_led"]')`);
    const restored = await openDocument<Diagram>(app);
    expect(restored.connections).toHaveLength(11);
  });

  test('Ctrl+Alt+A selects every block and F1 lists the commands in a named list', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'not_led');
    await app.press('Ctrl+Alt+a');
    await app.until('every block selected', `document.querySelectorAll('.react-flow__node.selected').length === 9`);
    await app.press('F1');
    // the title of this list is not in the catalog yet (useCanvasKeyboard.tsx), so the list is found by its role and its focus
    await app.until('the command list focused', `document.activeElement?.getAttribute('role') === 'combobox'`);
    await app.axNode('option', /^Align the selected elements to the leftmost one/);
    await app.press('Escape');
    await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
  });

  test('in Spanish the region and the toolbar carry Spanish names', async () => {
    const app = await browserApp();
    await openBlinky(app, 'es');
    const es = translatorFor('es').t;
    await app.axNode('region', es('editors.fbd.canvas'));
    await app.axNode('toolbar', es('workbench.editor.history'));
    expect(es('editors.fbd.canvas')).not.toBe(t('editors.fbd.canvas'));
  });
});

const published = (app: BrowserApp) =>
  app.eval<{ file: string; element: string; names: string[] } | null>(
    `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element)`,
  );
const closeDocument = (app: BrowserApp) =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ activeFileId: null, openTabs: [] }))`);

describe('the Function block diagram editor publishes its selection (SHL-009)', () => {
  test('SHL-009 the FBD editor publishes its selected element and clears it on unmount', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'ton_off');
    await app.until(
      'the element in the selection store',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element !== null)`,
    );
    const element = await published(app);
    expect(element?.file).toBe('src/main.fbd.json');
    expect(element?.element).toBe('block:ton_off');
    await closeDocument(app);
    await app.until(
      'the selection cleared',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element === null)`,
    );
  });
});

/** The selected blocks that are not whole inside the canvas; null while no block is selected. */
const SELECTED_OUTSIDE =
  `(() => { const c = document.querySelector('.react-flow').getBoundingClientRect(); ` +
  `const nodes = [...document.querySelectorAll('.react-flow__node.selected')]; return nodes.length === 0 ? null : nodes.filter((n) => { ` +
  `const r = n.getBoundingClientRect(); return r.width === 0 || r.left < c.left - 1 || r.top < c.top - 1 || r.right > c.right + 1 || ` +
  `r.bottom > c.bottom + 1; }).length; })()`;
const blocks = (count: number) => `document.querySelectorAll('.react-flow__node').length === ${count}`;
const addTimer = async (app: BrowserApp, total: number) => {
  await app.press('Insert');
  await app.until('the list', `document.activeElement?.tagName === 'INPUT'`);
  await app.type('TOF');
  await app.press('Enter');
  await app.until('the new block', blocks(total));
};

describe('what the diagram shows, and the keyboard after an undo (SU-27, SU-19, WS-04)', () => {
  test('it opens readable, and a block that is added out of the view is brought into it', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.axNode('group', label('TON', 'OffTimer'));
    expect(
      await app.eval<number>(`new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a`),
    ).toBeGreaterThanOrEqual(0.75);
    expect(await app.eval<boolean>(`document.querySelector('.react-flow__minimap') === null`)).toBe(true);
    await select(app, 'ton_off');
    for (let added = 1; added <= 4; added++) {
      await addTimer(app, 9 + added);
      await app.until('the new block whole in the view', `${SELECTED_OUTSIDE} === 0`);
    }
  });

  test('undo that removes the focused block leaves the keyboard with the editor', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'ton_off');
    await addTimer(app, 10);
    await app.until('the block to hold the focus', `document.activeElement?.classList.contains('react-flow__node')`);
    await app.pressMod('Ctrl+z');
    await app.until('the block gone', blocks(9));
    await app.until('the focus in the editor', `document.querySelector('[aria-keyshortcuts="F1"]').contains(document.activeElement)`);
    await app.press('Alt+ArrowLeft');
    await app.until('the key to move the cursor', `document.querySelectorAll('.react-flow__node.selected').length === 1`);
  });

  test('the buttons of the canvas and the wires are named in the language of the interface', async () => {
    const app = await browserApp();
    await openBlinky(app, 'es');
    const es = translatorFor('es').t;
    await app.axNode('button', es('canvas.zoomIn'));
    await app.axNode('button', es('canvas.fitView'));
    await app.axNode('group', /^Cable de .+ a .+/);
    expect((await app.ax()).map((node) => node.name).filter((name) => /^(Zoom|Fit|Edge from)/.test(name))).toEqual([]);
  });
});

describe('the FBD palette in a narrow toolbox (UXV-004)', () => {
  test('the palette keeps its width in the compact density, so every block group name stays inside its header', async () => {
    const app = await browserApp();
    for (const locale of ['en', 'es'] as const) {
      await app.open({ name: 'main.fbd.json', language: 'FBD', content: BLINKY }, locale);
      const out = await app.eval<string[]>(
        `(async () => { document.documentElement.dataset.density = 'compact'; const box = ` +
          `document.querySelector('.zplc-visual-toolbox'); ` +
          `await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); ` +
          `return [...box.querySelectorAll('[data-fbd-group] > button')].filter((b) => { const edge = b.getBoundingClientRect(); ` +
          `return b.scrollWidth > b.clientWidth + 1 || [...b.children].some((c) => c.getBoundingClientRect().right > edge.right ` +
          `+ 0.5); }).map((b) => b.textContent.trim()); })()`,
      );
      expect({ locale, out }).toEqual({ locale, out: [] });
    }
  });
});
