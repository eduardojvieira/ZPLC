// A rename changes the program and its plant map: on disk the two never have different names without a word (R4 unit D, B4).
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { memoryFolder } from '../test/memoryFolder';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
await import('../plant/core/plantCore'); // the shipped parts register when it loads
const { followExternalChange, resolveConflict, useExternalConflicts } = await import('../store/externalChangeWatch');
const { saveAllDocuments, usePlantMapSave } = await import('../store/saveAll');
const { autosaveDocuments, restoreUnsaved, unsavedDocuments } = await import('../store/unsavedDocuments');
const { useIDEStore } = await import('../store/useIDEStore');
const { usePlantChoice } = await import('../plant/ui/usePlantChoice');
const { ideBridge } = await import('./ideBridge');

const { disk, fileAt, directory } = memoryFolder();
const MAIN = 'file:src/main.st';
const program = (name: string) => `PROGRAM Main\nVAR_INPUT ${name} : BOOL; END_VAR\nEND_PROGRAM\n`;
const signal = (point: string) => ({ direction: 'sensor', type: 'BOOL', point });
const map = (name: string, more = {}) =>
  JSON.stringify({ schemaVersion: 2, target: { scene: 'S' }, signals: { 'Eye.detect': signal(`Main.${name}`), ...more } });
const MAPS = ['plant-map.json', 'scenes/second.plant-map.json'];

const questions = () => useExternalConflicts.getState().conflicts.map((conflict) => conflict.path);
const point = (path: string) => /Main\.\w+/.exec(disk.get(path)!)?.[0];
const before = useIDEStore.getState();

/** The application with the folder open, as at a start: nothing in memory but what the disk holds. */
function start(): void {
  const content = disk.get('src/main.st')!;
  const main = { id: MAIN, name: 'main.st', language: 'ST', path: 'src/main.st', handle: fileAt('src/main.st') };
  usePlantMapSave.setState({ offers: {} });
  useExternalConflicts.setState({ conflicts: [], notices: [], review: null });
  useIDEStore.setState({
    refreshFileTree: async () => undefined,
    directoryHandle: directory(''),
    isProjectOpen: true,
    projectConfig: null,
    projectConfigDirty: false,
    loadedFiles: new Map([[MAIN, { ...main, content, diskContent: content, isModified: false }]]),
    fileTree: { id: 'root', name: 'p', type: 'directory', path: '', children: [{ ...main, type: 'file' }] },
  } as never);
}

/** What a rename does through the bridge: the text of the editor, and each map from the text that was read. */
async function rename(from: string, to: string): Promise<void> {
  useIDEStore.getState().updateFileContent(MAIN, program(to));
  for (const path of MAPS) {
    const read = (await ideBridge.readFile(path))!;
    expect(await ideBridge.writeFile(path, read.replaceAll(`Main.${from}`, `Main.${to}`), read)).toBe(true);
  }
}

beforeEach(() => {
  disk.clear();
  disk.set('src/main.st', program('Old'));
  for (const path of MAPS) disk.set(path, map('Old'));
  start();
});
afterEach(() => {
  usePlantMapSave.setState({ offers: {} });
  useExternalConflicts.setState({ conflicts: [], notices: [], review: null });
  usePlantChoice.getState().show(undefined);
  useIDEStore.setState(before, true);
});

describe('the names on disk after a rename', () => {
  for (const [how, save] of [
    ['autosave', autosaveDocuments],
    ['Save all', saveAllDocuments],
  ] as const)
    it(`${how} writes the program and its maps, and asks nothing`, async () => {
      await rename('Old', 'New');
      await save();
      expect(questions()).toEqual([]);
      expect(disk.get('src/main.st')).toBe(program('New'));
      expect(MAPS.map(point)).toEqual(['Main.New', 'Main.New']);
      expect(usePlantMapSave.getState().offers).toEqual({});
      // the undo of the rename is saved in the same way
      await rename('New', 'Old');
      await save();
      expect([questions(), MAPS.map(point), disk.get('src/main.st')]).toEqual([[], ['Main.Old', 'Main.Old'], program('Old')]);
    });

  for (const path of MAPS)
    it(`${path}: a version that another program wrote while the rename waits is asked about and never replaced`, async () => {
      const theirs = map('Old', { 'Lamp.on': signal('Main.Theirs') });
      await rename('Old', 'New');
      disk.set(path, theirs); // `scenes/` is not watched: only the save can notice
      expect((await saveAllDocuments()).failed.length).toBe(1);
      await autosaveDocuments();
      expect(disk.get(path)).toBe(theirs);
      expect(questions()).toEqual([path]);
      resolveConflict(path, 'mine');
      await saveAllDocuments();
      expect(point(path)).toBe('Main.New');
    });

  it('a version written between the read of the rename and its change is not taken for the one that was read', async () => {
    const read = (await ideBridge.readFile('plant-map.json'))!;
    disk.set('plant-map.json', map('Theirs'));
    await ideBridge.writeFile('plant-map.json', map('New'), read);
    await saveAllDocuments();
    expect(point('plant-map.json')).toBe('Main.Theirs');
    expect(questions()).toEqual(['plant-map.json']);
  });

  it('the watch of the folder asks about the map that waits', async () => {
    await rename('Old', 'New');
    disk.set('plant-map.json', map('Theirs'));
    await followExternalChange({ paths: ['plant-map.json'], overflow: false });
    expect(questions()).toEqual(['plant-map.json']);
  });

  it('a crash before the save keeps both, and Restore gives both back', async () => {
    await rename('Old', 'New');
    const copies = [{ path: 'src/main.st', content: program('New') }, ...unsavedDocuments()];
    expect(copies.map((copy) => copy.path)).toEqual(['src/main.st', ...MAPS]);
    start();
    expect(unsavedDocuments()).toEqual([]);
    for (const { path, content } of copies) expect(await restoreUnsaved(path, content)).toBe(true);
    for (const path of questions()) resolveConflict(path, 'mine'); // a copy with no mark asks
    await saveAllDocuments();
    expect([disk.get('src/main.st'), ...MAPS.map(point)]).toEqual([program('New'), 'Main.New', 'Main.New']);
  });

  it('the plant document that shows the scene has the new names once they are saved, also while the plant runs', async () => {
    const shown = { panel: 'p', key: 'project', scene: { name: 'S' }, map: JSON.parse(map('Old')), mapOnDisk: map('Old') };
    usePlantChoice.getState().show(shown as never);
    await rename('Old', 'New');
    await saveAllDocuments();
    const { mapOnDisk, map: bindings } = usePlantChoice.getState().shown!;
    expect(mapOnDisk).toBe(disk.get('plant-map.json')!);
    expect(JSON.stringify(bindings)).toContain('Main.New');
  });
});
