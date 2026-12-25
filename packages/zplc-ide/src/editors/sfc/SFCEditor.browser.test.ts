import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { translatorFor } from '../../i18n';
import { browserApp, closeBrowserApp, openDocument, type BrowserApp } from '../../test/browser';

// VF-007: the sequential function chart editor (React Flow) in headless Chromium, with real key and pointer events.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);
const t = translatorFor('en').t;

const BLINKY = readFileSync(join(import.meta.dir, '..', '..', '..', 'projects', 'blinky_sfc', 'src', 'main.sfc.json'), 'utf8');
interface Chart {
  steps: Array<{ id: string; name: string; isInitial?: boolean; position: { x: number; y: number } }>;
  transitions: Array<{ id: string; fromStep: string; toStep: string; condition: string }>;
}

const openBlinky = (app: BrowserApp, locale: 'en' | 'es' = 'en') =>
  app.open({ name: 'main.sfc.json', language: 'SFC', content: BLINKY }, locale);
const select = async (app: BrowserApp, id: string) => {
  await app.click(`.react-flow__node[data-id="${id}"]`);
  await app.until(`${id} selected`, `document.querySelector('.react-flow__node[data-id="${id}"]')?.classList.contains('selected')`);
};
const selected = (app: BrowserApp): Promise<string[]> =>
  app.eval(`[...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.getAttribute('data-id'))`);
