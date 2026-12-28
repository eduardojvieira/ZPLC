/** S2: watched values and inline editor values are not read by the map of a build the board does not hold. */
import { describe, expect, it } from 'bun:test';

import type { IDebugAdapter } from '../runtime/debugAdapter';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { useBoardProgram } = await import('../store/boardProgram');
const { useDebugControllerPolling } = await import('./useDebugControllerPolling');

const built = compileSingleFileWithTask('PROGRAM Main\nVAR Test AT %Q0.0 : BOOL; END_VAR\nTest := TRUE;\nEND_PROGRAM', 'ST', {
  sourceRef: 'src/main.st',
  programName: 'Main',
});
const DEBUG_MAP = built.debugMap;

const reads: string[] = [];
const adapter = {
  type: 'serial',
  connected: true,
  readWatchVariables: async (variables: Array<{ name: string }>) => {
    reads.push(...variables.map((variable) => variable.name));
    return variables.map((variable) => ({ ...variable, value: true }));
  },
} as unknown as IDebugAdapter;

function Poll() {
  useDebugControllerPolling({
    adapter,
    adapterRef: { current: adapter },
    vmState: 'running',
    watchVariables: ['Test'],
    pollingInterval: 10,
    debugMap: DEBUG_MAP,
    mpeekEnabled: false,
    monitored: [],
    pollingIntervalRef: { current: null },
  });
  return null;
}

describe('S2 polling a board that does not hold the build of the debug map', () => {
  it('R6 reads nothing while hidden, and reads once as soon as the page is shown', async () => {
    reads.length = 0;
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
        watchVariables: ['Test'],
        liveValues: new Map(),
      },
    } as never);
    Object.defineProperty(document, 'hidden', { configurable: true, writable: true, value: true });
    try {
      const view = dom.render(<Poll />);
      await dom.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
      expect(reads).toEqual([]);
      (document as { hidden: boolean }).hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      await dom.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(reads).toContain('Test');
      view.unmount();
    } finally {
      delete (document as { hidden?: boolean }).hidden;
      reads.length = 0;
      useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
    }
  });

  it('reads nothing and clears the stale values until the board is known to hold the build', async () => {
    useBoardProgram.setState({
      buildEpoch: 1,
      build: { compilerRunId: 1, debugMap: DEBUG_MAP },
      session: adapter,
      deployed: null,
      told: null,
    });
    dom.patchStore(useIDEStore, {
      debug: {
        ...useIDEStore.getState().debug,
        mode: 'hardware',
        debugMap: DEBUG_MAP,
        watchVariables: ['Test'],
        liveValues: new Map([['Test', true]]),
      },
    } as never);
    const view = dom.render(<Poll />);
    await dom.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(reads).toEqual([]);
    expect(useIDEStore.getState().debug.liveValues.size).toBe(0);

    useBoardProgram.getState().recordHeld(adapter, 1, DEBUG_MAP, 'current');
    await dom.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(reads).toContain('Test');
    expect(useIDEStore.getState().debug.liveValues.get('Test')).toBe(true);
    view.unmount();
    useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
  });
});
