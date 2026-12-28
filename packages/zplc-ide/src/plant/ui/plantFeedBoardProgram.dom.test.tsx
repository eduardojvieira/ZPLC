/** N6: the plant is not offered a board that ZPLC does not know holds the build of the map, and refuses at the start too. */
import { afterEach, describe, expect, it, mock } from 'bun:test';

import { setupDom, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { compileSingleFileWithTask } = await import('../../compiler');
const { useIDEStore } = await import('../../store/useIDEStore');
const { useBoardProgram } = await import('../../store/boardProgram');
const { publishCommandState, resetCommandsForTest } = await import('../../commands/bus');
const { listIoMap } = await import('../../runtime/ioMap');
const { useBoardPlantIo } = await import('./plantIoAdapter');
const { PlantIoMode } = await import('./PlantIoMode');
const { getIoModeStatus, setIoModeEnding, startIoMode, stopIoMode } = await import('../../store/ioModeStatus');
const { isFeeding } = await import('./boardFeed');
const { usePlantDocument } = await import('../../store/usePlantDocument');

const built = compileSingleFileWithTask(
  'PROGRAM Main\nVAR Start AT %I0.0 : BOOL; Lamp AT %Q0.0 : BOOL; END_VAR\nLamp := Start;\nEND_PROGRAM',
  'ST',
  { sourceRef: 'src/main.st', programName: 'Main' },
);
const debugMap = built.debugMap!;
const ioMap = listIoMap(debugMap);
const plantMap = {
  schemaVersion: 2 as const,
  target: { scene: 'tank' },
  signals: {
    start: { direction: 'sensor' as const, type: 'BOOL' as const, point: 'Main.Start' },
    lamp: { direction: 'command' as const, type: 'BOOL' as const, point: 'Main.Lamp' },
  },
};
const core = { stepMs: 5, signals: [], apply: () => undefined, advance: () => undefined, sense: () => ({ start: true }) } as never;

afterEach(async () => {
  if (isFeeding()) await dom.act(() => stopIoMode());
  setIoModeEnding(null);
  resetCommandsForTest();
  useBoardProgram.setState({ buildEpoch: 0, build: null, session: null, deployed: null, told: null });
});

function setup(told: 'other' | 'current') {
  const adapter = { type: 'serial', connected: true } as never;
  useIDEStore.getState().setDebugMap(debugMap);
  useBoardProgram.getState().recordBuild({ compilerRunId: 1, debugMap });
  useBoardProgram.getState().setSession(adapter);
  useBoardProgram.getState().recordHeld(adapter, 1, debugMap, told, false);
  usePlantDocument.setState({ open: true, active: true, shown: true });
  publishCommandState({ mode: 'hardware', connected: true, projectOpen: true });
  return adapter;
}

const deps = (create?: unknown) =>
  ({
    port: () => ({ supported: () => true }),
    firmware: () => null,
    subscribe: () => () => undefined,
    ...(create ? { create } : {}),
  }) as never;

describe('N6 the plant and a board that holds another program', () => {
  it('does not offer the feed and says why on the screen', async () => {
    setup('other');
    let offer: ReturnType<typeof useBoardPlantIo> | undefined;
    function Probe() {
      offer = useBoardPlantIo({ core, map: plantMap, ioMap, idle: true, visible: true }, deps());
      return <PlantIoMode boardConnected={offer.available} {...(offer.blocked ? { blocked: offer.blocked } : {})} />;
    }
    const view = dom.render(<Probe />);
    await dom.settle();
    expect(offer?.available).toBe(false);
    expect(offer?.blocked).toBeTruthy();
    expect(document.body.textContent).toContain(offer!.blocked!);
    expect(offer!.blocked).toContain(dom.t('plant.ioMode.boardOther'));
    view.unmount();
  });

  it('says the board holds another program after a build that was not deployed, when it answered other for that build', async () => {
    const adapter = setup('current');
    const buildB = compileSingleFileWithTask(
      'PROGRAM Main\nVAR Start AT %I0.2 : BOOL; Lamp AT %Q0.0 : BOOL; END_VAR\nLamp := Start;\nEND_PROGRAM',
      'ST',
      { sourceRef: 'src/main.st', programName: 'Main' },
    ).debugMap!;
    useBoardProgram.getState().recordBuild({ compilerRunId: 2, debugMap: buildB });
    useBoardProgram.getState().recordHeld(adapter, 2, buildB, 'other');
    let offer: ReturnType<typeof useBoardPlantIo> | undefined;
    function Probe() {
      offer = useBoardPlantIo({ core, map: plantMap, ioMap, idle: true, visible: true }, deps());
      return <PlantIoMode boardConnected={offer.available} {...(offer.blocked ? { blocked: offer.blocked } : {})} />;
    }
    const view = dom.render(<Probe />);
    await dom.settle();
    expect(offer?.available).toBe(false);
    expect(offer?.blocked).toContain(dom.t('plant.ioMode.boardOther'));
    expect(offer?.blocked).not.toContain(dom.t('plant.ioMode.boardUnknown'));
    view.unmount();
  });

  it('refuses the start when the build is no longer known to be on the board', async () => {
    setup('current');
    const create = mock(() => {
      throw new Error('the controller must not be created');
    });
    function Probe() {
      useBoardPlantIo({ core, map: plantMap, ioMap, idle: true, visible: true }, deps(create));
      return null;
    }
    const view = dom.render(<Probe />);
    await dom.settle();
    // The offer was made while the board said it held this build; then the board says another program.
    const state = useBoardProgram.getState();
    state.recordHeld(state.session!, 1, debugMap, 'other', false);
    await dom.act(() => startIoMode());
    expect(create).not.toHaveBeenCalled();
    expect(getIoModeStatus().failure).toContain(dom.t('panel.watch.forceHint.otherProgram'));
    view.unmount();
  });
});
