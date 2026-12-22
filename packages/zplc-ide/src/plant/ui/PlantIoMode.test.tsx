import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { PlantIoMode } = await import('./PlantIoMode');
const { bindIoModeLink, createFakeIoModeLink, getIoModeStatus, requestFeedBoard, setIoModeEnding, startIoMode, stopIoMode } =
  await import('../../store/ioModeStatus');
const { useBoardPlantIo } = await import('./plantIoAdapter');
const { createFakeBoard } = await import('../board/fakeBoard');
const { createPlantIoController } = await import('../board/boardPlantLink');

const { getCommandState, publishCommandState, resetCommandsForTest, runCommand, bindCommands } = await import('../../commands/bus');
const { listedCommands } = await import('../../commands/bus');
const { COMMAND_LIST } = await import('../../commands/registry');
const { usePlantEditCommands } = await import('../../commands/bind/plantEdit');
const { listIoMap } = await import('../../runtime/ioMap');
const { announcementsSnapshot, resetAnnouncements } = await import('../../utils/announce');
const { mayLeavePlant } = await import('../../store/feedGuard');
const { ActionConfirmHost } = await import('../../components/ActionConfirmHost');
const { usePlantDocument } = await import('../../store/usePlantDocument');
const { useIDEStore } = await import('../../store/useIDEStore');
const { menuCommands } = await import('../../commands/menuEntry');

let unbind: (() => void) | undefined;
// the command state is the bus's, shared by every test file of the run: leave it as it was found
afterEach(() => {
  unbind?.();
  setIoModeEnding(null);
  resetCommandsForTest();
});
const feed = () => dom.t('command.plant.feedBoard');

describe('plant I/O mode in the plant document (PLS-008, LNK-008, LNK-010)', () => {
  it('PLS-008 the action is offered only while a board is connected', () => {
    unbind = bindIoModeLink(createFakeIoModeLink());
    const off = dom.render(<PlantIoMode boardConnected={false} />);
    expect(dom.screen.queryByRole('button', { name: feed() })).toBeNull();
    off.unmount();
    dom.render(<PlantIoMode boardConnected />);
    expect(dom.screen.getByRole('button', { name: feed() })).toBeTruthy();
  });

  it('PLS-008 the dialog confirms before the mode starts and Cancel changes nothing', async () => {
    const link = createFakeIoModeLink();
    unbind = bindIoModeLink(link);
    const { user } = dom.render(<PlantIoMode boardConnected />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    const dialog = dom.screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain(dom.t('plant.ioMode.dialog.description'));
    expect(link.calls).toEqual([]);
    expect(document.activeElement).toBe(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.cancel') }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.cancel') }));
    expect(link.calls).toEqual([]);
    expect(dom.screen.queryByRole('alertdialog')).toBeNull();
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    expect(link.calls).toEqual(['start']);
  });

  it('LNK-010 mirroring is off by default and a person turns it on', async () => {
    const link = createFakeIoModeLink();
    unbind = bindIoModeLink(link);
    const { user } = dom.render(<PlantIoMode boardConnected />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    const box = (await dom.screen.findByRole('checkbox', { name: dom.t('plant.ioMode.mirror') })) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await user.click(box);
    expect(link.calls).toEqual(['start', 'mirror:true']);
    expect(getIoModeStatus().mirroring).toBe(true);
  });

  it('PLS-008 a failed start is a located message', async () => {
    unbind = bindIoModeLink(createFakeIoModeLink({ failStart: 'the board did not answer the entry' }));
    const { user } = dom.render(<PlantIoMode boardConnected />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    const alert = await dom.screen.findByRole('alert');
    expect(alert.textContent).toContain('the board did not answer the entry');
    // with no answer nobody knows whether the board entered the mode
    expect(alert.textContent).toContain(dom.t('plant.ioMode.failedUnknownBoard'));
  });

  it('LNK-008 the command asks the same question and starts nothing by itself', async () => {
    const link = createFakeIoModeLink();
    unbind = bindIoModeLink(link);
    dom.render(<PlantIoMode boardConnected />);
    requestFeedBoard(true);
    await dom.screen.findByRole('alertdialog');
    expect(link.calls).toEqual([]);
  });
});

