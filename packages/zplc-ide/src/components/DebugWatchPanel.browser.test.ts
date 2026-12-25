import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp } from '../test/browser';

// With a force held, the force banner took the room of the Watch list at the default height of the results panel: its
// scrolling box was 9 px tall and no scroll brought the forced row into view (F-092). Only a browser engine lays it out.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Motor\nVAR Start : BOOL; END_VAR\nEND_PROGRAM\n';

/** One watched variable, Start, forced to FALSE in a simulation. */
const SEED =
  `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); useIDEStore.setState({ ` +
  `isConsoleCollapsed: false, activeConsoleTab: 'watch', debug: { ...s.debug, mode: 'simulate', debugMap: { version: '1.0.0', ` +
  `programName: 'Motor', compilerVersion: '1.5.0', generatedAt: '2026-03-16T00:00:00Z', pou: { Motor: { type: 'PROGRAM', ` +
  `entryPoint: 0, vars: { Start: { addr: 0, type: 'BOOL', region: 'IPI', size: 1, bitOffset: 0, tags: {} } }, sourceMap: [], ` +
  `breakpoints: [] } }, memoryLayout: { ipiBase: 0, ipiSize: 4096, opiBase: 4096, opiSize: 4096, workBase: 8192, workSize: 8192, ` +
  `retainBase: 16384, retainSize: 4096, codeBase: 20480, codeSize: 128 } }, watchVariables: ['Start'], ` +
  `liveValues: new Map([['Start', false]]), forcedValues: new Map([['Start', { path: 'Start', address: 0, type: 'BOOL', ` +
  `bytesHex: '00', state: 'forced' }]]), forcesUnconfirmed: false } }); return true; })`;

/**
 * Where the forced row of the Watch table, or its force box, lies outside a box that clips it (an ancestor with overflow other than
 * visible, less the sticky strip of the forces and head of the table) or outside the window, once the row was scrolled into view;
 * empty when both show.
 */
const clipped = (): string[] => {
  const row = document.querySelector('[data-forced="true"]')?.closest('tr');
  const box = row?.querySelector('input[type="checkbox"]');
  if (!row || !box) return ['no forced row'];
  row.scrollIntoView({ block: 'nearest' });
  const views: Array<{ name: string; top: number; bottom: number }> = [{ name: 'window', top: 0, bottom: innerHeight }];
  for (let e = row.parentElement; e; e = e.parentElement) {
    if (getComputedStyle(e).overflowY === 'visible') continue;
    const at = e.getBoundingClientRect();
    const head = e.querySelector('thead')?.getBoundingClientRect();
    const strip = e.querySelector('[data-forces]')?.getBoundingClientRect();
    const covered = head && strip && strip.top <= at.top + 1 && head.top <= strip.bottom + 1 ? head.bottom - at.top : 0;
    views.push({
      name: `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`,
      top: at.top + covered,
      bottom: at.bottom,
    });
  }
  return [row, box].flatMap((element) => {
    const at = element.getBoundingClientRect();
    const name = element === row ? 'row' : 'force box';
    return views
      .filter((view) => at.height === 0 || at.top < view.top - 1 || at.bottom > view.bottom + 1)
      .map(
        (view) =>
          `${name} ${Math.round(at.top)}-${Math.round(at.bottom)} outside ${view.name} ${Math.round(view.top)}-${Math.round(view.bottom)}`,
      );
  });
};

describe('the Watch list with a force held (F-092)', () => {
  for (const [width, height, locale] of [
    [1024, 768, 'es'],
    [1440, 900, 'en'],
    [1440, 900, 'es'],
  ] as const) {
    test(`F-092 the forced row and its force box show in the Watch list at ${width} by ${height} in ${locale}`, async () => {
      const app = await browserApp();
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
      await app.eval(SEED);
      await app.until('the forced row', `document.querySelector('[data-forced="true"]') !== null`);
      await Bun.sleep(300); // the layout of the panel
      expect(await app.eval<string[]>(`(${clipped.toString()})()`)).toEqual([]);
    });
  }
});

// A forced value says so in text after it (UX-009); the word came from the style sheet, in English whatever the language.
describe('the word after a forced Watch value speaks the language of the interface', () => {
  for (const [locale, word] of [
    ['en', ' (forced)'],
    ['es', ' (forzado)'],
  ] as const) {
    test(`the forced value of Start ends with "${word}" in ${locale}`, async () => {
      const app = await browserApp();
      await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
      await app.eval(SEED);
      await app.until('the forced row', `document.querySelector('[data-forced="true"]') !== null`);
      const after = await app.eval<string>(
        `(() => { const value = document.querySelector('[data-forced="true"]'); ` +
          `const content = getComputedStyle(value, '::after').content; ` +
          `return content.replace(/attr\\(([\\w-]+)\\)/g, (_, name) => JSON.stringify(value.getAttribute(name) ?? '')); })()`,
      );
      // the computed content is a list of strings; joined, it is the text the value shows after it
      expect([...after.matchAll(/"((?:[^"\\\\]|\\\\.)*)"/g)].map((part) => part[1]).join('')).toBe(word);
    });
  }
});

