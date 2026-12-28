// N11: the lines that mark a Stop and a Release all as ZPLC's own release, and not a release of the board.
import { afterEach, expect, it, spyOn } from 'bun:test';
import { useEffect } from 'react';

import type { DebugAdapterEvents, IDebugAdapter, WatchForceEntry } from '../runtime/debugAdapter';
import { WATCH_FORCE_STATE } from '../runtime/debugAdapter';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { connectionManager } = await import('../runtime/connectionManager');
const { useIDEStore } = await import('../store/useIDEStore');
const { useBoardProgram } = await import('../store/boardProgram');
const { useNotifications } = await import('../store/notifications');
const { useDebugController } = await import('./useDebugController');
const { useDebugControllerForces } = await import('./useDebugControllerForces');
const { compileSingleFileWithTask } = await import('../compiler');
const debugMap = compileSingleFileWithTask('PROGRAM Main\nVAR Lamp AT %Q0.0 : BOOL; END_VAR\nLamp := FALSE;\nEND_PROGRAM', 'ST', {
  sourceRef: 'src/main.st',
  programName: 'Main',
}).debugMap!;

const released = () => useNotifications.getState().items.filter((item) => item.tag === 'board-release');

afterEach(() => {
  useNotifications.setState(useNotifications.getInitialState(), true);
  useIDEStore.setState((state) => ({ debug: { ...state.debug, forcedValues: new Map(), forcesUnconfirmed: false } }));
  useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
});

it('a Stop marks its own release while it is in flight and the program is still running', async () => {
  const held = new Set<number>();
  const gate = Promise.withResolvers<void>();
  let handlers: DebugAdapterEvents = {};
  const adapter = {
    type: 'serial',
    connected: true,
    state: 'running',
    setEventHandlers: (next: DebugAdapterEvents) => void (handlers = next),
    forceValue: async (address: number) => void held.add(address),
    clearForcedValue: async (address: number) => void held.delete(address),
    clearAllForcedValues: async () => void held.clear(),
    listForcedValues: async (): Promise<WatchForceEntry[]> =>
      [...held].map((address) => ({
        path: `0x${address.toString(16)}`,
        address,
        size: 1,
        type: 'BYTE',
        bytesHex: '01',
        state: WATCH_FORCE_STATE.FORCED,
      })),
    peek: async (_address: number, length: number) => new Uint8Array(length),
    stop: async () => {
      handlers.onForcesMayHaveChanged?.();
      await gate.promise;
      (adapter as unknown as { state: 'idle' }).state = 'idle';
    },
    reset: async () => undefined,
    clearBreakpoints: async () => undefined,
    setBreakpoint: async () => true,
    removeBreakpoint: async () => undefined,
  } as unknown as IDebugAdapter;
  const changes = spyOn(connectionManager, 'onConnectionChange').mockImplementation(() => () => undefined);
  const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => undefined as never);
  const disconnect = spyOn(connectionManager, 'disconnect').mockImplementation(async () => undefined);
  Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => adapter });
  let controller!: ReturnType<typeof useDebugController>;
  function Probe() {
    controller = useDebugController();
    return null;
  }
  const view = dom.render(<Probe />);
  try {
    await dom.act(() => controller.connectHardware());
    useIDEStore.getState().setDebugMap(debugMap);
    useBoardProgram.getState().recordBuild({ compilerRunId: 0, debugMap });
    useBoardProgram.getState().setSession(adapter);
    useBoardProgram.getState().recordHeld(adapter, 0, debugMap, 'current', false);
    await dom.act(() => controller.toggleForceValue('Lamp', 0x1000, true, 'BOOL', true, undefined, 0));
    held.clear(); // the board released it as the Stop arrived
    const stopping = controller.stop();
    await dom.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(released()).toEqual([]);
    await dom.act(async () => {
      gate.resolve();
      await stopping;
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(released()).toEqual([]);
    expect(useIDEStore.getState().debug.forcedValues.size).toBe(0);
  } finally {
    gate.resolve();
    view.unmount();
    changes.mockRestore();
    connect.mockRestore();
    disconnect.mockRestore();
    delete (connectionManager as { serialAdapter?: unknown }).serialAdapter;
  }
});

it('Release all marks its own release of every address while the list is read again', async () => {
  const held = new Set<number>();
  const gate = Promise.withResolvers<void>();
  const adapter = {
    type: 'serial',
    connected: true,
    state: 'running',
    forceValue: async (address: number) => void held.add(address),
    clearForcedValue: async (address: number) => void held.delete(address),
    clearAllForcedValues: async () => {
      held.clear();
      await gate.promise;
    },
    listForcedValues: async (): Promise<WatchForceEntry[]> =>
      [...held].map((address) => ({
        path: `0x${address.toString(16)}`,
        address,
        size: 1,
        type: 'BYTE',
        bytesHex: '01',
        state: WATCH_FORCE_STATE.FORCED,
      })),
    peek: async (_address: number, length: number) => new Uint8Array(length),
  } as unknown as IDebugAdapter;
  const adapterRef = { current: adapter };
  useIDEStore.getState().setDebugMap(debugMap);
  useBoardProgram.getState().recordBuild({ compilerRunId: 0, debugMap });
  useBoardProgram.getState().setSession(adapter);
  useBoardProgram.getState().recordHeld(adapter, 0, debugMap, 'current', false);
  let api!: ReturnType<typeof useDebugControllerForces>;
  function Harness({ epoch }: { epoch: number }) {
    const forces = useDebugControllerForces({
      adapter,
      adapterRef,
      vmState: 'running',
      forcesUnconfirmed: false,
      watchVariables: [],
      debugMap,
      forcesEpoch: epoch,
    });
    useEffect(() => {
      api = forces;
    });
    return null;
  }
  const view = dom.render(<Harness epoch={0} />);
  await dom.settle();
  try {
    await dom.act(() => api.toggleForceValue('Lamp', 0x1000, true, 'BOOL', true, undefined, 0));
    expect([...useIDEStore.getState().debug.forcedValues.keys()]).toEqual(['Lamp']);
    const clearing = api.clearAllForcedValues();
    await dom.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect([...held]).toEqual([]);
    view.rerender(<Harness epoch={1} />);
    await dom.settle();
    expect(released()).toEqual([]);
    await dom.act(async () => {
      gate.resolve();
      await clearing;
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(useIDEStore.getState().debug.forcedValues.size).toBe(0);
  } finally {
    gate.resolve();
    view.unmount();
  }
});
