// A wrong point of the plant map is a problem after Build, with the map editor closed and the plant never started (R4 unit D, V2).
import { afterEach, beforeEach, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import { memoryFolder } from '../../test/memoryFolder';

const dom = await setupDom();
await stubProjectLoader();
const { useBuiltMapProblems } = await import('./useBuiltMapProblems');
const { usePlantMapProblems } = await import('./plantMapProblems');
const { usePlantProblems } = await import('./plantProblems');
const { usePlantMapSave } = await import('../../store/saveAll');
const { useIDEStore } = await import('../../store/useIDEStore');

const { disk, directory } = memoryFolder();
const map = (point: string) =>
  JSON.stringify({ schemaVersion: 2, target: { scene: 'S' }, signals: { 'Belt1.run': { direction: 'command', type: 'BOOL', point } } });
const Run = { region: 'OPI', addr: 0, type: 'BOOL', size: 1 };
const debugMap = { pou: { Main: { vars: { Run } } } };
const before = useIDEStore.getState();

/** What a successful build of the current sources leaves in the store. */
const build = () =>
  useIDEStore.setState((state) => ({
    compilerRunId: state.compilerRunId + 1,
    sameSourceRuns: undefined,
    builtProgram: { debugMap: debugMap as never, compilerRunId: state.compilerRunId + 1 },
  }));
const edit = () => useIDEStore.setState((state) => ({ compilerRunId: state.compilerRunId + 1, sameSourceRuns: undefined }));

function Probe() {
  useBuiltMapProblems();
  const problems = usePlantProblems();
  return <output>{problems.map((entry) => entry.kind === 'map' && entry.problem.detail?.point).join()}</output>;
}
const points = () => dom.screen.getByRole('status').textContent!.split(',').filter(Boolean);

beforeEach(() => {
  disk.clear();
  disk.set('scene.json', '{}');
  useIDEStore.setState({
    directoryHandle: directory(''),
    builtProgram: null,
    debug: { ...before.debug, debugMap: null, debugMapRunId: null },
  });
});
afterEach(() => {
  dom.act(() => {
    useIDEStore.setState(before, true);
    usePlantMapSave.setState({ offers: {} });
    usePlantMapProblems.setState({ problems: [], built: [] });
  });
});

it('says the point after the build and not before it, and forgets it when the program changes', async () => {
  disk.set('plant-map.json', map('Main.Nope'));
  dom.render(<Probe />);
  await dom.settle();
  expect(points()).toEqual([]);
  await dom.act(async () => build());
  await dom.waitFor(() => expect(points()).toEqual(['Main.Nope']));
  await dom.act(async () => edit()); // the point may be declared by now
  await dom.settle();
  expect(points()).toEqual([]);
});

it('says nothing of a right point, nor of a project with no scene, and reads the bindings that are not saved', async () => {
  disk.set('plant-map.json', map('Main.Run'));
  dom.render(<Probe />);
  await dom.act(async () => build());
  await dom.settle();
  expect(points()).toEqual([]);
  const offer = { key: 'project', text: map('Main.Other'), name: 'plant-map.json', save: async () => undefined };
  await dom.act(async () => usePlantMapSave.setState({ offers: { project: offer } }));
  await dom.waitFor(() => expect(points()).toEqual(['Main.Other']));
  disk.delete('scene.json');
  disk.set('plant-map.json', map('Main.Nope'));
  await dom.act(async () => usePlantMapSave.setState({ offers: {} }));
  await dom.act(async () => build());
  await dom.settle();
  expect(points()).toEqual([]);
});
