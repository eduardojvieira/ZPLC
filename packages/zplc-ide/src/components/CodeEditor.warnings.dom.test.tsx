/**
 * A warning that the build and the live check both give is marked once in the text, and a project that asked for no warnings has none live.
 */
import { afterAll, describe, expect, it, mock } from 'bun:test';
import { useEffect } from 'react';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();

/** Any member of Monaco that this test does not read. */
const anything = (own: Record<string, unknown> = {}): unknown =>
  new Proxy(() => anything(), {
    get: (_, key) => {
      if (key in own) return own[key as string];
      if (key === 'getLanguages' || key === 'getModels') return () => [];
      if (key === Symbol.iterator || key === Symbol.toPrimitive || key === 'then' || key === 'KeyCode') return undefined;
      return anything();
    },
  });
/** The messages marked now, by who marked them. */
const marked = new Map<string, string[]>();
const model = anything({
  uri: { path: '/0/file:src/Main.st' },
  getLineCount: () => 20,
  getLineMaxColumn: () => 80,
  isDisposed: () => false,
});
const monaco = anything({
  MarkerSeverity: { Error: 8, Warning: 4, Info: 2 },
  editor: anything({
    getModels: () => [model],
    setModelMarkers: (_: unknown, owner: string, markers: Array<{ message: string }>) =>
      void marked.set(
        owner,
        markers.map(({ message }) => message),
      ),
  }),
});
function FakeMonaco({ onMount }: { onMount: (...args: unknown[]) => void }) {
  useEffect(() => onMount(anything({ getModel: () => model }), monaco), [onMount]);
  return null;
}
await mock.module('@monaco-editor/react', () => ({
  default: FakeMonaco,
  Editor: FakeMonaco,
  DiffEditor: () => null,
  loader: { config: () => undefined, init: () => Promise.resolve(undefined) },
}));
afterAll(async () => {
  await stubMonaco();
});

const { useIDEStore } = await import('../store/useIDEStore');
const { setCurrentProject } = await import('../langsvc/session');
const { CodeEditor } = await import('./CodeEditor');

const MAIN = 'PROGRAM Main\nVAR\n  Old : INT;\nEND_VAR\nEND_PROGRAM\n';
const UNUSED = "The variable 'Old' of PROGRAM Main is declared and never used";
const NOT_RUN = "The program 'Main' is not compiled, so its code was not checked: no task runs it";

async function show(compiler: object) {
  marked.clear();
  const at = { type: 'warning', file: 'src/Main.st', column: 3, timestamp: new Date() } as const;
  setCurrentProject([{ path: 'src/Main.st', content: MAIN }], 0);
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    projectSession: 0,
    projectConfig: { schemaVersion: 2, name: 'P', version: '1.0.0', tasks: [], compiler } as never,
    loadedFiles: new Map([['main', { id: 'main', name: 'Main.st', path: 'src/Main.st', content: MAIN, language: 'ST' }]]) as never,
    activeFileId: 'main',
    stBufferDiagnostics: null,
    compilerMessages: [
      { ...at, code: 'UNUSED_VARIABLE', message: UNUSED, line: 3 },
      { ...at, code: 'SOURCE_NOT_COMPILED', message: NOT_RUN, line: 1 },
    ] as never,
  });
  dom.render(<CodeEditor fileId="main" content={MAIN} language="ST" onChange={() => undefined} />, { locale: 'en' });
  const all = () => [...marked.values()].flat();
  expect(all().sort()).toEqual([NOT_RUN, UNUSED].sort()); // before the live check: what the build said
  await dom.act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  return all();
}

describe('the warnings in the text of a program', () => {
  it('are marked once when the build and the live check give the same, and what only the build knows stays', async () => {
    expect((await show({})).sort()).toEqual([NOT_RUN, UNUSED].sort());
  });

  it('are not given by the live check of a project that asked for none', async () => {
    await show({ warnings: 'none' });
    expect(useIDEStore.getState().stBufferDiagnostics!.diagnostics).toEqual([]);
  });
});
