import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createProjectFiles } from '../../electron/projectFiles';
import { PROJECT_FILES_CHANNEL } from '../../electron/projectFilesProtocol';
import { createRecentProjects } from '../../electron/recentProjects';

import { setupDom } from '../../src/test/dom';
import { css, type App } from '../journeyApp';
import { editorLoaded, journeyLocale, keysOf, matchesTemplate, persona } from './persona';

await setupDom();

/** An application that fails the test the moment a step touches it. */
const untouchable = new Proxy({} as App, {
  get: (_, name) => () => {
    throw new Error(`the persona touched the app (${String(name)})`);
  },
});

describe('the persona of the golden journeys speaks the language of the run', () => {
  test('the language of a run is ZPLC_JOURNEY_LOCALE, English when it is unset, and an unknown one is refused', () => {
    expect(journeyLocale({})).toBe('en');
    expect(journeyLocale({ ZPLC_JOURNEY_LOCALE: 'es' })).toBe('es');
    expect(journeyLocale({ ZPLC_JOURNEY_LOCALE: 'en' })).toBe('en');
    expect(() => journeyLocale({ ZPLC_JOURNEY_LOCALE: 'fr' })).toThrow('ZPLC_JOURNEY_LOCALE=fr must be en or es');
  });

  test('the expected texts come from the catalogue of the language the interface shows', async () => {
    const english = persona(untouchable, '/no-root', 'en');
    expect(english.ui('welcome.open.title')).toBe('Open project');
    // an English run switches nothing
    await english.speakChosenLanguage();
    expect(english.ui('u2Tests.runOne', { id: 'belt-to-sensor' })).toBe('Run belt-to-sensor');

    // a Spanish run speaks English until it has switched the language in Preferences
    const spanish = persona(untouchable, '/no-root', 'es');
    expect(spanish.locale).toBe('es');
    expect(spanish.ui('welcome.open.title')).toBe('Open project');
  });

  test('a text with a value is matched against its template, in the language of the template only', () => {
    expect(matchesTemplate('La conexión funciona (12 ms).', 'La conexión funciona ({ms} ms).')).toBe(true);
    expect(matchesTemplate('Prueba: La conexión funciona (7 ms). Listo', 'La conexión funciona ({ms} ms).')).toBe(true);
    expect(matchesTemplate('The connection works (12 ms).', 'La conexión funciona ({ms} ms).')).toBe(false);
    expect(matchesTemplate('La conexión funciona ( ms).', 'La conexión funciona ({ms} ms).')).toBe(false);
  });
});

describe('a program counts as open once its editor has finished loading', () => {
  const page = (html: string, path: string) => {
    document.body.innerHTML = html;
    return editorLoaded(document, path);
  };
  const tab = (path: string) => `<div role="tab" id="editor-tab-file:${path}" aria-selected="true"></div>`;
  const panel = (inside: string) => `<div id="editor-panel">${inside}</div>`;
  const loading = '<div role="status">Cargando el editor…</div>';
  const lines = (text: string) => `<div class="monaco-editor"><div class="view-line">${text}</div></div>`;

  test('a text program is open when its lines show and nothing says the editor is loading', () => {
    expect(page(tab('src/FirstBlink.st') + panel(lines('PROGRAM FirstBlink')), 'src/FirstBlink.st')).toBe(true);
    expect(page(tab('src/FirstBlink.st') + panel(loading), 'src/FirstBlink.st')).toBe(false);
    expect(page(tab('src/FirstBlink.st') + panel(lines('&nbsp;')), 'src/FirstBlink.st')).toBe(false);
    expect(page(tab('src/Other.st') + panel(lines('PROGRAM Other')), 'src/FirstBlink.st')).toBe(false);
  });

  test('a diagram is open when its editor shows, even with no rung yet', () => {
    expect(page(tab('src/Belt.ld.json') + panel('<div data-ld-toolbox></div>'), 'src/Belt.ld.json')).toBe(true);
    expect(page(tab('src/Mix.fbd.json') + panel('<div class="react-flow"></div>'), 'src/Mix.fbd.json')).toBe(true);
    expect(page(tab('src/Belt.ld.json') + panel(loading), 'src/Belt.ld.json')).toBe(false);
  });
});

describe('a text on screen is traced back to its catalogue key', () => {
  test('a plain text and a text with a value both find their key in the language shown', () => {
    expect(keysOf('Una prueba falló una comprobación', 'es')).toContain('notices.tests.assertion');
    expect(keysOf('La conexión funciona (12 ms).', 'es')).toEqual(['assistant.test.ok']);
    expect(keysOf('La conexión funciona (12 ms).', 'en')).toEqual([]);
  });
});

describe('a project opens the same way on the development host and on the packaged app', () => {
  test('from Recent projects: the folder put first in the recent projects, the window loaded again, its entry clicked', async () => {
    const root = mkdtempSync(join(tmpdir(), 'persona-'));
    const project = mkdtempSync(join(root, 'project-'));
    mkdirSync(join(root, 'profile'));
    const kept = { id: 'k', path: '/elsewhere', lastOpenedAt: 1 };
    writeFileSync(join(root, 'profile', 'zplc-recent-projects.v1.json'), JSON.stringify({ schemaVersion: 1, projects: [kept] }));
    const done: string[] = [];
    const app = {
      reload: async () => void done.push('Page.reload'),
      answer: () => {
        throw new Error('the persona used the folder dialog hook');
      },
      click: async (target: string) => void done.push(target),
      until: async () => true,
      visible: async () => true,
      note: () => undefined,
    } as unknown as App;
    await persona(app, root, 'en').openFolder(project);
    const id = createHash('sha256').update(realpathSync.native(project), 'utf8').digest('hex');
    const recent = JSON.parse(readFileSync(join(root, 'profile', 'zplc-recent-projects.v1.json'), 'utf8'));
    expect(recent.projects.map((entry: { id: string }) => entry.id)).toEqual([id, 'k']);
    expect(done[0]).toBe('Page.reload');
    expect(done[1]).toBe(css(`[data-recent-project="${id}"] button`));
  });

  // Red only on Windows, where the temp folder has an 8.3 name (RUNNER~1) that the application's realpath expands.
  test('the application finds the entry it was given available', async () => {
    const root = mkdtempSync(join(tmpdir(), 'persona-'));
    const project = mkdtempSync(join(root, 'project-'));
    const app = { reload: async () => {}, click: async () => {}, until: async () => true } as unknown as App;
    await persona(app, root, 'en').openFolder(project);
    const files = createProjectFiles(
      async () => null,
      () => createRecentProjects(join(root, 'profile')),
    );
    const listed = await files.handle(1, PROJECT_FILES_CHANNEL.listRecent, []);
    expect(listed).toMatchObject({ ok: true, value: [{ available: true }] });
  });
});