describe('the warning of a pulse the link can miss (LNK-014)', () => {
  const warning = { sceneMs: 40, worstGapMs: 51.2, scanMs: 10 };
  const values = { sceneMs: '40', worstGapMs: '52', scanMs: '10', neededMs: '62' };

  for (const locale of ['en', 'es'] as const)
    it(`LNK-014 it says the pulse, the measured time and what to do, in words (${locale})`, async () => {
      const t = dom.tFor(locale);
      const link = createFakeIoModeLink();
      unbind = bindIoModeLink(link);
      dom.render(<PlantIoMode boardConnected />, { locale });
      await dom.act(() => startIoMode());
      expect(dom.screen.queryByRole('note')).toBeNull();
      dom.act(() => link.warnPulse(warning));
      const note = dom.screen.getByRole('note');
      expect(note.textContent).toContain(t('plantIo.warn.pulse.title'));
      expect(note.textContent).toContain(t('plantIo.warn.pulse', values));
      expect(note.textContent).toContain(t('plantIo.warn.pulse.act'));
      expect(link.calls).toEqual(['start']);
      dom.act(() => link.warnPulse(null));
      expect(dom.screen.queryByRole('note')).toBeNull();
      dom.act(() => link.warnPulse(warning));
      await dom.act(() => stopIoMode());
      expect(dom.screen.queryByRole('note')).toBeNull();
    });

  it('LNK-014 a screen reader hears it once in each run of the mode, not on every sample', async () => {
    resetAnnouncements();
    const link = createFakeIoModeLink();
    unbind = bindIoModeLink(link);
    dom.render(<PlantIoMode boardConnected />);
    await dom.act(() => startIoMode());
    for (const worstGapMs of [51, 58, 64]) dom.act(() => link.warnPulse({ ...warning, worstGapMs }));
    dom.act(() => link.warnPulse(null));
    dom.act(() => link.warnPulse(warning));
    expect(announcementsSnapshot().polite).toMatchObject({ seq: 1 });
    expect(announcementsSnapshot().polite.message).toContain(dom.t('plantIo.warn.pulse.title'));
    expect(dom.screen.getByRole('note').closest('[aria-live]')).toBeNull();
    await dom.act(() => stopIoMode());
    await dom.act(() => startIoMode());
    dom.act(() => link.warnPulse(warning));
    expect(announcementsSnapshot().polite.seq).toBe(2);
  });
});

// The wiring to the real M6 link, with the fake board: nothing here opens a port (rule 8).
const layout = {
  ipiBase: 0,
  ipiSize: 128,
  opiBase: 0x1000,
  opiSize: 128,
  workBase: 0x2000,
  workSize: 1,
  retainBase: 0x3000,
  retainSize: 1,
  codeBase: 0x4000,
  codeSize: 1,
};
const ioMap = listIoMap({
  version: '1.0.0',
  programName: 'Cell',
  compilerVersion: 'test',
  generatedAt: '',
  memoryLayout: layout,
  pou: {
    Cell: {
      type: 'PROGRAM',
      sourceMap: [],
      breakpoints: [],
      vars: {
        Start: { addr: 8, type: 'BOOL', region: 'IPI', size: 1, bitOffset: 1 },
        Run: { addr: 0x1008, type: 'BOOL', region: 'OPI', size: 1, bitOffset: 3 },
      },
    },
  },
});
const plantMap = {
  schemaVersion: 2 as const,
  target: { scene: 'tank' },
  signals: {
    'start.pressed': { direction: 'sensor' as const, type: 'BOOL' as const, point: 'Cell.Start' },
    'pump.run': { direction: 'command' as const, type: 'BOOL' as const, point: 'Cell.Run' },
  },
};
const makeCore = () =>
  ({ stepMs: 5, signals: [], apply: () => undefined, advance: () => undefined, sense: () => ({ 'start.pressed': true }) }) as never;

