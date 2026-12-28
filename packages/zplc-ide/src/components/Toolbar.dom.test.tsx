import { absentFile } from '../test/absentFile';
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { isFocused, setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { compilerMessageText } = await import('../langsvc/compilerMessageText');
const { entriesForLevel } = await import('../store/consoleEntries');
const { translate } = await import('../i18n/translate');
const { globalListMessage } = await import('../project/unlistedSources');
const { Toolbar } = await import('./Toolbar');
const { RunControls } = await import('./ToolbarRunControls');
const { createRef } = await import('react');
const { connectionManager } = await import('../runtime/connectionManager');
const { ActionConfirmHost } = await import('./ActionConfirmHost');
const { useNotifications } = await import('../store/notifications');
const { useExternalConflicts } = await import('../store/externalChangeWatch');
const { useAppSettings } = await import('../store/useAppSettings');
const { AI_COMMAND_PROPOSALS } = await import('../ai/proposals');
const { COMMANDS } = await import('../commands/registry');
const { bindCommands, runCommand } = await import('../commands/bus');
const { useLearnLayout } = await import('../store/useLearnLayout');
const { bindIoModeLink, createFakeIoModeLink } = await import('../store/ioModeStatus');
await import('../plant/core/plantCore'); // registers the shipped parts, as the application does
const { usePlantEdit } = await import('../plant/editSession');
const { usePlantDocument } = await import('../store/usePlantDocument');
const { useConfigEditors } = await import('../store/useConfigEditors');
const { plantTransport } = await import('../runtime/transport');
const { registerPlantTransport } = await import('../store/useTransport');
const { publishVmInfo } = await import('../store/vmInfo');
const { LinkError } = await import('../runtime/link/deviceLink');
const { StopInterruptedError } = await import('../runtime/stopErrors');
const { crc32 } = await import('../runtime/link/frame');
const { twinPrograms } = await import('../test/twinPrograms');
const { shellJson } = await import('../test/firmwareShell');
const { DEVICE_ADMISSION_CODE, DeviceAdmissionError, joinDeviceIo, parseDeviceSystemInfo } = await import('../runtime/deviceHandshake');
type RunProps = Parameters<typeof RunControls>[0];

const debugController = {} as never;

describe('Command bar (IDE-001, UX-011, UX-015) in a DOM', () => {
  it('is a named toolbar with Save, Build, the target and Settings as named controls', () => {
    dom.render(<Toolbar debugController={debugController} />);
    expect(dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') })).toBeTruthy();
    expect(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) })).toBeTruthy();
    expect(dom.screen.getByRole('button', { name: new RegExp(dom.t('studio.flow.target.simulation')) })).toBeTruthy();
    expect(dom.screen.getByRole('button', { name: dom.t('preferences.title') })).toBeTruthy();
  });

  it('Save is disabled without an active file', () => {
    // the store is one object for the whole run: another file may have left a file open
    dom.patchStore(useIDEStore, { activeFileId: null });
    dom.render(<Toolbar debugController={debugController} />);
    expect((dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.save.label')) }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Build opens a menu whose first item takes the focus; Escape closes it', async () => {
    const { user } = dom.render(<Toolbar debugController={debugController} />);
    const trigger = dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(dom.screen.getByRole('menu', { name: dom.t('toolbar.build.label') })).toBeTruthy();
    expect(dom.screen.getAllByRole('menuitem').length).toBeGreaterThan(1);
    await user.keyboard('{Escape}');
    expect(dom.screen.queryByRole('menu', { name: dom.t('toolbar.build.label') })).toBeNull();
    expect(isFocused(trigger)).toBe(true);
  });

  it('SHL-011 the gear opens Preferences, not Project settings (SU-37)', async () => {
    const open = mock(() => undefined);
    const unbind = bindCommands({ 'file.preferences': open });
    const { user } = dom.render(<Toolbar debugController={debugController} />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('preferences.title') }));
    expect(open).toHaveBeenCalledTimes(1);
    unbind();
  });
});

const controls = (over: Record<string, unknown> = {}) => {
  const handlers = {
    onConnect: mock(async () => undefined),
    onUpload: mock(async () => undefined),
    onStart: mock<(keyboard: boolean) => Promise<unknown>>(async () => undefined),
    onPause: mock<(keyboard: boolean) => Promise<unknown>>(async () => undefined),
    onResume: mock<(keyboard: boolean) => Promise<unknown>>(async () => undefined),
    onStep: mock(async () => undefined),
    onStop: mock(async () => undefined),
    onReset: mock(async () => undefined),
  };
  const props = {
    executionMode: 'simulate',
    isConnected: true,
    isConnecting: false,
    isUploading: false,
    controlsBusy: false,
    hasCurrentCompileResult: true,
    isRunning: false,
    isPaused: false,
    isStopped: true,
    connectionButtonRef: createRef<HTMLButtonElement>(),
    executionButtonRef: createRef<HTMLButtonElement>(),
    ...handlers,
    ...over,
  };
  return { props: props as unknown as RunProps, handlers };
};

describe('Run controls (IDE-001) in a DOM', () => {
  it('Run starts a built program by click and by the keyboard, and says it was the keyboard', async () => {
    const { props, handlers } = controls();
    const { user } = dom.render(<RunControls {...props} />);
    const run = dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) });
    await user.click(run);
    expect(handlers.onStart).toHaveBeenLastCalledWith(false);
    run.focus();
    await user.keyboard('{Enter}');
    expect(handlers.onStart).toHaveBeenLastCalledWith(true);
  });

  it('FLW-001 Run is not disabled for want of a build: pressing it builds first', () => {
    const { props } = controls({ hasCurrentCompileResult: false, isConnected: false });
    dom.render(<RunControls {...props} />);
    expect((dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('while running it offers Pause and Stop instead of Run, and Stop asks the handler', async () => {
    const { props, handlers } = controls({ isRunning: true, isIdle: false });
    const { user } = dom.render(<RunControls {...props} />);
    expect(dom.screen.queryByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) })).toBeNull();
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.stop.label')) }));
    expect(handlers.onStop).toHaveBeenCalledTimes(1);
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) }));
    expect(handlers.onPause).toHaveBeenCalledTimes(1);
  });

  it('in hardware mode the connect button is named by the connection state and Deploy appears once connected', async () => {
    const { props, handlers } = controls({ executionMode: 'hardware' });
    const { user } = dom.render(<RunControls {...props} />);
    expect(dom.screen.queryByRole('group', { name: dom.t('toolbar.mode.label') })).toBeNull();
    expect(dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') })).toBeTruthy();
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.deploy.label')) }));
    expect(handlers.onUpload).toHaveBeenCalledTimes(1);
  });
});

/** A debug controller that is connected and running, with every call recorded. */
const liveController = () => {
  const calls: string[] = [];
  const call = (name: string) => async () => {
    calls.push(name);
  };
  const controller = {
    adapter: { connected: true, type: 'wasm' },
    vmState: 'running',
    disconnect: call('disconnect'),
    start: call('start'),
    resume: call('resume'),
    pause: call('pause'),
    step: call('step'),
    stop: call('stop'),
    reset: call('reset'),
  };
  return { controller: controller as never, calls };
};

const withBoard = () =>
  dom.patchStore(useIDEStore, { projectConfig: { name: 'Blinky', target: { board: 'rpi_pico' } } as never, isProjectOpen: true });

const chooseBoard = async (user: ReturnType<typeof dom.render>['user']) => {
  await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('studio.flow.target.simulation')) }));
  await user.click(dom.screen.getByRole('menuitem', { name: 'rpi_pico' }));
};

const button = (key: 'toolbar.pause.label' | 'toolbar.stop.label' | 'toolbar.reset.label') =>
  dom.screen.getByRole('button', { name: new RegExp(dom.t(key)) });

describe('Command bar transport (PLS-003, decision D-26) in a DOM', () => {
  it(
    'PLS-003 Pause, Stop and Reset of the command bar call the active transport, which is the debug controller with no ' + 'plant',
    async () => {
      const { controller, calls } = liveController();
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await user.click(button('toolbar.pause.label'));
      await user.click(button('toolbar.stop.label'));
      await user.click(button('toolbar.reset.label'));
      expect(calls).toEqual(['pause', 'stop', 'reset']);
    },
  );

  it('Reset in the simulation, which asks nothing, says before and after that the retained variables are lost', async () => {
    const { controller } = liveController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    dom.act(() => button('toolbar.reset.label').focus());
    const hint = await dom.screen.findByRole('tooltip');
    expect(hint.textContent).toContain('the simulation erases the retained variables. Stop keeps them.');
    await user.click(button('toolbar.reset.label'));
    expect(useIDEStore.getState().consoleEntries.at(-1)!.message).toBe('Reset: the simulation erased the retained variables.');
  });

  it('PLS-003 with a plant transport registered, the command bar drives the plant session and not the debug controller', async () => {
    const { controller, calls } = liveController();
    const plantCalls: string[] = [];
    const session = {
      state: 'running',
      slowdown: 1,
      onChange: () => () => undefined,
      start: async () => void plantCalls.push('start'),
      pause: () => void plantCalls.push('pause'),
      resume: () => void plantCalls.push('resume'),
      step: async () => void plantCalls.push('step'),
      stop: async () => void plantCalls.push('stop'),
      reset: async () => void plantCalls.push('reset'),
    };
    const unregister = registerPlantTransport(plantTransport(session as never));
    try {
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await user.click(button('toolbar.pause.label'));
      await user.click(button('toolbar.stop.label'));
      await user.click(button('toolbar.reset.label'));
    } finally {
      unregister();
    }
    expect(plantCalls).toEqual(['pause', 'stop', 'reset']);
    expect(calls).toEqual([]);
  });

  it('Stop and Reset on a board ask for confirmation as before', async () => {
    withBoard();
    const { controller, calls } = liveController();
    const { user } = dom.render(
      <>
        <Toolbar debugController={controller} />
        <ActionConfirmHost />
      </>,
    );
    await chooseBoard(user);
    // a program is running: the change of target asks first (FLW-007)
    await user.click(await dom.screen.findByRole('button', { name: dom.t('studio.flow.target.change.action') }));
    await dom.waitFor(() => expect(calls).toContain('disconnect'));
    await user.click(button('toolbar.stop.label'));
    expect(await dom.screen.findByRole('alertdialog')).toBeTruthy();
    expect(calls).not.toContain('stop');
    await user.click(await dom.screen.findByRole('button', { name: dom.t('confirm.stop.action') }));
    await dom.waitFor(() => expect(calls).toContain('stop'));
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Task W6: Run in one action, the target, the implicit simulator session (spec 013 FLW-001 to FLW-010)
// ---------------------------------------------------------------------------------------------------------------------

const BUILD_OK = {
  ok: true,
  summary: { name: 'Blinky', taskCount: 1, codeSize: 4 },
  artifact: { zplcFile: new Uint8Array([1]), bytecode: new Uint8Array([2]), assembly: '; asm', debugMap: { pou: {}, memoryLayout: {} } },
  zplcEvidence: { sha256: 'a'.repeat(64), byteLength: 1 },
};

const UNREAD = {
  code: 'SOURCE_NOT_COMPILED',
  message: globalListMessage('src/globals.gvl', 'src/globals_2.st'),
  path: 'src/globals.gvl',
};

/** A desktop host whose compile answers `response`, and a project that is open, linked and has one file. */
function openProject(response: unknown, options: { modified?: boolean; board?: string } = {}) {
  const compile = mock(async () => response);
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    isElectron: true,
    workspaceTests: { compile, cancel: async () => undefined },
  };
  const session = useIDEStore.getState().projectSession;
  const file = { id: 'main', name: 'main.st', path: 'src/main.st', content: 'x', language: 'ST', isModified: options.modified === true };
  const saved: string[] = [];
  dom.patchStore(useIDEStore, {
    isProjectOpen: true,
    activeFileId: 'main',
    loadedFiles: new Map([['main', file]]) as never,
    workspaceScenarioLink: { workspaceId: 'w1', projectSession: session },
    projectConfig: { name: 'Blinky', target: options.board ? { board: options.board } : undefined } as never,
    projectConfigDirty: false,
    saveAllFiles: (async () => {
      saved.push('files');
      useIDEStore.setState({ loadedFiles: new Map([['main', { ...file, isModified: false }]]) as never });
    }) as never,
    saveProjectConfig: (async () => {
      saved.push('config');
      useIDEStore.setState({ projectConfigDirty: false });
    }) as never,
    debug: { ...useIDEStore.getState().debug, mpeekEnabled: false },
  });
  return { compile, saved };
}

/** What the firmware of a Pico says of itself, by the recorded answers. */
const picoSays = (line: string) => shellJson(line, 'rpi_pico', { state: 'idle', cycles: 0 });
const PICO = await joinDeviceIo(parseDeviceSystemInfo(picoSays('zplc sys info --json')), async () => picoSays('zplc sys io --json'));

/** A debug controller with no session yet: starting the simulator opens one, and every call is recorded. */
function simulatorController(initial: { state: string; session: boolean } = { state: 'disconnected', session: false }) {
  const calls: string[] = [];
  const c: Record<string, unknown> = {
    adapter: initial.session ? { connected: true, type: 'native' } : null,
    vmState: initial.state,
  };
  const record = (name: string, effect?: () => void) => async () => {
    calls.push(name);
    effect?.();
  };
  Object.assign(c, {
    startSimulation: record('startSimulation', () => {
      c.adapter = { connected: true, type: 'native' };
      c.vmState = 'idle';
    }),
    connectHardware: record('connectHardware', () => {
      c.adapter = { connected: true, type: 'serial' };
      c.vmState = 'idle';
    }),
    disconnect: record('disconnect', () => {
      c.adapter = null;
      c.vmState = 'disconnected';
    }),
    loadProgram: record('loadProgram'),
    start: record('start', () => (c.vmState = 'running')),
    resume: record('resume', () => (c.vmState = 'running')),
    pause: record('pause', () => (c.vmState = 'paused')),
    step: record('step'),
    stop: record('stop', () => (c.vmState = 'idle')),
    reset: record('reset'),
    getHardwareSystemInfo: () => null,
  });
  return { controller: c as never, calls };
}

const runButton = () => dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) });
const notices = () => useNotifications.getState().items;

