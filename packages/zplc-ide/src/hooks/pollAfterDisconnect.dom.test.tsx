/** UX-009: a read that the disconnect cut leaves no variable marked as faulted for the next session. */
import { afterEach, describe, expect, it } from 'bun:test';

import type { IDebugAdapter } from '../runtime/debugAdapter';
import { clearReadFaults, readFaultKeys } from '../monitoring/readFaults';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../compiler');
const { useDebugControllerPolling } = await import('./useDebugControllerPolling');

const { debugMap } = compileSingleFileWithTask('PROGRAM Main\nVAR Z : INT; END_VAR\nZ := Z + 1;\nEND_PROGRAM', 'ST', {
  sourceRef: 'src/main.st',
  programName: 'Main',
});

/** Reads that end only when the test says so, with an error. */
function polling() {
  const cut: Array<() => void> = [];
  const board = {
    type: 'native',
    connected: true,
    readWatchVariables: () => new Promise((_resolve, reject) => cut.push(() => reject(new Error('the link was closed')))),
  };
  const adapter = board as unknown as IDebugAdapter;
  const adapterRef = { current: adapter as IDebugAdapter | null };
  const timer = { current: null };
  function Poll() {
    useDebugControllerPolling({
      adapter,
      adapterRef,
      vmState: 'running',
      watchVariables: ['Z'],
      pollingInterval: 5,
      debugMap,
      mpeekEnabled: false,
      monitored: [],
      pollingIntervalRef: timer,
    });
    return null;
  }
  return { board, adapterRef, cut, view: dom.render(<Poll />) };
}

describe('a read that fails (UX-009)', () => {
  afterEach(clearReadFaults);

  it('marks the variable while the session is open', async () => {
    const poll = polling();
    await dom.waitFor(() => expect(poll.cut.length).toBe(1));
    await dom.act(async () => poll.cut[0]!());
    expect([...readFaultKeys()]).toEqual(['Z']);
    poll.view.unmount();
  });

  it('marks nothing when the session ended while it was on its way', async () => {
    const poll = polling();
    await dom.waitFor(() => expect(poll.cut.length).toBe(1));
    poll.board.connected = false;
    poll.adapterRef.current = null;
    await dom.act(async () => poll.cut[0]!());
    expect([...readFaultKeys()]).toEqual([]);
    poll.view.unmount();
  });
});
