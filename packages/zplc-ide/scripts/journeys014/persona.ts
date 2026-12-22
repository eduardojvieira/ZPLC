/**
 * The person of the golden journeys 4 and 5 of spec 014, in the language of the run (owner L1366 item 2: every step in en and es).
 *
 *   ZPLC_JOURNEY_LOCALE=en|es       the language the person works in; English when unset
 *
 * Under es the person first switches the language in Preferences (on the Welcome screen, before any project, so that nothing on screen
 * was written in English first), as a person does, and from then on finds every control and reads
 * every expected text through the catalogue of that language (src/i18n, read here on the runner side: nothing is imported into the
 * page). The steps are those of support.ts, which names its controls in English.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';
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

const templatePattern = (template: string) =>
  template
    .split(/\{\w+\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.+?');

/** True when `text` holds `template` of the catalogue with each `{marker}` filled by some text. */
export function matchesTemplate(text: string, template: string): boolean {
  return new RegExp(templatePattern(template)).test(text);
}

/**
 * The catalogue keys of a language whose text, its `{markers}` filled, is the whole of `text`: the most specific ones, those with the
 * most words of their own (a template that is all markers matches any text).
 */
export function keysOf(text: string, locale: JourneyLocale): string[] {
  const catalogue: Readonly<Record<string, string>> = locale === 'es' ? es : en;
  const own = (key: string) => catalogue[key]!.replace(/\{\w+\}/g, '').length;
  const found = Object.keys(catalogue).filter(
    // a template whose own text has no letter (`{date}, {time}`) says nothing of the language
    (key) =>
      /\p{L}/u.test(catalogue[key]!.replace(/\{\w+\}/g, '')) && new RegExp(`^${templatePattern(catalogue[key]!)}$`).test(text.trim()),
  );
  const most = Math.max(0, ...found.map(own));
  return found.filter((key) => own(key) === most);
}

/**
 * Runs in the page (injected as source): the program at `path` is the selected document and its editor has finished loading, its
 * lines shown (a text program) or its diagram editor shown, and no "Loading editor" status left in the editor area.
 */
export function editorLoaded(root: Document, path: string): boolean {
  const tab = root.getElementById(`editor-tab-file:${path}`);
  if (tab?.getAttribute('aria-selected') !== 'true' || root.querySelector('#editor-panel > [role="status"]')) return false;
  if (/\.json$/i.test(path)) return root.querySelector('[data-ld-toolbox], [data-ld-rung-id], .react-flow') !== null;
  return [...root.querySelectorAll('.monaco-editor .view-line')].some(
    (line) => !line.closest('.monaco-diff-editor') && (line.textContent ?? '').trim() !== '',
  );
}

/** How long a person waits for an editor to load before it is a finding of the product. */
export const EDITOR_LOAD_MS = 30_000;

export interface Persona {
  /** The language of the run. */
  readonly locale: JourneyLocale;
  /** A text of the catalogue in the language the interface shows now: English until the person switched it. */
  ui: Ui;
  /** Under es, opens Preferences (from the Welcome screen, or from the palette) and chooses Español; under en it does nothing. */
  speakChosenLanguage(whileShown?: () => Promise<void>): Promise<void>;
  /** Runs a command from the palette by its title in the language shown. */
  palette(command: string, titleKey: Key): Promise<void>;
  openFolder(folder: string): Promise<void>;
  closeProject(): Promise<void>;
  openFileInEditor(path: string): Promise<void>;
  runTests(id?: string): Promise<void>;
}

/**
 * The person of a journey on the app launched on `root` (its profile is `<root>/profile`, on the development host and on the packaged
 * app alike), in the language of the run.
 */
export function persona(app: App, root: string, locale: JourneyLocale = journeyLocale()): Persona {
  let shown: JourneyLocale = 'en';
  const ui: Ui = (key, values) => translate(shown, key, values);
  const palette = (command: string, titleKey: Key) => runFromPalette(app, command, ui(titleKey));
  return {
    locale,
    ui,
    palette,
    async speakChosenLanguage(whileShown) {
      if (locale === shown) return;
      // the app first: the Welcome screen, or the workbench of a project already open
      const welcome =
        (await app.until(
          'the Welcome screen or the workbench',
          async () =>
            (await app.visible(css('[data-welcome-preferences]')))
              ? 'welcome'
              : (await app.visible(css('[role="toolbar"]'))) && 'workbench',
          30_000,
        )) === 'welcome';
      if (welcome) await app.click(css('[data-welcome-preferences]'), 'Preferences on the Welcome screen');
      else await palette('file.preferences', 'command.file.preferences');
      await app.until('the language of Preferences', async () => (await app.visible(css('[data-setting="language"]'))) || undefined);
      // the person finds the field by its name: Language, in the language shown until now
      const name = await app.eval<string>(`document.querySelector('[data-setting="language"]')?.labels?.[0]?.textContent?.trim() ?? ''`);
      if (name !== ui('preferences.language')) throw new Error(`Preferences has no field named ${ui('preferences.language')}: ${name}`);
      await chooseOption(app, '[data-setting="language"]', translate(locale, `preferences.language.${locale}`));
      const heading = translate(locale, 'preferences.heading');
      await app.until(
        `Preferences to read ${heading}`,
        async () =>
          (await app.eval<string>(`document.querySelector('#app-preferences-heading')?.textContent ?? ''`)) === heading || undefined,
      );
      shown = locale;
      await whileShown?.();
      if (!welcome) return;
      await app.click(css('[data-preferences-back]'), 'Back to the Welcome screen');
      await app.until('the Welcome screen', async () => (await app.visible(button(ui('welcome.open.title'), 'contains'))) || undefined);
    },
    // the one way on both builds: from Recent projects, as a person who chose the folder earlier does (the packaged app has no folder
    // dialog hook, so the development host takes this way too and both show the same steps)
    async openFolder(folder) {
      const real = realpathSync.native(folder); // the 8.3 name of a Windows temp folder expanded, as the app does
      const id = createHash('sha256').update(real, 'utf8').digest('hex');
      const file = join(root, 'profile', 'zplc-recent-projects.v1.json');
      const kept = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { projects: Array<{ path: string }> }).projects : [];
      mkdirSync(join(root, 'profile'), { recursive: true });
      const projects = [{ id, path: real, lastOpenedAt: Date.now() }, ...kept.filter((entry) => entry.path !== real)];
      writeFileSync(file, JSON.stringify({ schemaVersion: 1, projects }));
      await app.reload();
      await app.click(css(`[data-recent-project="${id}"] button`), `the recent project ${basename(real)}`);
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
      // open means loaded: the program shown and no "Loading editor"; still loading after 30 s is a finding of the product
      await app
        .until(
          `the editor of ${path} to finish loading`,
          async () => (await app.eval<boolean>(`(${editorLoaded.toString()})(document, ${JSON.stringify(path)})`)) || undefined,
          EDITOR_LOAD_MS,
        )
        .catch(async (error: Error) => {
          const still = await app.eval<string>(`document.querySelector('#editor-panel')?.innerText.slice(0, 200) ?? 'no editor area'`);
          throw new Error(`${error.message}: after ${EDITOR_LOAD_MS / 1000} s the editor area shows ${JSON.stringify(still)}`);
        });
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
