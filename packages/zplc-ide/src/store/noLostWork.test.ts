/** Nothing is overwritten or dropped before the person answers, and what a crash may take is kept (external review 4, unit C). */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
await import('../plant/core/plantCore'); // the shipped parts register when it loads
const { parseScene } = await import('../plant/core/scene');
const { usePlantEdit } = await import('../plant/editSession');
const { followExternalChange, resolveConflict, useExternalConflicts } = await import('./externalChangeWatch');
const { offerPlantMapSave, saveAllDocuments, usePlantMapSave } = await import('./saveAll');
const { useIDEStore } = await import('./useIDEStore');
const { readFileSync } = await import('node:fs');
const { join } = await import('node:path');

const SCENES = join(import.meta.dir, '../../plant-scenes/belt-to-sensor');
const sceneText = readFileSync(join(SCENES, 'scene.json'), 'utf8');
const mapText = readFileSync(join(SCENES, 'plant-map.json'), 'utf8');

const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });
/** A project folder in memory, by path: what an agent or git writes goes straight into `disk`. */
const disk = new Map<string, string>();
const fileAt = (path: string): FileSystemFileHandle =>
  ({
    kind: 'file',
    name: path.split('/').at(-1),
    getFile: async () => {
      const text = disk.get(path);
      if (text === undefined) throw notFound();
      return { size: text.length, text: async () => text };
    },
    createWritable: async () => ({ write: async (text: string) => void disk.set(path, text), close: async () => undefined }),
  }) as unknown as FileSystemFileHandle;
const directory = (prefix: string): FileSystemDirectoryHandle =>
  ({
    kind: 'directory',
    name: prefix || 'project',
    queryPermission: async () => 'granted',
    getDirectoryHandle: async (name: string) => directory(`${prefix}${name}/`),
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      if (!disk.has(prefix + name) && !options?.create) throw notFound();
      return fileAt(prefix + name);
    },
  }) as unknown as FileSystemDirectoryHandle;

const MAIN = 'file:src/main.st';
const CONFIG = {
  schemaVersion: 2,
  name: 'Line',
  version: '1.0.0',
  target: { board: 'simulation' },
  tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['main.st'] }],
};
const realRefreshFileTree = useIDEStore.getState().refreshFileTree;
const questions = () => useExternalConflicts.getState().conflicts.map((conflict) => conflict.path);
const output = () => useIDEStore.getState().consoleEntries.map((entry) => entry.message);

/** Opens the scene of `ref` in the Scene Editor and moves its first part; `done` closes it as Done does. */
function edit(ref: string, done = false): void {
  const parsed = parseScene(sceneText);
  if (!('scene' in parsed)) throw new Error('the shipped scene does not parse');
  usePlantEdit.setState({ running: false });
  usePlantEdit.getState().begin({ scene: parsed.scene, map: JSON.parse(mapText) }, ref);
  const editor = usePlantEdit.getState().editor!;
  const part = editor.toFile().parts[0]!;
  editor.move(part.id, [part.position[0] + 1, part.position[1], part.position[2] + 1]);
  if (done) usePlantEdit.getState().end();
}

const outside = async (path: string, text: string) => {
  disk.set(path, text);
  await followExternalChange({ paths: [path], overflow: false });
};

beforeEach(() => {
  disk.clear();
  disk.set('src/main.st', 'before');
  disk.set('zplc.json', JSON.stringify(CONFIG));
  disk.set('scene.json', sceneText);
  disk.set('plant-map.json', mapText);
  disk.set('scenes/second.scene.json', sceneText);
  disk.set('scenes/second.plant-map.json', mapText);
  const main = { id: MAIN, name: 'main.st', language: 'ST', path: 'src/main.st', content: 'before', diskContent: 'before' };
  useIDEStore.setState({
    refreshFileTree: async () => undefined,
    directoryHandle: directory(''),
    isProjectOpen: true,
    projectConfig: structuredClone(CONFIG),
    projectConfigDirty: false,
    consoleEntries: [],
    loadedFiles: new Map([[MAIN, { ...main, isModified: false, handle: fileAt('src/main.st') }]]),
  } as never);
});

afterEach(() => {
  useIDEStore.setState({
    refreshFileTree: realRefreshFileTree,
    directoryHandle: null,
    isProjectOpen: false,
    projectConfig: null,
    projectConfigDirty: false,
    loadedFiles: new Map(),
  });
  useExternalConflicts.setState({ conflicts: [], notices: [], review: null });
  usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
  usePlantMapSave.setState({ offers: {} });
});

