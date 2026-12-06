import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp } from '../test/browser';

// In the compact density the bar of the results panel was shorter than its tabs, so every named tab stood out of the strip at
// 1366 by 768 (journey SHL-016). Only a browser engine lays the bar out, so this measures it in headless Chromium.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Main\nEND_PROGRAM\n';

/** The tabs of the results panel that lie outside the box of their strip. */
const tabsOutOfStrip = (): string[] => {
  const strip = document.getElementById('console-tab-output')?.closest('[role="tablist"]');
  if (!strip) return ['no tab strip'];
  const box = strip.getBoundingClientRect();
  return [...strip.querySelectorAll('[role="tab"]')].flatMap((tab) => {
    const at = tab.getBoundingClientRect();
    const out = at.left < box.left - 1 || at.right > box.right + 1 || at.top < box.top - 1 || at.bottom > box.bottom + 1;
    const where = (of: DOMRect) => `${Math.round(of.height)} px tall at ${Math.round(of.top)}`;
    return out ? [`${tab.id} is ${where(at)} in a strip ${where(box)}`] : [];
  });
};

describe('the results panel in a browser (SHL-016)', () => {
  for (const locale of ['en', 'es'] as const) {
    test(`SHL-016 every tab of the results panel lies inside its strip at 1366 by 768 at both densities in ${locale}`, async () => {
      const app = await browserApp();
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
      await app.eval(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false, ` +
          `activeConsoleTab: 'output' }))`,
      );
      await app.until('the results panel', `document.getElementById('console-tab-output') !== null`);
      const found: string[] = [];
      for (const density of ['comfortable', 'compact'] as const) {
        await app.eval(
          `import('/src/store/useAppSettings.ts').then(({ useAppSettings }) => ` +
            `useAppSettings.getState().update({ density: '${density}' }))`,
        );
        await Bun.sleep(400); // the layout that follows a density
        for (const problem of await app.eval<string[]>(`(${tabsOutOfStrip.toString()})()`)) found.push(`${density}: ${problem}`);
      }
      expect(found).toEqual([]);
    });
  }
});

/** Whether the only action of the empty Trace lies whole inside every clipping box around it, so it is seen without scrolling. */
const stepHidden = (label: string): string[] => {
  const button = [...document.querySelectorAll('[role="tabpanel"] button')].find((b) => b.textContent?.trim() === label);
  if (!button) return [`no ${label} button`];
  const at = button.getBoundingClientRect();
  const out: string[] = [];
  if (at.bottom > window.innerHeight + 1) out.push(`below the window at ${Math.round(at.bottom)}`);
  for (let box = button.parentElement; box; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue;
    const edge = box.getBoundingClientRect();
    if (at.bottom > edge.bottom + 1 || at.top < edge.top - 1) out.push(`cut by ${box.tagName} at ${Math.round(edge.bottom)}`);
  }
  return out;
};

describe('the empty Trace in a browser (UXV F-081)', () => {
  for (const [width, height, locale, label] of [
    [1024, 768, 'es', 'Avanzar un ciclo'],
    [1024, 768, 'en', 'Step one cycle'],
    [1440, 900, 'en', 'Step one cycle'],
  ] as const)
    test(`the Step one cycle action of the empty Trace is in view at ${width} by ${height} in ${locale}`, async () => {
      const app = await browserApp();
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
      await app.eval(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ isConsoleCollapsed: false, ` +
          `activeConsoleTab: 'trace' }))`,
      );
      await app.until('the empty Trace', `document.querySelector('[role="tabpanel"] button') !== null`);
      expect(await app.eval<string[]>(`(${stepHidden.toString()})(${JSON.stringify(label)})`)).toEqual([]);
    });
});
