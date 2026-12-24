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

type Notice = Record<string, unknown>;
const running: Notice = { id: 'n1', kind: 'run', status: 'success', title: 'Running in simulation', details: 'output', startedAt: 0 };
const failure: Notice = {
  id: 'n2',
  kind: 'tests',
  status: 'error',
  title: 'A test failed an assertion',
  detail: 'src/main.st could not be read back after it was saved, so the scenario that was asked for did not run at all.',
  details: 'tests',
  startedAt: 0,
};
const offer: Notice = { ...running, id: 'n3', kind: 'plant', status: 'warning', title: 'The plant continues from where it stood' };
const changed: Notice = { path: 'src/main.st', name: 'main.st', kind: 'file', before: 'x := 1;', after: 'x := 2;' };

/** Shows the notices with the plant beside the program, and a view in the secondary sidebar when one is asked for. */
async function showNotices(app: BrowserApp, notices: Notice[], view?: string, outside: Notice[] = []): Promise<void> {
  await app.eval(
    `import('/src/store/externalChangeWatch.ts').then(({ useExternalConflicts }) => { ` +
      `useExternalConflicts.setState({ notices: ${JSON.stringify(outside)} }); return true; })`,
  );
  await app.eval(
    `Promise.all([import('/src/store/useShellLayout.ts'), import('/src/shell/useSelection.ts'), import('/src/store/notifications.ts'), ` +
      `import('/src/store/usePlantDocument.ts')]).then(([{ useShellLayout }, { useAssistantProvider, useSecondaryView }, ` +
      `{ useNotifications }, { usePlantDocument }]) => { usePlantDocument.getState().show(); const view ` +
      `= ${JSON.stringify(view ?? null)}; ` +
      `useAssistantProvider.setState({ available: true, refresh: async () => undefined }); ` +
      `if (view) { useSecondaryView.getState().show(view); useShellLayout.getState().setSecondaryVisible(true); } ` +
      `useNotifications.setState({ items: ${JSON.stringify(notices)} }); return true; })`,
  );
  await app.until(
    'the notices',
    `document.querySelectorAll('[data-notification]').length ` +
      `=== ${notices.length} && document.querySelector('[data-plant-document]') !== null` +
      (view ? ` && (document.querySelector('[data-sidebar-kind="secondary"]')?.getBoundingClientRect().width ?? 0) > 100` : ''),
  );
  // The panel library reports a new size from a ResizeObserver, a frame after the layout that the condition above reads.
  await app.eval(`new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))`);
}

/** The controls and the states of the window whose box the notices overlap, and how far the notices end outside the window. */
const overlaps = (app: BrowserApp): Promise<{ covered: string[]; outside: number }> =>
  app.eval(
    `(() => { const notices = [...document.querySelectorAll('[data-notification], [data-external-notice]')]; ` +
      `const stacks = [...new Set(notices.map((notice) => notice.closest('section')))]; ` +
      `const boxes = stacks.map((stack) => stack.getBoundingClientRect()); ` +
      `const covered = [...document.querySelectorAll('button, [role="tab"], input, select, textarea, canvas, [data-status-item]')]` +
      `.filter((b) => !stacks.some((stack) => stack.contains(b))).filter((b) => { const r = b.getBoundingClientRect(); return r.width > ` +
      `0 && ` +
      `boxes.some((s) => r.left < s.right - 0.5 && r.right > s.left + 0.5 && r.top < s.bottom - 0.5 && r.bottom > s.top + 0.5); })` +
      `.map((b) => b.getAttribute('aria-label') ?? b.textContent); if (boxes.length === 0) covered.push('no notice on screen'); ` +
      `return { covered, outside: Math.max(0, ...boxes.flatMap((s) => [s.right - innerWidth, s.bottom - innerHeight])) }; })()`,
  );

describe('the notices (UXV F-041, F-067, ST-09)', () => {
  for (const [width, height, locale, view] of [
    [1024, 600, 'es', undefined],
    [1366, 768, 'en', undefined],
    [1366, 768, 'es', 'assistant'],
    [1440, 900, 'en', undefined],
    [1440, 900, 'es', 'assistant'],
    [1440, 900, 'en', 'inspector'],
    [1920, 1080, 'es', 'assistant'],
  ] as const)
    test(`cover no control at ${width} by ${height} in ${locale}, ${view ?? 'no'} view beside, one or several`, async () => {
      const app = await browserApp();
      await openAt(app, width, height, locale);
      for (const notices of [[running], [failure], [running, failure, offer]]) {
        await showNotices(app, notices, view);
        expect(await overlaps(app)).toEqual({ covered: [], outside: 0 });
      }
      // the notice of a file that changed outside ZPLC, alone and with the others
      for (const notices of [[], [running, failure]]) {
        await showNotices(app, notices, view, [changed]);
        expect(await overlaps(app)).toEqual({ covered: [], outside: 0 });
      }
    });

  test('one short notice does not move the document under it', async () => {
    const app = await browserApp();
    await openAt(app, 1440, 900);
    const top = `Math.round(document.getElementById('editor').getBoundingClientRect().top)`;
    await showNotices(app, []);
    const before = await app.eval<number>(top);
    await showNotices(app, [running]);
    expect(await app.eval<number>(top)).toBe(before);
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
