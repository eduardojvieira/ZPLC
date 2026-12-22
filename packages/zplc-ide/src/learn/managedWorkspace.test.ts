// What the closed workspace of a lesson tells the learner on the desktop app (learn.workspaceClosed): ZPLC makes the workspace from
// the starter the first time, reopens it with the learner's changes afterwards, and never asks for a folder (LRN-003).
import { afterEach, describe, expect, it } from 'bun:test';
import { learnHomeEn, learnHomeEs } from '../i18n/catalog/learnHome';
import { stubProjectLoader } from '../test/dom';

await stubProjectLoader();
const { useIDEStore } = await import('../store/useIDEStore');
const { openLessonWorkspaceFolder } = await import('./managedWorkspace');

const LESSON = 'scan-cycle-one-scan-memory';
const saved = { window: (globalThis as { window?: unknown }).window, copy: useIDEStore.getState().copyExampleProjectToFolder };
afterEach(() => {
  (globalThis as { window?: unknown }).window = saved.window;
  useIDEStore.setState({ copyExampleProjectToFolder: saved.copy });
});

/** The desktop preload: the lesson workspace the main process owns, and a file bridge that records any call (a folder dialog). */
function desktop(fresh: boolean[]) {
  const bridgeCalls: string[] = [];
  const opened: string[] = [];
  const projectFiles = new Proxy({}, { get: (_target, name) => () => bridgeCalls.push(String(name)) });
  const learnWorkspace = {
    open: async (lessonId: string) => {
      opened.push(lessonId);
      return { rootId: 'root-1', name: lessonId, fresh: fresh.shift() ?? false };
    },
  };
  (globalThis as { window?: unknown }).window = { electronAPI: { projectFiles, learnWorkspace } };
  const seeds: boolean[] = [];
  useIDEStore.setState({
    copyExampleProjectToFolder: async (_project, folder) => {
      const chosen = await folder?.();
      if (!chosen) return false;
      seeds.push(chosen.seed);
      return true;
    },
  });
  return { bridgeCalls, opened, seeds };
}

describe('the lesson workspace on the desktop app (learn.workspaceClosed)', () => {
  it('is made from the starter the first time, reopened without the starter afterwards, and no folder is ever asked for', async () => {
    const { bridgeCalls, opened, seeds } = desktop([true, false]);
    expect(await openLessonWorkspaceFolder(LESSON, 'scan_snapshot_starter')).toBe('created');
    expect(await openLessonWorkspaceFolder(LESSON, 'scan_snapshot_starter')).toBe('reopened');
    expect(opened).toEqual([LESSON, LESSON]);
    expect(seeds).toEqual([true, false]);
    expect(bridgeCalls).toEqual([]);
  });

  it('says so in English and in Spanish, with no folder to choose', () => {
    expect(learnHomeEn['learn.workspaceClosed']).toEndWith(
      'makes it from the starter the first time and reopens it with your changes after that. You do not choose a folder.',
    );
    expect(learnHomeEs['learn.workspaceClosed']).toEndWith(
      'lo crea a partir del proyecto inicial la primera vez y después lo vuelve a abrir con sus cambios. No necesita elegir una carpeta.',
    );
  });
});
