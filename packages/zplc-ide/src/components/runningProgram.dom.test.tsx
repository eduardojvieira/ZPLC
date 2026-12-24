// What the window says of a program in motion, with the real controller, command bar and Watch table over the real zplc_runtime (R4-08,
// R4-11).
import { afterAll, afterEach, beforeEach, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useEffect } from 'react';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { useNotifications } = await import('../store/notifications');
const { useDebugController } = await import('../hooks/useDebugController');
const { debugMapOfSources } = await import('../store/builtProgram');
const { runCommand } = await import('../commands/bus');
const { publishVmInfo } = await import('../store/vmInfo');
const { Toolbar } = await import('./Toolbar');
const { DebugWatchPanel } = await import('./DebugWatchPanel');

const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
afterAll(() => {
  host.electronAPI = before;
});

let source = '';
let persistRoot = '';
let controller!: ReturnType<typeof useDebugController>;

const build = () => {
  const built = compileSingleFileWithTask(source, 'ST', { sourceRef: 'src/main.st', programName: 'Main' });
  return {
    ok: true,
    summary: { name: 'Main', taskCount: 1, codeSize: built.bytecode.length },
    artifact: { zplcFile: built.zplcFile, bytecode: built.bytecode, assembly: '; asm', debugMap: built.debugMap },
    zplcEvidence: { sha256: 'a'.repeat(64), byteLength: built.zplcFile.length },
  };
};

/** The text of the open program, saved: the next Run builds it. */
const write = (text: string) => {
  source = text;
  const file = { id: 'main', name: 'main.st', path: 'src/main.st', content: text, language: 'ST', isModified: false };
  useIDEStore.setState((state) => ({ loadedFiles: new Map([['main', file]]) as never, compilerRunId: state.compilerRunId + 1 }));
};

function Workbench() {
  const made = useDebugController();
  useEffect(() => {
    controller = made;
  });
  return (
    <>
      <Toolbar debugController={made} />
      <DebugWatchPanel setValue={made.setValue} toggleForceValue={made.toggleForceValue} clearAllForcedValues={made.clearAllForcedValues} />
    </>
  );
}

beforeEach(async () => {
  persistRoot = await mkdtemp(join(tmpdir(), 'zplc-running-'));
  const supervisor = new NativeSimulationSupervisor({
    clientName: 'zplc-running-test',
    clientVersion: '0',
    environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: persistRoot },
  });
  host.electronAPI = {
    ...before,
    isElectron: true,
    workspaceTests: { compile: async () => build(), cancel: async () => undefined },
    nativeSimulation: {
      startSession: () => supervisor.startSession(),
      stopSession: () => supervisor.stopSession(),
      request: (request: never) => supervisor.request(request),
      onEvent: (callback: never) => supervisor.onEvent(callback),
    },
  };
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    activeFileId: 'main',
    workspaceScenarioLink: { workspaceId: 'w1', projectSession: useIDEStore.getState().projectSession },
    projectConfig: { name: 'Main', tasks: [] } as never,
    projectConfigDirty: false,
    debug: { ...useIDEStore.getState().debug, watchVariables: ['X'], liveValues: new Map(), forcedValues: new Map() },
  });
});
afterEach(async () => {
  await dom.act(async () => controller.disconnect().catch(() => undefined));
  publishVmInfo(null);
  useNotifications.getState().clear();
  await rm(persistRoot, { recursive: true, force: true });
});

const press = (key: 'toolbar.run.label' | 'toolbar.stop.label' | 'toolbar.reset.label') =>
  dom.screen.getByRole('button', { name: new RegExp(`^${dom.t(key)}\\b`) });
const rail = () => dom.screen.getByRole('region', { name: dom.t('status.label') }).textContent;
const notices = () => useNotifications.getState().items.map(({ status, title, detail }) => ({ status, title, detail }));

const DIVIDES = 'PROGRAM Main\nVAR X : INT; Z : INT; END_VAR\nX := X + 1;\nIF X = 7 THEN\n  Z := Z / Z;\nEND_IF;\nEND_PROGRAM';

itNative(
  'R4-08 a program that faults says so with its cause and its line, keeps its last values, and Run works after the correction',
  async () => {
    write(DIVIDES);
    const { user } = dom.render(<Workbench />);
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(rail()).toContain('Fault: division by zero (Main, line 5)'), { timeout: 5_000 });

    const detail = dom.t('fault.notice.simulation', { fault: 'division by zero (Main, line 5)' });
    await dom.waitFor(() => expect(notices()).toEqual([{ status: 'error', title: dom.t('fault.notice.title'), detail }]));
    expect(useIDEStore.getState().consoleEntries.some((entry) => entry.type === 'error' && entry.message.includes(detail))).toBe(true);
    // the editor marks the line
    expect(useIDEStore.getState().debug).toMatchObject({ currentPOU: 'Main', currentLine: 5 });
    // the value is the one the program had when it stopped, and the table says that it is the last one
    await dom.waitFor(() => expect(useIDEStore.getState().debug.liveValues.get('X')).toBe(7));
    expect(dom.screen.getByText(dom.t('fault.lastValues'))).toBeTruthy();

    // Correct, Run. No Reset.
    dom.act(() => write(DIVIDES.replace('Z / Z', 'X')));
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(useIDEStore.getState().debug.liveValues.get('X')).toBeGreaterThan(20), { timeout: 5_000 });
    expect(rail()).toContain(dom.t('studio.status.state.running'));
    expect(notices().filter(({ status }) => status === 'error')).toEqual([]);
    expect(dom.screen.queryByText(dom.t('fault.lastValues'))).toBeNull();
    expect(useIDEStore.getState().debug.currentLine).toBeNull();
  },
  30_000,
);

