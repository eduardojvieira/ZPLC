/** S2: a force by name on a board needs that ZPLC knows the board holds the build of the debug map. */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { useEffect } from 'react';

import type { IDebugAdapter } from '../runtime/debugAdapter';
import { WATCH_FORCE_STATE } from '../runtime/debugAdapter';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { useNotifications } = await import('../store/notifications');
const { boardMapProblem, useBoardProgram } = await import('../store/boardProgram');
const { useDebugControllerForces } = await import('../hooks/useDebugControllerForces');
const { BoardProgramMismatchError } = await import('../hooks/boardForceGuard');
const { DebugWatchPanel } = await import('./DebugWatchPanel');

const built = compileSingleFileWithTask('PROGRAM Main\nVAR Test AT %Q0.0 : BOOL; END_VAR\nTest := FALSE;\nEND_PROGRAM', 'ST', {
  sourceRef: 'src/main.st',
  programName: 'Main',
});
const DEBUG_MAP = built.debugMap;

const blankBoard = () => {
  const calls: string[] = [];
  const forced = new Set<number>();
  const adapter = {
    type: 'serial',
    connected: true,
    forceValue: async (address: number) => {
      calls.push(`force:${address}`);
      forced.add(address);
    },
    clearForcedValue: async (address: number) => {
      calls.push(`clear:${address}`);
      forced.delete(address);
    },
    clearAllForcedValues: async () => {
      calls.push('clearAll');
      forced.clear();
    },
    peek: async (_address: number, length: number) => new Uint8Array(length),
    listForcedValues: async () =>
      [...forced].map((address) => ({
        path: `0x${address.toString(16)}`,
        address,
        size: 1,
        type: 'BYTE' as const,
        bytesHex: '01',
        state: WATCH_FORCE_STATE.FORCED,
      })),
  } as unknown as IDebugAdapter;
  return { adapter, calls, forced };
};

type Api = ReturnType<typeof useDebugControllerForces>;
let api!: Api;
let adapter!: IDebugAdapter;
let calls: string[] = [];
let forced!: Set<number>;
const adapterRef = { current: adapter };
function Bench({ children }: { children?: React.ReactNode }) {
  const forces = useDebugControllerForces({
    adapter,
    adapterRef,
    vmState: 'running',
    forcesUnconfirmed: false,
    watchVariables: ['Test'],
    debugMap: DEBUG_MAP,
    forcesEpoch: 0,
  });
  useEffect(() => {
    api = forces;
  });
  return (
    <>
      <DebugWatchPanel
        setValue={forces.setValue}
        toggleForceValue={forces.toggleForceValue}
        clearAllForcedValues={forces.clearAllForcedValues}
        hasActiveSerialSession
      />
      {children}
    </>
  );
}

const prepare = (debug: Record<string, unknown> = {}) =>
  dom.patchStore(useIDEStore, {
    debug: {
      ...useIDEStore.getState().debug,
      mode: 'hardware',
      debugMap: DEBUG_MAP,
      watchVariables: ['Test'],
      liveValues: new Map([['Test', false]]),
      forcedValues: new Map(),
      forcesUnconfirmed: false,
      ...debug,
    },
  } as never);

beforeEach(() => {
  useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
  const made = blankBoard();
  adapter = made.adapter;
  calls = made.calls;
  forced = made.forced;
  adapterRef.current = adapter;
  prepare();
});
afterEach(() => {
  useNotifications.setState(useNotifications.getInitialState(), true); // a release told here is no notice of the next file
  useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
});

const box = () => dom.screen.getByRole<HTMLInputElement>('checkbox', { name: dom.t('workbench.watch.forcePath', { path: 'Test' }) });

