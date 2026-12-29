import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { translatorFor } from '../i18n';
import { browserApp, closeBrowserApp, type BrowserApp, type SeedFile } from '../test/browser';

// UX-006: a text of a diagram is whole, or it ends with "…" and is whole on hover, on focus and for a screen reader.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);
const t = translatorFor('en').t;

const THREE = 'NOT Start AND NOT Stop AND NOT EStop';
const LONG = Array.from({ length: 12 }, (_, n) => `NOT Interlock_${n}`).join(' AND ');
const COMMENT = 'The guard is closed, the pressure is right and nobody has pressed the emergency stop of the line';
const NAME = 'WAITING_FOR_THE_UPSTREAM_CONVEYOR_TO_STOP';

const chart = {
  name: 'Texts',
  variables: { local: [], outputs: [] },
  steps: [
    { id: 'step_a', name: NAME, isInitial: true, position: { x: 200, y: 50 }, actions: [], comment: COMMENT },
    { id: 'step_b', name: 'RETURNING', isInitial: false, position: { x: 200, y: 350 }, actions: [] },
  ],
  transitions: [
    { id: 't_three', fromStep: 'step_a', toStep: 'step_b', condition: THREE, comment: COMMENT, position: { x: 200, y: 200 } },
    { id: 't_long', fromStep: 'step_b', toStep: 'step_a', condition: LONG, comment: COMMENT, position: { x: 200, y: 500 } },
  ],
};
const diagram = {
  name: 'Texts',
  variables: { local: [], outputs: [] },
  blocks: [
    { id: 'timer', type: 'TON', instanceName: NAME, comment: COMMENT, position: { x: 0, y: 0 } },
    {
      id: 'gate',
      type: 'AND',
      comment: COMMENT,
      position: { x: 300, y: 0 },
      inputs: ['GuardIsClosed', 'PressureIsRight'].map((name) => ({ name, type: 'BOOL' })),
      outputs: [{ name: 'OUT', type: 'BOOL' }],
    },
  ],
  connections: [],
};
const SFC: SeedFile = { name: 'Texts.sfc.json', language: 'SFC', content: JSON.stringify(chart) };
const FBD: SeedFile = { name: 'Texts.fbd.json', language: 'FBD', content: JSON.stringify(diagram) };

const open = async (app: BrowserApp, file: SeedFile) => {
  await app.open(file);
  // React Flow keeps a node hidden until it has measured it, and a hidden node takes no focus
  await app.until(
    'the nodes',
    `(() => { const nodes = [...document.querySelectorAll('.react-flow__node .zplc-visual-node')];
      return nodes.length >= 2 && nodes.every((e) => getComputedStyle(e).visibility === 'visible'); })()`,
  );
};
/** The texts of the nodes that do not fit their room: `sign` says whether they end with "…". */
const cut = (app: BrowserApp, within = '') =>
  app.eval<Array<{ text: string; sign: boolean }>>(`[...document.querySelectorAll('.react-flow__node${within} *')]
    .filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim()))
    .filter((e) => { const s = getComputedStyle(e); return s.overflowX !== 'visible' &&
      (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1); })
    .map((e) => { const s = getComputedStyle(e);
      return { text: e.textContent, sign: s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none' }; })`);

describe('Texts of a diagram (UX-006)', () => {
  test('a condition of three signals is whole on the chart', async () => {
    const app = await browserApp();
    await open(app, SFC);
    expect((await cut(app)).map(({ text }) => text)).not.toContain(THREE);
    expect((await cut(app)).map(({ text }) => text)).not.toContain('RETURNING');
  });

  for (const file of [SFC, FBD])
    test(`no text of ${file.language} is cut without a sign, and the ones with it are whole on focus and on hover`, async () => {
      const app = await browserApp();
      await open(app, file);
      const found = await cut(app);
      expect(found.length).toBeGreaterThan(0);
      expect(found.filter(({ sign }) => !sign)).toEqual([]);
      const ids = await app.eval<string[]>(`[...document.querySelectorAll('.react-flow__node')].map((n) => n.dataset.id)`);
      for (const id of ids) {
        const focused = await app.eval<boolean>(
          `(() => { const e = ` +
            `document.querySelector('.react-flow__node[data-id="${id}"]'); e.focus(); return document.activeElement === e; })()`,
        );
        expect(focused).toBe(true);
        expect(await cut(app, `[data-id="${id}"]`)).toEqual([]);
        await app.eval(`(document.activeElement.blur(), true)`);
        const at = await app.eval<{ x: number; y: number }>(
          `(() => { const r = document.querySelector('.react-flow__node[data-id="${id}"]').getBoundingClientRect(); ` +
            `return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
        );
        await app.cdp.command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
        // the comment of a step is in its tooltip: open, it would cover the wires beside it
        expect((await cut(app, `[data-id="${id}"]`)).filter(({ text }) => id !== 'step_a' || text !== COMMENT)).toEqual([]);
      }
    });

  test('the comment of a step covers no wire while the pointer is on it or it is chosen, and its tooltip has it whole', async () => {
    const app = await browserApp();
    await open(app, SFC);
    const note = `[...document.querySelectorAll('.react-flow__node[data-id="step_a"] .zplc-cut-note')].at(-1)`;
    const drawn = () =>
      app.eval<{ height: number; ground: string }>(
        `(() => { const e = ${note}; return { height: e.offsetHeight, ground: getComputedStyle(e).backgroundColor }; })()`,
      );
    const closed = await drawn();
    const at = await app.eval<{ x: number; y: number }>(
      `(() => { const r = document.querySelector('.react-flow__node[data-id="step_a"]').getBoundingClientRect(); ` +
        `return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    await app.cdp.command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    await app.until('the tooltip', `document.querySelector('[role="tooltip"]')?.textContent === ${JSON.stringify(COMMENT)}`);
    expect(await drawn()).toEqual(closed);
    await app.clickAt(at.x, at.y);
    expect(await drawn()).toEqual(closed);
  });

  test('a screen reader hears the whole condition, in the chart and when the transition is selected', async () => {
    const app = await browserApp();
    await open(app, SFC);
    await app.axNode('group', t('a11y.sfc.transition', { condition: LONG }));
    await app.click('.react-flow__node[data-id="step_b"]');
    await app.press('Alt+ArrowDown');
    await app.until(
      'the transition selected',
      `document.querySelector('.react-flow__node[data-id="t_long"]')?.classList.contains('selected')`,
    );
    expect(await app.liveText()).toContain(`T(${LONG})`);
  });
});