afterEach(() => {
  useNotifications.getState().clear();
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
});

describe('Run in one action (FLW-001, FLW-006) in a DOM', () => {
  it('FLW-001 one press of Run from a modified program ends with the program running in simulation', async () => {
    const { compile, saved } = openProject(BUILD_OK, { modified: true });
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
    expect(saved).toContain('files');
    expect(compile).toHaveBeenCalledTimes(1);
    expect(
      notices()
        .filter((n) => n.status === 'success')
        .map((n) => n.title),
    ).toEqual([dom.t('studio.flow.done.run')]);
    // ST-08 the save is a normal event, said with its way to the preference and with no warning
    const said = notices().find((n) => n.title === dom.t('studio.flow.savedFirst'));
    expect(said).toMatchObject({ status: 'info', recover: { label: dom.t('studio.flow.savedFirst.action') } });
  });

  it('FLW-001 Run by the keyboard leaves the focus on Pause once the sequence ends, not on a disabled button', async () => {
    openProject(BUILD_OK, { modified: true });
    const { controller } = simulatorController();
    // The program is running, and the bar repaints, while the last step of Run is still in flight: Pause shows but is disabled.
    const started = (controller as unknown as { start: () => Promise<void> }).start;
    (controller as unknown as { start: () => Promise<void> }).start = async () => {
      await started();
      useIDEStore.setState({ projectConfig: { name: 'Blinky', target: { board: 'repaint' } } as never });
      await new Promise((resolve) => setTimeout(resolve, 100));
    };
    const focusedWhileDisabled: string[] = [];
    const focus = HTMLButtonElement.prototype.focus;
    HTMLButtonElement.prototype.focus = function (this: HTMLButtonElement, ...args) {
      if (this.disabled) focusedWhileDisabled.push(this.getAttribute('aria-label') ?? '');
      return focus.apply(this, args);
    };
    const { user } = dom.render(<Toolbar debugController={controller} />);
    runButton().focus();
    try {
      await user.keyboard('{Enter}');
      // A browser takes the focus off a button that it disables, which this DOM does not; the bar then moves it to Pause.
      const elsewhere = document.body.appendChild(document.createElement('button'));
      dom.act(() => elsewhere.focus());
      elsewhere.remove();
    } finally {
      await dom.settle();
    }
    const pause = await dom.screen.findByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) });
    await dom.waitFor(() => expect((pause as HTMLButtonElement).disabled).toBe(false));
    await dom.settle();
    // A browser ignores focus() on a disabled button: every focus that reached Pause must have found it enabled.
    HTMLButtonElement.prototype.focus = focus;
    expect(focusedWhileDisabled).toEqual([]);
    expect(document.activeElement).toBe(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) }));
    // The program moved the focus: the hint of Pause stays closed, or it covers the notice of the run.
    expect(dom.screen.queryAllByRole('tooltip').length).toBe(0);
  });

  it('Stop by the keyboard leaves the focus on Run, because Stop leaves the bar', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController({ state: 'running', session: true });
    const { user, rerender } = dom.render(<Toolbar debugController={controller} />);
    dom.act(() => button('toolbar.stop.label').focus());
    await user.keyboard('{Enter}');
    await dom.waitFor(() => expect(calls).toContain('stop'));
    rerender(<Toolbar debugController={{ ...(controller as object) } as never} />);
    await dom.waitFor(() => expect(document.activeElement === runButton()).toBe(true));
    // the program moved the focus, so the hint of Run stays closed
    expect(dom.screen.queryAllByRole('tooltip').length).toBe(0);
  });

  it('Stop by its key from the editor leaves the focus in the editor', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController({ state: 'running', session: true });
    const editor = document.body.appendChild(document.createElement('textarea'));
    const { rerender } = dom.render(<Toolbar debugController={controller} />);
    editor.focus();
    await dom.act(async () => void runCommand('debug.stop'));
    await dom.waitFor(() => expect(calls).toContain('stop'));
    rerender(<Toolbar debugController={{ ...(controller as object) } as never} />);
    await dom.settle();
    expect(runButton()).toBeTruthy();
    expect(document.activeElement === editor).toBe(true);
    editor.remove();
  });

  it('FLW-001 Run by the keyboard leaves the focus where a dialog that opened meanwhile put it, not on Pause', async () => {
    openProject(BUILD_OK, { modified: true });
    const { controller } = simulatorController();
    // A palette opens while Run is still in flight (nightly-quality 47613945745, macOS journey 47): its input takes the focus.
    const paletteInput = document.createElement('input');
    paletteInput.setAttribute('aria-label', 'palette');
    document.body.appendChild(paletteInput);
    const started = (controller as unknown as { start: () => Promise<void> }).start;
    (controller as unknown as { start: () => Promise<void> }).start = async () => {
      await started();
      paletteInput.focus();
    };
    try {
      const { user } = dom.render(<Toolbar debugController={controller} />);
      runButton().focus();
      await user.keyboard('{Enter}');
      const pause = await dom.screen.findByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) });
      await dom.waitFor(() => expect((pause as HTMLButtonElement).disabled).toBe(false));
      await dom.settle();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      expect(document.activeElement).toBe(paletteInput);
    } finally {
      paletteInput.remove();
    }
  });

  it('FLW-001 F5 typed in the editor moves the focus to Pause once the program runs, as before', async () => {
    openProject(BUILD_OK, { modified: true });
    const { controller } = simulatorController();
    const editor = document.createElement('textarea');
    editor.setAttribute('aria-label', 'editor');
    document.body.appendChild(editor);
    try {
      dom.render(<Toolbar debugController={controller} />);
      editor.focus();
      runCommand('debug.run');
      const pause = await dom.screen.findByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) });
      await dom.waitFor(() => expect((pause as HTMLButtonElement).disabled).toBe(false));
      await dom.settle();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      expect(document.activeElement).toBe(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.pause.label')) }));
    } finally {
      editor.remove();
    }
  });

  it('FLW-003 Connect typed in the editor moves the focus to the connection button when nothing else took it', async () => {
    openProject(BUILD_OK, { board: 'rpi_pico' });
    const { controller } = simulatorController();
    const editor = document.createElement('textarea');
    editor.setAttribute('aria-label', 'editor');
    document.body.appendChild(editor);
    try {
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await chooseBoard(user);
      editor.focus();
      runCommand('online.connect');
      const disconnect = await dom.screen.findByRole('button', { name: dom.t('toolbar.disconnect') });
      await dom.waitFor(() => expect((disconnect as HTMLButtonElement).disabled).toBe(false));
      await dom.settle();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      expect(document.activeElement).toBe(dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') }));
    } finally {
      editor.remove();
    }
  });

  it('FLW-001 a build that gives only warnings runs as one that gives none', async () => {
    openProject({ ...BUILD_OK, warnings: [UNREAD, { code: 'OPTION_IGNORED', message: 'm', path: 'zplc.json' }] });
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
    await dom.waitFor(() => expect(notices().map((n) => [n.status, n.title])).toContainEqual(['success', dom.t('studio.flow.done.run')]));
    expect(notices().some((n) => n.status === 'error' || n.status === 'warning')).toBe(false);
    expect(useIDEStore.getState().compilerMessages.map(({ type }) => type)).toEqual(['warning', 'warning']);
  });

  it('FLW-001 a build error stops Run: no simulator is started and the notice says which step stopped', async () => {
    openProject({ ok: false });
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    expect(calls).toEqual([]);
    expect(notices().find((n) => n.status === 'error')?.title).toBe(
      dom.t('studio.flow.stopped', { step: dom.t('studio.flow.step.build') }),
    );
  });

  it('FLW-001 while the sequence is in flight Run waits, and the program is started once', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    let release: () => void = () => undefined;
    const open = (controller as unknown as { startSimulation: () => Promise<void> }).startSimulation;
    (controller as unknown as { startSimulation: () => Promise<void> }).startSimulation = () =>
      new Promise<void>((resolve) => {
        release = () => void open().then(resolve);
      });
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect((runButton() as HTMLButtonElement).disabled).toBe(true));
    release();
    await dom.waitFor(() => expect(calls).toContain('start'));
    expect(calls.filter((call) => call === 'start')).toHaveLength(1);
  });

  it('MSG-005 Run writes one line for each step it did, and the normal level of Output shows them', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    dom.patchStore(useIDEStore, { consoleEntries: [] });
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(calls).toContain('start'));
    await dom.waitFor(() => {
      const shown = entriesForLevel(useIDEStore.getState().consoleEntries, 'normal').map((entry) => entry.message);
      expect(shown).toContain(dom.t('toolbarMsg.buildingSavedWorkspaceLocally'));
      expect(shown.find((message) => message.startsWith('Built the project:'))).toMatch(/, 1 task\)$/);
    });
  });

  it('MSG-004 a build error says what failed, where, and offers to go there (toolbarMsg.buildFailed)', async () => {
    const failure = { code: 'UNKNOWN_IDENTIFIER', message: 'Undeclared variable Speed', path: 'src/main.st', line: 3, column: 2 };
    openProject({ ok: false, evidence: { outcome: 'failed', diagnostics: [failure], artifacts: [] } });
    const go = mock(async () => true);
    dom.patchStore(useIDEStore, { navigateToCompilerDiagnostic: go as never });
    const { user } = dom.render(<Toolbar debugController={debugController} />);
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
    await user.click(dom.screen.getAllByRole('menuitem')[0]!);
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    const notice = notices().find((n) => n.status === 'error')!;
    expect(notice.title).toBe(dom.t('toolbarMsg.buildFailed'));
    // what failed and where: the file, the line and the compiler's own text
    expect(notice.detail).toBe('src/main.st:3: Undeclared variable Speed');
    // what to do next, as a button that opens the place
    expect(notice.recover?.label).toBe(dom.t('toolbarMsg.buildFailed.action'));
    notice.recover?.run();
    expect(go).toHaveBeenCalledWith('src/main.st', 3, 2);
  });

  it.each([
    ['en', 'passes', { ...BUILD_OK, warnings: [UNREAD] }],
    ['es', 'passes', { ...BUILD_OK, warnings: [UNREAD] }],
    [
      'es',
      'fails',
      {
        ok: false,
        evidence: {
          outcome: 'failed',
          diagnostics: [{ code: 'UNKNOWN_IDENTIFIER', message: 'm', path: 'src/main.st', line: 3, column: 2 }],
        },
        warnings: [UNREAD],
      },
    ],
  ] as const)('says in %s, when the build %s, that it does not read a .gvl file and where its text goes', async (locale, ends, answer) => {
    openProject(answer);
    dom.patchStore(useIDEStore, { consoleEntries: [] });
    const { user } = dom.render(<Toolbar debugController={debugController} />, { locale });
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.tFor(locale)('toolbar.build.label')) }));
    await user.click(dom.screen.getAllByRole('menuitem')[0]!);
    await dom.waitFor(() => expect(notices().some((n) => n.status === (ends === 'passes' ? 'success' : 'error'))).toBe(true));
    const { compilerMessages, consoleEntries } = useIDEStore.getState();
    expect(compilerMessages.map(({ type, file, line }) => [type, file, line])).toEqual([
      ...(ends === 'passes' ? [] : [['error', 'src/main.st', 3]]),
      ['warning', 'src/globals.gvl', 1],
    ] as never);
    // Output says that there is a warning; Problems translates the text of the compiler, which is the one kept
    const said = translate(locale, 'compiler.globalListNotRead', { file: 'src/globals.gvl', target: 'src/globals_2.st' });
    expect(
      entriesForLevel(consoleEntries, 'normal')
        .filter(({ type }) => type === 'warning')
        .map(({ message }) => message),
    ).toEqual([translate(locale, 'toolbarMsg.buildWarnings.one', { count: 1 })]);
    expect(compilerMessageText(compilerMessages.at(-1)!.message, locale)).toBe(said);
  });

  it('a build error that has a translation is shown in the language of the interface, and kept as the compiler wrote it', async () => {
    const message = 'the count N of SHL must be an integer and this is a value of type DATE: give an integer';
    const failure = { code: 'UNSUPPORTED_ARGUMENT_TYPE', message, path: 'src/main.st', line: 3, column: 2 };
    openProject({ ok: false, evidence: { outcome: 'failed', diagnostics: [failure], artifacts: [] } });
    const { user } = dom.render(<Toolbar debugController={debugController} />, { locale: 'es' });
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.tFor('es')('toolbar.build.label')) }));
    await user.click(dom.screen.getAllByRole('menuitem')[0]!);
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    expect(notices().find((n) => n.status === 'error')!.detail).toStartWith('src/main.st:3: la cantidad N de SHL debe ser un entero');
    expect(useIDEStore.getState().compilerMessages.map((each) => each.message)).toEqual([message]);
  });

  it('a build error with no translation: the notice says what is wrong in one line and sends to Problems', async () => {
    const message = 'EXIT outside of loop';
    const failure = { code: 'JUMP_OUTSIDE_LOOP', message, path: 'src/main.st', line: 5, column: 11 };
    openProject({ ok: false, evidence: { outcome: 'failed', diagnostics: [failure], artifacts: [] } });
    const { user } = dom.render(<Toolbar debugController={debugController} />, { locale: 'es' });
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.tFor('es')('toolbar.build.label')) }));
    await user.click(dom.screen.getAllByRole('menuitem')[0]!);
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    expect(notices().find((n) => n.status === 'error')!.detail).toBe(`src/main.st:5: ${message}. Vea “Problemas”.`);
  });

  it('FLW-004 no refusal is written to Output alone', async () => {
    withBoard();
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await chooseBoard(user);
    await user.click(runButton());
    expect(notices().some((n) => n.status === 'warning')).toBe(true);
    const output = useIDEStore.getState().consoleEntries.map((entry) => entry.message);
    expect(output).not.toContain(dom.t('toolbarMsg.connectFirst'));
    expect(calls).toEqual([]);
  });

  it('FLW-003 on a board, Run with nothing connected calls no device action and offers Connect', async () => {
    withBoard();
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await chooseBoard(user);
    await user.click(runButton());
    expect(calls).toEqual([]);
    const offer = notices().find((n) => n.status === 'warning');
    expect(offer?.title).toBe(dom.t('studio.flow.offer.connect'));
    expect(offer?.recover?.label).toBe(dom.t('studio.flow.offer.connect.action'));
  });

  it('FLW-004 Deploy with no connection offers Connect, and with no build offers Build, and sends nothing', async () => {
    withBoard();
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await chooseBoard(user);
    const offered = async () => {
      await dom.act(async () => void runCommand('online.deploy'));
      const offer = notices().find((n) => n.status === 'warning');
      return [offer?.title, offer?.recover?.label];
    };
    expect(await offered()).toEqual([dom.t('studio.flow.offer.connect'), dom.t('studio.flow.offer.connect.action')]);
    await dom.act(async () => void runCommand('online.connect'));
    await dom.waitFor(() => expect(calls).toEqual(['connectHardware']));
    await dom.settle();
    expect(await offered()).toEqual([dom.t('studio.flow.offer.build'), dom.t('studio.flow.offer.build.action')]);
    expect(calls).toEqual(['connectHardware']);
  });

  it('FLW-003 on a board, Run never deploys: a current build that is not on the board offers Deploy', async () => {
    openProject(BUILD_OK, { board: 'rpi_pico' });
    const { controller, calls } = simulatorController({ state: 'idle', session: true });
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await chooseBoard(user);
    await user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.connect') }));
    await dom.waitFor(() => expect(calls).toContain('connectHardware'));
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
    await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t('toolbarMsg.buildSucceeded'))).toBe(true));
    await user.click(runButton());
    expect(calls).not.toContain('start');
    expect(calls).not.toContain('loadProgram');
    expect(notices().find((n) => n.status === 'warning')?.recover?.label).toBe(dom.t('studio.flow.offer.deploy.action'));
  });

  describe('FLW-003 Run after a new connection asks the board which program it holds', () => {
    const artifact: Uint8Array = BUILD_OK.artifact.zplcFile;
    type Held = { loaded: boolean; size: number; crc32: number } | null;
    const buildOf = (file: Uint8Array) => ({
      ...BUILD_OK,
      artifact: { ...BUILD_OK.artifact, zplcFile: file },
      zplcEvidence: { ...BUILD_OK.zplcEvidence, byteLength: file.length },
    });
    const builtOnBoard = async (held: Held | (() => Held | Promise<Held>), state = 'idle', file = artifact) => {
      const { compile } = openProject(buildOf(file), { board: 'rpi_pico' });
      const { controller, calls } = simulatorController({ state: 'idle', session: true });
      const board = controller as unknown as Record<string, unknown>;
      const newAdapter = () => ({ connected: true, type: 'serial', heldProgram: async () => (typeof held === 'function' ? held() : held) });
      board.connectHardware = async () => {
        calls.push('connectHardware');
        board.adapter = newAdapter();
        board.vmState = state;
      };
      board.getHardwareSystemInfo = () => PICO;
      const bar = () => (
        <>
          <Toolbar debugController={controller} />
          <ActionConfirmHost />
        </>
      );
      const { user, rerender } = dom.render(bar());
      /** A connection that the bar did not make, as the Terminal can. */
      const connectElsewhere = () => {
        board.adapter = newAdapter();
        rerender(bar());
      };
      const build = async () => {
        const before = compile.mock.calls.length;
        await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
        await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
        await dom.waitFor(() => expect(compile.mock.calls.length).toBe(before + 1));
        await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t('toolbarMsg.buildSucceeded'))).toBe(true));
        await dom.settle();
      };
      /** The project changed, and this is what its build gives now. */
      const buildAgain = async (next: Uint8Array) => {
        compile.mockImplementation(async () => buildOf(next));
        await build();
      };
      await chooseBoard(user);
      await build();
      await user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.connect') }));
      await dom.waitFor(() => expect(calls).toContain('connectHardware'));
      await dom.settle();
      return { user, calls, board, connectElsewhere, buildAgain };
    };
    const offered = () => notices().find((n) => n.status === 'warning');
    const deploy = async (user: Awaited<ReturnType<typeof builtOnBoard>>['user']) => {
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.deploy.label')) }));
      const dialog = await dom.screen.findByRole('alertdialog');
      await user.click(dom.within(dialog).getAllByRole('button').at(-1)!);
      await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t('notices.deploy.done'))).toBe(true));
    };

    const twins = twinPrograms()[0]!;
    const isOnBoard = (file: Uint8Array) => ({ loaded: true, size: file.length, crc32: crc32(file) });

    it('N5 asks when the Terminal closes, and with the Terminal open on the framed link', async () => {
      const { useBoardProgram, boardMapHeld } = await import('../store/boardProgram');
      let open = true;
      let asked = 0;
      Object.defineProperty(connectionManager, 'passthroughMode', { get: () => open, configurable: true });
      Object.defineProperty(connectionManager, 'linkInfo', {
        get: () => ({ firmware: null, router: null }),
        configurable: true,
      });
      try {
        const { board } = await builtOnBoard(() => ((asked += 1), isOnBoard(twins.current)), 'running', twins.current);
        await dom.act(() => Bun.sleep(250));
        expect(asked).toBe(0); // the text link cannot be asked inside the Terminal
        open = false;
        await dom.act(() => Bun.sleep(500));
        expect(asked).toBeGreaterThan(0);
        const state = useBoardProgram.getState();
        expect(boardMapHeld(state, board.adapter as never, state.build!.debugMap)).toBe(true);
      } finally {
        delete (connectionManager as unknown as Record<string, unknown>).passthroughMode;
        delete (connectionManager as unknown as Record<string, unknown>).linkInfo;
      }
    });

    it('N5 asks with the Terminal open on the framed link', async () => {
      const { useBoardProgram, boardMapHeld } = await import('../store/boardProgram');
      let asked = 0;
      Object.defineProperty(connectionManager, 'passthroughMode', { get: () => true, configurable: true });
      Object.defineProperty(connectionManager, 'linkInfo', {
        get: () => ({ firmware: { protocol: { kind: 'framed', version: 5, capabilities: 0 } }, router: null }),
        configurable: true,
      });
      try {
        const { board } = await builtOnBoard(() => ((asked += 1), isOnBoard(twins.current)), 'running', twins.current);
        await dom.act(() => Bun.sleep(300));
        expect(asked).toBeGreaterThan(0);
        const state = useBoardProgram.getState();
        expect(boardMapHeld(state, board.adapter as never, state.build!.debugMap)).toBe(true);
      } finally {
        delete (connectionManager as unknown as Record<string, unknown>).passthroughMode;
        delete (connectionManager as unknown as Record<string, unknown>).linkInfo;
      }
    });

    it('N5 asks again after a lost answer until the board says which program it holds', async () => {
      const { useBoardProgram, boardMapHeld } = await import('../store/boardProgram');
      let asked = 0;
      const { board } = await builtOnBoard(
        () => {
          asked += 1;
          if (asked === 1) throw new Error('No answer to message 1 within 1200 ms');
          return isOnBoard(twins.current);
        },
        'running',
        twins.current,
      );
      await dom.act(() => Bun.sleep(600));
      expect(asked).toBeGreaterThan(1);
      const state = useBoardProgram.getState();
      expect(boardMapHeld(state, board.adapter as never, state.build!.debugMap)).toBe(true);
    });

    it('starts it when it is the current build, with no deploy, and the rail says that it is deployed', async () => {
      const { user, calls } = await builtOnBoard(isOnBoard(twins.current), 'idle', twins.current);
      await dom.waitFor(() => expect(dom.screen.getByText(dom.t('studio.status.state.deployedStopped'))).toBeTruthy());
      await user.click(runButton());
      await dom.waitFor(() => expect(calls).toContain('start'));
      expect(calls).not.toContain('loadProgram');
      expect(offered()).toBeUndefined();
    });

    it('resumes it when the board stands paused with the current build', async () => {
      const { user, calls } = await builtOnBoard(isOnBoard(twins.current), 'paused', twins.current);
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.resume.label')) }));
      await dom.waitFor(() => expect(calls).toContain('resume'));
      expect(offered()).toBeUndefined();
    });

    it('starts nothing when the project was built again and the board holds the program of before, of the same size', async () => {
      const { user, calls } = await builtOnBoard(isOnBoard(twins.onBoard), 'idle', twins.current);
      expect(dom.screen.getByText(dom.t('studio.status.state.deployNeeded'))).toBeTruthy();
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.other')));
      expect(calls).not.toContain('start');
    });

    it('starts nothing when the board said that it is the current build before, and does not say it now', async () => {
      let answer: Held = isOnBoard(twins.current);
      const { user, calls } = await builtOnBoard(() => answer, 'idle', twins.current);
      await dom.waitFor(() => expect(dom.screen.getByText(dom.t('studio.status.state.deployedStopped'))).toBeTruthy());
      answer = null;
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('start');
      expect(dom.screen.getByText(dom.t('studio.status.state.deployNeeded'))).toBeTruthy();
    });

    it('starts what it deployed in this connection to a firmware that does not say which program it holds', async () => {
      const { user, calls } = await builtOnBoard(null, 'idle', twins.current);
      await deploy(user);
      await user.click(runButton());
      await dom.waitFor(() => expect(calls.slice(-2)).toEqual(['loadProgram', 'start']));
    });

    it('COM-029 starts nothing after a deploy that failed, also after a good one, and says that the result is not known', async () => {
      const { user, calls, board } = await builtOnBoard(null, 'idle', twins.current);
      let fails = false;
      board.loadProgram = async () => {
        if (fails) throw new DeviceAdmissionError(DEVICE_ADMISSION_CODE.RESULT_UNKNOWN);
      };
      await deploy(user); // the bar takes the function above when it draws itself again
      fails = true;
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.deploy.label')) }));
      await user.click(
        dom
          .within(await dom.screen.findByRole('alertdialog'))
          .getAllByRole('button')
          .at(-1)!,
      );
      await dom.waitFor(() => expect(notices().some((n) => n.detail === dom.t('deploy.unconfirmed'))).toBe(true));
      expect(dom.screen.getByText(dom.t('studio.status.state.deployNeeded'))).toBeTruthy();
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('start');
    });

    it('does not start it in another connection to that firmware, whoever made the connection', async () => {
      const { user, calls, connectElsewhere } = await builtOnBoard(null, 'idle', twins.current);
      await deploy(user);
      connectElsewhere();
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('start');
    });

    it('starts nothing after another build, also when the last one was deployed and the firmware does not say what it holds', async () => {
      const { user, calls, buildAgain } = await builtOnBoard(null, 'idle', twins.onBoard);
      await deploy(user);
      await buildAgain(twins.current);
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('start');
    });

    it('starts nothing when the project is built while the board is asked', async () => {
      let answer: (held: Held) => void = () => undefined;
      let waits = false;
      const { user, calls, buildAgain } = await builtOnBoard(
        () => (waits ? new Promise<Held>((resolve) => (answer = resolve)) : isOnBoard(twins.onBoard)),
        'idle',
        twins.onBoard,
      );
      waits = true;
      await user.click(runButton());
      const told = answer;
      await buildAgain(twins.current);
      await dom.act(async () => told(isOnBoard(twins.onBoard))); // it was the current build when Run asked
      await dom.settle();
      expect(calls).not.toContain('start');
    });

    it('does not count its own deploy any more once the board said that it holds another program', async () => {
      let answer: Held = null;
      const { user, calls } = await builtOnBoard(() => answer, 'idle', twins.current);
      await deploy(user);
      answer = isOnBoard(twins.onBoard);
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.other')));
      answer = null;
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('start');
    });

    it.each(['idle', 'paused'])('Step steps the current build, and nothing else (%s)', async (state) => {
      const step = () => dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.step.label')) });
      let answer: Held = isOnBoard(twins.onBoard);
      const { user, calls } = await builtOnBoard(() => answer, state, twins.current);
      await user.click(step());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.other')));
      expect(calls).not.toContain('step');
      answer = isOnBoard(twins.current);
      await user.click(step());
      await dom.waitFor(() => expect(calls).toContain('step'));
    });

    it.each([
      ['idle', 'toolbar.run.label', 'run', 'start'],
      ['paused', 'toolbar.resume.label', 'resume', 'resume'],
      ['idle', 'toolbar.step.label', 'step', 'step'],
      ['paused', 'toolbar.step.label', 'step', 'step'],
    ] as const)(
      'a board that does not answer the question stops the command, and that is said (%s, %s)',
      async (state, label, name, call) => {
        let silent = false;
        const { user, calls } = await builtOnBoard(
          () => {
            if (silent) throw new Error('The board did not answer.');
            return isOnBoard(twins.current);
          },
          state,
          twins.current,
        );
        silent = true;
        await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t(label)) }));
        await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t(`refusal.title.${name}`))).toBe(true));
        expect(calls).not.toContain(call);
      },
    );

    it('a disconnection while the board is asked leaves no offer behind', async () => {
      let answer: (held: Held) => void = () => undefined;
      let waits = false;
      const { user, calls } = await builtOnBoard(
        () => (waits ? new Promise<Held>((resolve) => (answer = resolve)) : isOnBoard(twins.onBoard)),
        'idle',
        twins.current,
      );
      waits = true;
      await user.click(runButton());
      const told = answer;
      await user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') }));
      await dom.waitFor(() => expect(calls.at(-1)).toBe('disconnect'));
      await dom.settle();
      await dom.act(async () => told(isOnBoard(twins.onBoard)));
      await dom.settle();
      expect(offered()).toBeUndefined();
      expect(calls).not.toContain('start');
    });

    it('MSG-007 a pause of a program that is not the current build says that a deploy is needed', async () => {
      await builtOnBoard(isOnBoard(twins.onBoard), 'paused', twins.current);
      expect(dom.screen.getByText(dom.t('studio.status.state.pausedDeploy'))).toBeTruthy();
    });

    it('MSG-007 a board that runs another program than the current build, and says it, reads that a deploy is needed', async () => {
      let answer: Held = isOnBoard(twins.onBoard);
      const { buildAgain, connectElsewhere } = await builtOnBoard(() => answer, 'running', twins.onBoard);
      const reads = (key: 'running' | 'runningDeploy') => dom.screen.getByText(dom.t(`studio.status.state.${key}`));
      expect(reads('running')).toBeTruthy();
      await buildAgain(twins.current);
      expect(reads('runningDeploy')).toBeTruthy();
      answer = null;
      connectElsewhere();
      await dom.settle();
      expect(reads('running')).toBeTruthy(); // this board does not say it, and ZPLC does not guess
    });

    it('the rail says "deployed" only of the connection and the build it was said of, and not while a deploy goes on', async () => {
      let answer: Held = isOnBoard(twins.current);
      const { user, board, buildAgain, connectElsewhere } = await builtOnBoard(() => answer, 'idle', twins.current);
      const reads = (key: 'deployedStopped' | 'deployNeeded') =>
        dom.waitFor(() => expect(dom.screen.getByText(dom.t(`studio.status.state.${key}`))).toBeTruthy());
      await reads('deployedStopped');
      answer = null;
      connectElsewhere();
      await reads('deployNeeded');
      answer = isOnBoard(twins.current);
      connectElsewhere();
      await reads('deployedStopped');
      answer = null;
      await buildAgain(twins.onBoard);
      await reads('deployNeeded');

      answer = isOnBoard(twins.onBoard);
      let done: (() => void) | undefined;
      board.loadProgram = () => new Promise<void>((resolve) => (done = resolve));
      connectElsewhere();
      await reads('deployedStopped');
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.deploy.label')) }));
      await user.click(
        dom
          .within(await dom.screen.findByRole('alertdialog'))
          .getAllByRole('button')
          .at(-1)!,
      );
      await dom.waitFor(() => expect(done).toBeDefined());
      await reads('deployNeeded');
      await dom.act(async () => done!());
      await reads('deployedStopped');
    });

    it('an error of the question that comes after a disconnection is not shown', async () => {
      let fail: (error: Error) => void = () => undefined;
      let waits = false;
      const { user, calls } = await builtOnBoard(
        () => (waits ? new Promise<Held>((_resolve, reject) => (fail = reject)) : isOnBoard(twins.onBoard)),
        'idle',
        twins.current,
      );
      waits = true;
      await user.click(runButton());
      const failed = fail;
      await user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') }));
      await dom.waitFor(() => expect(calls.at(-1)).toBe('disconnect'));
      await dom.settle();
      await dom.act(async () => failed(new Error('Connection closed')));
      await dom.settle();
      expect(notices().some((n) => n.title === dom.t('refusal.title.run'))).toBe(false);
    });

    // `artifact` does not start with the identity of its program: its size and its CRC-32 are those of another one too
    const sameSizeAndCrc = { loaded: true, size: artifact.length, crc32: crc32(artifact) };

    it('does not resume a paused program that only has the size and the CRC-32 of the current build', async () => {
      const { user, calls } = await builtOnBoard(sameSizeAndCrc, 'paused');
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.resume.label')) }));
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t('studio.flow.offer.deploy.untold')));
      expect(calls).not.toContain('resume');
    });

    it('does not say that a build is deployed because the board has a program of its size and CRC-32', async () => {
      await builtOnBoard(sameSizeAndCrc);
      expect(dom.screen.getByText(dom.t('studio.status.state.deployNeeded'))).toBeTruthy();
    });

    it.each([
      ['a program of the size and the CRC-32 of the current build', sameSizeAndCrc, 'studio.flow.offer.deploy.untold'],
      ['another program', { loaded: true, size: artifact.length, crc32: 1 }, 'studio.flow.offer.deploy.other'],
      ['no program', { loaded: false, size: 0, crc32: 0 }, 'studio.flow.offer.deploy.none'],
      ['a program that the firmware does not name', null, 'studio.flow.offer.deploy.untold'],
    ] as const)('starts nothing when it holds %s: it says so and offers Deploy', async (_what, held, title) => {
      const { user, calls } = await builtOnBoard(held);
      await user.click(runButton());
      await dom.waitFor(() => expect(offered()?.title).toBe(dom.t(title)));
      expect(offered()?.recover?.label).toBe(dom.t('studio.flow.offer.deploy.action'));
      expect(calls).not.toContain('start');
    });
  });

  describe('FLW-004 the offer of a deploy goes when what it says is not true any more', () => {
    const twins = twinPrograms()[0]!;
    const NONE = { loaded: false, size: 0, crc32: 0 };
    /** A board that holds nothing, or does not say what it holds, and the offer that Run made of it. */
    const offeredOnBoard = async (held: typeof NONE | null) => {
      const say = { held: held as { loaded: boolean; size: number; crc32: number } | null };
      const artifact = { ...BUILD_OK.artifact, zplcFile: twins.current };
      const zplcEvidence = { ...BUILD_OK.zplcEvidence, byteLength: twins.current.length };
      const { compile } = openProject({ ...BUILD_OK, artifact, zplcEvidence }, { board: 'rpi_pico' });
      const { controller, calls } = simulatorController({ state: 'idle', session: true });
      const board = controller as unknown as Record<string, unknown>;
      const connection = () => ({ connected: true, type: 'serial', heldProgram: async () => say.held });
      board.connectHardware = async () => {
        board.adapter = connection();
        board.vmState = 'idle';
      };
      board.getHardwareSystemInfo = () => PICO;
      const bar = () => (
        <>
          <Toolbar debugController={controller} />
          <ActionConfirmHost />
        </>
      );
      const { user, rerender } = dom.render(bar());
      const draw = async (change: Record<string, unknown>) => {
        Object.assign(board, change);
        rerender(bar());
        await dom.settle();
      };
      const button = (key: Parameters<typeof dom.t>[0]) => dom.screen.getByRole('button', { name: new RegExp(dom.t(key)) });
      const build = async () => {
        const before = compile.mock.calls.length;
        await user.click(button('toolbar.build.label'));
        await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
        await dom.waitFor(() => expect(compile.mock.calls.length).toBe(before + 1));
        await dom.settle();
      };
      await chooseBoard(user);
      await build();
      await user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.connect') }));
      await dom.settle();
      await user.click(runButton());
      const title = dom.t(held ? 'studio.flow.offer.deploy.none' : 'studio.flow.offer.deploy.untold');
      const shown = () => notices().some((n) => n.title === title);
      await dom.waitFor(() => expect(shown()).toBe(true));
      return { user, calls, say, shown, draw, build, button, connection };
    };
    const dialog = () => dom.screen.findByRole('alertdialog');

    for (const held of [NONE, null]) {
      const what = held ? 'a board with no program' : 'a board that does not say it';
      it(`${what}: a good deploy, and not one that was cancelled`, async () => {
        const { user, shown, button } = await offeredOnBoard(held);
        await user.click(button('toolbar.deploy.label'));
        await user.click(dom.within(await dialog()).getByRole('button', { name: dom.t('common.cancel') }));
        await dom.settle();
        expect(shown()).toBe(true);
        await user.click(button('toolbar.deploy.label'));
        await user.click(
          dom
            .within(await dialog())
            .getAllByRole('button')
            .at(-1)!,
        );
        await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t('notices.deploy.done'))).toBe(true));
        await dom.settle();
        expect(shown()).toBe(false);
      });

      it(`${what}: a program that runs, whoever started it, and the breakpoints notice stays`, async () => {
        const { shown, draw } = await offeredOnBoard(held);
        const other = dom.t('refusal.title.breakpoints');
        await draw({ vmState: 'running' });
        expect(shown()).toBe(false);
        await draw({ vmState: 'idle' });
        useNotifications.getState().report({ kind: 'run', status: 'warning', title: other, details: 'output' });
        await draw({ vmState: 'running' });
        expect(notices().some((n) => n.title === other)).toBe(true);
      });

      it(`${what}: another connection, a disconnection, another build and another project`, async () => {
        const { user, shown, draw, build, connection } = await offeredOnBoard(held);
        const again = async () => {
          await user.click(runButton());
          await dom.waitFor(() => expect(shown()).toBe(true));
        };
        await draw({ adapter: connection() });
        expect(shown()).toBe(false);
        await again();
        await build();
        expect(shown()).toBe(false);
        await again();
        await draw({ adapter: null, vmState: 'disconnected' });
        expect(shown()).toBe(false);
        await draw({ adapter: connection(), vmState: 'idle' });
        await again();
        await dom.act(async () => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 } as never));
        await dom.settle();
        expect(shown()).toBe(false);
      });
    }

    it('MSG-007 the rail goes on saying "deploy needed" while the dialog asks, and the dialog shows the program of the board', async () => {
      const { user, say, draw, button, connection } = await offeredOnBoard(NONE);
      say.held = { loaded: true, size: twins.onBoard.length, crc32: 0x1a2b };
      await draw({ adapter: connection(), vmState: 'running' });
      const needed = () => dom.screen.queryByText(dom.t('studio.status.state.runningDeploy')) !== null;
      expect(needed()).toBe(true);
      await user.click(button('toolbar.deploy.label'));
      const { textContent } = await dialog();
      expect(textContent).toContain(dom.t('deploy.value.held', { size: twins.onBoard.length, crc: '00001a2b' }));
      expect(needed()).toBe(true);
      await user.click(dom.within(await dialog()).getByRole('button', { name: dom.t('common.cancel') }));
      await dom.settle();
      expect(needed()).toBe(true);
    });
  });

  it('FLW-006 Build with the preference on Always saves first and does not refuse', async () => {
    const { compile, saved } = openProject(BUILD_OK, { modified: true });
    const { user } = dom.render(<Toolbar debugController={simulatorController().controller} />);
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    expect(saved).toContain('files');
  });

  it('FLW-006 Build with the preference on Ask asks, and Cancel saves and builds nothing', async () => {
    const before = useAppSettings.getState().settings.saveBeforeRun;
    useAppSettings.getState().update({ saveBeforeRun: 'ask' });
    try {
      const { compile, saved } = openProject(BUILD_OK, { modified: true });
      const { user } = dom.render(
        <>
          <Toolbar debugController={simulatorController().controller} />
          <ActionConfirmHost />
        </>,
      );
      await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
      await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
      await user.click(await dom.screen.findByRole('button', { name: dom.t('common.cancel') }));
      await dom.settle();
      expect(saved).toEqual([]);
      expect(compile).not.toHaveBeenCalled();
    } finally {
      useAppSettings.getState().update({ saveBeforeRun: before });
    }
  });
});

