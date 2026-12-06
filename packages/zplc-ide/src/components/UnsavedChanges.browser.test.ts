import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp } from '../test/browser';

// UXV F-078: the two variants of the unsaved-changes question (close a tab, close the project) say the same sentence above their
// list; only the save answer keeps its count form.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const ST = 'PROGRAM Main\nEND_PROGRAM\n';
const ask = (variant: 'tab' | 'project') =>
  `Promise.all([import('/src/store/useIDEStore.ts'), import('/src/commands/bus.ts')]).then(([{ useIDEStore }, { runCommand }]) => ` +
  `{ useIDEStore.getState().updateFileContent('f1', 'PROGRAM Main\\nEND_PROGRAM\\n\\n'); ` +
  (variant === 'project'
    ? `runCommand('file.closeProject'); `
    : `document.querySelector('[id^="editor-tab-"]')?.parentElement?.querySelector('button:not([role="tab"])')?.click(); `) +
  `return true; })`;

describe('the unsaved-changes question (UXV F-078)', () => {
  for (const locale of ['en', 'es'] as const)
    test(`both variants say the same sentence above the list in ${locale}`, async () => {
      const app = await browserApp();
      const said: Array<string | null> = [];
      for (const variant of ['tab', 'project'] as const) {
        await app.open({ name: 'main.st', language: 'ST', content: ST }, locale);
        await app.eval(ask(variant));
        await app.until(variant, `document.querySelector('[role="alertdialog"] [data-unsaved-changes-dialog] li') !== null`);
        said.push(
          await app.eval<string | null>(`document.querySelector('[role="alertdialog"] .ui-dialog-description')?.textContent ?? null`),
        );
      }
      expect(said[0]).not.toBeNull();
      expect(said[1]).toBe(said[0]);
    });
});
