// What the window says of a program in motion, with the real controller, command bar and Watch table over the real zplc_runtime (R4-08,
// R4-11).
import { afterAll, afterEach, beforeEach, expect, it, spyOn } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useEffect } from 'react';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import type { DebugAdapterEvents } from '../runtime/debugAdapter';
import { cleanUp } from '../test/cleanUp';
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
const { connectionManager } = await import('../runtime/connectionManager');
const { clearReadFaults } = await import('../monitoring/readFaults');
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
let supervisor!: NativeSimulationSupervisor;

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
  supervisor = new NativeSimulationSupervisor({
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
    consoleEntries: [],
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
  await cleanUp(() => supervisor.stopSession().catch(() => undefined), persistRoot);
  clearReadFaults(); // the last poll of a session that ends leaves its variables without a value
});

const press = (key: 'toolbar.run.label' | 'toolbar.step.label' | 'toolbar.stop.label' | 'toolbar.reset.label') =>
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
    expect(document.body.textContent).toContain(dom.t('workbench.watch.remainActive.simulation'));
    expect(releaseAll()!.disabled).toBe(false);
    await user.click(releaseAll()!);
    await dom.waitFor(() => expect(forces()).toBe(0));
    expect(await controller.adapter!.listForcedValues()).toEqual([]);

    await force();
    expect(forces()).toBe(1);
    // LF-02: the notice of the run goes away with it, and does not stay beside Stopped until its 6 s end
    const started = () => notices().filter(({ title }) => title === dom.t('studio.flow.done.run')).length;
    expect(started()).toBe(1);
    await user.click(press('toolbar.stop.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('idle'));
    expect(started()).toBe(0);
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
  'R4-11 a force given to a faulted program is gone from the list when Step, or the clock of a plant, resets it',
  async () => {
    write(DIVIDES);
    const { user } = dom.render(<Workbench />);
    const forces = () => useIDEStore.getState().debug.forcedValues.size;
    const forceFaulted = async () => {
      await dom.waitFor(() => expect(controller.vmState).toBe('error'), { timeout: 5_000 });
      await dom.act(() => controller.toggleForceValue('In', 0, true, 'BOOL', true));
      await dom.act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      expect(await controller.adapter!.listForcedValues()).toHaveLength(1);
      expect(forces()).toBe(1);
    };
    await user.click(press('toolbar.run.label'));
    await forceFaulted();
    await dom.act(() => controller.step());
    expect(await controller.adapter!.listForcedValues()).toEqual([]);
    await dom.waitFor(() => expect(forces()).toBe(0));

    await dom.act(() => controller.resume());
    await forceFaulted();
    // what the session of a plant asks for on Run, on the same adapter and past the controller
    const adapter = controller.adapter as unknown as { setClockMode(mode: 'virtual'): Promise<unknown> };
    await dom.act(async () => void (await adapter.setClockMode('virtual')));
    expect(await controller.adapter!.listForcedValues()).toEqual([]);
    await dom.waitFor(() => expect(forces()).toBe(0));
  },
  30_000,
);

it('R4-08 a board that reports a fault is asked for its cause at once, and the notice says it', async () => {
  let events: DebugAdapterEvents = {};
  let state = 'running';
  let asked = 0;
  let pc = 0;
  const board = {
    type: 'serial',
    connected: true,
    state,
    setEventHandlers: (next: DebugAdapterEvents) => void (events = next),
    listForcedValues: async () => [],
    clearAllForcedValues: async () => undefined,
    clearBreakpoints: async () => undefined,
    readWatchVariables: async () => [],
    getRuntimeSnapshot: async () => ({}),
    getMqttStatus: async () => null,
    getStatus: async () => {
      asked += 1;
      await new Promise((resolve) => setTimeout(resolve, 50));
      const faulted = state === 'error';
      return {
        state,
        uptime_ms: 1,
        stats: { cycles: 9 },
        opi: [],
        vm: { pc, sp: 0, halted: false, error: faulted ? 3 : 0 },
        ...(faulted ? { fault: { reason: 'vm_fault' } } : {}),
      };
    },
  };
  const manager = connectionManager as unknown as { adapter: unknown; connectionPublished: boolean; clearConnectionState(): void };
  const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => {
    Object.assign(manager, { adapter: board, connectionPublished: true });
  });
  const disconnect = spyOn(connectionManager, 'disconnect').mockImplementation(async () => {
    Object.assign(manager, { adapter: null, connectionPublished: false });
    manager.clearConnectionState(); // the status of this board must not reach the next test file
  });
  try {
    write(DIVIDES);
    dom.render(<Workbench />);
    await dom.act(() => controller.connectHardware());
    const map = build().artifact.debugMap;
    pc = map.pou.Main!.sourceMap.find(({ line }) => line === 5)!.pc;
    dom.act(() => useIDEStore.getState().setDebugMap(map));
    state = 'error';
    dom.act(() => events.onStateChange!('error'));
    await dom.waitFor(() => expect(notices()).toHaveLength(1), { timeout: 2_000 });
    expect(notices()[0]!.detail).toContain('division by zero');
    expect(asked).toBeGreaterThan(0);
    // the place is known, so the editor marks it, and a program that left the fault has no mark
    expect(useIDEStore.getState().debug).toMatchObject({ currentPOU: 'Main', currentLine: 5 });
    state = 'idle';
    await dom.act(async () => {
      connectionManager.refreshStatus();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(useIDEStore.getState().debug.currentLine).toBeNull();
    await dom.act(() => controller.disconnect());
  } finally {
    connect.mockRestore();
    disconnect.mockRestore();
  }
});

it('WE-07 a command that a board did not confirm, its cable pulled, says so until a new connection', async () => {
  const manager = connectionManager as unknown as { adapter: unknown; connectionPublished: boolean; publishDisconnected(): void };
  const never = () => new Promise<void>(() => undefined);
  const makeBoard = () => ({
    type: 'serial',
    connected: true,
    state: 'running',
    setEventHandlers: () => undefined,
    listForcedValues: async () => [],
    clearBreakpoints: async () => undefined,
    readWatchVariables: async () => [],
    getRuntimeSnapshot: async () => ({}),
    getMqttStatus: async () => null,
    getStatus: never,
    // the port is lost with the command on the wire: no answer ever comes, not even an error
    stop: never,
    pause: never,
    reset: never,
    clearForcedValue: never,
    clearAllForcedValues: never,
  });
  const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => {
    Object.assign(manager, { adapter: makeBoard(), connectionPublished: true });
  });
  const pull = () => {
    (manager.adapter as { connected: boolean }).connected = false;
    manager.adapter = null;
    manager.publishDisconnected();
  };
  const boardNotices = () => useNotifications.getState().items.filter(({ kind }) => kind === 'board');
  const detail = dom.t('refusal.lost.detail');
  const release = dom.t('refusal.lost.detail.release');
  try {
    dom.render(<Workbench />);
    for (const [command, title, text] of [
      [() => controller.stop(), dom.t('refusal.title.stop'), detail],
      [() => controller.reset(), dom.t('refusal.title.reset'), detail],
      [() => controller.clearAllForcedValues(), dom.t('refusal.lost.title.release'), release],
      [() => controller.toggleForceValue('In', 0, null, 'BOOL', false), dom.t('refusal.lost.title.release'), release],
    ] as const) {
      await dom.act(() => controller.connectHardware());
      expect(boardNotices()).toEqual([]);
      const result = command().then(
        () => 'done',
        (error: Error) => error.name,
      );
      await dom.act(async () => pull());
      expect(await result).toBe('LinkLostError');
      expect(boardNotices()).toMatchObject([{ status: 'error', title, detail: text }]);
      // no other result takes its place, and it does not go by itself
      dom.act(() => {
        for (const kind of ['run', 'connection', 'build', 'save', 'tests', 'deploy', 'plant'] as const)
          for (const status of ['error', 'success'] as const)
            useNotifications.getState().report({ kind, status, title: kind, details: 'output' });
        for (let index = 0; index < 12; index += 1)
          useNotifications.getState().begin({ kind: 'run', title: `${index}`, details: 'output' });
        useNotifications.getState().expire();
      });
      expect(boardNotices()).toHaveLength(1);
      dom.act(() => useNotifications.setState({ items: boardNotices() }));
    }
    // the cable went while the question was on the screen: the command that the person then accepts was not sent
    await dom.act(async () => {
      await expect(controller.stop()).rejects.toThrow('before it confirmed: stop');
    });
    expect(boardNotices()).toMatchObject([{ title: dom.t('refusal.title.stop'), detail }]);
    await dom.act(() => controller.connectHardware());
    expect(boardNotices()).toEqual([]);
    await dom.act(async () => pull());
    expect(boardNotices()).toEqual([]); // nothing was asked of the board
  } finally {
    connect.mockRestore();
  }
});

itNative(
  'R4-11 a fault that no command caused takes the forces out of the list, because the state changed',
  async () => {
    write(
      'PROGRAM Main\nVAR_INPUT Start AT %I0.0 : BOOL; END_VAR\nVAR X : INT; Z : INT; END_VAR\n' +
        'IF Start THEN\n  X := X / Z;\nEND_IF;\nEND_PROGRAM',
    );
    const { user } = dom.render(<Workbench />);
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('running'), { timeout: 5_000 });
    await dom.act(() => controller.toggleForceValue('Start', 0, true, 'BOOL', true)); // the next scan divides by zero
    await dom.waitFor(() => expect(controller.vmState).toBe('error'), { timeout: 5_000 });
    expect(await controller.adapter!.listForcedValues()).toEqual([]);
    await dom.waitFor(() => expect(useIDEStore.getState().debug.forcedValues.size).toBe(0));
  },
  30_000,
);

