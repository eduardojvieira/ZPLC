import { useEffect } from 'react';
import { describe, expect, it } from 'bun:test';

import type { DebugMap } from '../compiler';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { useDebugControllerForces } = await import('../hooks/useDebugControllerForces');
const { FaceplatePanel } = await import('./FaceplatePanel');
const { useNotifications } = await import('../store/notifications');

const bit = (addr: number, bitOffset: number) => ({ addr, type: 'BOOL', region: 'IPI', size: 1, bitOffset, tags: {} });
const program = (vars: Record<string, unknown>) => ({ type: 'PROGRAM', entryPoint: 0, vars, sourceMap: [], breakpoints: [] });
const DEBUG_MAP = {
  version: '1.0.0',
  programName: 'Motor',
  compilerVersion: '1.5.0',
  generatedAt: '2026-03-16T00:00:00Z',
  pou: { Motor: program({ Start: bit(0, 0), Stop: bit(0, 1) }), Pump: program({ Start: bit(1, 0) }) },
  memoryLayout: {
    ipiBase: 0x0000,
    ipiSize: 0x1000,
    opiBase: 0x1000,
    opiSize: 0x1000,
    workBase: 0x2000,
    workSize: 0x2000,
    retainBase: 0x4000,
    retainSize: 0x1000,
    codeBase: 0x5000,
    codeSize: 128,
  },
} as unknown as DebugMap;

// the runtime double records what it was told, by address and value, as the native and the serial adapters hold forces
const held = new Map<number, string>();
const adapter = {
  type: 'native',
  connected: true,
  peek: async (address: number, length: number) =>
    Uint8Array.from({ length }, (_, offset) => Number.parseInt(held.get(address + offset) ?? '0', 16)),
  setValue: async () => undefined,
  forceValue: async (address: number, bytes: Uint8Array) => void held.set(address, Buffer.from(bytes).toString('hex')),
  clearForcedValue: async (address: number) => void held.delete(address),
  listForcedValues: async () => [...held.keys()].map((address) => ({ address })),
} as unknown as IDebugAdapter;
const adapterRef = { current: adapter };

type Api = ReturnType<typeof useDebugControllerForces>;
const mine: { api?: Api } = {};
function Harness() {
  const forces = useDebugControllerForces({
    adapter,
    adapterRef,
    vmState: 'running',
    forcesUnconfirmed: false,
    watchVariables: [],
    debugMap: DEBUG_MAP,
    forcesEpoch: 0,
  });
  useEffect(() => {
    mine.api = forces;
  }, [forces]);
  const controller = {
    adapter,
    vmState: 'running',
    debugCapabilities: { features: { 'simulation-inputs': { status: 'supported' } } },
    toggleForceValue: forces.toggleForceValue,
  };
  return <FaceplatePanel controller={controller as never} />;
}

const box = (path: string) => document.querySelector(`[data-faceplate] [data-input="${path}"] input[type="checkbox"]`) as HTMLInputElement;
const keys = () => Array.from(useIDEStore.getState().debug.forcedValues.keys());

async function open() {
  held.clear();
  useNotifications.getState().clear(); // a test file before this one can leave its own
  dom.patchStore(useIDEStore, {
    debug: { ...useIDEStore.getState().debug, mode: 'simulate', debugMap: DEBUG_MAP, forcedValues: new Map(), forcesUnconfirmed: false },
  } as never);
  const view = dom.render(<Harness />);
  await dom.waitFor(() => expect(box('Motor.Start').disabled).toBe(false));
  return view.user;
}

describe('The faceplate reads a force by its path, then by its address, as the Watch table does (spec 014)', () => {
  it('P2 a force set from the Watch by the bare name shows as forced in the faceplate, and one click releases it', async () => {
    const user = await open();
    await dom.act(() => mine.api!.toggleForceValue('Start', 0, true, 'BOOL', true, undefined, 0));
    await dom.waitFor(() => expect(box('Motor.Start').checked).toBe(true));
    await user.click(box('Motor.Start'));
    await dom.waitFor(() => expect(keys()).toEqual([]));
    expect(Array.from(held)).toEqual([]);
  });

  it('P6 a bit of a forced byte is shown as held: it cannot be set, it can be forced, and each force has its release', async () => {
    const user = await open();
    const row = (path: string) => document.querySelector(`[data-faceplate] [data-input="${path}"]`)!;
    const isHeld = (path: string) => row(path).querySelector('[data-held]') !== null;
    const switchOf = (path: string) => row(path).querySelector<HTMLButtonElement>('[role="switch"]')!;

    // in simulation nothing is asked, and no notice comes, however often the input is pressed while it is forced
    await user.click(box('Motor.Start'));
    await dom.waitFor(() => expect(box('Motor.Start').checked).toBe(true));
    expect([box('Motor.Stop').checked, isHeld('Motor.Stop'), switchOf('Motor.Stop').disabled]).toEqual([false, true, true]);
    expect([isHeld('Motor.Start'), switchOf('Motor.Start').disabled, isHeld('Pump.Start')]).toEqual([false, false, false]);

    for (const byte of ['01', '00', '01', '00']) {
      await user.click(switchOf('Motor.Start'));
      await dom.waitFor(() => expect(Array.from(held)).toEqual([[0, byte]]));
      await dom.act(() => new Promise((resolve) => setTimeout(resolve, 250))); // the faceplate reads the new value
    }
    expect(useNotifications.getState().items).toEqual([]);

    await user.click(box('Motor.Stop'));
    await dom.waitFor(() => expect(keys()).toEqual(['Motor.Start', 'Motor.Stop']));
    expect(isHeld('Motor.Stop')).toBe(false);
    await user.click(switchOf('Motor.Stop'));
    await dom.waitFor(() => expect(Array.from(held)).toEqual([[0, '02']]));

    await user.click(box('Motor.Start'));
    await dom.waitFor(() => expect(keys()).toEqual(['Motor.Stop']));
    expect(isHeld('Motor.Start')).toBe(true);
    expect(Array.from(held)).toEqual([[0, '02']]);
    await user.click(box('Motor.Stop'));
    await dom.waitFor(() => expect(keys()).toEqual([]));
    expect(Array.from(held)).toEqual([]);
  });

  it('P4 two programs: releasing the bare Start leaves the Start of the other program forced', async () => {
    const user = await open();
    await user.click(box('Motor.Start'));
    await dom.waitFor(() => expect(box('Motor.Start').checked).toBe(true));
    await user.click(box('Pump.Start'));
    await dom.waitFor(() => expect(box('Pump.Start').checked).toBe(true));
    await dom.act(() => mine.api!.toggleForceValue('Start', 0, null, 'BOOL', false, undefined, 0));
    await dom.waitFor(() => expect(box('Motor.Start').checked).toBe(false));
    expect(box('Pump.Start').checked).toBe(true);
    expect(keys()).toEqual(['Pump.Start']);
    expect(Array.from(held.keys())).toEqual([1]);
  });
});
