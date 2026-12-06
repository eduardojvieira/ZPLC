import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../test/browser';

// UXV-004 in the real layout (headless Chromium): the notification stack covers no control of the document (F-041), and the error
// of a failed region stays inside that region's box and names it in the language of the interface (F-042, F-055).
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Main\nEND_PROGRAM\n';

async function openAt(app: BrowserApp, width: number, height: number, locale: 'en' | 'es' = 'en'): Promise<void> {
  await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
}

describe('the notification stack (UXV F-041)', () => {
  for (const [width, height] of [
    [1024, 600],
    [1366, 768],
    [1920, 1080],
  ] as const)
    test(`a notification covers no control of the window, the editor group actions included, at ${width} by ${height}`, async () => {
      const app = await browserApp();
      await openAt(app, width, height);
      await app.eval(
        `import('/src/store/notifications.ts').then(({ useNotifications }) => { useNotifications.setState({ items: [{ id: 'n1', ` +
          `kind: 'simulation', status: 'running', title: 'Running in simulation', details: 'output', startedAt: 0 }] }); return true; })`,
      );
      await app.until('the notification', `document.querySelector('[data-notification]') !== null`);
      const covered = await app.eval<string[]>(
        `(() => { const stack = document.querySelector('[data-notification]').closest('section').getBoundingClientRect(); ` +
          `const own = document.querySelector('[data-notification]').closest('section'); ` +
          `return [...document.querySelectorAll('button, [role="tab"], input, select')].filter((b) => !own.contains(b)).filter((b) => ` +
          `{ const r = b.getBoundingClientRect(); return r.width > 0 && r.left < ` +
          `stack.right && r.right > stack.left && r.top < stack.bottom && r.bottom > stack.top; })` +
          `.map((b) => b.getAttribute('aria-label') ?? b.textContent); })()`,
      );
      expect(covered).toEqual([]);
    });
});

// UXV F-067: an error notice (it stays until dismissed) stood over the Assistant's Ask and Plan buttons in the secondary sidebar.
describe('the notification stack beside a secondary sidebar (UXV F-067)', () => {
  for (const [width, height, locale, view] of [
    [1440, 900, 'es', 'assistant'],
    [1440, 900, 'en', 'assistant'],
    [1440, 900, 'en', 'inspector'],
    [1366, 768, 'es', 'assistant'],
    [1920, 1080, 'es', 'assistant'],
  ] as const)
    test(`an error notice covers no control of the ${view} sidebar at ${width} by ${height} in ${locale}`, async () => {
      const app = await browserApp();
      await openAt(app, width, height, locale);
      await app.eval(
        `Promise.all([import('/src/store/useShellLayout.ts'), import('/src/shell/useSelection.ts'), ` +
          `import('/src/store/notifications.ts')]).then(([{ useShellLayout }, { useAssistantProvider, useSecondaryView }, ` +
          `{ useNotifications }]) => { useAssistantProvider.setState({ available: true, refresh: async () => undefined }); ` +
          `useSecondaryView.getState().show('${view}'); useShellLayout.getState().setSecondaryVisible(true); ` +
          `useNotifications.setState({ items: [{ id: 'n1', kind: 'tests', status: 'error', title: 'A test failed an assertion', ` +
          `detail: 'A scenario assertion failed.', details: 'tests', startedAt: 0, finishedAt: 1 }] }); return true; })`,
      );
      await app.until(
        'the notice and the sidebar',
        `document.querySelector('[data-notification]') !== null && ` +
          `(document.querySelector('[data-sidebar-kind="secondary"]')?.getBoundingClientRect().width ?? 0) > 100`,
      );
      // The panel library reports a new size from a ResizeObserver, a frame after the layout that the condition above reads.
      await app.eval(`new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))`);
      const layout = await app.eval<{ covered: string[]; right: number }>(
        `(() => { const own = document.querySelector('[data-notification]').closest('section'); ` +
          `const stack = own.getBoundingClientRect(); const side = document.querySelector('[data-sidebar-kind="secondary"]'); ` +
          `const covered = [...document.querySelectorAll('button, [role="tab"], input, select, textarea')].filter((b) => ` +
          `!own.contains(b)).filter((b) => ` +
          `{ const r = b.getBoundingClientRect(); return r.width > 0 && r.left < ` +
          `stack.right && r.right > stack.left && r.top < stack.bottom && r.bottom > stack.top; })` +
          `.map((b) => b.getAttribute('aria-label') ?? b.textContent); ` +
          `return { covered, right: side.getBoundingClientRect().left - stack.right }; })()`,
      );
      expect(layout.covered).toEqual([]);
      expect(layout.right).toBeGreaterThanOrEqual(0);
    });
});

describe('the error of a failed region (UXV F-042, F-055)', () => {
  test('a failed toolbar keeps its error inside its row and the activity rail stays in the window', async () => {
    const app = await browserApp();
    await openAt(app, 1024, 600);
    await app.eval(`window.dispatchEvent(new CustomEvent('zplc:inject-render-fault', { detail: 'Toolbar' })); true`);
    await app.until('the toolbar error', `document.querySelector('[data-region-error="Toolbar"]') !== null`);
    const layout = await app.eval<{ error: number; outside: string[] }>(
      `(() => { const error = document.querySelector('[data-region-error="Toolbar"]').getBoundingClientRect(); const outside = ` +
        `[...document.querySelectorAll('[data-activity-rail] button')].filter((b) => b.getBoundingClientRect().bottom > innerHeight)` +
        `.map((b) => b.getAttribute('aria-label')); return { error: error.height, outside }; })()`,
    );
    expect(layout.outside).toEqual([]);
    expect(layout.error).toBeLessThanOrEqual(64);
  });

  test('the error of a failed region names the region in Spanish', async () => {
    const app = await browserApp();
    await openAt(app, 1366, 768, 'es');
    await app.eval(`window.dispatchEvent(new CustomEvent('zplc:inject-render-fault', { detail: 'Toolbar' })); true`);
    await app.until('the toolbar error', `document.querySelector('[data-region-error="Toolbar"]') !== null`);
    // The first paragraph is the product's own text; the second is the message of the injected (development-only) fault.
    const title = await app.eval<string>(`document.querySelector('[data-region-error="Toolbar"] p').textContent`);
    expect(title).toBe('La barra de herramientas dejó de funcionar');
  });
});