describe('Leaving a board (R4-10, R4-11) in a DOM', () => {
  const running = 'studio.flow.leaveBoard.running';
  const forces = 'studio.flow.leaveBoard.forces';
  const forced = () =>
    dom.patchStore(useIDEStore, {
      debug: {
        ...useIDEStore.getState().debug,
        mode: 'hardware',
        forcedValues: new Map([['Start', { path: 'Start', address: 0 } as never]]),
      },
    });
  /** The command bar with the board as its target and a session with it, as after Connect. */
  const onBoard = async (vmState: string) => {
    const { controller, calls } = simulatorController();
    withBoard();
    const view = (made = controller) => (
      <>
        <Toolbar debugController={made} />
        <ActionConfirmHost />
      </>
    );
    const { user, rerender } = dom.render(view());
    await chooseBoard(user);
    Object.assign(controller, { adapter: { connected: true, type: 'serial' }, vmState });
    rerender(view({ ...(controller as object) } as never));
    return { user, calls };
  };
  const toSimulation = async (user: ReturnType<typeof dom.render>['user']) => {
    await user.click(dom.screen.getByRole('button', { name: /rpi_pico/ }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('studio.flow.target.simulation')) }));
  };
  const disconnectButton = () => dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') });

  it('R4-10 a change of target says that the program on the board goes on, and never that it stops', async () => {
    const { user, calls } = await onBoard('running');
    await toSimulation(user);
    const dialog = await dom.screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(dom.t('studio.flow.target.change.title'));
    expect(dialog.textContent).toContain(dom.t(running));
    expect(dialog.textContent).not.toContain(dom.t('studio.flow.target.change.description'));
    expect(dialog.textContent).not.toContain(dom.t(forces));
    expect(calls).toEqual([]);
    await user.click(dom.screen.getByRole('button', { name: dom.t('studio.flow.target.change.action') }));
    // the same as before: the session closes and nothing is sent to stop the program
    await dom.waitFor(() => expect(calls).toEqual(['disconnect']));
  });

  it('R4-11 Disconnect says that the forces are released, before it does it; Cancel leaves the board as it is', async () => {
    forced();
    const { user, calls } = await onBoard('running');
    await user.click(disconnectButton());
    const dialog = await dom.screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(dom.t(running));
    expect(dialog.textContent).toContain(dom.t(forces));
    await user.click(dom.screen.getByRole('button', { name: dom.t('common.cancel') }));
    expect(calls).toEqual([]);
    await user.click(disconnectButton());
    const confirm = [...(await dom.screen.findByRole('alertdialog')).querySelectorAll('button')].find(
      (entry) => entry.textContent === dom.t('studio.flow.leaveBoard.disconnect.action'),
    )!;
    await user.click(confirm);
    await dom.waitFor(() => expect(calls).toEqual(['disconnect']));
  });

  it('R4-11 a stopped board with a force asks before the target changes, and a stopped one with none does not ask', async () => {
    forced();
    const held = await onBoard('idle');
    await toSimulation(held.user);
    expect((await dom.screen.findByRole('alertdialog')).textContent).toContain(dom.t(forces));
    await held.user.click(dom.screen.getByRole('button', { name: dom.t('common.cancel') }));
    dom.patchStore(useIDEStore, { debug: { ...useIDEStore.getState().debug, forcedValues: new Map() } });
    await held.user.click(disconnectButton());
    await dom.waitFor(() => expect(held.calls).toEqual(['disconnect']));
  });
});

