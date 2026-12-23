/**
 * When a running editor may show power (LNG-006): the rung on screen is the one that was built, and the program executes. The
 * editor reads the store, the debug map of a real build and the state the command bar publishes, as the application does.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import { publishCommandState, resetCommandsForTest } from '../../commands/bus';
import { compileSingleFileWithTask } from '../../compiler';
import { serializeLDModel, type LDModel } from '../../models/ld';
import { loadLDFile } from '../../models/visualFileLoad';
import { monitorKey } from '../../monitoring/debugVariables';
import type { Reading } from '../../monitoring/elementStates';
import type { Transport } from '../../runtime/transport';
import { publishVmInfo } from '../../store/vmInfo';
import { registerPlantTransport } from '../../store/useTransport';
import { box, coil, contact, rungsFile, variable } from '../../transpiler/ldFunctionFixture';
import type { ProjectFileWithHandle } from '../../types';

const dom = await setupDom();
await stubProjectLoader();
const { default: LDEditor } = await import('./LDEditor');
const { useIDEStore } = await import('../../store/useIDEStore');

const PATH = 'src/main.ld.json';
const cellsOf = (...cells: Array<Record<string, unknown> | null>) => [{ cols: cells.length, grid: [cells] }];
const [A, C, Y] = [contact('a', 'A'), contact('c', 'C'), coil('k', 'Y')];
const DECLARED = {
  local: [variable('A', 'BOOL'), variable('C', 'BOOL'), variable('Y', 'BOOL'), variable('Z', 'BOOL'), variable('L', 'INT')],
};
const BUILT = rungsFile(DECLARED, cellsOf(A, C, Y, null));
const textOf = (file: unknown) => JSON.stringify(file);

const initial = useIDEStore.getState();
const info = (cycles: number) => publishVmInfo({ pc: 0, sp: 0, halted: false, cycles, error: 0 });

/** Opens `file`, builds and loads it, and gives the values the poll read. */
function session(file: unknown, values: Record<string, Reading>) {
  const content = textOf(file);
  const open: ProjectFileWithHandle = {
    id: PATH,
    name: 'main.ld.json',
    language: 'LD',
    content,
    isModified: false,
    path: PATH,
    parentPath: 'src',
  };
  useIDEStore.setState({ loadedFiles: new Map([[PATH, open]]), activeFileId: PATH });
  const { debugMap } = compileSingleFileWithTask(content, 'LD', { sourceRef: PATH, programName: 'Main' });
  const store = useIDEStore.getState();
  store.setDebugMap(debugMap);
  store.setDebugMode('simulation');
  store.updateLiveValues(new Map(Object.entries(values).map(([name, value]) => [monitorKey(PATH, name), value as boolean])));
  publishCommandState({ vmState: 'running', connected: true });
  info(12);
}
function Editor() {
  const content = useIDEStore((state) => state.loadedFiles.get(PATH)!.content);
  const loaded = loadLDFile('main.ld.json', content);
  if (!loaded.ok) throw new Error('the fixture does not load');
  const save = (model: LDModel) => useIDEStore.getState().updateFileContent(PATH, serializeLDModel(model));
  return <LDEditor model={loaded.model} onChange={save} />;
}
const live = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-ld-rung-id] [data-wire]')].filter((wire) => wire.getAttribute('stroke-width') === '3').length;
const edit = (file: unknown) => dom.act(() => useIDEStore.getState().updateFileContent(PATH, textOf(file)));

beforeEach(() => resetCommandsForTest());
afterEach(() => {
  dom.act(() => {
    useIDEStore.setState(initial, true);
    publishVmInfo(null);
  });
});

const CUT = { A: true, C: false, Y: false, _rung1_result: false };
const ON = { A: true, C: true, Y: true, _rung1_result: true };