itNative(
  'R4-08 a Step whose scan faults leaves the notice of the fault alone, and no refusal: the step did run',
  async () => {
    write(DIVIDES.replace('X = 7', 'X >= 1'));
    const { user } = dom.render(<Workbench />);
    // the first press prepares the session and holds before the first scan; the next one runs it
    await user.click(press('toolbar.step.label'));
    await dom.waitFor(() => expect(notices().some(({ title }) => title === dom.t('studio.flow.done.hold'))).toBe(true), { timeout: 5_000 });
    await user.click(press('toolbar.step.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('error'), { timeout: 5_000 });
    await dom.act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    const errors = notices().filter(({ status }) => status === 'error');
    expect(errors.map(({ title }) => title)).toEqual([dom.t('fault.notice.title')]);
    expect(errors[0]!.detail).toContain('division by zero (Main, line 5)');
    const failed = dom.t('toolbarMsg.stepFailed', { value: '' }).trim();
    expect(useIDEStore.getState().consoleEntries.filter(({ message }) => message.startsWith(failed))).toEqual([]);
  },
  30_000,
);

itNative(
  'SU-30 a runtime that refuses the breakpoints leaves a notice, which goes when it takes them',
  async () => {
    write('PROGRAM Main\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM');
    const { user } = dom.render(<Workbench />);
    await user.click(press('toolbar.run.label'));
    await dom.waitFor(() => expect(controller.vmState).toBe('running'), { timeout: 5_000 });
    const refused = () => notices().find(({ title }) => title === dom.t('refusal.title.breakpoints'));
    const adapter = controller.adapter!;
    const add = spyOn(adapter, 'setBreakpoint').mockRejectedValue(new Error('breakpoint.add requires an unambiguous task'));
    try {
      dom.act(() => useIDEStore.getState().toggleBreakpoint('main', 3));
      await dom.waitFor(() => expect(refused()?.status).toBe('warning'));
      expect(refused()!.detail?.toLowerCase()).toContain(dom.t('refusal.simulation.BREAKPOINTS_ONE_TASK').toLowerCase());
    } finally {
      add.mockRestore();
    }
    dom.act(() => useIDEStore.getState().toggleBreakpoint('main', 3));
    await dom.waitFor(() => expect(refused()).toBeUndefined());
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