describe('A command that the board or the simulation refuses (WE-06, WE-07) in a DOM', () => {
  it('WE-07 a Stop that the board refused leaves a notice, in words, and not only a line of Output', async () => {
    const { controller } = liveController();
    Object.assign(controller, { adapter: { connected: true, type: 'serial' } });
    withBoard();
    const { user } = dom.render(
      <>
        <Toolbar debugController={controller} />
        <ActionConfirmHost />
      </>,
    );
    await chooseBoard(user);
    await user.click(await dom.screen.findByRole('button', { name: dom.t('studio.flow.target.change.action') }));
    await dom.waitFor(() => expect(dom.screen.getByRole('button', { name: /rpi_pico/ })).toBeTruthy());
    Object.assign(controller, {
      stop: async () => {
        throw new LinkError('STOP was refused: BUSY', 16, 'BUSY');
      },
    });
    await user.click(button('toolbar.stop.label'));
    await user.click(await dom.screen.findByRole('button', { name: dom.t('confirm.stop.action') }));
    await dom.waitFor(() =>
      expect(notices().at(-1)).toMatchObject({
        kind: 'run',
        status: 'error',
        title: dom.t('refusal.title.stop'),
        detail: dom.t('refusal.board.busy'),
      }),
    );
    expect(useIDEStore.getState().consoleEntries.at(-1)?.message).toBe(
      dom.t('toolbarMsg.stopFailed', { value: dom.t('refusal.board.busy') }),
    );
  });

  it(
    'a second Stop leaves no notice of the first, and a confirmed Stop takes away the earlier failure, but another failure ' + 'stays',
    async () => {
      const { controller } = liveController();
      withBoard();
      const { user } = dom.render(<Toolbar debugController={controller} />);
      const toolbarStop = () => dom.within(dom.screen.getByRole('toolbar')).getByRole('button', { name: /Stop/ });
      Object.assign(controller, {
        stop: async () => {
          throw new LinkError('STOP was refused: BUSY', 16, 'BUSY');
        },
      });
      await user.click(toolbarStop());
      await dom.waitFor(() => expect(notices().find((notice) => notice.title === dom.t('refusal.title.stop'))).toBeTruthy());

      Object.assign(controller, { stop: async () => undefined });
      await user.click(toolbarStop());
      await dom.waitFor(() => expect(notices().find((notice) => notice.title === dom.t('refusal.title.stop'))).toBeUndefined());

      Object.assign(controller, {
        stop: async () => {
          throw new StopInterruptedError();
        },
      });
      const before = useIDEStore.getState().consoleEntries.length;
      await user.click(toolbarStop());
      await dom.settle();
      expect(notices().find((notice) => notice.title === dom.t('refusal.title.stop'))).toBeUndefined();
      expect(useIDEStore.getState().consoleEntries.slice(before)).toEqual([]);

      Object.assign(controller, {
        stop: async () => {
          throw new LinkError('STOP was refused: BUSY', 16, 'BUSY');
        },
      });
      await user.click(toolbarStop());
      await dom.waitFor(() => expect(notices().find((notice) => notice.title === dom.t('refusal.title.stop'))).toBeTruthy());
    },
  );

  it('WE-06 Run that the simulation refuses says why, with no name of a channel', async () => {
    openProject(BUILD_OK);
    const { controller } = simulatorController();
    Object.assign(controller, {
      loadProgram: async () => {
        throw new Error(
          "Error invoking remote method 'native-simulation:request': Error: The native runtime could not load or store the program " +
            '(PROGRAM_LOAD_FAILED).',
        );
      },
    });
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(notices().at(-1)?.detail).toBe(dom.t('refusal.simulation.PROGRAM_LOAD_FAILED')));
    expect(
      useIDEStore
        .getState()
        .consoleEntries.map(({ message }) => message)
        .join('\n'),
    ).not.toContain('native-simulation:request');
  });
});

