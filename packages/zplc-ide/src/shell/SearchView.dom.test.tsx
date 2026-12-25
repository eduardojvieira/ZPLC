import { afterEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { setupDom, stubProjectLoader } from '../test/dom';
import type { FileTreeNode, ProjectFileWithHandle } from '../types';

const dom = await setupDom();
await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { pendingElementSelection, clearElementSelection } = await import('../editors/elementSelectionRequests');
const { SearchView } = await import('./SearchView');
const { lookUp, showSearch } = await import('../commands/bind/find');
const { useKeptValues } = await import('../store/useKept');
const { useReferences } = await import('../refs/useReferences');
// the stores are shared by every file of the process: the next test finds the search, with nothing typed
afterEach(() => {
  useKeptValues.setState({ session: null, values: {} });
  useReferences.getState().clear();
});

const PATH = 'src/SealIn.ld.json';
const content = readFileSync(new URL('../../projects/seal_in_ladder/src/SealIn.ld.json', import.meta.url), 'utf8');
const tree: FileTreeNode = {
  id: 'root',
  name: 'P',
  type: 'directory',
  path: '',
  children: [{ id: PATH, name: 'SealIn.ld.json', type: 'file', path: PATH, language: 'LD' }],
};

function prepare(): Array<[string, number, number]> {
  const opened: Array<[string, number, number]> = [];
  clearElementSelection();
  dom.patchStore(useIDEStore, {
    fileTree: tree,
    loadedFiles: new Map([[PATH, { content } as ProjectFileWithHandle]]),
    navigateToCompilerDiagnostic: async (file: string, line: number, column: number) => {
      opened.push([file, line, column]);
      return true;
    },
  } as never);
  return opened;
}

describe('the Search view over diagrams (FND-003) in a DOM', () => {
  it('FND-003 choosing a diagram match selects its element and opens the file', async () => {
    const opened = prepare();
    const { user } = dom.render(<SearchView />);
    await user.type(dom.screen.getByLabelText(dom.t('search.query')), 'StopPB');
    const row = await dom.screen.findByRole('button', {
      name: dom.t('search.openPlace', { file: PATH, place: "LD rung 'rung_1', cell 0,0" }),
    });
    await user.click(row);
    expect(pendingElementSelection(PATH)?.element).toBe('rung:rung_1/cell:0,0');
    expect(opened).toEqual([[PATH, 1, 1]]);
  });

  it('FND-003 a row of a variable table opens the file without selecting an element', async () => {
    const opened = prepare();
    const { user } = dom.render(<SearchView />);
    await user.type(dom.screen.getByLabelText(dom.t('search.query')), 'StopPB');
    const row = await dom.screen.findByRole('button', {
      name: dom.t('search.openPlace', { file: PATH, place: dom.t('search.table', { name: 'StopPB' }) }),
    });
    await user.click(row);
    expect(pendingElementSelection(PATH)).toBeNull();
    expect(opened).toEqual([[PATH, 1, 1]]);
  });

  it('FND-003 the Search view says "No results" and the count of files searched', async () => {
    prepare();
    const { user } = dom.render(<SearchView />);
    await user.type(dom.screen.getByLabelText(dom.t('search.query')), 'zzzabsent');
    expect(await dom.screen.findByText(dom.t('search.noneSearched', { files: 1 }))).toBeTruthy();
  });
});

describe('the References mode of the Search view (FND-004) in a DOM', () => {
  it('FND-004 the References mode appears only when there is a result', async () => {
    prepare();
    const { user } = dom.render(<SearchView />);
    expect(dom.screen.queryByRole('button', { name: dom.t('search.modeReferences') })).toBeNull();
    dom.act(() =>
      useReferences.setState({
        target: { kind: 'symbol', scope: '', name: 'Start' },
        result: { target: { kind: 'symbol', scope: '', name: 'Start' }, uses: [], truncated: false, broken: [] },
        status: 'ready',
        mode: 'references',
      }),
    );
    expect(dom.screen.getByText(dom.t('refs.notDeclared', { name: 'Start' }))).toBeTruthy();
    await user.click(dom.screen.getByRole('button', { name: dom.t('search.modeSearch') }));
    expect(dom.screen.getByLabelText(dom.t('search.query'))).toBeTruthy();
    expect(dom.screen.queryByText(dom.t('refs.notDeclared', { name: 'Start' }))).toBeNull();
  });
});

describe('the keyboard goes where Search shows its answer (UX-025, SU-22) in a DOM', () => {
  it('Search in the project puts the cursor in the field, also when the references were on screen', async () => {
    prepare();
    dom.render(<SearchView />);
    const target = { kind: 'symbol', scope: '', name: 'StopPB' } as const;
    await dom.act(() => lookUp('references', target));
    await dom.waitFor(() => expect(Boolean(document.activeElement?.closest('[data-references-panel]'))).toBe(true));
    dom.act(() => showSearch());
    await dom.waitFor(() => expect(document.activeElement?.id).toBe('project-search'));
  });

  it('Find all references puts the keyboard on the first row', async () => {
    prepare();
    dom.render(<SearchView />);
    await dom.act(() => lookUp('references', { kind: 'symbol', scope: PATH, name: 'StopPB' }));
    await dom.waitFor(() => expect(document.querySelector('[data-references-panel] button')?.matches(':focus')).toBe(true));
  });
});
