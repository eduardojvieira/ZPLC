// The lines that exporting the project archive leaves in Output, in the language of the application.
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const handles = { ...(await import('../ipc/projectFilesHandles')) };
let rootId: string | null = 'root';
await mock.module('../ipc/projectFilesHandles', () => ({ ...handles, projectRootId: () => rootId }));
const { useAppSettings } = await import('../store/useAppSettings');
const setLocale = (language: 'en' | 'es') => useAppSettings.getState().update({ language });
const language = useAppSettings.getState().settings.language;
const { useIDEStore } = await import('../store/useIDEStore');
const { exportOpenProjectArchive } = await import('./projectArchiveActions');

const host = window as unknown as { electronAPI?: unknown };
const before = host.electronAPI;
afterAll(async () => {
  host.electronAPI = before;
  useAppSettings.getState().update({ language });
  await mock.module('../ipc/projectFilesHandles', () => handles);
});
beforeEach(() => {
  rootId = 'root';
});

/** Exports with an answer of the main process and returns the line that Output gets. */
async function line(answer: unknown, state: Record<string, unknown> = {}): Promise<string> {
  host.electronAPI = answer === undefined ? {} : { projectFiles: { exportArchive: async () => answer } };
  dom.patchStore(useIDEStore, { isProjectOpen: true, hasUnsavedChanges: () => false, consoleEntries: [], ...state } as never);
  await exportOpenProjectArchive();
  return useIDEStore.getState().consoleEntries.at(-1)!.message;
}
const done = (skipped: number) => ({
  ok: true,
  value: { fileName: 'belt.zip', fileCount: 1, folderCount: 2, bytes: 2048, skipped },
});

describe('exporting the project archive', () => {
  it('says what it exported in Spanish, with the singular and the plural', async () => {
    setLocale('es');
    expect(await line(done(0))).toBe('Se exportó belt.zip: 1 archivo y 2 carpetas, 2 KiB.');
    expect(await line(done(1))).toBe('Se exportó belt.zip: 1 archivo y 2 carpetas, 2 KiB. Se omitió 1 enlace.');
    expect(await line(done(3))).toBe('Se exportó belt.zip: 1 archivo y 2 carpetas, 2 KiB. Se omitieron 3 enlaces.');
  });

  it('says why it did not export in Spanish', async () => {
    setLocale('es');
    expect(await line(undefined)).toBe('Para exportar el archivo del proyecto se necesita la aplicación de escritorio.');
    expect(await line(done(0), { hasUnsavedChanges: () => true })).toStartWith('Guarde los cambios antes de exportar');
    expect(await line({ ok: false, code: 'denied' })).toBe(
      'Falló la exportación: El sistema operativo denegó el acceso al archivo o a la carpeta.',
    );
    rootId = null;
    expect(await line(done(0))).toContain('una carpeta de proyecto abierta en la aplicación de escritorio');
  });

  it('keeps its words in English', async () => {
    setLocale('en');
    expect(await line(done(1))).toBe('Exported belt.zip: 1 file and 2 folders, 2 KiB. 1 link was left out.');
  });
});
