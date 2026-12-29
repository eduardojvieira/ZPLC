/** S2: a force that the table shows as held and the board no longer lists is told, unless the person or a command emptied it. */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { useEffect } from 'react';

import type { IDebugAdapter, WatchForceEntry, VMState } from '../runtime/debugAdapter';
import { WATCH_FORCE_STATE } from '../runtime/debugAdapter';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { useBoardProgram } = await import('../store/boardProgram');
const { useNotifications } = await import('../store/notifications');
const { useAppSettings } = await import('../store/useAppSettings');
const { useDebugControllerForces } = await import('./useDebugControllerForces');
const { connectionManager } = await import('../runtime/connectionManager');

const built = compileSingleFileWithTask(
  'PROGRAM Main\nVAR Lamp AT %Q0.0 : BOOL; Motor AT %Q1.0 : BOOL; END_VAR\nLamp := FALSE; Motor := FALSE;\nEND_PROGRAM',
  'ST',
  { sourceRef: 'src/main.st', programName: 'Main' },
);
const DEBUG_MAP = built.debugMap;
const vars = Object.values(DEBUG_MAP.pou).flatMap((pou) => Object.values(pou.vars));
const LAMP = vars.find((v) => v.addr === 0x1000)!;
const MOTOR = vars.find((v) => v.addr === 0x1001)!;

let held = new Map<number, string>();
let adapter!: IDebugAdapter;
const adapterRef = { current: adapter };
type Api = ReturnType<typeof useDebugControllerForces>;
let api!: Api;
let lastCommandEpoch = { current: -1 };
let commandActive = { current: 0 };
let delayList: { promise: Promise<[number, string][]>; resolve: (entries: [number, string][]) => void } | null = null;

const fakeAdapter = () =>
  ({
    type: 'serial',
    connected: true,
    forceValue: async (address: number, bytes: Uint8Array) => {
      held.set(address, Buffer.from(bytes).toString('hex').toUpperCase());
    },
    state: undefined as VMState | undefined,
    clearForcedValue: async (address: number) => {
      held.delete(address);
    },
    clearAllForcedValues: async () => {
      held.clear();
    },
    listForcedValues: async (): Promise<WatchForceEntry[]> =>
      (delayList ? await delayList.promise : [...held.entries()]).map(([address, bytesHex]) => ({
        path: `0x${address.toString(16)}`,
        address,
        size: 1,
        type: 'BYTE',
        bytesHex,
        state: WATCH_FORCE_STATE.FORCED,
      })),
    peek: async (_address: number, length: number) => new Uint8Array(length),
  }) as unknown as IDebugAdapter;

function Bench({
  epoch,
  vmState = 'running' as VMState,
  commandActiveRef = commandActive,
}: {
  epoch: number;
  vmState?: VMState;
  commandActiveRef?: { current: number };
}) {
  const forces = useDebugControllerForces({
    adapter,
    adapterRef,
    vmState,
    forcesUnconfirmed: false,
    watchVariables: ['Lamp', 'Motor'],
    debugMap: DEBUG_MAP,
    forcesEpoch: epoch,
    lastCommandForcesEpochRef: lastCommandEpoch,
    commandActiveForcesRef: commandActiveRef,
  });
  useEffect(() => {
    api = forces;
  });
  return null;
}

const forceNotices = () => useNotifications.getState().items.filter((item) => item.kind === 'force');
const forced = () => [...useIDEStore.getState().debug.forcedValues.keys()];

async function open(locale: 'en' | 'es' = 'en') {
  adapter = fakeAdapter();
  adapterRef.current = adapter;
  held = new Map();
  lastCommandEpoch = { current: -1 };
  commandActive = { current: 0 };
  delayList = null;
  useBoardProgram.setState({
    buildEpoch: 1,
    build: { compilerRunId: 1, debugMap: DEBUG_MAP },
    session: adapter,
    deployed: null,
    told: null,
  });
  useBoardProgram.getState().recordHeld(adapter, 1, DEBUG_MAP, 'current');
  dom.patchStore(useIDEStore, {
    debug: {
      ...useIDEStore.getState().debug,
      mode: 'hardware',
      debugMap: DEBUG_MAP,
      watchVariables: ['Lamp', 'Motor'],
      liveValues: new Map([
        ['Lamp', false],
        ['Motor', false],
      ]),
      forcedValues: new Map(),
      forcesUnconfirmed: false,
    },
  } as never);
  const view = dom.render(<Bench epoch={0} />, { locale });
  await dom.settle();
  return view;
}

const force = (path: 'Lamp' | 'Motor', address: number, bitOffset: number | undefined, on: boolean) =>
  dom.act(() => api.toggleForceValue(path, address, on ? true : null, 'BOOL', on, undefined, bitOffset));
const release = (path: 'Lamp' | 'Motor', address: number, bitOffset: number | undefined) =>
  dom.act(() => api.toggleForceValue(path, address, null, 'BOOL', false, undefined, bitOffset));

beforeEach(() => {
  useNotifications.getState().clear();
});
afterEach(() => {
  useNotifications.getState().clear();
  useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
});