itNative(
  'R4-11 after Stop the list of forces is empty, as it is in the simulator, and a force of a running simulation can be released',
  async () => {
    write('PROGRAM Main\nVAR_INPUT Start AT %I0.0 : BOOL; END_VAR\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM');
    const { user } = dom.render(<Workbench />);
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('running'), { timeout: 5_000 });
    const forces = () => useIDEStore.getState().debug.forcedValues.size;
    const force = () => dom.act(() => controller.toggleForceValue('Start', 0, true, 'BOOL', true));
    const releaseAll = () => dom.screen.queryByRole<HTMLButtonElement>('button', { name: dom.t('workbench.watch.releaseAll') });

    await force();
    expect(forces()).toBe(1);
    expect(dom.screen.getByText(dom.t('workbench.watch.remainActive.simulation'))).toBeTruthy();
    expect(releaseAll()!.disabled).toBe(false);
    await user.click(releaseAll()!);
    await dom.waitFor(() => expect(forces()).toBe(0));
    expect(await controller.adapter!.listForcedValues()).toEqual([]);

    await force();
    expect(forces()).toBe(1);
    await user.click(press('toolbar.stop.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('idle'));
    expect(await controller.adapter!.listForcedValues()).toEqual([]);
    await dom.waitFor(() => expect(forces()).toBe(0));
    expect(releaseAll()).toBeNull();

    // stopped, a force stays until a command clears it: the state does not change then, and the list must be read all the same
    await force();
    expect(await controller.adapter!.listForcedValues()).toHaveLength(1);
    await dom.act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(forces()).toBe(1);
    await user.click(press('toolbar.reset.label'));
    await dom.waitFor(async () => expect(await controller.adapter!.listForcedValues()).toEqual([]));
    await dom.waitFor(() => expect(forces()).toBe(0));

    // Run of a new build loads it, which clears the forces too
    await force();
    dom.act(() => write(source.replace('X + 1', 'X + 2')));
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('running'), { timeout: 5_000 });
    const held = await controller.adapter!.listForcedValues();
    await dom.waitFor(() => expect(forces()).toBe(held.length));
  },
  30_000,
);

itNative(
  'R4-22 a Build says what the current sources declare, and the running program keeps its own map',
  async () => {
    write('PROGRAM Main\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM');
    const { user } = dom.render(<Workbench />);
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('running'), { timeout: 5_000 });
    const loaded = useIDEStore.getState().debug.debugMap;
    const declared = () => Object.keys(debugMapOfSources(useIDEStore.getState())?.pou.Main?.vars ?? {});
    expect(declared()).toEqual(['X']);

    dom.act(() => write('PROGRAM Main\nVAR Y : INT; END_VAR\nY := Y + 1;\nEND_PROGRAM'));
    // not built since the edit: nobody knows what the sources declare
    expect(debugMapOfSources(useIDEStore.getState())).toBeNull();
    await dom.act(async () => void (await runCommand('build.compile')));
    await dom.waitFor(() => expect(declared()).toEqual(['Y']));
    expect(controller.vmState).toBe('running');
    expect(useIDEStore.getState().debug.debugMap).toBe(loaded);
    await dom.waitFor(() => expect(useIDEStore.getState().debug.liveValues.get('X')).toBeGreaterThan(0));
  },
  30_000,
);

itNative(
  'R4-08 Run of the same program after a fault runs it again, and says the fault again',
  async () => {
    write(DIVIDES.replace('X = 7', 'X >= 1'));
    const { user } = dom.render(<Workbench />);
    for (let round = 0; round < 2; round += 1) {
      await user.click(press('toolbar.run.label'));
      // the fault of the first scan comes while Run still ends its sequence: the notice that stays is the one of the fault
      await dom.waitFor(() => expect(notices().map(({ title }) => title)).toEqual([dom.t('fault.notice.title')]), { timeout: 5_000 });
      expect(rail()).toContain('Fault: division by zero');
    }
    expect(useIDEStore.getState().consoleEntries.filter(({ message }) => message.includes('INVALID_STATE'))).toEqual([]);
  },
  30_000,
);
