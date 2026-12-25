/**
 * The warnings of a build that passed, from the files on the disk to Problems, beside what the live check says of the same text: each is
 * there once, in both languages, and an edit leaves no row about what is no longer so.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { toWorkspaceCompileEnvelope } = await import('../../electron/ipcHandlers');
const { compilerCompile } = await import('../cli/toolApi');
const { liveDiagnostics } = await import('../langsvc/liveDiagnostics');
const { setCurrentProject } = await import('../langsvc/session');
const { buildOptionsOf } = await import('../project/buildOptions');
const { useIDEStore } = await import('../store/useIDEStore');
const { useNotifications } = await import('../store/notifications');
const { useAppSettings } = await import('../store/useAppSettings');
const { usePlantMapProblems } = await import('../plant/ui/plantMapProblems');
const { Console } = await import('./Console');
const { Toolbar } = await import('./Toolbar');

const MAIN = [
  'PROGRAM Main',
  'VAR',
  '  lamp AT %Q0.0 : BOOL;',
  '  Old : INT;',
  '  big : DINT;',
  '  small : INT;',
  'END_VAR',
  '  big := 0xFF;',
  '  small := big;',
  '  lamp := small > 1;',
  '  WATCHDOG_RESET();',
  '  RETURN;',
  '  lamp := FALSE;',
  'END_PROGRAM',
  '',
].join('\n');
const HELPER = 'FUNCTION Twice : INT\nVAR_INPUT In : INT; END_VAR\nVAR Lost : INT; END_VAR\n  Twice := In * 2;\nEND_FUNCTION\n';
const LADDER = JSON.stringify({
  name: 'Idle',
  version: '1.0.0',
  variables: { local: [], inputs: [], outputs: [] },
  rungs: [
    {
      id: 'rung_1',
      number: 1,
      comment: '',
      gridConfig: { cols: 1, rows: 1, cellWidth: 80, cellHeight: 60 },
      grid: [[{ element: null, hasWire: true }]],
      branches: [],
    },
  ],
});
const FILES = { 'src/Main.st': MAIN, 'src/Helper.st': HELPER, 'src/Idle.ld.json': LADDER, 'lib/Extra.st': HELPER };
const task = (name: string, program: string, priority: number) => ({
  name,
  trigger: 'cyclic',
  interval_ms: 10,
  priority,
  programs: [program],
});
const config = (compiler: object = {}) => ({
  schemaVersion: 2,
  name: 'P',
  version: '1.0.0',
  tasks: [task('Main', 'Main.st', 1), task('Idle', 'Idle.ld', 2)],
  compiler: { optimization: 'size', ...compiler },
});

let root: string;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'zplc-build-warnings-'));
  for (const folder of ['src', 'lib']) mkdirSync(join(root, folder));
  for (const [path, content] of Object.entries(FILES)) writeFileSync(join(root, path), content);
});
afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI; // the next file of the process finds no half bridge
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** The live check of the project with src/Main.st as it is in the editor. */
const live = (main: string, compiler: object = {}) => {
  const { projectSession, compilerRunId } = useIDEStore.getState();
  const files = [
    { path: 'src/Main.st', content: main },
    { path: 'src/Helper.st', content: HELPER },
  ];
  setCurrentProject(files, 0);
  const { reportWarnings } = buildOptionsOf(config(compiler) as never);
  const diagnostics = liveDiagnostics(files, 'src/Main.st', { reportWarnings });
  return dom.act(async () =>
    useIDEStore.setState({
      stBufferDiagnostics: { projectSession, compilerRunId, fileId: 'main', file: 'src/Main.st', diagnostics },
    }),
  );
};
/** Opens the project and builds it with the button, as a person does. */
async function build(locale: 'en' | 'es', compiler: object = {}) {
  writeFileSync(join(root, 'zplc.json'), JSON.stringify(config(compiler)));
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    isElectron: true,
    workspaceTests: { compile: async () => toWorkspaceCompileEnvelope(await compilerCompile(root)), cancel: async () => undefined },
  };
  const node = (path: string, language: string) => ({ id: path, name: path.split('/').at(-1), path, type: 'file', language });
  const main = { id: 'main', name: 'Main.st', path: 'src/Main.st', content: MAIN, language: 'ST', isModified: false };
  useNotifications.getState().clear();
  useAppSettings.getState().update({ language: locale });
  dom.patchStore(usePlantMapProblems, { problems: [], built: [] });
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    isConsoleCollapsed: false,
    activeConsoleTab: 'problems' as never,
    consoleEntries: [],
    compilerMessages: [],
    directoryHandle: null,
    activeFileId: 'main',
    loadedFiles: new Map([['main', main]]) as never,
    fileTree: {
      id: '',
      name: 'p',
      path: '',
      type: 'directory',
      children: [node('src/Main.st', 'ST'), node('src/Helper.st', 'ST'), node('src/Idle.ld.json', 'LD'), node('lib/Extra.st', 'ST')],
    } as never,
    stBufferDiagnostics: null,
    workspaceScenarioLink: { workspaceId: 'w1', projectSession: useIDEStore.getState().projectSession },
    projectConfig: config(compiler) as never,
    projectConfigDirty: false,
  });
  const view = dom.render(
    <>
      <Toolbar debugController={{} as never} />
      <Console />
    </>,
    { locale },
  );
  await view.user.click(dom.screen.getByRole('button', { name: new RegExp(dom.tFor(locale)('toolbar.build.label')) }));
  await view.user.click(dom.screen.getAllByRole('menuitem')[0]!);
  await dom.waitFor(() => expect(useNotifications.getState().items.some(({ status }) => status === 'success')).toBe(true));
  return view;
}
const shown = () => dom.screen.getByRole('tabpanel').textContent!;
const times = (words: string) => shown().split(words).length - 1;
/** The file and line of each warning on the screen, from the text of its row. */
const count = (locale: 'en' | 'es') => Number(new RegExp(locale === 'en' ? '(\\d+) warning' : '(\\d+) advertencia').exec(shown())![1]);