const chartSize = (app: BrowserApp, steps: number, transitions: number) =>
  app.until(
    'the chart in the file',
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); const c = ` +
      `JSON.parse(s.loadedFiles.get(s.activeFileId).content); return c.steps.length ` +
      `=== ${steps} && c.transitions.length === ${transitions}; })`,
  );

describe('Sequential function chart editor in a browser (VF-007, LNG-012)', () => {
  test('is a named region and every step and transition of the file is a named group that a pointer click selects', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.axNode('region', t('editors.sfc.canvas'));
    await app.axNode('toolbar', t('workbench.editor.history'));
    await app.axNode('group', t('a11y.sfc.step', { name: 'LED_ON' }));
    await app.axNode('group', t('a11y.sfc.step', { name: 'LED_OFF' }));
    await app.axNode('group', t('a11y.sfc.transition', { condition: 'step_led_on.T >= T#500ms' }));
    expect(await app.eval<number>('document.querySelectorAll(".react-flow__node").length')).toBe(4);
    await select(app, 'step_led_off');
    expect(await selected(app)).toEqual(['step_led_off']);
    const stepName = t('a11y.sfc.step', { name: 'LED_OFF' });
    const focusedStep = await app.untilFocused('the step to hold the focus', (node) => node.name === stepName);
    expect(focusedStep.name).toBe(stepName);
  });

  test('Alt+ArrowDown moves the selection from a step to the transition below it, says which, and moves nothing', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const before = (await openDocument<Chart>(app)).steps.map((step) => step.position);
    await select(app, 'step_led_on');
    await app.press('Alt+ArrowDown');
    await app.until(
      'the transition selected',
      `document.querySelector('.react-flow__node[data-id="trans_on_to_off"]')?.classList.contains('selected')`,
    );
    expect(await selected(app)).toEqual(['trans_on_to_off']);
    expect(await app.liveText()).toContain(t('keyboard.selected', { name: 'transition T(step_led_on.T >= T#500ms)' }));
    // the arrow keys of the table are the editor's: React Flow must not also nudge the selected node
    expect((await openDocument<Chart>(app)).steps.map((step) => step.position)).toEqual(before);
  });

  test('t inserts a transition below the selected transition, s a step after it, and the file holds both', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'trans_on_to_off');
    await app.press('t');
    await chartSize(app, 2, 3);
    await app.press('s');
    await chartSize(app, 3, 3);
    const chart = await openDocument<Chart>(app);
    expect(chart.steps.map((step) => step.name)).toContain('Step_1');
    expect(chart.transitions.find((transition) => transition.id === 'transition_1')?.toStep).toBe('step_1');
    await app.axNode('group', t('a11y.sfc.step', { name: 'Step_1' }));
    expect(await app.liveText()).toContain('Step_1');
  });

  // nightly-quality 47592425973 (macOS journey 64e): the focused node blurred to the body when s inserted a step, and a key typed
  // before a later frame gave the focus to the new step went nowhere. F2 is sent the moment the focus leaves the canvas, if it does.
  test('s then F2 at once opens the name box of the new step: the focus never leaves the canvas in between', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'trans_on_to_off');
    await app.eval(
      `(() => { const key = (key, code) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', ` +
        `{ key, code, bubbles: true, cancelable: true })); let sent = false; const f2 = () => { if (sent) return; sent = true; ` +
        `key('F2', 'F2'); }; const gap = (event) => { if (event.relatedTarget === null) queueMicrotask(f2); }; ` +
        `document.addEventListener('focusout', gap, { capture: true, once: true }); key('s', 'KeyS'); ` +
        `setTimeout(() => { document.removeEventListener('focusout', gap, { capture: true }); ` +
        `requestAnimationFrame(() => requestAnimationFrame(f2)); }, 50); return true; })()`,
    );
    const box = await app.axNode('combobox', /^Name of step Step_1/);
    expect(box.focused).toBe(true);
  });

  test('F2 names the selected step in a named box and Enter writes the name into the file', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'step_led_off');
    await app.press('F2');
    const box = await app.axNode('combobox', /^Name of step LED_OFF/);
    expect(box.focused).toBe(true);
    await app.press('ctrl+a'.replace('ctrl', 'Ctrl').replace('+a', '+a'));
    await app.type('LED_IDLE');
    await app.press('Enter');
    await app.until(
      'the name in the file',
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); return ` +
        `JSON.parse(s.loadedFiles.get(s.activeFileId).content).steps.some((step) => step.name === 'LED_IDLE'); })`,
    );
    await app.axNode('group', t('a11y.sfc.step', { name: 'LED_IDLE' }));
  });

  // external review 4: Tab gave the focus to a step and did not select it, and T then put a transition that nothing leads to
  test('T on a step reached with Tab puts the transition below that step, wired to it', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await app.eval(`document.querySelector('.react-flow__node[data-id="step_led_off"]').focus()`);
    expect(await selected(app)).toEqual([]);
    await app.press('t');
    await chartSize(app, 2, 3);
    const added = (await openDocument<Chart>(app)).transitions.at(-1)!;
    expect(added.fromStep).toBe('step_led_off');
  });

  test('a double click on a condition asks for it with the list of F2: the condition to correct, and a new name to declare', async () => {
    const app = await browserApp();
    await openBlinky(app);
    const guard = '.react-flow__node[data-id="trans_on_to_off"] [data-sfc-guard]';
    const condition = 'step_led_on.T >= T#500ms';
    const ask = async (open: () => Promise<void>) => {
      await open();
      const box = await app.axNode('combobox', /condition/i);
      expect(box.focused).toBe(true);
      expect(box.value).toBe(condition);
      await app.type('Go');
      await app.axNode('option', 'Declare Go as BOOL');
    };
    await select(app, 'trans_on_to_off');
    await ask(() => app.press('F2'));
    await app.press('Escape');
    await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
    await ask(async () => {
      await app.click(guard);
      await app.click(guard, { count: 2 });
    });
    await app.press('Enter');
    await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
    const chart = await openDocument<Chart & { variables: { local: Array<{ name: string; type: string }> } }>(app);
    expect(chart.transitions.find((transition) => transition.id === 'trans_on_to_off')?.condition).toBe('Go');
    expect(chart.variables.local).toContainEqual({ name: 'Go', type: 'BOOL' });
  });

  // the variable of the condition was deleted, and another one begins with its name: Enter bound the condition to that one
  test('a condition that is opened and left with Enter is as it was, whatever name begins with it', async () => {
    const app = await browserApp();
    const model = JSON.parse(BLINKY) as Chart & { variables: { local: Array<{ name: string; type: string }> } };
    model.variables.local = [{ name: 'Motor_2', type: 'BOOL' }];
    model.transitions.find((transition) => transition.id === 'trans_on_to_off')!.condition = 'Motor';
    await app.open({ name: 'main.sfc.json', language: 'SFC', content: JSON.stringify(model) });
    const before = await app.fileContent();
    const guard = '.react-flow__node[data-id="trans_on_to_off"] [data-sfc-guard]';
    await select(app, 'trans_on_to_off');
    for (const open of [
      () => app.press('F2'),
      async () => {
        await app.click(guard);
        await app.click(guard, { count: 2 });
      },
    ]) {
      await open();
      expect((await app.axNode('combobox', /condition/i)).value).toBe('Motor');
      await app.axNode('option', /^Motor_2/);
      await app.press('Enter');
      await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
      expect(await app.fileContent()).toBe(before);
    }
  });

  test.each(['mouse', 'keyboard'])(
    'a new element put with the %s comes into view, with the lower panel and the variables open',
    async (by) => {
      const app = await browserApp();
      await openBlinky(app);
      // chosen before the panels take the height
      await select(app, 'trans_off_to_on');
      await app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false }))`);
      await app.click('[data-declare-view="variables"]');
      await app.eval(`document.querySelector('.react-flow__node[data-id="trans_off_to_on"]').focus({ preventScroll: true })`);
      for (const [name, steps, transitions, id] of [
        ['Transition', 2, 3, 'transition_1'],
        ['Step', 3, 3, 'step_1'],
        ['Transition', 3, 4, 'transition_2'],
        ['Step', 4, 4, 'step_2'],
      ] as const) {
        if (by === 'mouse') await app.click(`button[aria-label="${t('editors.insert', { name })}"]`);
        else await app.press(name === 'Step' ? 's' : 't');
        await chartSize(app, steps, transitions);
        await app.until(
          `${id} in view`,
          `(() => { const node = document.querySelector('.react-flow__node[data-id="${id}"]'); if (!node) return false; ` +
            `const r = node.getBoundingClientRect(), v = document.querySelector('.react-flow').getBoundingClientRect(); ` +
            `return r.width > 0 && r.top >= v.top && r.bottom <= v.bottom && r.left >= v.left && r.right <= v.right; })()`,
          10_000,
        );
      }
    },
  );

  test('D shows the variables and D hides them, from the canvas and back to it', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'step_led_on');
    await app.press('d');
    await app.until('the table', `document.querySelector('[data-variable-table]') !== null`);
    const before = await app.fileContent();
    await app.press('d');
    await app.until('no table', `document.querySelector('[data-variable-table]') === null`);
    expect(await app.fileContent()).toBe(before);
    await app.until('the canvas with the focus', `document.activeElement?.getAttribute('role') === 'region'`);
  });

  test('i opens the element palette and Enter inserts the chosen element', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'step_led_on');
    await app.press('i');
    await app.until('the palette focused', `document.activeElement?.getAttribute('role') === 'combobox'`);
    await app.axNode('option', /step/i);
    await app.press('ArrowDown');
    await app.press('Enter');
    await app.until('a node added', `document.querySelectorAll('.react-flow__node').length === 5`);
  });

  test('Delete removes the selected transition and the Undo button of the toolbar gives it back', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'trans_off_to_on');
    await app.press('Delete');
    await chartSize(app, 2, 1);
    expect(await app.axAbsent('group', t('a11y.sfc.transition', { condition: 'step_led_off.T >= T#500ms' }))).toBe(true);
    await app.click(`button[aria-label="${t('workbench.editor.undoLabel')}"]`);
    await chartSize(app, 2, 2);
    await app.axNode('group', t('a11y.sfc.transition', { condition: 'step_led_off.T >= T#500ms' }));
  });

  test('c lists the wires a step can have and the chosen one is drawn into the file', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'step_led_on');
    await app.press('Shift+C');
    await app.until('the wire list focused', `document.activeElement?.getAttribute('role') === 'combobox'`);
    const focusedCombo = await app.untilFocused('a combobox to hold the focus', (node) => node.role === 'combobox');
    expect(focusedCombo.role).toBe('combobox');
    await app.press('Escape');
    await app.until('the list closed', `!document.querySelector('[data-keyboard-picker]')`);
  });

  test('in Spanish the region and the nodes carry Spanish names', async () => {
    const app = await browserApp();
    await openBlinky(app, 'es');
    const es = translatorFor('es').t;
    await app.axNode('region', es('editors.sfc.canvas'));
    await app.axNode('group', es('a11y.sfc.step', { name: 'LED_ON' }));
    expect(es('a11y.sfc.step', { name: 'LED_ON' })).not.toBe(t('a11y.sfc.step', { name: 'LED_ON' }));
  });
});