describe('A program that stopped with a fault (R4-08) in a DOM', () => {
  afterEach(() => publishVmInfo(null));
  const fault = { pc: 0, sp: 0, halted: false, cycles: 9, error: 3, fault: 'vm_fault' };
  const railText = () => dom.screen.getByRole('region', { name: dom.t('status.label') }).textContent;

  it('on a board the notice names Reset, which is the way out there, and no button of it acts on the board', () => {
    withBoard();
    publishVmInfo(fault);
    const { controller, calls } = simulatorController({ state: 'error', session: true });
    (controller as unknown as { adapter: { type: string } }).adapter.type = 'serial';
    dom.render(<Toolbar debugController={controller} />);
    const [notice] = notices();
    expect(notice).toMatchObject({ status: 'error', title: dom.t('fault.notice.title') });
    expect(notice!.detail).toBe(dom.t('fault.notice.board', { fault: 'division by zero', reset: 'Reset runtime' }));
    expect(notice!.detail).toContain('Reset');
    expect(notice!.recover).toBeUndefined();
    expect(calls).toEqual([]);
  });

  it('on a board the state comes before the cause: the notice waits, and never says that there is none before it is known', async () => {
    withBoard();
    publishVmInfo({ pc: 0, sp: 0, halted: false, cycles: 8, error: 0 }); // the last status, of the program that still ran
    const { controller } = simulatorController({ state: 'error', session: true });
    (controller as unknown as { adapter: { type: string } }).adapter.type = 'serial';
    dom.render(<Toolbar debugController={controller} />);
    await dom.act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(notices()).toEqual([]);
    dom.act(() => publishVmInfo(fault));
    expect(notices().map(({ detail }) => detail)).toEqual([
      dom.t('fault.notice.board', { fault: 'division by zero', reset: 'Reset runtime' }),
    ]);
  });

  it('a board that does not answer gets its notice after a limit, and the cause completes it when it comes', async () => {
    withBoard();
    publishVmInfo(null);
    const { controller } = simulatorController({ state: 'error', session: true });
    (controller as unknown as { adapter: { type: string } }).adapter.type = 'serial';
    dom.render(<Toolbar debugController={controller} />);
    await dom.waitFor(() => expect(notices()).toHaveLength(1), { timeout: 5_000 });
    expect(notices()[0]!.detail).toContain(dom.t('fault.cause.noAnswer'));
    expect(notices()[0]!.detail).not.toContain(dom.t('fault.cause.unknown'));
    dom.act(() => publishVmInfo(fault));
    expect(notices()).toHaveLength(1);
    expect(notices()[0]!.detail).toContain('division by zero');
  }, 10_000);

  it('with the Terminal open ZPLC does not ask the board, and the notice says that and how to know the cause', async () => {
    withBoard();
    publishVmInfo(null);
    connectionManager.enablePassthrough();
    try {
      const { controller } = simulatorController({ state: 'error', session: true });
      (controller as unknown as { adapter: { type: string } }).adapter.type = 'serial';
      dom.render(<Toolbar debugController={controller} />);
      await dom.waitFor(() => expect(notices()).toHaveLength(1), { timeout: 5_000 });
      expect(notices()[0]!.detail).toContain(dom.t('fault.cause.terminal'));
    } finally {
      connectionManager.disablePassthrough();
    }
  }, 10_000);

  it('with a plant the rail says the cause too, and Step can start the program again', () => {
    dom.patchStore(useIDEStore, { isProjectOpen: true });
    publishVmInfo(fault);
    const session = { state: 'faulted', slowdown: 1, onChange: () => () => undefined };
    const unregister = registerPlantTransport(plantTransport(session as never));
    try {
      dom.render(<Toolbar debugController={simulatorController({ state: 'error', session: true }).controller} />);
      expect(railText()).toContain('Fault: division by zero');
    } finally {
      unregister();
    }
    expect(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.step.label')) })).toBeTruthy();
  });
});

describe('Run with a plant document open (PLS-003, FLW-014) in a DOM', () => {
  const fakeSession = (calls: string[], name: string) => ({
    state: 'stopped',
    slowdown: 1,
    onChange: () => () => undefined,
    start: async () => void calls.push(`${name}:start`),
    resume: () => undefined,
    pause: () => undefined,
    step: async () => undefined,
    stop: async () => undefined,
    reset: async () => undefined,
  });

  it('PLS-003 Run starts the simulator first and waits for the panel to bind, and re-bind, its plant transport', async () => {
    const { usePlantDocument } = await import('../store/usePlantDocument');
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    const plantCalls: string[] = [];
    const unregisters: Array<() => void> = [];
    // the panel binds when the program is loaded, and binds again when the I/O map of the new program arrives
    const load = (controller as unknown as { loadProgram: () => Promise<void> }).loadProgram;
    (controller as unknown as { loadProgram: () => Promise<void> }).loadProgram = async () => {
      await load();
      setTimeout(() => unregisters.push(registerPlantTransport(plantTransport(fakeSession(plantCalls, 'first') as never))), 20);
      setTimeout(() => unregisters.push(registerPlantTransport(plantTransport(fakeSession(plantCalls, 'second') as never))), 80);
    };
    usePlantDocument.getState().show();
    try {
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await user.click(runButton());
      await dom.waitFor(() => expect(plantCalls).toEqual(['second:start']));
      expect(calls).toEqual(['startSimulation', 'loadProgram']);
    } finally {
      usePlantDocument.getState().close();
      unregisters.forEach((off) => off());
    }
  });
});

describe('The command bar follows the active transport (PLS-003, PLS-013, FLW-001) in a DOM', () => {
  /** A plant session whose state follows its calls, as a lock-step session does while the debug controller stays paused. */
  const lockStepSession = (state: string) => {
    const listeners = new Set<(event: unknown) => void>();
    const session = {
      state,
      slowdown: 1,
      onChange: (listener: (event: unknown) => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      move: (next: string) => {
        session.state = next;
        listeners.forEach((listener) => listener({ kind: 'state', state: next }));
      },
      start: async () => session.move('running'),
      resume: () => session.move('running'),
      pause: () => session.move('paused'),
      step: async () => undefined,
      stop: async () => session.move('stopped'),
      reset: async () => undefined,
    };
    return session;
  };
  const named = (key: 'toolbar.pause.label' | 'toolbar.resume.label' | 'toolbar.stop.label') =>
    dom.screen.queryByRole('button', { name: new RegExp(dom.t(key)) });
  // the build of these tests is not current, so the rail words a running session as "Running an older build"
  const rail = () => dom.screen.queryByText(/^Running/);

  it('PLS-003 running plant with the debug controller left paused: the bar shows Pause and Stop, not Resume, and the rail agrees', () => {
    const { controller } = liveController();
    (controller as unknown as { vmState: string }).vmState = 'paused';
    openProject(BUILD_OK);
    const session = lockStepSession('running');
    const unregister = registerPlantTransport(plantTransport(session as never));
    try {
      dom.render(<Toolbar debugController={controller} />);
      expect(named('toolbar.pause.label')).toBeTruthy();
      expect(named('toolbar.resume.label')).toBeNull();
      expect(named('toolbar.stop.label')).toBeTruthy();
      expect(rail()).toBeTruthy();
    } finally {
      unregister();
    }
  });

  it('PLS-003 Pause on the bar pauses the plant transport, and the bar then shows Resume, which resumes it (FLW-001)', async () => {
    const { controller, calls } = liveController();
    (controller as unknown as { vmState: string }).vmState = 'paused';
    const session = lockStepSession('running');
    const unregister = registerPlantTransport(plantTransport(session as never));
    try {
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await user.click(button('toolbar.pause.label'));
      await dom.waitFor(() => expect(named('toolbar.resume.label')).toBeTruthy());
      expect(named('toolbar.pause.label')).toBeNull();
      expect(session.state).toBe('paused');
      await user.click(named('toolbar.resume.label')!);
      await dom.waitFor(() => expect(named('toolbar.pause.label')).toBeTruthy());
      expect(session.state).toBe('running');
      expect(calls).toEqual([]);
    } finally {
      unregister();
    }
  });

  it('PLS-003 a held plant shows Resume, and a plant that binds or unbinds after the first paint repaints the bar', () => {
    const { controller } = liveController();
    (controller as unknown as { vmState: string }).vmState = 'running';
    dom.render(<Toolbar debugController={controller} />);
    expect(named('toolbar.pause.label')).toBeTruthy();
    const session = lockStepSession('held');
    let unregister = () => {};
    dom.act(() => {
      unregister = registerPlantTransport(plantTransport(session as never));
    });
    expect(named('toolbar.resume.label')).toBeTruthy();
    expect(named('toolbar.pause.label')).toBeNull();
    dom.act(() => unregister());
    expect(named('toolbar.pause.label')).toBeTruthy();
  });
});

describe('An offer acts on the current state (FLW-003, LNK-009) in a DOM', () => {
  const chooseSimulation = async (user: ReturnType<typeof dom.render>['user']) => {
    await user.click(dom.screen.getByRole('button', { name: /rpi_pico/ }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('studio.flow.target.simulation')) }));
  };
  const offerHandler = () => notices().find((n) => n.status === 'warning')!.recover!.run;

  it(
    'FLW-003 a stale Connect offer, used after the target went back to Simulation, connects nothing and Run never reaches a ' + 'board',
    async () => {
      openProject(BUILD_OK, { board: 'rpi_pico' });
      const { controller, calls } = simulatorController();
      const { user } = dom.render(<Toolbar debugController={controller} />);
      await chooseBoard(user);
      await user.click(runButton());
      const stale = offerHandler();
      await chooseSimulation(user);
      stale();
      await dom.settle();
      expect(calls).not.toContain('connectHardware');
      expect(notices().filter((n) => n.status === 'warning')).toEqual([]);
      await user.click(runButton());
      await dom.waitFor(() => expect(calls).toContain('start'));
      expect(calls).not.toContain('connectHardware');
    },
  );

  it('FLW-003 a stale Deploy offer, used after the target went back to Simulation, does nothing', async () => {
    openProject(BUILD_OK, { board: 'rpi_pico' });
    const { controller, calls } = simulatorController({ state: 'idle', session: true });
    (controller as unknown as { disconnect: () => Promise<void> }).disconnect = async () => undefined;
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await chooseBoard(user);
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
    await dom.waitFor(() => expect(notices().some((n) => n.title === dom.t('toolbarMsg.buildSucceeded'))).toBe(true));
    await user.click(runButton());
    const stale = offerHandler();
    await chooseSimulation(user);
    stale();
    await dom.settle();
    expect(calls).toEqual([]);
  });

  it('LNK-009 Run on the Simulation target refuses when the session it finds is a board, and loads and starts nothing', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController({ state: 'idle', session: true });
    (controller as unknown as { adapter: unknown }).adapter = { connected: true, type: 'serial' };
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    expect(calls).toEqual([]);
  });

  it('FLW-001 a sequence started before the project closed does not act on what comes next', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    let release: () => void = () => undefined;
    const open = (controller as unknown as { startSimulation: () => Promise<void> }).startSimulation;
    (controller as unknown as { startSimulation: () => Promise<void> }).startSimulation = () =>
      new Promise<void>((resolve) => {
        release = () => void open().then(resolve);
      });
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect((runButton() as HTMLButtonElement).disabled).toBe(true));
    useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    release();
    await dom.waitFor(() => expect(notices().some((n) => n.status === 'error')).toBe(true));
    expect(calls).not.toContain('loadProgram');
    expect(calls).not.toContain('start');
  });
});