describe('S2 a force that the board no longer holds', () => {
  it('says once, with all names, that the board released it and the program drives them again, and stays on screen', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    expect(forced().sort()).toEqual(['Lamp', 'Motor']);

    held.clear();
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forced()).toEqual([]);
    expect(forceNotices()).toMatchObject([
      {
        status: 'warning',
        title: dom.t('forceBoard.releasedTitle'),
        detail: dom.t('forceBoard.releasedDetail', { names: 'Lamp, Motor' }),
        tag: 'board-release',
      },
    ]);
    expect(forceNotices()[0]!.detail).toBe(
      'The board released the force on Lamp, Motor. From then on the program drove them. Look at the machine.',
    );
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
  });

  it('says it when the Terminal leaves the manager status idle while the adapter and the page run', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    (adapter as unknown as { state: VMState }).state = 'running';
    Object.defineProperty(connectionManager, 'status', { configurable: true, get: () => ({ state: 'idle' }) });
    Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => adapter });
    try {
      view.rerender(<Bench epoch={1} vmState="running" />);
      await dom.settle();
      expect(forceNotices()).toHaveLength(1);
      expect(forceNotices()[0]!.detail).toContain('Lamp');
    } finally {
      delete (connectionManager as unknown as { status?: unknown }).status;
      delete (connectionManager as unknown as { serialAdapter?: unknown }).serialAdapter;
    }
  });

  it('makes the listed force confirmed again, also when it was unconfirmed, and never one the board did not list', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    useIDEStore.getState().markForcedValuesUnconfirmed();
    held.delete(0x1000);
    view.rerender(<Bench epoch={1} vmState="running" />);
    await dom.settle();
    const rows = useIDEStore.getState().debug.forcedValues;
    expect(rows.has('Lamp')).toBe(false);
    expect(rows.get('Motor')?.state).toBe(WATCH_FORCE_STATE.FORCED);
  });

  it('R6 reads no list while hidden, and tells a release as soon as the page is shown', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    Object.defineProperty(document, 'hidden', { configurable: true, writable: true, value: true });
    try {
      view.rerender(<Bench epoch={1} vmState="running" />);
      await dom.settle();
      expect(forceNotices()).toEqual([]);
      (document as { hidden: boolean }).hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      await dom.settle();
      expect(forceNotices()).toHaveLength(1);
      expect(forceNotices()[0]!.detail).toContain('Lamp');
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('R6 asks for the held program only when the page is shown, not while it is hidden', async () => {
    const { repeatUntilAnswered } = await import('../components/heldProgram');
    Object.defineProperty(document, 'hidden', { configurable: true, writable: true, value: true });
    let asks = 0;
    let stop = () => {};
    try {
      stop = repeatUntilAnswered(async () => {
        asks += 1;
        return false;
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(asks).toBe(0);
      (document as { hidden: boolean }).hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(asks).toBeGreaterThan(0);
    } finally {
      stop();
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('says nothing for a release the person asked for', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    await release('Lamp', 0x1000, LAMP.bitOffset);
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
    await release('Motor', 0x1001, MOTOR.bitOffset);
    view.rerender(<Bench epoch={2} />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
  });

  it('says nothing when the board is stopped or faulted, and says it when it runs again', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} vmState="idle" />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);

    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={2} vmState="error" />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);

    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={3} vmState="running" />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
  });

  it('reads the state when the list comes back, not when it was asked', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    (adapter as unknown as { state: VMState }).state = 'running';
    delayList = Promise.withResolvers<[number, string][]>();
    delayList.resolve([]);
    view.rerender(<Bench epoch={1} />);
    (adapter as unknown as { state: VMState }).state = 'idle';
    await dom.act(async () => {
      delayList?.resolve([]);
      await Promise.resolve();
    });
    await dom.settle();
    expect(forceNotices()).toEqual([]);
  });

  it('a release at a Stop while the program runs is told when the program goes on', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    lastCommandEpoch = { current: 1 };
    commandActive = { current: 1 };
    view.rerender(<Bench epoch={1} commandActiveRef={commandActive} />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
    commandActive.current = 0;
    view.rerender(<Bench epoch={2} vmState="running" commandActiveRef={commandActive} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toContain('Lamp');
  });

  it('drops that pending release when the Stop did stop the program', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    lastCommandEpoch = { current: 1 };
    commandActive = { current: 1 };
    view.rerender(<Bench epoch={1} commandActiveRef={commandActive} />);
    await dom.settle();
    commandActive.current = 0;
    view.rerender(<Bench epoch={2} vmState="idle" commandActiveRef={commandActive} />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
  });

  it('says nothing when a fault emptied the table', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} vmState="error" />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
  });

  it('counts a force whose row became unconfirmed by a lost link, when the board no longer holds it after connecting', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    useIDEStore.getState().markForcedValuesUnconfirmed();
    held.clear();
    view.rerender(<Bench epoch={1} vmState="running" />);
    await dom.settle();
    expect(forced()).toEqual([]);
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toContain('Lamp');
  });

  it('says a force from before the new connection is not held by this board', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held = new Map();
    adapter = fakeAdapter();
    adapterRef.current = adapter;
    useIDEStore.getState().markForcedValuesUnconfirmed();
    view.rerender(<Bench epoch={1} vmState="running" />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toBe(
      'This board does not hold the force on Lamp that was set before the connection was lost. Look at the machine.',
    );
    expect(forceNotices()[0]!.title).not.toContain('released');
  });

  it('adds the names of a second release to one notice, and takes out a name forced again', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    held.delete(0x1000);
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toContain('Lamp');
    held.delete(0x1001);
    view.rerender(<Bench epoch={2} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toBe(
      'The board released the force on Lamp, Motor. From then on the program drove them. Look at the machine.',
    );
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    expect(forceNotices()).toHaveLength(1);
    expect(forceNotices()[0]!.detail).toBe(
      'The board released the force on Motor. From then on the program drove them. Look at the machine.',
    );
    useNotifications.getState().dismiss(forceNotices()[0]!.id);
    expect(forceNotices()).toEqual([]);
  });

  it('closes the notice when the only name left is forced again, in both languages', async () => {
    expect(dom.tFor('es')('forceBoard.releasedDetail', { names: 'Lamp' })).toBe(
      'La placa liberó el forzado de Lamp. Desde ese momento los manejó el programa. Mire la máquina.',
    );
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    expect(forceNotices()).toEqual([]);
  });

  it('does not let the next change of the forces close the notice of the board', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    expect(forceNotices()).toHaveLength(1);
  });

  for (const locale of ['en', 'es'] as const) {
    it(`P1 keeps the notice of a force from before the connection beside a later release (${locale})`, async () => {
      const text = dom.tFor(locale);
      const view = await open(locale);
      await force('Lamp', 0x1000, LAMP.bitOffset, true);
      held = new Map();
      adapter = fakeAdapter();
      adapterRef.current = adapter;
      useBoardProgram.getState().recordHeld(adapter, 1, DEBUG_MAP, 'current');
      useIDEStore.getState().markForcedValuesUnconfirmed();
      view.rerender(<Bench epoch={1} />);
      await dom.settle();
      expect(forceNotices()).toMatchObject([{ title: text('forceBoard.notHeldTitle'), names: ['Lamp'] }]);

      await force('Motor', 0x1001, MOTOR.bitOffset, true);
      held.delete(0x1001);
      view.rerender(<Bench epoch={2} />);
      await dom.settle();
      expect(forceNotices()).toMatchObject([
        {
          tag: 'board-not-held',
          title: text('forceBoard.notHeldTitle'),
          detail: text('forceBoard.notHeldDetail', { names: 'Lamp' }),
          names: ['Lamp'],
        },
        {
          tag: 'board-release',
          title: text('forceBoard.releasedTitle'),
          detail: text('forceBoard.releasedDetail', { names: 'Motor' }),
          names: ['Motor'],
        },
      ]);
    });
  }

  for (const locale of ['en', 'es'] as const) {
    const other = locale === 'en' ? 'es' : 'en';
    it(`P2 keeps the names of a release across a change of language (${locale} to ${other})`, async () => {
      const end = dom.tFor(other);
      const view = await open(locale);
      await force('Lamp', 0x1000, LAMP.bitOffset, true);
      held.delete(0x1000);
      view.rerender(<Bench epoch={1} />);
      await dom.settle();
      expect(forceNotices()).toMatchObject([{ tag: 'board-release', names: ['Lamp'] }]);

      useAppSettings.getState().update({ language: other });
      await force('Motor', 0x1001, MOTOR.bitOffset, true);
      held.delete(0x1001);
      view.rerender(<Bench epoch={2} />);
      await dom.settle();
      expect(forceNotices()).toMatchObject([
        {
          tag: 'board-release',
          title: end('forceBoard.releasedTitle'),
          detail: end('forceBoard.releasedDetail', { names: 'Lamp, Motor' }),
          names: ['Lamp', 'Motor'],
        },
      ]);
    });

    it(`P2 rewrites a notice the board does not hold in the language of the change (${locale} to ${other})`, async () => {
      const end = dom.tFor(other);
      const view = await open(locale);
      await force('Lamp', 0x1000, LAMP.bitOffset, true);
      await force('Motor', 0x1001, MOTOR.bitOffset, true);
      held = new Map();
      adapter = fakeAdapter();
      adapterRef.current = adapter;
      useBoardProgram.getState().recordHeld(adapter, 1, DEBUG_MAP, 'current');
      useIDEStore.getState().markForcedValuesUnconfirmed();
      view.rerender(<Bench epoch={1} />);
      await dom.settle();
      expect(forceNotices()).toMatchObject([{ names: ['Lamp', 'Motor'] }]);

      useAppSettings.getState().update({ language: other });
      await force('Lamp', 0x1000, LAMP.bitOffset, true);
      expect(forceNotices()).toMatchObject([
        {
          tag: 'board-not-held',
          title: end('forceBoard.notHeldTitle'),
          detail: end('forceBoard.notHeldDetail', { names: 'Motor' }),
          names: ['Motor'],
        },
      ]);
    });
  }
});