// The banner of the forces came above the table and pushed every row down: a click on another row right after a force hit the wrong one.
describe('the rows of the Watch table keep their place when the forces come and go', () => {
  for (const [width, height, locale] of [
    [1440, 900, 'en'],
    [1024, 768, 'es'],
  ] as const) {
    test(`with the first force, a second one and none, at ${width} by ${height} in ${locale}`, async () => {
      const app = await browserApp();
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
      await app.eval(SEED);
      const hold = (paths: string[], more = '') =>
        app.eval(
          `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); useIDEStore.setState({ ` +
            `debug: { ...s.debug, ` +
            `forcedValues: new Map(${JSON.stringify(paths)}.map((path, address) => [path, { path, address, type: 'BOOL', ` +
            `bytesHex: '00', state: 'forced' }])) ${more} } }); return new Promise((done) => setTimeout(() => done(true), 200)); })`,
        );
      await hold([], `, watchVariables: ['Start', ...Array.from({ length: 40 }, (_, i) => 'Extra' + i)]`);
      const TAB = `document.querySelector('[role="tabpanel"][aria-labelledby="console-tab-watch"]')`;
      await app.until('the long list', `${TAB}?.querySelectorAll('tbody tr').length > 40`);
      // inside the tab: with no session the rail raises its red alert here, which a program that runs does not (journey 8d measures the window)
      const tops = () =>
        app.eval<number[]>(
          `[...${TAB}.querySelectorAll('tbody tr')].slice(0, 3).map((row) => ` +
            `Math.round(row.getBoundingClientRect().top - ${TAB}.getBoundingClientRect().top))`,
        );
      const before = await tops();
      for (const paths of [['Start'], ['Start', 'Extra0'], []]) {
        await hold(paths);
        expect(await tops()).toEqual(before);
      }
      // with a long list scrolled to its end the banner is still in view, whole, and its button can be pressed
      await hold(['Start']);
      const shown = await app.eval<{ inView: boolean; onTop: boolean; text: string }>(
        `(() => { const tab = ${TAB}; tab.scrollTop = tab.scrollHeight; void tab.offsetHeight; ` +
          `const banner = tab.querySelector('[data-forces]'); const at = banner.getBoundingClientRect(); ` +
          `const view = tab.getBoundingClientRect(); ` +
          `const button = banner.querySelector('button').getBoundingClientRect(); ` +
          `return { inView: at.top >= view.top - 1 && at.bottom <= view.bottom + 1, text: banner.textContent, ` +
          `onTop: banner.contains(document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2)) }; })()`,
      );
      expect(shown).toMatchObject({ inView: true, onTop: true });
      expect(shown.text).toContain('1 ');
    });
  }
});

// The head of the Watch table stays in view while the tab scrolls a long list, so the columns keep their names.
describe('the head of a long Watch list', () => {
  test('stays at the top of the tab, under the strip of the forces, while the tab scrolls to the end of the list', async () => {
    const app = await browserApp();
    await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await app.open({ name: 'main.st', language: 'ST', content: ST }, 'en');
    await app.eval(SEED);
    await app.eval(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); useIDEStore.setState({ ` +
        `debug: { ...s.debug, watchVariables: ['Start', ...Array.from({ length: 40 }, (_, i) => 'Extra' + i)] } }); return true; })`,
    );
    await app.until('the long list', `document.querySelectorAll('[role="tabpanel"] tbody tr').length > 40`);
    const gaps = await app.eval<number[]>(
      `(() => { const tab = document.querySelector('[role="tabpanel"][aria-labelledby="console-tab-watch"]'); ` +
        `tab.scrollTop = tab.scrollHeight; void tab.offsetHeight; ` +
        `const head = tab.querySelector('[data-forced]').closest('table').querySelector('thead'); ` +
        `const strip = tab.querySelector('[data-forces]').getBoundingClientRect(); ` +
        `return [strip.top - tab.getBoundingClientRect().top, head.getBoundingClientRect().top - strip.bottom].map(Math.round); })()`,
    );
    expect(gaps).toEqual([0, 0]);
  });
});
