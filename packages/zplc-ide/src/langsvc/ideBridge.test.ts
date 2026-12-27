// What a rename asks of the store: every file that can name a variable, and a change of a closed one that leaves the editor in place.
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';
import type { FileTreeNode } from '../types';

await mock.module('../utils/projectLoader', () =>
  projectLoaderStub({ getAvailableProjects: () => [], loadProject: () => null, loadProjectAssets: () => null }),
);
const { useIDEStore } = await import('../store/useIDEStore');
const { ideBridge } = await import('./ideBridge');
const { WATCH_DOCUMENT } = await import('./pathPlaces');

const node = (path: string, language: string, content: string): FileTreeNode =>
  ({
    id: `file:${path}`,
    name: path.split('/').pop()!,
    type: 'file',
    path,
    language,
    handle: { getFile: async () => ({ text: async () => content }) },
  }) as unknown as FileTreeNode;

const missing = () => Promise.reject(Object.assign(new Error('none'), { name: 'NotFoundError' }));
/** A project folder: a name with a text is a file, one with an object a folder. */
type Folder = { [name: string]: string | Folder };
const folder = (entries: Folder): FileSystemDirectoryHandle =>
  ({
    kind: 'directory',
    values: async function* () {
      for (const [name, entry] of Object.entries(entries)) yield { name, kind: typeof entry === 'string' ? 'file' : 'directory' };
    },
    getFileHandle: async (name: string) => {
      const entry = entries[name];
      return typeof entry === 'string' ? { getFile: async () => ({ text: async () => entry }) } : missing();
    },
    getDirectoryHandle: async (name: string) => {
      const entry = entries[name];
      return typeof entry === 'object' ? folder(entry) : missing();
    },
  }) as unknown as FileSystemDirectoryHandle;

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
        node('notes.json', 'JSON', 'nothing of the program'),
      ],
    } as FileTreeNode,
    projectConfig: null,
    directoryHandle: folder({
      'plant-map.json': 'a map',
      scenes: { 'line.scene.json': '{}', 'line.plant-map.json': 'the map of a saved scene', 'bare.scene.json': '{}' },
    }),
    debug: { ...before.debug, watchVariables: ['Main.Go'] },
    loadedFiles: new Map([['file:src/main.st', { id: 'file:src/main.st', path: 'src/main.st', content: 'x', language: 'ST' } as never]]),
    openTabs: ['file:src/main.st'],
    activeFileId: 'file:src/main.st',
  });
}

describe('the bridge of the language service', () => {
  it('lists the diagrams, the tests and the plant map, open or not, with the text of the editor first', async () => {
    open();
    expect((await ideBridge.otherFiles()).map((file) => [file.path, file.language, file.content])).toEqual([
      [WATCH_DOCUMENT, 'JSON', '["Main.Go"]'],
      ['src/lamp.ld.json', 'LD', 'on disk'],
      ['tests/a.scenario.json', 'JSON', 'a test'],
      ['plant-map.json', 'JSON', 'a map'],
      ['scenes/line.plant-map.json', 'JSON', 'the map of a saved scene'],
    ]);
    await ideBridge.writeFile('src/lamp.ld.json', 'edited', 'on disk');
    expect((await ideBridge.otherFiles())[1]!.content).toBe('edited');
  });

  // the tree of the project lists no plant map: a rename never saw it
  it('a plant map that changes waits to be saved with everything else, and its old text takes the change back', async () => {
    open();
    const { usePlantMapSave } = await import('../store/saveAll');
    expect(await ideBridge.writeFile('plant-map.json', 'renamed', 'a map')).toBe(true);
    expect(await ideBridge.writeFile('scenes/line.plant-map.json', 'renamed too', 'the map of a saved scene')).toBe(true);
    const { offers } = usePlantMapSave.getState();
    expect(Object.values(offers).map(({ key, text }) => [key, text])).toEqual([
      ['project', 'renamed'],
      ['file:line', 'renamed too'],
    ]);
    expect(await ideBridge.readFile('plant-map.json')).toBe('renamed');
    await ideBridge.writeFile('plant-map.json', 'a map', 'renamed');
    await ideBridge.writeFile('scenes/line.plant-map.json', 'the map of a saved scene', 'renamed too');
    expect(usePlantMapSave.getState().offers).toEqual({});
  });

  it('the map of a scene that is being edited, or was and is not saved, is locked: the session has a copy of its own', async () => {
    open();
    const { usePlantEdit } = await import('../plant/editSession');
    const locked = async () => (await ideBridge.otherFiles()).filter((file) => file.locked).map((file) => file.path);
    expect(await locked()).toEqual([]);
    const start = usePlantEdit.getState();
    try {
      usePlantEdit.setState({ sceneRef: 'project' });
      expect(await locked()).toEqual(['plant-map.json']);
      usePlantEdit.setState({ sceneRef: null, unsaved: { 'file:line': {} as never } });
      expect(await locked()).toEqual(['scenes/line.plant-map.json']);
    } finally {
      usePlantEdit.setState(start, true);
    }
  });

  it('a refused rename is a notice with its reason, and a rename that is made takes it away', async () => {
    const { useNotifications } = await import('../store/notifications');
    useNotifications.getState().clear();
    ideBridge.renameEnded({ title: 'Packed was not renamed', reason: 'because' });
    expect(useNotifications.getState().items.map(({ status, title, detail }) => [status, title, detail])).toEqual([
      ['warning', 'Packed was not renamed', 'because'],
    ]);
    ideBridge.renameEnded(null);
    expect(useNotifications.getState().items).toEqual([]);
  });

  it('the rows of the Watch table follow a rename', async () => {
    open();
    await ideBridge.writeFile(WATCH_DOCUMENT, '["Main.Run"]', '["Main.Go"]');
    expect(useIDEStore.getState().debug.watchVariables).toEqual(['Main.Run']);
  });

  it('changes a closed file in a tab of its own and never makes it the active document', async () => {
    open();
    const active: unknown[] = [];
    const stop = useIDEStore.subscribe((state) => active.push(state.activeFileId));
    expect(await ideBridge.writeFile('src/lamp.ld.json', 'edited', 'on disk')).toBe(true);
    stop();
    expect([...new Set(active)]).toEqual(['file:src/main.st']);
    const { loadedFiles, openTabs } = useIDEStore.getState();
    expect(openTabs).toEqual(['file:src/main.st', 'file:src/lamp.ld.json']);
    expect(loadedFiles.get('file:src/lamp.ld.json')).toMatchObject({ content: 'edited', diskContent: 'on disk', isModified: true });
  });
});
