/** Nothing is overwritten or dropped before the person answers, and what a crash may take is kept (external review 4, unit C). */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { memoryFolder } from '../test/memoryFolder';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
await import('../plant/core/plantCore'); // the shipped parts register when it loads
const { parseScene } = await import('../plant/core/scene');
const { saveEditedScenes, usePlantEdit } = await import('../plant/editSession');
const { followExternalChange, resolveConflict, useExternalConflicts } = await import('./externalChangeWatch');
const { offerPlantMapSave, saveActiveConfiguration, saveAllDocuments, usePlantMapSave } = await import('./saveAll');
const { useIDEStore } = await import('./useIDEStore');
const { useConfigEditors } = await import('./useConfigEditors');
const { usePlantDocument } = await import('./usePlantDocument');
const { offerPlantMap } = await import('../plant/mapOffer');
const { saveProjectPlantMap, saveScene } = await import('../plant/persistence/sceneFiles');
const { readProjectConfig } = await import('../utils/fileSystem');
const { startRecoveryPersistence, flushRecovery } = await import('./recoveryPersistence');
const { startEncodingNotice } = await import('./encodingNotice');
const { useNotifications } = await import('./notifications');
const { startAutosave } = await import('./autosave');
const { autosaveDocuments, restoreUnsaved, tellKeptOnce, unsavedDocuments, watchUnsavedDocuments } = await import('./unsavedDocuments');
const { sha256Text } = await import('../components/candidateSources');
const { readFileSync } = await import('node:fs');
const { join } = await import('node:path');

const SCENES = join(import.meta.dir, '../../plant-scenes/belt-to-sensor');
const sceneText = readFileSync(join(SCENES, 'scene.json'), 'utf8');
const mapText = readFileSync(join(SCENES, 'plant-map.json'), 'utf8');

const { disk, notFound, fileAt, directory } = memoryFolder();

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
  const own = ref === 'project' || ref.startsWith('file:');
  const known = own ? { scene: sceneText, map: mapText } : { scene: null, map: null };
  usePlantEdit.getState().begin({ scene: parsed.scene, map: JSON.parse(mapText), known }, ref);
  const editor = usePlantEdit.getState().editor!;
  const part = editor.toFile().parts[0]!;
  editor.move(part.id, [part.position[0] + 1, part.position[1], part.position[2] + 1]);
  if (done) usePlantEdit.getState().end();
}

/** The mark of a copy that was made from what the disk holds now. */
const markNow = async (path: string) => (disk.has(path) ? await sha256Text(disk.get(path)!) : null);

const outside = async (path: string, text: string) => {
  disk.set(path, text);
  await followExternalChange({ paths: [path], overflow: false });
};

