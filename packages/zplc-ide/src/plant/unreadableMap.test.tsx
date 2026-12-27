/** A `plant-map.json` that cannot be read is said, and nothing writes over it (R4-16). */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await import('./core/plantCore');
const { parseScene } = await import('./core/scene');
const { usePlantEdit } = await import('./editSession');
const { readMapText } = await import('./mapText');
const { PlantMapEditor } = await import('./ui/PlantMapEditor');
const { followExternalChange, useExternalConflicts } = await import('../store/externalChangeWatch');
const { saveAllDocuments, usePlantMapSave } = await import('../store/saveAll');
const { useIDEStore } = await import('../store/useIDEStore');

const SCENE = join(import.meta.dir, '../../plant-scenes/belt-to-sensor');
const sceneText = readFileSync(join(SCENE, 'scene.json'), 'utf8');
const mapText = readFileSync(join(SCENE, 'plant-map.json'), 'utf8');
const good = JSON.parse(mapText);
const parsed = parseScene(sceneText);
if (!('scene' in parsed)) throw new Error('the shipped scene does not parse');
const { scene } = parsed;

const BROKEN: Record<string, string> = {
  'cut short': mapText.slice(0, -30),
  'with a key it does not know': JSON.stringify({ ...good, note: 'line 3' }),
  'of a newer version': JSON.stringify({ ...good, schemaVersion: 3 }),
  'an empty object': '{}',
};

const disk = new Map<string, string>();
const folder = () =>
  ({
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      if (!disk.has(name) && !options?.create) throw Object.assign(new Error('not found'), { name: 'NotFoundError' });
      return {
        getFile: async () => ({ size: disk.get(name)!.length, text: async () => disk.get(name)! }),
        createWritable: async () => ({ write: async (text: string) => void disk.set(name, text), close: async () => undefined }),
      };
    },
  }) as unknown as FileSystemDirectoryHandle;
const realRefreshFileTree = useIDEStore.getState().refreshFileTree;

beforeEach(() => {
  disk.clear();
  disk.set('scene.json', sceneText);
  useIDEStore.setState({
    directoryHandle: folder(), // a project just opened
    isProjectOpen: true,
    projectConfigDirty: false,
    loadedFiles: new Map(),
    refreshFileTree: async () => undefined,
  });
});
afterEach(() => {
  usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {} });
  usePlantMapSave.setState({ offers: {} });
  useExternalConflicts.setState({ conflicts: [], notices: [], review: null });
  useIDEStore.setState({ directoryHandle: null, isProjectOpen: false, refreshFileTree: realRefreshFileTree });
});

describe('a plant map that cannot be read (R4-16)', () => {
  it('has a problem to show, and a map that ZPLC wrote before it was complete has none', () => {
    for (const [what, text] of Object.entries(BROKEN)) expect([what, Boolean(readMapText(text).problem)]).toEqual([what, true]);
    expect(readMapText(undefined)).toEqual({ map: null, problem: null });
    expect(readMapText(mapText)).toEqual({ map: good, problem: null });
    const noScaling = { direction: 'sensor', type: 'INT', point: 'Main.Level' };
    for (const signals of [{}, { 'Tank1.level': noScaling }]) expect(readMapText(JSON.stringify({ ...good, signals })).problem).toBeNull();
  });

  for (const [what, text] of Object.entries(BROKEN)) {
    it(`${what}: the scene is edited and saved, the map stays as it is`, async () => {
      disk.set('plant-map.json', text);
      const edit = usePlantEdit.getState;
      for (const done of [false, true]) {
        edit().begin({ scene, map: null, unreadableMap: text, known: { scene: disk.get('scene.json')!, map: text } }, 'project');
        const signal = edit().editor!.signals()[0]!.name;
        expect(edit().mapEditor!.bind(signal, 'Main.Start')).not.toBeNull();
        const part = edit().editor!.toFile().parts[0]!;
        edit().editor!.move(part.id, [part.position[0] + 1, part.position[1], part.position[2] + 1]);
        if (done) expect(edit().end()?.map).toBe(text); // the plant is built again from it, and says the problem again
        expect((await saveAllDocuments()).failed).toEqual([]);
        expect(disk.get('scene.json')).not.toBe(sceneText);
        expect(disk.get('plant-map.json')).toBe(text);
        edit().end();
      }
    });

    it(`${what}: the plant map editor says it and offers nothing to save`, async () => {
      disk.set('plant-map.json', text);
      const view = dom.render(<PlantMapEditor />);
      await dom.waitFor(() => expect(view.container.querySelector('[data-plant-map-unreadable]')).not.toBeNull());
      expect(view.container.querySelector('[data-plant-map-unreadable]')?.textContent).toContain('plant-map.json');
      expect(view.container.querySelector('[data-plant-map-save]')).toBeNull();
      expect(view.container.querySelectorAll('tr[data-signal] input:not([disabled])')).toHaveLength(0);
    });
  }

  it('is taken as soon as it is corrected outside, and the edits of the scene stay', async () => {
    disk.set('plant-map.json', BROKEN['cut short']!);
    const edit = usePlantEdit.getState;
    const cut = BROKEN['cut short']!;
    edit().begin({ scene, map: null, unreadableMap: cut, known: { scene: disk.get('scene.json')!, map: cut } }, 'project');
    const part = edit().editor!.toFile().parts[0]!;
    edit().editor!.move(part.id, [part.position[0] + 1, part.position[1], part.position[2] + 1]);
    disk.set('plant-map.json', mapText);
    await followExternalChange({ paths: ['plant-map.json'], overflow: false });
    expect(useExternalConflicts.getState().conflicts).toEqual([]);
    expect(JSON.parse(edit().unsaved.project!.map)).toEqual(good);
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(JSON.parse(disk.get('plant-map.json')!)).toEqual(good);
  });
});
