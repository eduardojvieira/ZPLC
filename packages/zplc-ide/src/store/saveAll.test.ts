import { afterEach, describe, expect, it, mock } from 'bun:test';

import { projectLoaderStub } from '../test/projectLoaderStub';
import type { ProjectFile } from '../types';

await mock.module('../utils/projectLoader', () => projectLoaderStub({ loadProject: () => null, loadProjectAssets: () => null }));
const { saveAllDocuments, registerSaveAllParticipant, saveActiveConfiguration, offerPlantMapSave } = await import('./saveAll');
const { useConfigEditors } = await import('./useConfigEditors');
const { useIDEStore, unsavedSourceNames } = await import('./useIDEStore');

const original = useIDEStore.getState();
const file = (id: string, isModified: boolean) => ({ id, name: `${id}.st`, path: `src/${id}.st`, isModified }) as unknown as ProjectFile;

function stage(files: ProjectFile[], projectConfigDirty: boolean, failing: string[] = []) {
  const calls = { files: 0, config: 0 };
  useIDEStore.setState({
    loadedFiles: new Map(files.map((f) => [f.id, f])) as never,
    projectConfigDirty,
    saveAllFiles: async () => {
      calls.files += 1;
      const next = new Map(useIDEStore.getState().loadedFiles);
      for (const [id, f] of next) if (f.isModified && !failing.includes(id)) next.set(id, { ...f, isModified: false });
      useIDEStore.setState({ loadedFiles: next });
    },
    saveProjectConfig: async () => {
      calls.config += 1;
      useIDEStore.setState({ projectConfigDirty: false });
    },
  });
  return calls;
}

afterEach(() => {
  useIDEStore.setState({
    loadedFiles: original.loadedFiles,
    projectConfigDirty: original.projectConfigDirty,
    saveAllFiles: original.saveAllFiles,
    saveProjectConfig: original.saveProjectConfig,
    showSettings: original.showSettings,
  });
  useConfigEditors.getState().reset();
});

describe('Save all (FLW-005)', () => {
  it('FLW-005 Save all saves every modified file and the configuration, and names the ones that failed', async () => {
    const calls = stage([file('a', true), file('b', true), file('c', false)], true, ['b']);
    const result = await saveAllDocuments();
    expect(calls).toEqual({ files: 1, config: 1 });
    expect(result).toEqual({ saved: 2, failed: ['src/b.st'] });
    expect(useIDEStore.getState().projectConfigDirty).toBe(false);
  });

  it('with nothing modified it writes nothing', async () => {
    const calls = stage([file('a', false)], false);
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: [] });
    expect(calls).toEqual({ files: 0, config: 0 });
  });

  it('FLW-006 a plant scene joins Save all, and its failure is named without stopping the others', async () => {
    const calls = stage([file('a', true)], false);
    const leave = [
      registerSaveAllParticipant(async () => ({ saved: 1, failed: [] })),
      registerSaveAllParticipant(async () => ({ saved: 0, failed: ['scenes/line.scene.json'] })),
      registerSaveAllParticipant(async () => {
        throw new Error('plant map');
      }),
    ];
    try {
      expect(await saveAllDocuments()).toEqual({ saved: 2, failed: ['scenes/line.scene.json', 'plant map'] });
      expect(calls.files).toBe(1);
    } finally {
      for (const stop of leave) stop();
    }
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: [] });
  });

  it('a plant map edited outside a scene edit joins Save all through its own writer and is unsaved work for the guards', async () => {
    const calls = stage([file('a', true)], true);
    const written: string[] = [];
    const withdraw = offerPlantMapSave({
      key: 'project',
      text: '{}',
      name: 'plant-map.json',
      save: async () => {
        written.push('map');
        withdraw();
      },
    });
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);
    expect(unsavedSourceNames()).toContain('plant-map.json');
    expect(await saveAllDocuments()).toEqual({ saved: 3, failed: [] });
    expect(written).toEqual(['map']);
    expect(calls).toEqual({ files: 1, config: 1 });
    expect(unsavedSourceNames()).not.toContain('plant-map.json');
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: [] });
  });

  it('a plant map whose writer fails is named by Save all', async () => {
    stage([], false);
    const withdraw = offerPlantMapSave({
      key: 'project',
      text: '{}',
      name: 'plant-map.json',
      save: async () => {
        throw new Error('disk full');
      },
    });
    try {
      expect(await saveAllDocuments()).toEqual({ saved: 0, failed: ['plant-map.json'] });
    } finally {
      withdraw();
    }
  });
});

describe('Save with a configuration editor active (FLW-005)', () => {
  it('FLW-005 Save with the tasks editor active saves zplc.json and no program', async () => {
    const calls = stage([file('a', true)], true);
    useConfigEditors.getState().show('tasks');
    expect(await saveActiveConfiguration()).toEqual({ name: 'zplc.json', saved: true });
    expect(calls).toEqual({ files: 0, config: 1 });
    expect(useIDEStore.getState().loadedFiles.get('a')?.isModified).toBe(true);
  });

  it('FLW-005 Save with the plant map active saves its unsaved bindings through its editor, or says there is nothing', async () => {
    const calls = stage([file('a', true)], false);
    useConfigEditors.getState().show('plantMap');
    expect(await saveActiveConfiguration()).toBe('nothing');
    const written: string[] = [];
    const withdraw = offerPlantMapSave({ key: 'project', text: '{}', name: 'plant-map.json', save: async () => void written.push('map') });
    expect(await saveActiveConfiguration()).toEqual({ name: 'plant-map.json', saved: true });
    expect(written).toEqual(['map']);
    withdraw();
    expect(calls).toEqual({ files: 0, config: 0 });
  });

  it("with the plant map active Save saves only the map of the scene it shows, not another scene's", async () => {
    stage([], false);
    useConfigEditors.getState().show('plantMap');
    const written: string[] = [];
    const withdraw = offerPlantMapSave({
      key: 'file:other',
      text: '{}',
      name: 'other.plant-map.json',
      save: async () => void written.push('other'),
    });
    try {
      expect(await saveActiveConfiguration('project')).toBe('nothing');
      expect(await saveActiveConfiguration('file:other')).toEqual({ name: 'other.plant-map.json', saved: true });
      expect(written).toEqual(['other']);
    } finally {
      withdraw();
    }
  });

  it("FLW-005 with a file active Save is the file's: no configuration is saved", async () => {
    const calls = stage([file('a', true)], true);
    expect(await saveActiveConfiguration()).toBeNull();
    expect(calls).toEqual({ files: 0, config: 0 });
  });

  it('with the project Settings view active Save saves zplc.json and no program, or says there is nothing', async () => {
    const calls = stage([file('a', true)], false);
    useIDEStore.setState({ showSettings: true });
    expect(await saveActiveConfiguration()).toBe('nothing');
    useIDEStore.setState({ projectConfigDirty: true });
    expect(await saveActiveConfiguration()).toEqual({ name: 'zplc.json', saved: true });
    expect(calls).toEqual({ files: 0, config: 1 });
    expect(useIDEStore.getState().loadedFiles.get('a')?.isModified).toBe(true);
    useIDEStore.setState({ showSettings: false });
    expect(await saveActiveConfiguration()).toBeNull();
  });
});