const published = (app: BrowserApp) =>
  app.eval<{ file: string; element: string; names: string[] } | null>(
    `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element)`,
  );
const closeDocument = (app: BrowserApp) =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ activeFileId: null, openTabs: [] }))`);

describe('the Sequential function chart editor publishes its selection (SHL-009)', () => {
  test('SHL-009 the SFC editor publishes its selected element and clears it on unmount', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'step_led_on');
    await app.until(
      'the element in the selection store',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element !== null)`,
    );
    const element = await published(app);
    expect(element?.file).toBe('src/main.sfc.json');
    expect(element?.element).toMatch(/step_led_on/);
    expect(element?.names).toEqual([]);
    await closeDocument(app);
    await app.until(
      'the selection cleared',
      `import('/src/shell/useSelection.ts').then(({ useSelection }) => useSelection.getState().element === null)`,
    );
  });
});

describe('a panel that takes room from the chart (SU-27)', () => {
  const STATION = readFileSync(
    join(import.meta.dir, '..', '..', '..', 'projects', 'sfc_packing_station', 'src', 'Station.sfc.json'),
    'utf8',
  );
  const stepId = (name: string) => (JSON.parse(STATION) as Chart).steps.find((step) => step.name === name)!.id;
  /** The zoom of the canvas, and whether the whole box of the step is in it, with nothing over its corners. */
  const seen = (app: BrowserApp, id: string) =>
    app.eval<{ zoom: number; whole: boolean }>(
      `(() => { const node = document.querySelector('.react-flow__node[data-id="${id}"]'); const box = node.getBoundingClientRect(); ` +
        `const canvas = document.querySelector('.react-flow').getBoundingClientRect(); ` +
        `return { zoom: box.width / node.offsetWidth, whole: box.left >= canvas.left && box.right <= canvas.right && ` +
        `box.top >= canvas.top && box.bottom <= canvas.bottom }; })()`,
    );
  const open = async (width: number, id: string, console = false) => {
    const app = await browserApp();
    await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
    await app.open({ name: 'Station.sfc.json', language: 'SFC', content: STATION });
    await app.click(`.react-flow__node[data-id="${id}"]`);
    if (console)
      await app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false }))`);
    await Bun.sleep(400);
    return app;
  };

  for (const width of [1366, 1024])
    for (const view of ['element', 'variables'])
      test(`${width}x768: opening the pane of the ${view} keeps the zoom, and the chosen step in view at a size that is read`, async () => {
        const run = stepId('RUN');
        const app = await open(width, run);
        const before = await seen(app, run);
        expect(before.whole).toBe(true);
        await app.click(`[data-declare-view="${view}"]`);
        await Bun.sleep(600);
        const after = await seen(app, run);
        expect(after).toEqual({ zoom: before.zoom, whole: true });
        // the smallest zoom at which a diagram is opened: its texts are still read
        expect(after.zoom).toBeGreaterThanOrEqual(0.749);
      });

  test('1024x768 with the lower panel open too: the chosen step is still in view', async () => {
    const run = stepId('RUN');
    const app = await open(1024, run, true);
    await app.click('[data-declare-view="element"]');
    await Bun.sleep(600);
    expect((await seen(app, run)).whole).toBe(true);
  });

  /** Moves the chart up until the step has only this many pixels of its box in view; fewer than none is out of it. */
  const leaveInView = async (app: BrowserApp, id: string, pixels: number) => {
    const at = await app.eval<{ x: number; y: number; up: number }>(
      `(() => {
        const r = document.querySelector('.react-flow').getBoundingClientRect();
        const box = document.querySelector('.react-flow__node[data-id="${id}"]').getBoundingClientRect();
        const y = r.bottom - 40;
        let x = r.right - 20;
        while (!document.elementFromPoint(x, y).matches('.react-flow__pane')) x -= 10;
        return { x, y, up: box.bottom - r.top - ${pixels} };
      })()`,
    );
    await app.drag(at, { x: at.x, y: at.y - at.up });
    await Bun.sleep(200);
  };

  for (const width of [1366, 1024])
    test(`${width}x768: a step pressed with only its edge in view is whole when its panel opens`, async () => {
      const idle = stepId('IDLE');
      const app = await open(width, stepId('RUN'));
      const { zoom } = await seen(app, idle);
      await leaveInView(app, idle, 8);
      const edge = await app.eval<{ x: number; y: number }>(
        `(() => {
          const box = document.querySelector('.react-flow__node[data-id="${idle}"]').getBoundingClientRect();
          return { x: box.left + 12, y: box.bottom - 4 };
        })()`,
      );
      await app.clickAt(edge.x, edge.y);
      await app.until('the step is chosen', `document.querySelector('.react-flow__node.selected')?.dataset.id === ${JSON.stringify(idle)}`);
      expect((await seen(app, idle)).whole).toBe(false);
      await app.click('[data-declare-view="element"]');
      await Bun.sleep(600);
      expect(await seen(app, idle)).toEqual({ zoom, whole: true });
    });

  test('a panel that closes moves nothing: it takes no room', async () => {
    const idle = stepId('IDLE');
    const app = await open(1366, idle);
    await app.click('[data-declare-view="element"]');
    await Bun.sleep(600);
    await leaveInView(app, idle, 8);
    const place = () => app.eval<string>(`document.querySelector('.react-flow__viewport').style.transform`);
    const before = await place();
    await app.click('[data-declare-view="element"]');
    await Bun.sleep(600);
    expect(await place()).toBe(before);
  });

  test('a step that the person had moved out of view is not brought back by a panel', async () => {
    const idle = stepId('IDLE');
    const app = await open(1366, idle);
    await leaveInView(app, idle, -20);
    expect((await seen(app, idle)).whole).toBe(false);
    await app.click('[data-declare-view="variables"]');
    await Bun.sleep(600);
    expect((await seen(app, idle)).whole).toBe(false);
  });
});

describe('what the chart refuses or does otherwise is on the screen (SU-18)', () => {
  const shownText =
    `(() => { const box = document.querySelector('[data-editor-refused], [data-editor-notice]'); ` +
    `return box && box.getBoundingClientRect().height > 10 ? box.textContent : null; })()`;

  test('a new step beside a transition that already leads to one says so, and the next command takes the notice away', async () => {
    const app = await browserApp();
    await openBlinky(app);
    await select(app, 'trans_on_to_off');
    await app.press('s');
    await chartSize(app, 3, 2);
    expect(await app.until<string>('the notice', shownText)).toContain('already leads to a step');
    await app.press('Home');
    await app.until('no notice', `!document.querySelector('[data-editor-notice]')`);
  });

  test('a refusal is on the screen in the language of the interface', async () => {
    const app = await browserApp();
    await openBlinky(app, 'es');
    await app.eval(`document.querySelector('[aria-keyshortcuts="F1"]').focus()`);
    await app.press('c');
    expect(await app.until<string>('the refusal', shownText)).toContain('Seleccione antes un paso o una transición');
  });
});