describe('LNG-006 a rung that is not the one that was built shows no power', () => {
  const edits: Array<[string, unknown]> = [
    ['a contact is deleted', rungsFile(DECLARED, cellsOf(A, null, Y, null))],
    ['an element is added on a bare wire', rungsFile(DECLARED, cellsOf(A, C, Y, contact('n', 'A')))],
    ['an element is moved', rungsFile(DECLARED, cellsOf(A, C, null, Y))],
    ['a column is inserted', rungsFile(DECLARED, cellsOf(null, A, C, Y, null))],
    ['a contact becomes normally closed', rungsFile(DECLARED, cellsOf(A, { ...C, type: 'contact_nc' }, Y, null))],
    ['a contact names another variable', rungsFile(DECLARED, cellsOf(A, contact('c', 'A'), Y, null))],
  ];
  for (const [name, file] of edits) {
    it(`${name}: every wire is neutral, and undoing it gives the power back`, () => {
      session(BUILT, ON);
      const { container } = dom.render(<Editor />);
      const whole = live(container);
      expect(whole).toBeGreaterThan(5);
      edit(file);
      expect(live(container)).toBe(0);
      expect(container.querySelector('[data-powered="true"]')).toBeNull();
      edit(BUILT);
      expect(live(container)).toBe(whole);
    });
  }

  it('the power stops where it is cut before the edit, and a deleted open contact does not feed the coil', () => {
    session(BUILT, CUT);
    const { container } = dom.render(<Editor />);
    expect(container.querySelector('[data-ld-cell="0,1"]')!.getAttribute('data-powered')).toBe('true');
    edit(edits[0]![1]);
    expect(live(container)).toBe(0);
  });

  it('an operator that changes in a box is a change, though the debug map reads the same variables', () => {
    const rung = (name: string, limit: string) => rungsFile(DECLARED, cellsOf(box('f', name, ['L', limit]), Y));
    session(rung('GT', '5'), { L: 9, Y: true, _rung1_result: true, _rung1_result_2: true });
    const { container } = dom.render(<Editor />);
    expect(live(container)).toBeGreaterThan(3);
    edit(rung('LT', '5'));
    expect(live(container)).toBe(0);
    edit(rung('GT', '50'));
    expect(live(container)).toBe(0);
  });

  it('a branch that ends elsewhere is a change; a comment, another id and the edit of another rung are not', () => {
    const wired = (endCol: number, comment?: string, second = 'A', id = 'a') => {
      const file = rungsFile(DECLARED, [
        {
          cols: 3,
          grid: [
            [{ ...A, id }, null, Y],
            [C, null, null],
          ],
          branches: [{ id: 'b', startCol: 0, endCol, rows: [0, 1] }],
        },
        { cols: 2, grid: [[contact('x', second), coil('z', 'Z')]] },
      ]) as unknown as LDModel;
      for (let col = 0; col <= endCol; col++) file.rungs[0]!.grid![1]![col]!.hasWire = true;
      if (comment) file.rungs[0]!.comment = comment;
      return file;
    };
    session(wired(0), { ...ON, _rung2_result: true });
    const { container } = dom.render(<Editor />);
    const first = () => live(container.querySelector<HTMLElement>('[data-ld-rung-id="r1"]')!.parentElement!);
    const whole = live(container);
    edit(wired(0, 'a comment'));
    expect(live(container)).toBe(whole);
    edit(wired(0, undefined, 'A', 'another'));
    expect(live(container)).toBe(whole);
    edit(wired(0, undefined, 'C'));
    expect(first()).toBeGreaterThan(0);
    expect(live(container)).toBeLessThan(whole);
    edit(wired(1));
    expect(live(container)).toBeLessThan(whole);
    expect(live(container)).toBeGreaterThan(0);
  });

  it('a file opened after the program was loaded shows power while no source changed, and none after', () => {
    session(BUILT, ON);
    const file = useIDEStore.getState().loadedFiles.get(PATH)!;
    useIDEStore.setState({ loadedFiles: new Map() });
    useIDEStore.getState().setDebugMap(useIDEStore.getState().debug.debugMap);
    useIDEStore.setState({ loadedFiles: new Map([[PATH, file]]) });
    const { container } = dom.render(<Editor />);
    expect(live(container)).toBeGreaterThan(5);
    edit(BUILT);
    expect(live(container)).toBe(0);
  });
});

describe('LNG-006 a program that does not execute has no power to show', () => {
  const values = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-ld-cell] [data-signal]')].map((badge) => badge.textContent);

  it('after Stop the wires are neutral and the badges keep the last values; paused keeps the power', () => {
    session(BUILT, ON);
    const { container } = dom.render(<Editor />);
    const [whole, badges] = [live(container), values(container)];
    dom.act(() => publishCommandState({ vmState: 'paused' }));
    expect(live(container)).toBe(whole);
    for (const vmState of ['idle', 'error']) {
      dom.act(() => publishCommandState({ vmState }));
      expect(live(container)).toBe(0);
      expect(values(container)).toEqual(badges);
    }
    dom.act(() => publishCommandState({ vmState: 'running' }));
    expect(live(container)).toBe(whole);
  });

  it('a program that has executed no scan has no power, though its normally closed contacts read FALSE', () => {
    session(rungsFile(DECLARED, cellsOf({ ...A, type: 'contact_nc' }, Y)), { A: false, Y: false, _rung1_result: false });
    info(0);
    const { container } = dom.render(<Editor />);
    dom.act(() => publishCommandState({ vmState: 'paused' }));
    expect(live(container)).toBe(0);
    dom.act(() => info(1));
    expect(live(container)).toBeGreaterThan(3);
  });

  it('with a plant the state of the plant session decides: it leaves the program paused between steps', () => {
    session(BUILT, ON);
    dom.act(() => publishCommandState({ vmState: 'paused' }));
    let state: Transport['state'] = 'running';
    const listeners = new Set<(next: Transport['state']) => void>();
    const nothing = async () => undefined;
    const unregister = registerPlantTransport({
      kind: 'plant',
      get state() {
        return state;
      },
      slowdown: 1,
      run: nothing,
      pause: nothing,
      step: nothing,
      stop: nothing,
      reset: nothing,
      onChange: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    });
    const { container } = dom.render(<Editor />);
    const go = (next: Transport['state']) =>
      dom.act(() => {
        state = next;
        listeners.forEach((listener) => listener(next));
      });
    expect(live(container)).toBeGreaterThan(5);
    go('stopped');
    expect(live(container)).toBe(0);
    go('held');
    expect(live(container)).toBeGreaterThan(5);
    dom.act(() => unregister());
  });
});
