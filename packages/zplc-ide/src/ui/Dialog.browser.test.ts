import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../test/browser';

// UXV F-062 (XR-12) in the real layout (headless Chromium): a dialog of the kit has one left edge. The title, the intro, the
// labels, the inputs, the tables, the list items and the text of the body start where the title starts, and nothing in the body
// or the footer runs into the dialog's border.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Main\nEND_PROGRAM\n';

/** What in the open dialog does not start on the title's left edge, or comes closer than the inset to a border. */
const EDGES = `(() => {
  const dialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].pop();
  if (!dialog) return ['no dialog'];
  const box = dialog.getBoundingClientRect();
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const textLeft = (el) => { const range = document.createRange(); range.selectNodeContents(el); ` +
  `const rects = [...range.getClientRects()].filter((r) => r.width > 0); return rects.length ? Math.min(...rects.map((r) => r.left)) : null; };
  const edge = textLeft(dialog.querySelector('.ui-dialog-title'));
  const inset = edge - box.left;
  const name = (el) => el.tagName.toLowerCase() + ' "' + (el.textContent || el.value || '').trim().slice(0, 24) + '"';
  const off = [];
  const texts = '.ui-dialog-description, .ui-dialog-body label, .ui-dialog-body p, .ui-dialog-body h3, .ui-dialog-body tr > :first-child, ' +
    '[data-testid="new-project-folder"]';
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
      `declaredSafe: [], transfer: 'framed' }; void confirmDeploy({ facts }, false); return true; })`,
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
