import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../test/browser';

// UXV F-062 (XR-12) in the real layout (headless Chromium): a dialog of the kit has one left edge. The title, the intro, the
// labels, the inputs, the tables, the list items and the text of the body start where the title starts, and nothing in the body
// or the footer runs into the dialog's border.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Main\nEND_PROGRAM\n';

/** What in the open dialog does not start on the title's left edge, or comes closer than the inset to a border. */
const EDGES =
  `(() => {
  const dialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].pop();
  if (!dialog) return ['no dialog'];
  const box = dialog.getBoundingClientRect();
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const textLeft = (el) => { const range = document.createRange(); range.selectNodeContents(el); ` +
  `const rects = [...range.getClientRects()].filter((r) => r.width > 0); ` +
  `return rects.length ? Math.min(...rects.map((r) => r.left)) : null; };
  const edge = textLeft(dialog.querySelector('.ui-dialog-title'));
  const inset = edge - box.left;
  const name = (el) => el.tagName.toLowerCase() + ' "' + (el.textContent || el.value || '').trim().slice(0, 24) + '"';
  const off = [];
  const texts = '.ui-dialog-description, .ui-dialog-body label, .ui-dialog-body p, .ui-dialog-body h3, ' +
    '.ui-dialog-body tr > :first-child, [data-testid="new-project-folder"]';
  for (const el of dialog.querySelectorAll(texts)) {
    if (!shown(el)) continue;
    const left = textLeft(el);
    if (left !== null && Math.abs(left - edge) > 1) off.push(name(el) + ' text at ' + Math.round(left - edge));
  }
  const boxes = '.ui-dialog-body input:not([type="hidden"]), .ui-dialog-body select, .ui-dialog-body table, .ui-dialog-body dl, ' +
    '.ui-dialog-body li';
  for (const el of dialog.querySelectorAll(boxes)) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (Math.abs(r.left - edge) > 1) off.push(name(el) + ' box at ' + Math.round(r.left - edge));
    if (box.right - r.right < inset - 1) off.push(name(el) + ' reaches the right border');
  }
  for (const el of dialog.querySelectorAll('.ui-dialog-body button, .ui-dialog-footer button')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.left - box.left < inset - 1 || box.right - r.right < inset - 1) off.push(name(el) + ' touches a border');
  }
  return off;
})()`;

async function openAt(app: BrowserApp, width: number, height: number, locale: 'en' | 'es'): Promise<void> {
  await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
}