describe('The simulation belongs to the project that started it (JRN-008) in a DOM', () => {
  /** A simulator whose program runs: like the native runtime, it refuses a program load until it is stopped. */
  function runningSimulator() {
    const simulator = simulatorController({ state: 'running', session: true });
    const c = simulator.controller as unknown as { vmState: string; loadProgram: () => Promise<void> };
    const load = c.loadProgram;
    c.loadProgram = async () => {
      if (c.vmState !== 'idle') throw new Error('INVALID_STATE');
      await load();
    };
    return simulator;
  }
  const stopButton = () => dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.stop.label')) });

  it('JRN-008 opening another project stops the running simulation as Stop does, and Run then runs the new project', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = runningSimulator();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    expect(stopButton()).toBeTruthy();
    useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    openProject(BUILD_OK);
    await dom.waitFor(() => expect(calls).toEqual(['stop']));
    await user.click(await dom.screen.findByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) }));
    await dom.waitFor(() => expect(calls).toEqual(['stop', 'loadProgram', 'start']));
    expect(notices().filter((n) => n.status === 'error')).toEqual([]);
  });

  it('JRN-008 Stop still stops, and Run in the same project after Stop still runs', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = runningSimulator();
    const { user, rerender } = dom.render(<Toolbar debugController={controller} />);
    await user.click(stopButton());
    await dom.waitFor(() => expect(calls).toEqual(['stop']));
    rerender(<Toolbar debugController={controller} />); // the controller hook repaints the bar when the program stops
    await user.click(await dom.screen.findByRole('button', { name: new RegExp(dom.t('toolbar.run.label')) }));
    await dom.waitFor(() => expect(calls).toEqual(['stop', 'loadProgram', 'start']));
  });

  /** A board that runs: the session of the shared debug controller is a serial one, whatever the bar's target says. */
  const runningBoard = () => {
    const board = simulatorController({ state: 'running', session: true });
    (board.controller as unknown as { adapter: unknown }).adapter = { connected: true, type: 'serial' };
    return board;
  };

  it('JRN-008 a project change leaves a running board alone: no call reaches its adapter', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = runningBoard();
    dom.render(<Toolbar debugController={controller} />);
    useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    await dom.settle();
    expect(calls).toEqual([]);
  });

  it('JRN-008 a bar mounted again (target Simulation by default) leaves a connected board alone on a project change', async () => {
    openProject(BUILD_OK);
    const { controller, calls } = runningBoard();
    const first = dom.render(<Toolbar debugController={controller} />);
    first.unmount();
    dom.render(<Toolbar debugController={controller} />);
    useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    await dom.settle();
    expect(calls).toEqual([]);
  });
});