beforeEach(async () => {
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
  await readProjectConfig(useIDEStore.getState().directoryHandle!); // as opening the project does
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

describe('what a crash may take (R4-14)', () => {
  const documents = { list: unsavedDocuments, watch: watchUnsavedDocuments };
  /** The recovery copies of the main process, and the wiring the application starts. */
  const recovery = () => {
    const kept = new Map<string, string>();
    const target = {
      write: async (_root: string, path: string, content: string) => (kept.set(path, content), true),
      discard: async (_root: string, path: string) => (kept.delete(path), true),
    };
    return { kept, stop: startRecoveryPersistence(useIDEStore, { target, rootIdOf: () => 'root', documents }) };
  };
  /** The next start: the same project, with nothing in memory. */
  const crash = () => {
    usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
    usePlantMapSave.setState({ offers: {} });
    useIDEStore.setState({ projectConfig: structuredClone(CONFIG) as never, projectConfigDirty: false });
  };
  const bindFirst = (point: string) => usePlantEdit.getState().mapEditor!.bind(usePlantEdit.getState().editor!.signals()[0]!.name, point);
  const firstPart = (text: string) => JSON.parse(text).parts[0].position as number[];

  it('keeps the settings, the scenes and the bindings, gives them back as unsaved work, and lets them go once saved', async () => {
    const { kept, stop } = recovery();
    try {
      useIDEStore.getState().updateProjectConfig({ name: 'An hour of settings' });
      edit('file:second', true);
      edit('project');
      bindFirst('Main.Mine');
      await flushRecovery();
      expect([...kept.keys()].sort()).toEqual(['plant-map.json', 'scene.json', 'scenes/second.scene.json', 'zplc.json']);
      const before = new Map(unsavedDocuments().map(({ path, content }) => [path, content]));

      const copies = [...kept];
      crash();
      expect(unsavedDocuments()).toEqual([]);
      for (const [path, content] of copies) expect(await restoreUnsaved(path, content, await markNow(path))).toBe(true);
      expect(new Map(unsavedDocuments().map(({ path, content }) => [path, content]))).toEqual(before);
      expect(disk.get('scene.json')).toBe(sceneText); // nothing is written before the person saves
      expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);

      expect((await saveAllDocuments()).failed).toEqual([]);
      expect(firstPart(disk.get('scene.json')!)).not.toEqual(firstPart(sceneText));
      expect(disk.get('plant-map.json')).toContain('Main.Mine');
      expect(JSON.parse(disk.get('zplc.json')!).name).toBe('An hour of settings');
      await flushRecovery();
      expect([...kept.keys()]).toEqual([]);
    } finally {
      stop();
    }
  });

  it('gives back bindings made in the plant map editor, in any order with their scene', async () => {
    const mine = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
    await restoreUnsaved('plant-map.json', mine, await markNow('plant-map.json'));
    expect(Object.keys(usePlantMapSave.getState().offers)).toEqual(['project']);
    const moved = JSON.stringify({ ...JSON.parse(sceneText), name: 'Moved' });
    await restoreUnsaved('scene.json', moved, await markNow('scene.json'));
    expect(usePlantMapSave.getState().offers).toEqual({});
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(disk.get('plant-map.json')).toContain('Main.Mine');
    expect(JSON.parse(disk.get('scene.json')!).name).toBe('Moved');
  });

  it('keeps a scene that was never saved, under the name Save gives it', async () => {
    edit('empty', true);
    await Bun.sleep(5); // the name is looked for on the disk
    const [scene, map] = unsavedDocuments();
    expect([scene?.path, map?.path]).toEqual(['scenes/Belt to sensor.scene.json', 'scenes/Belt to sensor.plant-map.json']);
    crash();
    expect(await restoreUnsaved(scene!.path, scene!.content)).toBe(true);
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(disk.has('scenes/Belt to sensor.scene.json')).toBe(true);
  });

  it('autosave writes them too, but not settings half typed, a migration nobody accepted, or a file with an open question', async () => {
    const timers: Array<() => void> = [];
    const saver = startAutosave(useIDEStore, {
      seconds: () => 5,
      save: autosaveDocuments,
      documents: { modified: () => useIDEStore.getState().hasUnsavedChanges(), watch: watchUnsavedDocuments },
      schedule: (run) => timers.push(run) as unknown as ReturnType<typeof setTimeout>,
      cancel: () => void timers.splice(0),
    });
    const elapse = async () => {
      for (const run of timers.splice(0)) run();
      await Bun.sleep(5);
    };
    try {
      edit('project', true);
      expect(timers.length).toBeGreaterThan(0);
      useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
      await elapse();
      expect(firstPart(disk.get('scene.json')!)).not.toEqual(firstPart(sceneText));
      expect(JSON.parse(disk.get('zplc.json')!).name).toBe('Mine');
      expect(output()).toEqual([]);

      const saved = disk.get('zplc.json');
      useIDEStore.setState({ projectMigrationPreview: { sourceSchemaVersion: 1, targetSchemaVersion: 2, changes: [] } });
      useIDEStore.getState().updateProjectConfig({ name: 'Not migrated' });
      await elapse();
      expect(disk.get('zplc.json')).toBe(saved);
      useIDEStore.setState({ projectMigrationPreview: null });
      useIDEStore.getState().updateProjectConfig({ tasks: 'half' as never });
      await elapse();
      expect(disk.get('zplc.json')).toBe(saved);
      expect(output()).toEqual([]);

      useIDEStore.getState().updateFileContent(MAIN, 'mine');
      await outside('src/main.st', 'theirs');
      await elapse();
      expect(disk.get('src/main.st')).toBe('theirs');
      resolveConflict('src/main.st', 'mine');
      await elapse();
      expect(disk.get('src/main.st')).toBe('mine');
    } finally {
      saver.stop();
      useIDEStore.setState({ projectMigrationPreview: null });
    }
  });
});

describe('a new file that could not be written (RB-13)', () => {
  it('says why, and that it exists only when it does', async () => {
    const full = {
      ...directory('src/'),
      getFileHandle: async (name: string, options?: { create?: boolean }) => {
        if (!options?.create) throw notFound();
        return { ...fileAt(`src/${name}`), createWritable: async () => Promise.reject(new Error('the disk is full')) };
      },
    };
    const src = { id: 'dir:src', name: 'src', type: 'directory', path: 'src', children: [] };
    useIDEStore.setState({
      fileTree: { id: 'dir:/', name: 'p', type: 'directory', path: '/', children: [src] },
      directoryHandle: { ...directory(''), getDirectoryHandle: async () => full },
    } as never);
    await expect(useIDEStore.getState().createFile('fresh', 'ST')).rejects.toThrow('Could not create fresh.st: the disk is full');
    useIDEStore.setState({ fileTree: null });
  });
});

describe('a version on disk that the watch did not report (RB-14)', () => {
  const root = () => useIDEStore.getState().directoryHandle!;
  const theirScene = JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' });
  const theirMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Theirs"');
  const mineMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
  const answer = (choice: 'mine' | 'disk') => questions().forEach((path) => resolveConflict(path, choice));

  it('of a text file is asked about by the save itself, and so is a file that is gone', async () => {
    useIDEStore.getState().updateFileContent(MAIN, 'mine');
    disk.set('src/main.st', 'theirs');
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(false);
    expect(questions()).toEqual(['src/main.st']);
    expect(disk.get('src/main.st')).toBe('theirs');
    answer('mine');
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(true);
    expect(disk.get('src/main.st')).toBe('mine');
    useIDEStore.getState().updateFileContent(MAIN, 'more');
    disk.delete('src/main.st');
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(false);
    answer('mine');
    expect(await useIDEStore.getState().saveFile(MAIN)).toBe(true);
  });

  it('of the settings is asked about, and one that cannot be read is never written over', async () => {
    await readProjectConfig(root());
    useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
    disk.set('zplc.json', JSON.stringify({ ...CONFIG, name: 'Theirs' }));
    expect((await saveAllDocuments()).failed).toEqual(['zplc.json']);
    expect(questions()).toEqual(['zplc.json']);
    expect(JSON.parse(disk.get('zplc.json')!).name).toBe('Theirs');
    answer('mine');
    expect((await saveAllDocuments()).saved).toBe(1);

    useIDEStore.getState().updateProjectConfig({ name: 'Mine again' });
    disk.set('zplc.json', '{ broken');
    expect((await saveAllDocuments()).failed).toEqual(['zplc.json']);
    expect(questions()).toEqual([]);
    expect(disk.get('zplc.json')).toBe('{ broken');
    expect(output().at(-1)).toContain('cannot be read');
    disk.delete('zplc.json');
    expect((await saveAllDocuments()).saved).toBe(1);
  });

  it('of a scene of the project is asked about, in scenes/ too, while it is edited and after Done', async () => {
    for (const [ref, path] of [
      ['project', 'scene.json'],
      ['file:second', 'scenes/second.scene.json'],
    ] as const)
      for (const done of [false, true])
        for (const choice of ['mine', 'disk'] as const) {
          useIDEStore.setState({ directoryHandle: directory('') }); // a project opened again: nothing seen yet
          disk.set(path, sceneText);
          edit(ref, done);
          disk.set(path, theirScene);
          expect((await saveAllDocuments()).saved).toBe(0);
          expect(questions()).toEqual([path]);
          expect(disk.get(path)).toBe(theirScene);
          answer(choice);
          expect((await saveAllDocuments()).saved).toBe(choice === 'mine' ? 1 : 0);
          expect(JSON.parse(disk.get(path)!).name).toBe(choice === 'mine' ? 'Belt to sensor' : 'Theirs');
          usePlantEdit.getState().end();
        }
  });

  it('of a plant map is asked about when only the bindings were edited', async () => {
    for (const [key, path] of [
      ['project', 'plant-map.json'],
      ['file:second', 'scenes/second.plant-map.json'],
    ] as const) {
      disk.set(path, mapText);
      offerPlantMap(root(), key, mineMap, mapText);
      disk.set(path, theirMap);
      expect((await saveAllDocuments()).saved).toBe(0);
      expect(questions()).toEqual([path]);
      offerPlantMap(root(), key, mineMap, theirMap); // one more binding does not make the other version known
      answer('mine');
      expect((await saveAllDocuments()).saved).toBe(1);
      expect(disk.get(path)).toBe(mineMap);
    }
  });

  it('a scene that ships with ZPLC takes a free name, and what ZPLC wrote itself is never asked about', async () => {
    const name = 'scenes/Belt to sensor.scene.json';
    disk.set(name, theirScene);
    for (let saves = 0; saves < 2; saves += 1) {
      edit('belt-to-sensor', saves === 1);
      expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
      usePlantEdit.getState().end();
    }
    expect(questions()).toEqual([]);
    expect(disk.get(name)).toBe(theirScene);
    expect(disk.has('scenes/Belt to sensor 2.scene.json')).toBe(true);
    expect(disk.has('scenes/Belt to sensor 3.scene.json')).toBe(true); // the second edit began again from the shipped scene
    for (let saves = 0; saves < 3; saves += 1) {
      useIDEStore.getState().updateFileContent(MAIN, `text ${saves}`);
      useIDEStore.getState().updateProjectConfig({ name: `Line ${saves}` });
      expect(await saveAllDocuments()).toEqual({ saved: 2, failed: [] });
    }
  });
});

describe('the watch of the folder tells of a file whose unsaved version waits', () => {
  const root = () => useIDEStore.getState().directoryHandle!;
  const theirs = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Theirs"');
  const mine = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
  const told = (paths = ['scene.json', 'plant-map.json']) => followExternalChange({ paths, overflow: false });
  const notices = () => useExternalConflicts.getState().notices.map((notice) => notice.path);
  /** What waits: the map a rename or the map editor changed, a scene in edit, one closed with Done. */
  const WAITING: Array<[string, () => void]> = [
    ['a map that waits to be saved', () => offerPlantMap(root(), 'project', mine, mapText)],
    ['a scene that is being edited', () => edit('project')],
    ['a scene that Done closed', () => edit('project', true)],
  ];

  for (const [what, change] of WAITING) {
    it(`${what}: the same text written again, or new permissions only, is no change and asks nothing`, async () => {
      change();
      const waiting = JSON.stringify(unsavedDocuments());
      await told(); // the permissions: the text was not touched
      disk.set('plant-map.json', `${JSON.stringify(JSON.parse(mapText))}\n`); // the same map, laid out by another program
      disk.set('scene.json', sceneText);
      await told();
      expect(questions()).toEqual([]);
      expect(JSON.stringify(unsavedDocuments())).toBe(waiting);
      expect((await saveAllDocuments()).failed).toEqual([]);
    });

    it(`${what}: a real change from outside is asked about, and both versions stay until the answer`, async () => {
      change();
      const waiting = JSON.stringify(unsavedDocuments());
      disk.set('plant-map.json', theirs);
      await told(['plant-map.json']);
      expect(questions()).toEqual(['plant-map.json']);
      await autosaveDocuments();
      await saveAllDocuments();
      expect(disk.get('plant-map.json')).toBe(theirs);
      expect(JSON.stringify(unsavedDocuments())).toBe(waiting);
      resolveConflict('plant-map.json', 'mine');
      await told(['plant-map.json']); // the person knows this version now
      expect(questions()).toEqual([]);
    });
  }

  it('a scene file that was deleted and comes back with the same text is told both times', async () => {
    await told();
    for (const path of ['scene.json', 'plant-map.json']) {
      const text = disk.get(path)!;
      for (const change of [() => disk.delete(path), () => disk.set(path, text)]) {
        useExternalConflicts.setState({ notices: [] });
        const before = usePlantDocument.getState().sceneRevision;
        change();
        await told([path]);
        expect([notices(), usePlantDocument.getState().sceneRevision]).toEqual([[path], before + 1]);
      }
    }
  });

  it('the earlier text that another program puts back before the save of ZPLC is reported is told', async () => {
    await told();
    offerPlantMap(root(), 'project', mine, mapText);
    await saveAllDocuments();
    useExternalConflicts.setState({ notices: [] });
    const before = usePlantDocument.getState().sceneRevision;
    disk.set('plant-map.json', mapText);
    await told(['plant-map.json']);
    expect([notices(), usePlantDocument.getState().sceneRevision]).toEqual([['plant-map.json'], before + 1]);
  });

  for (const choice of ['mine', 'disk'] as const)
    it(`an answer (${choice}) given while the next change is read hides no change and leaves no question about nothing`, async () => {
      const later = theirs.replace('Main.Theirs', 'Main.Later');
      for (let step = 0; step < 40; step += 1) {
        usePlantMapSave.setState({ offers: {} });
        useExternalConflicts.setState({ conflicts: [], notices: [] });
        disk.set('plant-map.json', mapText);
        offerPlantMap(root(), 'project', mine, mapText);
        disk.set('plant-map.json', theirs);
        await told(['plant-map.json']);
        disk.set('plant-map.json', later);
        const following = told(['plant-map.json']);
        for (let i = 0; i < step; i += 1) await Promise.resolve();
        const answered = useExternalConflicts.getState().conflicts[0]!.disk;
        resolveConflict('plant-map.json', choice);
        await following;
        const waits = usePlantMapSave.getState().offers.project !== undefined;
        // the person knows the second version when the question showed it; else it is asked about, or told when nothing waits
        if (answered === later) expect([step, questions()]).toEqual([step, []]);
        else expect([step, waits ? questions() : notices()]).toEqual([step, ['plant-map.json']]);
        if (!waits) expect([step, questions()]).toEqual([step, []]);
      }
    });

  for (const [what, change] of WAITING)
    it(`${what}: the open question follows the file, and goes when the file is back to the first text`, async () => {
      const later = theirs.replace('Main.Theirs', 'Main.Later');
      change();
      disk.set('plant-map.json', theirs);
      await told(['plant-map.json']);
      disk.set('plant-map.json', later);
      await told(['plant-map.json']);
      expect(useExternalConflicts.getState().conflicts.map((conflict) => conflict.disk)).toEqual([later]);
      expect((await saveAllDocuments()).saved).toBe(0);
      expect(disk.get('plant-map.json')).toBe(later);
      disk.set('plant-map.json', mapText);
      await told(['plant-map.json']);
      expect(questions()).toEqual([]);
      expect((await saveAllDocuments()).failed).toEqual([]);
    });

  it('unsaved project settings: a touch asks nothing, a change does, and the question follows the file and ends', async () => {
    const first = disk.get('zplc.json')!;
    const named = (name: string) => JSON.stringify({ ...CONFIG, name });
    const shown = () => useExternalConflicts.getState().conflicts.map((conflict) => JSON.parse(conflict.disk!).name);
    const touch = () => told(['zplc.json']);
    useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
    await touch();
    disk.set('zplc.json', `${JSON.stringify(CONFIG, null, 4)}\n`); // laid out by another program
    await touch();
    expect(questions()).toEqual([]);
    disk.set('zplc.json', named('Theirs'));
    await touch();
    await touch(); // touched while the question is open: it stays
    expect(shown()).toEqual(['Theirs']);
    disk.set('zplc.json', named('Later'));
    await touch();
    expect(shown()).toEqual(['Later']);
    disk.set('zplc.json', first);
    await touch();
    expect(questions()).toEqual([]);

    disk.set('zplc.json', named('Theirs'));
    expect((await saveAllDocuments()).failed).toEqual(['zplc.json']); // the save asks, before the watch tells
    await touch();
    expect(shown()).toEqual(['Theirs']);
    disk.set('zplc.json', named('Mine'));
    await touch(); // another program wrote what the person has
    expect(questions()).toEqual([]);

    useIDEStore.getState().updateProjectConfig({ name: 'Mine again' });
    disk.set('zplc.json', named('Theirs'));
    await touch();
    resolveConflict('zplc.json', 'mine');
    await touch(); // the person knows this version now
    expect(questions()).toEqual([]);
    expect(useIDEStore.getState().projectConfig?.name).toBe('Mine again');
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(JSON.parse(disk.get('zplc.json')!).name).toBe('Mine again');
  });

  it('the save of ZPLC is no change from outside', async () => {
    offerPlantMap(root(), 'project', mine, mapText);
    await saveAllDocuments();
    await told();
    offerPlantMap(root(), 'project', mapText, mine);
    await told(['plant-map.json']); // a late report of the same save, when a new version waits already
    expect(questions()).toEqual([]);
  });

  it('a scene that changed is followed, though the map beside it waits and did not change', async () => {
    offerPlantMap(root(), 'project', mine, mapText);
    disk.set('scene.json', JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' }));
    await told();
    expect(questions()).toEqual([]);
    expect(notices()).toEqual(['scene.json']);
    expect(usePlantMapSave.getState().offers.project?.text).toBe(mine);
  });
});

describe('a save of a scene or of a plant map that fails (RB-11)', () => {
  it('says in Output which file and why, from Save, from Save all and from the plant map editor', async () => {
    const full = { ...directory(''), getFileHandle: async () => Promise.reject(new Error('the disk is full')) };
    useIDEStore.setState({ directoryHandle: full as unknown as FileSystemDirectoryHandle });
    edit('project', true);
    expect((await saveEditedScenes('project')).saved).toBe(0);
    expect(output().filter((line) => line.includes('scene.json') && line.includes('the disk is full'))).toHaveLength(1);

    useIDEStore.setState({ consoleEntries: [] });
    usePlantEdit.setState({ unsaved: {} });
    offerPlantMap(full as unknown as FileSystemDirectoryHandle, 'project', '{}', null);
    expect((await saveAllDocuments()).failed).toHaveLength(1);
    expect(output().filter((line) => line.includes('plant-map.json') && line.includes('the disk is full'))).toHaveLength(1);

    useIDEStore.setState({ consoleEntries: [] });
    useConfigEditors.setState({ active: 'plantMap' });
    expect(await saveActiveConfiguration()).toMatchObject({ saved: false });
    expect(output().filter((line) => line.includes('plant-map.json') && line.includes('the disk is full'))).toHaveLength(1);
    useConfigEditors.setState({ active: null });
  });
});

describe('a file that is not UTF-8 (RB-15)', () => {
  const bytes = (text: string, encoding: 'latin1' | 'utf16le') => Buffer.from(encoding === 'utf16le' ? `\uFEFF${text}` : text, encoding);
  const openBytes = async (content: Uint8Array) => {
    const written: string[] = [];
    const handle = {
      kind: 'file',
      name: 'valve.st',
      // As a browser reads it: Bun's own `text()` follows a UTF-16 mark.
      getFile: async () => ({
        text: async () => new TextDecoder().decode(content),
        arrayBuffer: async () => new Uint8Array(content).buffer,
      }),
      createWritable: async () => ({ write: async (text: string) => void written.push(text), close: async () => undefined }),
    } as unknown as FileSystemFileHandle;
    const node = { id: 'file:src/valve.st', name: 'valve.st', type: 'file', path: 'src/valve.st', language: 'ST', handle };
    const fileTree = { id: 'root', name: 'project', type: 'directory', path: '', children: [node] };
    useIDEStore.setState({ fileTree, loadedFiles: new Map(), openTabs: [], activeFileId: null } as never);
    useNotifications.setState({ items: [] });
    await useIDEStore.getState().openFile(node.id);
    return { id: node.id, written, content: () => useIDEStore.getState().loadedFiles.get(node.id)!.content };
  };
  const notices = () => useNotifications.getState().items.map((item) => item.title);

  it('opens with its letters, says once that a save writes UTF-8, and is saved whole', async () => {
    for (const [encoding, name] of [
      ['latin1', 'Windows-1252'],
      ['utf16le', 'UTF-16'],
    ] as const) {
      useIDEStore.setState({ consoleEntries: [] });
      const stop = startEncodingNotice();
      const file = await openBytes(bytes('(* válvula *)', encoding));
      expect(file.content()).toBe('(* válvula *)');
      expect(notices()).toHaveLength(1);
      expect(notices()[0]).toContain(name);
      useIDEStore.getState().updateFileContent(file.id, '(* válvula 2 *)');
      expect(await useIDEStore.getState().saveFile(file.id)).toBe(true);
      expect(file.written).toEqual(['(* válvula 2 *)']);
      useIDEStore.getState().updateFileContent(file.id, 'more');
      expect(output().filter((line) => line.includes('UTF-8'))).toHaveLength(1);
      expect(notices()).toHaveLength(1);
      stop();
      useIDEStore.setState({ loadedFiles: new Map(), activeFileId: null });
    }
  });

  it('UTF-8 is opened with no notice, with U+FFFD in it too', async () => {
    const stop = startEncodingNotice();
    for (const text of ['(* válvula *)', '(* \uFFFD *)']) {
      expect((await openBytes(Buffer.from(text, 'utf8'))).content()).toBe(text);
      expect(notices()).toEqual([]);
    }
    stop();
  });
});

describe('the work already saved under the name of a scene that ships with ZPLC', () => {
  const SCENE = 'scenes/Belt to sensor.scene.json';
  const MAP = 'scenes/Belt to sensor.plant-map.json';
  const SECOND = 'scenes/Belt to sensor 2.scene.json';
  const THIRD = 'scenes/Belt to sensor 3.scene.json';
  const ownMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Own"');
  const shipped = () => {
    const parsed = parseScene(sceneText);
    if (!('scene' in parsed)) throw new Error('the shipped scene does not parse');
    return parsed.scene;
  };
  const move = (by: number) => {
    const { editor } = usePlantEdit.getState();
    const part = editor!.toFile().parts[0]!;
    editor!.move(part.id, [part.position[0] + by, part.position[1], part.position[2]]);
  };
  const forget = () => usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
  /** The person saved this scene from ZPLC itself in the same session, so ZPLC has seen both files. */
  const own = async () => {
    for (const path of [...disk.keys()]) if (path.startsWith('scenes/Belt')) disk.delete(path);
    await saveScene(useIDEStore.getState().directoryHandle!, 'Belt to sensor', { ...shipped(), name: 'Own work' }, ownMap);
    return [disk.get(SCENE), disk.get(MAP)];
  };

  it('is never replaced by an edit of the shipped one: autosave and Save all, while it is edited and after Done', async () => {
    for (const save of [autosaveDocuments, saveAllDocuments])
      for (const done of [false, true]) {
        const before = await own();
        edit('belt-to-sensor', done);
        await save();
        expect([disk.get(SCENE), disk.get(MAP)]).toEqual(before);
        expect(disk.has(SECOND)).toBe(true);
        if (!done) {
          const saved = disk.get(SECOND);
          move(3);
          await save(); // the same edit goes on in the same file
          expect(disk.get(SECOND)).not.toBe(saved!);
          expect(disk.has(THIRD)).toBe(false);
          expect([disk.get(SCENE), disk.get(MAP)]).toEqual(before);
        }
        forget();
      }
    expect(questions()).toEqual([]);
  });

  it('nor is what a first edit of the shipped one saved, by a second that starts from the shipped one again', async () => {
    edit('belt-to-sensor', true);
    await saveAllDocuments();
    const first = disk.get(SCENE);
    const known = { scene: null, map: null };
    usePlantEdit.getState().begin({ scene: shipped(), map: JSON.parse(mapText), known }, 'belt-to-sensor');
    move(7);
    await saveAllDocuments();
    expect(disk.get(SCENE)).toBe(first!);
    expect(disk.has(SECOND)).toBe(true);
  });

  it('nor is a map alone under that name, and two saves at once write one scene', async () => {
    disk.set(MAP, ownMap);
    edit('belt-to-sensor', true);
    const results = await Promise.all([saveAllDocuments(), autosaveDocuments()]);
    expect(results[0]).toEqual({ saved: 1, failed: [] });
    expect(disk.get(MAP)).toBe(ownMap);
    expect([...disk.keys()].filter((path) => path.startsWith('scenes/Belt')).sort()).toEqual([
      SECOND.replace('.scene.', '.plant-map.'),
      SECOND,
      MAP,
    ]);
  });

  it('a save that begins while another one writes goes on in the same files, with no question', async () => {
    let writing!: () => void;
    const started = new Promise<void>((resolve) => (writing = resolve));
    const scenes = directory('scenes/');
    const slow = async (name: string, options?: { create?: boolean }) => ({
      ...(await scenes.getFileHandle(name, options)),
      createWritable: async () => {
        if (name.includes('plant-map')) writing(); // the scene is on the disk, its map is not
        await Bun.sleep(2);
        return fileAt(`scenes/${name}`).createWritable();
      },
    });
    const root = { ...directory(''), getDirectoryHandle: async () => ({ ...scenes, getFileHandle: slow }) };
    useIDEStore.setState({ directoryHandle: root as unknown as FileSystemDirectoryHandle });
    edit('belt-to-sensor');
    const first = autosaveDocuments();
    await started;
    move(2);
    const second = await saveAllDocuments();
    await first;
    expect(second).toEqual({ saved: 1, failed: [] });
    expect(questions()).toEqual([]);
    expect([...disk.keys()].filter((path) => path.startsWith('scenes/Belt'))).toEqual([SCENE, MAP]);
    expect(JSON.parse(disk.get(SCENE)!)).toEqual(usePlantEdit.getState().editor!.toFile());
  });

  it('a file of the session that another program changed is asked about; taking it leaves it, and the edit gets other files', async () => {
    const theirs = JSON.stringify({ ...shipped(), name: 'Theirs' });
    for (const choice of ['disk', 'mine'] as const) {
      for (const path of [...disk.keys()]) if (path.startsWith('scenes/Belt')) disk.delete(path);
      edit('belt-to-sensor');
      await saveAllDocuments();
      disk.set(SCENE, theirs);
      move(2);
      expect((await saveAllDocuments()).saved).toBe(0);
      expect(questions()).toEqual([SCENE]);
      resolveConflict(SCENE, choice);
      expect((await saveAllDocuments()).saved).toBe(1);
      expect(disk.get(SCENE) === theirs).toBe(choice === 'disk');
      expect(disk.has(SECOND)).toBe(choice === 'disk');
      forget();
    }
  });

  /** An edit of the shipped scene that is saved, changes more and is closed with Done. */
  const savedThenDone = async () => {
    for (const path of [...disk.keys()]) if (path.startsWith('scenes/Belt')) disk.delete(path);
    edit('belt-to-sensor');
    await saveAllDocuments();
    move(2);
    return JSON.parse(usePlantEdit.getState().end()!.scene) as unknown;
  };
  const scenes = () => [...disk.keys()].filter((path) => path.startsWith('scenes/Belt') && path.endsWith('.scene.json'));

  it('what an edit changed before Done goes to the file that edit created, and a new edit after that save to another one', async () => {
    for (const save of [autosaveDocuments, saveAllDocuments]) {
      const last = await savedThenDone();
      await save();
      expect(JSON.parse(disk.get(SCENE)!)).toEqual(last);
      expect(scenes()).toEqual([SCENE]);
      expect(questions()).toEqual([]);
      expect(usePlantEdit.getState().unsaved).toEqual({});
      const saved = disk.get(SCENE)!;
      edit('belt-to-sensor', true);
      await save();
      expect(scenes()).toEqual([SCENE, SECOND]);
      expect(disk.get(SCENE)).toBe(saved);
    }
  });

  it('it does too when the edit is opened again before the save, and when Done comes while a save writes', async () => {
    const last = (await savedThenDone()) as ReturnType<typeof shipped>;
    expect(usePlantEdit.getState().movedTo).toEqual({ ref: 'belt-to-sensor', name: 'Belt to sensor' });
    usePlantEdit.getState().begin({ scene: last, map: JSON.parse(mapText) }, 'file:Belt to sensor');
    move(1);
    await saveAllDocuments();
    expect(scenes()).toEqual([SCENE]);
    move(1);
    const saving = saveAllDocuments();
    move(1);
    const closed = JSON.parse(usePlantEdit.getState().end()!.scene) as unknown;
    await saving;
    await autosaveDocuments();
    expect(JSON.parse(disk.get(SCENE)!)).toEqual(closed);
    expect(scenes()).toEqual([SCENE]);
    expect(questions()).toEqual([]);
  });

  it('it does too when the first save of all runs after Done and fails half way', async () => {
    const scenesDirectory = directory('scenes/');
    let full = true;
    const getFileHandle = async (name: string, options?: { create?: boolean }) => {
      if (full && options?.create && name.includes('plant-map')) throw new Error('the disk is full');
      return scenesDirectory.getFileHandle(name, options);
    };
    const root = { ...directory(''), getDirectoryHandle: async () => ({ ...scenesDirectory, getFileHandle }) };
    useIDEStore.setState({ directoryHandle: root as unknown as FileSystemDirectoryHandle });
    edit('belt-to-sensor', true);
    expect((await saveAllDocuments()).saved).toBe(0);
    full = false;
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(scenes()).toEqual([SCENE]);
  });

  it('it does too when a crash comes before the save: its copy knows the file, and a changed file is asked about', async () => {
    for (const changed of [false, true]) {
      const last = await savedThenDone();
      const copies = await Promise.all(
        unsavedDocuments().map(async ({ path, content, disk: base }) => ({ path, content, mark: await sha256Text(base as string) })),
      );
      expect(copies.map((copy) => copy.path)).toEqual([SCENE]); // its map is saved
      forget();
      const theirs = JSON.stringify({ ...shipped(), name: 'Theirs' });
      if (changed) disk.set(SCENE, theirs);
      for (const { path, content, mark } of copies) expect(await restoreUnsaved(path, content, mark)).toBe(true);
      expect((await saveAllDocuments()).saved).toBe(changed ? 0 : 1);
      expect(questions()).toEqual(changed ? [SCENE] : []);
      if (changed) expect(disk.get(SCENE)).toBe(theirs);
      else expect(JSON.parse(disk.get(SCENE)!)).toEqual(last);
      expect(scenes()).toEqual([SCENE]);
      if (changed) resolveConflict(SCENE, 'disk');
      forget();
    }
  });

  it('nor is a file asked about after a crash when the edit began from what Done had shown of the saved scene', async () => {
    for (const path of [...disk.keys()]) if (path.startsWith('scenes/Belt')) disk.delete(path);
    edit('belt-to-sensor');
    await saveAllDocuments();
    const texts = usePlantEdit.getState().end()!;
    const known = { scene: texts.scene, map: texts.map }; // the plant is built from these texts, and the next edit from the plant
    usePlantEdit.getState().begin({ scene: JSON.parse(texts.scene), map: JSON.parse(texts.map), known }, 'file:Belt to sensor');
    move(2);
    const [copy] = unsavedDocuments();
    const mark = await sha256Text(copy!.disk as string);
    forget();
    expect(await restoreUnsaved(copy!.path, copy!.content, mark)).toBe(true);
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(questions()).toEqual([]);
  });

  it('after Done its file is asked about when another program changed it, as that of any scene of the project', async () => {
    const theirs = JSON.stringify({ ...shipped(), name: 'Theirs' });
    for (const choice of ['disk', 'mine'] as const) {
      const last = await savedThenDone();
      disk.set(SCENE, theirs);
      expect((await saveAllDocuments()).saved).toBe(0);
      expect(questions()).toEqual([SCENE]);
      expect(disk.get(SCENE)).toBe(theirs);
      resolveConflict(SCENE, choice);
      expect((await saveAllDocuments()).saved).toBe(choice === 'mine' ? 1 : 0);
      if (choice === 'mine') expect(JSON.parse(disk.get(SCENE)!)).toEqual(last);
      else expect(disk.get(SCENE)).toBe(theirs);
      expect(scenes()).toEqual([SCENE]);
      forget();
    }
  });

  it('a file that only ZPLC wrote is not asked about when the other one of the scene was refused', async () => {
    const paths = { 'belt-to-sensor': SCENE, 'file:second': 'scenes/second.scene.json', project: 'scene.json' };
    for (const [ref, path] of Object.entries(paths))
      for (const done of [false, true]) {
        for (const old of scenes()) disk.delete(old);
        disk.set(path, ref === 'belt-to-sensor' ? '' : sceneText);
        if (ref === 'belt-to-sensor') disk.delete(path);
        disk.delete(path.replace('scene.json', 'plant-map.json'));
        let refused = true;
        const guarded = (prefix: string) => {
          const folder = directory(prefix);
          const getFileHandle = async (name: string, options?: { create?: boolean }) => {
            if (refused && options?.create && name.includes('plant-map')) throw new Error('the file is read-only');
            return folder.getFileHandle(name, options);
          };
          return { ...folder, getFileHandle };
        };
        const root = { ...guarded(''), getDirectoryHandle: async () => guarded('scenes/') };
        useIDEStore.setState({ directoryHandle: root as unknown as FileSystemDirectoryHandle });
        edit(ref);
        expect((await saveAllDocuments()).saved).toBe(0);
        expect(disk.has(path)).toBe(true);
        move(2);
        const now = usePlantEdit.getState().editor!.toFile();
        if (done) usePlantEdit.getState().end();
        await Bun.sleep(1);
        // What a crash would leave has the map too, which is on no disk.
        if (ref === 'belt-to-sensor') expect(unsavedDocuments().map((copy) => copy.path)).toEqual([SCENE, MAP]);
        refused = false;
        expect((await saveAllDocuments()).saved).toBe(1);
        expect(questions()).toEqual([]);
        expect(JSON.parse(disk.get(path)!)).toEqual(now);
        if (ref === 'belt-to-sensor') expect(scenes()).toEqual([SCENE]);
        forget();
      }
  });

  it('nor are the bindings made in the saved scene since, when the first edit changed only a binding', async () => {
    const root = useIDEStore.getState().directoryHandle!;
    const known = { scene: null, map: null };
    const begin = () => usePlantEdit.getState().begin({ scene: shipped(), map: JSON.parse(mapText), known }, 'belt-to-sensor');
    begin();
    const [signal] = usePlantEdit.getState().editor!.signals();
    usePlantEdit.getState().mapEditor!.bind(signal!.name, 'Main.First');
    await saveAllDocuments();
    usePlantEdit.getState().end();
    const first = [disk.get(SCENE)!, disk.get(MAP)!];
    const more = first[1]!.replace('Main.First', 'Main.Second');
    offerPlantMap(root, 'file:Belt to sensor', more, first[1]);
    expect((await saveAllDocuments()).saved).toBe(1);
    begin(); // the shipped scene again
    move(3);
    await saveAllDocuments();
    expect([disk.get(SCENE), disk.get(MAP)]).toEqual([first[0], more]);
    expect(disk.has(SECOND)).toBe(true);
    expect(disk.get(SECOND.replace('.scene.', '.plant-map.'))).toBeDefined();
  });

  it('a name of 64 characters that is taken still gets a free one', async () => {
    const long = 'L'.repeat(64);
    disk.set(`scenes/${long}.scene.json`, sceneText);
    const scene = { ...shipped(), name: long };
    usePlantEdit.getState().begin({ scene, map: JSON.parse(mapText), known: { scene: null, map: null } }, 'belt-to-sensor');
    move(1);
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(disk.get(`scenes/${long}.scene.json`)).toBe(sceneText);
    expect(disk.has(`scenes/${'L'.repeat(58)} 2.scene.json`)).toBe(true);
  });

  it('nor by a recovery copy of such an edit, restored and saved', async () => {
    const before = await own();
    edit('belt-to-sensor', true);
    await Bun.sleep(5); // the name is looked for on the disk
    const copies = unsavedDocuments();
    expect(copies.map((copy) => copy.path)).toEqual([SECOND, SECOND.replace('.scene.', '.plant-map.')]);
    forget();
    for (const { path, content } of copies) expect(await restoreUnsaved(path, content)).toBe(true);
    expect((await saveAllDocuments()).saved).toBe(1);
    expect([disk.get(SCENE), disk.get(MAP)]).toEqual(before);
    expect(disk.has(SECOND)).toBe(true);
  });
});

describe('a question about a scene of the project that is open', () => {
  const theirs = JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' });
  const theirMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Theirs"');
  const mineMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
  const SECOND = 'scenes/second.scene.json';

  it('comes from autosave for a scene in scenes/ that changed outside, and autosave writes nothing until the answer', async () => {
    for (const done of [false, true]) {
      useIDEStore.setState({ directoryHandle: directory(''), consoleEntries: [] }); // nothing seen yet
      disk.set(SECOND, sceneText);
      edit('file:second', done);
      disk.set(SECOND, theirs);
      await autosaveDocuments();
      expect(questions()).toEqual([SECOND]);
      await autosaveDocuments();
      await autosaveDocuments();
      expect(disk.get(SECOND)).toBe(theirs);
      expect(output()).toHaveLength(1); // it waits: it does not fail again and again
      resolveConflict(SECOND, 'mine');
      await autosaveDocuments();
      expect(JSON.parse(disk.get(SECOND)!).name).toBe('Belt to sensor');
      usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
    }
  });

  it('stops the save of a plant map even when the disk has the known text again', async () => {
    const root = useIDEStore.getState().directoryHandle!;
    offerPlantMap(root, 'project', mineMap, mapText);
    await outside('plant-map.json', theirMap);
    expect(questions()).toEqual(['plant-map.json']);
    disk.set('plant-map.json', mapText);
    await expect(saveProjectPlantMap(root, mineMap, mapText)).rejects.toThrow('plant-map.json');
    expect(disk.get('plant-map.json')).toBe(mapText);
  });
});

describe('what the copies and the saves hold', () => {
  it('the bindings of the plant map editor that were not saved are among the recovery copies', () => {
    const root = useIDEStore.getState().directoryHandle!;
    const mine = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
    offerPlantMap(root, 'project', mine, mapText);
    offerPlantMap(root, 'file:second', mine, mapText);
    expect(unsavedDocuments()).toEqual([
      { path: 'plant-map.json', content: mine, disk: mapText },
      { path: 'scenes/second.plant-map.json', content: mine, disk: mapText },
    ]);
  });

  it('a save of a scene never writes the text of a map that cannot be read', async () => {
    const broken = '{ "schemaVersion": 2,';
    const parsed = parseScene(sceneText);
    if (!('scene' in parsed)) throw new Error('the shipped scene does not parse');
    usePlantEdit.setState({ running: false });
    for (const done of [false, true]) {
      disk.set('scene.json', sceneText);
      disk.set('plant-map.json', broken);
      useIDEStore.setState({ directoryHandle: directory('') });
      const known = { scene: sceneText, map: broken };
      usePlantEdit.getState().begin({ scene: parsed.scene, map: null, unreadableMap: broken, known }, 'project');
      const { editor } = usePlantEdit.getState();
      const part = editor!.toFile().parts[0]!;
      editor!.move(part.id, [part.position[0] + 1, part.position[1], part.position[2]]);
      if (done) usePlantEdit.getState().end();
      disk.delete('plant-map.json'); // taken away outside: a save that wrote the text would bring it back
      expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
      expect(disk.has('plant-map.json')).toBe(false);
      usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
    }
  });

  it('zplc.json changed in its tab and in Project Settings has one copy, of the settings, and the person is told once', async () => {
    const written: string[] = [];
    const target = {
      write: async (_root: string, path: string, content: string) => (written.push(`${path} ${content}`), true),
      discard: async () => true,
    };
    const tab = { id: 'file:zplc.json', name: 'zplc.json', path: 'zplc.json', content: '{ "name": "Tab" }', isModified: true };
    useNotifications.setState({ items: [] });
    const documents = { list: unsavedDocuments, watch: watchUnsavedDocuments };
    const stop = startRecoveryPersistence(useIDEStore, { target, rootIdOf: () => 'root', documents, onTwice: tellKeptOnce });
    try {
      useIDEStore.setState({ loadedFiles: new Map([[tab.id, tab]]) } as never);
      useIDEStore.getState().updateProjectConfig({ name: 'Settings' });
      await flushRecovery();
      await flushRecovery();
      expect(written).toHaveLength(1);
      expect(written[0]).toContain('Settings');
      const notices = useNotifications.getState().items.map((item) => item.title);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toContain('zplc.json');
    } finally {
      stop();
    }
  });

  it('a copy of zplc.json that is no settings yet goes back to its tab', async () => {
    const node = {
      id: 'file:zplc.json',
      name: 'zplc.json',
      type: 'file',
      path: 'zplc.json',
      language: 'JSON',
      handle: fileAt('zplc.json'),
    };
    const fileTree = { id: 'root', name: 'p', type: 'directory', path: '', children: [node] };
    useIDEStore.setState({ fileTree, openTabs: [] } as never);
    expect(await restoreUnsaved('zplc.json', '{ "name": "half', await markNow('zplc.json'))).toBe(true);
    expect(useIDEStore.getState().loadedFiles.get('file:zplc.json')?.content).toBe('{ "name": "half');
    useIDEStore.setState({ fileTree: null, openTabs: [], activeFileId: null });
  });
});

describe('a file that changed on disk between the crash and the Restore', () => {
  const theirScene = JSON.stringify({ ...JSON.parse(sceneText), name: 'Theirs' });
  const theirMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Theirs"');
  const mineMap = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
  const theirConfig = JSON.stringify({ ...CONFIG, name: 'Theirs' });
  const root = () => useIDEStore.getState().directoryHandle!;
  /** Each kind of file: how the person changes it, what another program writes, and what the disk holds when the person wins. */
  const KINDS: Array<[path: string, change: () => void, theirs: string, mine: string]> = [
    ['src/main.st', () => useIDEStore.getState().updateFileContent(MAIN, 'my hour'), 'theirs', 'my hour'],
    ['zplc.json', () => useIDEStore.getState().updateProjectConfig({ name: 'My hour' }), theirConfig, 'My hour'],
    ['scene.json', () => edit('project', true), theirScene, 'Belt to sensor'],
    ['scenes/second.scene.json', () => edit('file:second', true), theirScene, 'Belt to sensor'],
    ['plant-map.json', () => offerPlantMap(root(), 'project', mineMap, mapText), theirMap, 'Main.Mine'],
    ['scenes/second.plant-map.json', () => offerPlantMap(root(), 'file:second', mineMap, mapText), theirMap, 'Main.Mine'],
  ];
  const main = () => ({ id: MAIN, name: 'main.st', language: 'ST', path: 'src/main.st', handle: fileAt('src/main.st') });
  /** The application starts again and opens the same folder: nothing in memory, the settings and the text read from the disk. */
  const start = async () => {
    const text = disk.get('src/main.st')!;
    usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
    usePlantMapSave.setState({ offers: {} });
    useExternalConflicts.setState({ conflicts: [] });
    useIDEStore.setState({
      directoryHandle: directory(''),
      projectConfigDirty: false,
      loadedFiles: new Map([[MAIN, { ...main(), content: text, diskContent: text, isModified: false }]]),
      fileTree: { id: 'root', name: 'p', type: 'directory', path: '', children: [{ ...main(), type: 'file' }] },
    } as never);
    const read = await readProjectConfig(root());
    if (read.kind === 'valid') useIDEStore.setState({ projectConfig: read.config });
  };
  type Copy = { path: string; content: string; disk?: string | null };
  /** The copies the main process holds after the last change, with the mark as `electron/recoveryStore.ts` keeps it. */
  const copiesNow = async (): Promise<Copy[]> => {
    const kept = new Map<string, Copy>();
    const target = {
      write: async (_root: string, path: string, content: string, base?: string | null) => {
        kept.set(path, { path, content, disk: typeof base === 'string' ? await sha256Text(base) : base });
        return true;
      },
      discard: async () => true,
    };
    const documents = { list: unsavedDocuments, watch: watchUnsavedDocuments };
    const stop = startRecoveryPersistence(useIDEStore, { target, rootIdOf: () => 'root', documents });
    await flushRecovery();
    stop();
    return [...kept.values()];
  };
  const reset = async (path: string) => {
    disk.set('src/main.st', 'before');
    disk.set('zplc.json', JSON.stringify(CONFIG));
    for (const scene of ['scene.json', 'scenes/second.scene.json']) disk.set(scene, sceneText);
    for (const map of ['plant-map.json', 'scenes/second.plant-map.json']) disk.set(map, mapText);
    await start();
    return KINDS.find(([kind]) => kind === path)!;
  };
  afterEach(() => useIDEStore.setState({ fileTree: null, openTabs: [], activeFileId: null }));

  for (const [path] of KINDS) {
    it(`${path}: Restore asks, no save writes before the answer, and a second crash asks again`, async () => {
      const [, change, theirs, mine] = await reset(path);
      change();
      let [copy] = await copiesNow();
      expect(copy).toMatchObject({ path });
      disk.set(path, theirs);
      for (let crash = 0; crash < 2; crash += 1) {
        await start();
        expect(await restoreUnsaved(copy!.path, copy!.content, copy!.disk)).toBe(true);
        expect(questions()).toEqual([path]);
        await autosaveDocuments();
        expect((await saveAllDocuments()).saved).toBe(0);
        expect(disk.get(path)).toBe(theirs);
        [copy] = await copiesNow(); // the person answered nothing yet
      }
      resolveConflict(path, 'mine');
      expect((await saveAllDocuments()).saved).toBe(1);
      expect(disk.get(path)).toContain(mine);
    });

    it(`${path}: the disk's version is there to take, and the disk as it was asks nothing`, async () => {
      const [, change, theirs] = await reset(path);
      change();
      const [copy] = await copiesNow();
      await start();
      expect(await restoreUnsaved(copy!.path, copy!.content, copy!.disk)).toBe(true);
      expect(questions()).toEqual([]);
      disk.set(path, theirs);
      await start();
      await restoreUnsaved(copy!.path, copy!.content, copy!.disk);
      resolveConflict(path, 'disk');
      await saveAllDocuments();
      expect(disk.get(path)).toBe(theirs);
    });

    it(`${path}: an old copy with no mark asks when the disk has another text`, async () => {
      const [, change] = await reset(path);
      change();
      const [copy] = await copiesNow();
      await start();
      await restoreUnsaved(copy!.path, copy!.content);
      expect(questions()).toEqual([path]);
    });
  }

  it('what was saved meanwhile is the base of the next copy, and an open question about the settings leaves none', async () => {
    await reset('scene.json');
    edit('project');
    await saveAllDocuments();
    const { editor } = usePlantEdit.getState();
    const part = editor!.toFile().parts[0]!;
    editor!.move(part.id, [part.position[0] + 2, part.position[1], part.position[2]]);
    const [scene] = await copiesNow();
    expect(scene).toMatchObject({ path: 'scene.json', disk: await sha256Text(disk.get('scene.json')!) });

    await reset('zplc.json');
    useIDEStore.getState().updateProjectConfig({ name: 'My hour' });
    await outside('zplc.json', theirConfig);
    const [settings] = await copiesNow();
    await start();
    await restoreUnsaved(settings!.path, settings!.content, settings!.disk);
    expect(questions()).toEqual(['zplc.json']);
  });
});

describe('"Keep my version" of zplc.json ends the question', () => {
  const legacy = JSON.stringify({
    name: 'Theirs',
    version: '1.0.0',
    tasks: [{ name: 'Main', type: 'CYCLIC', interval: 20, priority: 2, file: 'main.st' }],
  });
  const latin1 = Buffer.from(JSON.stringify({ ...CONFIG, name: 'V\u00e1lvula' }), 'latin1');

  it('when the version on disk is of the older schema', async () => {
    for (const watched of [true, false]) {
      useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
      if (watched) await outside('zplc.json', legacy);
      else {
        disk.set('zplc.json', legacy);
        expect((await saveAllDocuments()).saved).toBe(0); // the save asks by itself
      }
      expect(questions()).toEqual(['zplc.json']);
      resolveConflict('zplc.json', 'mine');
      expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
      expect(questions()).toEqual([]);
      expect(JSON.parse(disk.get('zplc.json')!).name).toBe('Mine');
    }
  });

  it('when the version on disk is not UTF-8, and its letters are read whole', async () => {
    let written: string | null = null;
    const file = {
      kind: 'file',
      name: 'zplc.json',
      getFile: async () =>
        written === null
          ? {
              size: latin1.length,
              text: async () => new TextDecoder().decode(latin1),
              arrayBuffer: async () => new Uint8Array(latin1).buffer,
            }
          : { size: 1, text: async () => written },
      createWritable: async () => ({ write: async (text: string) => void (written = text), close: async () => undefined }),
    };
    const root = { ...directory(''), getFileHandle: async () => file } as unknown as FileSystemDirectoryHandle;
    const read = await readProjectConfig(root);
    if (read.kind !== 'valid') throw new Error('it does not open');
    expect(read.config.name).toBe('V\u00e1lvula');
    // Opened like that, the settings are saved with no question.
    useIDEStore.setState({ directoryHandle: root, projectConfig: read.config });
    useIDEStore.getState().updateProjectConfig({ version: '1.0.1' });
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(JSON.parse(written!)).toMatchObject({ name: 'V\u00e1lvula', version: '1.0.1' });
    written = null;
    const other = { ...root } as FileSystemDirectoryHandle; // the settings of the window come from an earlier text
    useIDEStore.setState({ directoryHandle: other });
    useIDEStore.getState().updateProjectConfig({ name: 'Mine' });
    expect((await saveAllDocuments()).saved).toBe(0);
    resolveConflict('zplc.json', 'mine');
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(JSON.parse(written!).name).toBe('Mine');
  });
});

describe('bindings made to a scene that Done closed and nobody saved', () => {
  it('belong to that one unsaved version: they are saved with it, and editing again goes on from them', async () => {
    const root = useIDEStore.getState().directoryHandle!;
    const mine = mapText.replace(/"point": "[^"]*"/, '"point": "Main.Mine"');
    edit('project', true);
    offerPlantMap(root, 'project', mine, mapText);
    expect(usePlantMapSave.getState().offers).toEqual({});
    const known = { scene: sceneText, map: mapText };
    const scene = usePlantEdit.getState().unsaved.project!.file;
    usePlantEdit.getState().begin({ scene, map: JSON.parse(mapText), known }, 'project'); // the document still draws the older map
    usePlantEdit.getState().end();
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(disk.get('plant-map.json')).toContain('Main.Mine');
    expect(questions()).toEqual([]);
  });
});
