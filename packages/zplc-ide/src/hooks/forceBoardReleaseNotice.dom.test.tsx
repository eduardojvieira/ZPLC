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
const { useDebugControllerForces } = await import('./useDebugControllerForces');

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

const fakeAdapter = () =>
  ({
    type: 'serial',
    connected: true,
    forceValue: async (address: number, bytes: Uint8Array) => {
      held.set(address, Buffer.from(bytes).toString('hex').toUpperCase());
    },
    clearForcedValue: async (address: number) => {
      held.delete(address);
    },
    clearAllForcedValues: async () => {
      held.clear();
    },
    listForcedValues: async (): Promise<WatchForceEntry[]> =>
      [...held.entries()].map(([address, bytesHex]) => ({
        path: `0x${address.toString(16)}`,
        address,
        size: 1,
        type: 'BYTE',
        bytesHex,
        state: WATCH_FORCE_STATE.FORCED,
      })),
    peek: async (_address: number, length: number) => new Uint8Array(length),
  }) as unknown as IDebugAdapter;

function Bench({ epoch, vmState = 'running' as VMState }: { epoch: number; vmState?: VMState }) {
  const forces = useDebugControllerForces({
    adapter,
    adapterRef,
    vmState,
    forcesUnconfirmed: false,
    watchVariables: ['Lamp', 'Motor'],
    debugMap: DEBUG_MAP,
    forcesEpoch: epoch,
    lastCommandForcesEpochRef: lastCommandEpoch,
  });
  useEffect(() => {
    api = forces;
  });
  return null;
}

const forceNotices = () => useNotifications.getState().items.filter((item) => item.kind === 'force');
const forced = () => [...useIDEStore.getState().debug.forcedValues.keys()];

async function open() {
  adapter = fakeAdapter();
  adapterRef.current = adapter;
  held = new Map();
  lastCommandEpoch = { current: -1 };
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
  const view = dom.render(<Bench epoch={0} />);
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
    expect(forceNotices()[0]!.detail).toContain('The program drives them again. Look at the machine.');
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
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

  it('says nothing when a Stop, Reset or deploy emptied the table, nor when a fault did', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    lastCommandEpoch = { current: 1 };
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);

    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    lastCommandEpoch = { current: 1 }; // the command was the one before: this is a release of the board
    view.rerender(<Bench epoch={2} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
  });

  it('says nothing when a fault emptied the table', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} vmState="error" />);
    await dom.settle();
    expect(forceNotices()).toEqual([]);
  });

  it('dismisses the notice when a new change of the forces starts', async () => {
    const view = await open();
    await force('Lamp', 0x1000, LAMP.bitOffset, true);
    held.clear();
    view.rerender(<Bench epoch={1} />);
    await dom.settle();
    expect(forceNotices()).toHaveLength(1);
    await force('Motor', 0x1001, MOTOR.bitOffset, true);
    expect(forceNotices()).toEqual([]);
  });
});
