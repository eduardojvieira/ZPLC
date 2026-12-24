// What a rename asks of the store: every file that can name a variable, and a change of a closed one that leaves the editor in place.
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';
import type { FileTreeNode } from '../types';

await mock.module('../utils/projectLoader', () =>
  projectLoaderStub({ getAvailableProjects: () => [], loadProject: () => null, loadProjectAssets: () => null }),
);
const { useIDEStore } = await import('../store/useIDEStore');
const { ideBridge } = await import('./ideBridge');

const node = (path: string, language: string, content: string): FileTreeNode =>
  ({
    id: `file:${path}`,
    name: path.split('/').pop()!,
    type: 'file',
    path,
    language,
    handle: { getFile: async () => ({ text: async () => content }) },
  }) as unknown as FileTreeNode;

const before = useIDEStore.getState();
afterEach(() => useIDEStore.setState(before, true));

function open(): void {
  useIDEStore.setState({
    fileTree: {
      id: 'root',
      name: 'P',
      type: 'directory',
      path: '',
      children: [
        node('src/main.st', 'ST', 'PROGRAM Main END_PROGRAM'),
        node('src/lamp.ld.json', 'LD', 'on disk'),
        node('tests/a.scenario.json', 'JSON', 'a test'),
        node('plant-map.json', 'JSON', 'a map'),
        node('notes.json', 'JSON', 'nothing of the program'),
      ],
    } as FileTreeNode,
    projectConfig: null,
    loadedFiles: new Map([['file:src/main.st', { id: 'file:src/main.st', path: 'src/main.st', content: 'x', language: 'ST' } as never]]),
    openTabs: ['file:src/main.st'],
    activeFileId: 'file:src/main.st',
  });
}

describe('the bridge of the language service', () => {
  it('lists the diagrams, the tests and the plant map, open or not, with the text of the editor first', async () => {
    open();
    expect((await ideBridge.otherFiles()).map((file) => [file.path, file.language, file.content])).toEqual([
      ['src/lamp.ld.json', 'LD', 'on disk'],
      ['tests/a.scenario.json', 'JSON', 'a test'],
      ['plant-map.json', 'JSON', 'a map'],
    ]);
    await ideBridge.writeFile('src/lamp.ld.json', 'edited');
    expect((await ideBridge.otherFiles())[0]!.content).toBe('edited');
  });

  it('changes a closed file in a tab of its own and never makes it the active document', async () => {
    open();
    const active: unknown[] = [];
    const stop = useIDEStore.subscribe((state) => active.push(state.activeFileId));
    expect(await ideBridge.writeFile('src/lamp.ld.json', 'edited')).toBe(true);
    stop();
    expect([...new Set(active)]).toEqual(['file:src/main.st']);
    const { loadedFiles, openTabs } = useIDEStore.getState();
    expect(openTabs).toEqual(['file:src/main.st', 'file:src/lamp.ld.json']);
    expect(loadedFiles.get('file:src/lamp.ld.json')).toMatchObject({ content: 'edited', diskContent: 'on disk', isModified: true });
  });
});
