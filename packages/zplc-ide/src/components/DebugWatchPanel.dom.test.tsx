import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { DebugWatchPanel } = await import('./DebugWatchPanel');

function prepare(debug: Record<string, unknown> = {}) {
  dom.patchStore(useIDEStore, {
    debug: {
      ...useIDEStore.getState().debug,
      mode: 'none',
      watchVariables: [],
      forcedValues: new Map(),
      forcesUnconfirmed: false,
      ...debug,
    },
  } as never);
}

describe('Watch and force (CMP-054, IDE-019, UX-009) in a DOM', () => {
  it('without a watched variable shows the empty state, whose action opens the add form', async () => {
    prepare();
    const { user } = dom.render(<DebugWatchPanel />);
    expect(dom.screen.getByText(dom.t('panel.watch.empty.title'))).toBeTruthy();
    await user.click(dom.screen.getByRole('button', { name: dom.t('panel.watch.empty.action') }));
    expect(dom.screen.getByRole('combobox', { name: (_name, element) => element.tagName === 'INPUT' })).toBeTruthy();
  });

  it('adds a variable by typing its path and pressing Enter, lists it in a table, and removes it by its named button', async () => {
    prepare();
    const { user } = dom.render(<DebugWatchPanel />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.addVariable') }));
    const path = dom.screen.getByRole('combobox', { name: (_name, element) => element.tagName === 'INPUT' });
    expect(document.activeElement === path).toBe(true);
    await user.keyboard('Main.counter{Enter}');
    expect(useIDEStore.getState().debug.watchVariables).toEqual(['Main.counter']);
    expect(dom.screen.getByRole('cell', { name: 'Main.counter' })).toBeTruthy();
    await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.remove') }));
    expect(useIDEStore.getState().debug.watchVariables).toEqual([]);
  });

  it('says where a value can be edited: on a board only a force changes it, in a simulation both', () => {
    const force = async () => undefined;
    prepare({ mode: 'hardware', watchVariables: ['Main.counter'] });
    const board = dom.render(<DebugWatchPanel hasActiveSerialSession toggleForceValue={force} />);
    expect(document.body.textContent).toContain('Direct value edits are simulation-only. Use Force for a board.');
    board.unmount();
    prepare({ mode: 'simulation', watchVariables: ['Main.counter'] });
    dom.render(<DebugWatchPanel toggleForceValue={force} />);
    expect(document.body.textContent).toContain(dom.t('workbench.watch.hintSimulation'));
    expect(document.body.textContent).not.toContain(dom.t('workbench.watch.hintSerial'));
  });

  it('closes the add form with its named button and clears it', async () => {
    prepare();
    const { user } = dom.render(<DebugWatchPanel />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.addVariable') }));
    await user.keyboard('abc');
    await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.closeForm') }));
    expect(dom.screen.queryByRole('combobox', { name: (_name, element) => element.tagName === 'INPUT' })).toBeNull();
  });

  it('names its columns, sorts by a column header button and says so in aria-sort', async () => {
    prepare({ watchVariables: ['Zeta', 'Alpha'] });
    const { user } = dom.render(<DebugWatchPanel />);
    const nameHeader = dom.screen.getAllByRole('columnheader')[0]!;
    expect(nameHeader.getAttribute('aria-sort')).toBe('none');
    await user.click(dom.screen.getByRole('button', { name: dom.t('panel.watch.sort', { column: dom.t('panel.watch.col.name') }) }));
    expect(nameHeader.getAttribute('aria-sort')).toBe('ascending');
    const names = dom.screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('td')?.textContent);
    expect(names).toEqual(['Alpha', 'Zeta']);
  });

  it('a row that has no value to read says why, or names a member to watch', async () => {
    const { compileSingleFileWithTask } = await import('../compiler');
    const source = `TYPE Mode : (Idle, Busy); END_TYPE
FUNCTION_BLOCK Station
VAR State : Mode; END_VAR
  State := Busy;
END_FUNCTION_BLOCK
PROGRAM Line
VAR S : Station; Clock : TON; END_VAR
  S(); Clock(IN := TRUE, PT := T#1s);
END_PROGRAM`;
    const { debugMap } = compileSingleFileWithTask(source, 'ST', { sourceRef: 'src/line.st', programName: 'Line' });
    prepare({ watchVariables: ['S.State', 'Clock'], debugMap });
    dom.render(<DebugWatchPanel />);
    expect(dom.screen.getByText(dom.t('console.watchNotRead', { type: 'Mode' }))).toBeTruthy();
    expect(dom.screen.getByText(dom.t('panel.watch.members', { path: 'Clock.Q' }))).toBeTruthy();
  });

  it('clear all empties the watch list', async () => {
    prepare({ watchVariables: ['A', 'B'] });
    const { user } = dom.render(<DebugWatchPanel />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('workbench.watch.clearAll') }));
    expect(useIDEStore.getState().debug.watchVariables).toEqual([]);
  });

  it('keeps the force checkbox of a row named and off the tab order of a row that cannot be forced', () => {
    prepare({ watchVariables: ['A'] });
    dom.render(<DebugWatchPanel />);
    const force = dom.screen.getByRole('checkbox', { name: dom.t('workbench.watch.forcePath', { path: 'A' }) }) as HTMLInputElement;
    expect(force.disabled).toBe(true);
  });

  it('tells the person to start debugging when no session is attached', () => {
    prepare({ watchVariables: ['A'], mode: 'none' });
    dom.render(<DebugWatchPanel />);
    expect(dom.screen.getByText(dom.t('workbench.watch.startDebugging'))).toBeTruthy();
  });

  it('shows unconfirmed forces in words; the announcer raises them (utils/forceAnnouncements.test.ts)', () => {
    prepare({ watchVariables: ['A'], mode: 'running', forcesUnconfirmed: true });
    dom.render(<DebugWatchPanel hasActiveSerialSession />);
    expect(document.querySelector('[data-forces]')!.textContent).toContain(dom.t('workbench.watch.forceUnconfirmed'));
  });

  it('a text that does not fit its STRING is not written, and the row says how much it holds', async () => {
    const label = { addr: 0x2008, type: 'STRING', region: 'WORK', size: 10, capacity: 5, tags: {} };
    prepare({
      mode: 'simulate',
      watchVariables: ['Label'],
      liveValues: new Map([['Label', 'hi']]),
      debugMap: { pou: { Motor: { type: 'PROGRAM', entryPoint: 0, vars: { Label: label }, sourceMap: [], breakpoints: [] } } },
    });
    const written: unknown[] = [];
    const { user } = dom.render(<DebugWatchPanel setValue={async (...args) => void written.push(args)} />);
    await user.dblClick(dom.screen.getByText("'hi'"));
    const field = await dom.screen.findByDisplayValue('hi');
    await user.clear(field);
    await user.type(field, 'ááá{Enter}'); // 3 letters, 6 bytes
    expect(await dom.screen.findByText(dom.t('panel.watch.textTooLong', { max: 5 }))).toBeTruthy();
    expect(written).toEqual([]);
    await user.clear(field);
    await user.type(field, 'hello{Enter}');
    expect(written).toEqual([[0x2008, 'hello', 'STRING', 5]]);
  });

  it('scrolls the message of a failed force into view, since the row that failed can lie far below it', async () => {
    const start = { addr: 0, type: 'BOOL', region: 'IPI', size: 1, bitOffset: 0, tags: {} };
    prepare({
      mode: 'simulate',
      watchVariables: ['Start'],
      liveValues: new Map([['Start', false]]),
      debugMap: { pou: { Motor: { type: 'PROGRAM', entryPoint: 0, vars: { Start: start }, sourceMap: [], breakpoints: [] } } },
    });
    const revealed: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      revealed.push(this);
    };
    try {
      const { user } = dom.render(<DebugWatchPanel toggleForceValue={() => Promise.reject(new Error('no answer'))} />);
      await user.click(dom.screen.getByRole('checkbox', { name: dom.t('workbench.watch.forcePath', { path: 'Start' }) }));
      const message = await dom.screen.findByText(dom.t('panel.watch.forceChangeUnconfirmed'));
      expect(revealed.includes(message)).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('still says that a prepared write failed after the next one is written', async () => {
    const at = (addr: number) => ({ addr, type: 'BOOL', region: 'IPI', size: 1, bitOffset: 0, tags: {} });
    prepare({
      mode: 'simulate',
      watchVariables: ['One', 'Two'],
      liveValues: new Map([
        ['One', false],
        ['Two', false],
      ]),
      debugMap: { pou: { Motor: { type: 'PROGRAM', entryPoint: 0, vars: { One: at(0), Two: at(1) }, sourceMap: [], breakpoints: [] } } },
    });
    const written: number[] = [];
    const setValue = (address: number) => {
      written.push(address);
      return address === 0 ? Promise.reject(new Error('no answer')) : Promise.resolve();
    };
    const { user } = dom.render(<DebugWatchPanel setValue={setValue} />);
    for (const name of ['One', 'Two']) {
      const row = dom.screen.getByRole('cell', { name }).closest('tr')!;
      await user.dblClick(row.querySelectorAll('td')[1]!.querySelector('span') ?? row.querySelectorAll('td')[1]!);
      await user.keyboard('1{Shift>}{Enter}{/Shift}');
    }
    await user.click(dom.screen.getByRole('button', { name: dom.t('panel.watch.prepared.write') }));
    await dom.waitFor(() => expect(written).toEqual([0, 1]));
    expect(await dom.screen.findByText(dom.t('panel.watch.forceChangeUnconfirmed'))).toBeTruthy();
  });

  it('the format choice is a named select', async () => {
    prepare({ watchVariables: ['A'] });
    const { user } = dom.render(<DebugWatchPanel />);
    const format = dom.screen.getByRole('combobox', { name: dom.t('panel.watch.format') }) as HTMLSelectElement;
    const other = [...format.options].find((option) => option.value !== format.value)!;
    await user.selectOptions(format, other.value);
    expect(format.value).toBe(other.value);
  });

  it('FND-004 a Watch row offers "Find references", which lists the declaration of its variable', async () => {
    const { useProjectSources } = await import('../store/projectSources');
    const { useReferences } = await import('../refs/useReferences');
    useReferences.getState().clear();
    useProjectSources.setState({
      sources: [{ path: 'src/Main.st', content: 'PROGRAM Main\nVAR\n  counter : INT;\nEND_VAR\n  counter := counter + 1;\nEND_PROGRAM\n' }],
    } as never);
    prepare({ watchVariables: ['Main.counter'] });
    const { user } = dom.render(<DebugWatchPanel />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('refs.findOf', { name: 'Main.counter' }) }));
    await dom.waitFor(() => expect(useReferences.getState().status).toBe('ready'));
    const { result } = useReferences.getState();
    expect(result?.definition?.place).toMatchObject({ kind: 'text', file: 'src/Main.st', line: 3 });
    // the two uses in the program and the row of the Watch table itself
    expect(result?.uses.map((use) => use.language).sort()).toEqual(['ST', 'ST', 'WATCH']);
    useReferences.getState().clear();
    useProjectSources.setState({ sources: [] } as never);
  });
});