describe('the warnings of a build that passed', () => {
  const CODES = [
    'OPTION_IGNORED zplc.json',
    'SOURCE_NOT_COMPILED lib/Extra.st',
    'DIAGRAM_INCOMPLETE src/Idle.ld.json',
    'UNUSED_VARIABLE src/Helper.st',
    'UNUSED_VARIABLE src/Main.st',
    'NON_IEC_HEX_LITERAL src/Main.st',
    'IMPLICIT_NARROWING src/Main.st',
    'WATCHDOG_RESET_NO_EFFECT src/Main.st',
    'UNREACHABLE_STATEMENT src/Main.st',
  ];

  it.each(['en', 'es'] as const)(
    'are all in Problems in %s, once each, with the live check on, and the build is a right one',
    async (locale) => {
      await build(locale);
      const { compilerMessages, consoleEntries } = useIDEStore.getState();
      expect(compilerMessages.map(({ code, file }) => `${code} ${file}`).sort()).toEqual([...CODES].sort());
      expect(compilerMessages.every(({ type }) => type === 'warning')).toBe(true);
      expect(count(locale)).toBe(CODES.length);
      const before = shown();
      await live(MAIN);
      expect(useIDEStore.getState().stBufferDiagnostics!.diagnostics.length).toBeGreaterThan(5);
      expect(shown()).toBe(before); // nothing is said again, and no row moves under the pointer
      if (locale === 'es') expect(shown()).not.toMatch(/\b(the|is|never|does not)\b/);
      // the result is the one of a build that passed; Output says that there are warnings, once
      const { items } = useNotifications.getState();
      expect(items.filter(({ kind }) => kind === 'build').map(({ status, title }) => [status, title])).toEqual([
        ['success', dom.tFor(locale)('toolbarMsg.buildSucceeded')],
      ]);
      expect(consoleEntries.filter(({ type }) => type === 'warning')).toHaveLength(1);
      expect(consoleEntries.filter(({ type }) => type === 'error')).toEqual([]);
    },
  );

  it('are not said twice after the language changes', async () => {
    await build('en');
    await live(MAIN);
    await dom.act(async () => useAppSettings.getState().update({ language: 'es' }));
    expect(times("'Old'")).toBe(1);
    expect(useIDEStore.getState().compilerMessages).toHaveLength(CODES.length);
  });

  it('follow the text: one that was corrected goes, one that moved is on its new line, and the others stay', async () => {
    await build('en');
    await live(MAIN.replace('  Old : INT;\n', ''));
    expect(times("'Old'")).toBe(0);
    expect(count('en')).toBe(CODES.length - 1);
    expect(shown()).toContain('src/Main.st:10:3'); // WATCHDOG_RESET was on line 11, and a line above it went
    expect(shown()).not.toContain('src/Main.st:11:3');
    for (const other of ['zplc.json', 'lib/Extra.st', 'src/Idle.ld.json', "'Lost'"]) expect(shown()).toContain(other);
    // while the text has an error the live check gives no warnings: those of the build are there
    await live(MAIN.replace('big := 0xFF;', 'big := ;'));
    expect(times("'Old'")).toBe(1);
    // with no Structured Text file on the screen there is no live check
    await dom.act(async () => useIDEStore.setState({ stBufferDiagnostics: null }));
    expect(count('en')).toBe(CODES.length);
  });

  it('are none, live too, in a project that asked for none', async () => {
    await build('en', { warnings: 'none' });
    await live(MAIN, { warnings: 'none' });
    expect(useIDEStore.getState().compilerMessages).toEqual([]);
    expect(count('en')).toBe(0);
    expect(useIDEStore.getState().consoleEntries.filter(({ type }) => type === 'warning')).toEqual([]);
  });

  it('lead to their place from a row of the live check too, which is what an edit leaves', async () => {
    const { user } = await build('en');
    await dom.act(async () => useIDEStore.setState({ compilerMessages: [] })); // an edit takes the results of the build away
    await live(MAIN.replace('  Old : INT;\n', ''));
    const gone: unknown[] = [];
    dom.patchStore(useIDEStore, { navigateToCompilerDiagnostic: (async (...place: unknown[]) => void gone.push(place)) as never });
    await user.click(dom.screen.getByRole('button', { name: /'Lost'/ }));
    dom.screen.getByRole('button', { name: /WATCHDOG_RESET/ }).focus();
    await user.keyboard('{Enter}');
    expect(gone).toEqual([
      ['src/Helper.st', 3, 5],
      ['src/Main.st', 10, 3],
    ]);
  });

  it('lead to their place', async () => {
    const { user } = await build('en');
    const gone: unknown[] = [];
    dom.patchStore(useIDEStore, { navigateToCompilerDiagnostic: (async (...place: unknown[]) => void gone.push(place)) as never });
    for (const words of [/'Lost'/, /lib\/Extra\.st/, /Rung/]) await user.click(dom.screen.getByRole('button', { name: words }));
    expect(gone).toEqual([
      ['src/Helper.st', 3, 5],
      ['lib/Extra.st', 1, 1],
      ['src/Idle.ld.json', 1, 1],
    ]);
  });
});
