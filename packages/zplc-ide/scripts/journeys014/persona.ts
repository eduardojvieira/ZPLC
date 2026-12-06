/**
 * The person of the golden journeys 4 and 5 of spec 014, in the language of the run (owner L1366 item 2: every step in en and es).
 *
 *   ZPLC_JOURNEY_LOCALE=en|es       the language the person works in; English when unset
 *
 * Under es the person first switches the language in Preferences, as a person does, and from then on finds every control and reads
 * every expected text through the catalogue of that language (src/i18n, read here on the runner side: nothing is imported into the
 * page). The steps are those of support.ts, which names its controls in English.
 */
import { translate } from '../../src/i18n/translate';
import { button, css, type App } from '../journeyApp';
import { chooseOption } from '../journeyKeys';
import { runFromPalette } from './support';

export type JourneyLocale = 'en' | 'es';
type Key = Parameters<typeof translate>[1];
export type Ui = (key: Key, values?: Record<string, string | number>) => string;

/** ZPLC_JOURNEY_LOCALE: en (the default) or es; anything else is an error, never a run in a language nobody asked for. */
export function journeyLocale(env: Record<string, string | undefined> = process.env): JourneyLocale {
  const wanted = env.ZPLC_JOURNEY_LOCALE ?? 'en';
  if (wanted !== 'en' && wanted !== 'es') throw new Error(`ZPLC_JOURNEY_LOCALE=${wanted} must be en or es`);
  return wanted;
}

/** True when `text` holds `template` of the catalogue with each `{marker}` filled by some text. */
export function matchesTemplate(text: string, template: string): boolean {
  const pattern = template
    .split(/\{\w+\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.+?');
  return new RegExp(pattern).test(text);
}

export interface Persona {
  /** The language of the run. */
  readonly locale: JourneyLocale;
  /** A text of the catalogue in the language the interface shows now: English until the person switched it. */
  ui: Ui;
  /** Under es, opens Preferences from the palette and chooses Español; under en it does nothing. */
  speakChosenLanguage(): Promise<void>;
  /** Runs a command from the palette by its title in the language shown. */
  palette(command: string, titleKey: Key): Promise<void>;
  openFolder(folder: string): Promise<void>;
  closeProject(): Promise<void>;
  openFileInEditor(path: string): Promise<void>;
  runTests(id?: string): Promise<void>;
}

export function persona(app: App, locale: JourneyLocale = journeyLocale()): Persona {
  let shown: JourneyLocale = 'en';
  const ui: Ui = (key, values) => translate(shown, key, values);
  const palette = (command: string, titleKey: Key) => runFromPalette(app, command, ui(titleKey));
  return {
    locale,
    ui,
    palette,
    async speakChosenLanguage() {
      if (locale === shown) return;
      await palette('file.preferences', 'command.file.preferences');
      await app.until('the language of Preferences', async () => (await app.visible(css('[data-setting="language"]'))) || undefined);
      await chooseOption(app, '[data-setting="language"]', translate(locale, `preferences.language.${locale}`));
      const heading = translate(locale, 'preferences.heading');
      await app.until(
        `Preferences to read ${heading}`,
        async () =>
          (await app.eval<string>(`document.querySelector('#app-preferences-heading')?.textContent ?? ''`)) === heading || undefined,
      );
      shown = locale;
    },
    async openFolder(folder) {
      app.answer(folder);
      await app.click(button(ui('welcome.open.title'), 'contains'), 'the Open project button');
      await app.until('the workbench', async () => (await app.visible(css('[role="toolbar"]'))) || undefined);
    },
    async closeProject() {
      await palette('file.closeProject', 'command.file.closeProject');
      await app.until('the Welcome screen', async () => (await app.visible(button(ui('welcome.open.title'), 'contains'))) || undefined);
    },
    async openFileInEditor(path) {
      await app.click(css('[data-activity="project"]'), 'the Project activity of the rail');
      await app.click(css(`[aria-label=${JSON.stringify(ui('navigator.mode.label'))}] button:nth-of-type(2)`), 'the Files mode');
      const treeItem = (id: string) => css(`[role="treeitem"][data-tree-node-id="${id}"]`);
      await app.until('the src folder in the tree', async () => (await app.visible(treeItem('dir:src'))) || undefined);
      if (await app.eval(`${treeItem('dir:src')}.getAttribute('aria-expanded') === 'false'`)) await app.click(treeItem('dir:src'));
      await app.click(treeItem(`file:${path}`), `${path} in the tree`);
      // a file that is already open shows its tab again when another document (Preferences) took the editor area
      const openTab = css(`[id="editor-tab-file:${path}"]`);
      if (await app.visible(openTab)) await app.click(openTab, `the tab of ${path}`);
      await app.until(
        `${path} to be the open document`,
        async () => (await app.eval<boolean>(`${openTab}?.getAttribute('aria-selected') === 'true'`)) || undefined,
      );
    },
    async runTests(id = 'belt-to-sensor') {
      await app.click(css('[data-activity="tests"]'), 'the Tests activity');
      await app.until('the tests list', async () => (await app.visible(css('[data-test-row]'))) || undefined);
      const run = button(ui('u2Tests.runOne', { id }));
      await app.until(`Run ${id}`, async () => (await app.clickable(run)) || undefined);
      await app.click(run, `Run ${id}`);
    },
  };
}
