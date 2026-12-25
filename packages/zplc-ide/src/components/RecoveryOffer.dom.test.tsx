import { afterEach, describe, expect, it } from 'bun:test';
import type { ProjectFilesBridge } from '../../electron/projectFilesProtocol';
import { isFocused, setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { RecoveryOffer } = await import('./RecoveryOffer');
const { useIDEStore } = await import('../store/useIDEStore');
const { useExternalConflicts } = await import('../store/externalConflicts');
const { chooseProjectFolder } = await import('../ipc/projectFilesHandles');

const bytes = (text: string) => new TextEncoder().encode(text);
const saved = (window as { electronAPI?: unknown }).electronAPI;
afterEach(() => {
  useExternalConflicts.setState({ conflicts: [] }); // a restored copy can ask about the disk
  (window as { electronAPI?: unknown }).electronAPI = saved;
  useIDEStore.setState({ isProjectOpen: false, directoryHandle: null, fileTree: null, loadedFiles: new Map(), openTabs: [] });
});

/** A project whose files are `disk`, with `kept` in the recovery store: what the start after a crash finds. */
async function afterCrash(disk: Record<string, string>, kept: Record<string, string>) {
  const entries = new Map(Object.entries(kept));
  const projectFiles = {
    chooseFolder: async () => ({ ok: true, value: { rootId: 'root', name: 'line' } }),
    stat: async ({ path }: { path: string }) =>
      path in disk ? { ok: true, value: { kind: 'file', size: disk[path]!.length } } : { ok: false, code: 'not-found' },
    read: async ({ path }: { path: string }) => ({ ok: true, value: bytes(disk[path]!) }),
  } as unknown as ProjectFilesBridge;
  (window as { electronAPI?: unknown }).electronAPI = {
    projectFiles,
    recovery: {
      list: async () => [...entries].map(([path, content]) => ({ path, content, savedAt: 1 })),
      discard: async ({ path }: { path: string }) => void entries.delete(path),
      write: async () => null,
    },
  };
  const handle = (await chooseProjectFolder(projectFiles))!;
  const node = async (path: string) => ({
    id: `file:${path}`,
    name: path,
    path,
    type: 'file' as const,
    language: 'ST',
    handle: await handle.getFileHandle(path),
  });
  const children = await Promise.all(
    Object.keys(disk)
      .filter((path) => path.endsWith('.st'))
      .map(node),
  );
  useIDEStore.setState({
    isProjectOpen: true,
    directoryHandle: handle,
    fileTree: { id: 'root', name: 'line', path: '/', type: 'directory', children } as never,
  });
  const { user } = dom.render(<RecoveryOffer />);
  await dom.screen.findByRole('dialog');
  return { user, entries };
}

describe('the offer after a crash', () => {
  it('opens on Restore: Enter brings the work back and destroys nothing (R4-20)', async () => {
    const { user, entries } = await afterCrash({ 'Motor.st': 'old' }, { 'Motor.st': 'two hours of work' });
    const restore = dom.screen.getByRole('button', { name: dom.t('recovery.restoreLabel', { name: 'Motor.st' }) });
    await dom.waitFor(() => expect(isFocused(restore)).toBe(true)); // the focus comes in an effect after the dialog is there
    await user.keyboard('{Enter}');
    await dom.waitFor(() => expect(useIDEStore.getState().loadedFiles.get('file:Motor.st')?.content).toBe('two hours of work'));
    expect(entries.has('Motor.st')).toBe(true);
  });

  it('offers a scene that was never saved, and drops a text file that is gone (R4-14)', async () => {
    const { entries } = await afterCrash({ 'Motor.st': 'old' }, { 'scenes/New line.scene.json': '{"name":"New line"}', 'Gone.st': 'x' });
    expect(dom.screen.getByRole('button', { name: dom.t('recovery.restoreLabel', { name: 'New line.scene.json' }) })).toBeTruthy();
    expect([...entries.keys()]).toEqual(['scenes/New line.scene.json']);
  });
});
