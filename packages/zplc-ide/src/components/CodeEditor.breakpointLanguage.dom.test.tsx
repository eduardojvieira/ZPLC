import { afterAll, describe, expect, it, mock } from 'bun:test';
import { useEffect } from 'react';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';
import type { FileTreeNode } from '../types';

// UXV F-091: the hover of a breakpoint dot in the ST and IL editor is in the interface language, also after the language changes
// while the dot is shown (no new sync, no new edit).
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();

/** A value that is a function, a constructor and an object with any member, each another such value (the parts of Monaco not read). */
const anything = (own: Record<string, unknown> = {}): unknown =>
  new Proxy(function stub() {}, {
    apply: () => anything(),
    construct: () => anything() as object,
    get: (_, key) => {
      if (key in own) return own[key as string];
      if (key === 'getLanguages' || key === 'getModels') return () => [];
      if (key === Symbol.iterator || key === Symbol.toPrimitive || key === 'then' || key === 'KeyCode') return undefined;
      return anything();
    },
  });

const SOURCE_TEXT = 'PROGRAM Main\nEND_PROGRAM\n';

interface Decoration {
  options: { glyphMarginHoverMessage?: { value: string } };
}
/** Every set of decorations the editor gave Monaco, the last one last. */
const drawn: Decoration[][] = [];

function FakeMonaco({ onMount }: { onMount: (...args: unknown[]) => void }) {
  useEffect(() => {
    const model = anything({
      uri: { path: '/src/Main.st' },
      getLineCount: () => 10,
      getLineMaxColumn: () => 20,
      getValue: () => SOURCE_TEXT,
    });
    const editor = anything({
      getModel: () => model,
      deltaDecorations: (_old: unknown, next: Decoration[]) => {
        drawn.push(next);
        return [];
      },
    });
    onMount(editor, anything({ Range: class {} }));
  }, []);
  return <textarea aria-label="code" />;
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
const { useAppSettings } = await import('../store/useAppSettings');
const { translatorFor } = await import('../i18n');
const { CodeEditor } = await import('./CodeEditor');

const ID = 'file:src/Main.st';
const SOURCE = SOURCE_TEXT;
const tree: FileTreeNode = {
  id: 'root',
  name: 'P',
  type: 'directory',
  path: '',
  children: [{ id: ID, name: 'Main.st', type: 'file', path: 'src/Main.st', language: 'ST' }],
};
const hover = () => drawn.at(-1)?.find((d) => d.options.glyphMarginHoverMessage)?.options.glyphMarginHoverMessage?.value;

describe('the hover of a breakpoint dot follows the interface language (UXV F-091)', () => {
  it('F-091 a language switch redraws the hover in the new language', async () => {
    useAppSettings.getState().update({ language: 'en' });
    dom.patchStore(useIDEStore, {
      fileTree: tree,
      loadedFiles: new Map([[ID, { id: ID, name: 'Main.st', path: 'src/Main.st', content: SOURCE }]]),
    } as never);
    useIDEStore.getState().toggleBreakpoint(ID, 2);
    useIDEStore.getState().setBreakpointsInactiveReason('why');
    dom.render(<CodeEditor fileId={ID} content={SOURCE} language="ST" onChange={() => undefined} />);
    await dom.waitFor(() => expect(hover()).toBe(translatorFor('en').t('debugger.breakpointAtInactive', { line: 2, reason: 'why' })));
    dom.act(() => useAppSettings.getState().update({ language: 'es' }));
    await dom.waitFor(() => expect(hover()).toBe(translatorFor('es').t('debugger.breakpointAtInactive', { line: 2, reason: 'why' })));
    useAppSettings.getState().update({ language: 'en' });
  });
});
