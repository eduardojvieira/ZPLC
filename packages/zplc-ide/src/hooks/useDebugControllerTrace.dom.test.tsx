// ST-06: the trace is of the program that runs, over the real zplc_runtime. An edit that is not built yet does not stop it.
import { afterAll, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { Console } = await import('../components/Console');
const { useDebugController } = await import('./useDebugController');

const host = window as unknown as { electronAPI?: Record<string, unknown> };
const before = host.electronAPI;
afterAll(() => {
  host.electronAPI = before;
});

const SOURCE = 'PROGRAM Main\nVAR_OUTPUT Lamp AT %Q0.0 : BOOL; END_VAR\nLamp := TRUE;\nEND_PROGRAM';

itNative(
  'the trace of a running program goes on after an edit that is not built, and ends with the project',
  async () => {
    const persistRoot = await mkdtemp(join(tmpdir(), 'zplc-trace-edit-'));
    const supervisor = new NativeSimulationSupervisor({
      clientName: 'zplc-trace-edit-test',
      clientVersion: '0',
      environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: persistRoot },
    });
    host.electronAPI = {
      ...before,
      nativeSimulation: {
        startSession: () => supervisor.startSession(),
        stopSession: () => supervisor.stopSession(),
        request: (request: never) => supervisor.request(request),
        onEvent: (callback: never) => supervisor.onEvent(callback),
      },
    };
    const file = { id: 'file:src/main.st', name: 'main.st', path: 'src/main.st', content: SOURCE, language: 'ST', isModified: false };
    dom.patchStore(useIDEStore, {
      isProjectOpen: true,
      loadedFiles: new Map([[file.id, file]]),
      activeFileId: file.id,
      activeConsoleTab: 'trace',
      isConsoleCollapsed: false,
    } as never);
    let controller!: ReturnType<typeof useDebugController>;
    function Workbench() {
      controller = useDebugController();
      return <Console debugController={controller} />;
    }
    const samples = () => useIDEStore.getState().debug.nativeTrace.length;
    try {
      dom.render(<Workbench />);
      await dom.act(() => controller.startSimulation());
      const built = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main' });
      await dom.act(() => controller.loadProgram(built.zplcFile, built.debugMap));
      await dom.act(() => controller.start());
      await dom.waitFor(() => expect(samples()).toBeGreaterThan(1));

      const last = () => useIDEStore.getState().debug.nativeTrace.at(-1)?.uptimeMs ?? -1;
      const seen = last();
      dom.act(() => useIDEStore.getState().updateFileContent(file.id, `${SOURCE}\n`));
      expect(samples()).toBeGreaterThan(1);
      await dom.waitFor(() => expect(last()).toBeGreaterThan(seen));
      expect(dom.screen.queryByText(dom.t('panel.trace.empty.title'))).toBeNull();
      expect(dom.screen.getByRole('columnheader', { name: 'Main.Lamp' })).toBeTruthy();

      // the program of a project that closed leaves no sample in the next one
      dom.act(() => void useIDEStore.getState().closeProject({ discardUnsaved: true }));
      await dom.waitFor(() => expect(samples()).toBe(0));
      await new Promise((resolve) => setTimeout(resolve, 150)); // and none comes late
      expect(samples()).toBe(0);
    } finally {
      await dom.act(async () => controller.disconnect().catch(() => undefined));
      await rm(persistRoot, { recursive: true, force: true });
    }
  },
  30_000,
);
