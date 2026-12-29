import { describe, expect, it } from 'bun:test';

import { useEffect } from 'react';

import type { IDebugAdapter } from '../runtime/debugAdapter';
import { WriteNotSentError } from '../runtime/sharedByte';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { useBoardProgram } = await import('../store/boardProgram');
const { useDebugControllerForces } = await import('../hooks/useDebugControllerForces');

const DEBUG_MAP = { pou: {} } as never;

// the runtime holds one force per address, as the native and the serial adapters do
const held = new Set<number>();
const adapter = {
  type: 'native',
  connected: true,
  forceValue: async (address: number) => void held.add(address),
  clearForcedValue: async (address: number) => void held.delete(address),
  listForcedValues: async () => [...held.keys()].map((address) => ({ address })),
} as unknown as IDebugAdapter;

type Api = ReturnType<typeof useDebugControllerForces>;
const mine: { api?: Api } = {};
const adapterRef = { current: adapter };
function Harness({ onApi }: { onApi: (api: Api) => void }) {
  const forces = useDebugControllerForces({
    adapter,
    adapterRef,
    vmState: 'running',
    forcesUnconfirmed: false,
    watchVariables: [],
    debugMap: DEBUG_MAP,
    forcesEpoch: 0,
  });
  useEffect(() => onApi(forces), [forces, onApi]);
  return null;
}
const api = () => mine.api!;
const forces = () => Array.from(useIDEStore.getState().debug.forcedValues.keys());
const force = (path: string, value: boolean) => dom.act(() => api().toggleForceValue(path, 0x10, value, 'BOOL', true));
const release = (path: string) => dom.act(() => api().toggleForceValue(path, 0x10, null, 'BOOL', false));

function start() {
  held.clear();
  dom.patchStore(useIDEStore, {
    debug: { ...useIDEStore.getState().debug, debugMap: DEBUG_MAP, forcedValues: new Map(), forcesUnconfirmed: false },
  } as never);
  dom.render(
    <Harness
      onApi={(api) => {
        mine.api = api;
      }}
    />,
  );
}

describe('COM-029 a change of the forces that fails on a board', () => {
  const unconfirmed = () => useIDEStore.getState().debug.forcesUnconfirmed;
  const failing = (error: Error) => {
    const fail = () => Promise.reject(error);
    const serial = { ...adapter, type: 'serial', forceValue: fail, clearForcedValue: fail, clearAllForcedValues: fail } as never;
    const deploy = useBoardProgram.getState().beginDeploy(serial);
    useBoardProgram.getState().finishDeploy(deploy, serial, DEBUG_MAP);
    adapterRef.current = serial;
  };
  const changes = [
    () => dom.act(() => api().toggleForceValue('B', 0x20, true, 'BOOL', true)),
    () => release('A'),
    () => dom.act(() => api().clearAllForcedValues()),
  ];

  it('shows nothing new as forced, nor as released, when the command did not reach the board whole', async () => {
    start();
    await force('A', true);
    failing(new WriteNotSentError('garbled'));
    try {
      for (const change of changes) {
        await expect(Promise.resolve(change())).rejects.toThrow('not run');
        expect([forces(), unconfirmed()]).toEqual([['A'], false]);
      }
    } finally {
      adapterRef.current = adapter;
    }
  });

  it('says that the forces are not known when the board did not answer', async () => {
    try {
      for (const change of changes) {
        adapterRef.current = adapter;
        start();
        await force('A', true);
        failing(new Error('Force command confirmation failed'));
        await expect(Promise.resolve(change())).rejects.toThrow('confirmation failed');
        expect(unconfirmed()).toBe(true);
      }
    } finally {
      adapterRef.current = adapter;
    }
  });
});

describe('A released variable keeps no force, under any spelling of its path (spec 014, found by V-P7)', () => {
  it('forced from the faceplate, edited in the Watch row by its bare name, released from the faceplate: nothing is left', async () => {
    start();
    await force('Motor.Start', true);
    await force('Start', false);
    await release('Motor.Start');
    expect(forces()).toEqual([]);
    expect(Array.from(held)).toEqual([]);
  });

  it('the Watch edit updates the one force the variable holds and the faceplate still reads it as forced', async () => {
    start();
    await force('Motor.Start', true);
    await force('Start', false);
    expect(forces()).toEqual(['Motor.Start']);
    expect(useIDEStore.getState().debug.forcedValues.get('Motor.Start')?.bytesHex).toBe('00');
  });

  it('releasing by the bare name of a force set from the faceplate leaves nothing', async () => {
    start();
    await force('Motor.Start', true);
    await release('Start');
    expect(forces()).toEqual([]);
  });

  it('pinned: forcing and releasing one row from the Watch, and one from the faceplate, still work', async () => {
    start();
    await force('Start', true);
    expect(forces()).toEqual(['Start']);
    await release('Start');
    expect(forces()).toEqual([]);
    await force('Motor.Start', true);
    expect(forces()).toEqual(['Motor.Start']);
    await release('Motor.Start');
    expect(forces()).toEqual([]);
    expect(Array.from(held)).toEqual([]);
  });
});