describe('Run while Build is building (JRN-008) in a DOM', () => {
  /**
   * The desktop host as it is: the project folder is linked afresh for each build, and the main process admits one workspace
   * operation at a time, so a registration while a compile runs is refused. The compile answers `response` when released.
   */
  async function desktopProject(response: unknown) {
    const { compile } = openProject(response);
    let release: () => void = () => undefined;
    let busy = false;
    compile.mockImplementation(async () => {
      busy = true;
      await new Promise<void>((resolve) => (release = resolve));
      busy = false;
      return response;
    });
    const api = (window as unknown as { electronAPI: { workspaceTests: Record<string, unknown> } }).electronAPI;
    api.workspaceTests.registerProjectRoot = async () => {
      if (busy) throw new Error('Workspace operation failed');
      return { workspaceId: 'w1' };
    };
    const { chooseProjectFolder } = await import('../ipc/projectFilesHandles');
    const directoryHandle = await chooseProjectFolder({
      chooseFolder: async () => ({ ok: true, value: { rootId: 'root-1', name: 'blinky' } }),
    } as never);
    dom.patchStore(useIDEStore, { directoryHandle } as never);
    return { compile, release: () => release() };
  }
  const startBuild = async (user: { click: (element: Element) => Promise<void> }) => {
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.build.label')) }));
    await user.click(dom.screen.getByRole('menuitem', { name: new RegExp(dom.t('toolbar.compile.label')) }));
  };

  it('JRN-008 Run during a build waits for that build and then runs, with no second build', async () => {
    const { compile, release } = await desktopProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await startBuild(user);
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    await user.click(runButton());
    await dom.settle();
    release();
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
    expect(compile).toHaveBeenCalledTimes(1);
    expect(notices().filter((n) => n.status === 'error')).toEqual([]);
  });

  it('JRN-008 Run during a build that fails shows the error of that build', async () => {
    const failure = { code: 'UNKNOWN_IDENTIFIER', message: 'Undeclared variable Speed', path: 'src/main.st', line: 3, column: 2 };
    const { compile, release } = await desktopProject({
      ok: false,
      evidence: { outcome: 'failed', diagnostics: [failure], artifacts: [] },
    });
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await startBuild(user);
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    await user.click(runButton());
    await dom.settle();
    release();
    await dom.waitFor(() => expect(notices().some((n) => n.kind === 'run' && n.status === 'error')).toBe(true));
    expect(notices().find((n) => n.kind === 'run' && n.status === 'error')?.detail).toBe('src/main.st:3: Undeclared variable Speed');
    expect(JSON.stringify(notices())).not.toContain(dom.t('toolbarMsg.savedWorkspaceCouldNot'));
    expect(compile).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });

  it('JRN-008 Run after an edit made while a build runs waits for that build, then builds the edited program', async () => {
    const { compile, release } = await desktopProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await startBuild(user);
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    useIDEStore.setState({ compilerRunId: useIDEStore.getState().compilerRunId + 1 }); // an edit: that build is out of date
    await user.click(runButton());
    await dom.settle();
    expect(compile).toHaveBeenCalledTimes(1);
    release();
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(2));
    release();
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
    expect(notices().filter((n) => n.kind === 'run' && n.status === 'error')).toEqual([]);
  });

  it('JRN-008 Build pressed during the build of Run waits for it, with no second build', async () => {
    const { compile, release } = await desktopProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await user.click(runButton());
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    runCommand('build.compile');
    await dom.settle();
    release();
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
    expect(compile).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(notices())).not.toContain(dom.t('toolbarMsg.savedWorkspaceCouldNot'));
  });

  it('JRN-008 Build alone, and Run with no build in progress, still build once each', async () => {
    const { compile, release } = await desktopProject(BUILD_OK);
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await startBuild(user);
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(1));
    release();
    await dom.waitFor(() => expect(notices().some((n) => n.kind === 'build' && n.status === 'success')).toBe(true));
    useIDEStore.setState({ compilerRunId: useIDEStore.getState().compilerRunId + 1 }); // an edit: the build is out of date
    await user.click(runButton());
    await dom.waitFor(() => expect(compile).toHaveBeenCalledTimes(2));
    release();
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
  });
});

describe('Build and the other operations of the project in a DOM', () => {
  /** The project in the desktop host, with an operation of the project that runs until `end`. */
  async function whileAnotherRuns(refusal?: string) {
    const { compile } = openProject(BUILD_OK);
    if (refusal !== undefined) compile.mockImplementation(async () => Promise.reject(new Error(refusal)));
    const api = (window as unknown as { electronAPI: { workspaceTests: Record<string, unknown> } }).electronAPI;
    api.workspaceTests.registerProjectRoot = async () => ({ workspaceId: 'w1' });
    const { chooseProjectFolder } = await import('../ipc/projectFilesHandles');
    const directoryHandle = await chooseProjectFolder({
      chooseFolder: async () => ({ ok: true, value: { rootId: 'root-1', name: 'blinky' } }),
    } as never);
    dom.patchStore(useIDEStore, { directoryHandle } as never);
    const { controller, calls } = simulatorController();
    const { user } = dom.render(<Toolbar debugController={controller} />);
    await dom.settle(); // the bar links the project as it opens
    const { takeTurn } = await import('../ipc/workspaceTurn');
    const other = Promise.withResolvers<void>();
    void takeTurn(api.workspaceTests, 'run', () => other.promise);
    return { compile, calls, user, end: () => other.resolve() };
  }
  const running = () => notices().find((item) => item.status === 'running');

  it('Build says at once that it waits, then that it builds, and builds', async () => {
    const { compile, end } = await whileAnotherRuns();
    runCommand('build.compile');
    await dom.waitFor(() => expect(running()).toMatchObject({ kind: 'build', title: dom.t('u2Tests.waiting') }));
    expect(compile).not.toHaveBeenCalled();
    end();
    await dom.waitFor(() => expect(notices().some((item) => item.kind === 'build' && item.status === 'success')).toBe(true));
    expect(compile).toHaveBeenCalledTimes(1);
  });

  it('a Build that waits is cancelled at once and never builds', async () => {
    const { compile, end } = await whileAnotherRuns();
    runCommand('build.compile');
    await dom.waitFor(() => expect(running()?.title).toBe(dom.t('u2Tests.waiting')));
    running()!.cancel!();
    await dom.waitFor(() => expect(notices().find((item) => item.kind === 'build')?.status).toBe('cancelled'));
    end();
    await dom.settle();
    expect(compile).not.toHaveBeenCalled();
  });

  it('Run says in its notice that its build waits', async () => {
    const { calls, end } = await whileAnotherRuns();
    runCommand('debug.run');
    await dom.waitFor(() => expect(running()).toMatchObject({ kind: 'run', title: dom.t('u2Tests.waiting') }));
    end();
    await dom.waitFor(() => expect(calls).toEqual(['startSimulation', 'loadProgram', 'start']));
  });

  it('a Build with no answer says the cause and what to do, in its notice and in Problems', async () => {
    const { end } = await whileAnotherRuns('Workspace operation failed (timeout)');
    end();
    runCommand('build.compile');
    const words = dom.t('u2Tests.unavailable.timeout');
    await dom.waitFor(() => expect(notices().find((item) => item.kind === 'build')).toMatchObject({ status: 'error', detail: words }));
    expect(useIDEStore.getState().compilerMessages.map((message) => message.message)).toEqual([words]);
    expect(useIDEStore.getState().consoleEntries.some((entry) => entry.message.includes('(timeout)'))).toBe(true);
  });
});

