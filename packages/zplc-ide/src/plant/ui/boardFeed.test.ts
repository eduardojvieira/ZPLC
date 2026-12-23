/**
 * What ends a running Plant I/O mode and what does not (LNK-008, LNK-011), on the life of the mode alone: the adapter is a stand-in that
 * notes when it is told to end. The same rules with the real window are in `boardFeed.browser.test.ts`.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { ENDS_OUT_OF_VIEW, feedEnded, isFeeding, takeOverFeed } = await import('./boardFeed');
const { publishCommandState, resetCommandsForTest } = await import('../../commands/bus');
const { feedCrashed } = await import('../../store/feedGuard');
const { useIDEStore } = await import('../../store/useIDEStore');
const { usePlantDocument } = await import('../../store/usePlantDocument');
const { useLearnUi } = await import('../../learn/learnUi');
const { getIoModeStatus, setIoModeEnding } = await import('../../store/ioModeStatus');

const A = { schemaVersion: 1, name: 'A', parts: [] };
const B = { schemaVersion: 1, name: 'B', parts: [] };
const C = { schemaVersion: 1, name: 'C', parts: [] };
const MAP = { schemaVersion: 2, target: { scene: 'A' }, signals: {} };
const PROGRAM = { programName: 'Cell', generatedAt: 'one', pou: {} };

const file = (name: string, content: string) => ({ id: name, name, path: name, language: 'JSON', content, isModified: false });
const show = (scene: string, map = JSON.stringify(MAP)) =>
  useIDEStore.setState({
    loadedFiles: new Map([
      ['scene.json', file('scene.json', scene) as never],
      ['plant-map.json', file('plant-map.json', map) as never],
    ]),
  });
const load = (debugMap: object) => useIDEStore.setState((state) => ({ debug: { ...state.debug, debugMap: debugMap as never } }));

/** Starts the mode with `running` on screen and `saved` in the project; the answer says how it stands. */
async function feed(running: object = A, saved: object = running) {
  resetCommandsForTest();
  setIoModeEnding(null);
  publishCommandState({ mode: 'hardware', connected: true, projectOpen: true });
  usePlantDocument.setState({ open: true, active: true, shown: true });
  useLearnUi.setState({ homeOpen: false, reading: null });
  show(JSON.stringify(saved));
  load(PROGRAM);
  const adapter = {
    stop: async () => undefined,
    dispose: async () => feedEnded(adapter as never, { ran: true, exit: 'CLOSED', failure: null, boardAfter: 'stopped' }),
  };
  const core = { dispose: () => undefined };
  takeOverFeed(adapter as never, { ref: { kind: 'project' }, key: 'k', load: { phase: 'ready', core, scene: running, map: MAP } } as never);
  await dom.settle();
}
const why = () => (isFeeding() ? 'goes on' : getIoModeStatus().ending?.exit);
const after = async (change: () => unknown) => {
  change();
  await dom.settle();
  return why();
};

afterEach(async () => {
  if (isFeeding()) usePlantDocument.getState().close();
  await dom.settle();
  usePlantDocument.setState({ open: false, active: false, shown: false });
  useLearnUi.setState({ homeOpen: false, reading: null });
  useIDEStore.setState((state) => ({ loadedFiles: new Map(), debug: { ...state.debug, debugMap: null } }));
  setIoModeEnding(null);
  resetCommandsForTest();
});

describe('what ends plant I/O mode in ZPLC (LNK-008, LNK-011)', () => {
  it('LNK-011 the running scene saved over the one of the project is no change, and the first one put back is', async () => {
    await feed(B, A);
    expect(await after(() => show(JSON.stringify(B)))).toBe('goes on');
    expect(await after(() => show(JSON.stringify(A)))).toBe('scene');
  });

  it('LNK-011 a file that is being typed is no change; a whole and different one is', async () => {
    await feed();
    for (const half of [JSON.stringify(C).slice(0, -2), '', '{"schemaVersion": 1, "name":'])
      expect([half, await after(() => show(half))]).toEqual([half, 'goes on']);
    expect(await after(() => show(JSON.stringify(A), '{"schemaVersion": 2,'))).toBe('goes on');
    expect(await after(() => show(JSON.stringify(A)))).toBe('goes on');
    expect(await after(() => show(JSON.stringify(C)))).toBe('scene');
    await feed();
    expect(await after(() => show(JSON.stringify(A), JSON.stringify({ ...MAP, signals: { x: {} } })))).toBe('map');
  });

  it('LNK-011 the same program built at another time is no change, and another program is', async () => {
    await feed();
    expect(await after(() => load({ ...PROGRAM, generatedAt: 'two' }))).toBe('goes on');
    expect(await after(() => load({ ...PROGRAM, programName: 'Another' }))).toBe('program');
  });

  it('LNK-008 a plant that goes away without the question ends the mode all the same', async () => {
    await feed();
    expect(await after(() => usePlantDocument.getState().close())).toBe('tab');
    await feed();
    expect(await after(() => useLearnUi.setState({ reading: 'any-lesson' }))).toBe('reading');
  });

  it('LNK-008 a hidden or minimised window ends the mode, and says that and not a fault of the link', async () => {
    const state = Object.getOwnPropertyDescriptor(document, 'hidden');
    await feed();
    try {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      expect(await after(() => document.dispatchEvent(new Event('visibilitychange')))).toBe('hidden');
    } finally {
      if (state) Object.defineProperty(document, 'hidden', state);
      else delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('LNK-008 another tab over the plant does what one line of the rule says', async () => {
    await feed();
    expect(await after(() => usePlantDocument.setState({ shown: false }))).toBe('goes on');
    expect(await after(() => usePlantDocument.setState({ shown: true }))).toBe('goes on');
    expect(await after(() => useLearnUi.getState().showHome())).toBe('goes on');
    await feed();
    ENDS_OUT_OF_VIEW.covered = true;
    try {
      expect(await after(() => usePlantDocument.setState({ shown: false }))).toBe('covered');
      await feed();
      expect(await after(() => useLearnUi.getState().showHome())).toBe('covered');
    } finally {
      ENDS_OUT_OF_VIEW.covered = false;
    }
  });

  it('LNK-011 an error of the toolbar or of the plant ends the mode with that reason; one of another region does not', async () => {
    const plant = document.createElement('div');
    plant.dataset.plantDocument = '';
    document.body.append(plant);
    await feed();
    expect(await after(() => feedCrashed('Panel'))).toBe('goes on');
    // the toolbar goes with its connection state: the reason is the error, never a disconnection
    expect(await after(() => (feedCrashed('Toolbar'), publishCommandState({ connected: false })))).toBe('crash');
    await feed();
    plant.remove();
    expect(await after(() => feedCrashed('Editor'))).toBe('crash');
  });
});