describe('S2 a force by name on a board that does not hold the build of the debug map', () => {
  it('disables the Force box and the value cell, and says why and what to do, also to a screen reader', async () => {
    useBoardProgram.setState({ buildEpoch: 1, build: { compilerRunId: 7, debugMap: DEBUG_MAP } });
    useBoardProgram.getState().recordHeld(adapter, 7, DEBUG_MAP, 'other');
    const { user } = dom.render(<Bench />);
    const force = box();
    expect(force.disabled).toBe(true);
    expect(document.body.textContent).toContain(dom.t('panel.watch.forceHint.otherProgram'));
    const described = force.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(described.map((id) => document.getElementById(id)?.textContent).join(' ')).toContain(
      dom.t('panel.watch.forceHint.otherProgram'),
    );
    const row = dom.screen.getByRole('cell', { name: 'Test' }).closest('tr')!;
    const value = [...row.querySelectorAll('td')][1]!;
    expect(value.getAttribute('aria-describedby')).toBeTruthy();
    await user.dblClick(value);
    expect(dom.screen.queryByRole('textbox')).toBeNull();

    const es = dom.tFor('es');
    dom.screen.getByRole('cell', { name: 'Test' }).closest('tr');
    expect(es('panel.watch.forceHint.otherProgram')).toContain('Cargue');
    expect(es('panel.watch.forceHint.otherProgram')).not.toBe(dom.t('panel.watch.forceHint.otherProgram'));
  });

  it('says the board holds another program after a build that was not deployed, when it answered other for that build', async () => {
    const buildA = DEBUG_MAP;
    const buildB = compileSingleFileWithTask('PROGRAM Main\nVAR Test AT %Q0.1 : BOOL; END_VAR\nTest := FALSE;\nEND_PROGRAM', 'ST', {
      sourceRef: 'src/main.st',
      programName: 'Main',
    }).debugMap;
    useBoardProgram.setState({ buildEpoch: 0 });
    useBoardProgram.getState().recordBuild({ compilerRunId: 7, debugMap: buildA });
    const deploy = useBoardProgram.getState().beginDeploy(adapter);
    useBoardProgram.getState().finishDeploy(deploy, adapter, buildA);
    useBoardProgram.getState().recordBuild({ compilerRunId: 8, debugMap: buildB });
    useBoardProgram.getState().recordHeld(adapter, 8, buildB, 'other');
    expect(boardMapProblem(useBoardProgram.getState(), adapter, buildA)).toBe('other');
    dom.render(<Bench />);
    expect(box().disabled).toBe(true);
    expect(document.body.textContent).toContain(dom.t('panel.watch.forceHint.otherProgram'));
    expect(document.body.textContent).not.toContain(dom.t('panel.watch.forceHint.unknownProgram'));
  });

  it('refuses the call itself, for every caller, when the board is not known to hold the build of the map', async () => {
    dom.render(<Bench />);
    await dom.act(async () => {
      await expect(api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0)).rejects.toBeInstanceOf(
        BoardProgramMismatchError,
      );
    });
    expect(calls).toEqual([]);
  });

  it('also disables changing the value of a forced row, while its release stays possible', async () => {
    forced.add(0x1000);
    const { user } = dom.render(<Bench />);
    await dom.waitFor(() => expect(useIDEStore.getState().debug.forcedValues.has('Test')).toBe(true));
    const row = dom.screen.getByRole('cell', { name: 'Test' }).closest('tr')!;
    const value = [...row.querySelectorAll('td')][1]!;
    await user.dblClick(value);
    expect(dom.screen.queryByRole('textbox')).toBeNull();
    expect(box().disabled).toBe(false); // a release is never refused
    await dom.act(() => api.toggleForceValue('Test', 0x1000, null, 'BOOL', false, undefined, 0));
    expect(useIDEStore.getState().debug.forcedValues.size).toBe(0);
    expect(calls).toContain('clear:4096');
  });

  it('allows a force when the board was deployed with this build here, and refuses it after another build or deploy', async () => {
    useBoardProgram.setState({ buildEpoch: 1, build: { compilerRunId: 7, debugMap: DEBUG_MAP } });
    const deploy = useBoardProgram.getState().beginDeploy(adapter);
    useBoardProgram.getState().finishDeploy(deploy, adapter, DEBUG_MAP);
    const { user } = dom.render(<Bench />);
    expect(box().disabled).toBe(false);
    await user.click(box());
    await dom.act(() => api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0));
    expect(calls).toContain('force:4096');

    // A new build in this connection invalidates the deploy.
    await dom.act(() => api.toggleForceValue('Test', 0x1000, null, 'BOOL', false, undefined, 0));
    dom.act(() => useBoardProgram.getState().recordBuild({ compilerRunId: 8, debugMap: DEBUG_MAP }));
    expect(box().disabled).toBe(true);
    await dom.act(async () => {
      await expect(api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0)).rejects.toBeInstanceOf(
        BoardProgramMismatchError,
      );
    });
  });

  it('allows a force when the board said it holds this build, and not when it said another program', async () => {
    useBoardProgram.setState({ buildEpoch: 1, build: { compilerRunId: 7, debugMap: DEBUG_MAP } });
    useBoardProgram.getState().recordHeld(adapter, 7, DEBUG_MAP, 'current');
    const view = dom.render(<Bench />);
    expect(box().disabled).toBe(false);
    await dom.act(() => api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0));
    expect(calls).toContain('force:4096');

    view.unmount();
    prepare();
    dom.act(() => useBoardProgram.getState().recordHeld(adapter, 7, DEBUG_MAP, 'other'));
    dom.render(<Bench />);
    expect(box().disabled).toBe(true);
    await dom.act(async () => {
      await expect(api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0)).rejects.toBeInstanceOf(
        BoardProgramMismatchError,
      );
    });
  });

  it('says ZPLC does not know when there is no answer, and what to do without deploying', async () => {
    dom.render(<Bench />);
    expect(document.body.textContent).toContain(dom.t('panel.watch.forceHint.unknownProgram'));
    expect(document.body.textContent).not.toContain(dom.t('panel.watch.forceHint.otherProgram'));
    await dom.act(async () => {
      await expect(api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0)).rejects.toThrow(
        dom.t('panel.watch.forceHint.unknownProgram'),
      );
    });
  });

  it('tells that only a deploy of this build lets a force by name on a firmware that never says which program it holds', async () => {
    useBoardProgram.setState({ buildEpoch: 1, build: { compilerRunId: 7, debugMap: DEBUG_MAP } });
    useBoardProgram.getState().recordHeld(adapter, 7, DEBUG_MAP, 'untold', true);
    dom.render(<Bench />);
    expect(document.body.textContent).toContain(dom.t('panel.watch.forceHint.silentBoard'));
    expect(dom.t('panel.watch.forceHint.silentBoard')).toContain('deploy');
    expect(dom.t('panel.watch.forceHint.silentBoard')).not.toContain(dom.t('panel.watch.forceHint.unknownProgram'));
  });

  it('runs the check again right before the force is sent', async () => {
    useBoardProgram.setState({ buildEpoch: 1, build: { compilerRunId: 7, debugMap: DEBUG_MAP } });
    useBoardProgram.getState().recordHeld(adapter, 7, DEBUG_MAP, 'current');
    calls.length = 0;
    let releaseFirst = () => {};
    let started!: () => void;
    const firstStarted = new Promise<void>((resolve) => (started = resolve));
    let first = true;
    Object.assign(adapter, {
      forceValue: async (address: number) => {
        calls.push(`force:${address}`);
        if (first) {
          first = false;
          started();
          await new Promise<void>((resolve) => (releaseFirst = resolve));
        }
      },
    });
    dom.render(<Bench />);
    let one!: Promise<void>;
    let two!: Promise<void>;
    await dom.act(async () => {
      one = api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0);
      await firstStarted;
      two = api.toggleForceValue('Test', 0x1000, true, 'BOOL', true, undefined, 0);
      useBoardProgram.getState().recordBuild({ compilerRunId: 8, debugMap: DEBUG_MAP });
      releaseFirst();
      await one;
      await expect(two).rejects.toBeInstanceOf(BoardProgramMismatchError);
    });
    expect(calls).toEqual(['force:4096']);
  });
});