function rig(options: { supported?: boolean; maxSlots?: number; beforeAnswer?: () => Promise<void> } = {}) {
  const board = createFakeBoard({ program: () => [true], ...options });
  const log = { controllers: 0, enters: 0 };
  const port = {
    ...board.port,
    enter: (request: Parameters<typeof board.port.enter>[0]) => (log.enters++, board.port.enter(request)),
  };
  const deps = {
    port: () => port,
    firmware: () => null,
    subscribe: () => () => undefined,
    create: ((ports: Parameters<typeof createPlantIoController>[0]) => (
      log.controllers++,
      createPlantIoController(ports)
    )) as typeof createPlantIoController,
  };
  return { board, log, deps };
}

function Harness({
  deps,
  core,
  idle = true,
  io = ioMap,
  pulse,
}: {
  deps: ReturnType<typeof rig>['deps'];
  core: never;
  idle?: boolean;
  io?: typeof ioMap;
  pulse?: number;
}) {
  const { available, blocked } = useBoardPlantIo({ core, map: plantMap, ioMap: io, idle, visible: true, shortestPulseMs: pulse }, deps);
  usePlantEditCommands();
  return <PlantIoMode boardConnected={available} {...(blocked ? { blocked } : {})} />;
}

const nextProject = () => useIDEStore.setState((state) => ({ projectSession: state.projectSession + 1 }));

const hardware = () => {
  resetCommandsForTest();
  setIoModeEnding(null);
  usePlantDocument.setState({ open: true, active: true });
  publishCommandState({ mode: 'hardware', connected: true, projectOpen: true });
};