describe('Save all (FLW-005) in a DOM', () => {
  it('FLW-005 Save all is offered when any document is modified, and saves the configuration too', async () => {
    const { saved } = openProject(BUILD_OK);
    const second = { id: 'other', name: 'other.st', path: 'src/other.st', content: 'y', language: 'ST', isModified: true };
    useIDEStore.setState({
      loadedFiles: new Map([...useIDEStore.getState().loadedFiles, ['other', second]]) as never,
      projectConfigDirty: true,
    });
    const { user } = dom.render(<Toolbar debugController={simulatorController().controller} />);
    await user.click(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.save.label')) }));
    await user.click(dom.screen.getByRole('menuitem', { name: dom.t('studio.flow.saveAll.label') }));
    await dom.waitFor(() => expect(saved).toEqual(['files', 'config']));
  });

  it('FLW-005 with only the active file modified, Save stays one plain button', () => {
    openProject(BUILD_OK, { modified: true });
    dom.render(<Toolbar debugController={simulatorController().controller} />);
    const save = dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.save.label')) });
    expect(save.getAttribute('aria-haspopup')).toBeNull();
  });
});

describe('Save of the plant document (FLW-005) in a DOM', () => {
  const written: string[] = [];
  const edit = () => {
    written.length = 0;
    const handle = {
      getDirectoryHandle: async () => ({
        getFileHandle: async (name: string) => ({
          getFile: absentFile,
          createWritable: async () => ({ write: async () => void written.push(name), close: async () => {} }),
        }),
      }),
    } as unknown as FileSystemDirectoryHandle;
    const saveFile = mock(async () => true);
    openProject(BUILD_OK);
    dom.patchStore(useIDEStore, { directoryHandle: handle, saveFile: saveFile as never });
    usePlantEdit.getState().begin({ scene: { schemaVersion: 1, name: 'Empty floor', parts: [], cameras: [] }, map: null }, 'empty');
    usePlantEdit.getState().editor!.place('belt-x', 'belt', [4, 0, 4]);
    return saveFile;
  };
  afterEach(() => {
    usePlantEdit.getState().end();
    usePlantEdit.setState({ unsaved: {} });
    usePlantDocument.setState({ open: false, active: false });
  });
  const save = () => dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.save.label')) });

  it('FLW-005 Save saves the edited scene when the plant document is active', async () => {
    const saveFile = edit();
    usePlantDocument.setState({ open: true, active: true });
    const { user } = dom.render(<Toolbar debugController={simulatorController().controller} />);
    await user.click(save());
    await dom.waitFor(() => expect(written).toEqual(['Empty floor.scene.json']));
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('FLW-005 Save of the plant document does not say saved when no project folder is open', async () => {
    const saveFile = edit();
    dom.patchStore(useIDEStore, { directoryHandle: null } as never);
    usePlantDocument.setState({ open: true, active: true });
    useNotifications.getState().clear();
    const { user } = dom.render(<Toolbar debugController={simulatorController().controller} />);
    await user.click(save());
    await dom.waitFor(() => expect(useNotifications.getState().items.some((item) => item.kind === 'save')).toBe(true));
    expect(
      useNotifications
        .getState()
        .items.filter((item) => item.kind === 'save')
        .map((item) => item.status),
    ).toEqual(['error']);
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('FLW-005 Save of a program is unchanged: with a program active the scene is left alone', async () => {
    const saveFile = edit();
    usePlantDocument.setState({ open: true, active: false });
    // the program is the active document: no configuration editor is selected (another file may have left one)
    useConfigEditors.setState({ active: null });
    const { user } = dom.render(<Toolbar debugController={simulatorController().controller} />);
    await user.click(save());
    await dom.waitFor(() => expect(saveFile).toHaveBeenCalledWith('main'));
    expect(written).toEqual([]);
  });
});

describe('The target and the simulator session (FLW-007, FLW-008, FLW-010) in a DOM', () => {
  it('FLW-007 the target is shown once in the bar, and choosing the board while a program runs asks first', async () => {
    withBoard();
    const { controller, calls } = liveController();
    const { user } = dom.render(
      <>
        <Toolbar debugController={controller} />
        <ActionConfirmHost />
      </>,
    );
    const bar = dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') });
    const shown = [...bar.querySelectorAll('button')].filter((b) => (b.textContent ?? '').includes(dom.t('studio.flow.target.simulation')));
    expect(shown).toHaveLength(1);
    await chooseBoard(user);
    expect(await dom.screen.findByRole('alertdialog')).toBeTruthy();
    expect(calls).not.toContain('disconnect');
    await user.click(await dom.screen.findByRole('button', { name: dom.t('common.cancel') }));
    await dom.settle();
    expect(calls).not.toContain('disconnect');
  });

  it('FLW-008 with a simulation target the bar never says connect or disconnected', async () => {
    openProject(BUILD_OK);
    for (const state of ['disconnected', 'idle', 'running', 'paused']) {
      const { controller } = simulatorController({ state, session: state !== 'disconnected' });
      const view = dom.render(<Toolbar debugController={controller} />);
      const bar = dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') });
      const words = [...bar.querySelectorAll('button')]
        .map((b) => `${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`)
        .join(' | ');
      expect(words).not.toMatch(/connect|conectar|desconectar/i);
      view.unmount();
    }
  });

  it('FLW-010 live values are on when a simulation starts and off when a board connects', async () => {
    openProject(BUILD_OK, { board: 'rpi_pico' });
    const sim = simulatorController();
    const first = dom.render(<Toolbar debugController={sim.controller} />);
    await first.user.click(runButton());
    await dom.waitFor(() => expect(sim.calls).toContain('start'));
    expect(useIDEStore.getState().debug.mpeekEnabled).toBe(true);
    first.unmount();

    const board = simulatorController();
    const second = dom.render(<Toolbar debugController={board.controller} />);
    await chooseBoard(second.user);
    await second.user.click(dom.screen.getByRole('button', { name: dom.t('toolbar.connect') }));
    await dom.waitFor(() => expect(board.calls).toContain('connectHardware'));
    expect(useIDEStore.getState().debug.mpeekEnabled).toBe(false);
  });
});

describe('The budget of the bar (FLW-009) in a DOM', () => {
  /** The controls left and right of the project name, as the interface-budget script counts them (a `hidden` control is not shown). */
  const counts = () => {
    const bar = dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') });
    const name = bar.querySelector('[data-project-name]')!;
    const shown = [...bar.querySelectorAll('button')].filter((b) => !b.className.split(/\s+/).includes('hidden'));
    const left = shown.filter((b) => name.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING).length;
    return { left, right: shown.length - left };
  };

  it('FLW-009 the bar holds at most seven controls left of the project name in simulation when stopped, running and paused', () => {
    openProject(BUILD_OK, { modified: true });
    for (const state of ['disconnected', 'idle', 'running', 'paused']) {
      const view = dom.render(<Toolbar debugController={simulatorController({ state, session: state !== 'disconnected' }).controller} />);
      expect(counts().left).toBeLessThanOrEqual(7);
      expect(counts().right).toBeLessThanOrEqual(3);
      view.unmount();
    }
  });

  it('FLW-009 with a board the bar holds at most nine on the left and three on the right, in every state', async () => {
    openProject(BUILD_OK, { modified: true, board: 'rpi_pico' });
    for (const state of ['idle', 'running', 'paused']) {
      const { controller } = simulatorController({ state, session: true });
      // the board session outlives the change of target here, so that the board's own controls are counted
      (controller as unknown as { disconnect: () => Promise<void> }).disconnect = async () => undefined;
      const view = dom.render(
        <>
          <Toolbar debugController={controller} />
          <ActionConfirmHost />
        </>,
      );
      await chooseBoard(view.user);
      const confirm = dom.screen.queryByRole('button', { name: dom.t('studio.flow.target.change.action') });
      if (confirm) await view.user.click(confirm);
      await dom.settle();
      expect(dom.screen.getByRole('button', { name: dom.t('toolbar.disconnect') })).toBeTruthy();
      expect(dom.screen.getByRole('button', { name: new RegExp(dom.t('toolbar.deploy.label')) })).toBeTruthy();
      expect(counts().left).toBeLessThanOrEqual(9);
      expect(counts().right).toBeLessThanOrEqual(3);
      view.unmount();
    }
  });

  it('FLW-009 the theme, Generate ST and Live values are not in the bar', () => {
    openProject(BUILD_OK);
    dom.render(<Toolbar debugController={simulatorController({ state: 'running', session: true }).controller} />);
    const bar = dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') });
    const names = [...bar.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? '');
    for (const key of ['toolbar.theme.label', 'toolbar.toSt.label', 'toolbar.live.enable'] as const) {
      expect(names).not.toContain(dom.t(key));
    }
  });
});

describe('What AI and MCP can start (LNK-009, constitution rule 9)', () => {
  it('LNK-009 the commands an AI proposal can run are none of Run, Step, Connect, Deploy or the simulator session', () => {
    const reachable = Object.values(AI_COMMAND_PROPOSALS) as string[];
    expect(reachable.sort()).toEqual(['build.compile', 'build.generateSt', 'online.simulation']);
    const physical = COMMANDS.filter((command) => 'physical' in command && command.physical).map((command) => command.id as string);
    for (const id of reachable) expect(physical).not.toContain(id);
    for (const id of ['debug.run', 'debug.step', 'online.connect', 'online.deploy', 'online.restartSimulator', 'debug.rebuildAndRestart'])
      expect(reachable).not.toContain(id);
  });
});

describe('Command bar on a reading page (GDE-006)', () => {
  const RUN_CONTROLS = '[data-command^="debug."], [data-command="online.connect"], [data-command="online.deploy"]';
  const statusRail = () => dom.screen.queryByRole('region', { name: dom.t('status.label') });
  afterEach(() => useLearnLayout.setState({ reading: false }));
  const projectOpen = () => dom.patchStore(useIDEStore, { isProjectOpen: true } as never);

  it('GDE-006 while a reading page is shown no run control of the command bar and no status rail are present', () => {
    projectOpen();
    useLearnLayout.setState({ reading: true });
    const { container } = dom.render(<Toolbar debugController={debugController} />);
    expect(container.querySelectorAll(RUN_CONTROLS).length).toBe(0);
    expect(statusRail()).toBeNull();
    expect(dom.screen.getByRole('toolbar', { name: dom.t('toolbar.label') })).toBeTruthy();
  });

  it('LNK-008 while a board is fed, a reading page keeps the status rail with the mark and the stop, and no run control', () => {
    projectOpen();
    useLearnLayout.setState({ reading: true });
    const unbind = bindIoModeLink({ ...createFakeIoModeLink(), state: 'running', mirroring: true });
    try {
      const { container } = dom.render(<Toolbar debugController={debugController} />);
      expect(container.querySelectorAll(RUN_CONTROLS).length).toBe(0);
      const rail = dom.within(statusRail()!);
      for (const text of ['status.ioMode.label', 'status.ioMode.mirroring'] as const) expect(rail.getByText(dom.t(text))).toBeTruthy();
      expect(rail.getByRole('button', { name: dom.t('plant.ioMode.stop') })).toBeTruthy();
    } finally {
      dom.act(() => unbind());
    }
  });

  it('GDE-006 with the flag down the command bar renders as before: the run controls and the status rail are there', () => {
    projectOpen();
    useLearnLayout.setState({ reading: false });
    const { container } = dom.render(<Toolbar debugController={debugController} />);
    expect(container.querySelectorAll(RUN_CONTROLS).length).toBeGreaterThan(0);
    expect(statusRail()).not.toBeNull();
  });

  it('ST-09 both kinds of notice stand in the status rail, and stay on screen over a reading page, which has no rail', () => {
    projectOpen();
    dom.patchStore(useNotifications, {
      items: [{ id: 'a', kind: 'build', status: 'error', title: 'Build failed', details: 'problems', startedAt: 0, finishedAt: 1 }],
    } as never);
    dom.patchStore(useExternalConflicts, { notices: [{ path: 'src/Main.st', name: 'Main.st', kind: 'file' }] } as never);
    const { container } = dom.render(<Toolbar debugController={debugController} />);
    const NOTICES = '[data-notification], [data-external-notice]';
    expect(statusRail()!.querySelectorAll(NOTICES).length).toBe(2);
    dom.act(() => useLearnLayout.setState({ reading: true }));
    expect(statusRail()).toBeNull();
    expect(container.querySelectorAll(NOTICES).length).toBe(2);
  });
});
