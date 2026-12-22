import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { translate } from '../../src/i18n/translate';
import { browserApp, closeBrowserApp } from '../../src/test/browser';
import { shownAt } from './routes';
import { EDITOR_ROUTES } from './statesEditor';

// Clipping, containing blocks and hit testing need real layout, which happy-dom does not compute: headless Chromium.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

/** Replaces the page with `html`. */
async function draw(html: string) {
  const app = await browserApp();
  await app.eval(`(() => { document.body.innerHTML = ${JSON.stringify(html)}; return true; })()`);
  return app;
}

/** What shownAt answers for `#target` of a page that holds `html`. */
async function shown(html: string, onTop = false): Promise<boolean> {
  const app = await draw(html);
  return app.eval<boolean>(shownAt(`document.getElementById('target')`, onTop));
}

/** A positioned host at the corner of the window, above everything. */
const host = (inner: string) =>
  `<div style="position: fixed; left: 0; top: 0; width: 600px; height: 600px; z-index: 2147483647">${inner}</div>`;
const box = (style: string, inner = '') => `<div id="target" style="${style}">${inner}</div>`;
const fixed = (style: string) => box(`position: fixed; z-index: 2147483647; width: 100px; height: 100px; ${style}`);
/** A box 200 px wide that clips, holding a 100 x 50 target that starts `left` px in. */
const clippedAt = (left: number) =>
  host(`<div style="width: 200px; height: 100px; overflow: hidden">${box(`margin-left: ${left}px; width: 100px; height: 50px`)}</div>`);

describe('shownAt in a real layout', () => {
  test('an absolute box escapes a static clipper, which clips a box in flow', async () => {
    const clipper = (position: string) =>
      host(
        `<div style="width: 10px; height: 10px; overflow: ` +
          `hidden">${box(`${position}; width: 100px; height: 100px; background: red`)}</div>`,
      );
    expect(await shown(clipper('position: absolute; left: 100px; top: 100px'), true)).toBe(true);
    expect(await shown(clipper('margin: 0'))).toBe(false);
  });

  test('a fixed box inside a transformed clipper is clipped', async () => {
    const inside = box('position: fixed; left: 0; top: 0; width: 100px; height: 100px');
    expect(await shown(host(`<div style="transform: translateZ(0); width: 200px; height: 30px; overflow: hidden">${inside}</div>`))).toBe(
      false,
    );
  });

  test('clips on the x axis, and 39 px of width are refused while 40 px are accepted', async () => {
    expect(await shown(clippedAt(161))).toBe(false);
    expect(await shown(clippedAt(160))).toBe(true);
  });

  test('an element of zero width or height is refused', async () => {
    expect(await shown(host(box('width: 0; height: 20px')))).toBe(false);
    expect(await shown(host(box('width: 20px; height: 0')))).toBe(false);
  });

  test.each([
    ['top', 'left: 0; top: -61px', 'left: 0; top: -60px'],
    ['left', 'top: 0; left: -61px', 'top: 0; left: -60px'],
    ['right', 'top: 0; left: calc(100vw - 39px)', 'top: 0; left: calc(100vw - 40px)'],
  ])('the window clamps the %s side: 39 px are refused, 40 px accepted', async (_side, out, inside) => {
    expect(await shown(fixed(out))).toBe(false);
    expect(await shown(fixed(inside))).toBe(true);
  });

  test('a hit on a descendant counts as the element', async () => {
    const child = '<span style="display: block; width: 100%; height: 100%"></span>';
    expect(await shown(host(box('width: 100px; height: 100px', child)), true)).toBe(true);
  });

  test('a covered element is refused with the hit test on and accepted with it off', async () => {
    const covered = host(
      `${box('width: 100px; height: 100px')}<div style="position: absolute; left: 0; top: 0; width: 100px; height: 100px"></div>`,
    );
    expect(await shown(covered, true)).toBe(false);
    expect(await shown(covered, false)).toBe(true);
  });
});

/** The Watch tab as DebugWatchPanel draws it: one scrolling panel, a sticky table head, the three variables in the order added. */
const watchTab = () => {
  const row = (name: string, value: string) =>
    `<tr style="height: 28px"><td>${name}</td><td>${value}</td><td><input type="checkbox" ` +
    `aria-label="${translate('en', 'workbench.watch.forcePath', { path: name })}"></td></tr>`;
  return host(
    `<div role="tabpanel" aria-labelledby="console-tab-watch" style="height: 90px; overflow: auto; background: white">` +
      `<div data-connection="simulation-native" style="height: 150px"></div>` +
      `<table style="border-collapse: collapse; width: 300px"><thead style="position: sticky; top: 0; background: gray">` +
      `<tr style="height: 30px"><th>Name</th><th>Value</th><th>Force</th></tr></thead>` +
      `<tbody>${row('Setpoint', '50')}${row('Level', '84')}${row('HighAlarm', 'FALSE')}</tbody></table></div>`,
  );
};
const watchRoute = (state: string) => EDITOR_ROUTES.find((route) => route.surface === 'results.watch' && route.state === state)!;
/** A running simulation in place of the two app modules the route script imports. */
const SIMULATOR =
  `(() => { document.documentElement.lang = 'en'; let vmState = 'running'; const ide = { loadedFiles: new Map(), ` +
  `isConsoleCollapsed: false, setActiveConsoleTab() {}, addWatchVariable() {}, ` +
  `debug: { watchVariables: new Set(), liveValues: new Map([['Blinky.LED_Output', false]]) } }; ` +
  `const bus = { getCommandState: () => ({ vmState, mode: 'simulate' }), runCommand: (command) => { ` +
  `if (command === 'debug.pause') vmState = 'paused'; return 'ran'; } }; ` +
  `window.__module = async (path) => (path.endsWith('bus.ts') ? bus : { useIDEStore: { getState: () => ide } }); return true; })()`;

describe('the Watch routes', () => {
  test('the forced route leaves the Force box its marker judges in sight, below the sticky head', async () => {
    const { script, marker } = watchRoute('forced');
    const app = await draw(watchTab());
    await app.eval(SIMULATOR);
    expect(await app.eval<string>(script!.replaceAll('await import(', 'await window.__module('))).toBe('ran');
    expect(await app.eval<boolean>(marker!)).toBe(true);
  });

  test('the live values marker refuses a Level row that its panel clips', async () => {
    const { marker } = watchRoute('live values');
    const app = await draw(watchTab());
    const scrolled = (top: number) =>
      app.eval<boolean>(
        `(() => { document.documentElement.lang = 'en'; document.querySelector('[role="tabpanel"]').scrollTop = ${top}; ` +
          `return ${marker}; })()`,
      );
    expect(await scrolled(0)).toBe(false);
    expect(await scrolled(174)).toBe(true);
  });
});