describe('plant I/O mode wired to the board link (PLS-008, LNK-007, LNK-008, LNK-009, LNK-010)', () => {
  const settle = (ms = 40) => dom.act(async () => void (await new Promise<void>((resolve) => setTimeout(resolve, ms))));
  /** The board's `enter` answers only when the gate is released: the mode stays in `starting` meanwhile. */
  function gated() {
    const r = rig();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const port = r.deps.port();
    const inner = port.enter;
    (port as { enter: typeof inner }).enter = async (request) => (await gate, inner(request));
    return { ...r, release };
  }
  const confirmEntry = async (user: { click: (element: Element) => Promise<void> }) => {
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    await settle(10);
  };

  it('PLS-008 the action is offered only in hardware mode, connected, supported, with a plant no session drives', () => {
    const core = makeCore();
    const cases: [string, () => void, ReturnType<typeof rig>, boolean?][] = [
      ['simulation', () => publishCommandState({ mode: 'simulate', connected: true, projectOpen: true }), rig()],
      ['not connected', () => publishCommandState({ mode: 'hardware', connected: false, projectOpen: true }), rig()],
      ['a plant session runs', hardware, rig(), false],
    ];
    for (const [name, arrange, r, idle] of cases) {
      resetCommandsForTest();
      arrange();
      const view = dom.render(<Harness deps={r.deps} core={core} idle={idle ?? true} />);
      expect([name, dom.screen.queryByRole('button', { name: feed() }), getCommandState().plantFeedable]).toEqual([name, null, false]);
      view.unmount();
    }
    hardware();
    const r = rig();
    dom.render(<Harness deps={r.deps} core={core} />);
    expect(dom.screen.getByRole('button', { name: feed() })).toBeTruthy();
    expect(getCommandState().plantFeedable).toBe(true);
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
  });

  it('LNK-008 Cancel builds no controller and the board is never entered', async () => {
    hardware();
    const r = rig();
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.cancel') }));
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
    expect(r.board.state.active).toBe(false);
  });

  it('LNK-008 no physical action happens without the dialog: the commands and the Escape key only ask', async () => {
    hardware();
    const r = rig();
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />);
    expect(runCommand('online.feedBoardFromPlant')).toBe('ran');
    await dom.screen.findByRole('alertdialog');
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
    await user.keyboard('{Escape}');
    expect(dom.screen.queryByRole('alertdialog')).toBeNull();
    requestFeedBoard(true);
    await dom.screen.findByRole('alertdialog');
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
    expect(r.board.state.active).toBe(false);
    requestFeedBoard(false);
  });

  it('LNK-007 confirm, enter, frames, mirror on and off, stop: the board ends as it was', async () => {
    hardware();
    const r = rig();
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    const box = (await dom.screen.findByRole('checkbox', { name: dom.t('plant.ioMode.mirror') })) as HTMLInputElement;
    expect(r.log).toEqual({ controllers: 1, enters: 1 });
    expect(r.board.state.active).toBe(true);
    expect(getIoModeStatus().state).toBe('running');
    await user.click(box);
    expect(r.board.state.mirror).toBe(true);
    await user.click(box);
    expect(r.board.state.mirror).toBe(false);
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.stop') }));
    await dom.screen.findByRole('button', { name: feed() });
    expect(r.board.state.active).toBe(false);
    expect(getIoModeStatus().state).toBe('off');
  });

  it('LNK-018 a refused entry is a located message and the board stays as it was', async () => {
    hardware();
    const r = rig({ maxSlots: 0 });
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />);
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    const alert = await dom.screen.findByRole('alert');
    expect(alert.textContent).toContain(dom.t('plant.ioMode.refused', { code: 'BAD_REQUEST' }));
    expect(alert.textContent).toContain(dom.t('plant.ioMode.failedStaysBoard'));
    expect(r.board.state.active).toBe(false);
  });

  for (const locale of ['en', 'es'] as const)
    it(`LNK-014 a board that answers late warns about the short pulse of the scene, and the mode goes on (${locale})`, async () => {
      hardware();
      const t = dom.tFor(locale);
      const r = rig({ beforeAnswer: () => new Promise((resolve) => setTimeout(resolve, 40)) });
      dom.patchStore(useIDEStore, {
        projectConfig: { tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 30, priority: 1, programs: ['Cell.st'] }] } as never,
      });
      const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} pulse={60} />, { locale });
      await user.click(dom.screen.getByRole('button', { name: t('command.plant.feedBoard') }));
      await user.click(dom.screen.getByRole('button', { name: t('plant.ioMode.confirm') }));
      const note = await dom.screen.findByRole('note');
      expect(note.textContent).toContain(t('plantIo.warn.pulse.title'));
      // the pulse of the scene, and the scan of the project's own task: 40 ms of answer and 30 ms of scan need more than 60 ms
      expect(getIoModeStatus().pulseWarning).toMatchObject({ sceneMs: 60, scanMs: 30 });
      const frames = r.board.state.frames;
      await dom.waitFor(() => expect(r.board.state.frames).toBeGreaterThan(frames));
      expect([getIoModeStatus().state, r.board.state.active, r.board.state.mirror]).toEqual(['running', true, false]);
      await user.click(dom.screen.getByRole('button', { name: t('plant.ioMode.stop') }));
      await dom.screen.findByRole('button', { name: t('command.plant.feedBoard') });
      expect(dom.screen.queryByRole('note')).toBeNull();
    });

  for (const locale of ['en', 'es'] as const)
    it(`LNK-011 when the board ends the mode, the message says that its program stopped (${locale})`, async () => {
      hardware();
      const t = dom.tFor(locale);
      const r = rig();
      const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />, { locale });
      await user.click(dom.screen.getByRole('button', { name: t('command.plant.feedBoard') }));
      await user.click(dom.screen.getByRole('button', { name: t('plant.ioMode.confirm') }));
      await dom.screen.findByRole('checkbox', { name: t('plant.ioMode.mirror') });
      dom.act(() => {
        r.board.raiseExit('TIMEOUT');
      });
      const alert = dom.screen.getByRole('alert');
      expect(alert.textContent).toContain(t('plant.ioMode.failedStoppedBoard'));
      expect(alert.textContent).not.toContain(t('plant.ioMode.failedStaysBoard'));
      expect(alert.textContent).not.toContain('..');
    });

  it('LNK-009 the mode stops when the board disconnects, when the project changes and when the window closes', async () => {
    for (const how of ['disconnect', 'project change', 'close'] as const) {
      hardware();
      const r = rig();
      const core = makeCore();
      const view = dom.render(<Harness deps={r.deps} core={core} />);
      await view.user.click(dom.screen.getByRole('button', { name: feed() }));
      await view.user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
      await dom.screen.findByRole('checkbox', { name: dom.t('plant.ioMode.mirror') });
      await view.user.click(dom.screen.getByRole('checkbox', { name: dom.t('plant.ioMode.mirror') }));
      expect([how, r.board.state.active, r.board.state.mirror]).toEqual([how, true, true]);
      await dom.act(async () => {
        if (how === 'disconnect') publishCommandState({ connected: false });
        else if (how === 'project change') nextProject();
        else window.dispatchEvent(new Event('beforeunload'));
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      });
      expect([how, r.board.state.active, r.board.state.mirror]).toEqual([how, false, false]);
      view.unmount();
    }
  });

  it('LNK-011 a panel that is built again leaves the mode as it is, also while it starts, and the new one can stop it', async () => {
    for (const when of ['running', 'starting'] as const) {
      hardware();
      const g = gated();
      const core = makeCore();
      const first = dom.render(<Harness deps={g.deps} core={core} />);
      await confirmEntry(first.user);
      if (when === 'running') await dom.act(async () => g.release());
      first.unmount();
      if (when === 'starting') await dom.act(async () => g.release());
      await settle(60);
      const frames = g.board.state.frames;
      const again = dom.render(<Harness deps={g.deps} core={core} />);
      await settle(60);
      expect([when, g.board.state.active, g.board.state.frames > frames, g.board.state.exits]).toEqual([when, true, true, 0]);
      await again.user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.stop') }));
      await dom.screen.findByRole('button', { name: feed() });
      expect([when, g.board.state.active, g.board.state.exits, g.log.enters]).toEqual([when, false, 1, 1]);
      again.unmount();
    }
  });

  for (const locale of ['en', 'es'] as const)
    it(`LNK-011 after Stop, the plant document says what happens to the program of the board, once (${locale})`, async () => {
      hardware();
      resetAnnouncements();
      const t = dom.tFor(locale);
      const r = rig();
      const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />, { locale });
      await user.click(dom.screen.getByRole('button', { name: t('command.plant.feedBoard') }));
      await user.click(dom.screen.getByRole('button', { name: t('plant.ioMode.confirm') }));
      await user.click(await dom.screen.findByRole('button', { name: t('plant.ioMode.stop') }));
      await dom.screen.findByRole('button', { name: t('command.plant.feedBoard') });
      const words = `${t('plantIo.exit.CLOSED')} ${t('plant.ioMode.failedStoppedBoard')}`;
      expect(document.querySelector('[data-plant-io-ending]')?.textContent).toBe(words);
      expect(announcementsSnapshot().polite).toMatchObject({ seq: 1, message: words });
      expect(r.board.state.exits).toBe(1);
    });

  it('LNK-008 a second way to leave does not hide the open question, which still goes away when the mode ends by itself', async () => {
    hardware();
    const r = rig();
    const { user } = dom.render(
      <>
        <ActionConfirmHost />
        <Harness deps={r.deps} core={makeCore()} />
      </>,
    );
    await user.click(dom.screen.getByRole('button', { name: feed() }));
    await user.click(dom.screen.getByRole('button', { name: dom.t('plant.ioMode.confirm') }));
    await dom.screen.findByRole('checkbox', { name: dom.t('plant.ioMode.mirror') });
    const answers: boolean[] = [];
    dom.act(() => void mayLeavePlant().then((yes) => answers.push(yes)));
    await dom.screen.findByRole('alertdialog');
    dom.act(() => void mayLeavePlant().then((yes) => answers.push(yes)));
    await settle(20);
    expect([answers, r.board.state.exits]).toEqual([[false], 0]);
    expect(dom.screen.getByRole('alertdialog')).toBeTruthy();
    dom.act(() => {
      r.board.raiseExit('TIMEOUT');
    });
    await settle(20);
    expect(dom.screen.queryByRole('alertdialog')).toBeNull();
    expect([answers, r.board.state.exits]).toEqual([[false, false], 0]);
  });

  it('FND-002 the feed command stays person-only: the binding refuses it outside hardware mode', () => {
    resetCommandsForTest();
    const unbind = bindCommands({});
    publishCommandState({ mode: 'simulate', connected: true });
    runCommand('online.feedBoardFromPlant');
    expect(getIoModeStatus().confirming).toBe(false);
    unbind();
  });

  it('LNK-009 every ending while the mode is entering leaves the board inactive once the entry is answered', async () => {
    for (const how of ['project change', 'disconnect', 'close'] as const) {
      hardware();
      const g = gated();
      const view = dom.render(<Harness deps={g.deps} core={makeCore()} />);
      await confirmEntry(view.user);
      expect([how, getIoModeStatus().state]).toEqual([how, 'starting']);
      await dom.act(async () => {
        if (how === 'project change') nextProject();
        else if (how === 'disconnect') publishCommandState({ connected: false });
        else window.dispatchEvent(new Event('beforeunload'));
      });
      await dom.act(async () => g.release());
      await settle(80);
      const frames = g.board.state.frames;
      await settle(60);
      expect([how, g.log.enters, g.board.state.active, g.board.state.mirror, g.board.state.frames - frames]).toEqual([
        how,
        1,
        false,
        false,
        0,
      ]);
      expect([how, getIoModeStatus().state]).toEqual([how, 'off']);
      view.unmount();
    }
  });

  it('LNK-008 Stop pressed while the mode starts is honoured: the board exits as soon as the entry is answered', async () => {
    hardware();
    const g = gated();
    const view = dom.render(<Harness deps={g.deps} core={makeCore()} />);
    await confirmEntry(view.user);
    const stop = dom.screen.getByRole('button', { name: dom.t('plant.ioMode.stop') }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    await view.user.click(stop);
    await dom.act(async () => g.release());
    await settle(80);
    expect([g.board.state.active, g.board.state.mirror, getIoModeStatus().state]).toEqual([false, false, 'off']);
    expect(getIoModeStatus().failure).toBeNull();
    await dom.screen.findByRole('button', { name: feed() });
    view.unmount();
  });

  it('PLS-008 the Online menu lists the action once, and that entry opens the dialog and starts nothing', async () => {
    const title = dom.t('command.online.feedBoardFromPlant');
    expect(menuCommands.filter((command) => command.titleKey.includes('feedBoard') && command.category === 'online')).toEqual([
      expect.objectContaining({ id: 'online.feedBoardFromPlant' }),
    ]);
    expect(title).toBe(feed());
    hardware();
    const r = rig();
    dom.render(<Harness deps={r.deps} core={makeCore()} />);
    expect(listedCommands(COMMAND_LIST).filter((command) => command.titleKey.includes('feedBoard'))).toEqual([
      expect.objectContaining({ id: 'online.feedBoardFromPlant' }),
    ]);
    expect(runCommand('online.feedBoardFromPlant', { respectEnabled: true })).toBe('ran');
    await dom.screen.findByRole('alertdialog');
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
    requestFeedBoard(false);
  });

  it('LNK-012 a connected board without the PLANT capability shows the action disabled, with the reason as text', async () => {
    hardware();
    const r = rig({ supported: false });
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} />);
    const button = dom.screen.getByRole('button', { name: feed() }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(document.body.textContent).toContain(dom.t('plant.ioMode.unsupported', { reason: dom.t('plantIo.unsupported.firmware') }));
    await user.click(button);
    expect(dom.screen.queryByRole('alertdialog')).toBeNull();
    expect([getCommandState().plantFeedable, runCommand('online.feedBoardFromPlant', { respectEnabled: true })]).toEqual([
      false,
      'unavailable',
    ]);
    expect(r.log).toEqual({ controllers: 0, enters: 0 });
  });

  it('LNK-007 with no compiled program the action is disabled with the reason as text, and nothing is built', async () => {
    hardware();
    const r = rig();
    const { user } = dom.render(<Harness deps={r.deps} core={makeCore()} io={{ inputs: [], outputs: [] }} />);
    const button = dom.screen.getByRole('button', { name: feed() }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(document.body.textContent).toContain(dom.t('plant.ioMode.noProgram'));
    await user.click(button);
    expect(dom.screen.queryByRole('alertdialog')).toBeNull();
    expect([getCommandState().plantFeedable, r.log]).toEqual([false, { controllers: 0, enters: 0 }]);
  });

  it('PLS-008 the component renders nothing while the action is neither offered nor explained', () => {
    hardware();
    const view = dom.render(<PlantIoMode boardConnected={false} />);
    expect(view.container.innerHTML).toBe('');
  });
});
