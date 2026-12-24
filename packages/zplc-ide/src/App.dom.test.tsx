import { describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from './test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('./store/useIDEStore');
const { useNotifications } = await import('./store/notifications');
const { useAppSettings } = await import('./store/useAppSettings');
const { ask, useExternalConflicts } = await import('./store/externalConflicts');
const { flushRecovery } = await import('./store/recoveryPersistence');
const { chooseProjectFolder } = await import('./ipc/projectFilesHandles');
const { default: App } = await import('./App');

describe('App root sizing (UX-023)', () => {
  it('sizes the Welcome screen root to the parent container rather than 100vw/100vh', async () => {
    dom.patchStore(useIDEStore, { isProjectOpen: false });
    const { container } = dom.render(<App />);
    await dom.settle();

    const rootWrapper = container.firstElementChild as HTMLElement | null;
    expect(rootWrapper).toBeTruthy();
    expect(rootWrapper?.classList.contains('w-full')).toBe(true);
    expect(rootWrapper?.classList.contains('h-full')).toBe(true);
    expect(rootWrapper?.classList.contains('w-screen')).toBe(false);
    expect(rootWrapper?.classList.contains('h-screen')).toBe(false);
  });

  it('sizes the workbench loading root to the parent container rather than 100vw/100vh', async () => {
    dom.patchStore(useIDEStore, { isProjectOpen: true });
    const { container } = dom.render(<App />);

    const rootWrapper = container.firstElementChild as HTMLElement | null;
    expect(rootWrapper).toBeTruthy();
    expect(rootWrapper?.classList.contains('w-full')).toBe(true);
    expect(rootWrapper?.classList.contains('h-full')).toBe(true);
    expect(rootWrapper?.classList.contains('w-screen')).toBe(false);
    expect(rootWrapper?.classList.contains('h-screen')).toBe(false);
    await dom.settle();
  });
});

describe('what the window starts for the unsaved work (IDE-006, IDE-007)', () => {
  const config = {
    schemaVersion: 2,
    name: 'Line',
    version: '1.0.0',
    target: { board: 'simulation' },
    tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['main.st'] }],
  };
  /** The store as it is with a project whose settings are the only unsaved work. */
  const settingsOnly = async () => {
    const bridge = { chooseFolder: async () => ({ ok: true, value: { rootId: 'root-1', name: 'Line' } }) };
    const directoryHandle = await chooseProjectFolder(bridge as never);
    dom.patchStore(useIDEStore, {
      isProjectOpen: undefined as never, // open for the store, and the workbench is not loaded
      directoryHandle,
      loadedFiles: new Map(),
      projectConfig: config as never,
      projectConfigDirty: false,
    });
  };

  it('the settings are among the recovery copies', async () => {
    await settingsOnly();
    const kept: string[] = [];
    const before = window.electronAPI;
    const recovery = { write: async ({ path }: { path: string }) => void kept.push(path), discard: async () => undefined };
    const view = dom.render(<App />);
    window.electronAPI = { recovery } as never; // the Welcome screen asks the rest of the bridge when it is drawn
    try {
      await dom.act(async () => useIDEStore.getState().updateProjectConfig({ name: 'Mine' }));
      await flushRecovery();
      expect(kept).toEqual(['zplc.json']);
    } finally {
      view.unmount();
      window.electronAPI = before;
    }
  });

  it('a file that is not UTF-8 is said', async () => {
    await settingsOnly();
    useNotifications.setState({ items: [] });
    const view = dom.render(<App />);
    try {
      const file = {
        id: 'file:a.st',
        name: 'a.st',
        path: 'a.st',
        language: 'ST',
        content: 'x',
        isModified: false,
        encoding: 'Windows-1252',
      };
      await dom.act(async () => useIDEStore.setState({ loadedFiles: new Map([[file.id, file]]), activeFileId: file.id } as never));
      expect(
        useNotifications
          .getState()
          .items.map((item) => item.title)
          .join(),
      ).toContain('Windows-1252');
    } finally {
      view.unmount();
      useNotifications.setState({ items: [] });
    }
  });

  it('autosave saves the settings, and waits while a question about a file is open', async () => {
    await settingsOnly();
    let saves = 0;
    dom.patchStore(useIDEStore, { saveProjectConfig: async () => void (saves += 1) });
    dom.patchStore(useAppSettings, { settings: { ...useAppSettings.getState().settings, autosaveSeconds: 5 } });
    const realTimeout = globalThis.setTimeout;
    const due: Array<() => void> = [];
    globalThis.setTimeout = ((run: () => void, ms?: number, ...rest: unknown[]) =>
      ms === 5000 ? (due.push(run), 0) : realTimeout(run, ms, ...rest)) as never;
    const elapse = async () => {
      await dom.act(async () => {
        for (const run of due.splice(0)) run();
        await Bun.sleep(5);
      });
    };
    const view = dom.render(<App />);
    try {
      ask({ path: 'main.st', name: 'main.st', disk: 'theirs' });
      await dom.act(async () => useIDEStore.getState().updateProjectConfig({ name: 'Mine' }));
      expect(due.length).toBeGreaterThan(0);
      await elapse();
      expect(saves).toBe(0);
      await dom.act(async () => useExternalConflicts.setState({ conflicts: [] }));
      await elapse();
      expect(saves).toBe(1);
    } finally {
      globalThis.setTimeout = realTimeout;
      useExternalConflicts.setState({ conflicts: [] });
      view.unmount();
    }
  });
});
