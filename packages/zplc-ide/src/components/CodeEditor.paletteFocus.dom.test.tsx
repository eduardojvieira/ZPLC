import { afterAll, describe, expect, it, mock } from 'bun:test';
import { useEffect, useRef } from 'react';
import { isFocused, setupDom, stubMonaco, stubProjectLoader } from '../test/dom';
import type { FileTreeNode } from '../types';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();

/**
 * A value that is both a function and an object with any member, each of them another such value: the parts of Monaco the
 * code editor touches and this test does not read. A list of languages or of models is empty.
 */
const anything = (own: Record<string, unknown> = {}): unknown =>
  new Proxy(() => anything(), {
    get: (_, key) => {
      if (key in own) return own[key as string];
      if (key === 'getLanguages' || key === 'getModels') return () => [];
      if (key === Symbol.iterator || key === Symbol.toPrimitive || key === 'then' || key === 'KeyCode') return undefined;
      return anything();
    },
  });

/**
 * Monaco needs a browser engine; here the editor is a text area that edits the file as Monaco would. Its `focus()` is the
 * real thing, so a late focus call from the code editor takes the keyboard as it does in the app.
 */
interface FakeMonacoProps {
  value: string;
  onChange: (value: string) => void;
  onMount: (...args: unknown[]) => void;
}
function FakeMonaco({ value, onChange, onMount }: FakeMonacoProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const model = anything({ uri: { path: '/src/Debounce.st' }, getLineCount: () => 10, getLineMaxColumn: () => 20 });
    onMount(anything({ getModel: () => model, focus: () => area.current?.focus() }), anything());
  }, []);
  return <textarea aria-label="code" ref={area} value={value} onChange={(event) => onChange(event.target.value)} />;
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
const { useProjectSources } = await import('../store/projectSources');
const { CommandPalette } = await import('../commands/CommandPalette');
const { openPalette, closeSurfaces } = await import('../commands/surfaces');
const { CodeEditor } = await import('./CodeEditor');

const ID = 'file:src/Debounce.st';
const SOURCE = 'FUNCTION_BLOCK Debounce\nEND_FUNCTION_BLOCK\n';
const tree: FileTreeNode = {
  id: 'root',
  name: 'P',
  type: 'directory',
  path: '',
  children: [{ id: ID, name: 'Debounce.st', type: 'file', path: 'src/Debounce.st', language: 'ST' }],
};

/**
 * The project with Debounce.st, whose opening (a read from the disk) finishes when the test says so: on a slow machine
 * it finishes after the person has already pressed the next keys.
 */
function prepare() {
  const edits: string[] = [];
  let finish = (): void => undefined;
  dom.patchStore(useIDEStore, {
    directoryHandle: null,
    fileTree: tree,
    loadedFiles: new Map([[ID, { id: ID, name: 'Debounce.st', path: 'src/Debounce.st', content: SOURCE }]]),
    compilerNavigationTarget: null,
    navigateToCompilerDiagnostic: (file: string, line: number, column: number) =>
      new Promise<boolean>((resolve) => {
        finish = () => {
          useIDEStore.setState({ compilerNavigationTarget: { file, line, column } });
          resolve(true);
        };
      }),
  } as never);
  dom.patchStore(useProjectSources, { declarations: [] });
  const view = dom.render(
    <>
      <button type="button">Opener</button>
      <CodeEditor fileId={ID} content={SOURCE} language="ST" onChange={(value) => edits.push(value)} />
      <CommandPalette />
    </>,
  );
  return { ...view, edits, finish: () => dom.act(() => finish()) };
}

/** Opens the palette from the opener button and chooses Debounce.st, as a person does with the keyboard. */
async function chooseDebounce(user: ReturnType<typeof prepare>['user']) {
  dom.screen.getByRole('button', { name: 'Opener' }).focus();
  dom.act(() => openPalette());
  await user.type(dom.screen.getByRole('combobox'), 'Debounce.st');
  await user.keyboard('{Enter}');
  await dom.waitFor(() => expect(dom.screen.queryByRole('combobox')).toBeNull());
  await dom.settle();
}

describe('the command palette keeps the typing focus over a code editor', () => {
  it('a file opened through the palette that takes the focus late does not take it from the palette opened again', async () => {
    const { user, edits, finish } = prepare();
    await chooseDebounce(user);
    dom.act(() => openPalette());
    const input = dom.screen.getByRole('combobox');
    expect(isFocused(input)).toBe(true);
    // The file finishes opening now, and the editor moves its cursor to the place that was chosen.
    finish();
    await dom.settle();
    await user.keyboard('Editor font size');
    expect(isFocused(dom.screen.getByRole('combobox'))).toBe(true);
    expect((dom.screen.getByRole('combobox') as HTMLInputElement).value).toBe('Editor font size');
    expect(edits).toEqual([]);
    dom.act(() => closeSurfaces());
  });

  it('a file opened through the palette takes the focus when nothing else is open', async () => {
    const { user, finish } = prepare();
    await chooseDebounce(user);
    finish();
    await dom.settle();
    expect(isFocused(dom.screen.getByRole('textbox', { name: 'code' }))).toBe(true);
  });

  it('Escape closes the palette and gives the focus back to where it was', async () => {
    const { user } = prepare();
    const opener = dom.screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    dom.act(() => openPalette());
    expect(isFocused(dom.screen.getByRole('combobox'))).toBe(true);
    await user.keyboard('{Escape}');
    expect(dom.screen.queryByRole('combobox')).toBeNull();
    expect(isFocused(opener)).toBe(true);
  });
});
