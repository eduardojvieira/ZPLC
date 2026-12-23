import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';
import type { PlantSceneFile } from './contracts';
import { createPlantCore } from './core/plantCore';
import { parseScene } from './core/scene';
await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { usePlantEdit, sceneToSave } = await import('./editSession');
const { usePlantDocument } = await import('../store/usePlantDocument');
const { useConfigEditors } = await import('../store/useConfigEditors');
const { useIDEStore } = await import('../store/useIDEStore');

const SCENES = join(import.meta.dir, '../../plant-scenes');
const sceneOf = (id: string): PlantSceneFile => {
  const parsed = parseScene(readFileSync(join(SCENES, id, 'scene.json'), 'utf8'));
  if ('problems' in parsed) throw new Error(JSON.stringify(parsed.problems));
  return parsed.scene;
};

afterEach(() => {
  usePlantEdit.getState().setRunning(false);
  usePlantEdit.getState().end();
  usePlantEdit.setState({ unsaved: {} });
  usePlantDocument.getState().close();
  useConfigEditors.getState().reset();
  useIDEStore.setState({ showSettings: false });
});

describe('the plant edit session (SCN-008, PLS-005)', () => {
  it('SCN-008 begin, undo and redo are refused while the plant runs and the trace hash is unchanged', async () => {
    const scene = sceneOf('belt-to-sensor');
    // the trace of a plant core built from a scene text and run for two seconds
    const trace = async (text: string) => {
      const core = await createPlantCore(JSON.parse(text) as PlantSceneFile);
      for (let scan = 0; scan < 200; scan += 1) core.advance(10);
      const hash = await core.traceHash();
      core.dispose();
      return hash;
    };
    const original = await trace(JSON.stringify(scene));
    const edit = usePlantEdit.getState;
    // begin refused while running: no editor, no scene reference
    edit().setRunning(true);
    edit().begin({ scene, map: null }, 'belt-to-sensor');
    expect(edit().editor).toBeNull();
    expect(edit().sceneRef).toBeNull();
    // begun while stopped; a part removed and the removal undone, so a redo would remove it again; then the plant runs
    const session = (running: boolean) => {
      edit().setRunning(false);
      edit().begin({ scene, map: null }, 'belt-to-sensor');
      edit().editor!.remove(scene.parts[0]!.id);
      edit().undo();
      edit().setRunning(running);
      const version = edit().version;
      edit().redo();
      edit().undo();
      edit().redo();
      if (running) {
        edit().begin({ scene: sceneOf('counted-queue'), map: null }, 'counted-queue');
        expect(edit().version).toBe(version);
        expect(edit().sceneRef).toBe('belt-to-sensor');
      }
      edit().setRunning(false);
      return edit().end()!.scene;
    };
    // refused while running: the plant rebuilt from the session is the original plant
    expect(await trace(session(true))).toBe(original);
    // the positive control: the same redo while stopped removes the part, and the trace differs
    expect(await trace(session(false))).not.toBe(original);
  });

  it('SCN-008 end returns the texts the plant is rebuilt from and closes the session', () => {
    const scene = sceneOf('belt-to-sensor');
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map: null }, 'belt-to-sensor');
    edit().editor!.remove(scene.parts[0]!.id);
    const texts = edit().end();
    expect(JSON.parse(texts!.scene).parts.length).toBe(scene.parts.length - 1);
    expect(texts!.map).toBe(''); // nothing bound and no map before: no map text
    expect(edit().editor).toBeNull();
    expect(edit().mapEditor).toBeNull();
    expect(edit().end()).toBeNull();
  });

  it('PLS-005 an edit through the session editor bumps the version every view reads', () => {
    const scene = sceneOf('belt-to-sensor');
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map: null }, 'belt-to-sensor');
    const seen: (string | null)[] = [];
    const stop = usePlantEdit.subscribe((state) => seen.push(state.editor?.state().selection ?? null));
    edit().editor!.select(scene.parts[1]!.id);
    stop();
    expect(seen).toEqual([scene.parts[1]!.id]);
  });
  it('SCN-011 the map editor follows the signals of the scene as parts are added, and keeps its bindings', () => {
    const scene = sceneOf('belt-to-sensor');
    const map = JSON.parse(readFileSync(join(SCENES, 'belt-to-sensor', 'plant-map.json'), 'utf8'));
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map }, 'belt-to-sensor');
    const bound = Object.keys(edit().mapEditor!.map().signals);
    expect(bound.length).toBeGreaterThan(0);
    edit().editor!.place('pb-new', 'push-button', [6, 0, 6]);
    const fresh = edit()
      .editor!.signals()
      .map((signal) => signal.name)
      .filter((name) => !bound.includes(name));
    expect(fresh.length).toBeGreaterThan(0);
    // the map editor of the session knows the new signals (a binding for each can be made in the plant map editor)...
    const known = edit()
      .mapEditor!.check({ inputs: [], outputs: [] })
      .map((problem) => problem.path);
    for (const name of fresh) expect(known).toContain(`signals.${name}`);
    // ...and the bindings it had are kept
    expect(Object.keys(edit().mapEditor!.map().signals)).toEqual(bound);
  });
  it('SCN-010 undoing the removal or the new name of a part brings its bindings back, and redo takes them again (R4-18)', () => {
    const scene = sceneOf('belt-to-sensor');
    const map = JSON.parse(readFileSync(join(SCENES, 'belt-to-sensor', 'plant-map.json'), 'utf8'));
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map }, 'belt-to-sensor');
    const before = edit().mapEditor!.map();
    const belt = scene.parts.find((part) => part.name === 'Belt1')!;
    const bound = () => Object.keys(edit().mapEditor!.map().signals);
    edit().editor!.remove(belt.id);
    expect(bound()).not.toContain('Belt1.run');
    edit().undo();
    expect(edit().mapEditor!.map()).toEqual(before);
    edit().redo();
    expect(bound()).not.toContain('Belt1.run');
    edit().undo();
    edit().editor!.configure(belt.id, { name: 'Infeed' });
    edit().mapEditor!.bind('Infeed.run', 'BeltToSensor.Other');
    edit().undo(); // the binding
    edit().undo(); // the name
    expect(edit().mapEditor!.map()).toEqual(before);
    edit().redo();
    edit().redo();
    expect(edit().mapEditor!.map().signals['Infeed.run']?.point).toBe('BeltToSensor.Other');
  });
  it('FLW-005 Save writes the edited scene when the active document is the plant document or the plant map editor', () => {
    const scene = sceneOf('belt-to-sensor');
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map: null }, 'project');
    usePlantDocument.getState().show();
    expect(sceneToSave(undefined)).toBeNull(); // nothing edited yet
    edit().editor!.remove(scene.parts[0]!.id);
    expect(sceneToSave(undefined)).toBe('project');
    // the plant map editor shown in the other group: its bindings are saved with the scene
    useConfigEditors.getState().show('plantMap');
    usePlantDocument.getState().deselect();
    expect(sceneToSave(undefined)).toBe('project');
    // another configuration editor or a file shown: Save is that document's
    useConfigEditors.getState().show('tasks');
    expect(sceneToSave(undefined)).toBeNull();
    useConfigEditors.getState().deselect();
    expect(sceneToSave(undefined)).toBeNull();
  });

  it("with project Settings shown over the plant document or map, Save is not the scene's; with Settings closed it is", () => {
    const edit = usePlantEdit.getState;
    edit().begin({ scene: sceneOf('belt-to-sensor'), map: null }, 'project');
    edit().editor!.remove(edit().editor!.state().scene.parts[0]!.id);
    usePlantDocument.getState().show();
    useIDEStore.setState({ showSettings: true });
    expect(sceneToSave(undefined)).toBeNull();
    usePlantDocument.getState().deselect();
    useConfigEditors.getState().show('plantMap');
    expect(sceneToSave(undefined)).toBeNull();
    useIDEStore.setState({ showSettings: false });
    expect(sceneToSave(undefined)).toBe('project');
  });

  it('SCN-010 a binding made in the plant map is a step of the plant undo stack, in order with the scene edits (PLS-005)', () => {
    const scene = sceneOf('belt-to-sensor');
    const map = JSON.parse(readFileSync(join(SCENES, 'belt-to-sensor', 'plant-map.json'), 'utf8'));
    const edit = usePlantEdit.getState;
    edit().begin({ scene, map }, 'belt-to-sensor');
    const [signal, entry] = Object.entries(edit().mapEditor!.map().signals)[0]!;
    const part = scene.parts[0]!;
    const point = () => edit().mapEditor!.map().signals[signal]?.point;
    // the scene edit moves a part: a rename would rename its signals too
    const position = () => JSON.stringify(edit().editor!.state().scene.parts[0]!.position);
    edit().editor!.move(part.id, [2, part.position[1], 2]);
    const movedTo = position();
    edit().mapEditor!.unbind(signal);
    edit().mapEditor!.bind(signal, 'Main.Other', entry.range, entry.type === 'BOOL' ? undefined : entry.type);
    expect(point()).toBe('Main.Other');
    // undo takes back the binding, then the unbinding, then the scene edit: the last edit first, whichever editor made it
    edit().undo();
    expect(point()).toBeUndefined();
    expect(position()).toBe(movedTo);
    edit().undo();
    expect(point()).toBe(entry.point);
    expect(position()).toBe(movedTo);
    edit().undo();
    expect(position()).toBe(JSON.stringify(part.position));
    // redo puts them back in the same order
    edit().redo();
    expect(position()).toBe(movedTo);
    expect(point()).toBe(entry.point);
    edit().redo();
    edit().redo();
    expect(point()).toBe('Main.Other');
    // an undone binding is not redone after a new edit
    edit().undo();
    edit().editor!.move(part.id, [-2, part.position[1], -2]);
    const again = position();
    edit().redo();
    expect(point()).toBeUndefined();
    expect(position()).toBe(again);
  });
});
