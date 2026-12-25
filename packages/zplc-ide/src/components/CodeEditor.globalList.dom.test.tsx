/** No build reads a .gvl file: with one open, no editor takes its variables as declared, so that the editor and Build say the same. */
import { afterAll, describe, expect, it, mock } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
await mock.module('@monaco-editor/react', () => ({
  default: () => null,
  Editor: () => null,
  DiffEditor: () => null,
  loader: { config: () => undefined, init: () => Promise.resolve(undefined) },
}));
afterAll(async () => {
  await stubMonaco();
});

const { useIDEStore } = await import('../store/useIDEStore');
const { useProjectSources } = await import('../store/projectSources');
const { setCurrentProject } = await import('../langsvc/session');
const { collectProjectBlocks, collectProjectTypes } = await import('../models/projectBlocks');
const { collectProjectGlobals } = await import('../models/projectGlobals');
const { openProjectFiles } = await import('../editors/useProjectBlocks');
const { CodeEditor } = await import('./CodeEditor');

const MAIN = 'PROGRAM Main\nVAR lamp AT %Q0.0 : BOOL; END_VAR\n    lamp := SystemReady;\nEND_PROGRAM\n';
const LIST =
  'VAR_GLOBAL\n    SystemReady : BOOL := FALSE;\nEND_VAR\nTYPE Kind : (Red, Green); END_TYPE\n' +
  'FUNCTION_BLOCK Spare\nVAR x : BOOL; END_VAR\nx := TRUE;\nEND_FUNCTION_BLOCK\n';

/** The project with src/Main.st and this second file, both open. */
function open(name: string) {
  const file = (path: string, content: string) => ({ id: path, name: path.slice(4), path, content, language: 'ST', isModified: false });
  const files = [file('src/Main.st', MAIN), file(`src/${name}`, LIST)];
  setCurrentProject([{ path: 'src/Main.st', content: MAIN }], 0);
  dom.patchStore(useProjectSources, { sources: [], declarations: [] });
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    projectSession: 0,
    loadedFiles: new Map(files.map((each) => [each.id, each])),
    activeFileId: 'src/Main.st',
    stBufferDiagnostics: null,
  } as never);
}
const live = async (id: string, content: string) => {
  useIDEStore.setState({ activeFileId: id });
  const view = dom.render(<CodeEditor fileId={id} content={content} language="ST" onChange={() => undefined} />);
  await dom.act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  const said = useIDEStore.getState().stBufferDiagnostics?.diagnostics.map(({ message }) => message);
  view.unmount();
  return said;
};

describe('an open .gvl file', () => {
  it('declares nothing for the diagrams, and a .st file of src does', () => {
    const declared = () => {
      const files = openProjectFiles();
      const named = [...collectProjectGlobals(files), ...collectProjectBlocks(files)].map(({ name }) => name);
      return [...named, ...collectProjectTypes(files)];
    };
    open('globals.gvl');
    expect(declared()).toEqual([]);
    open('globals.st');
    expect(declared()).toEqual(expect.arrayContaining(['SystemReady', 'Spare', 'Kind']));
  });

  it('declares nothing for the program that is being written, and a .st file of src does', async () => {
    open('globals.gvl');
    expect(await live('src/Main.st', MAIN)).toEqual([expect.stringContaining('SystemReady')]);
    open('globals.st');
    expect(await live('src/Main.st', MAIN)).toEqual([]);
  });

  it('is not checked against the project: its text can be in both files while it is moved', async () => {
    open('globals.gvl');
    setCurrentProject([{ path: 'src/globals.st', content: LIST }], 0);
    expect(await live('src/globals.gvl', LIST)).toBeUndefined();
  });
});