describe('while the question about a file is open (R4-17)', () => {
  it('no save writes over the version on disk, autosave and Save included, and Output says why', async () => {
    useIDEStore.getState().updateFileContent(MAIN, 'mine');
    await outside('src/main.st', 'theirs');
    expect(questions()).toEqual(['src/main.st']);

    await useIDEStore.getState().saveAllFiles({ quiet: true }); // autosave
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(false); // Save
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: ['src/main.st'] });
    expect(disk.get('src/main.st')).toBe('theirs');
    expect(output().join()).toContain('src/main.st changed outside ZPLC');

    resolveConflict('src/main.st', 'disk');
    expect(useIDEStore.getState().loadedFiles.get(MAIN)?.content).toBe('theirs');
    expect(disk.get('src/main.st')).toBe('theirs');
  });

  it('the save works again once the person chose to keep their version', async () => {
    useIDEStore.getState().updateFileContent(MAIN, 'mine');
    await outside('src/main.st', 'theirs');
    resolveConflict('src/main.st', 'mine');
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(true);
    expect(disk.get('src/main.st')).toBe('mine');
  });

  it('the project settings are not written either', async () => {
    useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
    const theirs = JSON.stringify({ ...CONFIG, name: 'Theirs' });
    await outside('zplc.json', theirs);
    expect(questions()).toEqual(['zplc.json']);
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: ['zplc.json'] });
    expect(disk.get('zplc.json')).toBe(theirs);
    expect(useIDEStore.getState().projectConfig?.name).toBe('Mine');
    resolveConflict('zplc.json', 'mine');
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(JSON.parse(disk.get('zplc.json')!).name).toBe('Mine');
  });

  it('nor a scene being edited, nor its plant map', async () => {
    edit('project');
    const theirs = JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' });
    await outside('scene.json', theirs);
    expect(questions()).toEqual(['scene.json']);
    const result = await saveAllDocuments();
    expect(result.saved).toBe(0);
    expect(result.failed.join()).toContain('scene.json');
    expect(disk.get('scene.json')).toBe(theirs);
    expect(disk.get('plant-map.json')).toBe(mapText);
  });
});

describe('a scene closed with Done and not saved, when its files change outside (R4-15)', () => {
  const firstPart = (text: string) => JSON.parse(text).parts[0].position as number[];
  const MOVED = firstPart(sceneText).map((value, axis) => (axis === 1 ? value : value + 1));
  const theirMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Theirs"');
  const unsaved = () => Object.keys(usePlantEdit.getState().unsaved);

  it('is asked about, and keeping it leaves it to the next save', async () => {
    edit('project', true);
    edit('file:second', true);
    await outside('scene.json', JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' }));
    expect(questions()).toEqual(['scene.json']);
    expect(unsaved()).toEqual(['project', 'file:second']);
    resolveConflict('scene.json', 'mine');
    expect(await saveAllDocuments()).toEqual({ saved: 2, failed: [] });
    expect(firstPart(disk.get('scene.json')!)).toEqual(MOVED);
    expect(firstPart(disk.get('scenes/second.scene.json')!)).toEqual(MOVED);
  });

  it('loading scene.json from the disk drops only the scene of the project', async () => {
    edit('project', true);
    edit('file:second', true);
    const theirs = JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' });
    await outside('scene.json', theirs);
    resolveConflict('scene.json', 'disk');
    expect(unsaved()).toEqual(['file:second']);
    await saveAllDocuments();
    expect(disk.get('scene.json')).toBe(theirs);
  });

  it('loading plant-map.json from the disk keeps the parts that were moved', async () => {
    for (const done of [true, false]) {
      disk.set('scene.json', sceneText);
      disk.set('plant-map.json', mapText);
      edit('project', done);
      await outside('plant-map.json', theirMap);
      expect(questions()).toEqual(['plant-map.json']);
      resolveConflict('plant-map.json', 'disk');
      expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
      expect(firstPart(disk.get('scene.json')!)).toEqual(MOVED);
      expect(disk.get('plant-map.json')).toContain('Main.Theirs');
      usePlantEdit.getState().end();
    }
  });

  it('loading scene.json from the disk keeps the bindings that were made', async () => {
    edit('project');
    const signal = usePlantEdit.getState().editor!.signals()[0]!.name;
    usePlantEdit.getState().mapEditor!.bind(signal, 'Main.Mine');
    await outside('scene.json', JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' }));
    resolveConflict('scene.json', 'disk');
    expect(usePlantEdit.getState().editor).toBeNull();
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(JSON.parse(disk.get('scene.json')!).name).toBe('Theirs');
    expect(JSON.parse(disk.get('plant-map.json')!).signals[signal].point).toBe('Main.Mine');
  });

  it('the bindings of the plant map editor that were not saved are asked about too', async () => {
    const mine = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
    offerPlantMapSave({ key: 'project', text: mine, name: 'plant-map.json', save: async () => void disk.set('plant-map.json', mine) });
    await outside('plant-map.json', theirMap);
    expect(questions()).toEqual(['plant-map.json']);
    resolveConflict('plant-map.json', 'disk');
    expect(usePlantMapSave.getState().offers).toEqual({});
    expect(disk.get('plant-map.json')).toBe(theirMap);
  });

  it('a file that was only written again with the same content asks nothing', async () => {
    edit('project', true);
    await outside('plant-map.json', JSON.stringify(JSON.parse(mapText)));
    expect(questions()).toEqual([]);
    expect(unsaved()).toEqual(['project']);
  });
});