const DIALOGS: Array<[string, string, string]> = [
  [
    'New project',
    `import('/src/store/newProjectDialog.ts').then(({ useNewProjectDialog }) => { useNewProjectDialog.getState().show(); return true; })`,
    `document.querySelector('[data-new-project]') !== null`,
  ],
  [
    'Keyboard shortcuts',
    `import('/src/commands/bus.ts').then(({ runCommand }) => { runCommand('help.shortcuts'); return true; })`,
    `document.querySelector('[data-shortcut-group]') !== null`,
  ],
  [
    'Deploy, refused',
    `import('/src/components/deployConfirm.tsx').then(({ confirmDeploy }) => { const facts = { project: { name: 'Blinky', board: ` +
      `'STM32F746G Discovery', boardProfile: 'stm32f746g_disco/stm32f746xx', abi: { major: 1, minor: 0, draft: 6 }, sha256: ` +
      `'a1b2c3d4e5f6a7b8c9d0', byteLength: 512, taskCount: 1 }, device: { board: 'rpi_pico', boardProfile: 'rpi_pico/rp2040', ` +
      `zplcVersion: '1.0.0', zephyrVersion: '4.0.0', abi: { major: 1, minor: 0 }, draft: 6, maxArtifactBytes: 4096, maxTasks: 4 }, ` +
      `held: null, declaredSafe: [], transfer: 'framed' }; void confirmDeploy({ facts }, false); return true; })`,
    `document.querySelector('[data-deploy-dialog]') !== null`,
  ],
  [
    'Unsaved changes, close the project',
    `Promise.all([import('/src/store/useIDEStore.ts'), import('/src/commands/bus.ts')]).then(([{ useIDEStore }, { runCommand }]) => ` +
      `{ useIDEStore.getState().updateFileContent('f1', 'PROGRAM Main\\nEND_PROGRAM\\n\\n'); runCommand('file.closeProject'); ` +
      `return true; })`,
    `document.querySelector('[role="alertdialog"] [data-unsaved-changes-dialog] li') !== null`,
  ],
  [
    'Unsaved changes, close a tab',
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { useIDEStore.getState().updateFileContent('f1', ` +
      `'PROGRAM Main\\nEND_PROGRAM\\n\\n'); const tab = document.querySelector('[id^="editor-tab-"]'); ` +
      `tab?.parentElement?.querySelector('button:not([role="tab"])')?.click(); return true; })`,
    `document.querySelector('[role="alertdialog"] [data-unsaved-changes-dialog] li') !== null`,
  ],
];

describe('the left edge of a kit dialog (UXV F-062)', () => {
  for (const [width, height, locale] of [
    [1440, 900, 'en'],
    [1024, 768, 'es'],
  ] as const)
    for (const [dialog, open, shown] of DIALOGS)
      test(`${dialog} has one left edge at ${width} by ${height} in ${locale}`, async () => {
        const app = await browserApp();
        await openAt(app, width, height, locale);
        await app.eval(open);
        await app.until(dialog, shown);
        expect(await app.eval<string[]>(EDGES)).toEqual([]);
      });
});

describe('what the inset leaves as it was (previous behaviour)', () => {
  test('an alert dialog with no body ends at its description, and a flush body still runs from border to border', async () => {
    const app = await browserApp();
    await openAt(app, 1440, 900, 'en');
    await app.eval(
      `import('/src/store/actionConfirm.ts').then(({ confirmAction }) => { void confirmAction({ title: 'Stop the PLC?', description: ` +
        `'It stops.', actionLabel: 'Stop', cancelLabel: 'Cancel' }); return true; })`,
    );
    await app.until('the alert dialog', `document.querySelector('[role="alertdialog"]') !== null`);
    const empty = await app.eval<{ body: number; gap: number }>(
      `(() => { const d = document.querySelector('[role="alertdialog"]'); const text = d.querySelector('.ui-dialog-description'); ` +
        `const footer = d.querySelector('.ui-dialog-footer'); return { body: d.querySelector('.ui-dialog-body').offsetHeight, gap: ` +
        `Math.round(footer.getBoundingClientRect().top - text.getBoundingClientRect().bottom) }; })()`,
    );
    expect(empty).toEqual({ body: 0, gap: 0 });
    // The description itself carries the space below its text, so the footer border does not touch the sentence.
    expect(
      await app.eval<number>(
        `(() => { const text = document.querySelector('[role="alertdialog"] .ui-dialog-description'); return ` +
          `parseFloat(getComputedStyle(text).paddingBottom); })()`,
      ),
    ).toBe(12);
    const flush = await app.eval<{ band: number; dialog: number }>(
      `(() => { const box = document.createElement('div'); box.innerHTML = '<div class="ui-dialog" data-size="sm" style="position:fixed;` +
        `left:0;top:0"><div class="ui-dialog-header"><h2 class="ui-dialog-title">T</h2></div><div class="ui-dialog-body" data-flush>` +
        `<div class="band">band</div></div></div>'; document.body.append(box); const r = { band: box.querySelector('.band')` +
        `.getBoundingClientRect().width, dialog: box.querySelector('.ui-dialog').clientWidth }; box.remove(); return r; })()`,
    );
    expect(flush.band).toBe(flush.dialog);
  });
});

// UXV F-078 (XR-13): the two variants of the unsaved-changes question (close a tab, close the project) have the same title and the
// same word for staying, and their three answers stand on one row at the D-36 widths, the smallest in Spanish included.
describe('the unsaved-changes question (UXV F-078)', () => {
  const ask = (variant: 'tab' | 'project') =>
    `Promise.all([import('/src/store/useIDEStore.ts'), import('/src/commands/bus.ts')]).then(([{ useIDEStore }, { runCommand }]) => ` +
    `{ useIDEStore.getState().updateFileContent('f1', 'PROGRAM Main\\nEND_PROGRAM\\n\\n'); ` +
    (variant === 'project'
      ? `runCommand('file.closeProject'); `
      : `document.querySelector('[id^="editor-tab-"]')?.parentElement?.querySelector('button:not([role="tab"])')?.click(); `) +
    `return true; })`;
  const READ =
    `(() => { const d = document.querySelector('[role="alertdialog"]'); ` +
    `const buttons = [...d.querySelectorAll('.ui-dialog-footer button')]; ` +
    `return { title: d.querySelector('.ui-dialog-title').textContent, stay: buttons[0].textContent, ` +
    `rows: new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top))).size }; })()`;
  for (const [width, height, locale] of [
    [1024, 768, 'es'],
    [1024, 768, 'en'],
    [1366, 768, 'es'],
    [1440, 900, 'es'],
    [1440, 900, 'en'],
    [1920, 1080, 'es'],
  ] as const)
    test(`both variants ask the same way, on one row, at ${width} by ${height} in ${locale}`, async () => {
      const app = await browserApp();
      const seen: Array<{ title: string; stay: string; rows: number }> = [];
      for (const variant of ['tab', 'project'] as const) {
        await openAt(app, width, height, locale);
        await app.eval(ask(variant));
        await app.until(variant, `document.querySelector('[role="alertdialog"] [data-unsaved-changes-dialog] li') !== null`);
        seen.push(await app.eval(READ));
      }
      expect(seen[0].rows).toBe(1);
      expect(seen[1].rows).toBe(1);
      expect(seen[1].title).toBe(seen[0].title);
      expect(seen[1].stay).toBe(seen[0].stay);
    });
});
